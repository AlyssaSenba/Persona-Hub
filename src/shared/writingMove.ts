/**
 * 拖拽排序/移动的纯函数：把 movedId 放到 targetId 之前；targetId 为 null 表示放到末尾。
 *
 * - sameList = true：同一父级内拖拽，沿用写作树原来的“换位”语义 ——
 *   先删掉自己，再按目标在**原列表**里的下标插入（拖到别人身上=和它换位）。
 * - sameList = false：跨父级移动，目标列表本来就不含自己，直接插到目标项前面。
 *
 * 返回 null 表示没有变化（位置不变、目标不存在、或列表只有自己）。
 * 返回的数组就是目标父级的完整顺序，直接可交给 reorder({ ids, parentId })。
 */
export function moveWithinList(
  ids: string[],
  movedId: string,
  targetId: string | null,
  sameList: boolean,
): string[] | null {
  const from = ids.indexOf(movedId);
  if (sameList && from < 0) return null;
  const reduced = ids.filter((id) => id !== movedId);
  let at: number;
  if (!targetId) {
    at = ids.length;
  } else {
    const raw = ids.indexOf(targetId);
    if (raw < 0) return null;
    at = sameList ? raw : reduced.indexOf(targetId);
  }
  at = Math.max(0, Math.min(at, reduced.length));
  const next = [...reduced];
  next.splice(at, 0, movedId);
  return next.join('|') === ids.join('|') ? null : next;
}
