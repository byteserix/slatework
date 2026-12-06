import rough from 'roughjs';
import type { PathInfo } from 'roughjs/bin/core';
import {
  ArrowHead,
  CanvasDocument,
  CanvasElement,
  NoteDocument,
  PortSide,
} from '../types';

export interface Point {
  x: number;
  y: number;
}

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

const roughExportGenerator = rough.generator();

/**
 * Rotates a point around a center by angleDeg degrees.
 */
export function rotatePoint(point: Point, center: Point, angleDeg: number): Point {
  if (!angleDeg) return point;
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = point.x - center.x;
  const dy = point.y - center.y;
  return {
    x: center.x + dx * cos - dy * sin,
    y: center.y + dx * sin + dy * cos,
  };
}

/**
 * Returns the world-space coordinates of one of the 4 magnetic connection ports on an element.
 */
export function getPortPosition(el: CanvasElement, port: PortSide): Point {
  const cx = el.x + el.width / 2;
  const cy = el.y + el.height / 2;
  let local: Point;
  switch (port) {
    case 'top':
      local = { x: cx, y: el.y };
      break;
    case 'right':
      local = { x: el.x + el.width, y: cy };
      break;
    case 'bottom':
      local = { x: cx, y: el.y + el.height };
      break;
    case 'left':
      local = { x: el.x, y: cy };
      break;
  }
  return el.rotation ? rotatePoint(local, { x: cx, y: cy }, el.rotation) : local;
}

/**
 * Returns the port side on `el` closest to `point`.
 */
export function getNearestPort(el: CanvasElement, point: Point): PortSide {
  const ports: PortSide[] = ['top', 'right', 'bottom', 'left'];
  let bestPort: PortSide = 'right';
  let bestDist = Infinity;
  for (const port of ports) {
    const pos = getPortPosition(el, port);
    const dist = Math.hypot(point.x - pos.x, point.y - pos.y);
    if (dist < bestDist) {
      bestDist = dist;
      bestPort = port;
    }
  }
  return bestPort;
}

/**
 * Resolves the start and end points of a connector, following bound elements dynamically.
 */
export function computeConnectorEndpoints(
  conn: CanvasElement,
  elements: CanvasElement[],
): { start: Point; end: Point } {
  let start: Point = conn.startPoint
    ? { ...conn.startPoint }
    : { x: conn.x, y: conn.y };
  let end: Point = conn.endPoint
    ? { ...conn.endPoint }
    : { x: conn.x + conn.width, y: conn.y + conn.height };

  if (conn.startBinding) {
    const target = elements.find((e) => e.id === conn.startBinding!.elementId);
    if (target) {
      start = getPortPosition(target, conn.startBinding.port);
    }
  }

  if (conn.endBinding) {
    const target = elements.find((e) => e.id === conn.endBinding!.elementId);
    if (target) {
      end = getPortPosition(target, conn.endBinding.port);
    }
  }

  return { start, end };
}

function portNormal(port?: PortSide): Point | null {
  switch (port) {
    case 'top':
      return { x: 0, y: -1 };
    case 'right':
      return { x: 1, y: 0 };
    case 'bottom':
      return { x: 0, y: 1 };
    case 'left':
      return { x: -1, y: 0 };
    default:
      return null;
  }
}

function polylineMidpoint(points: Point[]): Point {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1) return points[0];
  let total = 0;
  const segs: number[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const len = Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y);
    segs.push(len);
    total += len;
  }
  if (total === 0) return points[0];
  let half = total / 2;
  for (let i = 0; i < segs.length; i++) {
    if (half <= segs[i] || i === segs.length - 1) {
      const t = segs[i] === 0 ? 0 : half / segs[i];
      return {
        x: points[i].x + (points[i + 1].x - points[i].x) * t,
        y: points[i].y + (points[i + 1].y - points[i].y) * t,
      };
    }
    half -= segs[i];
  }
  return points[0];
}

/**
 * Computes a clean orthogonal Manhattan polyline path between two points/ports.
 */
