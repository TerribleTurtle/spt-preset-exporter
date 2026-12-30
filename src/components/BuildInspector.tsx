import { useEffect, useId, useMemo, useState } from 'react';
import { buildAttachmentTree } from '../core/buildTree';
import {
  LOYALTY_LEVELS,
  resolveAssortItemSettings,
  TRADER_CURRENCIES,
} from '../core/convertAssort';
import { countBuildAmmoItems } from '../core/convertPresets';
import { resolveItemNameWithOverlay } from '../core/itemNames';
import { isValidMongoId } from '../core/mongoId';
import type {
  AssortItemOverride,
  AssortItemSettings,
  ExportFormat,
  ParsedWeaponBuild,
  PresetExportConfig,
} from '../core/types';
import { AttachmentTree } from './AttachmentTree';
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  CheckIcon,
  ChevronRightIcon,
  EyeOffIcon,
  RefreshIcon,
  ShieldAlertIcon,
  SlidersIcon,
} from './Icons';

function parsePositiveNumberDraft(raw: string): number {
  const trimmed = raw.trim();
  if (!/^\d+(?:\.\d+)?$/.test(trimmed)) {
    return Number.NaN;
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : Number.NaN;
}

function parsePositiveIntDraft(raw: string): number {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return Number.NaN;
  }
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : Number.NaN;
}

export function formatAssortOfferSummary(settings: AssortItemSettings): string {
  const priceLabel =
    Number.isFinite(settings.price) && settings.price > 0
      ? settings.price.toLocaleString('en-US')
      : '—';
  const stockLabel = settings.unlimitedCount
    ? 'Unlimited stock'
    : Number.isInteger(settings.stockCount) && settings.stockCount >= 1
      ? `${settings.stockCount} in stock`
      : '— stock';
  const limitLabel =
    settings.buyRestrictionMax !== undefined
      ? Number.isInteger(settings.buyRestrictionMax) && settings.buyRestrictionMax >= 1
        ? ` · Max ${settings.buyRestrictionMax}`
        : ' · Max —'
      : '';
  return `${priceLabel} ${settings.currency} · LL${settings.loyaltyLevel} · ${stockLabel}${limitLabel}`;
}

export interface AssortSettingsFieldsProps {
  readonly legend: string;
  readonly value: AssortItemSettings;
  readonly onChange: (next: AssortItemSettings) => void;
  readonly compact?: boolean;
}

