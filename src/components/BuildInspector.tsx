import { useEffect, useId, useMemo, useState } from 'react';
import { buildAttachmentTree } from '../core/buildTree';
import { resolveItemName } from '../core/itemNames';
import { isValidMongoId } from '../core/mongoId';
import type { ParsedWeaponBuild, PresetExportConfig } from '../core/types';
import { AttachmentTree } from './AttachmentTree';
import {
  AlertTriangleIcon,
  CheckIcon,
  ChevronRightIcon,
  EyeOffIcon,
  RefreshIcon,
  ShieldAlertIcon,
  SlidersIcon,
} from './Icons';

interface BuildInspectorProps {
  readonly build: ParsedWeaponBuild;
  readonly config: PresetExportConfig;
  readonly isDuplicateId: boolean;
  readonly hasEncyclopediaConflict: boolean;
  readonly onChange: (patch: Partial<PresetExportConfig>) => void;
  readonly onRegenerateBuildIds: () => void;
}

export function BuildInspector({
  build,
  config,
  isDuplicateId,
  hasEncyclopediaConflict,
  onChange,
  onRegenerateBuildIds,
}: BuildInspectorProps) {
  const nameInputId = useId();
  const presetIdInputId = useId();
  const presetIdHintId = useId();
  const changeNameId = useId();
  const keepStateId = useId();
  const encyclopediaId = useId();

  const resolvedWeapon = useMemo(
    () => resolveItemName(build.baseWeaponTpl),
    [build.baseWeaponTpl],
  );
  const attachmentTree = useMemo(() => buildAttachmentTree(build), [build]);
  const customPartCount = useMemo(
    () => build.items.filter((item) => resolveItemName(item._tpl).isCustom).length,
    [build.items],
  );

  const idValid = isValidMongoId(config.presetId.trim());
  const idError = !idValid
    ? 'Enter a 24-character hexadecimal MongoId (0–9, a–f) or regenerate this build’s IDs.'
    : isDuplicateId
      ? 'Another selected build already uses this _id. Pick a unique 24-hex ID or regenerate.'
      : null;

  const needsAdvancedAttention = config.includeEncyclopedia || idError !== null;
  const [advancedOpen, setAdvancedOpen] = useState(needsAdvancedAttention);

  useEffect(() => {
    if (needsAdvancedAttention) {
      setAdvancedOpen(true);
    }
  }, [needsAdvancedAttention]);

  return (
    <section
      aria-labelledby="inspector-heading"
      className="min-w-0 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-panel-header)] px-4 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <SlidersIcon className="h-4 w-4 text-[var(--accent-amber)]" />
          <div className="min-w-0">
            <h2
              id="inspector-heading"
              className="text-sm font-semibold tracking-[-0.01em] text-[var(--text-primary)]"
            >
              Active Build Inspector
            </h2>
            <p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
              <span className="font-medium text-[var(--text-primary)]">{config.name}</span>
              {' · '}
              <span
                translate={resolvedWeapon.isCustom ? 'no' : undefined}
                className={resolvedWeapon.isCustom ? 'font-mono text-[var(--warning-text)]' : ''}
              >
                {resolvedWeapon.displayName}
              </span>{' '}
              <span className="tabular-nums text-[var(--text-muted)]">
                ({build.items.length} {build.items.length === 1 ? 'part' : 'parts'})
              </span>
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-5 p-4 sm:p-5">
        {!config.selected ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--warning-border)] bg-[var(--warning-bg)] px-3.5 py-2.5">
            <div className="flex min-w-0 flex-1 items-start gap-2.5 text-xs leading-relaxed">
              <EyeOffIcon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning-text)]" />
              <div className="min-w-0">
                <p className="font-semibold text-[var(--warning-text)]">
                  Excluded from mod files
                </p>
                <p className="text-[var(--text-secondary)]">
                  Edits below are kept, but this build is unchecked in Build Picker and omitted from
                  export.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                onChange({ selected: true });
              }}
              className="btn-press inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-md bg-[var(--accent-amber)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-amber-ink)] hover:bg-[var(--accent-amber-hover)]"
            >
              <CheckIcon className="h-3.5 w-3.5" />
              Include in Export
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-[var(--accent-olive-border)] bg-[var(--accent-olive-bg)] px-3.5 py-2">
            <div className="flex min-w-0 flex-1 items-start gap-2 text-xs leading-relaxed">
              <CheckIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-olive)]" />
              <p className="min-w-0">
                <span className="font-medium text-[var(--accent-olive)]">Included in export</span>
                <span className="text-[var(--text-secondary)]">
                  {' '}
                  · Emits to <code translate="no">ItemPresets</code>
                  {config.changeWeaponName ? (
                    <>
                      {' '}
                      &amp; <code translate="no">Locale JSON</code>
                    </>
                  ) : null}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onChange({ selected: false });
              }}
              className="btn-press inline-flex min-h-[32px] shrink-0 items-center rounded-md border border-[var(--border-strong)] bg-[var(--bg-panel)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--warning-border)] hover:text-[var(--warning-text)]"
            >
              Exclude
            </button>
          </div>
        )}

        <div className="space-y-3">
          <h3 className="text-xs font-semibold tracking-wide text-[var(--text-secondary)] uppercase">
            Identity
          </h3>

          <div className="min-w-0">
            <label
              htmlFor={nameInputId}
              className="block text-xs font-medium text-[var(--text-primary)]"
            >
              Preset Name (<code translate="no">_name</code> &amp; locale value)
            </label>
            <input
              id={nameInputId}
              name="presetName"
              type="text"
              autoComplete="off"
              value={config.name}
              onChange={(e) => {
                onChange({ name: e.target.value });
              }}
              placeholder="M4A1 Recce Block II…"
              className="mt-1.5 block min-h-[42px] w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] hover:border-[var(--border-strong)]"
            />
          </div>

          <div className="flex min-h-[44px] items-start gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5 hover:border-[var(--border-strong)]">
            <input
              id={changeNameId}
              type="checkbox"
              checked={config.changeWeaponName}
              onChange={(e) => {
                onChange({ changeWeaponName: e.target.checked });
              }}
              className="tactical-checkbox mt-0.5"
            />
            <label
              htmlFor={changeNameId}
              className="min-w-0 flex-1 cursor-pointer text-xs leading-relaxed"
            >
              <span className="block font-medium text-[var(--text-primary)]">
                Override weapon name (<code translate="no">_changeWeaponName</code>)
              </span>
              <span className="text-[var(--text-secondary)]">
                Adds this preset ID to <code translate="no">en.json</code> so SPT shows your custom
                build name in-game instead of the raw ID.
              </span>
            </label>
          </div>
        </div>

        <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-4">
          <h3 className="text-xs font-semibold tracking-wide text-[var(--text-secondary)] uppercase">
            Clean-up Options
          </h3>

          <div className="flex min-h-[44px] items-start gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5 hover:border-[var(--border-strong)]">
            <input
              id={keepStateId}
              type="checkbox"
              checked={config.keepWeaponState}
              onChange={(e) => {
                onChange({ keepWeaponState: e.target.checked });
              }}
              className="tactical-checkbox mt-0.5"
            />
            <label
              htmlFor={keepStateId}
              className="min-w-0 flex-1 cursor-pointer text-xs leading-relaxed"
            >
              <span className="block font-medium text-[var(--text-primary)]">
                Keep <code translate="no">FireMode</code> &amp; <code translate="no">Foldable</code>{' '}
                state
              </span>
              <span className="text-[var(--text-secondary)]">
                Off by default. Stash durability, FiR tags, and grid coordinates are always stripped
                cleanly.
              </span>
            </label>
          </div>
        </div>

        <div className="border-t border-[var(--border-subtle)] pt-4">
          <details className="workbench-disclosure rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] select-none hover:bg-[var(--bg-hover)]">
              <span className="inline-flex items-center gap-2">
                <ChevronRightIcon className="disclosure-chevron h-3.5 w-3.5 text-[var(--text-muted)]" />
                <span>Attachment Tree</span>
              </span>
              <span className="flex items-center gap-2 tabular-nums">
                {customPartCount > 0 ? (
                  <span className="rounded-full border border-[var(--warning-border)] bg-[var(--warning-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--warning-text)]">
                    {customPartCount} custom
                  </span>
                ) : null}
                <span className="text-[var(--text-secondary)]">
                  {build.items.length} {build.items.length === 1 ? 'part' : 'parts'}
                </span>
              </span>
            </summary>
            <div className="border-t border-[var(--border-subtle)] p-2.5">
              <AttachmentTree tree={attachmentTree} />
            </div>
          </details>
        </div>

        <div className="border-t border-[var(--border-subtle)] pt-4">
          <details
            open={advancedOpen}
            onToggle={(e) => {
              setAdvancedOpen(e.currentTarget.open);
            }}
            className={`workbench-disclosure rounded-lg border ${
              needsAdvancedAttention
                ? 'border-[var(--danger-border)] bg-[var(--danger-bg)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
            }`}
          >
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] select-none hover:bg-[var(--bg-hover)]">
              <span className="inline-flex items-center gap-2">
                <ChevronRightIcon className="disclosure-chevron h-3.5 w-3.5 text-[var(--text-muted)]" />
                <ShieldAlertIcon
                  className={`h-3.5 w-3.5 ${
                    needsAdvancedAttention ? 'text-[var(--danger-text)]' : 'text-[var(--text-muted)]'
                  }`}
                />
                <span>Advanced / SPT Crash Guard</span>
              </span>
              <span className="shrink-0 text-[11px] font-medium">
                {idError !== null ? (
                  <span className="rounded-full border border-[var(--danger-border)] bg-[var(--bg-panel)] px-2 py-0.5 text-[var(--danger-text)]">
                    ID Error
                  </span>
                ) : config.includeEncyclopedia ? (
                  <span className="rounded-full border border-[var(--danger-border)] bg-[var(--bg-panel)] px-2 py-0.5 text-[var(--danger-text)]">
                    Crash Guard Active
                  </span>
                ) : (
                  <span className="text-[var(--accent-olive)]">Safe defaults</span>
                )}
              </span>
            </summary>

            <div className="space-y-4 border-t border-[var(--border-subtle)] bg-[var(--bg-panel)] p-3.5">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor={presetIdInputId}
                    className="block text-xs font-medium text-[var(--text-primary)]"
                  >
                    Manual Preset MongoId (<code translate="no">_id</code>)
                  </label>
                  <button
                    type="button"
                    onClick={onRegenerateBuildIds}
                    className="btn-press inline-flex min-h-[34px] items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-amber)] hover:bg-[var(--bg-hover)]"
                  >
                    <RefreshIcon className="h-3.5 w-3.5" />
                    Regenerate This Build’s IDs
                  </button>
                </div>

                <p id={presetIdHintId} className="text-xs text-[var(--text-muted)]">
                  24-character hex ID for this preset. Regenerating here refreshes only this build’s
                  preset and attachment IDs.
                </p>

                <input
                  id={presetIdInputId}
                  name="presetId"
                  type="text"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  translate="no"
                  aria-invalid={idError !== null}
                  aria-describedby={
                    idError !== null ? `${presetIdHintId} ${presetIdInputId}-error` : presetIdHintId
                  }
                  value={config.presetId}
                  onChange={(e) => {
                    onChange({ presetId: e.target.value });
                  }}
                  placeholder="6700a1b2c3d4e5f60718293a…"
                  className={`block min-h-[40px] w-full rounded-md border bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] ${
                    idError !== null
                      ? 'border-[var(--danger-border)] text-[var(--danger-text)]'
                      : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                  }`}
                />
                {idError !== null ? (
                  <p
                    id={`${presetIdInputId}-error`}
                    role="alert"
                    className="text-xs text-[var(--danger-text)]"
                  >
                    {idError}
                  </p>
                ) : null}
              </div>

              <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-3.5">
                <div className="flex min-h-[44px] items-start gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2.5 hover:border-[var(--border-strong)]">
                  <input
                    id={encyclopediaId}
                    type="checkbox"
                    checked={config.includeEncyclopedia}
                    onChange={(e) => {
                      onChange({ includeEncyclopedia: e.target.checked });
                    }}
                    className="tactical-checkbox mt-0.5"
                  />
                  <label
                    htmlFor={encyclopediaId}
                    className="min-w-0 flex-1 cursor-pointer text-xs leading-relaxed"
                  >
                    <span className="block font-medium text-[var(--text-primary)]">
                      Set <code translate="no">_encyclopedia</code> (default handbook preset)
                    </span>
                    <span className="text-[var(--text-secondary)]">
                      Keep off for vanilla weapons. Only enable for brand-new custom weapon
                      templates that do not already have a default preset.
                    </span>
                  </label>
                </div>

                {config.includeEncyclopedia ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-lg border border-[var(--danger-border)] bg-[var(--danger-bg)] p-3 text-xs leading-relaxed text-[var(--danger-text)]"
                  >
                    <AlertTriangleIcon className="mt-0.5 h-4 w-4 shrink-0" />
                    <div>
                      <p className="font-semibold">
                        SPT server crash warning (<code translate="no">PresetHelper</code>)
                      </p>
                      <p className="mt-0.5 text-[var(--text-primary)]">
                        SPT’s <code translate="no">GetDefaultPresetsByTplKey()</code> crashes on
                        startup if two presets for the same base weapon template (
                        <code translate="no">{build.baseWeaponTpl}</code>) both define{' '}
                        <code translate="no">_encyclopedia</code>.
                        {hasEncyclopediaConflict
                          ? ' Two or more selected presets in this export already share this base weapon.'
                          : ' Vanilla weapons already ship with a default preset.'}
                      </p>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </details>
        </div>
      </div>
    </section>
  );
}