export function computeOrthogonalPath(
  start: Point,
  end: Point,
  startPort?: PortSide,
  endPort?: PortSide,
): { d: string; points: Point[]; midpoint: Point } {
  const dx = end.x - start.x;
  const dy = end.y - start.y;

  const inferredStart: PortSide =
    startPort ?? (Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'right' : 'left') : dy >= 0 ? 'bottom' : 'top');
  const inferredEnd: PortSide =
    endPort ?? (Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'left' : 'right') : dy >= 0 ? 'top' : 'bottom');

  const n1 = portNormal(inferredStart)!;
  const n2 = portNormal(inferredEnd)!;
  const stub = 24;

  const p1 = { x: start.x + n1.x * stub, y: start.y + n1.y * stub };
  const p2 = { x: end.x + n2.x * stub, y: end.y + n2.y * stub };

  const startHoriz = n1.x !== 0;
  const endHoriz = n2.x !== 0;

  let pts: Point[];

  if (Math.hypot(dx, dy) < 4) {
    pts = [start, end];
  } else if (startHoriz && endHoriz) {
    // Both horizontal ports
    const facingToward =
      (n1.x > 0 && end.x >= start.x + stub) || (n1.x < 0 && end.x <= start.x - stub);
    if (facingToward && n1.x === -n2.x) {
      const midX = (start.x + end.x) / 2;
      pts = [start, { x: midX, y: start.y }, { x: midX, y: end.y }, end];
    } else {
      const midY = (p1.y + p2.y) / 2;
      pts = [start, p1, { x: p1.x, y: midY }, { x: p2.x, y: midY }, p2, end];
    }
  } else if (!startHoriz && !endHoriz) {
    // Both vertical ports
    const facingToward =
      (n1.y > 0 && end.y >= start.y + stub) || (n1.y < 0 && end.y <= start.y - stub);
    if (facingToward && n1.y === -n2.y) {
      const midY = (start.y + end.y) / 2;
      pts = [start, { x: start.x, y: midY }, { x: end.x, y: midY }, end];
    } else {
      const midX = (p1.x + p2.x) / 2;
      pts = [start, p1, { x: midX, y: p1.y }, { x: midX, y: p2.y }, p2, end];
    }
  } else if (startHoriz && !endHoriz) {
    // Start horizontal, end vertical -> L-shape if aligned nicely
    const canSimpleL =
      ((n1.x > 0 && end.x >= start.x + 8) || (n1.x < 0 && end.x <= start.x - 8)) &&
      ((n2.y < 0 && start.y <= end.y - 8) || (n2.y > 0 && start.y >= end.y + 8));
    if (canSimpleL) {
      pts = [start, { x: end.x, y: start.y }, end];
    } else {
      pts = [start, p1, { x: p1.x, y: p2.y }, p2, end];
    }
  } else {
    // Start vertical, end horizontal
    const canSimpleL =
      ((n1.y > 0 && end.y >= start.y + 8) || (n1.y < 0 && end.y <= start.y - 8)) &&
      ((n2.x < 0 && start.x <= end.x - 8) || (n2.x > 0 && start.x >= end.x + 8));
    if (canSimpleL) {
      pts = [start, { x: start.x, y: end.y }, end];
    } else {
      pts = [start, p1, { x: p2.x, y: p1.y }, p2, end];
    }
  }

  // Deduplicate consecutive identical points
  const clean: Point[] = [];
  for (const p of pts) {
    const prev = clean[clean.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 0.5) {
      clean.push(p);
    }
  }

  const d =
    clean.length > 0
      ? `M ${clean[0].x.toFixed(1)} ${clean[0].y.toFixed(1)} ` +
        clean
          .slice(1)
          .map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
          .join(' ')
      : '';

  return { d, points: clean, midpoint: polylineMidpoint(clean) };
}

/**
 * Computes a smooth cubic Bezier curve between two points/ports.
 */
