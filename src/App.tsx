import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { BuildInspector } from './components/BuildInspector';
import { ExportPreview, type ExportTabId } from './components/ExportPreview';
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ClipboardIcon,
  CodeIcon,
  CrosshairMarkIcon,
  FileCodeIcon,
  GitHubIcon,
  LayersIcon,
  RefreshIcon,
  UploadIcon,
  XIcon,
} from './components/Icons';
import { PasteJsonDialog } from './components/PasteJsonDialog';
import {
  convertBuildsToAssort,
  createDefaultAssortOptions,
  type WttTraderAlias,
} from './core/convertAssort';
import { convertBuildsToPresets, createInitialConfigs } from './core/convertPresets';
import {
  convertBuildsToQuestRewards,
  createDefaultQuestRewardOptions,
} from './core/convertQuestRewards';
import {
  convertBuildsToWeaponBuilds,
  createDefaultWeaponBuildOptions,
} from './core/convertWeaponBuilds';
import {
  collectCustomDependencies,
  getBundledItemCount,
  parseModLocaleJson,
  resolveItemNameWithOverlay,
} from './core/itemNames';
import {
  createMongoIdGenerator,
  isValidMongoId,
  mintRandomSeedHex,
} from './core/mongoId';
import {
  MAX_PROFILE_BYTES,
  parseWeaponBuilds,
  type ParseWeaponBuildsOptions,
} from './core/parseProfile';
import { SAMPLE_PROFILE_JSON } from './core/sampleProfile';
import type {
  AssortExportOptions,
  AssortItemOverride,
  AssortItemSettings,
  AssortOutputMode,
  ExportFormat,
  ParsedWeaponBuild,
  PresetExportConfig,
  ProfileSourceFormat,
  QuestRewardExportOptions,
  WeaponBuildExportOptions,
} from './core/types';

interface LoadedSourceEntry {
  readonly rawText: string;
  readonly mergeBatchId?: number;
}

interface LoadedSession {
  readonly sourceLabel: string;
  readonly sourceCount: number;
  readonly sourceFormat: ProfileSourceFormat;
  readonly sources: readonly LoadedSourceEntry[];
  readonly builds: readonly ParsedWeaponBuild[];
  readonly parseWarnings: readonly string[];
}

interface LoadedModLocale {
  readonly fileNames: readonly string[];
  readonly map: Readonly<Record<string, string>>;
  readonly count: number;
  readonly weaponTpls: readonly string[];
}

function formatModLocaleSourceLabel(fileNames: readonly string[]): string {
  if (fileNames.length === 1) {
    return fileNames[0] ?? 'mod file';
  }
  if (
    fileNames.length === 2 &&
    fileNames[0] !== undefined &&
    fileNames[1] !== undefined &&
    fileNames[0] !== fileNames[1]
  ) {
    return `${fileNames[0]} + ${fileNames[1]}`;
  }
  return `${fileNames.length} files`;
}

function buildParseOptions(locale: LoadedModLocale | null): ParseWeaponBuildsOptions {
  if (locale === null) {
    return {};
  }
  return {
    customItemNames: locale.map,
    ...(locale.weaponTpls.length > 0 ? { customWeaponTpls: locale.weaponTpls } : {}),
  };
}

function reparseSessionWithOverlay(
  currentSession: LoadedSession,
  currentConfigs: readonly PresetExportConfig[],
  currentActiveKey: string | null,
  nextLocale: LoadedModLocale | null,
): {
  readonly nextSession: LoadedSession;
  readonly nextConfigs: readonly PresetExportConfig[];
  readonly nextActiveKey: string | null;
} {
  const parseOpts = buildParseOptions(nextLocale);
  const reparsedBuilds: ParsedWeaponBuild[] = [];
  const reparsedWarnings: string[] = [];

  for (const source of currentSession.sources) {
    const result = parseWeaponBuilds(source.rawText, parseOpts);
    if (!result.ok) {
      continue;
    }
    const batchId = source.mergeBatchId;
    for (const build of result.builds) {
      reparsedBuilds.push(
        batchId !== undefined
          ? { ...build, sourceKey: `merge-${batchId}-${build.sourceKey}` }
          : build,
      );
    }
    for (const warning of result.warnings) {
      reparsedWarnings.push(warning);
    }
  }

  // If every source depended solely on cleared customWeaponTpls and now yields 0 builds,
  // keep existing builds intact while refreshing unedited inventory default names.
  const nextBuilds: readonly ParsedWeaponBuild[] =
    reparsedBuilds.length > 0
      ? reparsedBuilds
      : currentSession.builds.map((build) => {
          if (build.origin !== 'equipped' && build.origin !== 'stash') {
            return build;
          }
          const baseName = resolveItemNameWithOverlay(
            build.baseWeaponTpl,
            nextLocale?.map,
          ).displayName;
          const suffixMatch = /\(([^()]+)\)$/.exec(build.name);
          const suffix = suffixMatch?.[1] ?? build.locationLabel ?? 'Stash';
          return { ...build, name: `${baseName} (${suffix})` };
        });

  const prevBuildByKey = new Map<string, ParsedWeaponBuild>();
  for (const build of currentSession.builds) {
    prevBuildByKey.set(build.sourceKey, build);
  }

  const prevConfigByKey = new Map<string, PresetExportConfig>();
  for (const cfg of currentConfigs) {
    prevConfigByKey.set(cfg.sourceKey, cfg);
  }

  const newBuilds = nextBuilds.filter((b) => !prevConfigByKey.has(b.sourceKey));
  const hasSavedBuilds = nextBuilds.some((b) => (b.origin ?? 'saved') === 'saved');
  const newConfigs =
    newBuilds.length > 0
      ? createInitialConfigs(newBuilds, createMongoIdGenerator(), {
          reservedPresetIds: currentConfigs.map((cfg) => cfg.presetId),
        }).map((cfg, idx) => {
          const build = newBuilds[idx];
          return {
            ...cfg,
            selected: !hasSavedBuilds || (build?.origin ?? 'saved') === 'saved',
          };
        })
      : [];
  const newConfigByKey = new Map<string, PresetExportConfig>();
  for (const cfg of newConfigs) {
    newConfigByKey.set(cfg.sourceKey, cfg);
  }

  const nextConfigs: PresetExportConfig[] = [];
  for (const build of nextBuilds) {
    const prevCfg = prevConfigByKey.get(build.sourceKey);
    if (prevCfg !== undefined) {
      const prevBuild = prevBuildByKey.get(build.sourceKey);
      const nameIsDefault = prevBuild !== undefined && prevCfg.name === prevBuild.name;
      nextConfigs.push(
        nameIsDefault && build.name !== prevCfg.name
          ? { ...prevCfg, name: build.name }
          : prevCfg,
      );
      continue;
    }
    const minted = newConfigByKey.get(build.sourceKey);
    if (minted !== undefined) {
      nextConfigs.push(minted);
    }
  }

  const nextActiveKey =
    currentActiveKey !== null && nextBuilds.some((b) => b.sourceKey === currentActiveKey)
      ? currentActiveKey
      : (nextBuilds[0]?.sourceKey ?? null);

  return {
    nextSession: {
      ...currentSession,
      builds: nextBuilds,
      parseWarnings: reparsedBuilds.length > 0 ? reparsedWarnings : currentSession.parseWarnings,
    },
    nextConfigs,
    nextActiveKey,
  };
}

const FORMAT_LABELS: Readonly<Record<ProfileSourceFormat, string>> = {
  'spt-profile': 'SPT Profile',
  'legacy-profile': 'Legacy Profile',
  userbuilds: 'UserBuilds',
  'build-array': 'Weapon Build List',
  'single-build': 'Single Weapon Build',
  'item-presets': 'ItemPresets JSON',
};

type MobileSection = 'builds' | 'customize' | 'export';

const EXPORT_FORMAT_HINTS: Readonly<Record<ExportFormat, string>> = {
  presets: 'Saves guns as SPT presets + in-game names (ready-to-drop WTT .zip or JSON).',
  assort: 'Creates trader shop offers with custom prices, loyalty levels, and stock.',
  'quest-rewards': 'Generates quest reward weapon entries for Started or Success stages.',
  'weapon-builds': 'Exports clean shareable weapon builds for profiles or SPT Profile Editor.',
};

const EXPORT_FORMAT_OPTIONS: readonly {
  readonly id: ExportFormat;
  readonly label: string;
}[] = [
  { id: 'presets', label: 'Weapon Presets' },
  { id: 'assort', label: 'Trader Assort' },
  { id: 'quest-rewards', label: 'Quest Rewards' },
  { id: 'weapon-builds', label: 'Weapon Builds' },
];

const GITHUB_REPO_URL = 'https://github.com/TerribleTurtle/spt-preset-exporter';
const GITHUB_ISSUES_URL = `${GITHUB_REPO_URL}/issues`;

