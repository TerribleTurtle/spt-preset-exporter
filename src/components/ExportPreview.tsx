import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  isValidTraderKey,
  isWttTraderAlias,
  WTT_TRADER_ALIASES,
  WTT_TRADER_LABELS,
  type WttTraderAlias,
} from '../core/convertAssort';
import { resolveItemNameWithOverlay } from '../core/itemNames';
import type {
  AssortConversionResult,
  AssortExportOptions,
  AssortItemSettings,
  AssortOutputMode,
  ConversionResult,
  ExportFormat,
} from '../core/types';
import { AssortSettingsFields, formatAssortOfferSummary } from './BuildInspector';
import {
  AlertTriangleIcon,
  CheckIcon,
  ChevronRightIcon,
  ClipboardIcon,
  DownloadIcon,
  FileCodeIcon,
  FolderIcon,
} from './Icons';

export type ExportTabId = 'presets' | 'locales';

interface ExportPreviewProps {
  readonly exportFormat: ExportFormat;
  readonly onExportFormatChange: (format: ExportFormat) => void;
  readonly conversion: ConversionResult;
  readonly assortConversion: AssortConversionResult;
  readonly assortOptions: AssortExportOptions;
  readonly customTraderId: string;
  readonly useCustomTraderId: boolean;
  readonly onAssortModeChange: (mode: AssortOutputMode) => void;
  readonly onTraderAliasChange: (alias: WttTraderAlias) => void;
  readonly onToggleCustomTraderId: (useCustom: boolean) => void;
  readonly onCustomTraderIdChange: (id: string) => void;
  readonly onAssortDefaultsChange: (defaults: AssortItemSettings) => void;
  readonly activeTab: ExportTabId;
  readonly onTabChange: (tab: ExportTabId) => void;
  readonly onAnnounce: (message: string) => void;
  readonly customNameOverlay?: Readonly<Record<string, string>>;
}

function downloadJsonFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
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

const CUSTOM_TRADER_SELECT_VALUE = '__custom__';

