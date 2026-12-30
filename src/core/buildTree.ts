import type { AttachmentTreeResult, ParsedWeaponBuild, RawSptItem, SlotTreeNode } from './types';

const MAX_TREE_DEPTH = 32;
const MAX_TREE_NODES = 500;

interface MutableSlotTreeNode {
  readonly item: RawSptItem;
  readonly slotId: string | null;
  readonly children: MutableSlotTreeNode[];
}

export function buildAttachmentTree(build: ParsedWeaponBuild): AttachmentTreeResult {
  const byId = new Map<string, RawSptItem>();
  for (const item of build.items) {
    byId.set(item._id, item);
  }

  const rootItem = byId.get(build.rootItemId) ?? null;
  if (rootItem === null) {
    return { root: null, orphans: [...build.items], truncatedCount: 0 };
  }

  const childrenByParent = new Map<string, RawSptItem[]>();
  for (const item of build.items) {
    if (item._id === rootItem._id) continue;
    if (item.parentId !== undefined) {
      const bucket = childrenByParent.get(item.parentId) ?? [];
      bucket.push(item);
      childrenByParent.set(item.parentId, bucket);
    }
  }

  const rootNode: MutableSlotTreeNode = {
    item: rootItem,
    slotId: null,
    children: [],
  };

  const visited = new Set<string>([rootItem._id]);
  const queue: Array<{
    readonly item: RawSptItem;
    readonly depth: number;
    readonly node: MutableSlotTreeNode | null;
  }> = [{ item: rootItem, depth: 0, node: rootNode }];

  let head = 0;
  let renderedNodes = 1;
  let truncatedCount = 0;

  // Iterative BFS bounds both call-stack depth and DOM node count on untrusted inputs
  // while still traversing all reachable nodes so orphan reporting stays accurate.
  while (head < queue.length) {
    const current = queue[head];
    head += 1;
    if (current === undefined) break;

    const directChildren = childrenByParent.get(current.item._id);
    if (directChildren === undefined) continue;

    for (const child of directChildren) {
      if (visited.has(child._id)) continue;
      visited.add(child._id);

      const nextDepth = current.depth + 1;
      if (
        current.node !== null &&
        nextDepth <= MAX_TREE_DEPTH &&
        renderedNodes < MAX_TREE_NODES
      ) {
        const childNode: MutableSlotTreeNode = {
          item: child,
          slotId: child.slotId ?? null,
          children: [],
        };
        current.node.children.push(childNode);
        renderedNodes += 1;
        queue.push({ item: child, depth: nextDepth, node: childNode });
      } else {
        truncatedCount += 1;
        queue.push({ item: child, depth: nextDepth, node: null });
      }
    }
  }

  const orphans = build.items.filter((item) => !visited.has(item._id));
  const root: SlotTreeNode = rootNode;

  return { root, orphans, truncatedCount };
}
