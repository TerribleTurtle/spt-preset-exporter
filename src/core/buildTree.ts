import type { AttachmentTreeResult, ParsedWeaponBuild, RawSptItem, SlotTreeNode } from './types';

export function buildAttachmentTree(build: ParsedWeaponBuild): AttachmentTreeResult {
  const byId = new Map<string, RawSptItem>();
  for (const item of build.items) {
    byId.set(item._id, item);
  }

  const rootItem = byId.get(build.rootItemId) ?? null;
  if (rootItem === null) {
    return { root: null, orphans: [...build.items] };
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

  const visited = new Set<string>();

  function buildNode(item: RawSptItem, isRoot: boolean): SlotTreeNode {
    visited.add(item._id);
    const directChildren = childrenByParent.get(item._id) ?? [];
    const childNodes: SlotTreeNode[] = [];
    for (const child of directChildren) {
      if (!visited.has(child._id)) {
        childNodes.push(buildNode(child, false));
      }
    }
    return {
      item,
      slotId: isRoot ? null : (item.slotId ?? null),
      children: childNodes,
    };
  }

  const root = buildNode(rootItem, true);
  const orphans = build.items.filter((item) => !visited.has(item._id));

  return { root, orphans };
}