export function ExportPreview({
  exportFormat,
  onExportFormatChange,
  conversion,
  assortConversion,
  assortOptions,
  customTraderId,
  useCustomTraderId,
  onAssortModeChange,
  onTraderAliasChange,
  onToggleCustomTraderId,
  onCustomTraderIdChange,
  onAssortDefaultsChange,
  activeTab,
  onTabChange,
  onAnnounce,
  customNameOverlay,
}: ExportPreviewProps) {
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const presetsTabRef = useRef<HTMLButtonElement | null>(null);
  const localesTabRef = useRef<HTMLButtonElement | null>(null);

  const formatPrefix = useId();
  const traderSelectId = useId();
  const customTraderInputId = useId();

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

  const localeCount = Object.keys(conversion.locales).length;
  const totalPresetItemCount = useMemo(() => {
    let count = 0;
    for (const preset of Object.values(conversion.itemPresets)) {
      count += preset._items.length;
    }
    return count;
  }, [conversion.itemPresets]);

  const activeCopyKey =
    exportFormat === 'presets' ? `presets-${activeTab}` : `assort-${assortOptions.mode}`;

  const activeJson =
    exportFormat === 'assort'
      ? assortJson
      : activeTab === 'presets'
        ? presetsJson
        : localesJson;

  const activeFilename =
    exportFormat === 'assort'
      ? assortOptions.mode === 'raw-assort'
        ? 'assort.json'
        : assortConversion.normalizedTraderKey !== null &&
            isWttTraderAlias(assortConversion.normalizedTraderKey)
          ? `${assortConversion.normalizedTraderKey}-assort.json`
          : 'custom-assort-scheme.json'
      : activeTab === 'presets'
        ? 'custom-weapon-presets.json'
        : 'en.json';

  const hasOutput =
    exportFormat === 'assort'
      ? assortConversion.exportedCount > 0 &&
        (assortOptions.mode === 'raw-assort' || assortConversion.wttOutput !== null)
      : activeTab === 'presets'
        ? conversion.exportedCount > 0
        : localeCount > 0;

  const lineCount = useMemo(
    () => (hasOutput ? activeJson.split('\n').length - 1 : 0),
    [activeJson, hasOutput],
  );

  const customTraderInvalid =
    assortOptions.mode === 'wtt-custom-assort' &&
    useCustomTraderId &&
    !isValidTraderKey(customTraderId);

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
      onAnnounce(
        exportFormat === 'assort'
          ? 'Copied Trader Assort JSON to clipboard.'
          : activeTab === 'presets'
            ? 'Copied Presets JSON to clipboard.'
            : 'Copied Locale JSON to clipboard.',
      );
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

  function handleDownload() {
    downloadJsonFile(activeFilename, activeJson);
    onAnnounce(`Downloaded ${activeFilename}.`);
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

  const hasAlerts =
    exportFormat === 'assort'
      ? assortConversion.errors.length > 0 || assortConversion.warnings.length > 0
      : conversion.errors.length > 0 ||
        conversion.encyclopediaConflicts.length > 0 ||
        conversion.warnings.length > 0;

  return (
    <section
      aria-labelledby="output-heading"
      className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-panel-header)] px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <FileCodeIcon className="h-4 w-4 text-[var(--accent-amber)]" />
          <div className="min-w-0">
            <h2
              id="output-heading"
              className="text-sm font-semibold tracking-[-0.01em] text-[var(--text-primary)]"
            >
              Output
            </h2>
            {exportFormat === 'assort' ? (
              <p className="mt-0.5 text-xs tabular-nums text-[var(--text-secondary)]">
                {assortConversion.exportedCount}{' '}
                {assortConversion.exportedCount === 1 ? 'weapon offer' : 'weapon offers'} ·{' '}
                {assortConversion.assort.items.length}{' '}
                {assortConversion.assort.items.length === 1 ? 'item' : 'items'}
              </p>
            ) : (
              <p className="mt-0.5 text-xs tabular-nums text-[var(--text-secondary)]">
                {conversion.exportedCount}{' '}
                {conversion.exportedCount === 1 ? 'preset' : 'presets'} · {totalPresetItemCount}{' '}
                {totalPresetItemCount === 1 ? 'part' : 'parts'}
                {localeCount > 0
                  ? ` · ${localeCount} ${localeCount === 1 ? 'locale entry' : 'locale entries'}`
                  : ''}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!hasOutput}
            onClick={() => {
              void handleCopy();
            }}
            className="btn-press inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-amber)] hover:bg-[var(--bg-hover)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            {copiedKey === activeCopyKey && copyStatus === 'copied' ? (
              <>
                <CheckIcon className="h-3.5 w-3.5 text-[var(--accent-olive)]" />
                Copied
              </>
            ) : copiedKey === activeCopyKey && copyStatus === 'failed' ? (
              <>
                <AlertTriangleIcon className="h-3.5 w-3.5 text-[var(--danger-text)]" />
                Copy Failed
              </>
            ) : (
              <>
                <ClipboardIcon className="h-3.5 w-3.5" />
                Copy JSON
              </>
            )}
          </button>

          <button
            type="button"
            disabled={!hasOutput}
            onClick={handleDownload}
            className="btn-press inline-flex min-h-[36px] items-center gap-1.5 rounded-md bg-[var(--accent-amber)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-amber-ink)] hover:bg-[var(--accent-amber-hover)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <DownloadIcon className="h-3.5 w-3.5" />
            Download <span translate="no">.json</span>
          </button>
        </div>
      </div>

      <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2.5">
        <fieldset className="m-0 border-0 p-0">
          <legend className="sr-only">Output format</legend>
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                { id: 'presets', label: 'ItemPresets + en.json' },
                { id: 'assort', label: 'Trader Assort' },
              ] as const
            ).map((opt) => {
              const checked = exportFormat === opt.id;
              const radioId = `${formatPrefix}-format-${opt.id}`;
              return (
                <label
                  key={opt.id}
                  htmlFor={radioId}
                  className={`flex min-h-[38px] cursor-pointer items-center justify-center rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${
                    checked
                      ? 'border-[var(--accent-amber)] bg-[var(--accent-amber-bg)] text-[var(--accent-amber)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <input
                    id={radioId}
                    type="radio"
                    name={`${formatPrefix}-exportFormat`}
                    value={opt.id}
                    checked={checked}
                    onChange={() => {
                      onExportFormatChange(opt.id);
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

      {exportFormat === 'presets' ? (
        <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-panel)] px-2 pt-1 sm:px-4">
          <div
            role="tablist"
            aria-label="Output tabs"
            className="workbench-scroll flex items-center gap-0.5 overflow-x-auto sm:gap-1"
          >
            <button
              ref={presetsTabRef}
              id="tab-presets"
              type="button"
              role="tab"
              aria-selected={activeTab === 'presets'}
              tabIndex={activeTab === 'presets' ? 0 : -1}
              onKeyDown={handleTabKeyDown}
              onClick={() => {
                onTabChange('presets');
              }}
              className={`tab-button inline-flex min-h-[44px] shrink-0 items-center gap-1 whitespace-nowrap px-2 py-2 text-xs font-medium sm:gap-1.5 sm:px-3 sm:text-sm ${
                activeTab === 'presets'
                  ? 'text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span>Presets JSON</span>
              <span className="tabular-nums text-xs text-[var(--text-muted)]">
                ({conversion.exportedCount})
              </span>
            </button>

            <button
              ref={localesTabRef}
              id="tab-locales"
              type="button"
              role="tab"
              aria-selected={activeTab === 'locales'}
              tabIndex={activeTab === 'locales' ? 0 : -1}
              onKeyDown={handleTabKeyDown}
              onClick={() => {
                onTabChange('locales');
              }}
              className={`tab-button inline-flex min-h-[44px] shrink-0 items-center gap-1 whitespace-nowrap px-2 py-2 text-xs font-medium sm:gap-1.5 sm:px-3 sm:text-sm ${
                activeTab === 'locales'
                  ? 'text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span>Locale JSON</span>
              <span className="tabular-nums text-xs text-[var(--text-muted)]">
                ({localeCount})
              </span>
              {localeCount > 0 ? (
                <span
                  className="rounded-full border border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-amber)] sm:px-2 sm:text-[11px]"
                  title='Needed when "Show this name in-game" is on so SPT displays your custom build names'
                >
                  Needed
                </span>
              ) : null}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3 border-b border-[var(--border-subtle)] bg-[var(--bg-panel)] px-4 py-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <fieldset className="m-0 min-w-0 border-0 p-0">
              <legend className="block text-xs font-medium text-[var(--text-primary)]">
                Assort shape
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
                  Trader key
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
                Custom trader MongoId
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

          <details className="workbench-disclosure rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
            <summary className="flex min-h-[40px] cursor-pointer list-none items-center justify-between gap-2 px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] select-none hover:bg-[var(--bg-hover)]">
              <span className="inline-flex items-center gap-2">
                <ChevronRightIcon className="disclosure-chevron h-3.5 w-3.5 text-[var(--text-muted)]" />
                <span>Bulk defaults (all guns)</span>
              </span>
              <span className="tabular-nums text-[var(--text-secondary)]">
                {formatAssortOfferSummary(assortOptions.defaults)}
              </span>
            </summary>
            <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-panel)] p-3">
              <AssortSettingsFields
                legend="Bulk trader assort defaults"
                value={assortOptions.defaults}
                onChange={onAssortDefaultsChange}
                compact
              />
            </div>
          </details>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2.5 text-xs">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <FolderIcon className="h-3.5 w-3.5 shrink-0 text-[var(--accent-amber)]" />
          {exportFormat === 'assort' ? (
            assortOptions.mode === 'wtt-custom-assort' ? (
              <>
                <span className="font-medium text-[var(--text-secondary)]">Drop into</span>
                <code
                  translate="no"
                  className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px] text-[var(--text-primary)]"
                >
                  db/CustomAssortSchemes/
                </code>
                <span className="text-[var(--text-muted)]">wrapped by trader key</span>
              </>
            ) : (
              <>
                <span className="font-medium text-[var(--text-secondary)]">Merge into</span>
                <code
                  translate="no"
                  className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px] text-[var(--text-primary)]"
                >
                  assort.json
                </code>
                <span className="text-[var(--text-muted)]">
                  unwrapped <code translate="no">TraderAssort</code>
                </span>
              </>
            )
          ) : activeTab === 'presets' ? (
            <>
              <span className="font-medium text-[var(--text-secondary)]">Drop into</span>
              <code
                translate="no"
                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px] text-[var(--text-primary)]"
              >
                db/CustomWeaponPresets/
              </code>
              <span className="text-[var(--text-muted)]">
                or{' '}
                <code translate="no" className="text-[var(--text-secondary)]">
                  globalTable.ItemPresets
                </code>
              </span>
            </>
          ) : (
            <>
              <span className="font-medium text-[var(--text-secondary)]">Merge into</span>
              <code
                translate="no"
                className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 text-[11px] text-[var(--text-primary)]"
              >
                db/CustomLocales/en.json
              </code>
              <span className="text-[var(--text-muted)]">
                or{' '}
                <code translate="no" className="text-[var(--text-secondary)]">
                  locales/global/en.json
                </code>
              </span>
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

      {hasAlerts && (
        <div className="space-y-2 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3">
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

      <div
        role={exportFormat === 'presets' ? 'tabpanel' : undefined}
        aria-labelledby={
          exportFormat === 'presets'
            ? activeTab === 'presets'
              ? 'tab-presets'
              : 'tab-locales'
            : undefined
        }
        tabIndex={0}
        className="workbench-scroll max-h-[60vh] min-h-[280px] flex-1 overflow-auto bg-[var(--bg-canvas)] p-4 lg:max-h-none"
      >
        {exportFormat === 'assort' ? (
          !hasOutput ? (
            <p className="max-w-[60ch] text-sm leading-relaxed text-[var(--text-secondary)]">
              {assortConversion.errors.length > 0
                ? 'Fix the trader or pricing errors above to generate your assort JSON.'
                : 'No builds selected yet. Check at least one build under Weapon builds to generate trader assort JSON.'}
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
            No builds selected yet. Check at least one build under{' '}
            <strong className="font-medium text-[var(--text-primary)]">Weapon builds</strong> to
            generate your presets.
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
    </section>
  );
}
