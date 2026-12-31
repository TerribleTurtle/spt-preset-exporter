import { type RefObject, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  isValidTraderKey,
  isWttTraderAlias,
  WTT_TRADER_ALIASES,
  WTT_TRADER_LABELS,
  type WttTraderAlias,
} from '../core/convertAssort';
import { QUEST_REWARD_STAGES } from '../core/convertQuestRewards';
import { resolveItemNameWithOverlay } from '../core/itemNames';
import type {
  AssortConversionResult,
  AssortExportOptions,
  AssortItemSettings,
  AssortOutputMode,
  ConversionResult,
  ExportFormat,
  QuestRewardConversionResult,
  QuestRewardExportOptions,
  WeaponBuildConversionResult,
  WeaponBuildExportOptions,
} from '../core/types';
import {
  buildWttBundleEntries,
  buildZipArchive,
  sanitizeBaseFilename,
} from '../core/zipBuilder';
import { AssortSettingsFields, formatAssortOfferSummary } from './BuildInspector';
import {
  AlertTriangleIcon,
  ArchiveIcon,
  CheckIcon,
  ChevronRightIcon,
  ClipboardIcon,
  DownloadIcon,
  FileCodeIcon,
  FolderIcon,
} from './Icons';

export type ExportTabId = 'presets' | 'locales';

interface ExportPreviewProps {
  readonly headingRef?: RefObject<HTMLHeadingElement | null>;
  readonly exportFormat: ExportFormat;
  readonly baseFilename: string;
  readonly onBaseFilenameChange: (name: string) => void;
  readonly includeAssortInPresetsZip: boolean;
  readonly onIncludeAssortInPresetsZipChange: (include: boolean) => void;
  readonly includePresetsInAssortZip: boolean;
  readonly onIncludePresetsInAssortZipChange: (include: boolean) => void;
  readonly conversion: ConversionResult;
  readonly assortConversion: AssortConversionResult;
  readonly wttBundleAssortConversion: AssortConversionResult;
  readonly assortOptions: AssortExportOptions;
  readonly customTraderId: string;
  readonly useCustomTraderId: boolean;
  readonly onAssortModeChange: (mode: AssortOutputMode) => void;
  readonly onTraderAliasChange: (alias: WttTraderAlias) => void;
  readonly onToggleCustomTraderId: (useCustom: boolean) => void;
  readonly onCustomTraderIdChange: (id: string) => void;
  readonly onAssortDefaultsChange: (defaults: AssortItemSettings) => void;
  readonly questRewardConversion: QuestRewardConversionResult;
  readonly questRewardOptions: QuestRewardExportOptions;
  readonly onQuestRewardOptionsChange: (options: QuestRewardExportOptions) => void;
  readonly weaponBuildConversion: WeaponBuildConversionResult;
  readonly weaponBuildOptions: WeaponBuildExportOptions;
  readonly onWeaponBuildOptionsChange: (options: WeaponBuildExportOptions) => void;
  readonly activeTab: ExportTabId;
  readonly onTabChange: (tab: ExportTabId) => void;
  readonly onAnnounce: (message: string) => void;
  readonly customNameOverlay?: Readonly<Record<string, string>>;
}

function triggerBlobDownload(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}

function downloadJsonFile(filename: string, content: string): void {
  triggerBlobDownload(filename, new Blob([content], { type: 'application/json;charset=utf-8' }));
}

function downloadZipFile(filename: string, bytes: Uint8Array<ArrayBuffer>): void {
  triggerBlobDownload(filename, new Blob([bytes], { type: 'application/zip' }));
}

function parseNonNegativeIntDraft(raw: string): number {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return Number.NaN;
  }
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : Number.NaN;
}

const CUSTOM_TRADER_SELECT_VALUE = '__custom__';

