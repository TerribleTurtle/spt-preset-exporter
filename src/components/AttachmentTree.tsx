import { resolveItemNameWithOverlay } from '../core/itemNames';
import { formatSlotLabel } from '../core/slotLabels';
import type { AttachmentTreeResult, SlotTreeNode } from '../core/types';

interface AttachmentTreeProps {
  readonly tree: AttachmentTreeResult;
  readonly customNameOverlay?: Readonly<Record<string, string>>;
}

interface TreeBranchProps {
  readonly node: SlotTreeNode;
  readonly depth: number;
  readonly customNameOverlay?: Readonly<Record<string, string>>;
}

function TreeBranch({ node, depth, customNameOverlay }: TreeBranchProps) {
  const resolved = resolveItemNameWithOverlay(node.item._tpl, customNameOverlay);
  const friendlySlot = node.slotId !== null ? formatSlotLabel(node.slotId) : null;
  const showRawSlot = node.slotId !== null && friendlySlot !== node.slotId;
  const customResolvedFromLocale =
    resolved.isCustom && resolved.displayName.toLowerCase() !== node.item._tpl.toLowerCase();

  return (
    <li className="min-w-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 rounded px-2 py-1.5 text-xs hover:bg-[var(--bg-hover)]">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
          {node.slotId !== null ? (
            <span
              title={node.slotId}
              className="inline-flex items-baseline gap-1.5 rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)]"
            >
              {showRawSlot ? (
                <>
                  <span className="font-medium text-[var(--text-primary)]">{friendlySlot}</span>
                  <code translate="no" className="font-mono text-[10px] text-[var(--text-muted)]">
                    {node.slotId}
                  </code>
                </>
              ) : (
                <code translate="no" className="font-mono text-[11px] text-[var(--text-secondary)]">
                  {node.slotId}
                </code>
              )}
            </span>
          ) : (
            <span className="rounded border border-[var(--accent-amber-border)] bg-[var(--accent-amber-bg)] px-1.5 py-0.5 text-[11px] font-semibold text-[var(--accent-amber)]">
              Base
            </span>
          )}

          <span
            translate={resolved.isCustom && !customResolvedFromLocale ? 'no' : undefined}
            className={
              resolved.isCustom && !customResolvedFromLocale
                ? 'break-all font-mono text-xs font-medium text-[var(--warning-text)]'
                : 'font-medium text-[var(--text-primary)]'
            }
          >
            {resolved.displayName}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {resolved.isCustom ? (
            <>
              {customResolvedFromLocale ? (
                <span translate="no" className="font-mono text-[11px] text-[var(--text-muted)]">
                  {node.item._tpl}
                </span>
              ) : null}
              <span className="rounded border border-[var(--warning-border)] bg-[var(--warning-bg)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--warning-text)]">
                Custom part
              </span>
            </>
          ) : (
            <span
              translate="no"
              className="font-mono text-[11px] text-[var(--text-muted)]"
            >
              {node.item._tpl}
            </span>
          )}
        </div>
      </div>

      {node.children.length > 0 ? (
        <ul
          className={`m-0 list-none border-l border-[var(--border-subtle)] p-0 pl-2.5 ${
            depth === 0 ? 'ml-3' : 'ml-2.5'
          }`}
        >
          {node.children.map((child) => (
            <TreeBranch
              key={child.item._id}
              node={child}
              depth={depth + 1}
              {...(customNameOverlay !== undefined ? { customNameOverlay } : {})}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export function AttachmentTree({ tree, customNameOverlay }: AttachmentTreeProps) {
  if (tree.root === null) {
    return (
      <p className="text-xs text-[var(--danger-text)]">
        Couldn’t find the base weapon for this build.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <ul
        className="workbench-scroll m-0 max-h-64 list-none overflow-y-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2"
      >
        <TreeBranch
          node={tree.root}
          depth={0}
          {...(customNameOverlay !== undefined ? { customNameOverlay } : {})}
        />
      </ul>

      {tree.truncatedCount > 0 ? (
        <p className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--text-secondary)]">
          Showing the first batch of parts to keep things fast ({tree.truncatedCount} more hidden,
          but all of them will still export).
        </p>
      ) : null}

      {tree.orphans.length > 0 ? (
        <p className="rounded-md border border-[var(--warning-border)] bg-[var(--warning-bg)] px-3 py-2 text-xs text-[var(--warning-text)]">
          {tree.orphans.length}{' '}
          {tree.orphans.length === 1 ? 'part wasn’t' : 'parts weren’t'} attached to the gun
          properly and will be left out of the export.
        </p>
      ) : null}
    </div>
  );
}
