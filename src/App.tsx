import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { BuildInspector } from './components/BuildInspector';
import { ExportPreview, type ExportTabId } from './components/ExportPreview';
import {
  AlertTriangleIcon,
  CodeIcon,
  CrosshairMarkIcon,
  LayersIcon,
  RefreshIcon,
  ShieldCheckIcon,
  UploadIcon,
  XIcon,
} from './components/Icons';
import { PasteJsonDialog } from './components/PasteJsonDialog';
import { convertBuildsToPresets, createInitialConfigs } from './core/convertPresets';
import { getBundledItemCount, resolveItemName } from './core/itemNames';
import {
  createMongoIdGenerator,
  isValidMongoId,
  mintRandomSeedHex,
} from './core/mongoId';
import { parseWeaponBuilds } from './core/parseProfile';
import { SAMPLE_PROFILE_JSON } from './core/sampleProfile';
import type { ParsedWeaponBuild, PresetExportConfig, ProfileSourceFormat } from './core/types';

interface LoadedSession {
  readonly sourceLabel: string;
  readonly sourceFormat: ProfileSourceFormat;
  readonly builds: readonly ParsedWeaponBuild[];
  readonly parseWarnings: readonly string[];
}

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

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
  const [activeTab, setActiveTab] = useState<ExportTabId>('presets');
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
    setActiveBuildKey(result.builds[0]?.sourceKey ?? null);
    setSearchQuery('');
    setLoadError(null);
    setAnnouncement(
      `Loaded ${result.builds.length} weapon ${result.builds.length === 1 ? 'build' : 'builds'} from ${sourceLabel}.`,
    );
    return null;
  }

  async function handleFileLoad(file: File) {
    if (file.size > MAX_UPLOAD_BYTES) {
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
    setAnnouncement('Regenerated preset and item MongoIds for the active build.');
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
    setAnnouncement('Regenerated preset and item MongoIds for all builds.');
  }

  function handleClear() {
    setSession(null);
    setConfigs([]);
    setActiveBuildKey(null);
    setSearchQuery('');
    setLoadError(null);
    setAnnouncement('Cleared loaded profile.');
  }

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
      return (
        buildName.includes(q) ||
        weaponName.includes(q) ||
        build.baseWeaponTpl.toLowerCase().includes(q)
      );
    });
  }, [session, searchQuery, configByKey]);

  const activeBuild = useMemo(() => {
    if (session === null) return null;
    return (
      session.builds.find((b) => b.sourceKey === activeBuildKey) ?? session.builds[0] ?? null
    );
  }, [session, activeBuildKey]);

  const activeConfig =
    activeBuild !== null ? (configByKey.get(activeBuild.sourceKey) ?? null) : null;

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      <a href="#main-workbench" className="skip-link">
        Skip to workbench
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
                Profile weapon builds to <code translate="no">ItemPresets</code> / WTT-CommonLib &amp;
                Locale JSON
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-olive-border)] bg-[var(--accent-olive-bg)] px-3 py-1 text-xs font-medium text-[var(--accent-olive)]"
              title="All parsing and JSON generation runs inside your browser with zero outbound network requests."
            >
              <ShieldCheckIcon className="h-3.5 w-3.5" />
              100% browser-local · never uploaded
            </span>

            {session !== null ? (
              <>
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
              </>
            ) : null}
          </div>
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
            <span>Drop JSON file anywhere to replace the active profile session.</span>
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
                    Drop an SPT profile JSON to convert saved weapon builds
                  </h2>
                  <p className="mt-1.5 max-w-[65ch] text-sm leading-relaxed text-[var(--text-secondary)]">
                    Reads <code translate="no">userbuilds.weaponBuilds</code> from SPT 3.11, 4.x, or
                    5.0 profiles, legacy <code translate="no">weaponbuilds</code>, single-build
                    exports, or existing <code translate="no">ItemPresets</code> dictionaries. Your
                    file stays on your device.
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
                  Choose Profile JSON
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
                  Load Sample Profile
                </button>
              </div>

              <dl className="mt-6 grid gap-4 border-t border-[var(--border-subtle)] pt-5 text-xs sm:grid-cols-3">
                <div>
                  <dt className="font-medium text-[var(--text-primary)]">Fresh 24-hex IDs</dt>
                  <dd className="mt-1 leading-relaxed text-[var(--text-secondary)]">
                    Mints collision-free MongoIds and remaps every <code translate="no">parentId</code>{' '}
                    chain automatically.
                  </dd>
                </div>
                <div>
                  <dt className="font-medium text-[var(--text-primary)]">
                    Offline part resolution
                  </dt>
                  <dd className="mt-1 leading-relaxed tabular-nums text-[var(--text-secondary)]">
                    {bundledCount.toLocaleString('en-US')} vanilla short names bundled locally;
                    custom mod IDs pass through safely.
                  </dd>
                </div>
                <div>
                  <dt className="font-medium text-[var(--text-primary)]">
                    Crash-guarded defaults
                  </dt>
                  <dd className="mt-1 leading-relaxed text-[var(--text-secondary)]">
                    Strips stash <code translate="no">upd</code> fields and keeps{' '}
                    <code translate="no">_encyclopedia</code> off unless opted in.
                  </dd>
                </div>
              </dl>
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
                        Build Picker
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
                    Regenerate All Builds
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
                      Include all ({selectedCount}/{configs.length})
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
                        placeholder="Filter builds…"
                        className="block min-h-[36px] w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] hover:border-[var(--border-strong)]"
                      />
                    </search>
                  ) : null}
                </div>

                <ul
                  aria-label="Weapon builds"
                  className="workbench-scroll m-0 max-h-[320px] list-none space-y-1.5 overflow-y-auto p-2.5"
                >
                  {filteredBuilds.length === 0 ? (
                    <li className="px-4 py-6 text-center text-xs text-[var(--text-secondary)]">
                      No weapon builds match “{searchQuery}”.
                    </li>
                  ) : (
                    filteredBuilds.map((build) => {
                      const cfg = configByKey.get(build.sourceKey);
                      if (cfg === undefined) return null;
                      const isActive = activeBuild?.sourceKey === build.sourceKey;
                      const weapon = resolveItemName(build.baseWeaponTpl);
                      const normalizedId = cfg.presetId.trim().toLowerCase();
                      const hasIdIssue =
                        cfg.selected &&
                        (!isValidMongoId(normalizedId) || duplicatePresetIds.has(normalizedId));
                      const hasEncConflict =
                        cfg.selected &&
                        cfg.includeEncyclopedia &&
                        conflictWeaponTpls.has(build.baseWeaponTpl);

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
                                {hasIdIssue || hasEncConflict ? (
                                  <AlertTriangleIcon className="h-3.5 w-3.5 shrink-0 text-[var(--danger-text)]" />
                                ) : null}
                              </span>
                              <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-secondary)]">
                                <span
                                  translate={weapon.isCustom ? 'no' : undefined}
                                  className={
                                    weapon.isCustom ? 'font-mono text-[var(--warning-text)]' : ''
                                  }
                                >
                                  {weapon.displayName}
                                </span>
                                <span className="tabular-nums text-[var(--text-muted)]">
                                  {build.items.length}{' '}
                                  {build.items.length === 1 ? 'part' : 'parts'}
                                </span>
                                {!cfg.selected ? (
                                  <span className="rounded bg-[var(--warning-bg)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--warning-text)]">
                                    Excluded
                                  </span>
                                ) : null}
                                {cfg.includeEncyclopedia ? (
                                  <span className="text-[var(--danger-text)]">
                                    <code translate="no">_encyclopedia</code>
                                  </span>
                                ) : null}
                              </span>
                            </span>

                            <span
                              className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                                isActive
                                  ? 'border border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] text-[var(--accent-amber)]'
                                  : 'text-[var(--text-muted)]'
                              }`}
                            >
                              {isActive ? 'Inspecting' : 'Inspect'}
                            </span>
                          </button>
                        </li>
                      );
                    })
                  )}
                </ul>
              </section>

              {activeBuild !== null && activeConfig !== null ? (
                <BuildInspector
                  key={activeBuild.sourceKey}
                  build={activeBuild}
                  config={activeConfig}
                  isDuplicateId={duplicatePresetIds.has(activeConfig.presetId.trim().toLowerCase())}
                  hasEncyclopediaConflict={conflictWeaponTpls.has(activeBuild.baseWeaponTpl)}
                  onChange={(patch) => {
                    updateConfig(activeBuild.sourceKey, patch);
                    if (patch.selected !== undefined) {
                      setAnnouncement(
                        patch.selected
                          ? `Included ${activeConfig.name} in export.`
                          : `Excluded ${activeConfig.name} from export.`,
                      );
                    }
                  }}
                  onRegenerateBuildIds={() => {
                    regenerateSingleBuildIds(activeBuild.sourceKey);
                  }}
                />
              ) : null}
            </div>

            <ExportPreview
              conversion={conversion}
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
            SPT Preset Exporter · runs locally with zero runtime network requests
          </span>
          <span className="tabular-nums text-[var(--text-muted)]">
            {bundledCount.toLocaleString('en-US')} offline item names · SPT 3.11 / 4.x / 5.0 &amp;
            WTT-CommonLib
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
