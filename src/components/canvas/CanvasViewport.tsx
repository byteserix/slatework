import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Circle,
  Diamond,
  Eraser,
  FileText,
  Frame,
  Hand,
  Map as MapIcon,
  Maximize2,
  Minus,
  MousePointer,
  Pen,
  Plus,
  SlidersHorizontal,
  Square,
  StickyNote,
  Type,
  X,
} from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import {
  CanvasElement,
  CanvasViewportState,
  ElementBinding,
  PortSide,
  RemotePeer,
  RenderStyle,
  ShapeType,
  ToolType,
} from '../../types';
import {
  boundsIntersect,
  computeConnectorEndpoints,
  computeCurvedPath,
  computeOrthogonalPath,
  computeWaypointConnectorPath,
  getElementBounds,
  getNearestPort,
  getPortPosition,
  hitTestElement,
  Point,
} from '../../utils/geometry';
import {
  buildSpatialGrid,
  cullElementsForViewport,
  hitTestWithSpatialGrid,
} from '../../utils/spatial';
import { ShapeRenderer } from './ShapeRenderer';

export interface CanvasViewportProps {
  canvasId?: string;
  readOnly?: boolean;
  compact?: boolean;
  onOpenNote?: (noteId: string) => void;
  remotePeers?: RemotePeer[];
  onCursorMove?: (pt: { x: number; y: number }) => void;
  onStartPresentation?: () => void;
}

type HandleDir = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

interface AlignGuide {
  axis: 'x' | 'y';
  pos: number;
}

interface InteractionState {
  mode:
    | 'pan'
    | 'marquee'
    | 'move'
    | 'resize'
    | 'rotate'
    | 'create-shape'
    | 'create-freepath'
    | 'create-connector'
    | 'drag-conn-endpoint'
    | 'drag-waypoint'
    | 'erase';
  startClient: Point;
  startWorld: Point;
  startViewport: CanvasViewportState;
  initialElements?: Record<string, CanvasElement>;
  resizeDir?: HandleDir;
  targetId?: string;
  connEnd?: 'start' | 'end';
  waypointIndex?: number;
  startBinding?: ElementBinding | null;
  endBinding?: ElementBinding | null;
  draftPoints?: Point[];
  createTool?: ToolType;
  erasedIds?: Set<string>;
}

const TOOL_ITEMS: Array<{
  id: ToolType;
  label: string;
  hotkey: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'select', label: 'Select', hotkey: 'V', icon: MousePointer },
  { id: 'hand', label: 'Pan', hotkey: 'H', icon: Hand },
  { id: 'rect', label: 'Rectangle', hotkey: 'R', icon: Square },
  { id: 'diamond', label: 'Diamond', hotkey: 'D', icon: Diamond },
  { id: 'ellipse', label: 'Ellipse', hotkey: 'O', icon: Circle },
  { id: 'connector', label: 'Connector', hotkey: 'A', icon: ArrowRight },
  { id: 'line', label: 'Line', hotkey: 'L', icon: Minus },
  { id: 'freepath', label: 'Pen', hotkey: 'P', icon: Pen },
  { id: 'text', label: 'Text', hotkey: 'T', icon: Type },
  { id: 'sticky', label: 'Sticky Note', hotkey: 'S', icon: StickyNote },
  { id: 'frame', label: 'Frame', hotkey: 'F', icon: Frame },
  { id: 'note-card', label: 'Note Card', hotkey: 'N', icon: FileText },
  { id: 'eraser', label: 'Eraser', hotkey: 'E', icon: Eraser },
];

const HOTKEY_MAP: Record<string, ToolType> = {
  v: 'select',
  h: 'hand',
  r: 'rect',
  d: 'diamond',
  o: 'ellipse',
  a: 'connector',
  l: 'line',
  p: 'freepath',
  t: 'text',
  s: 'sticky',
  f: 'frame',
  n: 'note-card',
  e: 'eraser',
};

const uid = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function snapValue(val: number, gridSize: number, enabled: boolean): number {
  if (!enabled || gridSize <= 0) return val;
  return Math.round(val / gridSize) * gridSize;
}

function makeDefaultElement(
  type: ShapeType,
  x: number,
  y: number,
  width: number,
  height: number,
  renderStyle: RenderStyle,
  theme: 'dark' | 'light',
): CanvasElement {
  const isSketch = renderStyle === 'sketch';
  const baseStroke = theme === 'dark' ? '#94a3b8' : '#334155';

  let strokeColor = baseStroke;
  let fillColor = 'rgba(99, 102, 241, 0.14)';
  let fillStyle: CanvasElement['fillStyle'] = isSketch ? 'hachure' : 'solid';
  let text = '';
  let subtext: string | undefined;
  let strokeDash: CanvasElement['strokeDash'] = 'solid';

  if (type === 'sticky') {
    strokeColor = '#f59e0b';
    fillColor = 'rgba(251, 191, 36, 0.25)';
    text = 'New idea...';
  } else if (type === 'frame') {
    strokeColor = '#64748b';
    fillColor = 'rgba(99, 102, 241, 0.04)';
    fillStyle = 'solid';
    strokeDash = 'dashed';
    text = 'New Frame';
  } else if (type === 'note-card') {
    strokeColor = '#6366f1';
    fillColor = 'rgba(99, 102, 241, 0.12)';
    fillStyle = 'solid';
    text = 'Note Card';
  } else if (type === 'text') {
    strokeColor = theme === 'dark' ? '#eef2ff' : '#111827';
    fillColor = 'transparent';
    fillStyle = 'none';
    text = 'Text';
  } else if (type === 'diamond') {
    strokeColor = '#38bdf8';
    fillColor = 'rgba(56, 189, 248, 0.16)';
  } else if (type === 'ellipse') {
    strokeColor = '#34d399';
    fillColor = 'rgba(52, 211, 153, 0.16)';
  } else if (type === 'rect') {
    strokeColor = '#818cf8';
    fillColor = 'rgba(129, 140, 248, 0.15)';
  }

  return {
    id: uid('el'),
    type,
    x,
    y,
    width,
    height,
    text,
    subtext,
    renderStyle,
    roughness: isSketch ? 1.6 : 0,
    seed: Math.floor(Math.random() * 100000) + 1,
    strokeColor,
    fillColor,
    fillStyle,
    strokeWidth: 2,
    strokeDash,
    opacity: 1,
    borderRadius: type === 'rounded-rect' ? 12 : 0,
    fontFamily: isSketch && type !== 'note-card' ? 'sketch' : 'sans',
    fontSize: isSketch ? 18 : 14,
    textAlign: type === 'frame' || type === 'text' || type === 'note-card' ? 'left' : 'center',
  };
}