export function App() {
  const [session, setSession] = useState<LoadedSession | null>(null);
  const [configs, setConfigs] = useState<readonly PresetExportConfig[]>([]);
  const [activeBuildKey, setActiveBuildKey] = useState<string | null>(null);
  const [exportFormat, setExportFormat] = useState<ExportFormat>('presets');
  const [activeTab, setActiveTab] = useState<ExportTabId>('presets');
  const [assortMode, setAssortMode] = useState<AssortOutputMode>('wtt-custom-assort');
  const [traderAlias, setTraderAlias] = useState<WttTraderAlias>('mechanic');
  const [useCustomTraderId, setUseCustomTraderId] = useState(false);
  const [customTraderId, setCustomTraderId] = useState('');
  const [assortDefaults, setAssortDefaults] = useState<AssortItemSettings>(
    () => createDefaultAssortOptions().defaults,
  );
  const [assortOverrides, setAssortOverrides] = useState<
    Readonly<Record<string, AssortItemOverride>>
  >({});
  const [questRewardOptions, setQuestRewardOptions] = useState<QuestRewardExportOptions>(() =>
    createDefaultQuestRewardOptions(),
  );
  const [weaponBuildOptions, setWeaponBuildOptions] = useState<WeaponBuildExportOptions>(() =>
    createDefaultWeaponBuildOptions(),
  );
  const [baseFilename, setBaseFilename] = useState('');
  const [includeAssortInPresetsZip, setIncludeAssortInPresetsZip] = useState(false);
  const [includePresetsInAssortZip, setIncludePresetsInAssortZip] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [modLocale, setModLocale] = useState<LoadedModLocale | null>(null);
  const [copiedDeps, setCopiedDeps] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [isDragging, setIsDragging] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [mobileSection, setMobileSection] = useState<MobileSection>('builds');
  const [announcement, setAnnouncement] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mergeFileInputRef = useRef<HTMLInputElement | null>(null);
  const localeInputRef = useRef<HTMLInputElement | null>(null);
  const selectAllRef = useRef<HTMLInputElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const moreButtonRef = useRef<HTMLButtonElement | null>(null);
  const mobileNavRef = useRef<HTMLElement | null>(null);
  const mobileScrollAnchorRef = useRef<HTMLDivElement | null>(null);
  const pickerHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const inspectorHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const outputHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const restoreMoreFocusAfterPasteRef = useRef(false);
  const mergeBatchRef = useRef(0);
  const depsCopyTimerRef = useRef<number | null>(null);
  const localeEpochRef = useRef(0);
  const modLocaleRef = useRef<LoadedModLocale | null>(null);
  const sessionRef = useRef<LoadedSession | null>(null);
  const configsRef = useRef<readonly PresetExportConfig[]>([]);
  const activeBuildKeyRef = useRef<string | null>(null);
  const filterInputId = useId();
  const selectAllId = useId();
  const formatRadioPrefix = useId();
  const moreMenuId = useId();

  useEffect(() => {
    modLocaleRef.current = modLocale;
    sessionRef.current = session;
    configsRef.current = configs;
    activeBuildKeyRef.current = activeBuildKey;
  }, [modLocale, session, configs, activeBuildKey]);

  useEffect(() => {
    return () => {
      if (depsCopyTimerRef.current !== null) {
        window.clearTimeout(depsCopyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!moreMenuOpen) return;

    function handlePointerDown(event: PointerEvent) {
      if (
        moreMenuRef.current !== null &&
        !(event.target instanceof Node && moreMenuRef.current.contains(event.target))
      ) {
        setMoreMenuOpen(false);
      }
    }

    function handleFocusOut(event: FocusEvent) {
      if (
        moreMenuRef.current !== null &&
        event.relatedTarget instanceof Node &&
        !moreMenuRef.current.contains(event.relatedTarget)
      ) {
        setMoreMenuOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMoreMenuOpen(false);
        moreButtonRef.current?.focus();
      }
    }

    const menuEl = moreMenuRef.current;
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    menuEl?.addEventListener('focusout', handleFocusOut);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      menuEl?.removeEventListener('focusout', handleFocusOut);
    };
  }, [moreMenuOpen]);

  const bundledCount = useMemo(() => getBundledItemCount(), []);

  function loadJsonText(rawText: string, sourceLabel: string, showPageError = true): string | null {
    const result = parseWeaponBuilds(rawText, buildParseOptions(modLocaleRef.current));
    if (!result.ok) {
      if (showPageError) {
        setLoadError(result.error);
      }
      return result.error;
    }

    const freshConfigs = createInitialConfigs(result.builds, createMongoIdGenerator(), {
      preserveItemPresetIds: result.sourceFormat === 'item-presets',
    });
    setSession({
      sourceLabel,
      sourceCount: 1,
      sourceFormat: result.sourceFormat,
      sources: [{ rawText }],
      builds: result.builds,
      parseWarnings: result.warnings,
    });
    setConfigs(freshConfigs);
    setAssortOverrides({});
    setActiveBuildKey(result.builds[0]?.sourceKey ?? null);
    setMobileSection('builds');
    setMoreMenuOpen(false);
    setSearchQuery('');
    setLoadError(null);
    setAnnouncement(
      `Loaded ${result.builds.length} weapon ${result.builds.length === 1 ? 'build' : 'builds'} from ${sourceLabel}.`,
    );
    return null;
  }

  function mergeJsonText(rawText: string, sourceLabel: string, showPageError = true): string | null {
    const currentSession = sessionRef.current;
    if (currentSession === null) {
      return loadJsonText(rawText, sourceLabel, showPageError);
    }

    const result = parseWeaponBuilds(rawText, buildParseOptions(modLocaleRef.current));
    if (!result.ok) {
      if (showPageError) {
        setLoadError(result.error);
      }
      return result.error;
    }

    mergeBatchRef.current += 1;
    const batchId = mergeBatchRef.current;
    const prefixedBuilds: readonly ParsedWeaponBuild[] = result.builds.map((build) => ({
      ...build,
      sourceKey: `merge-${batchId}-${build.sourceKey}`,
    }));

    const existingPresetIds = configsRef.current.map((cfg) => cfg.presetId);
    const mergedConfigs = createInitialConfigs(prefixedBuilds, createMongoIdGenerator(), {
      preserveItemPresetIds: result.sourceFormat === 'item-presets',
      reservedPresetIds: existingPresetIds,
    });

    const nextCount = currentSession.sourceCount + 1;
    setSession({
      sourceLabel:
        nextCount === 2
          ? `${currentSession.sourceLabel} + ${sourceLabel}`
          : `${nextCount} files merged`,
      sourceCount: nextCount,
      sourceFormat: currentSession.sourceFormat,
      sources: [
        ...currentSession.sources,
        { rawText, mergeBatchId: batchId },
      ],
      builds: [...currentSession.builds, ...prefixedBuilds],
      parseWarnings: [...currentSession.parseWarnings, ...result.warnings],
    });
    setConfigs((prev) => [...prev, ...mergedConfigs]);
    setLoadError(null);
    setAnnouncement(
      `Added ${prefixedBuilds.length} weapon ${prefixedBuilds.length === 1 ? 'build' : 'builds'} from ${sourceLabel}.`,
    );
    return null;
  }

  async function handleFileLoad(file: File, mode: 'replace' | 'merge' = 'replace') {
    if (file.size > MAX_PROFILE_BYTES) {
      setLoadError(
        `“${file.name}” is larger than 50 MB. SPT profile JSON files are normally under 10 MB—check that you picked the right file.`,
      );
      return;
    }

    try {
      const text = await file.text();
      if (mode === 'merge') {
        mergeJsonText(text, file.name);
      } else {
        loadJsonText(text, file.name);
      }
    } catch {
      setLoadError(`Could not read “${file.name}”. Check that it is a valid UTF-8 JSON file.`);
    }
  }

  async function handleModLocaleFilesLoad(files: readonly File[]) {
    const epoch = localeEpochRef.current;
    const fileReads = await Promise.all(
      files.map(async (file) => {
        if (file.size > MAX_PROFILE_BYTES) {
          return {
            ok: false as const,
            fileName: file.name,
            error: `“${file.name}” is larger than 50 MB.`,
          };
        }
        try {
          const text = await file.text();
          return { ok: true as const, fileName: file.name, text };
        } catch {
          return {
            ok: false as const,
            fileName: file.name,
            error: `Could not read “${file.name}”. Check that it is a valid UTF-8 JSON file.`,
          };
        }
      }),
    );

    // Ignore stale in-flight file reads if Clear was clicked before reading finished.
    if (localeEpochRef.current !== epoch) {
      return;
    }

    const existingLocale = modLocaleRef.current;
    const nextMap: Record<string, string> = existingLocale !== null ? { ...existingLocale.map } : {};
    const nextWeaponTplSet = new Set<string>(existingLocale?.weaponTpls ?? []);
    const nextFileNames: string[] = existingLocale !== null ? [...existingLocale.fileNames] : [];

    // Re-parse readable files until newly discovered weaponTpls settle so reverse-ordered
    // cross-file itemTplToClone chains (variant file sorted before base weapon file) resolve.
    const readableReads = fileReads.filter((read) => read.ok);
    const parsedByIndex = new Map<number, ReturnType<typeof parseModLocaleJson>>();
    const syntaxFailedIndices = new Set<number>();
    let weaponSetGrew = true;
    while (weaponSetGrew) {
      weaponSetGrew = false;
      const beforeSize = nextWeaponTplSet.size;
      for (let idx = 0; idx < readableReads.length; idx += 1) {
        if (syntaxFailedIndices.has(idx)) continue;
        const read = readableReads[idx];
        if (read === undefined) continue;
        const parsed = parseModLocaleJson(read.text, { knownWeaponTpls: nextWeaponTplSet });
        parsedByIndex.set(idx, parsed);
        if (parsed.ok) {
          for (const tpl of parsed.weaponTpls) {
            nextWeaponTplSet.add(tpl);
          }
        } else if (parsed.error.startsWith('Could not parse')) {
          syntaxFailedIndices.add(idx);
        }
      }
      if (nextWeaponTplSet.size > beforeSize) {
        weaponSetGrew = true;
      }
    }

    let loadedFileCount = 0;
    const errors: string[] = [];
    let readableIdx = 0;

    for (const read of fileReads) {
      if (!read.ok) {
        errors.push(read.error);
        continue;
      }
      const parsed = parsedByIndex.get(readableIdx);
      readableIdx += 1;
      if (parsed === undefined || !parsed.ok) {
        const detail = parsed !== undefined ? parsed.error : 'Could not parse file.';
        errors.push(files.length === 1 ? detail : `“${read.fileName}”: ${detail}`);
        continue;
      }
      for (const [id, name] of Object.entries(parsed.map)) {
        nextMap[id] = name;
      }
      nextFileNames.push(read.fileName);
      loadedFileCount += 1;
    }

    if (loadedFileCount === 0) {
      setLoadError(errors.join(' '));
      return;
    }

    const nextLocale: LoadedModLocale = {
      fileNames: nextFileNames,
      map: nextMap,
      count: Object.keys(nextMap).length,
      weaponTpls: [...nextWeaponTplSet].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
    };

    modLocaleRef.current = nextLocale;
    setModLocale(nextLocale);

    const currentSession = sessionRef.current;
    if (currentSession !== null) {
      const reparsed = reparseSessionWithOverlay(
        currentSession,
        configsRef.current,
        activeBuildKeyRef.current,
        nextLocale,
      );
      sessionRef.current = reparsed.nextSession;
      configsRef.current = reparsed.nextConfigs;
      activeBuildKeyRef.current = reparsed.nextActiveKey;
      setSession(reparsed.nextSession);
      setConfigs(reparsed.nextConfigs);
      setActiveBuildKey(reparsed.nextActiveKey);
    }

    setLoadError(errors.length > 0 ? errors.join(' ') : null);
    const label = formatModLocaleSourceLabel(nextLocale.fileNames);
    const summaryParts: string[] = [];
    if (nextLocale.count > 0) {
      summaryParts.push(
        `${nextLocale.count} custom item ${nextLocale.count === 1 ? 'name' : 'names'}`,
      );
    }
    if (nextLocale.weaponTpls.length > 0) {
      summaryParts.push(
        `${nextLocale.weaponTpls.length} custom ${nextLocale.weaponTpls.length === 1 ? 'weapon' : 'weapons'}`,
      );
    }
    setAnnouncement(`Loaded ${summaryParts.join(' and ')} from ${label} in memory.`);
  }

  function handleClearModLocale() {
    localeEpochRef.current += 1;
    modLocaleRef.current = null;
    setModLocale(null);
    if (session !== null) {
      const reparsed = reparseSessionWithOverlay(session, configs, activeBuildKey, null);
      sessionRef.current = reparsed.nextSession;
      configsRef.current = reparsed.nextConfigs;
      activeBuildKeyRef.current = reparsed.nextActiveKey;
      setSession(reparsed.nextSession);
      setConfigs(reparsed.nextConfigs);
      setActiveBuildKey(reparsed.nextActiveKey);
    }
    setAnnouncement('Cleared loaded mod IDs.');
  }

  function handleFileInputChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file !== undefined) {
      void handleFileLoad(file, 'replace');
    }
    event.target.value = '';
  }

  function handleMergeFileInputChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file !== undefined) {
      void handleFileLoad(file, 'merge');
    }
    event.target.value = '';
  }

  function handleLocaleInputChange(event: React.ChangeEvent<HTMLInputElement>) {
    const files = event.target.files !== null ? Array.from(event.target.files) : [];
    if (files.length > 0) {
      void handleModLocaleFilesLoad(files);
    }
    event.target.value = '';
  }

  function handleDrop(event: React.DragEvent<HTMLElement>) {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files[0];
    if (file !== undefined) {
      void handleFileLoad(file);
    }
  }

  function handleDragOver(event: React.DragEvent<HTMLElement>) {
    event.preventDefault();
    if (!isDragging) {
      setIsDragging(true);
    }
  }

  function handleDragLeave(event: React.DragEvent<HTMLElement>) {
    if (event.currentTarget.contains(event.relatedTarget instanceof Node ? event.relatedTarget : null)) {
      return;
    }
    setIsDragging(false);
  }

  function updateConfig(sourceKey: string, patch: Partial<PresetExportConfig>) {
    setConfigs((prev) =>
      prev.map((cfg) => (cfg.sourceKey === sourceKey ? { ...cfg, ...patch } : cfg)),
    );
  }

  function regenerateSingleBuildIds(sourceKey: string) {
    const existingIds = configs
      .filter((cfg) => cfg.sourceKey !== sourceKey)
      .map((cfg) => cfg.presetId.trim());
    const idGen = createMongoIdGenerator({ reserved: existingIds });
    const nextPresetId = idGen.next();
    updateConfig(sourceKey, {
      presetId: nextPresetId,
      itemIdSeed: mintRandomSeedHex(),
    });
    setAnnouncement('Generated new IDs for this build.');
  }

  function regenerateAllIds() {
    const idGen = createMongoIdGenerator();
    setConfigs((prev) =>
      prev.map((cfg) => ({
        ...cfg,
        presetId: idGen.next(),
        itemIdSeed: mintRandomSeedHex(),
      })),
    );
    setAnnouncement('Generated new IDs for all builds.');
  }

  function handleClear() {
    setSession(null);
    setConfigs([]);
    setAssortOverrides({});
    setActiveBuildKey(null);
    setMobileSection('builds');
    setMoreMenuOpen(false);
    setSearchQuery('');
    setLoadError(null);
    setAnnouncement('Cleared loaded profile.');
  }

  function updateAssortOverride(sourceKey: string, override: AssortItemOverride | undefined) {
    setAssortOverrides((prev) => {
      if (override === undefined) {
        const next: Record<string, AssortItemOverride> = {};
        for (const [key, value] of Object.entries(prev)) {
          if (key !== sourceKey) {
            next[key] = value;
          }
        }
        return next;
      }
      return { ...prev, [sourceKey]: override };
    });
  }

  const assortOptions = useMemo<AssortExportOptions>(
    () => ({
      mode: assortMode,
      traderKey: useCustomTraderId ? customTraderId : traderAlias,
      defaults: assortDefaults,
      overrides: assortOverrides,
    }),
    [assortMode, useCustomTraderId, customTraderId, traderAlias, assortDefaults, assortOverrides],
  );

  const conversion = useMemo(() => {
    if (session === null) {
      return {
        itemPresets: {},
        locales: {},
        selectedCount: 0,
        exportedCount: 0,
        encyclopediaConflicts: [],
        errors: [],
        warnings: [],
      };
    }
    return convertBuildsToPresets(session.builds, configs);
  }, [session, configs]);

  const assortConversion = useMemo(() => {
    if (session === null) {
      return {
        assort: { items: [], barter_scheme: {}, loyal_level_items: {} },
        wttOutput: null,
        normalizedTraderKey: null,
        selectedCount: 0,
        exportedCount: 0,
        errors: [],
        warnings: [],
      };
    }
    return convertBuildsToAssort(session.builds, configs, assortOptions);
  }, [session, configs, assortOptions]);

  const wttBundleAssortConversion = useMemo(() => {
    if (assortOptions.mode === 'wtt-custom-assort') {
      return assortConversion;
    }
    if (session === null || !includeAssortInPresetsZip) {
      return {
        assort: { items: [], barter_scheme: {}, loyal_level_items: {} },
        wttOutput: null,
        normalizedTraderKey: null,
        selectedCount: 0,
        exportedCount: 0,
        errors: [],
        warnings: [],
      };
    }
    return convertBuildsToAssort(session.builds, configs, {
      ...assortOptions,
      mode: 'wtt-custom-assort',
    });
  }, [assortOptions, assortConversion, session, includeAssortInPresetsZip, configs]);

  const questRewardConversion = useMemo(() => {
    if (session === null) {
      return {
        rewards: [],
        output: null,
        selectedCount: 0,
        exportedCount: 0,
        errors: [],
        warnings: [],
      };
    }
    return convertBuildsToQuestRewards(session.builds, configs, questRewardOptions);
  }, [session, configs, questRewardOptions]);

  const weaponBuildConversion = useMemo(() => {
    if (session === null) {
      return {
        builds: [],
        output: null,
        selectedCount: 0,
        exportedCount: 0,
        errors: [],
        warnings: [],
      };
    }
    return convertBuildsToWeaponBuilds(session.builds, configs, weaponBuildOptions);
  }, [session, configs, weaponBuildOptions]);

  const assortErrorKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const err of assortConversion.errors) {
      if (err.sourceKey !== undefined) {
        keys.add(err.sourceKey);
      }
    }
    return keys;
  }, [assortConversion.errors]);

  const questRewardErrorKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const err of questRewardConversion.errors) {
      if (err.sourceKey !== undefined) {
        keys.add(err.sourceKey);
      }
    }
    return keys;
  }, [questRewardConversion.errors]);

  const weaponBuildErrorKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const err of weaponBuildConversion.errors) {
      keys.add(err.sourceKey);
    }
    return keys;
  }, [weaponBuildConversion.errors]);

  const configByKey = useMemo(() => {
    const map = new Map<string, PresetExportConfig>();
    for (const cfg of configs) {
      map.set(cfg.sourceKey, cfg);
    }
    return map;
  }, [configs]);

  const selectedCount = useMemo(
    () => configs.filter((cfg) => cfg.selected).length,
    [configs],
  );
  const allSelected = configs.length > 0 && selectedCount === configs.length;
  const someSelected = selectedCount > 0 && selectedCount < configs.length;

  useEffect(() => {
    if (selectAllRef.current !== null) {
      selectAllRef.current.indeterminate = someSelected;
    }
  }, [someSelected]);

  const duplicatePresetIds = useMemo(() => {
    const counts = new Map<string, number>();
    for (const cfg of configs) {
      if (!cfg.selected) continue;
      const normalized = cfg.presetId.trim().toLowerCase();
      if (!isValidMongoId(normalized)) continue;
      counts.set(normalized, (counts.get(normalized) ?? 0) + 1);
    }
    const dups = new Set<string>();
    for (const [id, count] of counts.entries()) {
      if (count > 1) dups.add(id);
    }
    return dups;
  }, [configs]);

  const conflictWeaponTpls = useMemo(
    () => new Set(conversion.encyclopediaConflicts.map((c) => c.weaponTpl)),
    [conversion.encyclopediaConflicts],
  );

  const selectedKeySet = useMemo(() => {
    const keys = new Set<string>();
    for (const cfg of configs) {
      if (cfg.selected) keys.add(cfg.sourceKey);
    }
    return keys;
  }, [configs]);

  const customDependencies = useMemo(() => {
    if (session === null) return [];
    return collectCustomDependencies(session.builds, selectedKeySet, modLocale?.map);
  }, [session, selectedKeySet, modLocale]);

  async function handleCopyCustomDeps() {
    if (customDependencies.length === 0) return;
    const payload = `${customDependencies.map((dep) => dep.tplId).join('\n')}\n`;
    try {
      await navigator.clipboard.writeText(payload);
      setCopiedDeps('copied');
      setAnnouncement(
        `Copied ${customDependencies.length} custom part ${customDependencies.length === 1 ? 'ID' : 'IDs'} to clipboard.`,
      );
    } catch {
      setCopiedDeps('failed');
      setAnnouncement('Clipboard access failed while copying custom part IDs.');
    }
    if (depsCopyTimerRef.current !== null) {
      window.clearTimeout(depsCopyTimerRef.current);
    }
    depsCopyTimerRef.current = window.setTimeout(() => {
      setCopiedDeps('idle');
    }, 2200);
  }

  const filteredBuilds = useMemo(() => {
    if (session === null) return [];
    const q = searchQuery.trim().toLowerCase();
    if (q.length === 0) return session.builds;
    return session.builds.filter((build) => {
      const cfg = configByKey.get(build.sourceKey);
      const weaponName = resolveItemNameWithOverlay(
        build.baseWeaponTpl,
        modLocale?.map,
      ).displayName.toLowerCase();
      const buildName = (cfg?.name ?? build.name).toLowerCase();
      const locationText = (build.locationLabel ?? '').toLowerCase();
      const originText = build.origin ?? 'saved';
      return (
        buildName.includes(q) ||
        weaponName.includes(q) ||
        build.baseWeaponTpl.toLowerCase().includes(q) ||
        locationText.includes(q) ||
        originText.includes(q)
      );
    });
  }, [session, searchQuery, configByKey, modLocale]);

  const hasSavedBuilds = useMemo(
    () => session !== null && session.builds.some((b) => (b.origin ?? 'saved') === 'saved'),
    [session],
  );
  const hasInventoryBuilds = useMemo(
    () =>
      session !== null &&
      session.builds.some((b) => b.origin === 'equipped' || b.origin === 'stash'),
    [session],
  );
  const filteredSavedBuilds = useMemo(
    () => filteredBuilds.filter((b) => (b.origin ?? 'saved') === 'saved'),
    [filteredBuilds],
  );
  const filteredInventoryBuilds = useMemo(
    () => filteredBuilds.filter((b) => b.origin === 'equipped' || b.origin === 'stash'),
    [filteredBuilds],
  );

  const activeBuild = useMemo(() => {
    if (session === null) return null;
    return (
      session.builds.find((b) => b.sourceKey === activeBuildKey) ?? session.builds[0] ?? null
    );
  }, [session, activeBuildKey]);

  const activeConfig =
    activeBuild !== null ? (configByKey.get(activeBuild.sourceKey) ?? null) : null;

  const activeBuildHasIssue = useMemo(() => {
    if (activeBuild === null || activeConfig === null || !activeConfig.selected) return false;
    if (exportFormat === 'presets') {
      const normalizedId = activeConfig.presetId.trim().toLowerCase();
      return (
        !isValidMongoId(normalizedId) ||
        duplicatePresetIds.has(normalizedId) ||
        (activeConfig.includeEncyclopedia && conflictWeaponTpls.has(activeBuild.baseWeaponTpl))
      );
    }
    if (exportFormat === 'assort') {
      return (
        assortOverrides[activeBuild.sourceKey] !== undefined &&
        assortErrorKeys.has(activeBuild.sourceKey)
      );
    }
    if (exportFormat === 'quest-rewards') {
      return questRewardErrorKeys.has(activeBuild.sourceKey);
    }
    return weaponBuildErrorKeys.has(activeBuild.sourceKey);
  }, [
    activeBuild,
    activeConfig,
    exportFormat,
    duplicatePresetIds,
    conflictWeaponTpls,
    assortOverrides,
    assortErrorKeys,
    questRewardErrorKeys,
    weaponBuildErrorKeys,
  ]);

  const exportHasErrors = useMemo(() => {
    if (exportFormat === 'presets') {
      return (
        conversion.errors.length > 0 ||
        conversion.encyclopediaConflicts.length > 0 ||
        (includeAssortInPresetsZip && wttBundleAssortConversion.errors.length > 0)
      );
    }
    if (exportFormat === 'assort') {
      return (
        assortConversion.errors.length > 0 ||
        (assortMode === 'wtt-custom-assort' &&
          includePresetsInAssortZip &&
          (conversion.errors.length > 0 || conversion.encyclopediaConflicts.length > 0))
      );
    }
    if (exportFormat === 'quest-rewards') {
      return questRewardConversion.errors.length > 0;
    }
    return weaponBuildConversion.errors.length > 0;
  }, [
    exportFormat,
    conversion.errors.length,
    conversion.encyclopediaConflicts.length,
    includeAssortInPresetsZip,
    wttBundleAssortConversion.errors.length,
    assortConversion.errors.length,
    assortMode,
    includePresetsInAssortZip,
    questRewardConversion.errors.length,
    weaponBuildConversion.errors.length,
  ]);

  function setBuildsSelected(builds: readonly ParsedWeaponBuild[], selected: boolean) {
    const targetKeys = new Set(builds.map((b) => b.sourceKey));
    setConfigs((prev) =>
      prev.map((cfg) => (targetKeys.has(cfg.sourceKey) ? { ...cfg, selected } : cfg)),
    );
  }

  function selectMobileSection(next: MobileSection, focusHeading = false) {
    setMobileSection(next);
    const isMobileLayout =
      mobileNavRef.current !== null && mobileNavRef.current.offsetParent !== null;
    if (!isMobileLayout) {
      return;
    }

    if (
      mobileScrollAnchorRef.current !== null &&
      mobileScrollAnchorRef.current.getBoundingClientRect().top < 0
    ) {
      mobileScrollAnchorRef.current.scrollIntoView({ block: 'start' });
    }

    if (focusHeading) {
      const targetHeadingRef =
        next === 'builds'
          ? pickerHeadingRef
          : next === 'customize'
            ? inspectorHeadingRef
            : outputHeadingRef;
      window.requestAnimationFrame(() => {
        targetHeadingRef.current?.focus({ preventScroll: true });
      });
    }
  }

  function renderBuildRow(build: ParsedWeaponBuild) {
    const cfg = configByKey.get(build.sourceKey);
    if (cfg === undefined) return null;
    const isActive = activeBuild?.sourceKey === build.sourceKey;
    const weapon = resolveItemNameWithOverlay(build.baseWeaponTpl, modLocale?.map);
    const customWeaponNamed =
      weapon.isCustom && weapon.displayName.toLowerCase() !== build.baseWeaponTpl.toLowerCase();
    const normalizedId = cfg.presetId.trim().toLowerCase();
    const hasIdIssue =
      exportFormat === 'presets' &&
      cfg.selected &&
      (!isValidMongoId(normalizedId) || duplicatePresetIds.has(normalizedId));
    const hasEncConflict =
      exportFormat === 'presets' &&
      cfg.selected &&
      cfg.includeEncyclopedia &&
      conflictWeaponTpls.has(build.baseWeaponTpl);
    const hasAssortError =
      exportFormat === 'assort' && cfg.selected && assortErrorKeys.has(build.sourceKey);
    const hasQuestRewardError =
      exportFormat === 'quest-rewards' &&
      cfg.selected &&
      questRewardErrorKeys.has(build.sourceKey);
    const hasWeaponBuildError =
      exportFormat === 'weapon-builds' &&
      cfg.selected &&
      weaponBuildErrorKeys.has(build.sourceKey);
    const hasCustomAssortOverride =
      exportFormat === 'assort' && assortOverrides[build.sourceKey] !== undefined;

    return (
      <li
        key={build.sourceKey}
        className={`flex items-stretch gap-1 rounded-lg border px-2 py-1 transition-colors ${
          isActive
            ? 'border-[var(--accent-amber-border)] bg-[var(--bg-elevated)]'
            : 'border-transparent hover:border-[var(--border-subtle)] hover:bg-[var(--bg-hover)]'
        }`}
      >
        <label className="flex min-h-[44px] cursor-pointer items-center px-1.5">
          <input
            type="checkbox"
            checked={cfg.selected}
            aria-label={`Include ${cfg.name} in export`}
            onChange={(e) => {
              updateConfig(build.sourceKey, { selected: e.target.checked });
            }}
            className="tactical-checkbox"
          />
        </label>

        <button
          type="button"
          onClick={() => {
            setActiveBuildKey(build.sourceKey);
            selectMobileSection('customize', true);
          }}
          aria-current={isActive ? 'true' : undefined}
          className="flex min-h-[44px] min-w-0 flex-1 items-center justify-between gap-2 rounded px-2 py-1.5 text-left"
        >
          <span className="min-w-0">
            <span className="flex items-center gap-2">
              <span
                className={`truncate text-sm font-medium ${
                  isActive
                    ? 'text-[var(--accent-amber)]'
                    : cfg.selected
                      ? 'text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)]'
                }`}
              >
                {cfg.name}
              </span>
              {hasIdIssue ||
              hasEncConflict ||
              hasAssortError ||
              hasQuestRewardError ||
              hasWeaponBuildError ? (
                <AlertTriangleIcon className="h-3.5 w-3.5 shrink-0 text-[var(--danger-text)]" />
              ) : null}
            </span>
            <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-secondary)]">
              <span
                translate={weapon.isCustom && !customWeaponNamed ? 'no' : undefined}
                className={
                  weapon.isCustom && !customWeaponNamed
                    ? 'font-mono text-[var(--warning-text)]'
                    : ''
                }
              >
                {weapon.displayName}
              </span>
              <span className="tabular-nums text-[var(--text-muted)]">
                {build.items.length} {build.items.length === 1 ? 'part' : 'parts'}
              </span>
              {build.origin === 'equipped' ? (
                <span className="rounded border border-[var(--accent-olive-border)] bg-[var(--accent-olive-bg)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--accent-olive)]">
                  Equipped
                </span>
              ) : build.origin === 'stash' ? (
                <span className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                  {build.locationLabel ?? 'Stash'}
                </span>
              ) : null}
              {!cfg.selected ? (
                <span className="rounded bg-[var(--warning-bg)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--warning-text)]">
                  Skipped
                </span>
              ) : null}
              {exportFormat === 'presets' && cfg.includeEncyclopedia ? (
                <span className="text-[var(--danger-text)]">
                  <code translate="no">_encyclopedia</code>
                </span>
              ) : null}
              {hasCustomAssortOverride ? (
                <span className="rounded bg-[var(--accent-amber-bg)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--accent-amber)]">
                  Custom offer
                </span>
              ) : null}
            </span>
          </span>

          <ChevronRightIcon
            className={`h-4 w-4 shrink-0 lg:hidden ${
              isActive ? 'text-[var(--accent-amber)]' : 'text-[var(--text-muted)]'
            }`}
          />
        </button>
      </li>
    );
  }

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      <a href="#main-workbench" className="skip-link">
        Skip to main content
      </a>

      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        aria-label="Choose SPT profile JSON file"
        onChange={handleFileInputChange}
        className="sr-only"
      />
      <input
        ref={mergeFileInputRef}
        type="file"
        accept=".json,application/json"
        aria-label="Add and merge another SPT profile or ItemPresets JSON file"
        onChange={handleMergeFileInputChange}
        className="sr-only"
      />
      <input
        ref={localeInputRef}
        type="file"
        multiple
        accept=".json,.jsonc,.sptids,application/json"
        aria-label="Load local mod en.json, .jsonc, .sptids, or WTT CustomItems files in memory"
        onChange={handleLocaleInputChange}
        className="sr-only"
      />

      <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-panel)]">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--accent-amber)]">
              <CrosshairMarkIcon className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold tracking-[-0.015em] text-[var(--text-primary)] sm:text-lg">
                SPT Preset Exporter
              </h1>
              <p className="truncate text-xs text-[var(--text-secondary)]">
                {session !== null ? (
                  <>
                    <span className="font-medium text-[var(--text-primary)]">
                      {session.sourceLabel}
                    </span>{' '}
                    <span className="tabular-nums text-[var(--text-muted)]">
                      · {session.builds.length}{' '}
                      {session.builds.length === 1 ? 'build' : 'builds'}
                    </span>
                  </>
                ) : (
                  'Turn Tarkov weapon builds into SPT mod files in your browser'
                )}
              </p>
            </div>
          </div>

          {session !== null ? (
            <div className="flex shrink-0 items-center gap-2">
              <a
                href={GITHUB_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden min-h-[38px] items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-transparent px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-amber)] md:inline-flex"
              >
                <GitHubIcon className="h-3.5 w-3.5 shrink-0" />
                <span>Source</span>
              </a>
              <button
                type="button"
                onClick={() => {
                  fileInputRef.current?.click();
                }}
                className="btn-press inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-amber)] hover:bg-[var(--bg-hover)]"
              >
                <UploadIcon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Open file</span>
                <span className="sm:hidden">Open</span>
              </button>

              <div ref={moreMenuRef} className="relative">
                <button
                  ref={moreButtonRef}
                  type="button"
                  aria-expanded={moreMenuOpen}
                  aria-controls={moreMenuId}
                  onClick={() => {
                    setMoreMenuOpen((prev) => !prev);
                  }}
                  className="btn-press inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                >
                  {modLocale !== null ? (
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 rounded-full bg-[var(--accent-olive)]"
                    />
                  ) : null}
                  <span>More</span>
                  <ChevronDownIcon className="h-3.5 w-3.5" />
                </button>

                {moreMenuOpen ? (
                  <div
                    id={moreMenuId}
                    className="absolute right-0 z-30 mt-1.5 w-56 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-panel)] p-1.5 shadow-xl"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        moreButtonRef.current?.focus();
                        mergeFileInputRef.current?.click();
                      }}
                      className="flex min-h-[38px] w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                    >
                      <LayersIcon className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                      Add / merge another file…
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        restoreMoreFocusAfterPasteRef.current = true;
                        setMoreMenuOpen(false);
                        setPasteOpen(true);
                      }}
                      className="flex min-h-[38px] w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                    >
                      <CodeIcon className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                      Paste JSON…
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        moreButtonRef.current?.focus();
                        localeInputRef.current?.click();
                      }}
                      className="flex min-h-[38px] w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                    >
                      <span className="inline-flex items-start gap-2.5">
                        <FileCodeIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                        <span className="min-w-0">
                          <span className="block">
                            {modLocale !== null ? 'Add' : 'Load'} mod IDs…
                          </span>
                          <span className="block text-[11px] font-normal text-[var(--text-muted)]">
                            <span translate="no">en.json</span> ·{' '}
                            <span translate="no">.jsonc</span> ·{' '}
                            <span translate="no">.sptids</span> · WTT
                          </span>
                        </span>
                      </span>
                      {modLocale !== null ? (
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent-olive)]"
                        />
                      ) : null}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        moreButtonRef.current?.focus();
                        regenerateAllIds();
                      }}
                      className="flex min-h-[38px] w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                    >
                      <RefreshIcon className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                      Generate new IDs for all
                    </button>

                    <div className="my-1 border-t border-[var(--border-subtle)]" />

                    <a
                      href={GITHUB_ISSUES_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => {
                        setMoreMenuOpen(false);
                      }}
                      className="flex min-h-[38px] w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-amber)]"
                    >
                      <GitHubIcon className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                      Report issue / request feature
                    </a>

                    <div className="my-1 border-t border-[var(--border-subtle)]" />

                    <button
                      type="button"
                      onClick={handleClear}
                      className="flex min-h-[38px] w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-[var(--danger-text)] hover:bg-[var(--danger-bg)]"
                    >
                      <XIcon className="h-3.5 w-3.5" />
                      Close file
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          ) : (
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-amber)]"
            >
              <GitHubIcon className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">Open source</span>
              <span className="sm:hidden">Source</span>
            </a>
          )}
        </div>
      </header>

      <main
        id="main-workbench"
        className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col px-4 py-4 sm:px-6 sm:py-5"
      >
        {isDragging && session !== null ? (
          <div
            role="status"
            className="mb-4 flex items-center gap-2.5 rounded-lg border border-dashed border-[var(--accent-amber)] bg-[var(--accent-amber-bg)] px-4 py-2.5 text-xs font-medium text-[var(--accent-amber)]"
          >
            <UploadIcon className="h-4 w-4 shrink-0" />
            <span>Drop a JSON file to open it (replaces your current builds).</span>
          </div>
        ) : null}

        {loadError !== null ? (
          <div
            role="alert"
            className="mb-4 flex items-start justify-between gap-2.5 rounded-lg border border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-3 text-xs leading-relaxed text-[var(--danger-text)]"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangleIcon className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="min-w-0 space-y-1">
                <p className="m-0">{loadError}</p>
                <p className="m-0 text-[11px] text-[var(--danger-text)]/85">
                  Think this file should load?{' '}
                  <a
                    href={GITHUB_ISSUES_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded font-medium underline underline-offset-2 transition-colors hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-amber)]"
                  >
                    Report an issue on GitHub
                  </a>{' '}
                  with a clean single-gun JSON sample instead of your full profile.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setLoadError(null);
              }}
              aria-label="Dismiss error"
              className="btn-press inline-flex h-8 w-8 shrink-0 items-center justify-center rounded text-[var(--danger-text)] hover:bg-[var(--bg-canvas)]"
            >
              <XIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : null}

        {session === null ? (
          <section
            aria-labelledby="intake-heading"
            className="mx-auto my-auto w-full max-w-2xl py-6"
          >
            <div
              className={`rounded-xl border border-dashed p-6 sm:p-8 ${
                isDragging
                  ? 'border-[var(--accent-amber)] bg-[var(--accent-amber-bg)]'
                  : 'border-[var(--border-strong)] bg-[var(--bg-panel)]'
              }`}
            >
              <div className="flex items-start gap-3">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--accent-amber)]">
                  <UploadIcon className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <h2
                    id="intake-heading"
                    className="text-lg font-semibold text-[var(--text-primary)] [text-wrap:balance]"
                  >
                    Load your SPT profile to get started
                  </h2>
                  <p className="mt-1.5 max-w-[62ch] text-sm leading-relaxed text-[var(--text-secondary)]">
                    Pick the weapon builds you want, choose a mod format, and download ready-to-use
                    files—everything stays on your computer.
                  </p>
                </div>
              </div>

              <ol className="mt-5 grid list-none gap-2.5 p-0 sm:grid-cols-3">
                <li className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5">
                  <p className="m-0 text-xs font-semibold text-[var(--accent-amber)]">1. Load</p>
                  <p className="mt-0.5 mb-0 text-xs text-[var(--text-secondary)]">
                    Drop a profile, build, or preset file
                  </p>
                </li>
                <li className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5">
                  <p className="m-0 text-xs font-semibold text-[var(--accent-amber)]">2. Pick</p>
                  <p className="mt-0.5 mb-0 text-xs text-[var(--text-secondary)]">
                    Choose saved or stash guns &amp; format
                  </p>
                </li>
                <li className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5">
                  <p className="m-0 text-xs font-semibold text-[var(--accent-amber)]">3. Export</p>
                  <p className="mt-0.5 mb-0 text-xs text-[var(--text-secondary)]">
                    Download a WTT <code translate="no">.zip</code> or JSON file
                  </p>
                </li>
              </ol>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    fileInputRef.current?.click();
                  }}
                  className="btn-press inline-flex min-h-[44px] items-center gap-2 rounded-md bg-[var(--accent-amber)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-amber-ink)] hover:bg-[var(--accent-amber-hover)]"
                >
                  <UploadIcon className="h-4 w-4" />
                  Choose a file
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setPasteOpen(true);
                  }}
                  className="btn-press inline-flex min-h-[44px] items-center gap-2 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--accent-amber)] hover:bg-[var(--bg-hover)]"
                >
                  <CodeIcon className="h-4 w-4" />
                  Paste JSON
                </button>

                <button
                  type="button"
                  onClick={() => {
                    loadJsonText(SAMPLE_PROFILE_JSON, 'sample-spt-profile.json');
                  }}
                  className="btn-press inline-flex min-h-[44px] items-center gap-2 rounded-md border border-[var(--border-subtle)] bg-transparent px-4 py-2.5 text-sm font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                >
                  Try a sample
                </button>
              </div>

              <div className="mt-6 space-y-1 border-t border-[var(--border-subtle)] pt-4 text-xs leading-relaxed text-[var(--text-muted)]">
                <p className="m-0">
                  Typical path:{' '}
                  <code translate="no" className="text-[var(--text-secondary)]">
                    SPT/user/profiles/&lt;id&gt;.json
                  </code>{' '}
                  (SPT 4.x/5.0) or{' '}
                  <code translate="no" className="text-[var(--text-secondary)]">
                    user/profiles/&lt;id&gt;.json
                  </code>{' '}
                  (SPT 3.11).
                </p>
                <p className="m-0">
                  Supports Weapon Presets, Trader Assorts, Quest Rewards, and standalone Weapon
                  Builds.
                </p>
                <p className="m-0">
                  Open source (MIT) —{' '}
                  <a
                    href={GITHUB_REPO_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded font-medium text-[var(--text-secondary)] underline decoration-[var(--border-strong)] underline-offset-4 transition-colors hover:text-[var(--accent-amber)] hover:decoration-[var(--accent-amber)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-amber)]"
                  >
                    view the source on GitHub
                  </a>{' '}
                  or{' '}
                  <a
                    href={GITHUB_ISSUES_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded font-medium text-[var(--text-secondary)] underline decoration-[var(--border-strong)] underline-offset-4 transition-colors hover:text-[var(--accent-amber)] hover:decoration-[var(--accent-amber)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-amber)]"
                  >
                    report an issue or request a feature
                  </a>
                  .
                </p>
              </div>
            </div>
          </section>
        ) : (
          <div className="flex flex-1 flex-col gap-4">
            <section
              aria-label="Output format"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-3.5 py-2.5 sm:px-4 sm:py-3"
            >
              <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
                  <span className="shrink-0 text-xs font-semibold tracking-wide text-[var(--text-muted)] uppercase">
                    Export as
                  </span>
                  <fieldset className="m-0 border-0 p-0">
                    <legend className="sr-only">Export format</legend>
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                      {EXPORT_FORMAT_OPTIONS.map((opt) => {
                        const checked = exportFormat === opt.id;
                        const radioId = `${formatRadioPrefix}-format-${opt.id}`;
                        return (
                          <label
                            key={opt.id}
                            htmlFor={radioId}
                            className={`flex min-h-[36px] cursor-pointer items-center justify-center rounded-md border px-2.5 py-1.5 text-center text-xs font-medium whitespace-nowrap transition-colors sm:px-3 ${
                              checked
                                ? 'border-[var(--accent-amber)] bg-[var(--accent-amber-bg)] text-[var(--accent-amber)]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            <input
                              id={radioId}
                              type="radio"
                              name={`${formatRadioPrefix}-exportFormat`}
                              value={opt.id}
                              checked={checked}
                              onChange={() => {
                                setExportFormat(opt.id);
                              }}
                              className="sr-only"
                            />
                            {opt.label}
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                </div>

                <p className="m-0 text-xs leading-snug text-[var(--text-secondary)]">
                  {EXPORT_FORMAT_HINTS[exportFormat]}
                </p>
              </div>
            </section>

            <div ref={mobileScrollAnchorRef} className="-mb-4 scroll-mt-2 lg:hidden" />

            <nav
              ref={mobileNavRef}
              aria-label="Workbench sections"
              className="sticky top-2 z-20 grid grid-cols-3 gap-1 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-panel-header)] p-1 shadow-md lg:hidden"
            >
              <button
                type="button"
                aria-current={mobileSection === 'builds' ? 'step' : undefined}
                onClick={() => {
                  selectMobileSection('builds');
                }}
                className={`btn-press flex min-h-[40px] min-w-0 items-center justify-center gap-1 overflow-hidden rounded-lg px-1.5 text-xs font-medium whitespace-nowrap ${
                  mobileSection === 'builds'
                    ? 'bg-[var(--accent-amber)] font-semibold text-[var(--accent-amber-ink)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span className="truncate">1. Builds</span>
                <span
                  className={`shrink-0 tabular-nums text-[11px] ${
                    mobileSection === 'builds'
                      ? 'text-[var(--accent-amber-ink)]/80'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {selectedCount}/{configs.length}
                </span>
              </button>

              <button
                type="button"
                aria-current={mobileSection === 'customize' ? 'step' : undefined}
                onClick={() => {
                  selectMobileSection('customize');
                }}
                className={`btn-press flex min-h-[40px] min-w-0 items-center justify-center gap-1 overflow-hidden rounded-lg px-1.5 text-xs font-medium whitespace-nowrap ${
                  mobileSection === 'customize'
                    ? 'bg-[var(--accent-amber)] font-semibold text-[var(--accent-amber-ink)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span className="truncate">2. Customize</span>
                {activeBuildHasIssue ? (
                  <>
                    <span
                      aria-hidden="true"
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        mobileSection === 'customize'
                          ? 'bg-[var(--accent-amber-ink)]'
                          : 'bg-[var(--danger-text)]'
                      }`}
                    />
                    <span className="sr-only"> (needs attention)</span>
                  </>
                ) : null}
              </button>

              <button
                type="button"
                aria-current={mobileSection === 'export' ? 'step' : undefined}
                onClick={() => {
                  selectMobileSection('export');
                }}
                className={`btn-press flex min-h-[40px] min-w-0 items-center justify-center gap-1 overflow-hidden rounded-lg px-1.5 text-xs font-medium whitespace-nowrap ${
                  mobileSection === 'export'
                    ? 'bg-[var(--accent-amber)] font-semibold text-[var(--accent-amber-ink)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span className="truncate">3. Export</span>
                {exportHasErrors ? (
                  <>
                    <span
                      aria-hidden="true"
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        mobileSection === 'export'
                          ? 'bg-[var(--accent-amber-ink)]'
                          : 'bg-[var(--danger-text)]'
                      }`}
                    />
                    <span className="sr-only"> (has errors)</span>
                  </>
                ) : null}
              </button>
            </nav>

            <div className="grid flex-1 items-start gap-5 lg:grid-cols-[minmax(380px,46%)_1fr]">
              <div className="flex min-w-0 flex-col gap-5">
                <section
                  aria-labelledby="picker-heading"
                  className={`min-w-0 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] ${
                    mobileSection === 'builds' ? 'block' : 'hidden lg:block'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-panel-header)] px-4 py-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <LayersIcon className="h-4 w-4 text-[var(--accent-amber)]" />
                      <div className="min-w-0">
                        <h2
                          ref={pickerHeadingRef}
                          id="picker-heading"
                          tabIndex={-1}
                          className="rounded text-sm font-semibold tracking-[-0.01em] text-[var(--text-primary)]"
                        >
                          1. Pick builds
                        </h2>
                        <p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                          {FORMAT_LABELS[session.sourceFormat]} ·{' '}
                          <span className="tabular-nums">
                            {selectedCount} of {configs.length} selected
                          </span>
                        </p>
                      </div>
                    </div>

                    <label
                      htmlFor={selectAllId}
                      className="inline-flex min-h-[36px] cursor-pointer items-center gap-2 rounded-md px-1.5 text-xs font-medium text-[var(--text-primary)]"
                    >
                      <input
                        ref={selectAllRef}
                        id={selectAllId}
                        type="checkbox"
                        checked={allSelected}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setConfigs((prev) => prev.map((cfg) => ({ ...cfg, selected: checked })));
                        }}
                        className="tactical-checkbox"
                      />
                      <span>Select all</span>
                    </label>
                  </div>

                  {modLocale !== null ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--accent-olive-bg)] px-4 py-2 text-xs text-[var(--accent-olive)]">
                      <span className="truncate">
                        {modLocale.count > 0 ? 'Mod names from' : 'Mod IDs from'}{' '}
                        <strong className="font-semibold">
                          {formatModLocaleSourceLabel(modLocale.fileNames)}
                        </strong>{' '}
                        (
                        {modLocale.count > 0 ? (
                          <>
                            <span className="tabular-nums">
                              {modLocale.count.toLocaleString('en-US')}
                            </span>{' '}
                            {modLocale.count === 1 ? 'entry' : 'entries'}
                          </>
                        ) : null}
                        {modLocale.count > 0 && modLocale.weaponTpls.length > 0 ? ' · ' : null}
                        {modLocale.weaponTpls.length > 0 ? (
                          <>
                            <span className="tabular-nums">
                              {modLocale.weaponTpls.length.toLocaleString('en-US')}
                            </span>{' '}
                            {modLocale.weaponTpls.length === 1 ? 'weapon' : 'weapons'}
                          </>
                        ) : null}
                        {' · memory only)'}
                      </span>
                      <button
                        type="button"
                        onClick={handleClearModLocale}
                        className="btn-press inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded border border-[var(--accent-olive-border)] bg-[var(--bg-panel)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      >
                        <XIcon className="h-3 w-3" />
                        Clear
                      </button>
                    </div>
                  ) : null}

                  {session.parseWarnings.length > 0 ? (
                    <div className="space-y-1.5 border-b border-[var(--border-subtle)] bg-[var(--warning-bg)] px-4 py-2.5 text-xs text-[var(--warning-text)]">
                      {session.parseWarnings.map((warn, index) => (
                        <p key={`${index}-${warn}`} className="m-0">
                          {warn}
                        </p>
                      ))}
                    </div>
                  ) : null}

                  {session.builds.length > 3 ? (
                    <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2">
                      <search className="w-full">
                        <label htmlFor={filterInputId} className="sr-only">
                          Filter weapon builds
                        </label>
                        <input
                          id={filterInputId}
                          name="buildFilter"
                          type="search"
                          autoComplete="off"
                          autoCorrect="off"
                          autoCapitalize="none"
                          spellCheck={false}
                          value={searchQuery}
                          onChange={(e) => {
                            setSearchQuery(e.target.value);
                          }}
                          placeholder="Search builds by name, weapon, or location…"
                          className="block min-h-[36px] w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] hover:border-[var(--border-strong)]"
                        />
                      </search>
                    </div>
                  ) : null}

                  {hasInventoryBuilds ? (
                    <div className="workbench-scroll max-h-[380px] space-y-3 overflow-y-auto p-2.5">
                      {filteredBuilds.length === 0 ? (
                        <p className="px-4 py-6 text-center text-xs text-[var(--text-secondary)]">
                          No builds match “{searchQuery}”.
                        </p>
                      ) : (
                        <>
                          {filteredSavedBuilds.length > 0 ? (
                            <div>
                              <div className="mb-1.5 flex items-center justify-between gap-2 px-2">
                                <h3 className="text-[11px] font-semibold tracking-wide text-[var(--text-muted)] uppercase">
                                  Saved builds{' '}
                                  <span className="tabular-nums">
                                    ({filteredSavedBuilds.length})
                                  </span>
                                </h3>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const anyUnselected = filteredSavedBuilds.some(
                                      (b) => !(configByKey.get(b.sourceKey)?.selected ?? false),
                                    );
                                    setBuildsSelected(filteredSavedBuilds, anyUnselected);
                                  }}
                                  className="rounded px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                                >
                                  {filteredSavedBuilds.some(
                                    (b) => !(configByKey.get(b.sourceKey)?.selected ?? false),
                                  )
                                    ? 'Select group'
                                    : 'Skip group'}
                                </button>
                              </div>
                              <ul
                                aria-label="Saved weapon builds"
                                className="m-0 list-none space-y-1 p-0"
                              >
                                {filteredSavedBuilds.map((build) => renderBuildRow(build))}
                              </ul>
                            </div>
                          ) : null}

                          {filteredInventoryBuilds.length > 0 ? (
                            <div
                              className={
                                filteredSavedBuilds.length > 0
                                  ? 'border-t border-[var(--border-subtle)] pt-3'
                                  : ''
                              }
                            >
                              <div className="mb-1.5 flex items-center justify-between gap-2 px-2">
                                <h3 className="text-[11px] font-semibold tracking-wide text-[var(--text-muted)] uppercase">
                                  Stash &amp; equipped{' '}
                                  <span className="tabular-nums">
                                    ({filteredInventoryBuilds.length})
                                  </span>
                                </h3>
                                {hasSavedBuilds ? (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const anyUnselected = filteredInventoryBuilds.some(
                                        (b) => !(configByKey.get(b.sourceKey)?.selected ?? false),
                                      );
                                      setBuildsSelected(filteredInventoryBuilds, anyUnselected);
                                    }}
                                    className="rounded px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                                  >
                                    {filteredInventoryBuilds.some(
                                      (b) => !(configByKey.get(b.sourceKey)?.selected ?? false),
                                    )
                                      ? 'Select group'
                                      : 'Skip group'}
                                  </button>
                                ) : null}
                              </div>
                              <ul
                                aria-label="Stash and equipped weapons"
                                className="m-0 list-none space-y-1 p-0"
                              >
                                {filteredInventoryBuilds.map((build) => renderBuildRow(build))}
                              </ul>
                            </div>
                          ) : null}
                        </>
                      )}
                    </div>
                  ) : (
                    <ul
                      aria-label="Weapon builds"
                      className="workbench-scroll m-0 max-h-[340px] list-none space-y-1 overflow-y-auto p-2.5"
                    >
                      {filteredBuilds.length === 0 ? (
                        <li className="px-4 py-6 text-center text-xs text-[var(--text-secondary)]">
                          No builds match “{searchQuery}”.
                        </li>
                      ) : (
                        filteredBuilds.map((build) => renderBuildRow(build))
                      )}
                    </ul>
                  )}

                  {customDependencies.length > 0 ? (
                    <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5">
                      <details className="workbench-disclosure rounded-lg border border-[var(--warning-border)] bg-[var(--bg-panel)]">
                        <summary className="flex min-h-[38px] cursor-pointer list-none items-center justify-between gap-2 px-3 py-1.5 text-xs font-medium text-[var(--warning-text)] select-none hover:bg-[var(--bg-hover)]">
                          <span className="inline-flex items-center gap-2">
                            <ChevronRightIcon className="disclosure-chevron h-3.5 w-3.5 text-[var(--text-muted)]" />
                            <span>
                              Custom mod parts{' '}
                              <span className="tabular-nums">({customDependencies.length})</span>
                            </span>
                          </span>
                          <span className="text-[11px] font-normal text-[var(--text-secondary)]">
                            Non-vanilla IDs
                          </span>
                        </summary>
                        <div className="space-y-2.5 border-t border-[var(--border-subtle)] p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="m-0 text-xs text-[var(--text-secondary)]">
                              Your selected builds require these custom mod parts.
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  localeInputRef.current?.click();
                                }}
                                className="btn-press inline-flex min-h-[32px] items-center gap-1.5 rounded-md border border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] px-2.5 py-1 text-xs font-medium text-[var(--accent-amber)] hover:border-[var(--accent-amber)]"
                              >
                                <FileCodeIcon className="h-3.5 w-3.5" />
                                {modLocale !== null ? 'Add mod IDs…' : 'Load mod IDs…'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  void handleCopyCustomDeps();
                                }}
                                className="btn-press inline-flex min-h-[32px] items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-amber)] hover:bg-[var(--bg-hover)]"
                              >
                                {copiedDeps === 'copied' ? (
                                  <>
                                    <CheckIcon className="h-3.5 w-3.5 text-[var(--accent-olive)]" />
                                    Copied IDs
                                  </>
                                ) : copiedDeps === 'failed' ? (
                                  <>
                                    <AlertTriangleIcon className="h-3.5 w-3.5 text-[var(--danger-text)]" />
                                    Copy failed
                                  </>
                                ) : (
                                  <>
                                    <ClipboardIcon className="h-3.5 w-3.5" />
                                    Copy IDs
                                  </>
                                )}
                              </button>
                            </div>
                          </div>
                          <div className="space-y-1.5">
                            <p className="m-0 text-[11px] text-[var(--text-muted)]">
                              Name parts and detect stripped custom stash weapons with either
                              option:
                            </p>
                            <div className="divide-y divide-[var(--border-subtle)] rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
                              <div className="px-2.5 py-2">
                                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                                  <span className="text-[11px] font-semibold text-[var(--text-primary)]">
                                    Single mod
                                  </span>
                                  <span className="rounded bg-[var(--bg-panel)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                                    No extra tools
                                  </span>
                                </div>
                                <p className="mt-1 mb-0 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                                  Load a mod&apos;s{' '}
                                  <code
                                    translate="no"
                                    className="rounded bg-[var(--bg-canvas)] px-1 py-0.5 text-[10.5px] text-[var(--text-primary)]"
                                  >
                                    en.json(c)
                                  </code>{' '}
                                  or WTT{' '}
                                  <code
                                    translate="no"
                                    className="rounded bg-[var(--bg-canvas)] px-1 py-0.5 text-[10.5px] text-[var(--text-primary)]"
                                  >
                                    CustomItems
                                  </code>{' '}
                                  file directly above.
                                </p>
                              </div>
                              <div className="px-2.5 py-2">
                                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                                  <span className="text-[11px] font-semibold text-[var(--text-primary)]">
                                    All mods at once
                                  </span>
                                  <span className="text-[10.5px] text-[var(--text-muted)]">
                                    VS Code ·{' '}
                                    <a
                                      href="https://github.com/TerribleTurtle/spt-id-lens#custom-ids-sptidsjsonc"
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="rounded font-medium text-[var(--text-secondary)] underline decoration-[var(--border-strong)] underline-offset-2 transition-colors hover:text-[var(--accent-amber)] hover:decoration-[var(--accent-amber)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-amber)]"
                                    >
                                      SPT ID Lens
                                    </a>
                                  </span>
                                </div>
                                <ol className="mt-1.5 mb-0 list-decimal space-y-1.5 pl-4 text-[11px] leading-5 text-[var(--text-secondary)] marker:text-[var(--text-muted)]">
                                  <li>
                                    In VS Code, press{' '}
                                    <kbd
                                      translate="no"
                                      className="rounded border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-1 py-0.5 font-mono text-[10px] text-[var(--text-primary)]"
                                    >
                                      Ctrl+Shift+P
                                    </kbd>{' '}
                                    (or{' '}
                                    <kbd
                                      translate="no"
                                      className="rounded border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-1 py-0.5 font-mono text-[10px] text-[var(--text-primary)]"
                                    >
                                      F1
                                    </kbd>
                                    ) and run{' '}
                                    <code
                                      translate="no"
                                      className="box-decoration-clone break-words rounded bg-[var(--bg-canvas)] px-1 py-0.5 text-[10.5px] text-[var(--text-primary)]"
                                    >
                                      SPT ID Lens: Export .sptids.jsonc from Mod
                                    </code>
                                    .
                                  </li>
                                  <li>
                                    Pick your{' '}
                                    <code
                                      translate="no"
                                      className="rounded bg-[var(--bg-canvas)] px-1 py-0.5 text-[10.5px] text-[var(--text-primary)]"
                                    >
                                      user/mods/
                                    </code>{' '}
                                    folder to generate{' '}
                                    <code
                                      translate="no"
                                      className="rounded bg-[var(--bg-canvas)] px-1 py-0.5 text-[10.5px] text-[var(--text-primary)]"
                                    >
                                      .sptids.jsonc
                                    </code>
                                    .
                                  </li>
                                  <li>
                                    Load{' '}
                                    <code
                                      translate="no"
                                      className="break-words rounded bg-[var(--bg-canvas)] px-1 py-0.5 text-[10.5px] text-[var(--text-primary)]"
                                    >
                                      user/mods/.sptids.jsonc
                                    </code>{' '}
                                    above.
                                  </li>
                                </ol>
                              </div>
                            </div>
                          </div>
                          <ul className="workbench-scroll m-0 max-h-36 list-none space-y-1 overflow-y-auto rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2">
                            {customDependencies.map((dep) => (
                              <li
                                key={dep.tplId}
                                className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 px-1.5 py-0.5 text-xs"
                              >
                                <span className="min-w-0">
                                  <code
                                    translate="no"
                                    className="font-mono text-[var(--warning-text)]"
                                  >
                                    {dep.tplId}
                                  </code>
                                  {dep.resolvedFromLocale ? (
                                    <span className="ml-2 text-[var(--text-primary)]">
                                      {dep.displayName}
                                    </span>
                                  ) : null}
                                </span>
                                <span className="shrink-0 tabular-nums text-[11px] text-[var(--text-muted)]">
                                  {dep.buildCount} {dep.buildCount === 1 ? 'build' : 'builds'}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </details>
                    </div>
                  ) : null}

                  <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-panel-header)] p-3 lg:hidden">
                    <button
                      type="button"
                      onClick={() => {
                        selectMobileSection('export', true);
                      }}
                      className="btn-press flex min-h-[42px] w-full items-center justify-center gap-2 rounded-md bg-[var(--accent-amber)] px-4 py-2 text-xs font-semibold text-[var(--accent-amber-ink)] hover:bg-[var(--accent-amber-hover)]"
                    >
                      <span>
                        Continue to Export ({selectedCount}{' '}
                        {selectedCount === 1 ? 'build' : 'builds'})
                      </span>
                      <ArrowRightIcon className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </section>

                {activeBuild !== null && activeConfig !== null ? (
                  <div className={mobileSection === 'customize' ? 'block' : 'hidden lg:block'}>
                    <BuildInspector
                      key={activeBuild.sourceKey}
                      build={activeBuild}
                      config={activeConfig}
                      exportFormat={exportFormat}
                      assortDefaults={assortDefaults}
                      assortOverride={assortOverrides[activeBuild.sourceKey]}
                      {...(modLocale !== null ? { customNameOverlay: modLocale.map } : {})}
                      isDuplicateId={duplicatePresetIds.has(
                        activeConfig.presetId.trim().toLowerCase(),
                      )}
                      hasEncyclopediaConflict={conflictWeaponTpls.has(activeBuild.baseWeaponTpl)}
                      headingRef={inspectorHeadingRef}
                      onBackToBuilds={() => {
                        selectMobileSection('builds', true);
                      }}
                      onChange={(patch) => {
                        updateConfig(activeBuild.sourceKey, patch);
                        if (patch.selected !== undefined) {
                          setAnnouncement(
                            patch.selected
                              ? `Included ${activeConfig.name} in export.`
                              : `Skipped ${activeConfig.name} in export.`,
                          );
                        }
                      }}
                      onAssortOverrideChange={(override) => {
                        updateAssortOverride(activeBuild.sourceKey, override);
                      }}
                      onRegenerateBuildIds={() => {
                        regenerateSingleBuildIds(activeBuild.sourceKey);
                      }}
                    />
                  </div>
                ) : null}
              </div>

              <div
                className={`min-w-0 lg:sticky lg:top-4 ${
                  mobileSection === 'export' ? 'block' : 'hidden lg:block'
                }`}
              >
                <ExportPreview
                  headingRef={outputHeadingRef}
                  exportFormat={exportFormat}
                  baseFilename={baseFilename}
                  onBaseFilenameChange={setBaseFilename}
                  includeAssortInPresetsZip={includeAssortInPresetsZip}
                  onIncludeAssortInPresetsZipChange={setIncludeAssortInPresetsZip}
                  includePresetsInAssortZip={includePresetsInAssortZip}
                  onIncludePresetsInAssortZipChange={setIncludePresetsInAssortZip}
                  conversion={conversion}
                  assortConversion={assortConversion}
                  wttBundleAssortConversion={wttBundleAssortConversion}
                  assortOptions={assortOptions}
                  customTraderId={customTraderId}
                  useCustomTraderId={useCustomTraderId}
                  onAssortModeChange={setAssortMode}
                  onTraderAliasChange={setTraderAlias}
                  onToggleCustomTraderId={setUseCustomTraderId}
                  onCustomTraderIdChange={setCustomTraderId}
                  onAssortDefaultsChange={setAssortDefaults}
                  questRewardConversion={questRewardConversion}
                  questRewardOptions={questRewardOptions}
                  onQuestRewardOptionsChange={setQuestRewardOptions}
                  weaponBuildConversion={weaponBuildConversion}
                  weaponBuildOptions={weaponBuildOptions}
                  onWeaponBuildOptionsChange={setWeaponBuildOptions}
                  activeTab={activeTab}
                  onTabChange={setActiveTab}
                  onAnnounce={setAnnouncement}
                  {...(modLocale !== null ? { customNameOverlay: modLocale.map } : {})}
                />
              </div>
            </div>
          </div>
        )}
      </main>

      <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-panel)] px-4 py-3 text-xs text-[var(--text-secondary)] sm:px-6">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>Everything runs in your browser — your files are never uploaded.</span>
            <span aria-hidden="true" className="hidden text-[var(--border-strong)] sm:inline">
              ·
            </span>
            <span className="tabular-nums text-[var(--text-muted)]">
              SPT 3.11 / 4.x / 5.0 &amp; WTT-CommonLib · {bundledCount.toLocaleString('en-US')} item
              names built in
            </span>
          </div>

          <nav aria-label="Project links" className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <a
              href="https://github.com/TerribleTurtle/spt-id-lens"
              target="_blank"
              rel="noopener noreferrer"
              className="rounded font-medium text-[var(--text-secondary)] underline decoration-[var(--border-strong)] underline-offset-4 transition-colors hover:text-[var(--accent-amber)] hover:decoration-[var(--accent-amber)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-amber)]"
            >
              SPT ID Lens
            </a>
            <span aria-hidden="true" className="text-[var(--border-strong)]">
              ·
            </span>
            <a
              href="https://github.com/TerribleTurtle/spt-data-diff"
              target="_blank"
              rel="noopener noreferrer"
              className="rounded font-medium text-[var(--text-secondary)] underline decoration-[var(--border-strong)] underline-offset-4 transition-colors hover:text-[var(--accent-amber)] hover:decoration-[var(--accent-amber)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-amber)]"
            >
              SPT Data Diff
            </a>
            <span aria-hidden="true" className="text-[var(--border-strong)]">
              ·
            </span>
            <a
              href="https://terribleturtles.dev"
              target="_blank"
              rel="noopener noreferrer"
              className="rounded font-medium text-[var(--text-secondary)] underline decoration-[var(--border-strong)] underline-offset-4 transition-colors hover:text-[var(--accent-amber)] hover:decoration-[var(--accent-amber)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-amber)]"
            >
              terribleturtles.dev
            </a>
            <span aria-hidden="true" className="text-[var(--border-strong)]">
              ·
            </span>
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded font-medium text-[var(--text-secondary)] underline decoration-[var(--border-strong)] underline-offset-4 transition-colors hover:text-[var(--accent-amber)] hover:decoration-[var(--accent-amber)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-amber)]"
            >
              Open source (MIT)
            </a>
            <span aria-hidden="true" className="text-[var(--border-strong)]">
              ·
            </span>
            <a
              href={GITHUB_ISSUES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded font-medium text-[var(--text-secondary)] underline decoration-[var(--border-strong)] underline-offset-4 transition-colors hover:text-[var(--accent-amber)] hover:decoration-[var(--accent-amber)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-amber)]"
            >
              Report an issue
            </a>
            <span aria-hidden="true" className="text-[var(--border-strong)]">
              ·
            </span>
            <a
              href="https://ko-fi.com/terribleturtles"
              target="_blank"
              rel="noopener noreferrer"
              className="rounded font-medium text-[var(--text-secondary)] underline decoration-[var(--border-strong)] underline-offset-4 transition-colors hover:text-[var(--accent-amber)] hover:decoration-[var(--accent-amber)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-amber)]"
            >
              Ko-fi
            </a>
          </nav>
        </div>
      </footer>

      <PasteJsonDialog
        open={pasteOpen}
        hasActiveSession={session !== null}
        onClose={() => {
          setPasteOpen(false);
          if (restoreMoreFocusAfterPasteRef.current) {
            restoreMoreFocusAfterPasteRef.current = false;
            window.requestAnimationFrame(() => {
              moreButtonRef.current?.focus();
            });
          }
        }}
        onImport={(rawJson) => loadJsonText(rawJson, 'pasted JSON', false)}
        onMerge={(rawJson) => mergeJsonText(rawJson, 'pasted JSON', false)}
      />
    </div>
  );
}
