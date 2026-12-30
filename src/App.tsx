import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { BuildInspector } from './components/BuildInspector';
import { ExportPreview, type ExportTabId } from './components/ExportPreview';
import {
  AlertTriangleIcon,
  CodeIcon,
  CrosshairMarkIcon,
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
import { getBundledItemCount, resolveItemName } from './core/itemNames';
import {
  createMongoIdGenerator,
  isValidMongoId,
  mintRandomSeedHex,
} from './core/mongoId';
import { MAX_PROFILE_BYTES, parseWeaponBuilds } from './core/parseProfile';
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
} from './core/types';

interface LoadedSession {
  readonly sourceLabel: string;
  readonly sourceFormat: ProfileSourceFormat;
  readonly builds: readonly ParsedWeaponBuild[];
  readonly parseWarnings: readonly string[];
}

const FORMAT_LABELS: Readonly<Record<ProfileSourceFormat, string>> = {
  'spt-profile': 'SPT Profile',
  'legacy-profile': 'Legacy Profile',
  userbuilds: 'UserBuilds',
  'build-array': 'Weapon Build List',
  'single-build': 'Single Weapon Build',
  'item-presets': 'ItemPresets JSON',
};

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
  const [searchQuery, setSearchQuery] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [announcement, setAnnouncement] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const selectAllRef = useRef<HTMLInputElement | null>(null);
  const filterInputId = useId();
  const selectAllId = useId();

  const bundledCount = useMemo(() => getBundledItemCount(), []);

  function loadJsonText(rawText: string, sourceLabel: string, showPageError = true): string | null {
    const result = parseWeaponBuilds(rawText);
    if (!result.ok) {
      if (showPageError) {
        setLoadError(result.error);
      }
      return result.error;
    }

    const freshConfigs = createInitialConfigs(result.builds);
    setSession({
      sourceLabel,
      sourceFormat: result.sourceFormat,
      builds: result.builds,
      parseWarnings: result.warnings,
    });
    setConfigs(freshConfigs);
    setAssortOverrides({});
    setActiveBuildKey(result.builds[0]?.sourceKey ?? null);
    setSearchQuery('');
    setLoadError(null);
    setAnnouncement(
      `Loaded ${result.builds.length} weapon ${result.builds.length === 1 ? 'build' : 'builds'} from ${sourceLabel}.`,
    );
    return null;
  }

  async function handleFileLoad(file: File) {
    if (file.size > MAX_PROFILE_BYTES) {
      setLoadError(
        `“${file.name}” is larger than 50 MB. SPT profile JSON files are normally under 10 MB—check that you picked the right file.`,
      );
      return;
    }

    try {
      const text = await file.text();
      loadJsonText(text, file.name);
    } catch {
      setLoadError(`Could not read “${file.name}”. Check that it is a valid UTF-8 JSON file.`);
    }
  }

  function handleFileInputChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file !== undefined) {
      void handleFileLoad(file);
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

  const assortErrorKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const err of assortConversion.errors) {
      if (err.sourceKey !== undefined) {
        keys.add(err.sourceKey);
      }
    }
    return keys;
  }, [assortConversion.errors]);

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

  const filteredBuilds = useMemo(() => {
    if (session === null) return [];
    const q = searchQuery.trim().toLowerCase();
    if (q.length === 0) return session.builds;
    return session.builds.filter((build) => {
      const cfg = configByKey.get(build.sourceKey);
      const weaponName = resolveItemName(build.baseWeaponTpl).displayName.toLowerCase();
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
  }, [session, searchQuery, configByKey]);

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

  function setBuildsSelected(builds: readonly ParsedWeaponBuild[], selected: boolean) {
    const targetKeys = new Set(builds.map((b) => b.sourceKey));
    setConfigs((prev) =>
      prev.map((cfg) => (targetKeys.has(cfg.sourceKey) ? { ...cfg, selected } : cfg)),
    );
  }

  function renderBuildRow(build: ParsedWeaponBuild) {
    const cfg = configByKey.get(build.sourceKey);
    if (cfg === undefined) return null;
    const isActive = activeBuild?.sourceKey === build.sourceKey;
    const weapon = resolveItemName(build.baseWeaponTpl);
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
              {hasIdIssue || hasEncConflict || hasAssortError ? (
                <AlertTriangleIcon className="h-3.5 w-3.5 shrink-0 text-[var(--danger-text)]" />
              ) : null}
            </span>
            <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-secondary)]">
              <span
                translate={weapon.isCustom ? 'no' : undefined}
                className={weapon.isCustom ? 'font-mono text-[var(--warning-text)]' : ''}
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

          {isActive ? (
            <span className="shrink-0 rounded-full border border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--accent-amber)]">
              Editing
            </span>
          ) : null}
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

      <div role="status" aria-live="polite" className="sr-only">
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

      <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-panel)]">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--accent-amber)]">
              <CrosshairMarkIcon className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-base font-semibold tracking-[-0.015em] text-[var(--text-primary)] sm:text-lg">
                SPT Preset Exporter
              </h1>
              <p className="truncate text-xs text-[var(--text-secondary)]">
                Turn SPT weapon builds and stash guns into presets or trader assorts
              </p>
            </div>
          </div>

          {session !== null ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  fileInputRef.current?.click();
                }}
                className="btn-press inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-amber)] hover:bg-[var(--bg-hover)]"
              >
                <UploadIcon className="h-3.5 w-3.5" />
                Open File
              </button>
              <button
                type="button"
                onClick={() => {
                  setPasteOpen(true);
                }}
                className="btn-press inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-amber)] hover:bg-[var(--bg-hover)]"
              >
                <CodeIcon className="h-3.5 w-3.5" />
                Paste JSON
              </button>
              <button
                type="button"
                onClick={handleClear}
                className="btn-press inline-flex min-h-[38px] items-center rounded-md border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
              >
                Clear
              </button>
            </div>
          ) : null}
        </div>
      </header>

      <main
        id="main-workbench"
        className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col px-4 py-5 sm:px-6 sm:py-6"
      >
        {isDragging && session !== null ? (
          <div
            role="status"
            className="mb-4 flex items-center gap-2.5 rounded-lg border border-dashed border-[var(--accent-amber)] bg-[var(--accent-amber-bg)] px-4 py-2.5 text-xs font-medium text-[var(--accent-amber)]"
          >
            <UploadIcon className="h-4 w-4 shrink-0" />
            <span>Drop a JSON file to load a different profile.</span>
          </div>
        ) : null}

        {loadError !== null ? (
          <div
            role="alert"
            className="mb-4 flex items-start justify-between gap-2.5 rounded-lg border border-[var(--danger-border)] bg-[var(--danger-bg)] px-4 py-3 text-xs leading-relaxed text-[var(--danger-text)]"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangleIcon className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{loadError}</span>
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
                    Drop your SPT profile here
                  </h2>
                  <p className="mt-1.5 max-w-[65ch] text-sm leading-relaxed text-[var(--text-secondary)]">
                    Pulls out your saved weapon builds and PMC stash/equipped guns so you can export{' '}
                    <code translate="no">ItemPresets</code> or Trader Assort files. Works with SPT
                    3.11, 4.x, and 5.0 profiles, single build exports, or{' '}
                    <code translate="no">ItemPresets</code> files. Everything stays on your
                    computer.
                  </p>
                </div>
              </div>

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

              <p className="mt-6 border-t border-[var(--border-subtle)] pt-4 text-xs leading-relaxed text-[var(--text-muted)]">
                Fresh IDs, cleaned-up stash data, and custom mod parts are handled automatically.
              </p>
            </div>
          </section>
        ) : (
          <div className="grid flex-1 items-start gap-5 lg:grid-cols-[minmax(380px,46%)_1fr]">
            <div className="flex min-w-0 flex-col gap-5">
              <section
                aria-labelledby="picker-heading"
                className="min-w-0 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-panel-header)] px-4 py-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <LayersIcon className="h-4 w-4 text-[var(--accent-amber)]" />
                    <div className="min-w-0">
                      <h2
                        id="picker-heading"
                        className="text-sm font-semibold tracking-[-0.01em] text-[var(--text-primary)]"
                      >
                        Weapon builds
                      </h2>
                      <p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                        <span className="font-medium text-[var(--text-primary)]">
                          {session.sourceLabel}
                        </span>
                        {' · '}
                        {FORMAT_LABELS[session.sourceFormat]} ·{' '}
                        <span className="tabular-nums">
                          {session.builds.length}{' '}
                          {session.builds.length === 1 ? 'build' : 'builds'}
                        </span>
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={regenerateAllIds}
                    className="btn-press inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-amber)] hover:bg-[var(--bg-hover)]"
                  >
                    <RefreshIcon className="h-3.5 w-3.5" />
                    New IDs for all
                  </button>
                </div>

                {session.parseWarnings.length > 0 ? (
                  <div className="space-y-1.5 border-b border-[var(--border-subtle)] bg-[var(--warning-bg)] px-4 py-2.5 text-xs text-[var(--warning-text)]">
                    {session.parseWarnings.map((warn, index) => (
                      <p key={`${index}-${warn}`} className="m-0">
                        {warn}
                      </p>
                    ))}
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2">
                  <label
                    htmlFor={selectAllId}
                    className="inline-flex min-h-[40px] cursor-pointer items-center gap-2.5 text-xs font-medium text-[var(--text-primary)]"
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
                    <span className="tabular-nums">
                      Select all ({selectedCount}/{configs.length})
                    </span>
                  </label>

                  {session.builds.length > 3 ? (
                    <search className="min-w-[160px] flex-1 sm:max-w-[230px]">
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
                        placeholder="Search builds…"
                        className="block min-h-[36px] w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] hover:border-[var(--border-strong)]"
                      />
                    </search>
                  ) : null}
                </div>

                {hasInventoryBuilds ? (
                  <div className="workbench-scroll max-h-[360px] space-y-3 overflow-y-auto p-2.5">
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
                                Saved Builds{' '}
                                <span className="tabular-nums">({filteredSavedBuilds.length})</span>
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
                              className="m-0 list-none space-y-1.5 p-0"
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
                                Stash &amp; Equipped{' '}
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
                              className="m-0 list-none space-y-1.5 p-0"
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
                    className="workbench-scroll m-0 max-h-[320px] list-none space-y-1.5 overflow-y-auto p-2.5"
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
              </section>

              {activeBuild !== null && activeConfig !== null ? (
                <BuildInspector
                  key={activeBuild.sourceKey}
                  build={activeBuild}
                  config={activeConfig}
                  exportFormat={exportFormat}
                  assortDefaults={assortDefaults}
                  assortOverride={assortOverrides[activeBuild.sourceKey]}
                  isDuplicateId={duplicatePresetIds.has(activeConfig.presetId.trim().toLowerCase())}
                  hasEncyclopediaConflict={conflictWeaponTpls.has(activeBuild.baseWeaponTpl)}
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
              ) : null}
            </div>

            <ExportPreview
              exportFormat={exportFormat}
              onExportFormatChange={setExportFormat}
              conversion={conversion}
              assortConversion={assortConversion}
              assortOptions={assortOptions}
              customTraderId={customTraderId}
              useCustomTraderId={useCustomTraderId}
              onAssortModeChange={setAssortMode}
              onTraderAliasChange={setTraderAlias}
              onToggleCustomTraderId={setUseCustomTraderId}
              onCustomTraderIdChange={setCustomTraderId}
              onAssortDefaultsChange={setAssortDefaults}
              activeTab={activeTab}
              onTabChange={setActiveTab}
              onAnnounce={setAnnouncement}
            />
          </div>
        )}
      </main>

      <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-panel)] px-4 py-3 text-xs text-[var(--text-secondary)] sm:px-6">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2">
          <span>
            Everything runs in your browser — your files are never uploaded.
          </span>
          <span className="tabular-nums text-[var(--text-muted)]">
            SPT 3.11 / 4.x / 5.0 &amp; WTT-CommonLib · {bundledCount.toLocaleString('en-US')} item
            names built in
          </span>
        </div>
      </footer>

      <PasteJsonDialog
        open={pasteOpen}
        onClose={() => {
          setPasteOpen(false);
        }}
        onImport={(rawJson) => loadJsonText(rawJson, 'pasted JSON', false)}
      />
    </div>
  );
}