export function AssortSettingsFields({
  legend,
  value,
  onChange,
  compact = false,
}: AssortSettingsFieldsProps) {
  const idPrefix = useId();
  const [priceDraft, setPriceDraft] = useState(() =>
    Number.isFinite(value.price) ? String(value.price) : '',
  );
  const [stockDraft, setStockDraft] = useState(() =>
    Number.isInteger(value.stockCount) ? String(value.stockCount) : '',
  );
  const [buyLimitDraft, setBuyLimitDraft] = useState(() =>
    value.buyRestrictionMax !== undefined && Number.isInteger(value.buyRestrictionMax)
      ? String(value.buyRestrictionMax)
      : '',
  );

  const priceInvalid = !Number.isFinite(value.price) || value.price <= 0;
  const stockInvalid =
    !value.unlimitedCount && (!Number.isInteger(value.stockCount) || value.stockCount < 1);
  const buyLimitInvalid =
    value.buyRestrictionMax !== undefined &&
    (!Number.isInteger(value.buyRestrictionMax) || value.buyRestrictionMax < 1);

  const priceId = `${idPrefix}-price`;
  const stockId = `${idPrefix}-stock`;
  const buyLimitId = `${idPrefix}-buylimit`;

  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className="sr-only">{legend}</legend>
      <div className={compact ? 'space-y-3' : 'space-y-3.5'}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="min-w-0">
            <span className="block text-xs font-medium text-[var(--text-primary)]">Currency</span>
            <div className="mt-1.5 grid grid-cols-4 gap-1" role="radiogroup" aria-label="Currency">
              {TRADER_CURRENCIES.map((currency) => {
                const checked = value.currency === currency;
                const radioId = `${idPrefix}-currency-${currency}`;
                return (
                  <label
                    key={currency}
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
                      name={`${idPrefix}-currency`}
                      value={currency}
                      checked={checked}
                      onChange={() => {
                        onChange({ ...value, currency });
                      }}
                      className="sr-only"
                    />
                    <span translate="no">{currency}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="min-w-0">
            <label
              htmlFor={priceId}
              className="block text-xs font-medium text-[var(--text-primary)]"
            >
              Price ({value.currency})
            </label>
            <input
              id={priceId}
              name={`${idPrefix}-price`}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={priceInvalid}
              aria-describedby={priceInvalid ? `${priceId}-error` : undefined}
              value={priceDraft}
              onChange={(e) => {
                const raw = e.target.value;
                setPriceDraft(raw);
                onChange({ ...value, price: parsePositiveNumberDraft(raw) });
              }}
              placeholder="100000"
              className={`mt-1.5 block min-h-[38px] w-full rounded-md border bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-xs tabular-nums text-[var(--text-primary)] placeholder:text-[var(--text-muted)] ${
                priceInvalid
                  ? 'border-[var(--danger-border)] text-[var(--danger-text)]'
                  : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
              }`}
            />
            {priceInvalid ? (
              <p
                id={`${priceId}-error`}
                role="alert"
                className="mt-1 text-xs text-[var(--danger-text)]"
              >
                Enter a positive number.
              </p>
            ) : null}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="min-w-0">
            <span className="block text-xs font-medium text-[var(--text-primary)]">
              Loyalty level
            </span>
            <div
              className="mt-1.5 grid grid-cols-4 gap-1"
              role="radiogroup"
              aria-label="Loyalty level"
            >
              {LOYALTY_LEVELS.map((level) => {
                const checked = value.loyaltyLevel === level;
                const radioId = `${idPrefix}-ll-${level}`;
                return (
                  <label
                    key={level}
                    htmlFor={radioId}
                    className={`flex min-h-[38px] cursor-pointer items-center justify-center rounded-md border px-2 text-xs font-medium tabular-nums transition-colors ${
                      checked
                        ? 'border-[var(--accent-amber)] bg-[var(--accent-amber-bg)] text-[var(--accent-amber)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <input
                      id={radioId}
                      type="radio"
                      name={`${idPrefix}-loyalty`}
                      value={level}
                      checked={checked}
                      onChange={() => {
                        onChange({ ...value, loyaltyLevel: level });
                      }}
                      className="sr-only"
                    />
                    LL{level}
                  </label>
                );
              })}
            </div>
          </div>

          <div className="min-w-0">
            <span className="block text-xs font-medium text-[var(--text-primary)]">Stock</span>
            <div className="mt-1.5 grid grid-cols-2 gap-1" role="radiogroup" aria-label="Stock">
              {(
                [
                  { id: 'unlimited', label: 'Unlimited', unlimited: true },
                  { id: 'limited', label: 'Limited', unlimited: false },
                ] as const
              ).map((opt) => {
                const checked = value.unlimitedCount === opt.unlimited;
                const radioId = `${idPrefix}-stock-${opt.id}`;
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
                      name={`${idPrefix}-stock-mode`}
                      value={opt.id}
                      checked={checked}
                      onChange={() => {
                        onChange({ ...value, unlimitedCount: opt.unlimited });
                      }}
                      className="sr-only"
                    />
                    {opt.label}
                  </label>
                );
              })}
            </div>
          </div>
        </div>

        <div className={`grid gap-3 ${value.unlimitedCount ? 'sm:grid-cols-1' : 'sm:grid-cols-2'}`}>
          {!value.unlimitedCount ? (
            <div className="min-w-0">
              <label
                htmlFor={stockId}
                className="block text-xs font-medium text-[var(--text-primary)]"
              >
                Stock count
              </label>
              <input
                id={stockId}
                name={`${idPrefix}-stockCount`}
                type="text"
                inputMode="numeric"
                autoComplete="off"
                spellCheck={false}
                aria-invalid={stockInvalid}
                aria-describedby={stockInvalid ? `${stockId}-error` : undefined}
                value={stockDraft}
                onChange={(e) => {
                  const raw = e.target.value;
                  setStockDraft(raw);
                  onChange({ ...value, stockCount: parsePositiveIntDraft(raw) });
                }}
                placeholder="5"
                className={`mt-1.5 block min-h-[38px] w-full rounded-md border bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-xs tabular-nums text-[var(--text-primary)] placeholder:text-[var(--text-muted)] ${
                  stockInvalid
                    ? 'border-[var(--danger-border)] text-[var(--danger-text)]'
                    : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                }`}
              />
              {stockInvalid ? (
                <p
                  id={`${stockId}-error`}
                  role="alert"
                  className="mt-1 text-xs text-[var(--danger-text)]"
                >
                  Enter a whole number (1 or more).
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="min-w-0">
            <label
              htmlFor={buyLimitId}
              className="block text-xs font-medium text-[var(--text-primary)]"
            >
              Buy limit per restock <span className="text-[var(--text-muted)]">(optional)</span>
            </label>
            <input
              id={buyLimitId}
              name={`${idPrefix}-buyRestrictionMax`}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={buyLimitInvalid}
              aria-describedby={buyLimitInvalid ? `${buyLimitId}-error` : undefined}
              value={buyLimitDraft}
              onChange={(e) => {
                const raw = e.target.value;
                setBuyLimitDraft(raw);
                const trimmed = raw.trim();
                const baseSettings: AssortItemSettings = {
                  currency: value.currency,
                  price: value.price,
                  loyaltyLevel: value.loyaltyLevel,
                  unlimitedCount: value.unlimitedCount,
                  stockCount: value.stockCount,
                };
                if (trimmed.length === 0) {
                  onChange(baseSettings);
                } else {
                  onChange({ ...baseSettings, buyRestrictionMax: parsePositiveIntDraft(trimmed) });
                }
              }}
              placeholder="No limit"
              className={`mt-1.5 block min-h-[38px] w-full rounded-md border bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-xs tabular-nums text-[var(--text-primary)] placeholder:text-[var(--text-muted)] ${
                buyLimitInvalid
                  ? 'border-[var(--danger-border)] text-[var(--danger-text)]'
                  : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
              }`}
            />
            {buyLimitInvalid ? (
              <p
                id={`${buyLimitId}-error`}
                role="alert"
                className="mt-1 text-xs text-[var(--danger-text)]"
              >
                Leave blank for no limit, or enter 1 or more.
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </fieldset>
  );
}

interface BuildInspectorProps {
  readonly build: ParsedWeaponBuild;
  readonly config: PresetExportConfig;
  readonly exportFormat: ExportFormat;
  readonly assortDefaults: AssortItemSettings;
  readonly assortOverride: AssortItemOverride | undefined;
  readonly customNameOverlay?: Readonly<Record<string, string>>;
  readonly isDuplicateId: boolean;
  readonly hasEncyclopediaConflict: boolean;
  readonly onChange: (patch: Partial<PresetExportConfig>) => void;
  readonly onAssortOverrideChange: (override: AssortItemOverride | undefined) => void;
  readonly onRegenerateBuildIds: () => void;
  readonly onBackToBuilds?: () => void;
}

export function BuildInspector({
  build,
  config,
  exportFormat,
  assortDefaults,
  assortOverride,
  customNameOverlay,
  isDuplicateId,
  hasEncyclopediaConflict,
  onChange,
  onAssortOverrideChange,
  onRegenerateBuildIds,
  onBackToBuilds,
}: BuildInspectorProps) {
  const nameInputId = useId();
  const presetIdInputId = useId();
  const presetIdHintId = useId();
  const changeNameId = useId();
  const stripAmmoId = useId();
  const keepStateId = useId();
  const encyclopediaId = useId();

  const resolvedWeapon = useMemo(
    () => resolveItemNameWithOverlay(build.baseWeaponTpl, customNameOverlay),
    [build.baseWeaponTpl, customNameOverlay],
  );
  const attachmentTree = useMemo(() => buildAttachmentTree(build), [build]);
  const customPartCount = useMemo(
    () =>
      build.items.filter((item) => resolveItemNameWithOverlay(item._tpl, customNameOverlay).isCustom)
        .length,
    [build.items, customNameOverlay],
  );
  const ammoItemCount = useMemo(() => countBuildAmmoItems(build), [build]);

  const resolvedAssort = useMemo(
    () => resolveAssortItemSettings(assortDefaults, assortOverride),
    [assortDefaults, assortOverride],
  );
  const hasCustomAssort = assortOverride !== undefined;

  const idValid = isValidMongoId(config.presetId.trim());
  const idError = !idValid
    ? 'Needs to be a 24-character hex ID (0–9, a–f), or click New IDs.'
    : isDuplicateId
      ? 'Another selected build already uses this ID. Pick a different one or click New IDs.'
      : null;

  const stripAmmoEnabled = config.stripAmmo ?? true;
  const needsOptionsAttention =
    exportFormat === 'presets' && (config.includeEncyclopedia || idError !== null);
  const [optionsOpen, setOptionsOpen] = useState(needsOptionsAttention);

  useEffect(() => {
    if (needsOptionsAttention) {
      setOptionsOpen(true);
    }
  }, [needsOptionsAttention]);

  const optionsSummaryLabel = !stripAmmoEnabled
    ? config.keepWeaponState
      ? 'Keeping ammo · state'
      : 'Keeping ammo'
    : config.keepWeaponState
      ? 'Keeping state'
      : ammoItemCount > 0
        ? `Stripping ${ammoItemCount} ammo`
        : 'Safe defaults';

  return (
    <section
      aria-labelledby="inspector-heading"
      className="min-w-0 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)]"
    >
      {onBackToBuilds !== undefined ? (
        <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2 lg:hidden">
          <button
            type="button"
            onClick={onBackToBuilds}
            className="btn-press inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeftIcon className="h-3.5 w-3.5" />
            All builds
          </button>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-panel-header)] px-4 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <SlidersIcon className="h-4 w-4 text-[var(--accent-amber)]" />
          <div className="min-w-0">
            <h2
              id="inspector-heading"
              className="text-sm font-semibold tracking-[-0.01em] text-[var(--text-primary)]"
            >
              2. Customize build
            </h2>
            <p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
              <span className="font-medium text-[var(--text-primary)]">{config.name}</span>
              {' · '}
              <span
                translate={
                  resolvedWeapon.isCustom &&
                  resolvedWeapon.displayName.toLowerCase() === build.baseWeaponTpl.toLowerCase()
                    ? 'no'
                    : undefined
                }
                className={
                  resolvedWeapon.isCustom &&
                  resolvedWeapon.displayName.toLowerCase() === build.baseWeaponTpl.toLowerCase()
                    ? 'font-mono text-[var(--warning-text)]'
                    : ''
                }
              >
                {resolvedWeapon.displayName}
              </span>{' '}
              <span className="tabular-nums text-[var(--text-muted)]">
                ({build.items.length} {build.items.length === 1 ? 'part' : 'parts'})
              </span>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            onChange({ selected: !config.selected });
          }}
          className={`btn-press inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
            config.selected
              ? 'border-[var(--accent-olive-border)] bg-[var(--accent-olive-bg)] text-[var(--accent-olive)] hover:border-[var(--warning-border)] hover:text-[var(--warning-text)]'
              : 'border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-text)] hover:border-[var(--accent-amber)] hover:text-[var(--accent-amber)]'
          }`}
        >
          {config.selected ? (
            <>
              <CheckIcon className="h-3.5 w-3.5" />
              Included
            </>
          ) : (
            <>
              <EyeOffIcon className="h-3.5 w-3.5" />
              Skipped
            </>
          )}
        </button>
      </div>

      <div className="space-y-4 p-4 sm:p-5">
        {!config.selected ? (
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-[var(--warning-border)] bg-[var(--warning-bg)] px-3.5 py-2.5 text-xs">
            <span className="text-[var(--warning-text)]">
              Skipped for now — your edits are saved, but this build won’t export.
            </span>
            <button
              type="button"
              onClick={() => {
                onChange({ selected: true });
              }}
              className="btn-press inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-md bg-[var(--accent-amber)] px-2.5 py-1 text-xs font-semibold text-[var(--accent-amber-ink)] hover:bg-[var(--accent-amber-hover)]"
            >
              Include
            </button>
          </div>
        ) : null}

        {exportFormat === 'assort' ? (
          <div className="space-y-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Trader offer for this gun
                </p>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                  {hasCustomAssort
                    ? 'Using custom pricing for this gun.'
                    : formatAssortOfferSummary(resolvedAssort)}
                </p>
              </div>
              {hasCustomAssort ? (
                <button
                  type="button"
                  onClick={() => {
                    onAssortOverrideChange(undefined);
                  }}
                  className="btn-press inline-flex min-h-[34px] shrink-0 items-center rounded-md border border-[var(--border-strong)] bg-[var(--bg-panel)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--accent-amber)] hover:text-[var(--text-primary)]"
                >
                  Reset to defaults
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    onAssortOverrideChange({
                      currency: resolvedAssort.currency,
                      price: resolvedAssort.price,
                      loyaltyLevel: resolvedAssort.loyaltyLevel,
                      unlimitedCount: resolvedAssort.unlimitedCount,
                      stockCount: resolvedAssort.stockCount,
                      buyRestrictionMax: resolvedAssort.buyRestrictionMax ?? null,
                    });
                  }}
                  className="btn-press inline-flex min-h-[34px] shrink-0 items-center rounded-md border border-[var(--border-strong)] bg-[var(--bg-panel)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-amber)] hover:bg-[var(--bg-hover)]"
                >
                  Customize
                </button>
              )}
            </div>

            {hasCustomAssort ? (
              <div className="border-t border-[var(--border-subtle)] pt-3">
                <AssortSettingsFields
                  key="override-editor"
                  legend={`Trader offer settings for ${config.name}`}
                  value={resolvedAssort}
                  onChange={(next) => {
                    onAssortOverrideChange({
                      currency: next.currency,
                      price: next.price,
                      loyaltyLevel: next.loyaltyLevel,
                      unlimitedCount: next.unlimitedCount,
                      stockCount: next.stockCount,
                      buyRestrictionMax:
                        next.buyRestrictionMax !== undefined ? next.buyRestrictionMax : null,
                    });
                  }}
                  compact
                />
              </div>
            ) : null}
          </div>
        ) : exportFormat === 'quest-rewards' ? (
          <p className="m-0 text-xs leading-relaxed text-[var(--text-secondary)]">
            Exports this gun as a quest reward item. Expand{' '}
            <strong className="font-medium text-[var(--text-primary)]">
              Export options &amp; IDs
            </strong>{' '}
            below to change ammo stripping or generate fresh IDs.
          </p>
        ) : (
          <div className="space-y-3">
            <div className="min-w-0">
              <label
                htmlFor={nameInputId}
                className="block text-xs font-medium text-[var(--text-primary)]"
              >
                {exportFormat === 'presets' ? 'Preset name' : 'Build name'}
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

            {exportFormat === 'presets' ? (
              <div className="flex items-start gap-2.5">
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
                  <span className="font-medium text-[var(--text-primary)]">
                    Show this name in-game
                  </span>{' '}
                  <span className="text-[var(--text-muted)]">
                    (adds an <code translate="no">en.json</code> entry)
                  </span>
                </label>
              </div>
            ) : null}
          </div>
        )}

        <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-3.5">
          <details className="workbench-disclosure rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
            <summary className="flex min-h-[42px] cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] select-none hover:bg-[var(--bg-hover)]">
              <span className="inline-flex items-center gap-2">
                <ChevronRightIcon className="disclosure-chevron h-3.5 w-3.5 text-[var(--text-muted)]" />
                <span>Parts list</span>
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
              <AttachmentTree
                tree={attachmentTree}
                {...(customNameOverlay !== undefined ? { customNameOverlay } : {})}
              />
            </div>
          </details>

          <details
            open={optionsOpen}
            onToggle={(e) => {
              setOptionsOpen(e.currentTarget.open);
            }}
            className={`workbench-disclosure rounded-lg border ${
              needsOptionsAttention
                ? 'border-[var(--danger-border)] bg-[var(--danger-bg)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
            }`}
          >
            <summary className="flex min-h-[42px] cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2 text-xs font-medium text-[var(--text-primary)] select-none hover:bg-[var(--bg-hover)]">
              <span className="inline-flex items-center gap-2">
                <ChevronRightIcon className="disclosure-chevron h-3.5 w-3.5 text-[var(--text-muted)]" />
                {needsOptionsAttention ? (
                  <ShieldAlertIcon className="h-3.5 w-3.5 text-[var(--danger-text)]" />
                ) : null}
                <span>Export options &amp; IDs</span>
              </span>
              <span className="shrink-0 text-[11px] font-medium">
                {exportFormat === 'presets' && idError !== null ? (
                  <span className="rounded-full border border-[var(--danger-border)] bg-[var(--bg-panel)] px-2 py-0.5 text-[var(--danger-text)]">
                    Check ID
                  </span>
                ) : exportFormat === 'presets' && config.includeEncyclopedia ? (
                  <span className="rounded-full border border-[var(--danger-border)] bg-[var(--bg-panel)] px-2 py-0.5 text-[var(--danger-text)]">
                    Crash warning
                  </span>
                ) : (
                  <span className="text-[var(--text-secondary)]">{optionsSummaryLabel}</span>
                )}
              </span>
            </summary>

            <div className="space-y-3.5 border-t border-[var(--border-subtle)] bg-[var(--bg-panel)] p-3.5">
              <div className="space-y-2.5">
                <div className="flex items-start gap-2.5">
                  <input
                    id={stripAmmoId}
                    type="checkbox"
                    checked={stripAmmoEnabled}
                    onChange={(e) => {
                      onChange({ stripAmmo: e.target.checked });
                    }}
                    className="tactical-checkbox mt-0.5"
                  />
                  <label
                    htmlFor={stripAmmoId}
                    className="min-w-0 flex-1 cursor-pointer text-xs leading-relaxed"
                  >
                    <span className="flex flex-wrap items-center gap-2 font-medium text-[var(--text-primary)]">
                      <span>Strip loaded ammo</span>
                      {ammoItemCount > 0 ? (
                        <span className="rounded-full border border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] px-2 py-0.5 text-[11px] font-medium tabular-nums text-[var(--accent-amber)]">
                          {ammoItemCount} {ammoItemCount === 1 ? 'ammo item' : 'ammo items'}
                        </span>
                      ) : null}
                    </span>
                    <span className="text-[var(--text-muted)]">
                      Removes chambered, magazine, and cylinder rounds before export.
                    </span>
                  </label>
                </div>

                <div className="flex items-start gap-2.5">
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
                      Keep fire mode &amp; folded stock state
                    </span>
                    <span className="text-[var(--text-muted)]">
                      Durability, Found in Raid tags, and stash grid position are always removed.
                    </span>
                  </label>
                </div>
              </div>

              {exportFormat !== 'presets' ? (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3 text-xs">
                  <span className="text-[var(--text-secondary)]">
                    Generates fresh 24-hex IDs for this gun and its parts.
                  </span>
                  <button
                    type="button"
                    onClick={onRegenerateBuildIds}
                    className="btn-press inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-amber)] hover:bg-[var(--bg-hover)]"
                  >
                    <RefreshIcon className="h-3.5 w-3.5" />
                    New IDs
                  </button>
                </div>
              ) : (
                <>
                  <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor={presetIdInputId}
                        className="block text-xs font-medium text-[var(--text-primary)]"
                      >
                        Preset ID
                      </label>
                      <button
                        type="button"
                        onClick={onRegenerateBuildIds}
                        className="btn-press inline-flex min-h-[32px] items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-amber)] hover:bg-[var(--bg-hover)]"
                      >
                        <RefreshIcon className="h-3.5 w-3.5" />
                        New IDs
                      </button>
                    </div>

                    <p id={presetIdHintId} className="m-0 text-xs text-[var(--text-muted)]">
                      24-character hex ID. Generating new IDs here only affects this build.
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
                        idError !== null
                          ? `${presetIdHintId} ${presetIdInputId}-error`
                          : presetIdHintId
                      }
                      value={config.presetId}
                      onChange={(e) => {
                        onChange({ presetId: e.target.value });
                      }}
                      placeholder="6700a1b2c3d4e5f60718293a…"
                      className={`block min-h-[38px] w-full rounded-md border bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] ${
                        idError !== null
                          ? 'border-[var(--danger-border)] text-[var(--danger-text)]'
                          : 'border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                      }`}
                    />
                    {idError !== null ? (
                      <p
                        id={`${presetIdInputId}-error`}
                        role="alert"
                        className="m-0 text-xs text-[var(--danger-text)]"
                      >
                        {idError}
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-3">
                    <div className="flex items-start gap-2.5">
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
                          Set as default preset (<code translate="no">_encyclopedia</code>)
                        </span>
                        <span className="text-[var(--text-muted)]">
                          Leave off for vanilla guns. Only turn this on for a brand-new modded gun
                          that doesn’t have a default preset yet.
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
                          <p className="font-semibold">Heads up: this can crash SPT on startup</p>
                          <p className="mt-0.5 text-[var(--text-primary)]">
                            If two presets for the same gun (
                            <code translate="no">{build.baseWeaponTpl}</code>) both set{' '}
                            <code translate="no">_encyclopedia</code>, SPT’s{' '}
                            <code translate="no">PresetHelper</code> will crash on load.
                            {hasEncyclopediaConflict
                              ? ' You already have more than one preset for this gun with _encyclopedia turned on.'
                              : ' Vanilla guns already have a default preset.'}
                          </p>
                        </div>
                      </div>
                    ) : null}
                  </div>
                </>
              )}
            </div>
          </details>
        </div>
      </div>
    </section>
  );
}