export const CanvasViewport: React.FC<CanvasViewportProps> = ({
  canvasId,
  readOnly = false,
  compact = false,
  onOpenNote,
  remotePeers,
  onCursorMove,
  onStartPresentation,
}) => {
  const theme = useWorkspaceStore((s) => s.theme);
  const canvases = useWorkspaceStore((s) => s.canvases);
  const activeCanvasId = useWorkspaceStore((s) => s.activeCanvasId);
  const notes = useWorkspaceStore((s) => s.notes);
  const activeTool = useWorkspaceStore((s) => s.activeTool);
  const selectedIds = useWorkspaceStore((s) => s.selectedIds);
  const rightSidebarOpen = useWorkspaceStore((s) => s.rightSidebarOpen);

  const setActiveTool = useWorkspaceStore((s) => s.setActiveTool);
  const toggleRightSidebar = useWorkspaceStore((s) => s.toggleRightSidebar);
  const setSelectedIds = useWorkspaceStore((s) => s.setSelectedIds);
  const addElement = useWorkspaceStore((s) => s.addElement);
  const updateElements = useWorkspaceStore((s) => s.updateElements);
  const deleteElements = useWorkspaceStore((s) => s.deleteElements);
  const duplicateSelected = useWorkspaceStore((s) => s.duplicateSelected);
  const copySelected = useWorkspaceStore((s) => s.copySelected);
  const pasteClipboard = useWorkspaceStore((s) => s.pasteClipboard);
  const bringToFront = useWorkspaceStore((s) => s.bringToFront);
  const sendToBack = useWorkspaceStore((s) => s.sendToBack);
  const groupSelected = useWorkspaceStore((s) => s.groupSelected);
  const ungroupSelected = useWorkspaceStore((s) => s.ungroupSelected);
  const toggleLockSelected = useWorkspaceStore((s) => s.toggleLockSelected);
  const applyAutoLayout = useWorkspaceStore((s) => s.applyAutoLayout);
  const showToast = useWorkspaceStore((s) => s.showToast);
  const undo = useWorkspaceStore((s) => s.undo);
  const redo = useWorkspaceStore((s) => s.redo);
  const setViewport = useWorkspaceStore((s) => s.setViewport);

  const canvas = useMemo(
    () => canvases.find((c) => c.id === (canvasId || activeCanvasId)) || canvases[0],
    [canvases, canvasId, activeCanvasId],
  );

  const containerRef = useRef<HTMLDivElement>(null);
  const [containerSize, setContainerSize] = useState({ width: 800, height: 600 });
  const [localVp, setLocalVp] = useState<CanvasViewportState>({ x: 40, y: 40, zoom: 0.8 });

  const vp = readOnly ? localVp : canvas?.viewport || { x: 80, y: 60, zoom: 1 };

  const [spacePressed, setSpacePressed] = useState(false);
  const [showMinimap, setShowMinimap] = useState(true);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    worldPt: Point;
    targetId: string | null;
  } | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const lastCursorSentRef = useRef(0);
  const touchPointersRef = useRef<Map<number, Point>>(new Map());
  const pinchStateRef = useRef<{ dist: number; mid: Point; vp: CanvasViewportState } | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [hoveredPort, setHoveredPort] = useState<{ elementId: string; port: PortSide } | null>(null);
  const [marquee, setMarquee] = useState<{ start: Point; end: Point } | null>(null);
  const [draftElement, setDraftElement] = useState<CanvasElement | null>(null);
  const [dragOverrides, setDragOverrides] = useState<Record<string, Partial<CanvasElement>>>({});
  const marqueeRef = useRef<{ start: Point; end: Point } | null>(null);
  const draftElementRef = useRef<CanvasElement | null>(null);
  const dragOverridesRef = useRef<Record<string, Partial<CanvasElement>>>({});

  const updateMarquee = useCallback(
    (
      next:
        | { start: Point; end: Point }
        | null
        | ((prev: { start: Point; end: Point } | null) => { start: Point; end: Point } | null),
    ) => {
      const val = typeof next === 'function' ? next(marqueeRef.current) : next;
      marqueeRef.current = val;
      setMarquee(val);
    },
    [],
  );

  const updateDraftElement = useCallback(
    (
      next:
        | CanvasElement
        | null
        | ((prev: CanvasElement | null) => CanvasElement | null),
    ) => {
      const val = typeof next === 'function' ? next(draftElementRef.current) : next;
      draftElementRef.current = val;
      setDraftElement(val);
    },
    [],
  );

  const updateDragOverrides = useCallback(
    (
      next:
        | Record<string, Partial<CanvasElement>>
        | ((
            prev: Record<string, Partial<CanvasElement>>,
          ) => Record<string, Partial<CanvasElement>>),
    ) => {
      const val = typeof next === 'function' ? next(dragOverridesRef.current) : next;
      dragOverridesRef.current = val;
      setDragOverrides(val);
    },
    [],
  );
  const [alignGuides, setAlignGuides] = useState<AlignGuide[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const editTextareaRef = useRef<HTMLTextAreaElement>(null);

  const interactionRef = useRef<InteractionState | null>(null);
  const patternId = useMemo(() => `grid-${uid('pat')}`, []);

  // Measure container size for auto-fit & wheel zoom
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setContainerSize({ width: rect.width, height: rect.height });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Compute merged elements (store elements + live drag overrides)
  const displayElements = useMemo(() => {
    if (!canvas) return [];
    if (Object.keys(dragOverrides).length === 0) return canvas.elements;
    return canvas.elements.map((el) => {
      const patch = dragOverrides[el.id];
      return patch ? { ...el, ...patch } : el;
    });
  }, [canvas, dragOverrides]);

  // Viewport culling & O(1) element map for large diagrams
  const cullResult = useMemo(
    () =>
      cullElementsForViewport(
        displayElements,
        vp,
        containerSize,
        selectedIds,
        240,
      ),
    [displayElements, vp, containerSize, selectedIds],
  );

  // Spatial hash grid for fast hit-testing on large canvases (>28 elements)
  const spatialGrid = useMemo(() => {
    if (displayElements.length <= 28) return null;
    return buildSpatialGrid(displayElements, cullResult.elementsById, 380);
  }, [displayElements, cullResult.elementsById]);

  // Fit content helper
  const fitToContent = useCallback(
    (useLocal = false) => {
      if (!canvas) return;
      const visible = canvas.elements.filter((e) => !e.hidden);
      if (visible.length === 0) {
        const fallback = { x: 60, y: 60, zoom: 1 };
        if (useLocal) setLocalVp(fallback);
        else setViewport(fallback, canvas.id);
        return;
      }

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

      const contentW = Math.max(40, maxX - minX);
      const contentH = Math.max(40, maxY - minY);
      const pad = compact ? 24 : 70;
      const availW = Math.max(100, containerSize.width - pad * 2);
      const availH = Math.max(80, containerSize.height - pad * 2);
      const zoom = clamp(Math.min(availW / contentW, availH / contentH, compact ? 1.1 : 1.35), 0.25, 2);

      const cx = minX + contentW / 2;
      const cy = minY + contentH / 2;
      const nextVp = {
        x: containerSize.width / 2 - cx * zoom,
        y: containerSize.height / 2 - cy * zoom,
        zoom,
      };
      if (useLocal) setLocalVp(nextVp);
      else setViewport(nextVp, canvas.id);
    },
    [canvas, compact, containerSize.width, containerSize.height, setViewport],
  );

  // Auto-fit when readOnly/compact
  useEffect(() => {
    if (readOnly) {
      fitToContent(true);
    }
  }, [readOnly, canvas?.id, canvas?.elements.length, containerSize.width, containerSize.height, fitToContent]);

  // Coordinate conversions
  const clientToWorld = useCallback(
    (clientX: number, clientY: number): Point => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      return {
        x: (clientX - rect.left - vp.x) / vp.zoom,
        y: (clientY - rect.top - vp.y) / vp.zoom,
      };
    },
    [vp.x, vp.y, vp.zoom],
  );

  // Cursor-centered wheel zoom
  useEffect(() => {
    if (readOnly && compact) return;
    const el = containerRef.current;
    if (!el || !canvas) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      const factor = e.deltaY < 0 ? 1.09 : 1 / 1.09;
      const nextZoom = clamp(vp.zoom * factor, 0.25, 4);
      const worldX = (mx - vp.x) / vp.zoom;
      const worldY = (my - vp.y) / vp.zoom;
      const nextVp = {
        x: mx - worldX * nextZoom,
        y: my - worldY * nextZoom,
        zoom: nextZoom,
      };
      if (readOnly) setLocalVp(nextVp);
      else setViewport(nextVp, canvas.id);
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [readOnly, compact, canvas, vp.x, vp.y, vp.zoom, setViewport]);

  // Global keyboard shortcuts (disabled in readOnly mode)
  useEffect(() => {
    if (readOnly) return;

    const isInputFocused = () => {
      const active = document.activeElement as HTMLElement | null;
      if (!active) return false;
      const tag = active.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || active.isContentEditable;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isInputFocused() && !editingId) {
        e.preventDefault();
        setSpacePressed(true);
        return;
      }

      if (isInputFocused() || editingId) return;

      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && key === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      if (mod && key === 'd') {
        e.preventDefault();
        duplicateSelected();
        return;
      }
      if (mod && key === 'c') {
        e.preventDefault();
        copySelected();
        return;
      }
      if (mod && key === 'v') {
        e.preventDefault();
        pasteClipboard();
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedIds.length > 0) {
          e.preventDefault();
          deleteElements(selectedIds);
        }
        return;
      }

      if (e.key === 'Escape') {
        setSelectedIds([]);
        setActiveTool('select');
        updateDraftElement(null);
        updateMarquee(null);
        interactionRef.current = null;
        return;
      }

      if (!mod && !e.altKey && HOTKEY_MAP[key]) {
        e.preventDefault();
        setActiveTool(HOTKEY_MAP[key]);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePressed(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [
    readOnly,
    editingId,
    selectedIds,
    undo,
    redo,
    duplicateSelected,
    copySelected,
    pasteClipboard,
    deleteElements,
    setSelectedIds,
    setActiveTool,
    updateDraftElement,
    updateMarquee,
  ]);

  // Focus inline editor when opened
  useEffect(() => {
    if (editingId && editTextareaRef.current) {
      editTextareaRef.current.focus();
      editTextareaRef.current.select();
    }
  }, [editingId]);

  const commitTextEdit = useCallback(() => {
    if (!editingId) return;
    updateElements([{ id: editingId, patch: { text: editingText } }], true);
    setEditingId(null);
    setEditingText('');
  }, [editingId, editingText, updateElements]);

  // Find element at world point (spatial grid on large diagrams, reverse z-order)
  const findTopElementAt = useCallback(
    (worldPt: Point, excludeConnectors = false): CanvasElement | null => {
      if (spatialGrid && !excludeConnectors) {
        const hit = hitTestWithSpatialGrid(
          spatialGrid,
          cullResult.elementsById,
          displayElements,
          worldPt,
          16,
        );
        if (hit) return hit;
      }
      const nonFrames: CanvasElement[] = [];
      const frames: CanvasElement[] = [];
      for (let i = displayElements.length - 1; i >= 0; i--) {
        const el = displayElements[i];
        if (el.hidden) continue;
        if (excludeConnectors && el.type === 'connector') continue;
        if (el.type === 'frame') frames.push(el);
        else nonFrames.push(el);
      }
      for (const el of nonFrames) {
        if (hitTestElement(el, worldPt, displayElements)) return el;
      }
      for (const el of frames) {
        if (hitTestElement(el, worldPt, displayElements)) return el;
      }
      return null;
    },
    [displayElements, spatialGrid, cullResult.elementsById],
  );

  // Find magnetic port near world point
  const findPortSnap = useCallback(
    (worldPt: Point, ignoreElementId?: string): { binding: ElementBinding; point: Point } | null => {
      for (let i = displayElements.length - 1; i >= 0; i--) {
        const el = displayElements[i];
        if (el.hidden || el.id === ignoreElementId) continue;
        if (el.type === 'connector' || el.type === 'freepath') continue;
        const ports: PortSide[] = ['top', 'right', 'bottom', 'left'];
        for (const port of ports) {
          const pos = getPortPosition(el, port);
          if (Math.hypot(worldPt.x - pos.x, worldPt.y - pos.y) <= 18 / vp.zoom + 6) {
            return { binding: { elementId: el.id, port }, point: pos };
          }
        }
        if (el.type !== 'frame' && hitTestElement(el, worldPt, displayElements)) {
          const nearest = getNearestPort(el, worldPt);
          return {
            binding: { elementId: el.id, port: nearest },
            point: getPortPosition(el, nearest),
          };
        }
      }
      return null;
    },
    [displayElements, vp.zoom],
  );

  // Start connector from a port handle
  const handlePortPointerDown = useCallback(
    (e: React.PointerEvent, elementId: string, port: PortSide) => {
      if (readOnly || e.button !== 0 || !canvas) return;
      e.stopPropagation();
      const target = displayElements.find((el) => el.id === elementId);
      if (!target) return;
      const startPt = getPortPosition(target, port);
      const isSketch = canvas.defaultRenderStyle === 'sketch';
      const draft: CanvasElement = {
        id: 'draft-conn',
        type: 'connector',
        x: startPt.x,
        y: startPt.y,
        width: 1,
        height: 1,
        text: '',
        renderStyle: canvas.defaultRenderStyle,
        roughness: isSketch ? 1.5 : 0,
        seed: Math.floor(Math.random() * 100000) + 1,
        strokeColor: theme === 'dark' ? '#94a3b8' : '#475569',
        fillColor: 'transparent',
        fillStyle: 'none',
        strokeWidth: 2,
        strokeDash: 'solid',
        opacity: 1,
        fontFamily: isSketch ? 'sketch' : 'mono',
        fontSize: 12,
        textAlign: 'center',
        routing: 'orthogonal',
        startArrow: 'none',
        endArrow: 'arrow',
        startBinding: { elementId, port },
        endBinding: null,
        startPoint: startPt,
        endPoint: startPt,
      };
      updateDraftElement(draft);
      interactionRef.current = {
        mode: 'create-connector',
        startClient: { x: e.clientX, y: e.clientY },
        startWorld: startPt,
        startViewport: { ...vp },
        startBinding: { elementId, port },
        endBinding: null,
        createTool: 'connector',
      };
    },
    [readOnly, canvas, displayElements, theme, vp],
  );

  // Pointer down on canvas background
  const handleCanvasPointerDown = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (editingId) {
        commitTextEdit();
      }
      if (!canvas) return;
      if (readOnly && compact) return;

      const worldPt = clientToWorld(e.clientX, e.clientY);

      // Middle click, Space+click, or Hand tool -> Pan
      if (e.button === 1 || spacePressed || activeTool === 'hand' || readOnly) {
        e.preventDefault();
        interactionRef.current = {
          mode: 'pan',
          startClient: { x: e.clientX, y: e.clientY },
          startWorld: worldPt,
          startViewport: { ...vp },
        };
        return;
      }

      if (e.button !== 0) return;

      // Eraser tool
      if (activeTool === 'eraser') {
        const hit = findTopElementAt(worldPt);
        const erased = new Set<string>();
        if (hit) {
          erased.add(hit.id);
          deleteElements([hit.id]);
        }
        interactionRef.current = {
          mode: 'erase',
          startClient: { x: e.clientX, y: e.clientY },
          startWorld: worldPt,
          startViewport: { ...vp },
          erasedIds: erased,
        };
        return;
      }

      // Freepath tool
      if (activeTool === 'freepath') {
        const isSketch = canvas.defaultRenderStyle === 'sketch';
        const draft: CanvasElement = {
          id: 'draft-free',
          type: 'freepath',
          x: worldPt.x,
          y: worldPt.y,
          width: 4,
          height: 4,
          text: '',
          renderStyle: canvas.defaultRenderStyle,
          roughness: isSketch ? 1.5 : 0,
          seed: Math.floor(Math.random() * 100000) + 1,
          strokeColor: theme === 'dark' ? '#e2e8f0' : '#1e293b',
          fillColor: 'transparent',
          fillStyle: 'none',
          strokeWidth: 2.5,
          strokeDash: 'solid',
          opacity: 1,
          fontFamily: 'sans',
          fontSize: 14,
          textAlign: 'left',
          points: [{ x: 0, y: 0 }],
        };
        updateDraftElement(draft);
        interactionRef.current = {
          mode: 'create-freepath',
          startClient: { x: e.clientX, y: e.clientY },
          startWorld: worldPt,
          startViewport: { ...vp },
          draftPoints: [worldPt],
        };
        return;
      }

      // Connector / Line tools
      if (activeTool === 'connector' || activeTool === 'line') {
        const snap = findPortSnap(worldPt);
        const startPt = snap
          ? snap.point
          : {
              x: snapValue(worldPt.x, canvas.gridSize, canvas.snapToGrid),
              y: snapValue(worldPt.y, canvas.gridSize, canvas.snapToGrid),
            };
        const isSketch = canvas.defaultRenderStyle === 'sketch';
        const isLine = activeTool === 'line';
        const draft: CanvasElement = {
          id: 'draft-conn',
          type: 'connector',
          x: startPt.x,
          y: startPt.y,
          width: 1,
          height: 1,
          text: '',
          renderStyle: canvas.defaultRenderStyle,
          roughness: isSketch ? 1.5 : 0,
          seed: Math.floor(Math.random() * 100000) + 1,
          strokeColor: theme === 'dark' ? '#94a3b8' : '#475569',
          fillColor: 'transparent',
          fillStyle: 'none',
          strokeWidth: 2,
          strokeDash: 'solid',
          opacity: 1,
          fontFamily: isSketch ? 'sketch' : 'mono',
          fontSize: 12,
          textAlign: 'center',
          routing: isLine ? 'straight' : 'orthogonal',
          startArrow: 'none',
          endArrow: isLine ? 'none' : 'arrow',
          startBinding: snap ? snap.binding : null,
          endBinding: null,
          startPoint: startPt,
          endPoint: startPt,
        };
        updateDraftElement(draft);
        interactionRef.current = {
          mode: 'create-connector',
          startClient: { x: e.clientX, y: e.clientY },
          startWorld: startPt,
          startViewport: { ...vp },
          startBinding: snap ? snap.binding : null,
          endBinding: null,
          createTool: activeTool,
        };
        return;
      }

      // Shape creation tools
      if (activeTool !== 'select') {
        const shapeType = activeTool as ShapeType;
        const sx = snapValue(worldPt.x, canvas.gridSize, canvas.snapToGrid);
        const sy = snapValue(worldPt.y, canvas.gridSize, canvas.snapToGrid);
        const draft = makeDefaultElement(
          shapeType,
          sx,
          sy,
          2,
          2,
          canvas.defaultRenderStyle,
          theme,
        );
        updateDraftElement(draft);
        interactionRef.current = {
          mode: 'create-shape',
          startClient: { x: e.clientX, y: e.clientY },
          startWorld: { x: sx, y: sy },
          startViewport: { ...vp },
          createTool: activeTool,
        };
        return;
      }

      // Select tool -> hit test elements or start marquee
      const hit = findTopElementAt(worldPt);
      if (hit) {
        let nextSel: string[];
        const groupIds = hit.groupId
          ? displayElements.filter((el) => el.groupId === hit.groupId).map((el) => el.id)
          : [hit.id];

        if (e.shiftKey) {
          const has = selectedIds.includes(hit.id);
          nextSel = has
            ? selectedIds.filter((id) => !groupIds.includes(id))
            : Array.from(new Set([...selectedIds, ...groupIds]));
          setSelectedIds(nextSel);
          return;
        }

        if (selectedIds.includes(hit.id)) {
          nextSel = selectedIds;
        } else {
          nextSel = groupIds;
          setSelectedIds(nextSel);
        }

        const initialMap: Record<string, CanvasElement> = {};
        for (const id of nextSel) {
          const found = displayElements.find((el) => el.id === id);
          if (found && !found.locked) initialMap[id] = { ...found };
        }

        if (Object.keys(initialMap).length > 0) {
          interactionRef.current = {
            mode: 'move',
            startClient: { x: e.clientX, y: e.clientY },
            startWorld: worldPt,
            startViewport: { ...vp },
            initialElements: initialMap,
          };
        }
      } else {
        if (!e.shiftKey) setSelectedIds([]);
        updateMarquee({ start: worldPt, end: worldPt });
        interactionRef.current = {
          mode: 'marquee',
          startClient: { x: e.clientX, y: e.clientY },
          startWorld: worldPt,
          startViewport: { ...vp },
        };
      }
    },
    [
      editingId,
      commitTextEdit,
      canvas,
      readOnly,
      compact,
      clientToWorld,
      spacePressed,
      activeTool,
      vp,
      findTopElementAt,
      deleteElements,
      theme,
      findPortSnap,
      displayElements,
      selectedIds,
      setSelectedIds,
    ],
  );

  // Global window pointermove / pointerup for active drag operations
  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const inter = interactionRef.current;
      if (!inter || !canvas) return;

      const worldPt = clientToWorld(e.clientX, e.clientY);

      if (inter.mode === 'pan') {
        const dx = e.clientX - inter.startClient.x;
        const dy = e.clientY - inter.startClient.y;
        const nextVp = {
          ...inter.startViewport,
          x: inter.startViewport.x + dx,
          y: inter.startViewport.y + dy,
        };
        if (readOnly) setLocalVp(nextVp);
        else setViewport(nextVp, canvas.id);
        return;
      }

      if (inter.mode === 'erase') {
        const hit = findTopElementAt(worldPt);
        if (hit && !inter.erasedIds?.has(hit.id)) {
          inter.erasedIds?.add(hit.id);
          deleteElements([hit.id]);
        }
        return;
      }

      if (inter.mode === 'marquee') {
        updateMarquee({ start: inter.startWorld, end: worldPt });
        return;
      }

      if (inter.mode === 'create-freepath' && inter.draftPoints) {
        const last = inter.draftPoints[inter.draftPoints.length - 1];
        if (Math.hypot(worldPt.x - last.x, worldPt.y - last.y) >= 1.5) {
          inter.draftPoints.push(worldPt);
          const xs = inter.draftPoints.map((p) => p.x);
          const ys = inter.draftPoints.map((p) => p.y);
          const minX = Math.min(...xs);
          const minY = Math.min(...ys);
          const maxX = Math.max(...xs);
          const maxY = Math.max(...ys);
          updateDraftElement((prev) =>
            prev
              ? {
                  ...prev,
                  x: minX,
                  y: minY,
                  width: Math.max(4, maxX - minX),
                  height: Math.max(4, maxY - minY),
                  points: inter.draftPoints!.map((p) => ({ x: p.x - minX, y: p.y - minY })),
                }
              : null,
          );
        }
        return;
      }

      if (inter.mode === 'create-connector') {
        const snap = findPortSnap(worldPt, inter.startBinding?.elementId);
        const endPt = snap
          ? snap.point
          : {
              x: snapValue(worldPt.x, canvas.gridSize, canvas.snapToGrid),
              y: snapValue(worldPt.y, canvas.gridSize, canvas.snapToGrid),
            };
        inter.endBinding = snap ? snap.binding : null;
        setHoveredPort(snap ? snap.binding : null);
        updateDraftElement((prev) =>
          prev
            ? {
                ...prev,
                endBinding: inter.endBinding,
                endPoint: endPt,
              }
            : null,
        );
        return;
      }

      if (inter.mode === 'drag-conn-endpoint' && inter.targetId && inter.connEnd) {
        const orig = inter.initialElements?.[inter.targetId];
        if (!orig) return;
        const ignoreId =
          inter.connEnd === 'start' ? orig.endBinding?.elementId : orig.startBinding?.elementId;
        const snap = findPortSnap(worldPt, ignoreId);
        const pt = snap
          ? snap.point
          : {
              x: snapValue(worldPt.x, canvas.gridSize, canvas.snapToGrid),
              y: snapValue(worldPt.y, canvas.gridSize, canvas.snapToGrid),
            };
        setHoveredPort(snap ? snap.binding : null);
        updateDragOverrides({
          [inter.targetId]:
            inter.connEnd === 'start'
              ? { startBinding: snap ? snap.binding : null, startPoint: pt }
              : { endBinding: snap ? snap.binding : null, endPoint: pt },
        });
        return;
      }

      if (
        inter.mode === 'drag-waypoint' &&
        inter.targetId &&
        inter.waypointIndex !== undefined &&
        inter.initialElements
      ) {
        const orig = inter.initialElements[inter.targetId];
        if (!orig) return;
        const nextWps = [...(orig.waypoints || [])];
        nextWps[inter.waypointIndex] = {
          x: snapValue(worldPt.x, canvas.gridSize, canvas.snapToGrid),
          y: snapValue(worldPt.y, canvas.gridSize, canvas.snapToGrid),
        };
        updateDragOverrides({ [inter.targetId]: { waypoints: nextWps } });
        return;
      }

      if (inter.mode === 'create-shape') {
        const sx = inter.startWorld.x;
        const sy = inter.startWorld.y;
        const ex = snapValue(worldPt.x, canvas.gridSize, canvas.snapToGrid);
        const ey = snapValue(worldPt.y, canvas.gridSize, canvas.snapToGrid);
        updateDraftElement((prev) =>
          prev
            ? {
                ...prev,
                x: Math.min(sx, ex),
                y: Math.min(sy, ey),
                width: Math.max(4, Math.abs(ex - sx)),
                height: Math.max(4, Math.abs(ey - sy)),
              }
            : null,
        );
        return;
      }

      if (inter.mode === 'move' && inter.initialElements) {
        let dx = worldPt.x - inter.startWorld.x;
        let dy = worldPt.y - inter.startWorld.y;
        const movingIds = new Set(Object.keys(inter.initialElements));
        const movingList = Object.values(inter.initialElements);

        // Snap primary moving box to grid or smart alignment guides
        const first = movingList.find((e) => e.type !== 'connector') || movingList[0];
        if (!first) return;

        let targetX = first.x + dx;
        let targetY = first.y + dy;

        if (canvas.snapToGrid && movingList.length === 1 && first.type !== 'connector') {
          targetX = snapValue(targetX, canvas.gridSize, true);
          targetY = snapValue(targetY, canvas.gridSize, true);
          dx = targetX - first.x;
          dy = targetY - first.y;
        }

        // Smart alignment guides (against non-moving shapes)
        const guides: AlignGuide[] = [];
        if (first.type !== 'connector') {
          const others = canvas.elements.filter(
            (e) => !movingIds.has(e.id) && !e.hidden && e.type !== 'connector' && e.type !== 'freepath',
          );
          const mLeft = first.x + dx;
          const mCenterX = mLeft + first.width / 2;
          const mRight = mLeft + first.width;
          const mTop = first.y + dy;
          const mCenterY = mTop + first.height / 2;
          const mBottom = mTop + first.height;

          const snapThresh = 6 / vp.zoom;
          let bestDx = 0;
          let bestDxDist = snapThresh;
          let guideX: number | null = null;
          let bestDy = 0;
          let bestDyDist = snapThresh;
          let guideY: number | null = null;

          for (const o of others) {
            const oXs = [o.x, o.x + o.width / 2, o.x + o.width];
            const mXs = [mLeft, mCenterX, mRight];
            for (const ox of oXs) {
              for (const mx of mXs) {
                const dist = Math.abs(ox - mx);
                if (dist < bestDxDist) {
                  bestDxDist = dist;
                  bestDx = ox - mx;
                  guideX = ox;
                }
              }
            }

            const oYs = [o.y, o.y + o.height / 2, o.y + o.height];
            const mYs = [mTop, mCenterY, mBottom];
            for (const oy of oYs) {
              for (const my of mYs) {
                const dist = Math.abs(oy - my);
                if (dist < bestDyDist) {
                  bestDyDist = dist;
                  bestDy = oy - my;
                  guideY = oy;
                }
              }
            }
          }

          if (guideX !== null) {
            dx += bestDx;
            guides.push({ axis: 'x', pos: guideX });
          }
          if (guideY !== null) {
            dy += bestDy;
            guides.push({ axis: 'y', pos: guideY });
          }
        }

        setAlignGuides(guides);

        const nextOverrides: Record<string, Partial<CanvasElement>> = {};
        for (const [id, orig] of Object.entries(inter.initialElements)) {
          if (orig.type === 'connector' && !orig.startBinding && !orig.endBinding) {
            const pts = computeConnectorEndpoints(orig, canvas.elements);
            nextOverrides[id] = {
              x: orig.x + dx,
              y: orig.y + dy,
              startPoint: { x: pts.start.x + dx, y: pts.start.y + dy },
              endPoint: { x: pts.end.x + dx, y: pts.end.y + dy },
            };
          } else {
            nextOverrides[id] = {
              x: orig.x + dx,
              y: orig.y + dy,
            };
          }
        }
        updateDragOverrides(nextOverrides);
        return;
      }

      if (inter.mode === 'resize' && inter.targetId && inter.resizeDir && inter.initialElements) {
        const orig = inter.initialElements[inter.targetId];
        if (!orig) return;
        const dir = inter.resizeDir;
        let dx = worldPt.x - inter.startWorld.x;
        let dy = worldPt.y - inter.startWorld.y;

        let x = orig.x;
        let y = orig.y;
        let w = orig.width;
        let h = orig.height;
        const minSize = 24;

        if (dir.includes('e')) {
          w = Math.max(minSize, orig.width + dx);
          if (canvas.snapToGrid) w = Math.max(minSize, snapValue(orig.x + w, canvas.gridSize, true) - orig.x);
        }
        if (dir.includes('s')) {
          h = Math.max(minSize, orig.height + dy);
          if (canvas.snapToGrid) h = Math.max(minSize, snapValue(orig.y + h, canvas.gridSize, true) - orig.y);
        }
        if (dir.includes('w')) {
          const right = orig.x + orig.width;
          let nx = Math.min(right - minSize, orig.x + dx);
          if (canvas.snapToGrid) nx = Math.min(right - minSize, snapValue(nx, canvas.gridSize, true));
          x = nx;
          w = right - nx;
        }
        if (dir.includes('n')) {
          const bottom = orig.y + orig.height;
          let ny = Math.min(bottom - minSize, orig.y + dy);
          if (canvas.snapToGrid) ny = Math.min(bottom - minSize, snapValue(ny, canvas.gridSize, true));
          y = ny;
          h = bottom - ny;
        }

        const patch: Partial<CanvasElement> = { x, y, width: w, height: h };
        if (orig.type === 'freepath' && orig.points && orig.width > 0 && orig.height > 0) {
          const sx = w / orig.width;
          const sy = h / orig.height;
          patch.points = orig.points.map((p) => ({ x: p.x * sx, y: p.y * sy }));
        }
        updateDragOverrides({ [inter.targetId]: patch });
        return;
      }

      if (inter.mode === 'rotate' && inter.targetId && inter.initialElements) {
        const orig = inter.initialElements[inter.targetId];
        if (!orig) return;
        const cx = orig.x + orig.width / 2;
        const cy = orig.y + orig.height / 2;
        let deg = (Math.atan2(worldPt.y - cy, worldPt.x - cx) * 180) / Math.PI + 90;
        if (e.shiftKey) deg = Math.round(deg / 15) * 15;
        updateDragOverrides({ [inter.targetId]: { rotation: Math.round(deg) } });
      }
    };

    const handlePointerUp = () => {
      const inter = interactionRef.current;
      if (!inter || !canvas) return;
      interactionRef.current = null;
      setHoveredPort(null);
      setAlignGuides([]);

      if (inter.mode === 'marquee') {
        const cur = marqueeRef.current;
        updateMarquee(null);
        if (cur) {
          const box = {
            x: Math.min(cur.start.x, cur.end.x),
            y: Math.min(cur.start.y, cur.end.y),
            width: Math.abs(cur.end.x - cur.start.x),
            height: Math.abs(cur.end.y - cur.start.y),
          };
          if (box.width > 4 || box.height > 4) {
            const hits = canvas.elements
              .filter((el) => !el.hidden && boundsIntersect(getElementBounds(el, canvas.elements), box))
              .map((el) => el.id);
            setSelectedIds(hits);
          }
        }
        return;
      }

      if (inter.mode === 'create-freepath') {
        const draft = draftElementRef.current;
        updateDraftElement(null);
        if (draft && draft.points && draft.points.length >= 1) {
          const points =
            draft.points.length === 1
              ? [
                  { x: 0, y: 0 },
                  { x: 1.5, y: 1.5 },
                ]
              : draft.points;
          addElement({ ...draft, id: uid('el'), points }, true, false);
        }
        return;
      }

      if (inter.mode === 'create-connector') {
        const draft = draftElementRef.current;
        updateDraftElement(null);
        if (draft) {
          const s = draft.startPoint || { x: draft.x, y: draft.y };
          const end = draft.endPoint || s;
          const dist = Math.hypot(end.x - s.x, end.y - s.y);
          if (dist >= 12 || (draft.startBinding && draft.endBinding)) {
            const minX = Math.min(s.x, end.x);
            const minY = Math.min(s.y, end.y);
            addElement(
              {
                ...draft,
                id: uid('el'),
                x: minX,
                y: minY,
                width: Math.max(4, Math.abs(end.x - s.x)),
                height: Math.max(4, Math.abs(end.y - s.y)),
              },
              true,
              true,
            );
            setActiveTool('select');
          }
        }
        return;
      }

      if (inter.mode === 'create-shape') {
        const draft = draftElementRef.current;
        updateDraftElement(null);
        if (draft) {
          const isClick = draft.width < 12 && draft.height < 12;
          const type = draft.type;
          const defaultSize =
            type === 'frame'
              ? { w: 420, h: 280 }
              : type === 'note-card'
                ? { w: 250, h: 145 }
                : type === 'sticky'
                  ? { w: 195, h: 145 }
                  : type === 'text'
                    ? { w: 180, h: 42 }
                    : { w: 165, h: 96 };

          const finalEl: CanvasElement = {
            ...draft,
            id: uid('el'),
            width: isClick ? defaultSize.w : draft.width,
            height: isClick ? defaultSize.h : draft.height,
          };
          addElement(finalEl, true, true);
          setActiveTool('select');
          if (type === 'text') {
            setEditingId(finalEl.id);
            setEditingText(finalEl.text);
          }
        }
        return;
      }

      if (
        inter.mode === 'move' ||
        inter.mode === 'resize' ||
        inter.mode === 'rotate' ||
        inter.mode === 'drag-conn-endpoint' ||
        inter.mode === 'drag-waypoint'
      ) {
        const cur = dragOverridesRef.current;
        updateDragOverrides({});
        const entries = Object.entries(cur);
        if (entries.length > 0) {
          updateElements(
            entries.map(([id, patch]) => ({ id, patch })),
            true,
          );
        }
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };
  }, [
    canvas,
    clientToWorld,
    readOnly,
    setViewport,
    findTopElementAt,
    deleteElements,
    findPortSnap,
    vp.zoom,
    setSelectedIds,
    addElement,
    setActiveTool,
    updateElements,
    updateMarquee,
    updateDraftElement,
    updateDragOverrides,
  ]);

  // Insert image helper from File/Blob
  const insertImageFile = useCallback(
    (file: File, worldTarget?: Point) => {
      if (readOnly || !canvas || !file.type.startsWith('image/')) return;
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = typeof reader.result === 'string' ? reader.result : '';
        if (!dataUrl) return;
        const img = new Image();
        img.onload = () => {
          const maxW = 420;
          const aspect = img.naturalWidth > 0 && img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 1.5;
          const w = Math.min(maxW, Math.max(140, img.naturalWidth || 320));
          const h = Math.round(w / aspect);
          const cx =
            worldTarget?.x ?? (containerSize.width / 2 - vp.x) / vp.zoom;
          const cy =
            worldTarget?.y ?? (containerSize.height / 2 - vp.y) / vp.zoom;
          addElement(
            {
              id: uid('img'),
              type: 'image',
              x: Math.round(cx - w / 2),
              y: Math.round(cy - h / 2),
              width: Math.round(w),
              height: h,
              text: file.name.replace(/\.[^.]+$/, '') || 'Image',
              imageDataUrl: dataUrl,
              imageAspectRatio: aspect,
              renderStyle: 'crisp',
              roughness: 0,
              seed: Math.floor(Math.random() * 90000) + 1,
              strokeColor: theme === 'dark' ? '#334155' : '#cbd5e1',
              fillColor: 'transparent',
              fillStyle: 'none',
              strokeWidth: 1.5,
              strokeDash: 'solid',
              opacity: 1,
              borderRadius: 10,
              fontFamily: 'sans',
              fontSize: 13,
              textAlign: 'center',
            },
            true,
            true,
          );
          setActiveTool('select');
          showToast('Image added to canvas');
        };
        img.src = dataUrl;
      };
      reader.readAsDataURL(file);
    },
    [readOnly, canvas, containerSize, vp, addElement, theme, setActiveTool, showToast],
  );

  // Clipboard image paste (Ctrl+V)
  useEffect(() => {
    if (readOnly) return;
    const onPaste = (e: ClipboardEvent) => {
      const active = document.activeElement;
      if (
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          (active as HTMLElement).isContentEditable)
      ) {
        return;
      }
      const items = Array.from(e.clipboardData?.items || []);
      const imgItem = items.find((it) => it.type.startsWith('image/'));
      if (imgItem) {
        const file = imgItem.getAsFile();
        if (file) {
          e.preventDefault();
          insertImageFile(file);
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [readOnly, insertImageFile]);

  // Close context menu on outside click or Escape
  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu]);

  // HTML5 Drag & Drop from ShapeLibraryPanel or OS Image Files
  const handleDragOver = (e: React.DragEvent) => {
    if (readOnly) return;
    if (
      e.dataTransfer.types.includes('application/slatework-shape') ||
      e.dataTransfer.types.includes('Files')
    ) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    if (readOnly || !canvas) return;
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const imgFile = Array.from(e.dataTransfer.files).find((f) =>
        f.type.startsWith('image/'),
      );
      if (imgFile) {
        e.preventDefault();
        insertImageFile(imgFile, clientToWorld(e.clientX, e.clientY));
        return;
      }
    }
    const raw = e.dataTransfer.getData('application/slatework-shape');
    if (!raw) return;
    e.preventDefault();

    try {
      const tpl = JSON.parse(raw) as Partial<CanvasElement> & { type?: ShapeType };
      const shapeType: ShapeType = tpl.type || 'rect';
      const w = tpl.width || 160;
      const h = tpl.height || 96;
      const worldPt = clientToWorld(e.clientX, e.clientY);
      const x = snapValue(worldPt.x - w / 2, canvas.gridSize, canvas.snapToGrid);
      const y = snapValue(worldPt.y - h / 2, canvas.gridSize, canvas.snapToGrid);

      const renderStyle: RenderStyle = tpl.renderStyle || canvas.defaultRenderStyle;
      const isSketch = renderStyle === 'sketch';

      if (shapeType === 'connector') {
        addElement(
          {
            id: uid('el'),
            type: 'connector',
            x,
            y,
            width: w,
            height: 2,
            text: tpl.text ?? '',
            renderStyle,
            roughness: isSketch ? 1.5 : 0,
            seed: Math.floor(Math.random() * 100000) + 1,
            strokeColor: tpl.strokeColor || '#94a3b8',
            fillColor: 'transparent',
            fillStyle: 'none',
            strokeWidth: 2,
            strokeDash: 'solid',
            opacity: 1,
            fontFamily: isSketch ? 'sketch' : 'mono',
            fontSize: 12,
            textAlign: 'center',
            routing: tpl.routing || 'orthogonal',
            startArrow: 'none',
            endArrow: tpl.endArrow || 'arrow',
            startPoint: { x, y: y + h / 2 },
            endPoint: { x: x + w, y: y + h / 2 },
          },
          true,
        );
        return;
      }

      const el = makeDefaultElement(shapeType, x, y, w, h, renderStyle, theme);
      addElement(
        {
          ...el,
          text: tpl.text ?? el.text,
          subtext: tpl.subtext ?? el.subtext,
          strokeColor: tpl.strokeColor || el.strokeColor,
          fillColor: tpl.fillColor || el.fillColor,
          fillStyle: tpl.fillStyle || el.fillStyle,
          borderRadius: tpl.borderRadius ?? el.borderRadius,
        },
        true,
      );
      setActiveTool('select');
    } catch {
      // Ignore malformed drop payload
    }
  };

  // Selection overlay geometry
  const singleSelected = useMemo(() => {
    if (readOnly || selectedIds.length !== 1) return null;
    return displayElements.find((e) => e.id === selectedIds[0] && !e.hidden) || null;
  }, [readOnly, selectedIds, displayElements]);

  const activePortElement = useMemo(() => {
    if (
      readOnly ||
      (activeTool !== 'select' && activeTool !== 'connector' && activeTool !== 'line')
    ) {
      return null;
    }
    const targetId =
      hoveredId || (selectedIds.length === 1 ? selectedIds[0] : null);
    if (!targetId) return null;
    const el = displayElements.find((e) => e.id === targetId && !e.hidden);
    if (!el || el.type === 'connector' || el.type === 'freepath') return null;
    return el;
  }, [readOnly, activeTool, hoveredId, selectedIds, displayElements]);

  // Inline text editor screen coordinates
  const editingScreenRect = useMemo(() => {
    if (!editingId) return null;
    const el = displayElements.find((e) => e.id === editingId);
    if (!el) return null;
    if (el.type === 'connector') {
      const { start, end } = computeConnectorEndpoints(el, displayElements);
      const mx = ((start.x + end.x) / 2) * vp.zoom + vp.x;
      const my = ((start.y + end.y) / 2) * vp.zoom + vp.y;
      return { left: mx - 80, top: my - 20, width: 160, height: 40, fontSize: 13 };
    }
    return {
      left: el.x * vp.zoom + vp.x + 6,
      top: el.y * vp.zoom + vp.y + 6,
      width: Math.max(90, el.width * vp.zoom - 12),
      height: Math.max(38, el.height * vp.zoom - 12),
      fontSize: Math.max(12, el.fontSize * vp.zoom),
    };
  }, [editingId, displayElements, vp]);

  // Memoized minimap layout independent of pan/zoom so dragging stays O(1)
  const minimapGeometry = useMemo(() => {
    if (readOnly || compact || !canvas) return null;
    const visible = displayElements.filter((e) => !e.hidden);
    let minX = 0;
    let minY = 0;
    let maxX = 1000;
    let maxY = 650;
    const rects: Array<{ id: string; x: number; y: number; w: number; h: number; stroke: string; isConnector: boolean; isFrame: boolean }> = [];
    if (visible.length > 0) {
      minX = Infinity;
      minY = Infinity;
      maxX = -Infinity;
      maxY = -Infinity;
      for (const el of visible) {
        const b = getElementBounds(el, visible);
        minX = Math.min(minX, b.x);
        minY = Math.min(minY, b.y);
        maxX = Math.max(maxX, b.x + b.width);
        maxY = Math.max(maxY, b.y + b.height);
        rects.push({
          id: el.id,
          x: b.x,
          y: b.y,
          w: b.width,
          h: b.height,
          stroke: el.strokeColor,
          isConnector: el.type === 'connector',
          isFrame: el.type === 'frame',
        });
      }
      minX -= 80;
      minY -= 80;
      maxX += 80;
      maxY += 80;
    }
    const worldW = Math.max(200, maxX - minX);
    const worldH = Math.max(150, maxY - minY);
    const mapW = 156;
    const mapH = 104;
    const scale = Math.min(mapW / worldW, mapH / worldH);
    const ox = (mapW - worldW * scale) / 2 - minX * scale;
    const oy = (mapH - worldH * scale) / 2 - minY * scale;
    return { mapW, mapH, scale, ox, oy, rects };
  }, [readOnly, compact, canvas, displayElements]);

  const minimapData = useMemo(() => {
    if (!minimapGeometry) return null;
    const { mapW, mapH, scale, ox, oy, rects } = minimapGeometry;
    const viewRect = {
      x: (-vp.x / vp.zoom) * scale + ox,
      y: (-vp.y / vp.zoom) * scale + oy,
      w: (containerSize.width / vp.zoom) * scale,
      h: (containerSize.height / vp.zoom) * scale,
    };
    return { mapW, mapH, scale, ox, oy, viewRect, rects };
  }, [minimapGeometry, vp, containerSize]);

  const handleMinimapPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!minimapData || !canvas) return;
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const panTo = (clientX: number, clientY: number) => {
      const mx = clientX - rect.left;
      const my = clientY - rect.top;
      const wx = (mx - minimapData.ox) / minimapData.scale;
      const wy = (my - minimapData.oy) / minimapData.scale;
      setViewport(
        {
          x: containerSize.width / 2 - wx * vp.zoom,
          y: containerSize.height / 2 - wy * vp.zoom,
        },
        canvas.id,
      );
    };
    panTo(e.clientX, e.clientY);
    const onMove = (ev: PointerEvent) => panTo(ev.clientX, ev.clientY);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  if (!canvas) {
    return (
      <div className="w-full h-full flex items-center justify-center text-sm text-[var(--text-muted)]">
        Canvas not found.
      </div>
    );
  }

  const gridStep = Math.max(8, (canvas.gridSize || 20) * vp.zoom);
  const bgStyle =
    canvas.background && canvas.background !== 'transparent'
      ? canvas.background
      : 'var(--canvas-bg)';

  const cursorClass =
    readOnly
      ? compact
        ? 'cursor-default'
        : 'cursor-grab'
      : spacePressed || activeTool === 'hand'
        ? 'cursor-grab active:cursor-grabbing'
        : activeTool === 'select'
          ? 'cursor-default'
          : activeTool === 'eraser'
            ? 'cursor-cell'
            : 'cursor-crosshair';

  const resizeHandles: Array<{ dir: HandleDir; x: number; y: number; cursor: string }> =
    singleSelected && singleSelected.type !== 'connector' && !singleSelected.locked
      ? [
          { dir: 'nw', x: singleSelected.x, y: singleSelected.y, cursor: 'nwse-resize' },
          { dir: 'n', x: singleSelected.x + singleSelected.width / 2, y: singleSelected.y, cursor: 'ns-resize' },
          { dir: 'ne', x: singleSelected.x + singleSelected.width, y: singleSelected.y, cursor: 'nesw-resize' },
          { dir: 'e', x: singleSelected.x + singleSelected.width, y: singleSelected.y + singleSelected.height / 2, cursor: 'ew-resize' },
          { dir: 'se', x: singleSelected.x + singleSelected.width, y: singleSelected.y + singleSelected.height, cursor: 'nwse-resize' },
          { dir: 's', x: singleSelected.x + singleSelected.width / 2, y: singleSelected.y + singleSelected.height, cursor: 'ns-resize' },
          { dir: 'sw', x: singleSelected.x, y: singleSelected.y + singleSelected.height, cursor: 'nesw-resize' },
          { dir: 'w', x: singleSelected.x, y: singleSelected.y + singleSelected.height / 2, cursor: 'ew-resize' },
        ]
      : [];

  const handleContextMenu = (e: React.MouseEvent) => {
    if (readOnly || compact || !canvas) return;
    e.preventDefault();
    const worldPt = clientToWorld(e.clientX, e.clientY);
    const hit = findTopElementAt(worldPt);
    if (hit && !selectedIds.includes(hit.id)) {
      setSelectedIds([hit.id]);
    }
    const rect = containerRef.current?.getBoundingClientRect();
    const lx = rect ? e.clientX - rect.left : e.clientX;
    const ly = rect ? e.clientY - rect.top : e.clientY;
    setContextMenu({
      x: Math.min(lx, Math.max(12, containerSize.width - 210)),
      y: Math.min(ly, Math.max(12, containerSize.height - 290)),
      worldPt,
      targetId: hit ? hit.id : null,
    });
  };

  return (
    <div
      ref={containerRef}
      className={`relative w-full h-full overflow-hidden select-none touch-none ${cursorClass}`}
      style={{ backgroundColor: bgStyle, touchAction: 'none' }}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      onContextMenu={handleContextMenu}
      onPointerDownCapture={(e) => {
        if (e.pointerType !== 'touch') return;
        touchPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (touchPointersRef.current.size === 2) {
          const pts = Array.from(touchPointersRef.current.values());
          const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
          pinchStateRef.current = { dist: Math.max(10, dist), mid, vp: { ...vp } };
          interactionRef.current = null;
        }
      }}
      onPointerMove={(e) => {
        if (e.pointerType === 'touch' && touchPointersRef.current.has(e.pointerId)) {
          touchPointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (touchPointersRef.current.size === 2 && pinchStateRef.current && canvas) {
            const pts = Array.from(touchPointersRef.current.values());
            const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
            const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
            const base = pinchStateRef.current;
            const nextZoom = clamp(base.vp.zoom * (dist / base.dist), 0.2, 4);
            const rect = containerRef.current?.getBoundingClientRect();
            const originX = mid.x - (rect?.left ?? 0);
            const originY = mid.y - (rect?.top ?? 0);
            const worldX = (base.mid.x - (rect?.left ?? 0) - base.vp.x) / base.vp.zoom;
            const worldY = (base.mid.y - (rect?.top ?? 0) - base.vp.y) / base.vp.zoom;
            const nextVp = {
              x: originX - worldX * nextZoom,
              y: originY - worldY * nextZoom,
              zoom: nextZoom,
            };
            if (readOnly) setLocalVp(nextVp);
            else setViewport(nextVp, canvas.id);
            return;
          }
        }
        if (!onCursorMove || readOnly || compact) return;
        const now = performance.now();
        if (now - lastCursorSentRef.current > 65) {
          lastCursorSentRef.current = now;
          onCursorMove(clientToWorld(e.clientX, e.clientY));
        }
      }}
      onPointerUp={(e) => {
        if (e.pointerType === 'touch') {
          touchPointersRef.current.delete(e.pointerId);
          if (touchPointersRef.current.size < 2) pinchStateRef.current = null;
        }
      }}
      onPointerCancel={(e) => {
        if (e.pointerType === 'touch') {
          touchPointersRef.current.delete(e.pointerId);
          if (touchPointersRef.current.size < 2) pinchStateRef.current = null;
        }
      }}
    >
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) insertImageFile(f, contextMenu?.worldPt);
        }}
      />
      {/* Main Infinite SVG Viewport */}
      <svg
        className="w-full h-full block"
        onPointerDown={handleCanvasPointerDown}
      >
        <defs>
          {canvas.gridType === 'dots' && (
            <pattern
              id={patternId}
              x={vp.x}
              y={vp.y}
              width={gridStep}
              height={gridStep}
              patternUnits="userSpaceOnUse"
            >
              <circle
                cx={1.2}
                cy={1.2}
                r={Math.max(1, 1.3 * Math.min(vp.zoom, 1.2))}
                fill="var(--grid-color)"
              />
            </pattern>
          )}
          {canvas.gridType === 'lines' && (
            <pattern
              id={patternId}
              x={vp.x}
              y={vp.y}
              width={gridStep}
              height={gridStep}
              patternUnits="userSpaceOnUse"
            >
              <path
                d={`M ${gridStep} 0 L 0 0 0 ${gridStep}`}
                fill="none"
                stroke="var(--grid-line-color)"
                strokeWidth={1}
              />
            </pattern>
          )}
        </defs>

        {canvas.gridType !== 'none' && (
          <rect x={0} y={0} width="100%" height="100%" fill={`url(#${patternId})`} />
        )}

        {/* World Space Layer */}
        <g transform={`translate(${vp.x}, ${vp.y}) scale(${vp.zoom})`}>
          <g
            style={{
              pointerEvents:
                activeTool === 'freepath' || activeTool === 'eraser' ? 'none' : undefined,
            }}
          >
            {cullResult.visibleElements.map((el) => (
              <ShapeRenderer
                key={el.id}
                element={el}
                allElements={displayElements}
                elementsById={cullResult.elementsById}
                notes={notes}
                theme={theme}
                lowDetail={cullResult.isLowDetail}
                readOnly={readOnly}
                isSelected={!readOnly && selectedIds.includes(el.id)}
                isHovered={!readOnly && hoveredId === el.id}
                isEditingText={editingId === el.id}
                onOpenNote={onOpenNote}
                onPointerEnter={() => {
                  if (!readOnly) setHoveredId(el.id);
                }}
                onPointerLeave={() => {
                  if (!readOnly && hoveredId === el.id) setHoveredId(null);
                }}
                onDoubleClick={(e, target) => {
                  if (
                    readOnly ||
                    activeTool !== 'select' ||
                    target.locked ||
                    target.type === 'freepath'
                  ) {
                    return;
                  }
                  e.stopPropagation();
                  setEditingId(target.id);
                  setEditingText(target.text || '');
                }}
              />
            ))}
          </g>

          {/* Draft element being drawn */}
          {draftElement && (
            <ShapeRenderer
              element={draftElement}
              allElements={displayElements}
              notes={notes}
              theme={theme}
              readOnly
            />
          )}

          {/* Smart Alignment Guides */}
          {alignGuides.map((g, i) =>
            g.axis === 'x' ? (
              <line
                key={`gx-${i}`}
                x1={g.pos}
                y1={-5000}
                x2={g.pos}
                y2={5000}
                stroke="#f43f5e"
                strokeWidth={1 / vp.zoom}
                strokeDasharray={`${4 / vp.zoom} ${4 / vp.zoom}`}
                style={{ pointerEvents: 'none' }}
              />
            ) : (
              <line
                key={`gy-${i}`}
                x1={-5000}
                y1={g.pos}
                x2={5000}
                y2={g.pos}
                stroke="#f43f5e"
                strokeWidth={1 / vp.zoom}
                strokeDasharray={`${4 / vp.zoom} ${4 / vp.zoom}`}
                style={{ pointerEvents: 'none' }}
              />
            ),
          )}

          {/* Multi-selection highlight boxes */}
          {!readOnly &&
            activeTool === 'select' &&
            selectedIds.map((id) => {
              const el = cullResult.elementsById.get(id);
              if (!el || el.hidden || el.type === 'connector') return null;
              const rot = el.rotation
                ? `rotate(${el.rotation}, ${el.x + el.width / 2}, ${el.y + el.height / 2})`
                : undefined;
              return (
                <rect
                  key={`sel-${id}`}
                  x={el.x - 3 / vp.zoom}
                  y={el.y - 3 / vp.zoom}
                  width={el.width + 6 / vp.zoom}
                  height={el.height + 6 / vp.zoom}
                  fill="none"
                  stroke="#6366f1"
                  strokeWidth={1.5 / vp.zoom}
                  strokeDasharray={selectedIds.length > 1 ? `${4 / vp.zoom} ${3 / vp.zoom}` : undefined}
                  transform={rot}
                  style={{ pointerEvents: 'none' }}
                />
              );
            })}

          {/* Single Selection Resize + Rotation Handles */}
          {!readOnly &&
            activeTool === 'select' &&
            singleSelected &&
            singleSelected.type !== 'connector' &&
            !singleSelected.locked && (
            <g
              transform={
                singleSelected.rotation
                  ? `rotate(${singleSelected.rotation}, ${singleSelected.x + singleSelected.width / 2}, ${singleSelected.y + singleSelected.height / 2})`
                  : undefined
              }
            >
              {/* Rotation handle */}
              <line
                x1={singleSelected.x + singleSelected.width / 2}
                y1={singleSelected.y - 3 / vp.zoom}
                x2={singleSelected.x + singleSelected.width / 2}
                y2={singleSelected.y - 24 / vp.zoom}
                stroke="#6366f1"
                strokeWidth={1.4 / vp.zoom}
              />
              <circle
                cx={singleSelected.x + singleSelected.width / 2}
                cy={singleSelected.y - 24 / vp.zoom}
                r={5.5 / vp.zoom}
                fill="#ffffff"
                stroke="#6366f1"
                strokeWidth={2 / vp.zoom}
                style={{ cursor: 'grab' }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  interactionRef.current = {
                    mode: 'rotate',
                    startClient: { x: e.clientX, y: e.clientY },
                    startWorld: clientToWorld(e.clientX, e.clientY),
                    startViewport: { ...vp },
                    targetId: singleSelected.id,
                    initialElements: { [singleSelected.id]: { ...singleSelected } },
                  };
                }}
              />

              {/* 8 Resize handles */}
              {resizeHandles.map((h) => (
                <rect
                  key={h.dir}
                  x={h.x - 4.5 / vp.zoom}
                  y={h.y - 4.5 / vp.zoom}
                  width={9 / vp.zoom}
                  height={9 / vp.zoom}
                  rx={2 / vp.zoom}
                  fill="#ffffff"
                  stroke="#6366f1"
                  strokeWidth={1.8 / vp.zoom}
                  style={{ cursor: h.cursor }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    interactionRef.current = {
                      mode: 'resize',
                      resizeDir: h.dir,
                      targetId: singleSelected.id,
                      startClient: { x: e.clientX, y: e.clientY },
                      startWorld: clientToWorld(e.clientX, e.clientY),
                      startViewport: { ...vp },
                      initialElements: { [singleSelected.id]: { ...singleSelected } },
                    };
                  }}
                />
              ))}
            </g>
          )}

          {/* Connector Endpoint & Waypoint Handles when single connector selected */}
          {!readOnly &&
            activeTool === 'select' &&
            singleSelected &&
            singleSelected.type === 'connector' &&
            !singleSelected.locked &&
            (() => {
              const { start, end } = computeConnectorEndpoints(singleSelected, displayElements);
              const existingWps = singleSelected.waypoints || [];
              const routing = singleSelected.routing || 'orthogonal';
              let segPoints: Point[] = [start, ...existingWps, end];
              if (existingWps.length === 0) {
                if (routing === 'orthogonal') {
                  segPoints = computeOrthogonalPath(
                    start,
                    end,
                    singleSelected.startBinding?.port,
                    singleSelected.endBinding?.port,
                  ).points;
                } else if (routing === 'curved') {
                  const c = computeCurvedPath(
                    start,
                    end,
                    singleSelected.startBinding?.port,
                    singleSelected.endBinding?.port,
                  );
                  segPoints = [start, c.midpoint, end];
                }
              }

              const addGhostHandles: Array<{ pt: Point; insertAt: number }> = [];
              if (existingWps.length > 0) {
                for (let i = 0; i < segPoints.length - 1; i++) {
                  const a = segPoints[i];
                  const b = segPoints[i + 1];
                  if (Math.hypot(b.x - a.x, b.y - a.y) > 40) {
                    addGhostHandles.push({
                      pt: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
                      insertAt: i,
                    });
                  }
                }
              } else {
                const mid =
                  routing === 'curved' && segPoints.length === 3
                    ? segPoints[1]
                    : { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
                if (Math.hypot(end.x - start.x, end.y - start.y) > 40) {
                  addGhostHandles.push({ pt: mid, insertAt: 0 });
                }
              }

              return (
                <>
                  {/* Add-waypoint ghost handles */}
                  {addGhostHandles.map((gh, idx) => (
                    <g
                      key={`wp-add-${idx}`}
                      transform={`translate(${gh.pt.x}, ${gh.pt.y})`}
                      style={{ cursor: 'crosshair' }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        const nextWps = [...existingWps];
                        nextWps.splice(gh.insertAt, 0, gh.pt);
                        const patched = { ...singleSelected, waypoints: nextWps };
                        updateElements([{ id: singleSelected.id, patch: { waypoints: nextWps } }], true);
                        interactionRef.current = {
                          mode: 'drag-waypoint',
                          targetId: singleSelected.id,
                          waypointIndex: gh.insertAt,
                          startClient: { x: e.clientX, y: e.clientY },
                          startWorld: clientToWorld(e.clientX, e.clientY),
                          startViewport: { ...vp },
                          initialElements: { [singleSelected.id]: patched },
                        };
                      }}
                    >
                      <circle
                        r={5 / vp.zoom}
                        fill="var(--bg-surface)"
                        stroke="#6366f1"
                        strokeWidth={1.4 / vp.zoom}
                        opacity={0.85}
                      />
                      <path
                        d={`M ${-2.5 / vp.zoom} 0 H ${2.5 / vp.zoom} M 0 ${-2.5 / vp.zoom} V ${2.5 / vp.zoom}`}
                        stroke="#6366f1"
                        strokeWidth={1.3 / vp.zoom}
                      />
                    </g>
                  ))}

                  {/* Existing draggable waypoints (double-click removes) */}
                  {existingWps.map((wp, wpIdx) => (
                    <circle
                      key={`wp-${wpIdx}`}
                      cx={wp.x}
                      cy={wp.y}
                      r={5.5 / vp.zoom}
                      fill="#6366f1"
                      stroke="#ffffff"
                      strokeWidth={1.8 / vp.zoom}
                      style={{ cursor: 'grab' }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        const nextWps = existingWps.filter((_, idx) => idx !== wpIdx);
                        updateElements(
                          [{ id: singleSelected.id, patch: { waypoints: nextWps.length > 0 ? nextWps : undefined } }],
                          true,
                        );
                      }}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        interactionRef.current = {
                          mode: 'drag-waypoint',
                          targetId: singleSelected.id,
                          waypointIndex: wpIdx,
                          startClient: { x: e.clientX, y: e.clientY },
                          startWorld: clientToWorld(e.clientX, e.clientY),
                          startViewport: { ...vp },
                          initialElements: { [singleSelected.id]: { ...singleSelected } },
                        };
                      }}
                    />
                  ))}

                  {/* Start / End Endpoint Handles */}
                  {(['start', 'end'] as const).map((endKey) => {
                    const pt = endKey === 'start' ? start : end;
                    return (
                      <circle
                        key={endKey}
                        cx={pt.x}
                        cy={pt.y}
                        r={6 / vp.zoom}
                        fill="#14b8a6"
                        stroke="#ffffff"
                        strokeWidth={2 / vp.zoom}
                        style={{ cursor: 'move' }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          interactionRef.current = {
                            mode: 'drag-conn-endpoint',
                            targetId: singleSelected.id,
                            connEnd: endKey,
                            startClient: { x: e.clientX, y: e.clientY },
                            startWorld: clientToWorld(e.clientX, e.clientY),
                            startViewport: { ...vp },
                            initialElements: { [singleSelected.id]: { ...singleSelected } },
                          };
                        }}
                      />
                    );
                  })}
                </>
              );
            })()}

          {/* Magnetic Connection Ports */}
          {!readOnly &&
            activePortElement &&
            (['top', 'right', 'bottom', 'left'] as PortSide[]).map((port) => {
              const pos = getPortPosition(activePortElement, port);
              const isSnapped =
                hoveredPort?.elementId === activePortElement.id && hoveredPort?.port === port;
              return (
                <circle
                  key={`port-${port}`}
                  cx={pos.x}
                  cy={pos.y}
                  r={(isSnapped ? 7 : 5) / vp.zoom}
                  fill={isSnapped ? '#14b8a6' : '#ffffff'}
                  stroke={isSnapped ? '#ffffff' : '#6366f1'}
                  strokeWidth={2 / vp.zoom}
                  className="cursor-crosshair"
                  onPointerDown={(e) => handlePortPointerDown(e, activePortElement.id, port)}
                />
              );
            })}

          {/* Snapped target port indicator while drawing connector */}
          {!readOnly &&
            hoveredPort &&
            hoveredPort.elementId !== activePortElement?.id &&
            (() => {
              const target = displayElements.find((e) => e.id === hoveredPort.elementId);
              if (!target) return null;
              const pos = getPortPosition(target, hoveredPort.port);
              return (
                <circle
                  cx={pos.x}
                  cy={pos.y}
                  r={7 / vp.zoom}
                  fill="#14b8a6"
                  stroke="#ffffff"
                  strokeWidth={2 / vp.zoom}
                  style={{ pointerEvents: 'none' }}
                />
              );
            })()}

          {/* Marquee selection box */}
          {marquee && (
            <rect
              x={Math.min(marquee.start.x, marquee.end.x)}
              y={Math.min(marquee.start.y, marquee.end.y)}
              width={Math.abs(marquee.end.x - marquee.start.x)}
              height={Math.abs(marquee.end.y - marquee.start.y)}
              fill="rgba(99, 102, 241, 0.12)"
              stroke="#6366f1"
              strokeWidth={1.5 / vp.zoom}
              strokeDasharray={`${5 / vp.zoom} ${4 / vp.zoom}`}
              style={{ pointerEvents: 'none' }}
            />
          )}

          {/* Remote Collaborator Selection Rings & Cursors */}
          {!compact &&
            remotePeers?.map((peer) => {
              const peerRings =
                peer.selectedIds && (!peer.canvasId || peer.canvasId === canvas.id)
                  ? peer.selectedIds.map((sid) => {
                      const target = cullResult.elementsById.get(sid);
                      if (!target || target.hidden) return null;
                      return (
                        <g key={`pr-${peer.id}-${sid}`} style={{ pointerEvents: 'none' }}>
                          <rect
                            x={target.x - 4}
                            y={target.y - 4}
                            width={target.width + 8}
                            height={target.height + 8}
                            rx={8}
                            fill="none"
                            stroke={peer.color}
                            strokeWidth={2 / vp.zoom}
                            strokeDasharray={`${5 / vp.zoom} ${3 / vp.zoom}`}
                          />
                        </g>
                      );
                    })
                  : null;
              const cursorEl =
                peer.cursor && (!peer.canvasId || peer.canvasId === canvas.id) ? (
                  <g
                    key={`peer-${peer.id}`}
                    transform={`translate(${peer.cursor.x}, ${peer.cursor.y}) scale(${1 / vp.zoom})`}
                    style={{ pointerEvents: 'none' }}
                  >
                    <path
                      d="M 0 0 L 4 14 L 7.5 8.5 L 13.5 7 Z"
                      fill={peer.color}
                      stroke="#ffffff"
                      strokeWidth={1.2}
                    />
                    <rect
                      x={10}
                      y={10}
                      width={Math.max(44, peer.name.length * 7 + 12)}
                      height={20}
                      rx={6}
                      fill={peer.color}
                    />
                    <text
                      x={16}
                      y={23}
                      fill="#ffffff"
                      fontSize={11}
                      fontWeight={600}
                      fontFamily="Inter, sans-serif"
                    >
                      {peer.name}
                    </text>
                  </g>
                ) : null;
              if (!peerRings && !cursorEl) return null;
              return (
                <React.Fragment key={`peer-grp-${peer.id}`}>
                  {peerRings}
                  {cursorEl}
                </React.Fragment>
              );
            })}
        </g>
      </svg>

      {/* Right-Click Context Menu */}
      {!readOnly && !compact && contextMenu && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
          className="absolute z-40 w-48 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)]/95 backdrop-blur-md shadow-[var(--shadow-lg)] py-1.5 text-xs"
        >
          {contextMenu.targetId ? (
            <>
              <button
                type="button"
                onClick={() => {
                  copySelected();
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] text-[var(--text-primary)] cursor-pointer"
              >
                Copy
              </button>
              <button
                type="button"
                onClick={() => {
                  duplicateSelected();
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] text-[var(--text-primary)] cursor-pointer"
              >
                Duplicate
              </button>
              <button
                type="button"
                onClick={() => {
                  bringToFront(selectedIds);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] text-[var(--text-primary)] cursor-pointer"
              >
                Bring to Front
              </button>
              <button
                type="button"
                onClick={() => {
                  sendToBack(selectedIds);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] text-[var(--text-primary)] cursor-pointer"
              >
                Send to Back
              </button>
              {selectedIds.length >= 2 && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      groupSelected();
                      setContextMenu(null);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] text-[var(--text-primary)] cursor-pointer"
                  >
                    Group
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      applyAutoLayout('LR', true);
                      setContextMenu(null);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] text-[var(--text-primary)] cursor-pointer"
                  >
                    Auto-Layout Selected
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  ungroupSelected();
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] cursor-pointer"
              >
                Ungroup
              </button>
              <button
                type="button"
                onClick={() => {
                  toggleLockSelected();
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] cursor-pointer"
              >
                Toggle Lock
              </button>
              <div className="my-1 border-t border-[var(--border-subtle)]" />
              <button
                type="button"
                onClick={() => {
                  deleteElements(selectedIds);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[var(--danger)]/10 text-[var(--danger)] cursor-pointer"
              >
                Delete
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  pasteClipboard();
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] text-[var(--text-primary)] cursor-pointer"
              >
                Paste
              </button>
              <button
                type="button"
                onClick={() => {
                  imageInputRef.current?.click();
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] text-[var(--text-primary)] cursor-pointer"
              >
                Insert Image...
              </button>
              <div className="my-1 border-t border-[var(--border-subtle)]" />
              <button
                type="button"
                onClick={() => {
                  applyAutoLayout('TB');
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] text-[var(--text-primary)] cursor-pointer"
              >
                Auto-Layout (Top-Down)
              </button>
              <button
                type="button"
                onClick={() => {
                  applyAutoLayout('LR');
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] text-[var(--text-primary)] cursor-pointer"
              >
                Auto-Layout (Left-Right)
              </button>
              <button
                type="button"
                onClick={() => {
                  applyAutoLayout('GRID');
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] text-[var(--text-primary)] cursor-pointer"
              >
                Auto-Layout (Grid)
              </button>
              <div className="my-1 border-t border-[var(--border-subtle)]" />
              <button
                type="button"
                onClick={() => {
                  fitToContent(false);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] cursor-pointer"
              >
                Fit to Screen
              </button>
              {onStartPresentation && (
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    onStartPresentation();
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-[var(--bg-hover)] text-[var(--accent)] font-medium cursor-pointer"
                >
                  Start Presentation
                </button>
              )}
            </>
          )}
        </div>
      )}

      {/* Inline Text Editor Overlay */}
      {!readOnly && editingId && editingScreenRect && (
        <textarea
          ref={editTextareaRef}
          value={editingText}
          onChange={(e) => setEditingText(e.target.value)}
          onBlur={commitTextEdit}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              setEditingId(null);
              setEditingText('');
            } else if (e.key === 'Enter' && !e.shiftKey) {
              const el = displayElements.find((item) => item.id === editingId);
              if (el?.type !== 'sticky' && el?.type !== 'text' && el?.type !== 'uml-class') {
                e.preventDefault();
                commitTextEdit();
              }
            } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              commitTextEdit();
            }
          }}
          style={{
            position: 'absolute',
            left: `${editingScreenRect.left}px`,
            top: `${editingScreenRect.top}px`,
            width: `${editingScreenRect.width}px`,
            height: `${editingScreenRect.height}px`,
            fontSize: `${editingScreenRect.fontSize}px`,
          }}
          className="z-30 p-2 rounded-lg border-2 border-[var(--accent)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-lg resize-none outline-none text-center font-medium leading-snug"
        />
      )}

      {/* Top Floating Canvas Toolbar (single-row scrollable on mobile) */}
      {!readOnly && !compact && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 max-w-[calc(100%-20px)] overflow-x-auto flex flex-nowrap sm:flex-wrap justify-start sm:justify-center items-center gap-0.5 px-1.5 py-1 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)]/92 backdrop-blur-md shadow-[var(--shadow-lg)]">
          {TOOL_ITEMS.map((tool) => {
            const Icon = tool.icon;
            const active = activeTool === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                title={`${tool.label} (${tool.hotkey})`}
                onClick={() => setActiveTool(tool.id)}
                className={`flex items-center justify-center w-8 h-8 sm:w-7 sm:h-7 rounded-lg transition-all cursor-pointer shrink-0 ${
                  active
                    ? 'bg-[var(--accent)] text-white shadow-sm'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              </button>
            );
          })}
        </div>
      )}

      {/* Subtle Floating Style Button when element selected & inspector hidden */}
      {!readOnly && !compact && selectedIds.length > 0 && !rightSidebarOpen && (
        <button
          type="button"
          onClick={toggleRightSidebar}
          title="Open Style Inspector"
          className="absolute top-3.5 right-3.5 z-20 flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)]/92 backdrop-blur-md shadow-[var(--shadow-sm)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--accent)]" />
          <span>Style</span>
        </button>
      )}

      {/* Bottom-left Zoom Bar + Virtualization HUD Pill */}
      {!compact && (
        <div className="absolute bottom-3.5 left-3.5 z-20 flex flex-wrap items-center gap-2 max-w-[calc(100%-28px)]">
          <div className="flex items-center gap-1 px-1.5 py-1 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)]/92 backdrop-blur-md shadow-[var(--shadow-sm)] text-xs">
            <button
              type="button"
              title="Zoom out"
              onClick={() => {
                const nextZoom = clamp(vp.zoom / 1.15, 0.25, 4);
                const nextVp = { ...vp, zoom: nextZoom };
                if (readOnly) setLocalVp(nextVp);
                else setViewport(nextVp, canvas.id);
              }}
              className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              title="Reset zoom to 100%"
              onClick={() => {
                const nextVp = { x: 80, y: 60, zoom: 1 };
                if (readOnly) setLocalVp(nextVp);
                else setViewport(nextVp, canvas.id);
              }}
              className="px-2 h-7 flex items-center justify-center rounded-lg hover:bg-[var(--bg-hover)] font-mono text-[11px] text-[var(--text-primary)] min-w-[46px] cursor-pointer"
            >
              {Math.round(vp.zoom * 100)}%
            </button>
            <button
              type="button"
              title="Zoom in"
              onClick={() => {
                const nextZoom = clamp(vp.zoom * 1.15, 0.25, 4);
                const nextVp = { ...vp, zoom: nextZoom };
                if (readOnly) setLocalVp(nextVp);
                else setViewport(nextVp, canvas.id);
              }}
              className="w-7 h-7 flex items-center justify-center rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <div className="w-px h-4 bg-[var(--border)] mx-0.5" />
            <button
              type="button"
              title="Fit to screen"
              onClick={() => fitToContent(readOnly)}
              className="flex items-center gap-1 px-2 h-7 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Fit</span>
            </button>
          </div>
          {cullResult.totalCount > 28 && (
            <div
              data-testid="virtualization-hud"
              className="flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-[var(--bg-surface)]/92 px-2.5 py-1.5 text-[11px] font-mono text-[var(--text-secondary)] shadow-[var(--shadow-sm)] backdrop-blur-md"
              title="Viewport culling keeps large diagrams fast"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              <span>
                {cullResult.visibleElements.length} / {cullResult.totalCount} visible
              </span>
              {cullResult.isLowDetail && (
                <span className="rounded bg-amber-500/20 px-1 py-0.2 text-[10px] font-semibold text-amber-300">
                  LOD
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Bottom-right Toggleable Interactive Minimap */}
      {!readOnly && !compact && minimapData && (
        showMinimap ? (
          <div className="group absolute bottom-3.5 right-3.5 z-20 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)]/95 backdrop-blur-md shadow-[var(--shadow-sm)] p-1.5 hidden sm:block">
            <button
              type="button"
              onClick={() => setShowMinimap(false)}
              title="Hide minimap"
              aria-label="Hide minimap"
              className="absolute top-2 right-2 z-10 w-5 h-5 flex items-center justify-center rounded-md bg-[var(--bg-surface)]/90 border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] opacity-75 group-hover:opacity-100 transition-opacity cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
            <svg
              width={minimapData.mapW}
              height={minimapData.mapH}
              className="block rounded-lg bg-[var(--canvas-bg)] cursor-pointer"
              onPointerDown={handleMinimapPointerDown}
            >
              {minimapData.rects.map((r) => (
                <rect
                  key={`mm-${r.id}`}
                  x={r.x * minimapData.scale + minimapData.ox}
                  y={r.y * minimapData.scale + minimapData.oy}
                  width={Math.max(2, r.w * minimapData.scale)}
                  height={Math.max(2, r.h * minimapData.scale)}
                  rx={1}
                  fill={r.isConnector ? 'none' : r.stroke}
                  stroke={r.stroke}
                  strokeWidth={0.8}
                  opacity={r.isFrame ? 0.3 : 0.75}
                />
              ))}
              <rect
                x={minimapData.viewRect.x}
                y={minimapData.viewRect.y}
                width={Math.max(8, minimapData.viewRect.w)}
                height={Math.max(8, minimapData.viewRect.h)}
                fill="rgba(99, 102, 241, 0.14)"
                stroke="#818cf8"
                strokeWidth={1.2}
                rx={2}
              />
            </svg>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setShowMinimap(true)}
            title="Show minimap"
            aria-label="Show minimap"
            className="absolute bottom-3.5 right-3.5 z-20 hidden sm:flex items-center justify-center w-9 h-9 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)]/92 backdrop-blur-md shadow-[var(--shadow-sm)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
          >
            <MapIcon className="w-4 h-4" />
          </button>
        )
      )}
    </div>
  );
};

export default CanvasViewport;
