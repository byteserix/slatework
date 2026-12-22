import React, { useMemo } from 'react';
import rough from 'roughjs';
import type { PathInfo } from 'roughjs/bin/core';
import { ArrowHead, CanvasElement, NoteDocument } from '../../types';
import {
  buildFreepathSvgD,
  computeConnectorEndpoints,
  computeCurvedPath,
  computeOrthogonalPath,
  computeWaypointConnectorPath,
  getShapeOutlinePath,
  Point,
} from '../../utils/geometry';

const roughGen = rough.generator();
const ROUGH_CACHE_MAX = 600;
const roughPathCache = new Map<string, PathInfo[]>();

function cacheGetRough(key: string): PathInfo[] | undefined {
  const hit = roughPathCache.get(key);
  if (hit) {
    roughPathCache.delete(key);
    roughPathCache.set(key, hit);
  }
  return hit;
}

function cacheSetRough(key: string, value: PathInfo[]): void {
  if (roughPathCache.size >= ROUGH_CACHE_MAX) {
    const oldest = roughPathCache.keys().next().value;
    if (oldest) roughPathCache.delete(oldest);
  }
  roughPathCache.set(key, value);
}

export interface ShapeRendererProps {
  element: CanvasElement;
  allElements: CanvasElement[];
  elementsById?: Map<string, CanvasElement>;
  notes: NoteDocument[];
  theme: 'dark' | 'light';
  isSelected?: boolean;
  isHovered?: boolean;
  isEditingText?: boolean;
  lowDetail?: boolean;
  readOnly?: boolean;
  onOpenNote?: (noteId: string) => void;
  onDoubleClick?: (e: React.MouseEvent, element: CanvasElement) => void;
  onPointerDown?: (e: React.PointerEvent, element: CanvasElement) => void;
  onPointerEnter?: (e: React.PointerEvent, element: CanvasElement) => void;
  onPointerLeave?: (e: React.PointerEvent, element: CanvasElement) => void;
}

function getStrokeDashArray(dash: CanvasElement['strokeDash'], strokeWidth: number): string | undefined {
  if (dash === 'dashed') return `${Math.max(6, strokeWidth * 3)} ${Math.max(4, strokeWidth * 2)}`;
  if (dash === 'dotted') return `${Math.max(1.5, strokeWidth)} ${Math.max(4, strokeWidth * 2.2)}`;
  return undefined;
}

function getFontClass(ff: CanvasElement['fontFamily']): string {
  if (ff === 'sketch') return 'font-sketch';
  if (ff === 'mono') return 'font-mono-code';
  return '';
}

