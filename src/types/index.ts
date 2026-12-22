export type RenderStyle = 'sketch' | 'crisp';
export type FillStyle = 'solid' | 'hachure' | 'cross-hatch' | 'none';
export type StrokeDash = 'solid' | 'dashed' | 'dotted';
export type ConnectorRouting = 'orthogonal' | 'curved' | 'straight';
export type ArrowHead = 'none' | 'arrow' | 'triangle' | 'diamond' | 'circle';
export type PortSide = 'top' | 'right' | 'bottom' | 'left';

export type ShapeType =
  | 'rect'
  | 'rounded-rect'
  | 'ellipse'
  | 'diamond'
  | 'triangle'
  | 'cylinder'
  | 'cloud'
  | 'parallelogram'
  | 'hexagon'
  | 'sticky'
  | 'text'
  | 'freepath'
  | 'frame'
  | 'note-card'
  | 'connector'
  | 'uml-class'
  | 'server'
  | 'database'
  | 'client'
  | 'queue'
  | 'image';

export type ToolType =
  | 'select'
  | 'hand'
  | 'rect'
  | 'diamond'
  | 'ellipse'
  | 'connector'
  | 'line'
  | 'freepath'
  | 'text'
  | 'sticky'
  | 'frame'
  | 'note-card'
  | 'eraser';

export type WorkspaceView = 'canvas' | 'split' | 'markdown' | 'graph';

export interface ElementBinding {
  elementId: string;
  port: PortSide;
}

export interface CanvasElement {
  id: string;
  type: ShapeType;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
  text: string;
  subtext?: string;
  renderStyle: RenderStyle;
  roughness: number;
  seed: number;
  strokeColor: string;
  fillColor: string;
  fillStyle: FillStyle;
  strokeWidth: number;
  strokeDash: StrokeDash;
  opacity: number;
  borderRadius?: number;
  fontFamily: 'sketch' | 'sans' | 'mono';
  fontSize: number;
  textAlign: 'left' | 'center' | 'right';
  points?: Array<{ x: number; y: number }>;
  waypoints?: Array<{ x: number; y: number }>;
  imageDataUrl?: string;
  imageAspectRatio?: number;
  startBinding?: ElementBinding | null;
  endBinding?: ElementBinding | null;
  startPoint?: { x: number; y: number };
  endPoint?: { x: number; y: number };
  routing?: ConnectorRouting;
  startArrow?: ArrowHead;
  endArrow?: ArrowHead;
  groupId?: string | null;
  locked?: boolean;
  hidden?: boolean;
  linkedNoteId?: string | null;
}

export interface CanvasViewportState {
  x: number;
  y: number;
  zoom: number;
}

export interface CanvasDocument {
  id: string;
  title: string;
  folderId: string | null;
  elements: CanvasElement[];
  background: string;
  gridType: 'dots' | 'lines' | 'none';
  gridSize: number;
  snapToGrid: boolean;
  defaultRenderStyle: RenderStyle;
  viewport: CanvasViewportState;
  updatedAt: number;
}

export interface NoteDocument {
  id: string;
  title: string;
  folderId: string | null;
  content: string;
  tags: string[];
  updatedAt: number;
}

export interface VaultFolder {
  id: string;
  name: string;
  parentId: string | null;
  collapsed?: boolean;
}

export interface GraphNode {
  id: string;
  refId: string;
  kind: 'note' | 'canvas' | 'tag';
  label: string;
  degree: number;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  kind: 'wikilink' | 'embed' | 'canvas-link' | 'tag';
}

export interface WorkspaceSnapshot {
  id: string;
  targetType: 'canvas' | 'note';
  targetId: string;
  label: string;
  createdAt: number;
  data: CanvasElement[] | string;
}

export interface AiSettings {
  provider: 'local' | 'gemini' | 'openai';
  apiKey: string;
  model: string;
}

export type CollabConnectionStatus =
  | 'disconnected'
  | 'offline'
  | 'connecting'
  | 'reconnecting'
  | 'synced';

export interface RemotePeer {
  id: string;
  name: string;
  color: string;
  cursor?: { x: number; y: number };
  canvasId?: string;
  noteId?: string;
  view?: WorkspaceView;
  selectedIds?: string[];
  status?: 'active' | 'idle';
  lastSeen: number;
}
