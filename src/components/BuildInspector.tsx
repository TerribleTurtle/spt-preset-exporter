import { useId, useMemo } from 'react';
import { buildAttachmentTree } from '../core/buildTree';
import { resolveItemName } from '../core/itemNames';
import { isValidMongoId } from '../core/mongoId';
import type { ParsedWeaponBuild, PresetExportConfig } from '../core/types';
import { AttachmentTree } from './AttachmentTree';
import { AlertTriangleIcon, ChevronRightIcon, RefreshIcon } from './Icons';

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
  const changeNameId = useId();
  const keepStateId = useId();
  const encyclopediaId = useId();

  const resolvedWeapon = useMemo(
    () => resolveItemName(build.baseWeaponTpl),
    [build.baseWeaponTpl],
  );
  const attachmentTree = useMemo(() => buildAttachmentTree(build), [build]);

  const idValid = isValidMongoId(config.presetId.trim());
  const idError = !idValid
    ? 'Enter a 24-character hexadecimal MongoId (0–9, a–f) or click Regenerate IDs.'
    : isDuplicateId
      ? 'Another selected preset already uses this _id. Pick a unique ID or regenerate.'
      : null;

  return (
    <section
      aria-labelledby="inspector-heading"
      className="border-t border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="inspector-heading" className="text-sm font-semibold text-[var(--text-primary)]">
            Preset Inspector
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
            Base weapon:{' '}
            <span
              translate={resolvedWeapon.isCustom ? 'no' : undefined}
              className={
                resolvedWeapon.isCustom
                  ? 'font-mono text-[var(--warning-text)]'
                  : 'font-medium text-[var(--text-primary)]'
              }
            >
              {resolvedWeapon.displayName}
            </span>{' '}
            <span className="tabular-nums text-[var(--text-muted)]">
              ({build.items.length} {build.items.length === 1 ? 'part' : 'parts'})
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={onRegenerateBuildIds}
          className="btn-press inline-flex min-h-[38px] items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-amber)] hover:bg-[var(--bg-hover)]"
        >
          <RefreshIcon className="h-3.5 w-3.5" />
          Regenerate IDs
        </button>
      </div>

      <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
        <div className="min-w-0">
          <label
            htmlFor={nameInputId}
            className="block text-xs font-medium text-[var(--text-secondary)]"
          >
            Preset name (<code translate="no">_name</code> &amp; locale)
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
            className="mt-1.5 block min-h-[40px] w-full rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] hover:border-[var(--border-strong)]"
          />
        </div>

        <div className="min-w-0">
          <label
            htmlFor={presetIdInputId}
            className="block text-xs font-medium text-[var(--text-secondary)]"
          >
            Preset MongoId (<code translate="no">_id</code>)
          </label>
          <input
            id={presetIdInputId}
            name="presetId"
            type="text"
            autoComplete="off"
            spellCheck={false}
            translate="no"
            aria-invalid={idError !== null}
            aria-describedby={idError !== null ? `${presetIdInputId}-error` : undefined}
            value={config.presetId}
            onChange={(e) => {
              onChange({ presetId: e.target.value });
            }}
            placeholder="6700a1b2c3d4e5f60718293a…"
            className={`mt-1.5 block min-h-[40px] w-full rounded-md border bg-[var(--bg-canvas)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] ${
              idError !== null
                ? 'border-[var(--danger-border)] text-[var(--danger-text)]'
                : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
            }`}
          />
          {idError !== null ? (
            <p id={`${presetIdInputId}-error`} className="mt-1 text-xs text-[var(--danger-text)]">
              {idError}
            </p>
          ) : null}
        </div>
      </div>

      <fieldset className="mt-4 space-y-1 border-0 p-0">
        <legend className="text-xs font-medium text-[var(--text-secondary)]">Export options</legend>

        <div className="flex min-h-[44px] items-start gap-3 rounded-md px-2 py-2 hover:bg-[var(--bg-elevated)]">
          <input
            id={changeNameId}
            type="checkbox"
            checked={config.changeWeaponName}
            onChange={(e) => {
              onChange({ changeWeaponName: e.target.checked });
            }}
            className="tactical-checkbox mt-0.5"
          />
          <label htmlFor={changeNameId} className="min-w-0 flex-1 cursor-pointer text-xs leading-relaxed">
            <span className="block font-medium text-[var(--text-primary)]">
              Override weapon name (<code translate="no">_changeWeaponName</code>)
            </span>
            <span className="text-[var(--text-muted)]">
              Includes this preset&apos;s ID in the Locale JSON tab so SPT displays your custom build
              name in-game.
            </span>
          </label>
        </div>

        <div className="flex min-h-[44px] items-start gap-3 rounded-md px-2 py-2 hover:bg-[var(--bg-elevated)]">
          <input
            id={keepStateId}
            type="checkbox"
            checked={config.keepWeaponState}
            onChange={(e) => {
              onChange({ keepWeaponState: e.target.checked });
            }}
            className="tactical-checkbox mt-0.5"
          />
          <label htmlFor={keepStateId} className="min-w-0 flex-1 cursor-pointer text-xs leading-relaxed">
            <span className="block font-medium text-[var(--text-primary)]">
              Keep <code translate="no">FireMode</code> &amp; <code translate="no">Foldable</code>{' '}
              state
            </span>
            <span className="text-[var(--text-muted)]">
              Off by default so stash durability, FiR tags, and grid coordinates are stripped cleanly.
            </span>
          </label>
        </div>

        <div className="flex min-h-[44px] items-start gap-3 rounded-md px-2 py-2 hover:bg-[var(--bg-elevated)]">
          <input
            id={encyclopediaId}
            type="checkbox"
            checked={config.includeEncyclopedia}
            onChange={(e) => {
              onChange({ includeEncyclopedia: e.target.checked });
            }}
            className="tactical-checkbox mt-0.5"
          />
          <label htmlFor={encyclopediaId} className="min-w-0 flex-1 cursor-pointer text-xs leading-relaxed">
            <span className="block font-medium text-[var(--text-primary)]">
              Set <code translate="no">_encyclopedia</code> (default handbook preset)
            </span>
            <span className="text-[var(--text-muted)]">
              Keep off for vanilla weapons. Only enable for brand-new custom weapon templates that do
              not already have a default preset.
            </span>
          </label>
        </div>

        {config.includeEncyclopedia ? (
          <div
            role="alert"
            className="mt-2 flex items-start gap-2.5 rounded-md border border-[var(--danger-border)] bg-[var(--danger-bg)] p-3 text-xs leading-relaxed text-[var(--danger-text)]"
          >
            <AlertTriangleIcon className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">
                SPT server crash warning (<code translate="no">PresetHelper</code>)
              </p>
              <p className="mt-0.5 text-[var(--text-primary)]">
                SPT&apos;s <code translate="no">GetDefaultPresetsByTplKey()</code> crashes on startup
                if two presets for the same base weapon template (
                <code translate="no">{build.baseWeaponTpl}</code>) both define{' '}
                <code translate="no">_encyclopedia</code>.
                {hasEncyclopediaConflict
                  ? ' Two or more selected presets in this export already share this base weapon.'
                  : ' Vanilla weapons already ship with a default preset.'}
              </p>
            </div>
          </div>
        ) : null}
      </fieldset>

      <details className="mt-4 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
        <summary className="flex min-h-[42px] cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-xs font-medium text-[var(--text-primary)] select-none hover:bg-[var(--bg-hover)]">
          <span className="inline-flex items-center gap-2">
            <ChevronRightIcon className="disclosure-chevron h-3.5 w-3.5 text-[var(--text-muted)]" />
            Attachment Tree
          </span>
          <span className="tabular-nums text-[var(--text-muted)]">
            {build.items.length} {build.items.length === 1 ? 'item' : 'items'}
          </span>
        </summary>
        <div className="border-t border-[var(--border-subtle)] p-2.5">
          <AttachmentTree tree={attachmentTree} />
        </div>
      </details>
    </section>
  );
}
