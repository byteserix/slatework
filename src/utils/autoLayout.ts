import { CanvasElement, PortSide } from '../types';

export type LayoutDirection = 'TB' | 'LR' | 'GRID';

/**
 * Automatically arranges canvas nodes into a clean topological layered layout (TB or LR)
 * or an organized grid, updating bound connector ports cleanly.
 */
export function computeAutoLayout(
  elements: CanvasElement[],
  direction: LayoutDirection,
  targetIds?: string[],
): Array<{ id: string; patch: Partial<CanvasElement> }> {
  const targetSet =
    targetIds && targetIds.length > 0 ? new Set(targetIds) : null;

  const nodes = elements.filter(
    (el) =>
      !el.hidden &&
      !el.locked &&
      el.type !== 'connector' &&
      el.type !== 'freepath' &&
      el.type !== 'frame' &&
      (!targetSet || targetSet.has(el.id)),
  );

  if (nodes.length === 0) return [];

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const patches: Array<{ id: string; patch: Partial<CanvasElement> }> = [];

  const minX = Math.min(...nodes.map((n) => n.x));
  const minY = Math.min(...nodes.map((n) => n.y));
  const originX = Number.isFinite(minX) ? Math.max(40, minX) : 80;
  const originY = Number.isFinite(minY) ? Math.max(40, minY) : 80;

  if (direction === 'GRID') {
    const cols = Math.max(1, Math.ceil(Math.sqrt(nodes.length)));
    const gapX = 48;
    const gapY = 48;
    const maxW = Math.max(...nodes.map((n) => n.width), 160);
    const maxH = Math.max(...nodes.map((n) => n.height), 96);

    nodes.forEach((node, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const nx = Math.round(originX + col * (maxW + gapX) + (maxW - node.width) / 2);
      const ny = Math.round(originY + row * (maxH + gapY) + (maxH - node.height) / 2);
      patches.push({ id: node.id, patch: { x: nx, y: ny } });
    });

    return patches;
  }

  // Build directed graph from bound connectors
  const adj = new Map<string, string[]>();
  const inDegree = new Map<string, number>();
  for (const n of nodes) {
    adj.set(n.id, []);
    inDegree.set(n.id, 0);
  }

  const connectors = elements.filter((el) => el.type === 'connector' && !el.hidden);
  for (const conn of connectors) {
    const src = conn.startBinding?.elementId;
    const dst = conn.endBinding?.elementId;
    if (src && dst && src !== dst && nodeMap.has(src) && nodeMap.has(dst)) {
      adj.get(src)!.push(dst);
      inDegree.set(dst, (inDegree.get(dst) ?? 0) + 1);
    }
  }

  // Kahn's topological sort + longest path layering (cycle-safe)
  const level = new Map<string, number>();
  for (const n of nodes) level.set(n.id, 0);

  const queue: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id);
  }

  const visited = new Set<string>();
  const ordered: string[] = [];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (visited.has(cur)) continue;
    visited.add(cur);
    ordered.push(cur);
    const curLvl = level.get(cur) ?? 0;
    for (const next of adj.get(cur) || []) {
      level.set(next, Math.max(level.get(next) ?? 0, curLvl + 1));
      const nextDeg = (inDegree.get(next) ?? 1) - 1;
      inDegree.set(next, nextDeg);
      if (nextDeg <= 0 && !visited.has(next)) {
        queue.push(next);
      }
    }
  }

  // Handle any remaining cyclic or disconnected nodes
  for (const n of nodes) {
    if (!visited.has(n.id)) {
      visited.add(n.id);
      ordered.push(n.id);
    }
  }

  // Group into layers
  const layers = new Map<number, CanvasElement[]>();
  for (const id of ordered) {
    const node = nodeMap.get(id)!;
    const lvl = level.get(id) ?? 0;
    if (!layers.has(lvl)) layers.set(lvl, []);
    layers.get(lvl)!.push(node);
  }

  const sortedLevels = Array.from(layers.keys()).sort((a, b) => a - b);
  const layerGap = 86;
  const siblingGap = 44;

  // Compute max breadth so each layer can be centered cleanly
  const layerSizes = sortedLevels.map((lvl) => {
    const list = layers.get(lvl)!;
    const totalCross =
      direction === 'TB'
        ? list.reduce((s, n) => s + n.width, 0) + Math.max(0, list.length - 1) * siblingGap
        : list.reduce((s, n) => s + n.height, 0) + Math.max(0, list.length - 1) * siblingGap;
    const maxMain =
      direction === 'TB'
        ? Math.max(...list.map((n) => n.height), 80)
        : Math.max(...list.map((n) => n.width), 140);
    return { lvl, list, totalCross, maxMain };
  });

  const maxBreadth = Math.max(...layerSizes.map((l) => l.totalCross), 200);
  let mainCursor = direction === 'TB' ? originY : originX;

  for (const layer of layerSizes) {
    let crossCursor =
      (direction === 'TB' ? originX : originY) + (maxBreadth - layer.totalCross) / 2;

    for (const node of layer.list) {
      if (direction === 'TB') {
        const nx = Math.round(crossCursor);
        const ny = Math.round(mainCursor + (layer.maxMain - node.height) / 2);
        patches.push({ id: node.id, patch: { x: nx, y: ny } });
        crossCursor += node.width + siblingGap;
      } else {
        const nx = Math.round(mainCursor + (layer.maxMain - node.width) / 2);
        const ny = Math.round(crossCursor);
        patches.push({ id: node.id, patch: { x: nx, y: ny } });
        crossCursor += node.height + siblingGap;
      }
    }

    mainCursor += layer.maxMain + layerGap;
  }

  // Update connector port bindings to match layout flow & clear stale waypoints
  const startPort: PortSide = direction === 'TB' ? 'bottom' : 'right';
  const endPort: PortSide = direction === 'TB' ? 'top' : 'left';
  for (const conn of connectors) {
    const src = conn.startBinding?.elementId;
    const dst = conn.endBinding?.elementId;
    if (src && dst && nodeMap.has(src) && nodeMap.has(dst)) {
      const srcLvl = level.get(src) ?? 0;
      const dstLvl = level.get(dst) ?? 0;
      const forward = dstLvl >= srcLvl;
      patches.push({
        id: conn.id,
        patch: {
          startBinding: {
            elementId: src,
            port: forward ? startPort : endPort,
          },
          endBinding: {
            elementId: dst,
            port: forward ? endPort : startPort,
          },
          waypoints: undefined,
        },
      });
    }
  }

  return patches;
}
