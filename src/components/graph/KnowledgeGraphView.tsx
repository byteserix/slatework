import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Maximize2,
  Network,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { GraphEdge, GraphNode } from '../../types';
import { buildKnowledgeGraph, filterKnowledgeGraph } from '../../utils/links';

export interface KnowledgeGraphViewProps {
  onOpenNote: (noteId: string) => void;
  onOpenCanvas: (canvasId: string) => void;
}

interface SimNode extends GraphNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  pinned?: boolean;
}

interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

function getNodeRadius(node: GraphNode): number {
  if (node.kind === 'note') return 10 + Math.min(node.degree, 12) * 1.5;
  if (node.kind === 'canvas') return 12 + Math.min(node.degree, 10) * 1.2;
  return 6.5 + Math.min(node.degree, 8) * 0.9;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export const KnowledgeGraphView: React.FC<KnowledgeGraphViewProps> = ({
  onOpenNote,
  onOpenCanvas,
}) => {
  const {
    notes,
    canvases,
    theme,
    activeNoteId,
    activeCanvasId,
    setActiveNote,
    setActiveCanvas,
    setActiveTagFilter,
    showToast,
  } = useWorkspaceStore();

  const [showTags, setShowTags] = useState(true);
  const [showCanvases, setShowCanvases] = useState(true);
  const [hideOrphans, setHideOrphans] = useState(false);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [focusDepth, setFocusDepth] = useState<1 | 2>(1);
  const [focusNodeId, setFocusNodeId] = useState<string | null>(null);
  const [searchFilter, setSearchFilter] = useState('');
  const [repulsion, setRepulsion] = useState(4800);
  const [linkDistance, setLinkDistance] = useState(155);
  const [physicsOpen, setPhysicsOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [hoveredInfo, setHoveredInfo] = useState<GraphNode | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const simNodesRef = useRef<SimNode[]>([]);
  const simEdgesRef = useRef<GraphEdge[]>([]);
  const neighborMapRef = useRef<Map<string, Set<string>>>(new Map());
  const cameraRef = useRef<CameraState>({ x: 0, y: 0, zoom: 1 });
  const sizeRef = useRef<{ width: number; height: number; dpr: number }>({
    width: 800,
    height: 600,
    dpr: 1,
  });

  const alphaRef = useRef(1);
  const hoveredNodeIdRef = useRef<string | null>(null);
  const dragStateRef = useRef<
    | { mode: 'none' }
    | { mode: 'pan'; startX: number; startY: number; camX: number; camY: number; moved: boolean }
    | { mode: 'node'; nodeId: string; startX: number; startY: number; moved: boolean }
  >({ mode: 'none' });

  const paramsRef = useRef({
    repulsion,
    linkDistance,
    searchFilter,
    theme,
    activeNoteId,
    activeCanvasId,
  });
  paramsRef.current = {
    repulsion,
    linkDistance,
    searchFilter,
    theme,
    activeNoteId,
    activeCanvasId,
  };

  const rawGraph = useMemo(
    () => buildKnowledgeGraph(notes, canvases, showTags, showCanvases),
    [notes, canvases, showTags, showCanvases],
  );

  const availableTags = useMemo(() => {
    const s = new Set<string>();
    for (const n of notes) {
      for (const t of n.tags) s.add(t);
    }
    return Array.from(s).sort().slice(0, 18);
  }, [notes]);

  const graph = useMemo(
    () =>
      filterKnowledgeGraph(rawGraph, {
        hideOrphans,
        includeNotes: true,
        includeCanvases: showCanvases,
        includeTags: showTags,
        selectedTags: selectedTags.length > 0 ? selectedTags : undefined,
        focusNodeId,
        focusDepth,
      }),
    [rawGraph, hideOrphans, showCanvases, showTags, selectedTags, focusNodeId, focusDepth],
  );

  const matchedNodes = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    if (!q) return [];
    return graph.nodes.filter((n) => n.label.toLowerCase().includes(q));
  }, [graph.nodes, searchFilter]);

  const focusFirstMatch = () => {
    if (matchedNodes.length === 0) return;
    const target = simNodesRef.current.find((n) => n.id === matchedNodes[0].id);
    if (!target) return;
    cameraRef.current = { x: -target.x, y: -target.y, zoom: 1.25 };
    alphaRef.current = Math.max(alphaRef.current, 0.12);
    setFocusNodeId(target.id);
  };

  // Sync graph data into physics simulation while preserving existing coordinates
  useEffect(() => {
    const prevById = new Map(simNodesRef.current.map((n) => [n.id, n]));
    const total = Math.max(graph.nodes.length, 1);

    const nextNodes: SimNode[] = graph.nodes.map((node, idx) => {
      const existing = prevById.get(node.id);
      if (existing) {
        return {
          ...node,
          x: existing.x,
          y: existing.y,
          vx: existing.vx,
          vy: existing.vy,
        };
      }
      const angle = idx * 2.3999632; // golden angle
      const radius = 55 + Math.sqrt(idx + 1) * 38;
      return {
        ...node,
        x: Math.cos(angle) * radius + (total > 1 ? 0 : 0),
        y: Math.sin(angle) * radius,
        vx: 0,
        vy: 0,
      };
    });

    const neighbors = new Map<string, Set<string>>();
    for (const n of nextNodes) {
      neighbors.set(n.id, new Set());
    }
    for (const e of graph.edges) {
      neighbors.get(e.source)?.add(e.target);
      neighbors.get(e.target)?.add(e.source);
    }

    simNodesRef.current = nextNodes;
    simEdgesRef.current = graph.edges;
    neighborMapRef.current = neighbors;
    alphaRef.current = 1;
  }, [graph]);

  const zoomFit = useCallback(() => {
    const nodes = simNodesRef.current;
    const { width, height } = sizeRef.current;
    if (nodes.length === 0 || width === 0 || height === 0) {
      cameraRef.current = { x: 0, y: 0, zoom: 1 };
      return;
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const n of nodes) {
      const r = getNodeRadius(n) + 24;
      minX = Math.min(minX, n.x - r);
      maxX = Math.max(maxX, n.x + r);
      minY = Math.min(minY, n.y - r);
      maxY = Math.max(maxY, n.y + r);
    }

    const boxW = Math.max(120, maxX - minX);
    const boxH = Math.max(120, maxY - minY);
    const zoom = Math.max(0.25, Math.min(1.6, Math.min((width - 80) / boxW, (height - 80) / boxH)));
    cameraRef.current = {
      x: (minX + maxX) / 2,
      y: (minY + maxY) / 2,
      zoom,
    };
  }, []);

  const reheatLayout = useCallback(() => {
    const nodes = simNodesRef.current;
    nodes.forEach((n, idx) => {
      const angle = idx * 2.3999632 + Math.random() * 0.35;
      const radius = 50 + Math.sqrt(idx + 1) * 42;
      n.x = Math.cos(angle) * radius;
      n.y = Math.sin(angle) * radius;
      n.vx = 0;
      n.vy = 0;
    });
    alphaRef.current = 1;
    cameraRef.current = { x: 0, y: 0, zoom: 1 };
  }, []);

  // Re-heat gently when physics sliders change
  useEffect(() => {
    alphaRef.current = Math.max(alphaRef.current, 0.55);
  }, [repulsion, linkDistance]);

  // ResizeObserver for crisp Retina DPR scaling
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const width = Math.max(1, Math.floor(rect.width));
      const height = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      sizeRef.current = { width, height, dpr };
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  // Main requestAnimationFrame simulation & render loop
  useEffect(() => {
    let rafId = 0;

    const stepAndDraw = () => {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) {
        const nodes = simNodesRef.current;
        const edges = simEdgesRef.current;
        const nodeMap = new Map(nodes.map((n) => [n.id, n]));
        const { repulsion: repForce, linkDistance: targetDist, searchFilter: query, theme: curTheme, activeNoteId: curNoteId, activeCanvasId: curCanvasId } =
          paramsRef.current;

        // Physics tick
        const alpha = alphaRef.current;
        if (alpha > 0.008 || dragStateRef.current.mode === 'node') {
          const effectiveAlpha = Math.max(alpha, dragStateRef.current.mode === 'node' ? 0.12 : 0);

          // Repulsion (pairwise)
          for (let i = 0; i < nodes.length; i++) {
            const a = nodes[i];
            for (let j = i + 1; j < nodes.length; j++) {
              const b = nodes[j];
              let dx = b.x - a.x;
              let dy = b.y - a.y;
              let distSq = dx * dx + dy * dy;
              if (distSq < 1) {
                dx = (Math.random() - 0.5) * 2;
                dy = (Math.random() - 0.5) * 2;
                distSq = 4;
              }
              const dist = Math.sqrt(distSq);
              const force = (repForce * effectiveAlpha) / (distSq + 180);
              const fx = (dx / dist) * force;
              const fy = (dy / dist) * force;
              if (!a.pinned) {
                a.vx -= fx;
                a.vy -= fy;
              }
              if (!b.pinned) {
                b.vx += fx;
                b.vy += fy;
              }
            }
          }

          // Spring attraction along edges
          const kSpring = 0.045 * effectiveAlpha;
          for (const edge of edges) {
            const s = nodeMap.get(edge.source);
            const t = nodeMap.get(edge.target);
            if (!s || !t) continue;
            const dx = t.x - s.x;
            const dy = t.y - s.y;
            const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
            const desired = edge.kind === 'tag' ? targetDist * 0.85 : targetDist;
            const displacement = dist - desired;
            const force = displacement * kSpring;
            const fx = (dx / dist) * force;
            const fy = (dy / dist) * force;
            if (!s.pinned) {
              s.vx += fx;
              s.vy += fy;
            }
            if (!t.pinned) {
              t.vx -= fx;
              t.vy -= fy;
            }
          }

          // Center gravity & velocity integration
          const gravity = 0.014 * effectiveAlpha;
          for (const n of nodes) {
            if (n.pinned) {
              n.vx = 0;
              n.vy = 0;
              continue;
            }
            n.vx -= n.x * gravity;
            n.vy -= n.y * gravity;
            n.vx *= 0.85;
            n.vy *= 0.85;

            const speed = Math.sqrt(n.vx * n.vx + n.vy * n.vy);
            if (speed > 24) {
              n.vx = (n.vx / speed) * 24;
              n.vy = (n.vy / speed) * 24;
            }
            n.x += n.vx;
            n.y += n.vy;
          }

          alphaRef.current = Math.max(0.004, alpha * 0.988);
        }

        // Render
        const { width, height, dpr } = sizeRef.current;
        const cam = cameraRef.current;
        const isDark = curTheme === 'dark';

        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);

        // Subtle radial background glow
        const bgGrad = ctx.createRadialGradient(
          width / 2,
          height / 2,
          20,
          width / 2,
          height / 2,
          Math.max(width, height) * 0.7,
        );
        if (isDark) {
          bgGrad.addColorStop(0, '#141a26');
          bgGrad.addColorStop(1, '#0d1017');
        } else {
          bgGrad.addColorStop(0, '#ffffff');
          bgGrad.addColorStop(1, '#f1f5f9');
        }
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, width, height);

        // World transform
        ctx.translate(width / 2, height / 2);
        ctx.scale(cam.zoom, cam.zoom);
        ctx.translate(-cam.x, -cam.y);

        const hoveredId = hoveredNodeIdRef.current;
        const hoveredNeighbors = hoveredId ? neighborMapRef.current.get(hoveredId) : null;
        const qLower = query.trim().toLowerCase();

        const isNodeMatched = (n: SimNode) =>
          !qLower || n.label.toLowerCase().includes(qLower);

        const isNodeHighlighted = (n: SimNode) => {
          if (hoveredId) {
            return n.id === hoveredId || Boolean(hoveredNeighbors?.has(n.id));
          }
          if (qLower) {
            return isNodeMatched(n);
          }
          return true;
        };

        // Draw edges
        for (const edge of edges) {
          const s = nodeMap.get(edge.source);
          const t = nodeMap.get(edge.target);
          if (!s || !t) continue;

          const connectedToHover =
            hoveredId !== null && (edge.source === hoveredId || edge.target === hoveredId);
          const searchDimmed =
            hoveredId === null && qLower && !isNodeMatched(s) && !isNodeMatched(t);
          const dimmed = (hoveredId !== null && !connectedToHover) || searchDimmed;

          ctx.save();
          ctx.globalAlpha = dimmed ? 0.1 : connectedToHover ? 0.95 : 0.45;
          ctx.lineWidth = (connectedToHover ? 2.2 : 1.2) / Math.max(cam.zoom, 0.6);

          if (edge.kind === 'embed' || edge.kind === 'canvas-link') {
            ctx.strokeStyle = isDark ? '#2dd4bf' : '#0d9488';
            if (edge.kind === 'embed') {
              ctx.setLineDash([5, 4]);
            }
          } else if (edge.kind === 'tag') {
            ctx.strokeStyle = isDark ? 'rgba(245, 158, 11, 0.55)' : 'rgba(217, 119, 6, 0.55)';
          } else {
            ctx.strokeStyle = connectedToHover
              ? '#818cf8'
              : isDark
                ? '#64748b'
                : '#94a3b8';
          }

          ctx.beginPath();
          ctx.moveTo(s.x, s.y);
          ctx.lineTo(t.x, t.y);
          ctx.stroke();
          ctx.restore();
        }

        // Draw nodes
        for (const node of nodes) {
          const highlighted = isNodeHighlighted(node);
          const isHovered = node.id === hoveredId;
          const isActiveDoc =
            (node.kind === 'note' && node.refId === curNoteId) ||
            (node.kind === 'canvas' && node.refId === curCanvasId);
          const r = getNodeRadius(node);

          ctx.save();
          ctx.globalAlpha = highlighted ? 1 : 0.18;

          if (isHovered || isActiveDoc) {
            ctx.shadowColor =
              node.kind === 'canvas'
                ? 'rgba(20, 184, 166, 0.6)'
                : node.kind === 'tag'
                  ? 'rgba(245, 158, 11, 0.55)'
                  : 'rgba(99, 102, 241, 0.65)';
            ctx.shadowBlur = isHovered ? 18 : 12;
          }

          if (node.kind === 'note') {
            ctx.beginPath();
            ctx.arc(node.x, node.y, r, 0, Math.PI * 2);
            ctx.fillStyle = isDark ? '#6366f1' : '#4f46e5';
            ctx.fill();
            ctx.lineWidth = isHovered || isActiveDoc ? 2.5 : 1.5;
            ctx.strokeStyle = isHovered
              ? '#ffffff'
              : isActiveDoc
                ? '#c7d2fe'
                : isDark
                  ? '#a5b4fc'
                  : '#312e81';
            ctx.stroke();
          } else if (node.kind === 'canvas') {
            const size = r * 1.85;
            drawRoundedRect(ctx, node.x - size / 2, node.y - size / 2, size, size, 5);
            ctx.fillStyle = isDark ? '#14b8a6' : '#0d9488';
            ctx.fill();
            ctx.lineWidth = isHovered || isActiveDoc ? 2.5 : 1.5;
            ctx.strokeStyle = isHovered
              ? '#ffffff'
              : isActiveDoc
                ? '#99f6e4'
                : isDark
                  ? '#5eead4'
                  : '#115e59';
            ctx.stroke();

            // Subtle inner node glyph to distinguish canvas badges
            ctx.shadowBlur = 0;
            ctx.strokeStyle = 'rgba(255,255,255,0.75)';
            ctx.lineWidth = 1.2;
            ctx.strokeRect(node.x - size * 0.22, node.y - size * 0.22, size * 0.44, size * 0.44);
          } else {
            // Tag node (amber pill/circle)
            ctx.beginPath();
            ctx.arc(node.x, node.y, r, 0, Math.PI * 2);
            ctx.fillStyle = isDark ? '#f59e0b' : '#d97706';
            ctx.fill();
            ctx.lineWidth = isHovered ? 2 : 1.2;
            ctx.strokeStyle = isHovered ? '#ffffff' : isDark ? '#fde68a' : '#78350f';
            ctx.stroke();
          }

          // Label
          const showLabel = cam.zoom > 0.52 || isHovered || Boolean(qLower && isNodeMatched(node));
          if (showLabel) {
            ctx.shadowBlur = 0;
            const fontSize = Math.max(10, Math.min(13, 11.5 / Math.pow(cam.zoom, 0.25)));
            ctx.font = `${isHovered || isActiveDoc ? '600' : '500'} ${fontSize}px Inter, system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            const labelY = node.y + r + 5;
            const textWidth = ctx.measureText(node.label).width;

            // Subtle label backdrop for legibility
            ctx.fillStyle = isDark ? 'rgba(13, 16, 23, 0.72)' : 'rgba(255, 255, 255, 0.82)';
            drawRoundedRect(
              ctx,
              node.x - textWidth / 2 - 4,
              labelY - 1,
              textWidth + 8,
              fontSize + 4,
              4,
            );
            ctx.fill();

            ctx.fillStyle = isDark ? '#e2e8f0' : '#1e293b';
            ctx.fillText(node.label, node.x, labelY + 1);
          }

          ctx.restore();
        }

        ctx.restore();
      }

      rafId = requestAnimationFrame(stepAndDraw);
    };

    rafId = requestAnimationFrame(stepAndDraw);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const screenToWorld = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const { width, height } = sizeRef.current;
    const cam = cameraRef.current;
    return {
      x: (sx - width / 2) / cam.zoom + cam.x,
      y: (sy - height / 2) / cam.zoom + cam.y,
    };
  };

  const hitTestNode = (wx: number, wy: number): SimNode | null => {
    const nodes = simNodesRef.current;
    for (let i = nodes.length - 1; i >= 0; i--) {
      const n = nodes[i];
      const r = getNodeRadius(n) + 4 / Math.max(cameraRef.current.zoom, 0.5);
      const dx = wx - n.x;
      const dy = wy - n.y;
      if (dx * dx + dy * dy <= r * r) {
        return n;
      }
    }
    return null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const { x: wx, y: wy } = screenToWorld(e.clientX, e.clientY);
    const hit = hitTestNode(wx, wy);
    if (hit) {
      hit.pinned = true;
      dragStateRef.current = {
        mode: 'node',
        nodeId: hit.id,
        startX: e.clientX,
        startY: e.clientY,
        moved: false,
      };
      alphaRef.current = Math.max(alphaRef.current, 0.35);
    } else {
      dragStateRef.current = {
        mode: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        camX: cameraRef.current.x,
        camY: cameraRef.current.y,
        moved: false,
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragStateRef.current;
    if (drag.mode === 'node') {
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (Math.hypot(dx, dy) > 4) drag.moved = true;
      const { x: wx, y: wy } = screenToWorld(e.clientX, e.clientY);
      const target = simNodesRef.current.find((n) => n.id === drag.nodeId);
      if (target) {
        target.x = wx;
        target.y = wy;
        target.vx = 0;
        target.vy = 0;
      }
      alphaRef.current = Math.max(alphaRef.current, 0.25);
      return;
    }

    if (drag.mode === 'pan') {
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (Math.hypot(dx, dy) > 4) drag.moved = true;
      cameraRef.current = {
        ...cameraRef.current,
        x: drag.camX - dx / cameraRef.current.zoom,
        y: drag.camY - dy / cameraRef.current.zoom,
      };
      return;
    }

    // Hover hit test
    const { x: wx, y: wy } = screenToWorld(e.clientX, e.clientY);
    const hit = hitTestNode(wx, wy);
    const nextHoverId = hit?.id ?? null;
    if (nextHoverId !== hoveredNodeIdRef.current) {
      hoveredNodeIdRef.current = nextHoverId;
      setHoveredInfo(hit ? { ...hit } : null);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragStateRef.current;
    if (drag.mode === 'node') {
      const target = simNodesRef.current.find((n) => n.id === drag.nodeId);
      if (target) {
        target.pinned = false;
        if (!drag.moved) {
          if (target.kind === 'note') {
            setActiveNote(target.refId);
            onOpenNote(target.refId);
          } else if (target.kind === 'canvas') {
            setActiveCanvas(target.refId);
            onOpenCanvas(target.refId);
          } else if (target.kind === 'tag') {
            setActiveTagFilter(target.refId);
            setSearchFilter(`#${target.refId}`);
            showToast(`Etiket filtrelendi: #${target.refId}`);
          }
        }
      }
    }
    dragStateRef.current = { mode: 'none' };
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if not captured
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const { width, height } = sizeRef.current;
    const cam = cameraRef.current;

    const worldBeforeX = (sx - width / 2) / cam.zoom + cam.x;
    const worldBeforeY = (sy - height / 2) / cam.zoom + cam.y;

    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const nextZoom = Math.max(0.2, Math.min(3.5, cam.zoom * factor));

    cameraRef.current = {
      zoom: nextZoom,
      x: worldBeforeX - (sx - width / 2) / nextZoom,
      y: worldBeforeY - (sy - height / 2) / nextZoom,
    };
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden bg-[var(--bg-app)] select-none"
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          if (dragStateRef.current.mode === 'none') {
            hoveredNodeIdRef.current = null;
            setHoveredInfo(null);
          }
        }}
        onWheel={handleWheel}
        className={`block w-full h-full touch-none ${
          hoveredInfo ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'
        }`}
      />

      {/* Top-Left Compact Floating Pill Bar */}
      <div className="absolute top-3.5 left-3.5 z-20 flex flex-col gap-2 max-w-[calc(100%-28px)]">
        <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)]/92 backdrop-blur-md shadow-[var(--shadow-lg)]">
          <div className="flex items-center gap-1.5 pl-1 pr-2 text-xs font-medium text-[var(--text-primary)] shrink-0">
            <Network className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>Graph</span>
            <span className="text-[10px] text-[var(--text-muted)] font-normal hidden sm:inline">
              · {graph.nodes.length} nodes · {graph.edges.length} links
            </span>
          </div>

          <div className="relative w-44 sm:w-52">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Highlight node or #tag..."
              className="w-full bg-[var(--bg-app)] border border-[var(--border)] focus:border-[var(--accent)] rounded-xl pl-8 pr-6 py-1 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
            />
            {searchFilter && (
              <button
                type="button"
                onClick={() => setSearchFilter('')}
                aria-label="Clear filter"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {searchFilter && (
            <span className="hidden md:inline-flex items-center gap-1 text-[10px] font-mono text-[var(--text-muted)] shrink-0">
              <span>{matchedNodes.length} match</span>
              {matchedNodes.length > 0 && (
                <button
                  type="button"
                  onClick={focusFirstMatch}
                  className="rounded px-1.5 py-0.5 bg-[var(--accent-soft)] text-[var(--accent-hover)] hover:underline cursor-pointer"
                >
                  Focus
                </button>
              )}
            </span>
          )}
          <button
            type="button"
            onClick={() => setFiltersOpen((o) => !o)}
            title="Filters & Physics"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
              filtersOpen
                ? 'bg-[var(--accent-soft)] text-[var(--accent-hover)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Filters</span>
          </button>

          <button
            type="button"
            onClick={reheatLayout}
            title="Re-layout graph"
            aria-label="Re-layout graph"
            className="p-1.5 rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={zoomFit}
            title="Fit graph to view"
            aria-label="Fit graph to view"
            className="p-1.5 rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Collapsible Filters & Physics Popover */}
        {filtersOpen && (
          <div className="w-72 rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)]/95 backdrop-blur-md shadow-[var(--shadow-lg)] p-3.5 space-y-3">
            <div className="space-y-2 text-xs">
              <label className="flex items-center gap-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={showTags}
                  onChange={(e) => setShowTags(e.target.checked)}
                  className="accent-[var(--amber)] rounded cursor-pointer"
                />
                <span>Show Tags (#tag)</span>
              </label>
              <label className="flex items-center gap-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={showCanvases}
                  onChange={(e) => setShowCanvases(e.target.checked)}
                  className="accent-[var(--teal)] rounded cursor-pointer"
                />
                <span>Show Canvases</span>
              </label>
              <label className="flex items-center gap-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={hideOrphans}
                  onChange={(e) => setHideOrphans(e.target.checked)}
                  className="accent-[var(--accent)] rounded cursor-pointer"
                />
                <span>Hide Orphan Nodes</span>
              </label>
            </div>

            {availableTags.length > 0 && (
              <div className="border-t border-[var(--border-subtle)] pt-2.5">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                    Filter by Tag
                  </span>
                  {selectedTags.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedTags([])}
                      className="text-[10px] text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1">
                  {availableTags.map((tag) => {
                    const active = selectedTags.includes(tag);
                    return (
                      <button
                        key={`gf-tag-${tag}`}
                        type="button"
                        onClick={() =>
                          setSelectedTags((prev) =>
                            prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
                          )
                        }
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-mono border cursor-pointer ${
                          active
                            ? 'border-amber-500/60 bg-amber-500/20 text-amber-200'
                            : 'border-[var(--border)] bg-[var(--bg-app)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        #{tag}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="border-t border-[var(--border-subtle)] pt-2.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[var(--text-secondary)] font-medium">Neighborhood Focus</span>
                <div className="flex items-center gap-1">
                  {([1, 2] as const).map((d) => (
                    <button
                      key={`hop-${d}`}
                      type="button"
                      onClick={() => setFocusDepth(d)}
                      className={`rounded px-1.5 py-0.5 text-[10px] font-mono cursor-pointer ${
                        focusDepth === d
                          ? 'bg-[var(--accent)] text-white'
                          : 'bg-[var(--bg-app)] text-[var(--text-muted)]'
                      }`}
                    >
                      {d}-hop
                    </button>
                  ))}
                </div>
              </div>
              <div className="mt-1.5 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setFocusNodeId(
                      focusNodeId ? null : activeNoteId ? `note:${activeNoteId}` : null,
                    )
                  }
                  className={`flex-1 rounded-lg border px-2 py-1 text-[10px] font-medium cursor-pointer ${
                    focusNodeId
                      ? 'border-indigo-500/60 bg-indigo-500/20 text-indigo-200'
                      : 'border-[var(--border)] bg-[var(--bg-app)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {focusNodeId ? 'Clear Focus' : 'Focus Active Note'}
                </button>
              </div>
            </div>

            <div className="border-t border-[var(--border-subtle)] pt-2.5">
              <button
                type="button"
                onClick={() => setPhysicsOpen((o) => !o)}
                className="w-full flex items-center justify-between text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--accent)]" />
                  Physics
                </span>
                {physicsOpen ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              {physicsOpen && (
                <div className="mt-2.5 space-y-2.5 text-[11px]">
                  <div>
                    <div className="flex justify-between text-[var(--text-secondary)] mb-1">
                      <span>Repulsion</span>
                      <span className="font-mono-code text-[var(--text-muted)]">{repulsion}</span>
                    </div>
                    <input
                      type="range"
                      min={800}
                      max={6500}
                      step={100}
                      value={repulsion}
                      onChange={(e) => setRepulsion(Number(e.target.value))}
                      className="w-full accent-[var(--accent)] cursor-pointer"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-[var(--text-secondary)] mb-1">
                      <span>Link Distance</span>
                      <span className="font-mono-code text-[var(--text-muted)]">{linkDistance}px</span>
                    </div>
                    <input
                      type="range"
                      min={55}
                      max={240}
                      step={5}
                      value={linkDistance}
                      onChange={(e) => setLinkDistance(Number(e.target.value))}
                      className="w-full accent-[var(--accent)] cursor-pointer"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Hovered Node Tooltip */}
      {hoveredInfo && (
        <div className="absolute top-3.5 right-3.5 z-20 px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)]/95 backdrop-blur-md shadow-[var(--shadow-sm)] text-xs pointer-events-none">
          <div className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
            <span
              className={`w-2.5 h-2.5 inline-block ${
                hoveredInfo.kind === 'canvas'
                  ? 'rounded-[3px] bg-[var(--teal)]'
                  : hoveredInfo.kind === 'tag'
                    ? 'rounded-full bg-[var(--amber)]'
                    : 'rounded-full bg-[var(--accent)]'
              }`}
            />
            <span>{hoveredInfo.label}</span>
          </div>
          <div className="text-[11px] text-[var(--text-muted)] mt-0.5">
            {hoveredInfo.kind === 'note'
              ? 'Note · Click to open'
              : hoveredInfo.kind === 'canvas'
                ? 'Canvas · Click to open'
                : 'Tag · Click to filter'}{' '}
            ({hoveredInfo.degree} {hoveredInfo.degree === 1 ? 'link' : 'links'})
          </div>
        </div>
      )}

      {/* Bottom-Left Legend */}
      <div className="absolute bottom-3.5 left-3.5 z-20 flex items-center gap-3.5 px-3.5 py-2 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)]/90 backdrop-blur-md shadow-[var(--shadow-sm)] text-[11px] text-[var(--text-secondary)]">
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#6366f1] border border-[#a5b4fc]" />
          <span>Note</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-[3px] bg-[#14b8a6] border border-[#5eead4]" />
          <span>Canvas</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-[#f59e0b] border border-[#fde68a]" />
          <span>Tag</span>
        </div>
      </div>
    </div>
  );
};