export function computeCurvedPath(
  start: Point,
  end: Point,
  startPort?: PortSide,
  endPort?: PortSide,
): { d: string; cp1: Point; cp2: Point; midpoint: Point } {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const dist = Math.max(40, Math.hypot(dx, dy) * 0.45);

  const n1 = portNormal(startPort);
  const n2 = portNormal(endPort);

  const cp1: Point = n1
    ? { x: start.x + n1.x * dist, y: start.y + n1.y * dist }
    : Math.abs(dx) >= Math.abs(dy)
      ? { x: start.x + dx * 0.5, y: start.y }
      : { x: start.x, y: start.y + dy * 0.5 };

  const cp2: Point = n2
    ? { x: end.x + n2.x * dist, y: end.y + n2.y * dist }
    : Math.abs(dx) >= Math.abs(dy)
      ? { x: end.x - dx * 0.5, y: end.y }
      : { x: end.x, y: end.y - dy * 0.5 };

  const d = `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} C ${cp1.x.toFixed(1)} ${cp1.y.toFixed(1)}, ${cp2.x.toFixed(1)} ${cp2.y.toFixed(1)}, ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;
  const midpoint: Point = {
    x: 0.125 * start.x + 0.375 * cp1.x + 0.375 * cp2.x + 0.125 * end.x,
    y: 0.125 * start.y + 0.375 * cp1.y + 0.375 * cp2.y + 0.125 * end.y,
  };

  return { d, cp1, cp2, midpoint };
}

/**
 * Computes connector path when user-defined waypoints exist.
 */
export function computeWaypointConnectorPath(
  start: Point,
  waypoints: Point[],
  end: Point,
  routing: CanvasElement['routing'] = 'orthogonal',
): { d: string; points: Point[]; midpoint: Point; startRef: Point; endRef: Point } {
  const pts: Point[] = [start, ...waypoints, end];
  if (routing === 'curved' && pts.length >= 3) {
    let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i].x + pts[i + 1].x) / 2;
      const my = (pts[i].y + pts[i + 1].y) / 2;
      d += ` Q ${pts[i].x.toFixed(1)} ${pts[i].y.toFixed(1)}, ${mx.toFixed(1)} ${my.toFixed(1)}`;
    }
    const last = pts[pts.length - 1];
    d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
    return {
      d,
      points: pts,
      midpoint: polylineMidpoint(pts),
      startRef: pts[1],
      endRef: pts[pts.length - 2],
    };
  }

  const d =
    `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)} ` +
    pts
      .slice(1)
      .map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
  return {
    d,
    points: pts,
    midpoint: polylineMidpoint(pts),
    startRef: pts[1] ?? end,
    endRef: pts[pts.length - 2] ?? start,
  };
}

/**
 * Returns the world-space axis-aligned bounding box of any CanvasElement,
 * including dynamically bound connectors and multi-point freepaths.
 */
export function getElementBounds(
  el: CanvasElement,
  allElements: CanvasElement[],
): Bounds {
  if (el.type === 'connector') {
    const { start, end } = computeConnectorEndpoints(el, allElements);
    let pts: Point[] = [start, end];
    if (el.waypoints && el.waypoints.length > 0) {
      pts = [start, ...el.waypoints, end];
    } else if ((el.routing || 'orthogonal') === 'orthogonal') {
      pts = computeOrthogonalPath(start, end, el.startBinding?.port, el.endBinding?.port).points;
    } else if (el.routing === 'curved') {
      const curved = computeCurvedPath(start, end, el.startBinding?.port, el.endBinding?.port);
      pts = [start, curved.cp1, curved.cp2, end];
    }
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    return {
      x: minX,
      y: minY,
      width: Math.max(4, maxX - minX),
      height: Math.max(4, maxY - minY),
    };
  }

  if (el.type === 'freepath' && el.points && el.points.length > 0) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const pt of el.points) {
      const wx = el.x + pt.x;
      const wy = el.y + pt.y;
      if (wx < minX) minX = wx;
      if (wy < minY) minY = wy;
      if (wx > maxX) maxX = wx;
      if (wy > maxY) maxY = wy;
    }
    return {
      x: minX,
      y: minY,
      width: Math.max(4, maxX - minX),
      height: Math.max(4, maxY - minY),
    };
  }

  return {
    x: el.x,
    y: el.y,
    width: el.width,
    height: el.height,
  };
}

function distToSegment(p: Point, a: Point, b: Point): number {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const wx = p.x - a.x;
  const wy = p.y - a.y;
  const lenSq = vx * vx + vy * vy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, (wx * vx + wy * vy) / lenSq));
  const projX = a.x + t * vx;
  const projY = a.y + t * vy;
  return Math.hypot(p.x - projX, p.y - projY);
}

/**
 * Hit-tests a world-space point against any CanvasElement.
 */
export function hitTestElement(
  el: CanvasElement,
  point: Point,
  allElements: CanvasElement[],
): boolean {
  if (el.hidden) return false;

  if (el.type === 'connector') {
    const { start, end } = computeConnectorEndpoints(el, allElements);
    const tol = Math.max(9, (el.strokeWidth || 2) + 7);
    const routing = el.routing || 'orthogonal';
    if (el.waypoints && el.waypoints.length > 0) {
      const { points, midpoint } = computeWaypointConnectorPath(
        start,
        el.waypoints,
        end,
        routing,
      );
      if (el.text && Math.hypot(point.x - midpoint.x, point.y - midpoint.y) <= 28) {
        return true;
      }
      for (let i = 0; i < points.length - 1; i++) {
        if (distToSegment(point, points[i], points[i + 1]) <= tol) return true;
      }
      return false;
    }
    if (routing === 'straight') {
      return distToSegment(point, start, end) <= tol;
    }
    if (routing === 'orthogonal') {
      const { points, midpoint } = computeOrthogonalPath(
        start,
        end,
        el.startBinding?.port,
        el.endBinding?.port,
      );
      if (el.text && Math.hypot(point.x - midpoint.x, point.y - midpoint.y) <= 28) {
        return true;
      }
      for (let i = 0; i < points.length - 1; i++) {
        if (distToSegment(point, points[i], points[i + 1]) <= tol) return true;
      }
      return false;
    }
    // Curved cubic Bezier sampling
    const { cp1, cp2, midpoint } = computeCurvedPath(
      start,
      end,
      el.startBinding?.port,
      el.endBinding?.port,
    );
    if (el.text && Math.hypot(point.x - midpoint.x, point.y - midpoint.y) <= 28) {
      return true;
    }
    let prev = start;
    const steps = 18;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const mt = 1 - t;
      const cur = {
        x: mt * mt * mt * start.x + 3 * mt * mt * t * cp1.x + 3 * mt * t * t * cp2.x + t * t * t * end.x,
        y: mt * mt * mt * start.y + 3 * mt * mt * t * cp1.y + 3 * mt * t * t * cp2.y + t * t * t * end.y,
      };
      if (distToSegment(point, prev, cur) <= tol) return true;
      prev = cur;
    }
    return false;
  }

  if (el.type === 'freepath' && el.points && el.points.length > 0) {
    const tol = Math.max(8, (el.strokeWidth || 2) + 6);
    const pts = el.points.map((p) => ({ x: el.x + p.x, y: el.y + p.y }));
    if (pts.length === 1) {
      return Math.hypot(point.x - pts[0].x, point.y - pts[0].y) <= tol;
    }
    for (let i = 0; i < pts.length - 1; i++) {
      if (distToSegment(point, pts[i], pts[i + 1]) <= tol) return true;
    }
    return false;
  }

  const cx = el.x + el.width / 2;
  const cy = el.y + el.height / 2;
  const local = el.rotation ? rotatePoint(point, { x: cx, y: cy }, -el.rotation) : point;
  const pad = 4;

  if (el.type === 'ellipse') {
    const rx = Math.max(1, el.width / 2 + pad);
    const ry = Math.max(1, el.height / 2 + pad);
    const nx = (local.x - cx) / rx;
    const ny = (local.y - cy) / ry;
    return nx * nx + ny * ny <= 1;
  }

  if (el.type === 'diamond') {
    const rx = Math.max(1, el.width / 2 + pad);
    const ry = Math.max(1, el.height / 2 + pad);
    return Math.abs(local.x - cx) / rx + Math.abs(local.y - cy) / ry <= 1;
  }

  if (el.type === 'frame') {
    const inOuter =
      local.x >= el.x - 6 &&
      local.x <= el.x + el.width + 6 &&
      local.y >= el.y - 6 &&
      local.y <= el.y + el.height + 6;
    if (!inOuter) return false;
    // Title pill or border edge so inner elements remain clickable
    const inHeader = local.y <= el.y + 34 && local.x <= el.x + Math.min(el.width, 340);
    const onBorder =
      local.x <= el.x + 14 ||
      local.x >= el.x + el.width - 14 ||
      local.y <= el.y + 14 ||
      local.y >= el.y + el.height - 14;
    return inHeader || onBorder;
  }

  return (
    local.x >= el.x - pad &&
    local.x <= el.x + el.width + pad &&
    local.y >= el.y - pad &&
    local.y <= el.y + el.height + pad
  );
}

/**
 * Checks whether an element's bounding box intersects a marquee rectangle.
 */
export function boundsIntersect(a: Bounds, b: Bounds): boolean {
  return (
    a.x <= b.x + b.width &&
    a.x + a.width >= b.x &&
    a.y <= b.y + b.height &&
    a.y + a.height >= b.y
  );
}

// ============================================================================
// SVG / PNG / DIAGRAM XML EXPORTERS
// ============================================================================

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function dashArrayFor(dash: CanvasElement['strokeDash'], strokeWidth: number): string {
  if (dash === 'dashed') return `${Math.max(6, strokeWidth * 3)} ${Math.max(4, strokeWidth * 2)}`;
  if (dash === 'dotted') return `${Math.max(1.5, strokeWidth)} ${Math.max(4, strokeWidth * 2.2)}`;
  return '';
}

function fontFamilyCss(ff: CanvasElement['fontFamily']): string {
  switch (ff) {
    case 'sketch':
      return "'Caveat', 'Segoe Print', cursive";
    case 'mono':
      return "'JetBrains Mono', monospace";
    default:
      return "'Inter', -apple-system, sans-serif";
  }
}

export function buildFreepathSvgD(points: Point[]): string {
  if (!points || points.length === 0) return '';
  if (points.length === 1) {
    return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)} L ${(points[0].x + 0.5).toFixed(1)} ${(points[0].y + 0.5).toFixed(1)}`;
  }
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 1; i < points.length - 1; i++) {
    const midX = (points[i].x + points[i + 1].x) / 2;
    const midY = (points[i].y + points[i + 1].y) / 2;
    d += ` Q ${points[i].x.toFixed(1)} ${points[i].y.toFixed(1)} ${midX.toFixed(1)} ${midY.toFixed(1)}`;
  }
  const last = points[points.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

export function getShapeOutlinePath(type: CanvasElement['type'], w: number, h: number, borderRadius = 12): string {
  const skew = Math.min(24, w * 0.18);
  const inset = Math.min(26, w * 0.2);
  const fold = Math.min(22, w * 0.2, h * 0.2);
  const ry = Math.min(16, h * 0.18);
  const r = Math.min(borderRadius, w / 2, h / 2);

  switch (type) {
    case 'rounded-rect':
      return `M ${r} 0 L ${w - r} 0 Q ${w} 0 ${w} ${r} L ${w} ${h - r} Q ${w} ${h} ${w - r} ${h} L ${r} ${h} Q 0 ${h} 0 ${h - r} L 0 ${r} Q 0 0 ${r} 0 Z`;
    case 'sticky':
      return `M 0 0 L ${w} 0 L ${w} ${h - fold} L ${w - fold} ${h} L 0 ${h} Z`;
    case 'parallelogram':
      return `M ${skew} 0 L ${w} 0 L ${w - skew} ${h} L 0 ${h} Z`;
    case 'hexagon':
      return `M ${inset} 0 L ${w - inset} 0 L ${w} ${h / 2} L ${w - inset} ${h} L ${inset} ${h} L 0 ${h / 2} Z`;
    case 'triangle':
      return `M ${w / 2} 0 L ${w} ${h} L 0 ${h} Z`;
    case 'diamond':
      return `M ${w / 2} 0 L ${w} ${h / 2} L ${w / 2} ${h} L 0 ${h / 2} Z`;
    case 'cloud':
      return [
        `M ${(w * 0.25).toFixed(1)} ${(h * 0.78).toFixed(1)}`,
        `C ${(w * 0.05).toFixed(1)} ${(h * 0.78).toFixed(1)}, ${(w * 0.02).toFixed(1)} ${(h * 0.45).toFixed(1)}, ${(w * 0.2).toFixed(1)} ${(h * 0.4).toFixed(1)}`,
        `C ${(w * 0.18).toFixed(1)} ${(h * 0.12).toFixed(1)}, ${(w * 0.48).toFixed(1)} ${(h * 0.04).toFixed(1)}, ${(w * 0.6).toFixed(1)} ${(h * 0.24).toFixed(1)}`,
        `C ${(w * 0.75).toFixed(1)} ${(h * 0.1).toFixed(1)}, ${(w * 0.96).toFixed(1)} ${(h * 0.28).toFixed(1)}, ${(w * 0.88).toFixed(1)} ${(h * 0.5).toFixed(1)}`,
        `C ${(w * 0.98).toFixed(1)} ${(h * 0.65).toFixed(1)}, ${(w * 0.88).toFixed(1)} ${(h * 0.8).toFixed(1)}, ${(w * 0.72).toFixed(1)} ${(h * 0.78).toFixed(1)}`,
        `Z`,
      ].join(' ');
    case 'cylinder':
    case 'database':
      return `M 0 ${ry} A ${w / 2} ${ry} 0 0 1 ${w} ${ry} L ${w} ${h - ry} A ${w / 2} ${ry} 0 0 1 0 ${h - ry} Z`;
    case 'queue':
      return `M ${Math.min(18, w * 0.14)} 0 L ${w - Math.min(18, w * 0.14)} 0 A ${Math.min(18, w * 0.14)} ${h / 2} 0 0 1 ${w - Math.min(18, w * 0.14)} ${h} L ${Math.min(18, w * 0.14)} ${h} A ${Math.min(18, w * 0.14)} ${h / 2} 0 0 1 ${Math.min(18, w * 0.14)} 0 Z`;
    default:
      return `M 0 0 L ${w} 0 L ${w} ${h} L 0 ${h} Z`;
  }
}

function renderRoughPathsToSvgString(
  paths: PathInfo[],
  strokeDash: CanvasElement['strokeDash'],
  strokeWidth: number,
): string {
  const dash = dashArrayFor(strokeDash, strokeWidth);
  return paths
    .map((p) => {
      const stroke = p.stroke && p.stroke !== 'none' ? p.stroke : 'none';
      const fill = p.fill && p.fill !== 'none' ? p.fill : 'none';
      const dashAttr = stroke !== 'none' && dash ? ` stroke-dasharray="${dash}"` : '';
      return `<path d="${p.d}" stroke="${escapeXml(stroke)}" stroke-width="${p.strokeWidth}" fill="${escapeXml(fill)}" stroke-linecap="round" stroke-linejoin="round"${dashAttr} />`;
    })
    .join('');
}

function renderArrowSvg(
  tip: Point,
  from: Point,
  head: ArrowHead | undefined,
  color: string,
  strokeWidth: number,
  bgColor: string,
): string {
  if (!head || head === 'none') return '';
  const angle = Math.atan2(tip.y - from.y, tip.x - from.x);
  const size = Math.max(10, strokeWidth * 4.5);
  const deg = (angle * 180) / Math.PI;
  const transform = `translate(${tip.x.toFixed(1)}, ${tip.y.toFixed(1)}) rotate(${deg.toFixed(1)})`;

  switch (head) {
    case 'arrow':
      return `<path d="M ${-size} ${-size * 0.48} L 0 0 L ${-size} ${size * 0.48}" fill="none" stroke="${escapeXml(color)}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" transform="${transform}" />`;
    case 'triangle':
      return `<polygon points="0,0 ${-size},${-size * 0.45} ${-size},${size * 0.45}" fill="${escapeXml(color)}" stroke="${escapeXml(color)}" stroke-width="1" transform="${transform}" />`;
    case 'diamond':
      return `<polygon points="0,0 ${-size * 0.65},${-size * 0.42} ${-size * 1.3},0 ${-size * 0.65},${size * 0.42}" fill="${escapeXml(bgColor)}" stroke="${escapeXml(color)}" stroke-width="${strokeWidth}" transform="${transform}" />`;
    case 'circle':
      return `<circle cx="${(-size * 0.45).toFixed(1)}" cy="0" r="${(size * 0.36).toFixed(1)}" fill="${escapeXml(bgColor)}" stroke="${escapeXml(color)}" stroke-width="${strokeWidth}" transform="${transform}" />`;
  }
}

function wrapLines(text: string, maxChars: number): string[] {
  const paragraphs = text.split(/\r?\n/);
  const lines: string[] = [];
  for (const para of paragraphs) {
    if (!para.trim()) {
      lines.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let cur = '';
    for (const w of words) {
      if (!cur) {
        cur = w;
      } else if (cur.length + 1 + w.length <= maxChars) {
        cur += ' ' + w;
      } else {
        lines.push(cur);
        cur = w;
      }
    }
    if (cur) lines.push(cur);
  }
  return lines;
}

/**
 * Exports a CanvasDocument to a self-contained SVG string with deterministic RoughJS or Crisp vector shapes.
 */
export function exportCanvasToSvg(
  canvas: CanvasDocument,
  notes: NoteDocument[],
  theme: 'dark' | 'light',
): string {
  const visible = canvas.elements.filter((e) => !e.hidden);
  const bg =
    canvas.background && canvas.background !== 'transparent'
      ? canvas.background
      : theme === 'dark'
        ? '#10141d'
        : '#f8fafd';
  const textDefault = theme === 'dark' ? '#eef2ff' : '#111827';
  const subtextDefault = theme === 'dark' ? '#a5b4cf' : '#475569';

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const el of visible) {
    const b = getElementBounds(el, visible);
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
  }

  const pad = 40;
  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = 800;
    maxY = 600;
  }

  const vx = Math.floor(minX - pad);
  const vy = Math.floor(minY - pad);
  const vw = Math.ceil(maxX - minX + pad * 2);
  const vh = Math.ceil(maxY - minY + pad * 2);

  const chunks: string[] = [];

  for (const el of visible) {
    const opacity = el.opacity ?? 1;
    const isSketch = el.renderStyle === 'sketch';
    const fill = el.fillStyle === 'none' || el.fillColor === 'transparent' ? 'none' : el.fillColor;
    const dash = dashArrayFor(el.strokeDash, el.strokeWidth);
    const dashAttr = dash ? ` stroke-dasharray="${dash}"` : '';

    if (el.type === 'connector') {
      const { start, end } = computeConnectorEndpoints(el, visible);
      const routing = el.routing || 'orthogonal';
      let pathD = '';
      let midpoint: Point = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
      let startRef = end;
      let endRef = start;

      if (el.waypoints && el.waypoints.length > 0) {
        const res = computeWaypointConnectorPath(start, el.waypoints, end, routing);
        pathD = res.d;
        midpoint = res.midpoint;
        startRef = res.startRef;
        endRef = res.endRef;
      } else if (routing === 'orthogonal') {
        const res = computeOrthogonalPath(start, end, el.startBinding?.port, el.endBinding?.port);
        pathD = res.d;
        midpoint = res.midpoint;
        if (res.points.length >= 2) {
          startRef = res.points[1];
          endRef = res.points[res.points.length - 2];
        }
      } else if (routing === 'curved') {
        const res = computeCurvedPath(start, end, el.startBinding?.port, el.endBinding?.port);
        pathD = res.d;
        midpoint = res.midpoint;
        startRef = res.cp1;
        endRef = res.cp2;
      } else {
        pathD = `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} L ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;
      }

      let lineSvg = '';
      if (isSketch) {
        const drawable = roughExportGenerator.path(pathD, {
          seed: el.seed || 1,
          roughness: el.roughness ?? 1.5,
          stroke: el.strokeColor,
          strokeWidth: el.strokeWidth,
        });
        lineSvg = renderRoughPathsToSvgString(
          roughExportGenerator.toPaths(drawable),
          el.strokeDash,
          el.strokeWidth,
        );
      } else {
        lineSvg = `<path d="${pathD}" fill="none" stroke="${escapeXml(el.strokeColor)}" stroke-width="${el.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"${dashAttr} />`;
      }

      const arrows =
        renderArrowSvg(start, startRef, el.startArrow, el.strokeColor, el.strokeWidth, bg) +
        renderArrowSvg(end, endRef, el.endArrow, el.strokeColor, el.strokeWidth, bg);

      let labelSvg = '';
      if (el.text.trim()) {
        const pillW = Math.max(46, el.text.length * 7.5 + 18);
        labelSvg =
          `<rect x="${(midpoint.x - pillW / 2).toFixed(1)}" y="${(midpoint.y - 12).toFixed(1)}" width="${pillW.toFixed(1)}" height="24" rx="6" fill="${escapeXml(bg)}" stroke="${escapeXml(el.strokeColor)}" stroke-width="1" />` +
          `<text x="${midpoint.x.toFixed(1)}" y="${(midpoint.y + 4).toFixed(1)}" text-anchor="middle" fill="${escapeXml(textDefault)}" font-family="${escapeXml(fontFamilyCss(el.fontFamily))}" font-size="${el.fontSize}">${escapeXml(el.text)}</text>`;
      }

      chunks.push(`<g opacity="${opacity}">${lineSvg}${arrows}${labelSvg}</g>`);
      continue;
    }

    if (el.type === 'freepath') {
      const d = buildFreepathSvgD(el.points || []);
      chunks.push(
        `<g transform="translate(${el.x.toFixed(1)}, ${el.y.toFixed(1)})" opacity="${opacity}">` +
          `<path d="${d}" fill="none" stroke="${escapeXml(el.strokeColor)}" stroke-width="${el.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"${dashAttr} />` +
          `</g>`,
      );
      continue;
    }

    if (el.type === 'image') {
      const w = el.width;
      const h = el.height;
      const rot = el.rotation
        ? ` rotate(${el.rotation.toFixed(1)}, ${(w / 2).toFixed(1)}, ${(h / 2).toFixed(1)})`
        : '';
      const imgTag = el.imageDataUrl
        ? `<image href="${escapeXml(el.imageDataUrl)}" x="0" y="0" width="${w.toFixed(1)}" height="${h.toFixed(1)}" preserveAspectRatio="none" />`
        : '';
      const borderTag = `<rect x="0" y="0" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${el.borderRadius ?? 8}" fill="none" stroke="${escapeXml(el.strokeColor)}" stroke-width="${el.strokeWidth}"${dashAttr} />`;
      chunks.push(
        `<g transform="translate(${el.x.toFixed(1)}, ${el.y.toFixed(1)})${rot}" opacity="${opacity}">${imgTag}${borderTag}</g>`,
      );
      continue;
    }

    const w = el.width;
    const h = el.height;
    const rot = el.rotation
      ? ` rotate(${el.rotation.toFixed(1)}, ${(w / 2).toFixed(1)}, ${(h / 2).toFixed(1)})`
      : '';
    let bodySvg = '';

    if (el.type !== 'text') {
      if (isSketch) {
        const opts = {
          seed: el.seed || 1,
          roughness: el.roughness ?? 1.5,
          stroke: el.strokeColor,
          strokeWidth: el.strokeWidth,
          fill: fill === 'none' ? undefined : fill,
          fillStyle: el.fillStyle === 'none' ? 'solid' : el.fillStyle,
          hachureGap: 7,
          fillWeight: Math.max(1, el.strokeWidth * 0.7),
        };
        const drawable =
          el.type === 'ellipse'
            ? roughExportGenerator.ellipse(w / 2, h / 2, w, h, opts)
            : el.type === 'rect' || el.type === 'frame' || el.type === 'note-card' || el.type === 'uml-class' || el.type === 'server' || el.type === 'client'
              ? roughExportGenerator.rectangle(0, 0, w, h, opts)
              : roughExportGenerator.path(getShapeOutlinePath(el.type, w, h, el.borderRadius), opts);
        bodySvg += renderRoughPathsToSvgString(
          roughExportGenerator.toPaths(drawable),
          el.strokeDash,
          el.strokeWidth,
        );
      } else {
        if (el.type === 'ellipse') {
          bodySvg += `<ellipse cx="${(w / 2).toFixed(1)}" cy="${(h / 2).toFixed(1)}" rx="${(w / 2).toFixed(1)}" ry="${(h / 2).toFixed(1)}" fill="${escapeXml(fill)}" stroke="${escapeXml(el.strokeColor)}" stroke-width="${el.strokeWidth}"${dashAttr} />`;
        } else {
          const outline = getShapeOutlinePath(el.type, w, h, el.borderRadius ?? (el.type === 'note-card' || el.type === 'server' ? 10 : 0));
          bodySvg += `<path d="${outline}" fill="${escapeXml(fill)}" stroke="${escapeXml(el.strokeColor)}" stroke-width="${el.strokeWidth}" stroke-linejoin="round"${dashAttr} />`;
        }
      }

      // Extra shape accents
      if (el.type === 'cylinder' || el.type === 'database') {
        const ry = Math.min(16, h * 0.18);
        bodySvg += `<ellipse cx="${(w / 2).toFixed(1)}" cy="${ry.toFixed(1)}" rx="${(w / 2).toFixed(1)}" ry="${ry.toFixed(1)}" fill="none" stroke="${escapeXml(el.strokeColor)}" stroke-width="${el.strokeWidth}" />`;
      } else if (el.type === 'uml-class') {
        bodySvg += `<line x1="0" y1="34" x2="${w}" y2="34" stroke="${escapeXml(el.strokeColor)}" stroke-width="${el.strokeWidth}" />`;
      } else if (el.type === 'frame') {
        const titleW = Math.min(w - 16, Math.max(90, el.text.length * 8 + 24));
        bodySvg += `<rect x="8" y="6" width="${titleW.toFixed(1)}" height="24" rx="6" fill="${escapeXml(bg)}" stroke="${escapeXml(el.strokeColor)}" stroke-width="1" />`;
      }
    }

    // Text rendering for SVG export
    const linkedNote = el.linkedNoteId ? notes.find((n) => n.id === el.linkedNoteId) : undefined;
    const displayTitle = el.type === 'note-card' && linkedNote ? linkedNote.title : el.text;
    const displaySub =
      el.type === 'note-card' && linkedNote
        ? linkedNote.content.replace(/[#>*`[\]!]/g, '').trim().slice(0, 80)
        : el.subtext || '';

    const ff = fontFamilyCss(el.fontFamily);
    if (el.type === 'frame') {
      bodySvg += `<text x="18" y="22" fill="${escapeXml(textDefault)}" font-family="${escapeXml(ff)}" font-size="12" font-weight="600">${escapeXml(displayTitle)}</text>`;
    } else if (el.type === 'uml-class') {
      bodySvg += `<text x="${(w / 2).toFixed(1)}" y="22" text-anchor="middle" fill="${escapeXml(textDefault)}" font-family="${escapeXml(ff)}" font-size="${el.fontSize}" font-weight="700">${escapeXml(displayTitle)}</text>`;
      if (displaySub) {
        const lines = displaySub.split(/\r?\n/);
        lines.forEach((ln, i) => {
          bodySvg += `<text x="12" y="${(54 + i * 18).toFixed(1)}" fill="${escapeXml(subtextDefault)}" font-family="${escapeXml(ff)}" font-size="${Math.max(11, el.fontSize - 2)}">${escapeXml(ln)}</text>`;
        });
      }
    } else if (displayTitle || displaySub) {
      const maxChars = Math.max(10, Math.floor((w - 20) / (el.fontSize * 0.56)));
      const lines = wrapLines(displayTitle, maxChars);
      const anchor = el.textAlign === 'left' ? 'start' : el.textAlign === 'right' ? 'end' : 'middle';
      const tx = el.textAlign === 'left' ? 14 : el.textAlign === 'right' ? w - 14 : w / 2;
      const lineH = el.fontSize * 1.3;
      const totalH = lines.length * lineH + (displaySub ? 18 : 0);
      const startY = el.type === 'note-card' ? 28 : Math.max(20, (h - totalH) / 2 + el.fontSize);

      lines.forEach((ln, idx) => {
        bodySvg += `<text x="${tx.toFixed(1)}" y="${(startY + idx * lineH).toFixed(1)}" text-anchor="${anchor}" fill="${escapeXml(el.type === 'text' ? el.strokeColor : textDefault)}" font-family="${escapeXml(ff)}" font-size="${el.fontSize}" font-weight="600">${escapeXml(ln)}</text>`;
      });
      if (displaySub) {
        const subLines = wrapLines(displaySub, maxChars + 4).slice(0, 3);
        subLines.forEach((ln, idx) => {
          bodySvg += `<text x="${tx.toFixed(1)}" y="${(startY + lines.length * lineH + 4 + idx * 15).toFixed(1)}" text-anchor="${anchor}" fill="${escapeXml(subtextDefault)}" font-family="${escapeXml(ff)}" font-size="${Math.max(11, el.fontSize - 2)}">${escapeXml(ln)}</text>`;
        });
      }
    }

    chunks.push(
      `<g transform="translate(${el.x.toFixed(1)}, ${el.y.toFixed(1)})${rot}" opacity="${opacity}">${bodySvg}</g>`,
    );
  }

  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="${vw}" height="${vh}" viewBox="${vx} ${vy} ${vw} ${vh}">` +
    `<rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="${escapeXml(bg)}" />` +
    chunks.join('') +
    `</svg>`
  );
}

/**
 * Exports a CanvasDocument to a PNG Blob by rasterizing its generated SVG onto an offscreen canvas.
 */
export async function exportCanvasToPng(
  canvas: CanvasDocument,
  notes: NoteDocument[],
  theme: 'dark' | 'light',
): Promise<Blob | null> {
  const svgStr = exportCanvasToSvg(canvas, notes, theme);
  const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = (err) => reject(err);
      image.src = url;
    });

    const scale = 2;
    const width = Math.min(4096, Math.max(1, img.width * scale));
    const height = Math.min(4096, Math.max(1, img.height * scale));
    const offscreen = document.createElement('canvas');
    offscreen.width = width;
    offscreen.height = height;
    const ctx = offscreen.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, width, height);

    return await new Promise<Blob | null>((resolve) => {
      offscreen.toBlob((blob) => resolve(blob), 'image/png');
    });
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function diagramStyleForElement(el: CanvasElement): string {
  const parts: string[] = [];
  switch (el.type) {
    case 'rounded-rect':
      parts.push('rounded=1;whiteSpace=wrap;html=1;arcSize=16;');
      break;
    case 'ellipse':
      parts.push('ellipse;whiteSpace=wrap;html=1;');
      break;
    case 'diamond':
      parts.push('rhombus;whiteSpace=wrap;html=1;');
      break;
    case 'triangle':
      parts.push('triangle;whiteSpace=wrap;html=1;');
      break;
    case 'cylinder':
    case 'database':
      parts.push('shape=cylinder3;whiteSpace=wrap;html=1;boundedLbl=1;backgroundOutline=1;size=15;');
      break;
    case 'cloud':
      parts.push('ellipse;shape=cloud;whiteSpace=wrap;html=1;');
      break;
    case 'parallelogram':
      parts.push('shape=parallelogram;perimeter=parallelogramPerimeter;whiteSpace=wrap;html=1;fixedSize=1;');
      break;
    case 'hexagon':
      parts.push('shape=hexagon;perimeter=hexagonPerimeter2;whiteSpace=wrap;html=1;fixedSize=1;');
      break;
    case 'sticky':
      parts.push('shape=note;whiteSpace=wrap;html=1;backgroundOutline=1;size=16;');
      break;
    case 'text':
      parts.push('text;html=1;strokeColor=none;fillColor=none;align=center;verticalAlign=middle;whiteSpace=wrap;');
      break;
    case 'frame':
      parts.push('swimlane;whiteSpace=wrap;html=1;startSize=28;');
      break;
    case 'uml-class':
      parts.push('swimlane;fontStyle=1;align=center;verticalAlign=top;childLayout=stackLayout;horizontal=1;startSize=28;');
      break;
    case 'server':
      parts.push('rounded=1;whiteSpace=wrap;html=1;arcSize=10;');
      break;
    case 'client':
      parts.push('rounded=1;whiteSpace=wrap;html=1;arcSize=12;');
      break;
    case 'queue':
      parts.push('shape=cylinder3;whiteSpace=wrap;html=1;direction=south;size=14;');
      break;
    default:
      parts.push('rounded=0;whiteSpace=wrap;html=1;');
      break;
  }

  if (el.type !== 'text') {
    parts.push(`strokeColor=${el.strokeColor};`);
    parts.push(
      el.fillStyle === 'none' || el.fillColor === 'transparent'
        ? 'fillColor=none;'
        : `fillColor=${el.fillColor};`,
    );
  }
  parts.push(`strokeWidth=${el.strokeWidth};`);
  if (el.strokeDash === 'dashed') parts.push('dashed=1;');
  if (el.strokeDash === 'dotted') parts.push('dashed=1;dashPattern=1 3;');
  if (el.renderStyle === 'sketch') parts.push('sketch=1;');
  parts.push(`fontSize=${el.fontSize};`);
  if (el.rotation) parts.push(`rotation=${el.rotation};`);

  return parts.join('');
}

function diagramArrowName(head?: ArrowHead): string {
  switch (head) {
    case 'arrow':
      return 'classic';
    case 'triangle':
      return 'block';
    case 'diamond':
      return 'diamond';
    case 'circle':
      return 'oval';
    default:
      return 'none';
  }
}

/**
 * Exports a CanvasDocument to standard mxfile XML containing vertices and edges.
 */
export function exportCanvasToDiagramXml(canvas: CanvasDocument): string {
  const cells: string[] = [];
  const visible = canvas.elements.filter((e) => !e.hidden);

  for (const el of visible) {
    if (el.type === 'connector') {
      const { start, end } = computeConnectorEndpoints(el, visible);
      const routing = el.routing || 'orthogonal';
      const edgeStyle =
        routing === 'orthogonal'
          ? 'edgeStyle=orthogonalEdgeStyle;rounded=1;orthogonalLoop=1;jettySize=auto;html=1;'
          : routing === 'curved'
            ? 'edgeStyle=orthogonalEdgeStyle;curved=1;html=1;'
            : 'html=1;';
      const dash =
        el.strokeDash === 'dashed'
          ? 'dashed=1;'
          : el.strokeDash === 'dotted'
            ? 'dashed=1;dashPattern=1 3;'
            : '';
      const sketch = el.renderStyle === 'sketch' ? 'sketch=1;' : '';
      const style =
        `${edgeStyle}${dash}${sketch}` +
        `strokeColor=${el.strokeColor};strokeWidth=${el.strokeWidth};` +
        `startArrow=${diagramArrowName(el.startArrow)};endArrow=${diagramArrowName(el.endArrow)};` +
        `startFill=${el.startArrow === 'triangle' ? 1 : 0};endFill=${el.endArrow === 'triangle' ? 1 : 0};`;

      const sourceAttr = el.startBinding?.elementId
        ? ` source="${escapeXml(el.startBinding.elementId)}"`
        : '';
      const targetAttr = el.endBinding?.elementId
        ? ` target="${escapeXml(el.endBinding.elementId)}"`
        : '';

      cells.push(
        `        <mxCell id="${escapeXml(el.id)}" value="${escapeXml(el.text || '')}" style="${escapeXml(style)}" edge="1" parent="1"${sourceAttr}${targetAttr}>\n` +
          `          <mxGeometry relative="1" as="geometry">\n` +
          `            <mxPoint x="${start.x.toFixed(1)}" y="${start.y.toFixed(1)}" as="sourcePoint" />\n` +
          `            <mxPoint x="${end.x.toFixed(1)}" y="${end.y.toFixed(1)}" as="targetPoint" />\n` +
          `          </mxGeometry>\n` +
          `        </mxCell>`,
      );
      continue;
    }

    const label = el.subtext ? `${el.text}\n${el.subtext}` : el.text;
    const style = diagramStyleForElement(el);
    const bounds = getElementBounds(el, visible);
    cells.push(
      `        <mxCell id="${escapeXml(el.id)}" value="${escapeXml(label || '')}" style="${escapeXml(style)}" vertex="1" parent="1">\n` +
        `          <mxGeometry x="${bounds.x.toFixed(1)}" y="${bounds.y.toFixed(1)}" width="${bounds.width.toFixed(1)}" height="${bounds.height.toFixed(1)}" as="geometry" />\n` +
        `        </mxCell>`,
    );
  }

  return (
    `<mxfile host="Slatework" modified="${new Date(canvas.updatedAt || Date.now()).toISOString()}" agent="Slatework" version="24.0.0">\n` +
    `  <diagram id="${escapeXml(canvas.id)}" name="${escapeXml(canvas.title)}">\n` +
    `    <mxGraphModel dx="1422" dy="762" grid="${canvas.gridType === 'none' ? 0 : 1}" gridSize="${canvas.gridSize || 20}" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="1169" pageHeight="827" math="0" shadow="0">\n` +
    `      <root>\n` +
    `        <mxCell id="0" />\n` +
    `        <mxCell id="1" parent="0" />\n` +
    `${cells.join('\n')}\n` +
    `      </root>\n` +
    `    </mxGraphModel>\n` +
    `  </diagram>\n` +
    `</mxfile>`
  );
}
