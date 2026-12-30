import { useEffect, useMemo, useRef, useState } from 'react';
import { resolveItemName } from '../core/itemNames';
import type { ConversionResult } from '../core/types';
import {
  AlertTriangleIcon,
  CheckIcon,
  ClipboardIcon,
  DownloadIcon,
  FileCodeIcon,
  FolderIcon,
} from './Icons';

export type ExportTabId = 'presets' | 'locales';

interface ExportPreviewProps {
  readonly conversion: ConversionResult;
  readonly activeTab: ExportTabId;
  readonly onTabChange: (tab: ExportTabId) => void;
  readonly onAnnounce: (message: string) => void;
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

export function ExportPreview({
  conversion,
  activeTab,
  onTabChange,
  onAnnounce,
}: ExportPreviewProps) {
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [copiedTab, setCopiedTab] = useState<ExportTabId | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const presetsTabRef = useRef<HTMLButtonElement | null>(null);
  const localesTabRef = useRef<HTMLButtonElement | null>(null);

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

  const localeCount = Object.keys(conversion.locales).length;
  const totalItemCount = useMemo(() => {
    let count = 0;
    for (const preset of Object.values(conversion.itemPresets)) {
      count += preset._items.length;
    }
    return count;
  }, [conversion.itemPresets]);

  const activeJson = activeTab === 'presets' ? presetsJson : localesJson;
  const activeFilename =
    activeTab === 'presets' ? 'custom-weapon-presets.json' : 'en.json';
  const hasOutput =
    activeTab === 'presets' ? conversion.exportedCount > 0 : localeCount > 0;
  const lineCount = useMemo(
    () => (hasOutput ? activeJson.split('\n').length - 1 : 0),
    [activeJson, hasOutput],
  );

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(activeJson);
      setCopiedTab(activeTab);
      setCopyStatus('copied');
      onAnnounce(
        activeTab === 'presets'
          ? 'Copied ItemPresets JSON to clipboard.'
          : 'Copied Locale JSON to clipboard.',
      );
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedTab(null);
        setCopyStatus('idle');
      }, 2200);
    } catch {
      setCopiedTab(activeTab);
      setCopyStatus('failed');
      onAnnounce('Clipboard access failed. Select the JSON preview and copy manually.');
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedTab(null);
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
              Mod Files Output
            </h2>
            <p className="mt-0.5 text-xs tabular-nums text-[var(--text-secondary)]">
              {conversion.exportedCount}{' '}
              {conversion.exportedCount === 1 ? 'preset' : 'presets'} · {totalItemCount}{' '}
              {totalItemCount === 1 ? 'item' : 'items'}
              {localeCount > 0
                ? ` · ${localeCount} locale ${localeCount === 1 ? 'key' : 'keys'}`
                : ''}
            </p>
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
            {copiedTab === activeTab && copyStatus === 'copied' ? (
              <>
                <CheckIcon className="h-3.5 w-3.5 text-[var(--accent-olive)]" />
                Copied
              </>
            ) : copiedTab === activeTab && copyStatus === 'failed' ? (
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

      <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-panel)] px-2 pt-1 sm:px-4">
        <div
          role="tablist"
          aria-label="Mod file output tabs"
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
            <span>ItemPresets / WTT JSON</span>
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
            <span className="tabular-nums text-xs text-[var(--text-muted)]">({localeCount})</span>
            {localeCount > 0 ? (
              <span
                className="rounded-full border border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-amber)] sm:px-2 sm:text-[11px]"
                title="Required when _changeWeaponName is active so SPT displays custom build names"
              >
                Required
              </span>
            ) : null}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2.5 text-xs">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <FolderIcon className="h-3.5 w-3.5 shrink-0 text-[var(--accent-amber)]" />
          {activeTab === 'presets' ? (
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

      {(conversion.errors.length > 0 ||
        conversion.encyclopediaConflicts.length > 0 ||
        conversion.warnings.length > 0) && (
        <div className="space-y-2 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3">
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
            const weaponName = resolveItemName(conflict.weaponTpl).displayName;
            return (
              <div
                key={conflict.weaponTpl}
                role="alert"
                className="flex items-start gap-2 rounded-md border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger-text)]"
              >
                <AlertTriangleIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  Duplicate <code translate="no">_encyclopedia</code> for {weaponName} (
                  <code translate="no">{conflict.weaponTpl}</code>) on{' '}
                  {conflict.presetNames.join(', ')}. Turn off{' '}
                  <code translate="no">_encyclopedia</code> on duplicate builds to avoid an SPT
                  server boot crash.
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
        </div>
      )}

      <div
        role="tabpanel"
        aria-labelledby={activeTab === 'presets' ? 'tab-presets' : 'tab-locales'}
        tabIndex={0}
        className="workbench-scroll max-h-[60vh] min-h-[280px] flex-1 overflow-auto bg-[var(--bg-canvas)] p-4 lg:max-h-none"
      >
        {activeTab === 'presets' && conversion.exportedCount === 0 ? (
          <p className="max-w-[60ch] text-sm leading-relaxed text-[var(--text-secondary)]">
            No builds are included yet. Check at least one valid weapon build in{' '}
            <strong className="font-medium text-[var(--text-primary)]">Build Picker</strong> (or
            click <strong className="font-medium text-[var(--text-primary)]">Include in Export</strong>{' '}
            in the inspector) to generate <code translate="no">ItemPresets</code> JSON.
          </p>
        ) : activeTab === 'locales' && localeCount === 0 ? (
          <p className="max-w-[60ch] text-sm leading-relaxed text-[var(--text-secondary)]">
            No included builds have <code translate="no">_changeWeaponName</code> enabled. Turn on{' '}
            <strong className="font-medium text-[var(--text-primary)]">Override weapon name</strong>{' '}
            under <strong className="font-medium text-[var(--text-primary)]">Identity</strong> to
            emit <code translate="no">en.json</code> locale entries.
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