function stripMarkdownPreview(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/!\[\[[^\]]+\]\]/g, '')
    .replace(/\[\[([^|\]]+)\|?([^\]]*)\]\]/g, (_, target, alias) => alias || target)
    .replace(/[*_`~>-]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function renderRoughPathList(
  paths: PathInfo[],
  strokeDash: CanvasElement['strokeDash'],
  strokeWidth: number,
  keyPrefix: string,
) {
  const dashArray = getStrokeDashArray(strokeDash, strokeWidth);
  return paths.map((p, idx) => {
    const stroke = p.stroke && p.stroke !== 'none' ? p.stroke : 'none';
    const fill = p.fill && p.fill !== 'none' ? p.fill : 'none';
    return (
      <path
        key={`${keyPrefix}-${idx}`}
        d={p.d}
        stroke={stroke}
        strokeWidth={p.strokeWidth}
        fill={fill}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray={stroke !== 'none' ? dashArray : undefined}
      />
    );
  });
}

function renderArrowHead(
  tip: Point,
  from: Point,
  head: ArrowHead | undefined,
  color: string,
  strokeWidth: number,
  surfaceBg: string,
  key: string,
) {
  if (!head || head === 'none') return null;
  const angleDeg = (Math.atan2(tip.y - from.y, tip.x - from.x) * 180) / Math.PI;
  const size = Math.max(10, strokeWidth * 4.5);
  const transform = `translate(${tip.x}, ${tip.y}) rotate(${angleDeg})`;

  switch (head) {
    case 'arrow':
      return (
        <path
          key={key}
          d={`M ${-size} ${-size * 0.48} L 0 0 L ${-size} ${size * 0.48}`}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          transform={transform}
        />
      );
    case 'triangle':
      return (
        <polygon
          key={key}
          points={`0,0 ${-size},${-size * 0.45} ${-size},${size * 0.45}`}
          fill={color}
          stroke={color}
          strokeWidth={1}
          strokeLinejoin="round"
          transform={transform}
        />
      );
    case 'diamond':
      return (
        <polygon
          key={key}
          points={`0,0 ${-size * 0.65},${-size * 0.42} ${-size * 1.3},0 ${-size * 0.65},${size * 0.42}`}
          fill={surfaceBg}
          stroke={color}
          strokeWidth={strokeWidth}
          strokeLinejoin="round"
          transform={transform}
        />
      );
    case 'circle':
      return (
        <circle
          key={key}
          cx={-size * 0.45}
          cy={0}
          r={size * 0.36}
          fill={surfaceBg}
          stroke={color}
          strokeWidth={strokeWidth}
          transform={transform}
        />
      );
  }
}

export const ShapeRenderer: React.FC<ShapeRendererProps> = React.memo(
  ({
    element,
    allElements,
    elementsById,
    notes,
    theme,
    isSelected = false,
    isHovered = false,
    isEditingText = false,
    lowDetail = false,
    readOnly = false,
    onOpenNote,
    onDoubleClick,
    onPointerDown,
    onPointerEnter,
    onPointerLeave,
  }) => {
    if (element.hidden) return null;

    const surfaceBg = theme === 'dark' ? '#10141d' : '#f8fafd';
    const pillBg = theme === 'dark' ? '#141923' : '#ffffff';
    const textColor = theme === 'dark' ? '#eef2ff' : '#111827';
    const subtextColor = theme === 'dark' ? '#a5b4cf' : '#475569';
    const isSketch = element.renderStyle === 'sketch' && !lowDetail;
    const dashArray = getStrokeDashArray(element.strokeDash, element.strokeWidth);
    const fill =
      element.fillStyle === 'none' || element.fillColor === 'transparent'
        ? 'none'
        : element.fillColor;

    // -------------------------------------------------------------------------
    // CONNECTOR RENDERING
    // -------------------------------------------------------------------------
    const connectorData = useMemo(() => {
      if (element.type !== 'connector') return null;
      const startTarget =
        element.startBinding?.elementId && elementsById
          ? elementsById.get(element.startBinding.elementId)
          : undefined;
      const endTarget =
        element.endBinding?.elementId && elementsById
          ? elementsById.get(element.endBinding.elementId)
          : undefined;
      const lookupList =
        startTarget && endTarget
          ? [startTarget, endTarget]
          : startTarget || endTarget
            ? allElements
            : allElements;
      const { start, end } = computeConnectorEndpoints(element, lookupList);
      const routing = element.routing || 'orthogonal';
      let d = '';
      let midpoint: Point = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
      let startRef = end;
      let endRef = start;

      if (element.waypoints && element.waypoints.length > 0) {
        const res = computeWaypointConnectorPath(start, element.waypoints, end, routing);
        d = res.d;
        midpoint = res.midpoint;
        startRef = res.startRef;
        endRef = res.endRef;
      } else if (routing === 'orthogonal') {
        const res = computeOrthogonalPath(
          start,
          end,
          element.startBinding?.port,
          element.endBinding?.port,
        );
        d = res.d;
        midpoint = res.midpoint;
        if (res.points.length >= 2) {
          startRef = res.points[1];
          endRef = res.points[res.points.length - 2];
        }
      } else if (routing === 'curved') {
        const res = computeCurvedPath(
          start,
          end,
          element.startBinding?.port,
          element.endBinding?.port,
        );
        d = res.d;
        midpoint = res.midpoint;
        startRef = res.cp1;
        endRef = res.cp2;
      } else {
        d = `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} L ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;
      }

      let roughPaths: PathInfo[] | null = null;
      if (isSketch && d) {
        const drawable = roughGen.path(d, {
          seed: element.seed || 1,
          roughness: element.roughness ?? 1.5,
          stroke: element.strokeColor,
          strokeWidth: element.strokeWidth,
          disableMultiStroke: false,
        });
        roughPaths = roughGen.toPaths(drawable);
      }

      return { start, end, d, midpoint, startRef, endRef, roughPaths };
    }, [
      element.type,
      element.routing,
      element.waypoints,
      element.startPoint,
      element.endPoint,
      element.startBinding,
      element.endBinding,
      element.x,
      element.y,
      element.width,
      element.height,
      element.seed,
      element.roughness,
      element.strokeColor,
      element.strokeWidth,
      isSketch,
      elementsById,
      allElements,
    ]);

    // -------------------------------------------------------------------------
    // DETERMINISTIC ROUGHJS GEOMETRY (LOCAL SPACE 0..W, 0..H) WITH LRU CACHE
    // -------------------------------------------------------------------------
    const roughShapePaths = useMemo(() => {
      if (!isSketch) return null;
      if (
        element.type === 'connector' ||
        element.type === 'freepath' ||
        element.type === 'text'
      ) {
        return null;
      }

      const w = Math.max(8, element.width);
      const h = Math.max(8, element.height);
      const cacheKey = `${element.type}|${Math.round(w)}|${Math.round(h)}|${element.seed || 1}|${element.roughness ?? 1.5}|${element.strokeColor}|${element.strokeWidth}|${fill}|${element.fillStyle}|${element.borderRadius ?? 12}`;
      const cached = cacheGetRough(cacheKey);
      if (cached) return cached;

      const opts = {
        seed: element.seed || 1,
        roughness: element.roughness ?? 1.5,
        stroke: element.strokeColor,
        strokeWidth: element.strokeWidth,
        fill: fill === 'none' ? undefined : fill,
        fillStyle: element.fillStyle === 'none' ? 'solid' : element.fillStyle,
        hachureGap: 7,
        fillWeight: Math.max(1, element.strokeWidth * 0.7),
      };

      const paths: PathInfo[] = [];

      switch (element.type) {
        case 'ellipse': {
          paths.push(...roughGen.toPaths(roughGen.ellipse(w / 2, h / 2, w, h, opts)));
          break;
        }
        case 'rect':
        case 'frame':
        case 'note-card':
        case 'uml-class':
        case 'server': {
          paths.push(...roughGen.toPaths(roughGen.rectangle(0, 0, w, h, opts)));
          break;
        }
        case 'client': {
          const screenH = Math.max(20, h - 18);
          paths.push(...roughGen.toPaths(roughGen.rectangle(0, 0, w, screenH, opts)));
          paths.push(
            ...roughGen.toPaths(
              roughGen.line(w * 0.5, screenH, w * 0.5, h - 4, {
                ...opts,
                fill: undefined,
              }),
            ),
          );
          paths.push(
            ...roughGen.toPaths(
              roughGen.line(w * 0.3, h - 4, w * 0.7, h - 4, {
                ...opts,
                fill: undefined,
              }),
            ),
          );
          break;
        }
        case 'cylinder':
        case 'database': {
          const ry = Math.min(16, h * 0.18);
          const outline = getShapeOutlinePath(element.type, w, h);
          paths.push(...roughGen.toPaths(roughGen.path(outline, opts)));
          paths.push(
            ...roughGen.toPaths(
              roughGen.ellipse(w / 2, ry, w, ry * 2, {
                ...opts,
                fill: undefined,
              }),
            ),
          );
          if (element.type === 'database') {
            paths.push(
              ...roughGen.toPaths(
                roughGen.path(`M 0 ${ry * 2.1} A ${w / 2} ${ry} 0 0 0 ${w} ${ry * 2.1}`, {
                  ...opts,
                  fill: undefined,
                }),
              ),
            );
          }
          break;
        }
        case 'sticky': {
          const fold = Math.min(22, w * 0.2, h * 0.2);
          const outline = getShapeOutlinePath('sticky', w, h);
          paths.push(...roughGen.toPaths(roughGen.path(outline, opts)));
          paths.push(
            ...roughGen.toPaths(
              roughGen.linearPath(
                [
                  [w - fold, h],
                  [w - fold, h - fold],
                  [w, h - fold],
                ],
                { ...opts, fill: undefined },
              ),
            ),
          );
          break;
        }
        default: {
          const d = getShapeOutlinePath(
            element.type,
            w,
            h,
            element.borderRadius ?? 12,
          );
          paths.push(...roughGen.toPaths(roughGen.path(d, opts)));
          break;
        }
      }

      if (element.type === 'uml-class') {
        paths.push(
          ...roughGen.toPaths(
            roughGen.line(0, 34, w, 34, { ...opts, fill: undefined }),
          ),
        );
      }

      if (element.type === 'queue') {
        const cap = Math.min(18, w * 0.14);
        const rx = cap;
        paths.push(
          ...roughGen.toPaths(
            roughGen.ellipse(cap, h / 2, rx * 1.4, h, { ...opts, fill: undefined }),
          ),
        );
        paths.push(
          ...roughGen.toPaths(
            roughGen.line(w * 0.38, 4, w * 0.38, h - 4, { ...opts, fill: undefined }),
          ),
        );
        paths.push(
          ...roughGen.toPaths(
            roughGen.line(w * 0.64, 4, w * 0.64, h - 4, { ...opts, fill: undefined }),
          ),
        );
      }

      cacheSetRough(cacheKey, paths);
      return paths;
    }, [
      isSketch,
      element.type,
      element.width,
      element.height,
      element.seed,
      element.roughness,
      element.strokeColor,
      element.strokeWidth,
      element.fillColor,
      element.fillStyle,
      element.borderRadius,
      fill,
    ]);

    const freepathD = useMemo(() => {
      if (element.type !== 'freepath') return '';
      return buildFreepathSvgD(element.points || []);
    }, [element.type, element.points]);

    const commonHandlers = {
      onPointerDown: (e: React.PointerEvent) => onPointerDown?.(e, element),
      onPointerEnter: (e: React.PointerEvent) => onPointerEnter?.(e, element),
      onPointerLeave: (e: React.PointerEvent) => onPointerLeave?.(e, element),
      onDoubleClick: (e: React.MouseEvent) => onDoubleClick?.(e, element),
    };

    // -------------------------------------------------------------------------
    // RENDER CONNECTOR
    // -------------------------------------------------------------------------
    if (element.type === 'connector' && connectorData) {
      const { start, end, d, midpoint, startRef, endRef, roughPaths } = connectorData;
      const labelW = Math.min(220, Math.max(46, element.text.length * 7.6 + 18));

      return (
        <g
          opacity={element.opacity ?? 1}
          className={readOnly ? '' : 'cursor-pointer'}
          {...commonHandlers}
        >
          {/* Wide invisible hit target */}
          <path d={d} fill="none" stroke="transparent" strokeWidth={18} />

          {isSketch && roughPaths ? (
            renderRoughPathList(roughPaths, element.strokeDash, element.strokeWidth, element.id)
          ) : (
            <path
              d={d}
              fill="none"
              stroke={element.strokeColor}
              strokeWidth={element.strokeWidth}
              strokeDasharray={dashArray}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {renderArrowHead(
            start,
            startRef,
            element.startArrow,
            element.strokeColor,
            element.strokeWidth,
            surfaceBg,
            `${element.id}-sa`,
          )}
          {renderArrowHead(
            end,
            endRef,
            element.endArrow,
            element.strokeColor,
            element.strokeWidth,
            surfaceBg,
            `${element.id}-ea`,
          )}

          {!isEditingText && element.text.trim() !== '' && (
            <g transform={`translate(${midpoint.x}, ${midpoint.y})`}>
              <rect
                x={-labelW / 2}
                y={-12}
                width={labelW}
                height={24}
                rx={6}
                fill={pillBg}
                stroke={element.strokeColor}
                strokeWidth={1}
              />
              <text
                x={0}
                y={4}
                textAnchor="middle"
                fill={textColor}
                fontSize={element.fontSize || 12}
                className={getFontClass(element.fontFamily)}
                style={{ pointerEvents: 'none', userSelect: 'none' }}
              >
                {element.text}
              </text>
            </g>
          )}
        </g>
      );
    }

    // -------------------------------------------------------------------------
    // RENDER FREEPATH
    // -------------------------------------------------------------------------
    if (element.type === 'freepath') {
      return (
        <g
          transform={`translate(${element.x}, ${element.y})`}
          opacity={element.opacity ?? 1}
          className={readOnly ? '' : 'cursor-pointer'}
          {...commonHandlers}
        >
          <path d={freepathD} fill="none" stroke="transparent" strokeWidth={16} />
          <path
            d={freepathD}
            fill="none"
            stroke={element.strokeColor}
            strokeWidth={element.strokeWidth}
            strokeDasharray={dashArray}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      );
    }

    // -------------------------------------------------------------------------
    // RENDER ALL OTHER 18 SHAPES
    // -------------------------------------------------------------------------
    const w = Math.max(8, element.width);
    const h = Math.max(8, element.height);
    const rotTransform = element.rotation
      ? ` rotate(${element.rotation}, ${w / 2}, ${h / 2})`
      : '';
    const linkedNote = element.linkedNoteId
      ? notes.find((n) => n.id === element.linkedNoteId)
      : element.type === 'note-card'
        ? notes.find((n) => n.title.trim().toLowerCase() === element.text.trim().toLowerCase())
        : undefined;

    const renderCrispBody = () => {
      switch (element.type) {
        case 'text':
          return (
            <rect
              x={0}
              y={0}
              width={w}
              height={h}
              fill="transparent"
              stroke={isSelected || isHovered ? element.strokeColor : 'transparent'}
              strokeWidth={1}
              strokeDasharray="4 4"
              rx={4}
            />
          );
        case 'ellipse':
          return (
            <ellipse
              cx={w / 2}
              cy={h / 2}
              rx={w / 2}
              ry={h / 2}
              fill={fill}
              stroke={element.strokeColor}
              strokeWidth={element.strokeWidth}
              strokeDasharray={dashArray}
            />
          );
        case 'rect':
        case 'frame':
        case 'note-card':
        case 'uml-class':
        case 'server':
        case 'image': {
          const rx =
            element.type === 'note-card' || element.type === 'image'
              ? element.borderRadius ?? 10
              : element.type === 'server'
                ? 8
                : element.type === 'frame'
                  ? 10
                  : element.borderRadius || 0;
          return (
            <>
              <rect
                x={0}
                y={0}
                width={w}
                height={h}
                rx={rx}
                fill={fill}
                stroke={element.strokeColor}
                strokeWidth={element.strokeWidth}
                strokeDasharray={dashArray}
              />
              {element.type === 'uml-class' && (
                <line
                  x1={0}
                  y1={34}
                  x2={w}
                  y2={34}
                  stroke={element.strokeColor}
                  strokeWidth={element.strokeWidth}
                />
              )}
            </>
          );
        }
        case 'rounded-rect': {
          const rx = Math.min(element.borderRadius ?? 12, w / 2, h / 2);
          return (
            <rect
              x={0}
              y={0}
              width={w}
              height={h}
              rx={rx}
              fill={fill}
              stroke={element.strokeColor}
              strokeWidth={element.strokeWidth}
              strokeDasharray={dashArray}
            />
          );
        }
        case 'client': {
          const screenH = Math.max(20, h - 18);
          return (
            <>
              <rect
                x={0}
                y={0}
                width={w}
                height={screenH}
                rx={8}
                fill={fill}
                stroke={element.strokeColor}
                strokeWidth={element.strokeWidth}
                strokeDasharray={dashArray}
              />
              <line
                x1={w * 0.5}
                y1={screenH}
                x2={w * 0.5}
                y2={h - 4}
                stroke={element.strokeColor}
                strokeWidth={element.strokeWidth}
              />
              <line
                x1={w * 0.28}
                y1={h - 4}
                x2={w * 0.72}
                y2={h - 4}
                stroke={element.strokeColor}
                strokeWidth={element.strokeWidth}
                strokeLinecap="round"
              />
            </>
          );
        }
        case 'sticky': {
          const fold = Math.min(22, w * 0.2, h * 0.2);
          return (
            <>
              <path
                d={getShapeOutlinePath('sticky', w, h)}
                fill={fill}
                stroke={element.strokeColor}
                strokeWidth={element.strokeWidth}
                strokeLinejoin="round"
                strokeDasharray={dashArray}
              />
              <path
                d={`M ${w - fold} ${h} L ${w - fold} ${h - fold} L ${w} ${h - fold}`}
                fill="rgba(0,0,0,0.12)"
                stroke={element.strokeColor}
                strokeWidth={Math.max(1, element.strokeWidth * 0.8)}
                strokeLinejoin="round"
              />
            </>
          );
        }
        case 'cylinder':
        case 'database': {
          const ry = Math.min(16, h * 0.18);
          return (
            <>
              <path
                d={getShapeOutlinePath(element.type, w, h)}
                fill={fill}
                stroke={element.strokeColor}
                strokeWidth={element.strokeWidth}
                strokeLinejoin="round"
                strokeDasharray={dashArray}
              />
              <ellipse
                cx={w / 2}
                cy={ry}
                rx={w / 2}
                ry={ry}
                fill={fill}
                stroke={element.strokeColor}
                strokeWidth={element.strokeWidth}
              />
              {element.type === 'database' && (
                <path
                  d={`M 0 ${ry * 2.15} A ${w / 2} ${ry} 0 0 0 ${w} ${ry * 2.15}`}
                  fill="none"
                  stroke={element.strokeColor}
                  strokeWidth={Math.max(1, element.strokeWidth * 0.75)}
                  opacity={0.7}
                />
              )}
            </>
          );
        }
        case 'queue': {
          const cap = Math.min(18, w * 0.14);
          return (
            <>
              <path
                d={getShapeOutlinePath('queue', w, h)}
                fill={fill}
                stroke={element.strokeColor}
                strokeWidth={element.strokeWidth}
                strokeLinejoin="round"
                strokeDasharray={dashArray}
              />
              <ellipse
                cx={cap}
                cy={h / 2}
                rx={cap * 0.75}
                ry={h / 2}
                fill="none"
                stroke={element.strokeColor}
                strokeWidth={element.strokeWidth}
              />
              <line
                x1={w * 0.4}
                y1={4}
                x2={w * 0.4}
                y2={h - 4}
                stroke={element.strokeColor}
                strokeWidth={1.2}
                opacity={0.45}
              />
              <line
                x1={w * 0.65}
                y1={4}
                x2={w * 0.65}
                y2={h - 4}
                stroke={element.strokeColor}
                strokeWidth={1.2}
                opacity={0.45}
              />
            </>
          );
        }
        default:
          return (
            <path
              d={getShapeOutlinePath(element.type, w, h, element.borderRadius)}
              fill={fill}
              stroke={element.strokeColor}
              strokeWidth={element.strokeWidth}
              strokeLinejoin="round"
              strokeDasharray={dashArray}
            />
          );
      }
    };

    const renderShapeDecorations = () => {
      if (element.type === 'server') {
        return (
          <g style={{ pointerEvents: 'none' }}>
            <rect
              x={10}
              y={10}
              width={w - 20}
              height={14}
              rx={3}
              fill="none"
              stroke={element.strokeColor}
              strokeWidth={1}
              opacity={0.5}
            />
            <circle cx={18} cy={17} r={2.2} fill={element.strokeColor} opacity={0.85} />
            <circle cx={25} cy={17} r={2.2} fill="#34d399" opacity={0.85} />
            <line
              x1={w - 42}
              y1={17}
              x2={w - 16}
              y2={17}
              stroke={element.strokeColor}
              strokeWidth={1.5}
              opacity={0.55}
            />
          </g>
        );
      }
      if (element.type === 'frame') {
        const pillW = Math.min(w - 16, Math.max(100, element.text.length * 7.6 + 24));
        return (
          <g style={{ pointerEvents: 'none' }}>
            <rect
              x={8}
              y={6}
              width={pillW}
              height={24}
              rx={6}
              fill={pillBg}
              stroke={element.strokeColor}
              strokeWidth={1}
              opacity={0.92}
            />
          </g>
        );
      }
      return null;
    };

    const fontClass = getFontClass(element.fontFamily);
    const alignClass =
      element.textAlign === 'left'
        ? 'text-left items-start'
        : element.textAlign === 'right'
          ? 'text-right items-end'
          : 'text-center items-center';

    return (
      <g
        transform={`translate(${element.x}, ${element.y})${rotTransform}`}
        opacity={element.opacity ?? 1}
        className={readOnly ? '' : 'cursor-pointer'}
        {...commonHandlers}
      >
        {/* Image Element */}
        {element.type === 'image' && (
          <foreignObject x={0} y={0} width={w} height={h} style={{ pointerEvents: 'none' }}>
            <div
              className="w-full h-full overflow-hidden flex items-center justify-center bg-[var(--bg-elevated)]"
              style={{ borderRadius: `${element.borderRadius ?? 10}px` }}
            >
              {element.imageDataUrl ? (
                <img
                  src={element.imageDataUrl}
                  alt={element.text || 'Canvas image'}
                  className="w-full h-full object-fill select-none pointer-events-none"
                  draggable={false}
                />
              ) : (
                <span className="text-xs text-[var(--text-muted)]">Image</span>
              )}
            </div>
          </foreignObject>
        )}

        {/* Body */}
        {element.type === 'text'
          ? renderCrispBody()
          : isSketch && roughShapePaths
            ? renderRoughPathList(
                roughShapePaths,
                element.strokeDash,
                element.strokeWidth,
                element.id,
              )
            : renderCrispBody()}

        {renderShapeDecorations()}

        {/* Note Card Rich Content */}
        {element.type === 'note-card' && !isEditingText && (
          <foreignObject x={0} y={0} width={w} height={h}>
            <div
              className="w-full h-full p-3 flex flex-col justify-between select-none overflow-hidden"
              style={{ color: textColor }}
            >
              <div className="min-h-0">
                <div className="flex items-center gap-1.5 mb-1">
                  <span
                    className="inline-block w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: element.strokeColor }}
                  />
                  <span
                    className={`font-semibold truncate ${fontClass}`}
                    style={{ fontSize: `${Math.max(12, element.fontSize)}px` }}
                  >
                    {linkedNote ? linkedNote.title : element.text || 'Note Card'}
                  </span>
                </div>

                {linkedNote && linkedNote.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1 mb-1.5">
                    {linkedNote.tags.slice(0, 3).map((tag) => (
                      <span
                        key={tag}
                        className="text-[10px] px-1.5 py-0.5 rounded-full font-medium"
                        style={{
                          backgroundColor: 'rgba(99, 102, 241, 0.16)',
                          color: theme === 'dark' ? '#a5b4fc' : '#4338ca',
                        }}
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}

                <p
                  className="text-[11px] leading-snug line-clamp-2 m-0"
                  style={{ color: subtextColor }}
                >
                  {linkedNote
                    ? stripMarkdownPreview(linkedNote.content).slice(0, 110)
                    : element.subtext || 'Link a note from the Inspector.'}
                </p>
              </div>

              <div className="flex items-center justify-between pt-1.5 mt-1 border-t border-white/10">
                <span className="text-[10px] opacity-65">Note</span>
                {linkedNote && onOpenNote ? (
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenNote(linkedNote.id);
                    }}
                    className="text-[11px] font-medium px-2 py-0.5 rounded bg-indigo-500/20 hover:bg-indigo-500/35 text-indigo-300 transition-colors cursor-pointer"
                    style={{
                      color: theme === 'dark' ? '#c7d2fe' : '#4338ca',
                      backgroundColor:
                        theme === 'dark'
                          ? 'rgba(99, 102, 241, 0.24)'
                          : 'rgba(79, 70, 229, 0.14)',
                    }}
                  >
                    Open →
                  </button>
                ) : (
                  <span className="text-[10px] italic opacity-50">Unlinked</span>
                )}
              </div>
            </div>
          </foreignObject>
        )}

        {/* Frame Header Text */}
        {element.type === 'frame' && !isEditingText && (
          <foreignObject x={12} y={6} width={Math.max(40, w - 24)} height={24}>
            <div
              className={`h-6 flex items-center text-xs font-semibold truncate select-none ${fontClass}`}
              style={{ color: textColor, pointerEvents: 'none' }}
            >
              {element.text}
            </div>
          </foreignObject>
        )}

        {/* UML Class Header + Body */}
        {element.type === 'uml-class' && !isEditingText && (
          <foreignObject x={0} y={0} width={w} height={h}>
            <div
              className="w-full h-full flex flex-col select-none overflow-hidden"
              style={{ color: textColor, pointerEvents: 'none' }}
            >
              <div
                className={`h-[34px] px-2.5 flex items-center justify-center font-bold truncate ${fontClass}`}
                style={{ fontSize: `${element.fontSize}px` }}
              >
                {element.text}
              </div>
              <div
                className={`flex-1 px-2.5 py-1.5 text-left whitespace-pre-wrap leading-snug overflow-hidden ${fontClass}`}
                style={{
                  fontSize: `${Math.max(11, element.fontSize - 2)}px`,
                  color: subtextColor,
                }}
              >
                {element.subtext || '+ id: string\n+ execute(): void'}
              </div>
            </div>
          </foreignObject>
        )}

        {/* Standard Centered/Aligned Shape Text (fast SVG text when lowDetail) */}
        {element.type !== 'note-card' &&
          element.type !== 'frame' &&
          element.type !== 'uml-class' &&
          element.type !== 'image' &&
          !isEditingText &&
          (element.text || element.subtext) &&
          (lowDetail ? (
            <text
              x={w / 2}
              y={h / 2 + 4}
              textAnchor="middle"
              fill={element.type === 'text' ? element.strokeColor : textColor}
              fontSize={Math.max(10, element.fontSize)}
              fontWeight={600}
              fontFamily="Inter, system-ui, sans-serif"
              style={{ pointerEvents: 'none' }}
            >
              {element.text.length > 22 ? `${element.text.slice(0, 21)}…` : element.text}
            </text>
          ) : (
            <foreignObject
              x={0}
              y={element.type === 'server' ? 24 : element.type === 'database' ? 18 : 0}
              width={w}
              height={Math.max(
                16,
                h -
                  (element.type === 'server'
                    ? 24
                    : element.type === 'database'
                      ? 18
                      : element.type === 'client'
                        ? 18
                        : 0),
              )}
            >
              <div
                className={`w-full h-full px-2.5 py-1.5 flex flex-col justify-center select-none overflow-hidden ${alignClass}`}
                style={{ pointerEvents: 'none' }}
              >
                {element.text && (
                  <div
                    className={`font-semibold leading-tight whitespace-pre-wrap break-words w-full ${fontClass}`}
                    style={{
                      fontSize: `${element.fontSize}px`,
                      color: element.type === 'text' ? element.strokeColor : textColor,
                    }}
                  >
                    {element.text}
                  </div>
                )}
                {element.subtext && (
                  <div
                    className={`mt-0.5 leading-tight whitespace-pre-wrap break-words w-full ${fontClass}`}
                    style={{
                      fontSize: `${Math.max(10, element.fontSize - 2)}px`,
                      color: subtextColor,
                    }}
                  >
                    {element.subtext}
                  </div>
                )}
              </div>
            </foreignObject>
          ))}

        {/* Linked Note quick badge on non-note-card shapes */}
        {element.type !== 'note-card' && linkedNote && onOpenNote && (
          <g
            transform={`translate(${w - 18}, 6)`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onOpenNote(linkedNote.id);
            }}
            className="cursor-pointer"
          >
            <title>{`Open linked note: ${linkedNote.title}`}</title>
            <circle
              cx={6}
              cy={6}
              r={8}
              fill={pillBg}
              stroke="#6366f1"
              strokeWidth={1.5}
            />
            <path
              d="M 4 8 L 8 4 M 5.2 4 H 8 V 6.8"
              fill="none"
              stroke="#818cf8"
              strokeWidth={1.4}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        )}
      </g>
    );
  },
  (prev, next) => {
    if (
      prev.element !== next.element ||
      prev.theme !== next.theme ||
      prev.isSelected !== next.isSelected ||
      prev.isHovered !== next.isHovered ||
      prev.isEditingText !== next.isEditingText ||
      prev.lowDetail !== next.lowDetail ||
      prev.readOnly !== next.readOnly
    ) {
      return false;
    }
    if (prev.element.type === 'connector') {
      const sId = prev.element.startBinding?.elementId;
      const eId = prev.element.endBinding?.elementId;
      if (prev.elementsById && next.elementsById) {
        if (sId && prev.elementsById.get(sId) !== next.elementsById.get(sId)) return false;
        if (eId && prev.elementsById.get(eId) !== next.elementsById.get(eId)) return false;
        return true;
      }
      return prev.allElements === next.allElements;
    }
    if (prev.element.type === 'note-card' || prev.element.linkedNoteId) {
      return prev.notes === next.notes;
    }
    return true;
  },
);

ShapeRenderer.displayName = 'ShapeRenderer';
export default ShapeRenderer;