export function ExportPreview({
  headingRef,
  exportFormat,
  baseFilename,
  onBaseFilenameChange,
  includeAssortInPresetsZip,
  onIncludeAssortInPresetsZipChange,
  includePresetsInAssortZip,
  onIncludePresetsInAssortZipChange,
  conversion,
  assortConversion,
  wttBundleAssortConversion,
  assortOptions,
  customTraderId,
  useCustomTraderId,
  onAssortModeChange,
  onTraderAliasChange,
  onToggleCustomTraderId,
  onCustomTraderIdChange,
  onAssortDefaultsChange,
  questRewardConversion,
  questRewardOptions,
  onQuestRewardOptionsChange,
  weaponBuildConversion,
  weaponBuildOptions,
  onWeaponBuildOptionsChange,
  activeTab,
  onTabChange,
  onAnnounce,
  customNameOverlay,
}: ExportPreviewProps) {
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [bundleOptionsOpen, setBundleOptionsOpen] = useState(false);
  const assortDefaultsInvalid =
    !Number.isFinite(assortOptions.defaults.price) ||
    assortOptions.defaults.price <= 0 ||
    (!assortOptions.defaults.unlimitedCount &&
      (!Number.isInteger(assortOptions.defaults.stockCount) ||
        assortOptions.defaults.stockCount < 1)) ||
    (assortOptions.defaults.buyRestrictionMax !== undefined &&
      (!Number.isInteger(assortOptions.defaults.buyRestrictionMax) ||
        assortOptions.defaults.buyRestrictionMax < 1));
  const [defaultPricingOpen, setDefaultPricingOpen] = useState(assortDefaultsInvalid);
  const [startIndexDraft, setStartIndexDraft] = useState(() =>
    Number.isSafeInteger(questRewardOptions.startIndex) ? String(questRewardOptions.startIndex) : '',
  );
  const copyTimerRef = useRef<number | null>(null);
  const presetsTabRef = useRef<HTMLButtonElement | null>(null);
  const localesTabRef = useRef<HTMLButtonElement | null>(null);

  const formatPrefix = useId();
  const baseFilenameInputId = useId();
  const traderSelectId = useId();
  const customTraderInputId = useId();
  const startIndexInputId = useId();
  const findInRaidId = useId();
  const wrapArrayId = useId();
  const bundleToggleId = useId();

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const presetsJson = useMemo(
    () => `${JSON.stringify(conversion.itemPresets, null, 2)}\n`,
    [conversion.itemPresets],
  );
  const localesJson = useMemo(
    () => `${JSON.stringify(conversion.locales, null, 2)}\n`,
    [conversion.locales],
  );
  const assortJson = useMemo(() => {
    const payload =
      assortOptions.mode === 'wtt-custom-assort'
        ? assortConversion.wttOutput
        : assortConversion.assort;
    if (payload === null) {
      return '';
    }
    return `${JSON.stringify(payload, null, 2)}\n`;
  }, [assortOptions.mode, assortConversion.wttOutput, assortConversion.assort]);

  const wttBundleAssortJson = useMemo(() => {
    if (wttBundleAssortConversion.wttOutput === null || wttBundleAssortConversion.exportedCount === 0) {
      return '';
    }
    return `${JSON.stringify(wttBundleAssortConversion.wttOutput, null, 2)}\n`;
  }, [wttBundleAssortConversion.wttOutput, wttBundleAssortConversion.exportedCount]);

  const questRewardsJson = useMemo(() => {
    if (questRewardConversion.output === null) {
      return '';
    }
    return `${JSON.stringify(questRewardConversion.output, null, 2)}\n`;
  }, [questRewardConversion.output]);

  const weaponBuildsJson = useMemo(() => {
    if (weaponBuildConversion.output === null) {
      return '';
    }
    return `${JSON.stringify(weaponBuildConversion.output, null, 2)}\n`;
  }, [weaponBuildConversion.output]);

  const localeCount = Object.keys(conversion.locales).length;
  const totalPresetItemCount = useMemo(() => {
    let count = 0;
    for (const preset of Object.values(conversion.itemPresets)) {
      count += preset._items.length;
    }
    return count;
  }, [conversion.itemPresets]);

  const totalQuestRewardItemCount = useMemo(() => {
    let count = 0;
    for (const reward of questRewardConversion.rewards) {
      count += reward.items.length;
    }
    return count;
  }, [questRewardConversion.rewards]);

  const totalWeaponBuildItemCount = useMemo(() => {
    let count = 0;
    for (const build of weaponBuildConversion.builds) {
      count += build.Items.length;
    }
    return count;
  }, [weaponBuildConversion.builds]);

  const defaultBaseFilename = useMemo(() => {
    switch (exportFormat) {
      case 'presets':
        return 'custom-weapon-presets';
      case 'assort':
        return assortOptions.mode === 'raw-assort'
          ? 'assort'
          : assortConversion.normalizedTraderKey !== null &&
              isWttTraderAlias(assortConversion.normalizedTraderKey)
            ? `${assortConversion.normalizedTraderKey}-assort`
            : 'custom-assort-scheme';
      case 'quest-rewards':
        return `quest-rewards-${questRewardOptions.stage.toLowerCase()}`;
      case 'weapon-builds':
        return weaponBuildConversion.exportedCount === 1 && !weaponBuildOptions.wrapSingleInArray
          ? 'weapon-build'
          : 'weapon-builds';
    }
  }, [
    exportFormat,
    assortOptions.mode,
    assortConversion.normalizedTraderKey,
    questRewardOptions.stage,
    weaponBuildConversion.exportedCount,
    weaponBuildOptions.wrapSingleInArray,
  ]);

  const safeBaseFilename = useMemo(
    () => sanitizeBaseFilename(baseFilename, defaultBaseFilename),
    [baseFilename, defaultBaseFilename],
  );

  const isWttZipFormat =
    exportFormat === 'presets' ||
    (exportFormat === 'assort' && assortOptions.mode === 'wtt-custom-assort');

  const activeCopyKey =
    exportFormat === 'presets'
      ? `presets-${activeTab}`
      : exportFormat === 'assort'
        ? `assort-${assortOptions.mode}`
        : exportFormat === 'quest-rewards'
          ? `quest-rewards-${questRewardOptions.stage}`
          : 'weapon-builds';

  const activeJson =
    exportFormat === 'assort'
      ? assortJson
      : exportFormat === 'quest-rewards'
        ? questRewardsJson
        : exportFormat === 'weapon-builds'
          ? weaponBuildsJson
          : activeTab === 'presets'
            ? presetsJson
            : localesJson;

  const activeFilename =
    exportFormat === 'presets' && activeTab === 'locales' ? 'en.json' : `${safeBaseFilename}.json`;

  const hasOutput =
    exportFormat === 'assort'
      ? assortConversion.exportedCount > 0 &&
        (assortOptions.mode === 'raw-assort' || assortConversion.wttOutput !== null)
      : exportFormat === 'quest-rewards'
        ? questRewardConversion.exportedCount > 0 && questRewardConversion.output !== null
        : exportFormat === 'weapon-builds'
          ? weaponBuildConversion.exportedCount > 0 && weaponBuildConversion.output !== null
          : activeTab === 'presets'
            ? conversion.exportedCount > 0
            : localeCount > 0;

  const bundleEntries = useMemo(() => {
    if (!isWttZipFormat) return [];

    if (exportFormat === 'presets') {
      if (conversion.exportedCount === 0) return [];
      const includeAssort =
        includeAssortInPresetsZip &&
        wttBundleAssortConversion.errors.length === 0 &&
        wttBundleAssortJson.length > 0;
      return buildWttBundleEntries({
        baseFilename: safeBaseFilename,
        fallbackFilename: defaultBaseFilename,
        presetsJson,
        ...(localeCount > 0 ? { localesJson } : {}),
        ...(includeAssort ? { assortJson: wttBundleAssortJson } : {}),
      });
    }

    if (assortConversion.exportedCount === 0 || assortConversion.wttOutput === null) {
      return [];
    }
    const includePresets =
      includePresetsInAssortZip && conversion.errors.length === 0 && conversion.exportedCount > 0;
    return buildWttBundleEntries({
      baseFilename: safeBaseFilename,
      fallbackFilename: defaultBaseFilename,
      ...(includePresets ? { presetsJson } : {}),
      ...(includePresets && localeCount > 0 ? { localesJson } : {}),
      assortJson,
    });
  }, [
    isWttZipFormat,
    exportFormat,
    conversion.exportedCount,
    conversion.errors.length,
    includeAssortInPresetsZip,
    wttBundleAssortConversion.errors.length,
    wttBundleAssortJson,
    safeBaseFilename,
    defaultBaseFilename,
    presetsJson,
    localeCount,
    localesJson,
    assortConversion.exportedCount,
    assortConversion.wttOutput,
    includePresetsInAssortZip,
    assortJson,
  ]);

  const bundleBlockingError = useMemo(() => {
    if (!isWttZipFormat) return null;
    if (exportFormat === 'presets' && includeAssortInPresetsZip) {
      if (wttBundleAssortConversion.errors.length > 0) {
        return `Fix the Trader Assort error first (${wttBundleAssortConversion.errors[0]?.message ?? 'invalid settings'}), or uncheck Trader Assort to build the .zip.`;
      }
    }
    if (
      exportFormat === 'assort' &&
      assortOptions.mode === 'wtt-custom-assort' &&
      includePresetsInAssortZip
    ) {
      if (conversion.errors.length > 0) {
        return `Fix the Preset ID error first (${conversion.errors[0]?.message ?? 'invalid preset ID'}), or uncheck Presets to build the .zip.`;
      }
    }
    return null;
  }, [
    isWttZipFormat,
    exportFormat,
    includeAssortInPresetsZip,
    wttBundleAssortConversion.errors,
    assortOptions.mode,
    includePresetsInAssortZip,
    conversion.errors,
  ]);

  const canDownloadZip =
    isWttZipFormat && bundleEntries.length > 0 && bundleBlockingError === null;

  const lineCount = useMemo(
    () => (hasOutput ? activeJson.split('\n').length - 1 : 0),
    [activeJson, hasOutput],
  );

  const customTraderInvalid =
    assortOptions.mode === 'wtt-custom-assort' &&
    useCustomTraderId &&
    !isValidTraderKey(customTraderId);

  const startIndexInvalid =
    !Number.isSafeInteger(questRewardOptions.startIndex) || questRewardOptions.startIndex < 0;

  const selectedTraderDropdownValue = useCustomTraderId
    ? CUSTOM_TRADER_SELECT_VALUE
    : isWttTraderAlias(assortOptions.traderKey)
      ? assortOptions.traderKey.trim().toLowerCase()
      : 'mechanic';

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(activeJson);
      setCopiedKey(activeCopyKey);
      setCopyStatus('copied');
      const label =
        exportFormat === 'assort'
          ? 'Trader Assort JSON'
          : exportFormat === 'quest-rewards'
            ? 'Quest Rewards JSON'
            : exportFormat === 'weapon-builds'
              ? 'WeaponBuild JSON'
              : activeTab === 'presets'
                ? 'Presets JSON'
                : 'Locale JSON';
      onAnnounce(`Copied ${label} to clipboard.`);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedKey(null);
        setCopyStatus('idle');
      }, 2200);
    } catch {
      setCopiedKey(activeCopyKey);
      setCopyStatus('failed');
      onAnnounce('Clipboard access failed. Select the JSON preview and copy manually.');
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedKey(null);
        setCopyStatus('idle');
      }, 3000);
    }
  }

  function handleDownloadJson() {
    downloadJsonFile(activeFilename, activeJson);
    onAnnounce(`Downloaded ${activeFilename}.`);
  }

  function handleDownloadZip() {
    if (!canDownloadZip) return;
    const archiveFilename = `${safeBaseFilename}.zip`;
    const zipBytes = buildZipArchive(bundleEntries);
    downloadZipFile(archiveFilename, zipBytes);
    onAnnounce(
      `Downloaded ${archiveFilename} with ${bundleEntries.length} ${bundleEntries.length === 1 ? 'file' : 'files'}.`,
    );
  }

  function handleTabKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (
      event.key !== 'ArrowRight' &&
      event.key !== 'ArrowLeft' &&
      event.key !== 'Home' &&
      event.key !== 'End'
    ) {
      return;
    }
    event.preventDefault();
    const nextTab: ExportTabId =
      event.key === 'Home'
        ? 'presets'
        : event.key === 'End'
          ? 'locales'
          : activeTab === 'presets'
            ? 'locales'
            : 'presets';
    onTabChange(nextTab);
    if (nextTab === 'presets') {
      presetsTabRef.current?.focus();
    } else {
      localesTabRef.current?.focus();
    }
  }

  const showBundledEncyclopediaConflicts =
    exportFormat === 'assort' &&
    assortOptions.mode === 'wtt-custom-assort' &&
    includePresetsInAssortZip &&
    conversion.encyclopediaConflicts.length > 0;

  const hasAlerts =
    bundleBlockingError !== null ||
    showBundledEncyclopediaConflicts ||
    (exportFormat === 'assort'
      ? assortConversion.errors.length > 0 || assortConversion.warnings.length > 0
      : exportFormat === 'quest-rewards'
        ? questRewardConversion.errors.length > 0 || questRewardConversion.warnings.length > 0
        : exportFormat === 'weapon-builds'
          ? weaponBuildConversion.errors.length > 0 || weaponBuildConversion.warnings.length > 0
          : conversion.errors.length > 0 ||
            conversion.encyclopediaConflicts.length > 0 ||
            conversion.warnings.length > 0);

  useEffect(() => {
    if (bundleBlockingError !== null) {
      setBundleOptionsOpen(true);
    }
  }, [bundleBlockingError]);

  useEffect(() => {
    if (assortDefaultsInvalid) {
      setDefaultPricingOpen(true);
    }
  }, [assortDefaultsInvalid]);

  const copyButtonLabel =
    copiedKey === activeCopyKey && copyStatus === 'copied' ? (
      <>
        <CheckIcon className="h-3.5 w-3.5 text-[var(--accent-olive)]" />
        Copied
      </>
    ) : copiedKey === activeCopyKey && copyStatus === 'failed' ? (
      <>
        <AlertTriangleIcon className="h-3.5 w-3.5 text-[var(--danger-text)]" />
        Copy failed
      </>
    ) : (
      <>
        <ClipboardIcon className="h-3.5 w-3.5" />
        {exportFormat === 'presets' ? 'Copy' : 'Copy JSON'}
      </>
    );

  const fileOptionsSummary = isWttZipFormat
    ? `${safeBaseFilename}.zip (${bundleEntries.length} ${bundleEntries.length === 1 ? 'file' : 'files'})`
    : `${safeBaseFilename}.json`;

  return (
    <section
      aria-labelledby="output-heading"
      className="workbench-scroll flex min-w-0 flex-col overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto"
    >
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-panel-header)] px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <FileCodeIcon className="h-4 w-4 text-[var(--accent-amber)]" />
          <div className="min-w-0">
            <h2
              ref={headingRef}
              id="output-heading"
              tabIndex={-1}
              className="rounded text-sm font-semibold tracking-[-0.01em] text-[var(--text-primary)]"
            >
              3. Export
            </h2>
            {exportFormat === 'assort' ? (
              <p className="mt-0.5 text-xs tabular-nums text-[var(--text-secondary)]">
                {assortConversion.exportedCount}{' '}
                {assortConversion.exportedCount === 1 ? 'weapon offer' : 'weapon offers'} ·{' '}
                {assortConversion.assort.items.length}{' '}
                {assortConversion.assort.items.length === 1 ? 'item' : 'items'}
              </p>
            ) : exportFormat === 'quest-rewards' ? (
              <p className="mt-0.5 text-xs tabular-nums text-[var(--text-secondary)]">
                {questRewardConversion.exportedCount}{' '}
                {questRewardConversion.exportedCount === 1 ? 'reward' : 'rewards'} ·{' '}
                {totalQuestRewardItemCount}{' '}
                {totalQuestRewardItemCount === 1 ? 'item' : 'items'} ·{' '}
                <span translate="no">{questRewardOptions.stage}</span>
              </p>
            ) : exportFormat === 'weapon-builds' ? (
              <p className="mt-0.5 text-xs tabular-nums text-[var(--text-secondary)]">
                {weaponBuildConversion.exportedCount}{' '}
                {weaponBuildConversion.exportedCount === 1 ? 'build' : 'builds'} ·{' '}
                {totalWeaponBuildItemCount}{' '}
                {totalWeaponBuildItemCount === 1 ? 'part' : 'parts'}
              </p>
            ) : (
              <p className="mt-0.5 text-xs tabular-nums text-[var(--text-secondary)]">
                {conversion.exportedCount}{' '}
                {conversion.exportedCount === 1 ? 'preset' : 'presets'} · {totalPresetItemCount}{' '}
                {totalPresetItemCount === 1 ? 'part' : 'parts'}
                {localeCount > 0
                  ? ` · ${localeCount} ${localeCount === 1 ? 'name entry' : 'name entries'}`
                  : ''}
              </p>
            )}
          </div>
        </div>
      </div>

      {exportFormat === 'assort' ? (
        <div className="shrink-0 space-y-3 border-b border-[var(--border-subtle)] bg-[var(--bg-panel)] px-4 py-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <fieldset className="m-0 min-w-0 border-0 p-0">
              <legend className="block text-xs font-medium text-[var(--text-primary)]">
                Assort format
              </legend>
              <div className="mt-1.5 grid grid-cols-2 gap-1">
                {(
                  [
                    { id: 'wtt-custom-assort', label: 'WTT Scheme' },
                    { id: 'raw-assort', label: 'Raw assort.json' },
                  ] as const
                ).map((opt) => {
                  const checked = assortOptions.mode === opt.id;
                  const radioId = `${formatPrefix}-assortMode-${opt.id}`;
                  return (
                    <label
                      key={opt.id}
                      htmlFor={radioId}
                      className={`flex min-h-[38px] cursor-pointer items-center justify-center rounded-md border px-2 text-xs font-medium transition-colors ${
                        checked
                          ? 'border-[var(--accent-amber)] bg-[var(--accent-amber-bg)] text-[var(--accent-amber)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <input
                        id={radioId}
                        type="radio"
                        name={`${formatPrefix}-assortMode`}
                        value={opt.id}
                        checked={checked}
                        onChange={() => {
                          onAssortModeChange(opt.id);
                        }}
                        className="sr-only"
                      />
                      {opt.label}
                    </label>
                  );
                })}
              </div>
            </fieldset>

            {assortOptions.mode === 'wtt-custom-assort' ? (
              <div className="min-w-0">
                <label
                  htmlFor={traderSelectId}
                  className="block text-xs font-medium text-[var(--text-primary)]"
                >
                  Trader
                </label>
                <select
                  id={traderSelectId}
                  name="traderKeySelect"
                  value={selectedTraderDropdownValue}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (next === CUSTOM_TRADER_SELECT_VALUE) {
                      onToggleCustomTraderId(true);
                    } else if (isWttTraderAlias(next)) {
                      onToggleCustomTraderId(false);
                      onTraderAliasChange(next);
                    }
                  }}
                  className="mt-1.5 block min-h-[38px] w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-xs text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                >
                  {WTT_TRADER_ALIASES.map((alias) => (
                    <option key={alias} value={alias}>
                      {WTT_TRADER_LABELS[alias]} ({alias})
                    </option>
                  ))}
                  <option value={CUSTOM_TRADER_SELECT_VALUE}>Custom 24-hex trader ID…</option>
                </select>
              </div>
            ) : null}
          </div>

          {assortOptions.mode === 'wtt-custom-assort' && useCustomTraderId ? (
            <div className="min-w-0">
              <label
                htmlFor={customTraderInputId}
                className="block text-xs font-medium text-[var(--text-primary)]"
              >
                Custom trader ID
              </label>
              <input
                id={customTraderInputId}
                name="customTraderId"
                type="text"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                translate="no"
                aria-invalid={customTraderInvalid}
                aria-describedby={customTraderInvalid ? `${customTraderInputId}-error` : undefined}
                value={customTraderId}
                onChange={(e) => {
                  onCustomTraderIdChange(e.target.value);
                }}
                placeholder="5a7c2eca46aef81a7ca2145d"
                className={`mt-1.5 block min-h-[38px] w-full rounded-md border bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] ${
                  customTraderInvalid
                    ? 'border-[var(--danger-border)] text-[var(--danger-text)]'
                    : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                }`}
              />
              {customTraderInvalid ? (
                <p
                  id={`${customTraderInputId}-error`}
                  role="alert"
                  className="mt-1 text-xs text-[var(--danger-text)]"
                >
                  Enter a 24-character hex trader ID (0–9, a–f).
                </p>
              ) : null}
            </div>
          ) : null}

          <details
            open={defaultPricingOpen}
            onToggle={(e) => {
              setDefaultPricingOpen(e.currentTarget.open);
            }}
            className={`workbench-disclosure rounded-lg border ${
              assortDefaultsInvalid
                ? 'border-[var(--danger-border)] bg-[var(--danger-bg)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
            }`}
          >
            <summary className="flex min-h-[40px] cursor-pointer list-none items-center justify-between gap-2 px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] select-none hover:bg-[var(--bg-hover)]">
              <span className="inline-flex items-center gap-2">
                <ChevronRightIcon className="disclosure-chevron h-3.5 w-3.5 text-[var(--text-muted)]" />
                <span>Default pricing (all guns)</span>
              </span>
              {assortDefaultsInvalid ? (
                <span className="rounded-full border border-[var(--danger-border)] bg-[var(--bg-panel)] px-2 py-0.5 text-[11px] font-medium text-[var(--danger-text)]">
                  Check pricing
                </span>
              ) : (
                <span className="tabular-nums text-[var(--text-secondary)]">
                  {formatAssortOfferSummary(assortOptions.defaults)}
                </span>
              )}
            </summary>
            <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-panel)] p-3">
              <AssortSettingsFields
                legend="Default trader assort pricing"
                value={assortOptions.defaults}
                onChange={onAssortDefaultsChange}
                compact
              />
            </div>
          </details>
        </div>
      ) : exportFormat === 'quest-rewards' ? (
        <div className="shrink-0 space-y-3 border-b border-[var(--border-subtle)] bg-[var(--bg-panel)] px-4 py-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <fieldset className="m-0 min-w-0 border-0 p-0">
              <legend className="block text-xs font-medium text-[var(--text-primary)]">
                Reward stage
              </legend>
              <div className="mt-1.5 grid grid-cols-2 gap-1">
                {QUEST_REWARD_STAGES.map((stage) => {
                  const checked = questRewardOptions.stage === stage;
                  const radioId = `${formatPrefix}-questStage-${stage}`;
                  return (
                    <label
                      key={stage}
                      htmlFor={radioId}
                      className={`flex min-h-[38px] cursor-pointer items-center justify-center rounded-md border px-2 text-xs font-medium transition-colors ${
                        checked
                          ? 'border-[var(--accent-amber)] bg-[var(--accent-amber-bg)] text-[var(--accent-amber)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <input
                        id={radioId}
                        type="radio"
                        name={`${formatPrefix}-questStage`}
                        value={stage}
                        checked={checked}
                        onChange={() => {
                          onQuestRewardOptionsChange({ ...questRewardOptions, stage });
                        }}
                        className="sr-only"
                      />
                      <span translate="no">{stage}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <div className="min-w-0">
              <label
                htmlFor={startIndexInputId}
                className="block text-xs font-medium text-[var(--text-primary)]"
              >
                Starting <code translate="no">index</code>
              </label>
              <input
                id={startIndexInputId}
                name="questRewardStartIndex"
                type="text"
                inputMode="numeric"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={startIndexInvalid}
                aria-describedby={startIndexInvalid ? `${startIndexInputId}-error` : undefined}
                value={startIndexDraft}
                onChange={(e) => {
                  const raw = e.target.value;
                  setStartIndexDraft(raw);
                  onQuestRewardOptionsChange({
                    ...questRewardOptions,
                    startIndex: parseNonNegativeIntDraft(raw),
                  });
                }}
                placeholder="0"
                className={`mt-1.5 block min-h-[38px] w-full rounded-md border bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-xs tabular-nums text-[var(--text-primary)] placeholder:text-[var(--text-muted)] ${
                  startIndexInvalid
                    ? 'border-[var(--danger-border)] text-[var(--danger-text)]'
                    : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                }`}
              />
              {startIndexInvalid ? (
                <p
                  id={`${startIndexInputId}-error`}
                  role="alert"
                  className="mt-1 text-xs text-[var(--danger-text)]"
                >
                  Enter a whole number (0 or more).
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <input
              id={findInRaidId}
              type="checkbox"
              checked={questRewardOptions.findInRaid}
              onChange={(e) => {
                onQuestRewardOptionsChange({
                  ...questRewardOptions,
                  findInRaid: e.target.checked,
                });
              }}
              className="tactical-checkbox"
            />
            <label
              htmlFor={findInRaidId}
              className="min-w-0 flex-1 cursor-pointer text-xs leading-relaxed"
            >
              <span className="font-medium text-[var(--text-primary)]">
                Mark as Found in Raid (<code translate="no">findInRaid</code>)
              </span>
            </label>
          </div>
        </div>
      ) : exportFormat === 'weapon-builds' ? (
        <div className="shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-panel)] px-4 py-3">
          <div className="flex items-start gap-2.5">
            <input
              id={wrapArrayId}
              type="checkbox"
              checked={weaponBuildOptions.wrapSingleInArray}
              onChange={(e) => {
                onWeaponBuildOptionsChange({ wrapSingleInArray: e.target.checked });
              }}
              className="tactical-checkbox mt-0.5"
            />
            <label
              htmlFor={wrapArrayId}
              className="min-w-0 flex-1 cursor-pointer text-xs leading-relaxed"
            >
              <span className="font-medium text-[var(--text-primary)]">
                Wrap single build in JSON array (<code translate="no">[...]</code>)
              </span>{' '}
              <span className="text-[var(--text-muted)]">
                (multiple builds always export as an array)
              </span>
            </label>
          </div>
        </div>
      ) : null}

      {hasAlerts && (
        <div className="workbench-scroll max-h-40 shrink-0 space-y-2 overflow-y-auto border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3">
          {bundleBlockingError !== null ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger-text)]"
            >
              <AlertTriangleIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{bundleBlockingError}</span>
            </div>
          ) : null}

          {showBundledEncyclopediaConflicts
            ? conversion.encyclopediaConflicts.map((conflict) => {
                const weaponName = resolveItemNameWithOverlay(
                  conflict.weaponTpl,
                  customNameOverlay,
                ).displayName;
                return (
                  <div
                    key={`bundle-enc-${conflict.weaponTpl}`}
                    role="alert"
                    className="flex items-start gap-2 rounded-md border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger-text)]"
                  >
                    <AlertTriangleIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      More than one bundled preset for {weaponName} (
                      <code translate="no">{conflict.weaponTpl}</code>) has{' '}
                      <code translate="no">_encyclopedia</code> turned on (
                      {conflict.presetNames.join(', ')}). Turn it off on the extras so SPT doesn’t
                      crash on startup.
                    </span>
                  </div>
                );
              })
            : null}

          {exportFormat === 'assort' ? (
            <>
              {assortConversion.errors.map((err, index) => (
                <div
                  key={`${err.sourceKey ?? 'global'}-${err.kind}-${index}`}
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger-text)]"
                >
                  <AlertTriangleIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{err.message}</span>
                </div>
              ))}
              {assortConversion.warnings.map((warning, index) => (
                <div
                  key={`${index}-${warning}`}
                  className="flex items-start gap-2 rounded-md border border-[var(--warning-border)] bg-[var(--warning-bg)] px-3 py-2 text-xs text-[var(--warning-text)]"
                >
                  <AlertTriangleIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{warning}</span>
                </div>
              ))}
            </>
          ) : exportFormat === 'quest-rewards' ? (
            <>
              {questRewardConversion.errors.map((err, index) => (
                <div
                  key={`${err.sourceKey ?? 'global'}-${err.kind}-${index}`}
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger-text)]"
                >
                  <AlertTriangleIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{err.message}</span>
                </div>
              ))}
              {questRewardConversion.warnings.map((warning, index) => (
                <div
                  key={`${index}-${warning}`}
                  className="flex items-start gap-2 rounded-md border border-[var(--warning-border)] bg-[var(--warning-bg)] px-3 py-2 text-xs text-[var(--warning-text)]"
                >
                  <AlertTriangleIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{warning}</span>
                </div>
              ))}
            </>
          ) : exportFormat === 'weapon-builds' ? (
            <>
              {weaponBuildConversion.errors.map((err, index) => (
                <div
                  key={`${err.sourceKey}-${err.kind}-${index}`}
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger-text)]"
                >
                  <AlertTriangleIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{err.message}</span>
                </div>
              ))}
              {weaponBuildConversion.warnings.map((warning, index) => (
                <div
                  key={`${index}-${warning}`}
                  className="flex items-start gap-2 rounded-md border border-[var(--warning-border)] bg-[var(--warning-bg)] px-3 py-2 text-xs text-[var(--warning-text)]"
                >
                  <AlertTriangleIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{warning}</span>
                </div>
              ))}
            </>
          ) : (
            <>
              {conversion.errors.map((err) => (
                <div
                  key={`${err.sourceKey}-${err.kind}`}
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger-text)]"
                >
                  <AlertTriangleIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{err.message}</span>
                </div>
              ))}

              {conversion.encyclopediaConflicts.map((conflict) => {
                const weaponName = resolveItemNameWithOverlay(
                  conflict.weaponTpl,
                  customNameOverlay,
                ).displayName;
                return (
                  <div
                    key={conflict.weaponTpl}
                    role="alert"
                    className="flex items-start gap-2 rounded-md border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger-text)]"
                  >
                    <AlertTriangleIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      More than one preset for {weaponName} (
                      <code translate="no">{conflict.weaponTpl}</code>) has{' '}
                      <code translate="no">_encyclopedia</code> turned on (
                      {conflict.presetNames.join(', ')}). Turn it off on the extras so SPT doesn’t
                      crash on startup.
                    </span>
                  </div>
                );
              })}

              {conversion.warnings.map((warning, index) => (
                <div
                  key={`${index}-${warning}`}
                  className="flex items-start gap-2 rounded-md border border-[var(--warning-border)] bg-[var(--warning-bg)] px-3 py-2 text-xs text-[var(--warning-text)]"
                >
                  <AlertTriangleIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{warning}</span>
                </div>
              ))}
            </>
          )}
        </div>
      )}

      <div className="shrink-0 space-y-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          {isWttZipFormat ? (
            <button
              type="button"
              disabled={!canDownloadZip}
              onClick={handleDownloadZip}
              className="btn-press inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-[var(--accent-amber)] px-4 py-2 text-xs font-semibold text-[var(--accent-amber-ink)] hover:bg-[var(--accent-amber-hover)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <ArchiveIcon className="h-3.5 w-3.5" />
              Download <span translate="no">.zip</span>
            </button>
          ) : null}

          {exportFormat !== 'presets' ? (
            <>
              <button
                type="button"
                disabled={!hasOutput}
                onClick={handleDownloadJson}
                className={`btn-press inline-flex min-h-[40px] items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-45 ${
                  isWttZipFormat
                    ? 'border border-[var(--border-strong)] bg-[var(--bg-panel)] text-[var(--text-primary)] hover:border-[var(--accent-amber)] hover:bg-[var(--bg-hover)]'
                    : 'bg-[var(--accent-amber)] text-[var(--accent-amber-ink)] hover:bg-[var(--accent-amber-hover)]'
                }`}
              >
                <DownloadIcon className="h-3.5 w-3.5" />
                Download <span translate="no">.json</span>
              </button>

              <button
                type="button"
                disabled={!hasOutput}
                onClick={() => {
                  void handleCopy();
                }}
                className="btn-press inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-panel)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-amber)] hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {copyButtonLabel}
              </button>
            </>
          ) : (
            <span
              className={`text-xs ${
                canDownloadZip &&
                (conversion.encyclopediaConflicts.length > 0 || conversion.errors.length > 0)
                  ? 'text-[var(--danger-text)]'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {canDownloadZip
                ? conversion.encyclopediaConflicts.length > 0
                  ? 'Fix the _encyclopedia conflict above before installing this .zip.'
                  : conversion.errors.length > 0
                    ? `Partial pack (${bundleEntries.length} ${bundleEntries.length === 1 ? 'file' : 'files'}) — fix preset ID errors above to include every selected build.`
                    : `Ready-to-drop WTT pack (${bundleEntries.length} ${bundleEntries.length === 1 ? 'file' : 'files'})`
                : bundleBlockingError !== null
                  ? 'Fix the bundle error above to download the .zip.'
                  : conversion.errors.length > 0
                    ? 'Fix the preset ID error above to export.'
                    : 'Select at least one build to export.'}
            </span>
          )}
        </div>

        <details
          open={bundleOptionsOpen}
          onToggle={(e) => {
            setBundleOptionsOpen(e.currentTarget.open);
          }}
          className={`workbench-disclosure rounded-lg border ${
            bundleBlockingError !== null
              ? 'border-[var(--danger-border)] bg-[var(--danger-bg)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-panel)]'
          }`}
        >
          <summary className="flex min-h-[38px] cursor-pointer list-none items-center justify-between gap-2 px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] select-none hover:bg-[var(--bg-hover)]">
            <span className="inline-flex items-center gap-2">
              <ChevronRightIcon className="disclosure-chevron h-3.5 w-3.5 text-[var(--text-muted)]" />
              <span>{isWttZipFormat ? 'File name & bundle options' : 'File name'}</span>
            </span>
            <span
              translate="no"
              className="truncate font-mono text-[11px] font-normal text-[var(--text-secondary)]"
            >
              {fileOptionsSummary}
            </span>
          </summary>

          <div className="space-y-3 border-t border-[var(--border-subtle)] bg-[var(--bg-panel)] p-3">
            <div className="min-w-0">
              <div className="flex items-baseline justify-between gap-2">
                <label
                  htmlFor={baseFilenameInputId}
                  className="block text-xs font-medium text-[var(--text-primary)]"
                >
                  Base file name
                </label>
                <div className="flex flex-wrap items-center justify-end gap-2 text-[11px]">
                  {baseFilename.trim().length > 0 && safeBaseFilename !== baseFilename.trim() ? (
                    <span translate="no" className="font-mono text-[var(--text-muted)]">
                      → {safeBaseFilename}
                    </span>
                  ) : null}
                  {baseFilename.length > 0 ? (
                    <button
                      type="button"
                      aria-label="Reset file name"
                      onClick={() => {
                        onBaseFilenameChange('');
                      }}
                      className="rounded px-1 py-0.5 font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                    >
                      Reset
                    </button>
                  ) : null}
                </div>
              </div>
              <input
                id={baseFilenameInputId}
                name="baseFilename"
                type="text"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                translate="no"
                value={baseFilename}
                onChange={(e) => {
                  onBaseFilenameChange(e.target.value);
                }}
                placeholder={defaultBaseFilename}
                className="mt-1.5 block min-h-[36px] w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] hover:border-[var(--border-strong)]"
              />
            </div>

            {isWttZipFormat ? (
              <div className="space-y-2 border-t border-[var(--border-subtle)] pt-2.5">
                <div className="flex items-center gap-2.5">
                  <input
                    id={bundleToggleId}
                    type="checkbox"
                    checked={
                      exportFormat === 'presets'
                        ? includeAssortInPresetsZip
                        : includePresetsInAssortZip
                    }
                    onChange={(e) => {
                      if (exportFormat === 'presets') {
                        onIncludeAssortInPresetsZipChange(e.target.checked);
                      } else {
                        onIncludePresetsInAssortZipChange(e.target.checked);
                      }
                    }}
                    className="tactical-checkbox"
                  />
                  <label
                    htmlFor={bundleToggleId}
                    className="cursor-pointer text-xs font-medium text-[var(--text-primary)]"
                  >
                    {exportFormat === 'presets'
                      ? 'Also include Trader Assort in .zip'
                      : 'Also include Presets + en.json in .zip'}
                  </label>
                </div>

                {bundleEntries.length > 0 ? (
                  <p className="m-0 text-[11px] leading-relaxed text-[var(--text-muted)]">
                    <span className="font-medium text-[var(--text-secondary)]">
                      Files in <code translate="no">{safeBaseFilename}.zip</code>:
                    </span>{' '}
                    {bundleEntries.map((entry, idx) => (
                      <span key={entry.path}>
                        {idx > 0 ? ' · ' : ''}
                        <code translate="no" className="text-[var(--text-secondary)]">
                          {entry.path}
                        </code>
                      </span>
                    ))}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        </details>
      </div>

      {exportFormat === 'presets' ? (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-panel)] px-2 py-1 sm:px-4">
          <div
            role="tablist"
            aria-label="Output file preview"
            className="workbench-scroll flex items-center gap-0.5 overflow-x-auto sm:gap-1"
          >
            <button
              ref={presetsTabRef}
              id="tab-presets"
              type="button"
              role="tab"
              aria-selected={activeTab === 'presets'}
              aria-controls="output-tabpanel"
              tabIndex={activeTab === 'presets' ? 0 : -1}
              onKeyDown={handleTabKeyDown}
              onClick={() => {
                onTabChange('presets');
              }}
              className={`tab-button inline-flex min-h-[40px] shrink-0 items-center gap-1 whitespace-nowrap px-2 py-1.5 text-xs font-medium sm:gap-1.5 sm:px-3 ${
                activeTab === 'presets'
                  ? 'text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span>Presets JSON</span>
              <span className="tabular-nums text-[var(--text-muted)]">
                ({conversion.exportedCount})
              </span>
            </button>

            <button
              ref={localesTabRef}
              id="tab-locales"
              type="button"
              role="tab"
              aria-selected={activeTab === 'locales'}
              aria-controls="output-tabpanel"
              tabIndex={activeTab === 'locales' ? 0 : -1}
              onKeyDown={handleTabKeyDown}
              onClick={() => {
                onTabChange('locales');
              }}
              className={`tab-button inline-flex min-h-[40px] shrink-0 items-center gap-1 whitespace-nowrap px-2 py-1.5 text-xs font-medium sm:gap-1.5 sm:px-3 ${
                activeTab === 'locales'
                  ? 'text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span>Locale JSON</span>
              <span className="tabular-nums text-[var(--text-muted)]">({localeCount})</span>
              {localeCount > 0 ? (
                <span
                  className="rounded-full border border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-amber)]"
                  title='Needed when "Show this name in-game" is on so SPT displays your custom build names'
                >
                  Needed
                </span>
              ) : null}
            </button>
          </div>

          <div className="flex items-center gap-1.5 px-2 pb-1.5 sm:px-0 sm:py-1">
            <button
              type="button"
              disabled={!hasOutput}
              onClick={() => {
                void handleCopy();
              }}
              className="btn-press inline-flex min-h-[32px] items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-amber)] hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              {copyButtonLabel}
            </button>
            <button
              type="button"
              disabled={!hasOutput}
              title={`Download ${activeFilename}`}
              onClick={handleDownloadJson}
              className="btn-press inline-flex min-h-[32px] items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-amber)] hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <DownloadIcon className="h-3.5 w-3.5" />
              <span>
                Download <span translate="no">{activeTab === 'locales' ? 'en.json' : '.json'}</span>
              </span>
            </button>
          </div>
        </div>
      ) : null}

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-panel)] px-4 py-2 text-xs">
        <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
          <FolderIcon className="h-3.5 w-3.5 shrink-0 text-[var(--accent-amber)]" />
          {exportFormat === 'assort' ? (
            assortOptions.mode === 'wtt-custom-assort' ? (
              <>
                <span className="text-[var(--text-secondary)]">Drop into</span>
                <code
                  translate="no"
                  className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px] text-[var(--text-primary)]"
                >
                  db/CustomAssortSchemes/
                </code>
              </>
            ) : (
              <>
                <span className="text-[var(--text-secondary)]">Merge into</span>
                <code
                  translate="no"
                  className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px] text-[var(--text-primary)]"
                >
                  assort.json
                </code>
              </>
            )
          ) : exportFormat === 'quest-rewards' ? (
            <>
              <span className="text-[var(--text-secondary)]">Paste into</span>
              <code
                translate="no"
                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px] text-[var(--text-primary)]"
              >
                rewards
              </code>
              <span className="text-[var(--text-muted)]">in quests JSON</span>
            </>
          ) : exportFormat === 'weapon-builds' ? (
            <>
              <span className="text-[var(--text-secondary)]">Import into</span>
              <code
                translate="no"
                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px] text-[var(--text-primary)]"
              >
                userbuilds.weaponBuilds
              </code>
            </>
          ) : activeTab === 'presets' ? (
            <>
              <span className="text-[var(--text-secondary)]">Drop into</span>
              <code
                translate="no"
                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px] text-[var(--text-primary)]"
              >
                db/CustomWeaponPresets/
              </code>
            </>
          ) : (
            <>
              <span className="text-[var(--text-secondary)]">Merge into</span>
              <code
                translate="no"
                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px] text-[var(--text-primary)]"
              >
                db/CustomLocales/en.json
              </code>
            </>
          )}
        </div>

        <span
          translate="no"
          className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--text-muted)]"
        >
          {activeFilename}
          {hasOutput ? ` · ${lineCount} lines` : ''}
        </span>
      </div>

      <div
        id={exportFormat === 'presets' ? 'output-tabpanel' : undefined}
        role={exportFormat === 'presets' ? 'tabpanel' : undefined}
        aria-labelledby={
          exportFormat === 'presets'
            ? activeTab === 'presets'
              ? 'tab-presets'
              : 'tab-locales'
            : undefined
        }
        tabIndex={0}
        className="workbench-scroll min-h-[220px] max-h-[55vh] flex-1 overflow-auto bg-[var(--bg-canvas)] p-4 lg:min-h-[260px] lg:max-h-none"
      >
        {exportFormat === 'assort' ? (
          !hasOutput ? (
            <p className="max-w-[60ch] text-sm leading-relaxed text-[var(--text-secondary)]">
              {assortConversion.errors.length > 0 ? (
                'Fix the trader or pricing errors above to generate your assort JSON.'
              ) : (
                <>
                  No builds selected yet. Check at least one build under{' '}
                  <strong className="font-medium text-[var(--text-primary)]">Pick builds</strong> to
                  generate your trader assort.
                </>
              )}
            </p>
          ) : (
            <pre
              translate="no"
              className="m-0 font-mono text-xs leading-5 text-[var(--text-primary)]"
            >
              <code>{activeJson}</code>
            </pre>
          )
        ) : exportFormat === 'quest-rewards' ? (
          !hasOutput ? (
            <p className="max-w-[60ch] text-sm leading-relaxed text-[var(--text-secondary)]">
              {questRewardConversion.errors.length > 0 ? (
                'Fix the errors above to generate your quest rewards.'
              ) : (
                <>
                  No builds selected yet. Check at least one build under{' '}
                  <strong className="font-medium text-[var(--text-primary)]">Pick builds</strong> to
                  generate your quest rewards.
                </>
              )}
            </p>
          ) : (
            <pre
              translate="no"
              className="m-0 font-mono text-xs leading-5 text-[var(--text-primary)]"
            >
              <code>{activeJson}</code>
            </pre>
          )
        ) : exportFormat === 'weapon-builds' ? (
          !hasOutput ? (
            <p className="max-w-[60ch] text-sm leading-relaxed text-[var(--text-secondary)]">
              {weaponBuildConversion.errors.length > 0 ? (
                'Fix the errors above to generate your weapon build JSON.'
              ) : (
                <>
                  No builds selected yet. Check at least one build under{' '}
                  <strong className="font-medium text-[var(--text-primary)]">Pick builds</strong> to
                  generate your weapon build JSON.
                </>
              )}
            </p>
          ) : (
            <pre
              translate="no"
              className="m-0 font-mono text-xs leading-5 text-[var(--text-primary)]"
            >
              <code>{activeJson}</code>
            </pre>
          )
        ) : activeTab === 'presets' && conversion.exportedCount === 0 ? (
          <p className="max-w-[60ch] text-sm leading-relaxed text-[var(--text-secondary)]">
            {conversion.errors.length > 0 ? (
              'Fix the preset ID error above to generate your presets.'
            ) : (
              <>
                No builds selected yet. Check at least one build under{' '}
                <strong className="font-medium text-[var(--text-primary)]">Pick builds</strong> to
                generate your presets.
              </>
            )}
          </p>
        ) : activeTab === 'locales' && localeCount === 0 ? (
          <p className="max-w-[60ch] text-sm leading-relaxed text-[var(--text-secondary)]">
            None of your selected builds use custom names. Turn on{' '}
            <strong className="font-medium text-[var(--text-primary)]">
              Show this name in-game
            </strong>{' '}
            if you want an <code translate="no">en.json</code> file.
          </p>
        ) : (
          <pre
            translate="no"
            className="m-0 font-mono text-xs leading-5 text-[var(--text-primary)]"
          >
            <code>{activeJson}</code>
          </pre>
        )}
      </div>

      {hasOutput ? (
        <div className="shrink-0 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2 text-[11px] leading-relaxed text-[var(--text-muted)]">
          <p className="m-0">
            Working on this mod locally?{' '}
            <a
              href="https://github.com/TerribleTurtle/spt-id-lens"
              target="_blank"
              rel="noopener noreferrer"
              className="rounded font-medium text-[var(--text-secondary)] underline decoration-[var(--border-strong)] underline-offset-2 transition-colors hover:text-[var(--accent-amber)] hover:decoration-[var(--accent-amber)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-amber)]"
            >
              SPT ID Lens
            </a>{' '}
            adds inline names and stats to exported JSON in VS Code, and{' '}
            <a
              href="https://github.com/TerribleTurtle/spt-data-diff"
              target="_blank"
              rel="noopener noreferrer"
              className="rounded font-medium text-[var(--text-secondary)] underline decoration-[var(--border-strong)] underline-offset-2 transition-colors hover:text-[var(--accent-amber)] hover:decoration-[var(--accent-amber)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-amber)]"
            >
              SPT Data Diff
            </a>{' '}
            checks exported IDs for breaking changes across SPT updates.
          </p>
        </div>
      ) : null}
    </section>
  );
}
