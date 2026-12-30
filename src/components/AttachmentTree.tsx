import { resolveItemName } from '../core/itemNames';
import type { AttachmentTreeResult, SlotTreeNode } from '../core/types';

interface AttachmentTreeProps {
  readonly tree: AttachmentTreeResult;
}

interface TreeBranchProps {
  readonly node: SlotTreeNode;
  readonly depth: number;
}

function TreeBranch({ node, depth }: TreeBranchProps) {
  const resolved = resolveItemName(node.item._tpl);

  return (
    <li className="min-w-0">
      <div
        className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded px-2 py-1 text-xs hover:bg-[var(--bg-hover)]"
        style={{ paddingInlineStart: `${0.5 + depth * 1}rem` }}
      >
        {node.slotId !== null ? (
          <span
            translate="no"
            className="font-mono text-[11px] text-[var(--text-muted)]"
          >
            {node.slotId}
          </span>
        ) : (
          <span className="font-medium text-[var(--accent-amber)]">Root</span>
        )}
        <span
          translate={resolved.isCustom ? 'no' : undefined}
          className={
            resolved.isCustom
              ? 'font-mono text-xs text-[var(--warning-text)] break-all'
              : 'font-medium text-[var(--text-primary)]'
          }
        >
          {resolved.displayName}
        </span>
        {resolved.isCustom ? (
          <span className="rounded border border-[var(--warning-border)] bg-[var(--warning-bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--warning-text)]">
            Custom mod part
          </span>
        ) : (
          <span
            translate="no"
            className="font-mono text-[11px] text-[var(--text-muted)]"
          >
            {node.item._tpl}
          </span>
        )}
      </div>

      {node.children.length > 0 ? (
        <ul className="m-0 list-none p-0">
          {node.children.map((child) => (
            <TreeBranch key={child.item._id} node={child} depth={depth + 1} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export function AttachmentTree({ tree }: AttachmentTreeProps) {
  if (tree.root === null) {
    return (
      <p className="text-xs text-[var(--danger-text)]">
        Root weapon item could not be resolved for this build.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <ul className="workbench-scroll m-0 max-h-60 list-none overflow-y-auto rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1.5">
        <TreeBranch node={tree.root} depth={0} />
      </ul>

      {tree.orphans.length > 0 ? (
        <p className="rounded-md border border-[var(--warning-border)] bg-[var(--warning-bg)] px-3 py-2 text-xs text-[var(--warning-text)]">
          {tree.orphans.length} orphaned item{tree.orphans.length === 1 ? '' : 's'} with missing
          parent references will be omitted from the exported preset.
        </p>
      ) : null}
    </div>
  );
}
