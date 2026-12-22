import { CanvasElement, CanvasViewportState } from '../types';
import { Bounds, boundsIntersect, getElementBounds, hitTestElement, Point } from './geometry';

export interface SpatialEntry {
  id: string;
  bounds: Bounds;
  order: number;
}

/**
 * Uniform spatial hash grid for fast viewport culling and hit-testing on large diagrams.
 */
export class SpatialGrid {
  readonly cellSize: number;
  private buckets = new Map<string, SpatialEntry[]>();
  private entriesById = new Map<string, SpatialEntry>();

  constructor(cellSize = 400) {
    this.cellSize = Math.max(64, cellSize);
  }

  private key(cx: number, cy: number): string {
    return `${cx},${cy}`;
  }

  private cellRange(b: Bounds): [number, number, number, number] {
    const cs = this.cellSize;
    return [
      Math.floor(b.x / cs),
      Math.floor(b.y / cs),
      Math.floor((b.x + b.width) / cs),
      Math.floor((b.y + b.height) / cs),
    ];
  }

  insert(entry: SpatialEntry): void {
    this.entriesById.set(entry.id, entry);
    const [x0, y0, x1, y1] = this.cellRange(entry.bounds);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const k = this.key(cx, cy);
        let bucket = this.buckets.get(k);
        if (!bucket) {
          bucket = [];
          this.buckets.set(k, bucket);
        }
        bucket.push(entry);
      }
    }
  }

  queryBounds(area: Bounds): SpatialEntry[] {
    const [x0, y0, x1, y1] = this.cellRange(area);
    const seen = new Set<string>();
    const out: SpatialEntry[] = [];
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const bucket = this.buckets.get(this.key(cx, cy));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const item = bucket[i];
          if (seen.has(item.id)) continue;
          seen.add(item.id);
          if (boundsIntersect(item.bounds, area)) {
            out.push(item);
          }
        }
      }
    }
    return out;
  }

  queryPoint(pt: Point, padding = 12): SpatialEntry[] {
    return this.queryBounds({
      x: pt.x - padding,
      y: pt.y - padding,
      width: padding * 2,
      height: padding * 2,
    });
  }

  get size(): number {
    return this.entriesById.size;
  }
}

export function buildSpatialGrid(
  elements: CanvasElement[],
  elementsById?: Map<string, CanvasElement>,
  cellSize = 400,
): SpatialGrid {
  const grid = new SpatialGrid(cellSize);
  const byId = elementsById ?? new Map(elements.map((e) => [e.id, e]));
  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    if (el.hidden) continue;
    const bounds = getElementBoundsFast(el, byId, elements);
    grid.insert({ id: el.id, bounds, order: i });
  }
  return grid;
}

function getElementBoundsFast(
  el: CanvasElement,
  byId: Map<string, CanvasElement>,
  fallbackAll: CanvasElement[],
): Bounds {
  if (el.type === 'connector') {
    const startEl = el.startBinding?.elementId ? byId.get(el.startBinding.elementId) : undefined;
    const endEl = el.endBinding?.elementId ? byId.get(el.endBinding.elementId) : undefined;
    if (startEl || endEl) {
      const sx = startEl ? startEl.x + startEl.width / 2 : (el.startPoint?.x ?? el.x);
      const sy = startEl ? startEl.y + startEl.height / 2 : (el.startPoint?.y ?? el.y);
      const ex = endEl ? endEl.x + endEl.width / 2 : (el.endPoint?.x ?? el.x + el.width);
      const ey = endEl ? endEl.y + endEl.height / 2 : (el.endPoint?.y ?? el.y + el.height);
      const minX = Math.min(sx, ex) - 48;
      const minY = Math.min(sy, ey) - 48;
      return {
        x: minX,
        y: minY,
        width: Math.max(96, Math.abs(ex - sx) + 96),
        height: Math.max(96, Math.abs(ey - sy) + 96),
      };
    }
    return getElementBounds(el, fallbackAll);
  }
  if (el.type === 'freepath' && el.points && el.points.length > 0) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < el.points.length; i++) {
      const px = el.x + el.points[i].x;
      const py = el.y + el.points[i].y;
      if (px < minX) minX = px;
      if (py < minY) minY = py;
      if (px > maxX) maxX = px;
      if (py > maxY) maxY = py;
    }
    return { x: minX - 8, y: minY - 8, width: maxX - minX + 16, height: maxY - minY + 16 };
  }
  return { x: el.x, y: el.y, width: el.width, height: el.height };
}

export function computeVisibleViewportBounds(
  vp: CanvasViewportState,
  containerSize: { width: number; height: number },
  marginPx = 220,
): Bounds {
  const zoom = Math.max(0.05, vp.zoom || 1);
  const worldMargin = marginPx / zoom;
  return {
    x: -vp.x / zoom - worldMargin,
    y: -vp.y / zoom - worldMargin,
    width: containerSize.width / zoom + worldMargin * 2,
    height: containerSize.height / zoom + worldMargin * 2,
  };
}

export interface CullingResult {
  visibleElements: CanvasElement[];
  elementsById: Map<string, CanvasElement>;
  totalCount: number;
  culledCount: number;
  isLowDetail: boolean;
}

export function cullElementsForViewport(
  elements: CanvasElement[],
  vp: CanvasViewportState,
  containerSize: { width: number; height: number },
  selectedIds: string[],
  marginPx = 220,
): CullingResult {
  const elementsById = new Map<string, CanvasElement>();
  let totalCount = 0;
  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    elementsById.set(el.id, el);
    if (!el.hidden) totalCount++;
  }

  // Skip culling overhead on small canvases
  if (totalCount <= 28) {
    const visibleElements = elements.filter((e) => !e.hidden);
    return {
      visibleElements,
      elementsById,
      totalCount,
      culledCount: 0,
      isLowDetail: vp.zoom < 0.42,
    };
  }

  const area = computeVisibleViewportBounds(vp, containerSize, marginPx);
  const selectedSet = new Set(selectedIds);
  const visibleIds = new Set<string>();
  const visibleElements: CanvasElement[] = [];

  for (let i = 0; i < elements.length; i++) {
    const el = elements[i];
    if (el.hidden) continue;
    if (selectedSet.has(el.id)) {
      visibleIds.add(el.id);
      visibleElements.push(el);
      continue;
    }
    const b = getElementBoundsFast(el, elementsById, elements);
    if (boundsIntersect(b, area)) {
      visibleIds.add(el.id);
      visibleElements.push(el);
      continue;
    }
    if (el.type === 'connector') {
      const sId = el.startBinding?.elementId;
      const eId = el.endBinding?.elementId;
      if ((sId && visibleIds.has(sId)) || (eId && visibleIds.has(eId))) {
        visibleIds.add(el.id);
        visibleElements.push(el);
      }
    }
  }

  return {
    visibleElements,
    elementsById,
    totalCount,
    culledCount: Math.max(0, totalCount - visibleElements.length),
    isLowDetail: vp.zoom < 0.45 || visibleElements.length > 180,
  };
}

export function hitTestWithSpatialGrid(
  grid: SpatialGrid,
  elementsById: Map<string, CanvasElement>,
  allElements: CanvasElement[],
  pt: Point,
  padding = 16,
): CanvasElement | null {
  const candidates = grid.queryPoint(pt, padding);
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.order - a.order);
  for (let i = 0; i < candidates.length; i++) {
    const el = elementsById.get(candidates[i].id);
    if (!el || el.hidden) continue;
    if (hitTestElement(el, pt, allElements)) {
      return el;
    }
  }
  return null;
}
