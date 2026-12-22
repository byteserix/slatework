import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  AiSettings,
  CanvasDocument,
  CanvasElement,
  CanvasViewportState,
  NoteDocument,
  RenderStyle,
  ToolType,
  VaultFolder,
  WorkspaceSnapshot,
  WorkspaceView,
} from '../types';
import {
  STARTER_CANVASES,
  STARTER_FOLDERS,
  STARTER_NOTES,
} from '../data/starterVault';
import { CANVAS_TEMPLATES, NOTE_TEMPLATES } from '../data/canvasTemplates';
import { computeAutoLayout, LayoutDirection } from '../utils/autoLayout';
import { computeConnectorEndpoints } from '../utils/geometry';
import { extractTags, rewriteNoteReferences } from '../utils/links';
import { clearRecoveryCheckpoint, RecoveryCheckpoint } from '../utils/persistence';

export type CanvasSettingsPatch = Partial<
  Pick<
    CanvasDocument,
    'background' | 'gridType' | 'gridSize' | 'snapToGrid' | 'defaultRenderStyle' | 'title'
  >
>;

export interface HistoryEntry<T> {
  snapshot: T;
  label: string;
  timestamp: number;
  settings?: CanvasSettingsPatch;
}

export interface HistoryStack {
  past: HistoryEntry<CanvasElement[]>[];
  future: HistoryEntry<CanvasElement[]>[];
}

export interface NoteHistoryStack {
  past: HistoryEntry<string>[];
  future: HistoryEntry<string>[];
}

export type SaveStatus = 'saved' | 'saving' | 'dirty' | 'error';

const MAX_HISTORY_ENTRIES = 60;
const NOTE_UNDO_COALESCE_MS = 1400;

export interface WorkspaceState {
  theme: 'dark' | 'light';
  activeView: WorkspaceView;
  activeCanvasId: string;
  activeNoteId: string;
  activeTool: ToolType;
  selectedIds: string[];
  leftTab: 'vault' | 'shapes';
  leftSidebarOpen: boolean;
  rightSidebarOpen: boolean;
  notes: NoteDocument[];
  canvases: CanvasDocument[];
  folders: VaultFolder[];
  history: Record<string, HistoryStack>;
  noteHistory: Record<string, NoteHistoryStack>;
  clipboard: CanvasElement[];
  activeTagFilter: string | null;
  searchQuery: string;
  toast: string | null;
  snapshots: WorkspaceSnapshot[];
  aiSettings: AiSettings;
  saveStatus: SaveStatus;
  lastSavedAt: number | null;
  pendingRecovery: RecoveryCheckpoint | null;
  exportModalOpen: boolean;
  shortcutsModalOpen: boolean;

  // View & UI actions
  setTheme: (theme: 'dark' | 'light') => void;
  setActiveView: (view: WorkspaceView) => void;
  setActiveCanvas: (id: string) => void;
  setActiveNote: (id: string) => void;
  setActiveTool: (tool: ToolType) => void;
  setSelectedIds: (ids: string[]) => void;
  setLeftTab: (tab: 'vault' | 'shapes') => void;
  toggleLeftSidebar: () => void;
  toggleRightSidebar: () => void;
  setActiveTagFilter: (tag: string | null) => void;
  setSearchQuery: (q: string) => void;
  showToast: (msg: string | null) => void;
  setSaveStatus: (status: SaveStatus, savedAt?: number) => void;
  setPendingRecovery: (checkpoint: RecoveryCheckpoint | null) => void;
  restorePendingRecovery: () => void;
  dismissPendingRecovery: () => void;
  setExportModalOpen: (open: boolean) => void;
  setShortcutsModalOpen: (open: boolean) => void;

  // Canvas Element CRUD
  addElement: (
    el: CanvasElement,
    recordHistory?: boolean,
    selectAfterAdd?: boolean,
  ) => void;
  updateElements: (
    updates: Array<{ id: string; patch: Partial<CanvasElement> }>,
    recordHistory?: boolean,
    label?: string,
  ) => void;
  deleteElements: (ids: string[]) => void;
  duplicateSelected: () => void;
  copySelected: () => void;
  pasteClipboard: () => void;
  undo: (target?: 'canvas' | 'note' | 'auto') => void;
  redo: (target?: 'canvas' | 'note' | 'auto') => void;
  undoCanvas: () => void;
  redoCanvas: () => void;
  undoNote: () => void;
  redoNote: () => void;
  setViewport: (viewport: Partial<CanvasViewportState>, canvasId?: string) => void;
  updateCanvasSettings: (patch: CanvasSettingsPatch, recordHistory?: boolean) => void;

  // Arrange & Layer actions
  bringToFront: (ids: string[]) => void;
  sendToBack: (ids: string[]) => void;
  bringForward: (ids: string[]) => void;
  sendBackward: (ids: string[]) => void;
  alignSelected: (
    dir: 'left' | 'center-x' | 'right' | 'top' | 'center-y' | 'bottom',
  ) => void;
  distributeSelected: (axis: 'horizontal' | 'vertical') => void;
  groupSelected: () => void;
  ungroupSelected: () => void;
  toggleLockSelected: () => void;
  toggleHideElement: (id: string) => void;

  // Vault CRUD
  createNote: (title: string, folderId?: string | null, initialContent?: string) => NoteDocument;
  updateNoteContent: (id: string, content: string, recordHistory?: boolean, label?: string) => void;
  renameNote: (id: string, title: string) => void;
  deleteNote: (id: string) => void;
  createCanvas: (
    title: string,
    folderId?: string | null,
    renderStyle?: RenderStyle,
  ) => CanvasDocument;
  renameCanvas: (id: string, title: string) => void;
  deleteCanvas: (id: string) => void;
  createFolder: (name: string, parentId?: string | null) => VaultFolder;
  toggleFolderCollapse: (id: string) => void;
  deleteFolder: (id: string) => void;
  openOrCreateNoteByTitle: (title: string) => NoteDocument;
  exportVaultJson: () => string;
  importVaultJson: (jsonStr: string) => boolean;
  resetStarterVault: () => void;

  // Power Suite actions
  saveSnapshot: (targetType: 'canvas' | 'note', targetId: string, label?: string) => void;
  restoreSnapshot: (snapshotId: string) => void;
  deleteSnapshot: (snapshotId: string) => void;
  updateAiSettings: (patch: Partial<AiSettings>) => void;
  replaceCanvasElements: (
    canvasId: string,
    elements: CanvasElement[],
    recordHistory?: boolean,
  ) => void;
  applyAutoLayout: (direction: LayoutDirection, onlySelected?: boolean) => void;
  openOrCreateDailyNote: (date?: Date) => NoteDocument;
  createCanvasFromTemplate: (templateId: string) => CanvasDocument | null;
  importWorkspaceState: (data: {
    folders: VaultFolder[];
    notes: NoteDocument[];
    canvases: CanvasDocument[];
  }) => void;
}

const cloneElements = (els: CanvasElement[]): CanvasElement[] =>
  JSON.parse(JSON.stringify(els));

const uid = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

function extractCanvasSettings(canvas: CanvasDocument): CanvasSettingsPatch {
  return {
    background: canvas.background,
    gridType: canvas.gridType,
    gridSize: canvas.gridSize,
    snapToGrid: canvas.snapToGrid,
    defaultRenderStyle: canvas.defaultRenderStyle,
    title: canvas.title,
  };
}

function pushHistory(
  history: Record<string, HistoryStack>,
  canvasId: string,
  prevElements: CanvasElement[],
  label = 'Edit canvas',
  settings?: CanvasSettingsPatch,
): Record<string, HistoryStack> {
  const existing = history[canvasId] || { past: [], future: [] };
  const entry: HistoryEntry<CanvasElement[]> = {
    snapshot: cloneElements(prevElements),
    label,
    timestamp: Date.now(),
    ...(settings ? { settings } : {}),
  };
  const nextPast = [...existing.past, entry].slice(-MAX_HISTORY_ENTRIES);
  return {
    ...history,
    [canvasId]: { past: nextPast, future: [] },
  };
}

function pushNoteHistory(
  noteHistory: Record<string, NoteHistoryStack>,
  noteId: string,
  prevContent: string,
  label = 'Edit note',
  coalesce = true,
): Record<string, NoteHistoryStack> {
  const now = Date.now();
  const existing = noteHistory[noteId] || { past: [], future: [] };
  const last = existing.past[existing.past.length - 1];
  if (
    coalesce &&
    last &&
    last.label === label &&
    now - last.timestamp < NOTE_UNDO_COALESCE_MS
  ) {
    // Keep the snapshot from the start of the burst, refresh timestamp, clear future
    const nextPast = existing.past.slice(0, -1).concat({
      ...last,
      timestamp: now,
    });
    return {
      ...noteHistory,
      [noteId]: { past: nextPast, future: [] },
    };
  }
  const entry: HistoryEntry<string> = {
    snapshot: prevContent,
    label,
    timestamp: now,
  };
  return {
    ...noteHistory,
    [noteId]: {
      past: [...existing.past, entry].slice(-MAX_HISTORY_ENTRIES),
      future: [],
    },
  };
}

export function resolveHistoryTarget(
  state: Pick<WorkspaceState, 'activeView'>,
  target: 'canvas' | 'note' | 'auto' = 'auto',
): 'canvas' | 'note' {
  if (target === 'canvas' || target === 'note') return target;
  return state.activeView === 'markdown' ? 'note' : 'canvas';
}

export function selectCanUndo(state: WorkspaceState, target: 'canvas' | 'note' | 'auto' = 'auto'): boolean {
  const kind = resolveHistoryTarget(state, target);
  if (kind === 'note') {
    const stack = state.noteHistory[state.activeNoteId];
    return Boolean(stack && stack.past.length > 0);
  }
  const stack = state.history[state.activeCanvasId];
  return Boolean(stack && stack.past.length > 0);
}

export function selectCanRedo(state: WorkspaceState, target: 'canvas' | 'note' | 'auto' = 'auto'): boolean {
  const kind = resolveHistoryTarget(state, target);
  if (kind === 'note') {
    const stack = state.noteHistory[state.activeNoteId];
    return Boolean(stack && stack.future.length > 0);
  }
  const stack = state.history[state.activeCanvasId];
  return Boolean(stack && stack.future.length > 0);
}

export function selectUndoLabel(state: WorkspaceState, target: 'canvas' | 'note' | 'auto' = 'auto'): string | null {
  const kind = resolveHistoryTarget(state, target);
  const stack =
    kind === 'note' ? state.noteHistory[state.activeNoteId] : state.history[state.activeCanvasId];
  if (!stack || stack.past.length === 0) return null;
  return stack.past[stack.past.length - 1].label;
}

export function selectRedoLabel(state: WorkspaceState, target: 'canvas' | 'note' | 'auto' = 'auto'): string | null {
  const kind = resolveHistoryTarget(state, target);
  const stack =
    kind === 'note' ? state.noteHistory[state.activeNoteId] : state.history[state.activeCanvasId];
  if (!stack || stack.future.length === 0) return null;
  return stack.future[0].label;
}

export const useWorkspaceStore = create<WorkspaceState>()(
  persist(
    (set, get) => ({
      theme: 'dark',
      activeView: 'canvas',
      activeCanvasId: STARTER_CANVASES[0].id,
      activeNoteId: STARTER_NOTES[0].id,
      activeTool: 'select',
      selectedIds: [],
      leftTab: 'vault',
      leftSidebarOpen: true,
      rightSidebarOpen: false,
      notes: STARTER_NOTES,
      canvases: STARTER_CANVASES,
      folders: STARTER_FOLDERS,
      history: {},
      noteHistory: {},
      clipboard: [],
      activeTagFilter: null,
      searchQuery: '',
      toast: null,
      snapshots: [],
      aiSettings: {
        provider: 'local',
        apiKey: '',
        model: 'gemini-2.5-flash',
      },
      saveStatus: 'saved',
      lastSavedAt: Date.now(),
      pendingRecovery: null,
      exportModalOpen: false,
      shortcutsModalOpen: false,

      setTheme: (theme) => set({ theme }),
      setActiveView: (activeView) => set({ activeView }),
      setActiveCanvas: (id) =>
        set((state) => ({
          activeCanvasId: id,
          selectedIds: [],
          activeView:
            state.activeView === 'markdown' || state.activeView === 'graph'
              ? 'canvas'
              : state.activeView,
        })),
      setActiveNote: (id) =>
        set((state) => ({
          activeNoteId: id,
          activeView:
            state.activeView === 'canvas' || state.activeView === 'graph'
              ? 'markdown'
              : state.activeView,
        })),
      setActiveTool: (activeTool) =>
        set((state) => ({
          activeTool,
          selectedIds:
            activeTool === 'freepath' || activeTool === 'eraser'
              ? []
              : state.selectedIds,
        })),
      setSelectedIds: (selectedIds) => set({ selectedIds }),
      setLeftTab: (leftTab) => set({ leftTab, leftSidebarOpen: true }),
      toggleLeftSidebar: () =>
        set((s) => ({ leftSidebarOpen: !s.leftSidebarOpen })),
      toggleRightSidebar: () =>
        set((s) => ({ rightSidebarOpen: !s.rightSidebarOpen })),
      setActiveTagFilter: (activeTagFilter) => set({ activeTagFilter }),
      setSearchQuery: (searchQuery) => set({ searchQuery }),
      showToast: (toast) => set({ toast }),
      setSaveStatus: (saveStatus, savedAt) =>
        set((state) => ({
          saveStatus,
          lastSavedAt: savedAt ?? state.lastSavedAt,
        })),
      setPendingRecovery: (pendingRecovery) => set({ pendingRecovery }),
      restorePendingRecovery: () => {
        const pending = get().pendingRecovery;
        if (!pending) return;
        const { workspace } = pending;
        set({
          folders: workspace.folders,
          notes: workspace.notes,
          canvases: workspace.canvases,
          activeCanvasId: workspace.activeCanvasId || workspace.canvases[0]?.id || '',
          activeNoteId: workspace.activeNoteId || workspace.notes[0]?.id || '',
          pendingRecovery: null,
          saveStatus: 'saved',
          lastSavedAt: Date.now(),
          selectedIds: [],
          history: {},
          noteHistory: {},
          toast: 'Recovered unsaved session changes',
        });
        clearRecoveryCheckpoint();
      },
      dismissPendingRecovery: () => {
        clearRecoveryCheckpoint();
        set({ pendingRecovery: null });
      },
      setExportModalOpen: (exportModalOpen) => set({ exportModalOpen }),
      setShortcutsModalOpen: (shortcutsModalOpen) => set({ shortcutsModalOpen }),

      addElement: (el, recordHistory = true, selectAfterAdd = true) =>
        set((state) => {
          const idx = state.canvases.findIndex((c) => c.id === state.activeCanvasId);
          if (idx === -1) return state;
          const canvas = state.canvases[idx];
          const nextHistory = recordHistory
            ? pushHistory(state.history, canvas.id, canvas.elements, `Add ${el.type}`)
            : state.history;
          const updatedCanvas: CanvasDocument = {
            ...canvas,
            elements: [...canvas.elements, el],
            updatedAt: Date.now(),
          };
          const canvases = [...state.canvases];
          canvases[idx] = updatedCanvas;
          return {
            canvases,
            history: nextHistory,
            saveStatus: 'dirty',
            selectedIds: selectAfterAdd ? [el.id] : state.selectedIds,
          };
        }),

      updateElements: (updates, recordHistory = true, label = 'Update elements') =>
        set((state) => {
          if (updates.length === 0) return state;
          const idx = state.canvases.findIndex((c) => c.id === state.activeCanvasId);
          if (idx === -1) return state;
          const canvas = state.canvases[idx];
          const patchMap = new Map(updates.map((u) => [u.id, u.patch]));
          const nextHistory = recordHistory
            ? pushHistory(state.history, canvas.id, canvas.elements, label)
            : state.history;

          const nextElements = canvas.elements.map((el) => {
            const patch = patchMap.get(el.id);
            return patch ? { ...el, ...patch } : el;
          });

          const canvases = [...state.canvases];
          canvases[idx] = {
            ...canvas,
            elements: nextElements,
            updatedAt: Date.now(),
          };
          return { canvases, history: nextHistory, saveStatus: 'dirty' };
        }),

      deleteElements: (ids) =>
        set((state) => {
          if (ids.length === 0) return state;
          const idx = state.canvases.findIndex((c) => c.id === state.activeCanvasId);
          if (idx === -1) return state;
          const canvas = state.canvases[idx];
          const idSet = new Set(ids);
          const nextHistory = pushHistory(
            state.history,
            canvas.id,
            canvas.elements,
            `Delete ${ids.length} item${ids.length === 1 ? '' : 's'}`,
          );

          // Pin dangling connector endpoints before removing target shapes so arrows stay in place
          const nextElements = canvas.elements
            .filter((el) => !idSet.has(el.id))
            .map((el) => {
              if (el.type !== 'connector') return el;
              const startDeleted = Boolean(el.startBinding?.elementId && idSet.has(el.startBinding.elementId));
              const endDeleted = Boolean(el.endBinding?.elementId && idSet.has(el.endBinding.elementId));
              if (!startDeleted && !endDeleted) return el;
              const { start, end } = computeConnectorEndpoints(el, canvas.elements);
              const nextStart = startDeleted ? start : el.startPoint ?? start;
              const nextEnd = endDeleted ? end : el.endPoint ?? end;
              return {
                ...el,
                startBinding: startDeleted ? null : el.startBinding,
                endBinding: endDeleted ? null : el.endBinding,
                startPoint: nextStart,
                endPoint: nextEnd,
                x: Math.min(nextStart.x, nextEnd.x),
                y: Math.min(nextStart.y, nextEnd.y),
                width: Math.max(2, Math.abs(nextEnd.x - nextStart.x)),
                height: Math.max(2, Math.abs(nextEnd.y - nextStart.y)),
              };
            });

          const canvases = [...state.canvases];
          canvases[idx] = {
            ...canvas,
            elements: nextElements,
            updatedAt: Date.now(),
          };
          return {
            canvases,
            history: nextHistory,
            saveStatus: 'dirty',
            selectedIds: state.selectedIds.filter((id) => !idSet.has(id)),
          };
        }),

      duplicateSelected: () => {
        const state = get();
        const canvas = state.canvases.find((c) => c.id === state.activeCanvasId);
        if (!canvas || state.selectedIds.length === 0) return;
        const selectedSet = new Set(state.selectedIds);
        const clones = canvas.elements
          .filter((el) => selectedSet.has(el.id))
          .map((el) => ({
            ...JSON.parse(JSON.stringify(el)),
            id: uid('el'),
            seed: Math.floor(Math.random() * 100000),
            x: el.x + 28,
            y: el.y + 28,
            startBinding: null,
            endBinding: null,
          }));
        if (clones.length === 0) return;
        set((s) => {
          const idx = s.canvases.findIndex((c) => c.id === s.activeCanvasId);
          if (idx === -1) return s;
          const cur = s.canvases[idx];
          const nextHistory = pushHistory(s.history, cur.id, cur.elements, `Duplicate ${clones.length} item${clones.length === 1 ? '' : 's'}`);
          const canvases = [...s.canvases];
          canvases[idx] = {
            ...cur,
            elements: [...cur.elements, ...clones],
            updatedAt: Date.now(),
          };
          return {
            canvases,
            history: nextHistory,
            saveStatus: 'dirty',
            selectedIds: clones.map((c) => c.id),
          };
        });
      },

      copySelected: () => {
        const state = get();
        const canvas = state.canvases.find((c) => c.id === state.activeCanvasId);
        if (!canvas || state.selectedIds.length === 0) return;
        const selectedSet = new Set(state.selectedIds);
        const copied = cloneElements(
          canvas.elements.filter((el) => selectedSet.has(el.id)),
        );
        set({ clipboard: copied, toast: `Copied ${copied.length} item(s)` });
      },

      pasteClipboard: () =>
        set((state) => {
          if (state.clipboard.length === 0) return state;
          const idx = state.canvases.findIndex((c) => c.id === state.activeCanvasId);
          if (idx === -1) return state;
          const canvas = state.canvases[idx];
          const pasted = state.clipboard.map((el) => ({
            ...JSON.parse(JSON.stringify(el)),
            id: uid('el'),
            seed: Math.floor(Math.random() * 100000),
            x: el.x + 32,
            y: el.y + 32,
            startBinding: null,
            endBinding: null,
          }));
          const nextHistory = pushHistory(state.history, canvas.id, canvas.elements, `Paste ${pasted.length} item${pasted.length === 1 ? '' : 's'}`);
          const canvases = [...state.canvases];
          canvases[idx] = {
            ...canvas,
            elements: [...canvas.elements, ...pasted],
            updatedAt: Date.now(),
          };
          return {
            canvases,
            history: nextHistory,
            saveStatus: 'dirty',
            selectedIds: pasted.map((p) => p.id),
          };
        }),

      undo: (target = 'auto') => {
        const kind = resolveHistoryTarget(get(), target);
        if (kind === 'note') get().undoNote();
        else get().undoCanvas();
      },

      redo: (target = 'auto') => {
        const kind = resolveHistoryTarget(get(), target);
        if (kind === 'note') get().redoNote();
        else get().redoCanvas();
      },

      undoCanvas: () =>
        set((state) => {
          const idx = state.canvases.findIndex((c) => c.id === state.activeCanvasId);
          if (idx === -1) return state;
          const canvas = state.canvases[idx];
          const stack = state.history[canvas.id];
          if (!stack || stack.past.length === 0) return state;
          const previous = stack.past[stack.past.length - 1];
          const nextPast = stack.past.slice(0, -1);
          const futureEntry: HistoryEntry<CanvasElement[]> = {
            snapshot: cloneElements(canvas.elements),
            label: previous.label,
            timestamp: Date.now(),
            ...(previous.settings ? { settings: extractCanvasSettings(canvas) } : {}),
          };
          const nextFuture = [futureEntry, ...stack.future].slice(0, MAX_HISTORY_ENTRIES);
          const canvases = [...state.canvases];
          canvases[idx] = {
            ...canvas,
            ...(previous.settings ? previous.settings : {}),
            elements: cloneElements(previous.snapshot),
            updatedAt: Date.now(),
          };
          return {
            canvases,
            saveStatus: 'dirty',
            selectedIds: [],
            history: {
              ...state.history,
              [canvas.id]: { past: nextPast, future: nextFuture },
            },
          };
        }),

      redoCanvas: () =>
        set((state) => {
          const idx = state.canvases.findIndex((c) => c.id === state.activeCanvasId);
          if (idx === -1) return state;
          const canvas = state.canvases[idx];
          const stack = state.history[canvas.id];
          if (!stack || stack.future.length === 0) return state;
          const next = stack.future[0];
          const nextFuture = stack.future.slice(1);
          const pastEntry: HistoryEntry<CanvasElement[]> = {
            snapshot: cloneElements(canvas.elements),
            label: next.label,
            timestamp: Date.now(),
            ...(next.settings ? { settings: extractCanvasSettings(canvas) } : {}),
          };
          const nextPast = [...stack.past, pastEntry].slice(-MAX_HISTORY_ENTRIES);
          const canvases = [...state.canvases];
          canvases[idx] = {
            ...canvas,
            ...(next.settings ? next.settings : {}),
            elements: cloneElements(next.snapshot),
            updatedAt: Date.now(),
          };
          return {
            canvases,
            saveStatus: 'dirty',
            selectedIds: [],
            history: {
              ...state.history,
              [canvas.id]: { past: nextPast, future: nextFuture },
            },
          };
        }),

      undoNote: () =>
        set((state) => {
          const noteId = state.activeNoteId;
          const note = state.notes.find((n) => n.id === noteId);
          const stack = state.noteHistory[noteId];
          if (!note || !stack || stack.past.length === 0) return state;
          const prev = stack.past[stack.past.length - 1];
          const nextPast = stack.past.slice(0, -1);
          const futureEntry: HistoryEntry<string> = {
            snapshot: note.content,
            label: prev.label,
            timestamp: Date.now(),
          };
          const nextFuture = [futureEntry, ...stack.future].slice(0, MAX_HISTORY_ENTRIES);
          return {
            notes: state.notes.map((n) =>
              n.id === noteId
                ? {
                    ...n,
                    content: prev.snapshot,
                    tags: extractTags(prev.snapshot),
                    updatedAt: Date.now(),
                  }
                : n,
            ),
            saveStatus: 'dirty',
            noteHistory: {
              ...state.noteHistory,
              [noteId]: { past: nextPast, future: nextFuture },
            },
          };
        }),

      redoNote: () =>
        set((state) => {
          const noteId = state.activeNoteId;
          const note = state.notes.find((n) => n.id === noteId);
          const stack = state.noteHistory[noteId];
          if (!note || !stack || stack.future.length === 0) return state;
          const next = stack.future[0];
          const nextFuture = stack.future.slice(1);
          const pastEntry: HistoryEntry<string> = {
            snapshot: note.content,
            label: next.label,
            timestamp: Date.now(),
          };
          const nextPast = [...stack.past, pastEntry].slice(-MAX_HISTORY_ENTRIES);
          return {
            notes: state.notes.map((n) =>
              n.id === noteId
                ? {
                    ...n,
                    content: next.snapshot,
                    tags: extractTags(next.snapshot),
                    updatedAt: Date.now(),
                  }
                : n,
            ),
            saveStatus: 'dirty',
            noteHistory: {
              ...state.noteHistory,
              [noteId]: { past: nextPast, future: nextFuture },
            },
          };
        }),

      setViewport: (viewport, canvasId) =>
        set((state) => {
          const targetId = canvasId || state.activeCanvasId;
          const idx = state.canvases.findIndex((c) => c.id === targetId);
          if (idx === -1) return state;
          const canvas = state.canvases[idx];
          const canvases = [...state.canvases];
          canvases[idx] = {
            ...canvas,
            viewport: { ...canvas.viewport, ...viewport },
          };
          return { canvases };
        }),

      updateCanvasSettings: (patch, recordHistory = true) =>
        set((state) => {
          const idx = state.canvases.findIndex((c) => c.id === state.activeCanvasId);
          if (idx === -1) return state;
          const canvas = state.canvases[idx];
          const nextHistory = recordHistory
            ? pushHistory(
                state.history,
                canvas.id,
                canvas.elements,
                'Canvas settings',
                extractCanvasSettings(canvas),
              )
            : state.history;
          const canvases = [...state.canvases];
          canvases[idx] = {
            ...canvas,
            ...patch,
            updatedAt: Date.now(),
          };
          return { canvases, history: nextHistory, saveStatus: 'dirty' };
        }),

      bringToFront: (ids) =>
        set((state) => {
          const idx = state.canvases.findIndex((c) => c.id === state.activeCanvasId);
          if (idx === -1 || ids.length === 0) return state;
          const canvas = state.canvases[idx];
          const setIds = new Set(ids);
          const rest = canvas.elements.filter((e) => !setIds.has(e.id));
          const moved = canvas.elements.filter((e) => setIds.has(e.id));
          const nextHistory = pushHistory(state.history, canvas.id, canvas.elements, 'Bring to front');
          const canvases = [...state.canvases];
          canvases[idx] = { ...canvas, elements: [...rest, ...moved], updatedAt: Date.now() };
          return { canvases, history: nextHistory, saveStatus: 'dirty' };
        }),

      sendToBack: (ids) =>
        set((state) => {
          const idx = state.canvases.findIndex((c) => c.id === state.activeCanvasId);
          if (idx === -1 || ids.length === 0) return state;
          const canvas = state.canvases[idx];
          const setIds = new Set(ids);
          const rest = canvas.elements.filter((e) => !setIds.has(e.id));
          const moved = canvas.elements.filter((e) => setIds.has(e.id));
          const nextHistory = pushHistory(state.history, canvas.id, canvas.elements, 'Send to back');
          const canvases = [...state.canvases];
          canvases[idx] = { ...canvas, elements: [...moved, ...rest], updatedAt: Date.now() };
          return { canvases, history: nextHistory, saveStatus: 'dirty' };
        }),

      bringForward: (ids) =>
        set((state) => {
          const idx = state.canvases.findIndex((c) => c.id === state.activeCanvasId);
          if (idx === -1 || ids.length === 0) return state;
          const canvas = state.canvases[idx];
          const setIds = new Set(ids);
          const arr = [...canvas.elements];
          for (let i = arr.length - 2; i >= 0; i--) {
            if (setIds.has(arr[i].id) && !setIds.has(arr[i + 1].id)) {
              const tmp = arr[i];
              arr[i] = arr[i + 1];
              arr[i + 1] = tmp;
            }
          }
          const nextHistory = pushHistory(state.history, canvas.id, canvas.elements, 'Bring forward');
          const canvases = [...state.canvases];
          canvases[idx] = { ...canvas, elements: arr, updatedAt: Date.now() };
          return { canvases, history: nextHistory, saveStatus: 'dirty' };
        }),

      sendBackward: (ids) =>
        set((state) => {
          const idx = state.canvases.findIndex((c) => c.id === state.activeCanvasId);
          if (idx === -1 || ids.length === 0) return state;
          const canvas = state.canvases[idx];
          const setIds = new Set(ids);
          const arr = [...canvas.elements];
          for (let i = 1; i < arr.length; i++) {
            if (setIds.has(arr[i].id) && !setIds.has(arr[i - 1].id)) {
              const tmp = arr[i];
              arr[i] = arr[i - 1];
              arr[i - 1] = tmp;
            }
          }
          const nextHistory = pushHistory(state.history, canvas.id, canvas.elements, 'Send backward');
          const canvases = [...state.canvases];
          canvases[idx] = { ...canvas, elements: arr, updatedAt: Date.now() };
          return { canvases, history: nextHistory, saveStatus: 'dirty' };
        }),

      alignSelected: (dir) =>
        set((state) => {
          const idx = state.canvases.findIndex((c) => c.id === state.activeCanvasId);
          if (idx === -1 || state.selectedIds.length < 2) return state;
          const canvas = state.canvases[idx];
          const setIds = new Set(state.selectedIds);
          const selected = canvas.elements.filter((e) => setIds.has(e.id));
          if (selected.length < 2) return state;

          const minX = Math.min(...selected.map((e) => e.x));
          const maxX = Math.max(...selected.map((e) => e.x + e.width));
          const minY = Math.min(...selected.map((e) => e.y));
          const maxY = Math.max(...selected.map((e) => e.y + e.height));
          const midX = (minX + maxX) / 2;
          const midY = (minY + maxY) / 2;

          const nextHistory = pushHistory(state.history, canvas.id, canvas.elements, `Align ${dir}`);
          const nextElements = canvas.elements.map((el) => {
            if (!setIds.has(el.id) || el.locked) return el;
            switch (dir) {
              case 'left':
                return { ...el, x: minX };
              case 'center-x':
                return { ...el, x: midX - el.width / 2 };
              case 'right':
                return { ...el, x: maxX - el.width };
              case 'top':
                return { ...el, y: minY };
              case 'center-y':
                return { ...el, y: midY - el.height / 2 };
              case 'bottom':
                return { ...el, y: maxY - el.height };
            }
          });
          const canvases = [...state.canvases];
          canvases[idx] = { ...canvas, elements: nextElements, updatedAt: Date.now() };
          return { canvases, history: nextHistory, saveStatus: 'dirty' };
        }),

      distributeSelected: (axis) =>
        set((state) => {
          const idx = state.canvases.findIndex((c) => c.id === state.activeCanvasId);
          if (idx === -1 || state.selectedIds.length < 3) return state;
          const canvas = state.canvases[idx];
          const setIds = new Set(state.selectedIds);
          const selected = canvas.elements
            .filter((e) => setIds.has(e.id))
            .sort((a, b) => (axis === 'horizontal' ? a.x - b.x : a.y - b.y));
          if (selected.length < 3) return state;

          const posMap = new Map<string, { x?: number; y?: number }>();
          if (axis === 'horizontal') {
            const first = selected[0].x;
            const last = selected[selected.length - 1].x + selected[selected.length - 1].width;
            const totalW = selected.reduce((sum, e) => sum + e.width, 0);
            const gap = (last - first - totalW) / (selected.length - 1);
            let cursor = first;
            for (const el of selected) {
              posMap.set(el.id, { x: cursor });
              cursor += el.width + gap;
            }
          } else {
            const first = selected[0].y;
            const last = selected[selected.length - 1].y + selected[selected.length - 1].height;
            const totalH = selected.reduce((sum, e) => sum + e.height, 0);
            const gap = (last - first - totalH) / (selected.length - 1);
            let cursor = first;
            for (const el of selected) {
              posMap.set(el.id, { y: cursor });
              cursor += el.height + gap;
            }
          }

          const nextHistory = pushHistory(state.history, canvas.id, canvas.elements, `Distribute ${axis}`);
          const nextElements = canvas.elements.map((el) => {
            const patch = posMap.get(el.id);
            return patch && !el.locked ? { ...el, ...patch } : el;
          });
          const canvases = [...state.canvases];
          canvases[idx] = { ...canvas, elements: nextElements, updatedAt: Date.now() };
          return { canvases, history: nextHistory, saveStatus: 'dirty' };
        }),

      groupSelected: () =>
        set((state) => {
          const idx = state.canvases.findIndex((c) => c.id === state.activeCanvasId);
          if (idx === -1 || state.selectedIds.length < 2) return state;
          const canvas = state.canvases[idx];
          const setIds = new Set(state.selectedIds);
          const groupId = uid('grp');
          const nextHistory = pushHistory(state.history, canvas.id, canvas.elements, 'Group items');
          const nextElements = canvas.elements.map((el) =>
            setIds.has(el.id) ? { ...el, groupId } : el,
          );
          const canvases = [...state.canvases];
          canvases[idx] = { ...canvas, elements: nextElements, updatedAt: Date.now() };
          return { canvases, history: nextHistory, saveStatus: 'dirty', toast: 'Items grouped' };
        }),

      ungroupSelected: () =>
        set((state) => {
          const idx = state.canvases.findIndex((c) => c.id === state.activeCanvasId);
          if (idx === -1 || state.selectedIds.length === 0) return state;
          const canvas = state.canvases[idx];
          const setIds = new Set(state.selectedIds);
          const nextHistory = pushHistory(state.history, canvas.id, canvas.elements, 'Ungroup items');
          const nextElements = canvas.elements.map((el) =>
            setIds.has(el.id) ? { ...el, groupId: null } : el,
          );
          const canvases = [...state.canvases];
          canvases[idx] = { ...canvas, elements: nextElements, updatedAt: Date.now() };
          return { canvases, history: nextHistory, saveStatus: 'dirty', toast: 'Group ungrouped' };
        }),

      toggleLockSelected: () =>
        set((state) => {
          const idx = state.canvases.findIndex((c) => c.id === state.activeCanvasId);
          if (idx === -1 || state.selectedIds.length === 0) return state;
          const canvas = state.canvases[idx];
          const setIds = new Set(state.selectedIds);
          const selected = canvas.elements.filter((e) => setIds.has(e.id));
          const allLocked = selected.every((e) => e.locked);
          const nextHistory = pushHistory(
            state.history,
            canvas.id,
            canvas.elements,
            allLocked ? 'Unlock items' : 'Lock items',
          );
          const nextElements = canvas.elements.map((el) =>
            setIds.has(el.id) ? { ...el, locked: !allLocked } : el,
          );
          const canvases = [...state.canvases];
          canvases[idx] = { ...canvas, elements: nextElements, updatedAt: Date.now() };
          return { canvases, history: nextHistory, saveStatus: 'dirty' };
        }),

      toggleHideElement: (id) =>
        set((state) => {
          const idx = state.canvases.findIndex((c) => c.id === state.activeCanvasId);
          if (idx === -1) return state;
          const canvas = state.canvases[idx];
          const target = canvas.elements.find((e) => e.id === id);
          if (!target) return state;
          const nextHistory = pushHistory(
            state.history,
            canvas.id,
            canvas.elements,
            target.hidden ? 'Show element' : 'Hide element',
          );
          const nextElements = canvas.elements.map((el) =>
            el.id === id ? { ...el, hidden: !el.hidden } : el,
          );
          const canvases = [...state.canvases];
          canvases[idx] = { ...canvas, elements: nextElements, updatedAt: Date.now() };
          return { canvases, history: nextHistory, saveStatus: 'dirty' };
        }),

      createNote: (title, folderId = null, initialContent) => {
        const cleanTitle = title.trim() || 'Untitled Note';
        const content =
          initialContent ?? `# ${cleanTitle}\n\nStart writing your notes here...\n\n#note`;
        const note: NoteDocument = {
          id: uid('note'),
          title: cleanTitle,
          folderId,
          content,
          tags: extractTags(content),
          updatedAt: Date.now(),
        };
        set((state) => ({
          notes: [note, ...state.notes],
          activeNoteId: note.id,
        }));
        return note;
      },

      updateNoteContent: (id, content, recordHistory = true, label = 'Edit note') =>
        set((state) => {
          const target = state.notes.find((n) => n.id === id);
          if (!target || target.content === content) return state;
          const nextNoteHistory = recordHistory
            ? pushNoteHistory(state.noteHistory, id, target.content, label, label === 'Edit note')
            : state.noteHistory;
          return {
            notes: state.notes.map((n) =>
              n.id === id
                ? { ...n, content, tags: extractTags(content), updatedAt: Date.now() }
                : n,
            ),
            noteHistory: nextNoteHistory,
            saveStatus: 'dirty',
          };
        }),

      renameNote: (id, title) =>
        set((state) => {
          const clean = title.trim();
          if (!clean) return state;
          const existing = state.notes.find((n) => n.id === id);
          if (!existing) return state;
          const oldTitle = existing.title;
          const renamedNotes = state.notes.map((n) =>
            n.id === id ? { ...n, title: clean, updatedAt: Date.now() } : n,
          );
          const { notes: rewritten, updatedLinks } = rewriteNoteReferences(
            renamedNotes,
            oldTitle,
            clean,
          );
          return {
            notes: rewritten,
            saveStatus: 'dirty',
            toast:
              updatedLinks > 0
                ? `Renamed note & updated ${updatedLinks} backlink${updatedLinks === 1 ? '' : 's'}`
                : state.toast,
          };
        }),

      deleteNote: (id) =>
        set((state) => {
          const remaining = state.notes.filter((n) => n.id !== id);
          if (remaining.length === 0) {
            return { toast: 'At least one note is required' };
          }
          return {
            notes: remaining,
            activeNoteId:
              state.activeNoteId === id ? remaining[0].id : state.activeNoteId,
          };
        }),

      createCanvas: (title, folderId = null, renderStyle = 'crisp') => {
        const cleanTitle = title.trim() || 'Untitled Canvas';
        const canvas: CanvasDocument = {
          id: uid('canvas'),
          title: cleanTitle,
          folderId,
          elements: [],
          background: 'transparent',
          gridType: 'dots',
          gridSize: 20,
          snapToGrid: true,
          defaultRenderStyle: renderStyle,
          viewport: { x: 80, y: 60, zoom: 1 },
          updatedAt: Date.now(),
        };
        set((state) => ({
          canvases: [canvas, ...state.canvases],
          activeCanvasId: canvas.id,
          selectedIds: [],
        }));
        return canvas;
      },

      renameCanvas: (id, title) =>
        set((state) => {
          const clean = title.trim();
          if (!clean) return state;
          return {
            canvases: state.canvases.map((c) =>
              c.id === id ? { ...c, title: clean, updatedAt: Date.now() } : c,
            ),
          };
        }),

      deleteCanvas: (id) =>
        set((state) => {
          const remaining = state.canvases.filter((c) => c.id !== id);
          if (remaining.length === 0) {
            return { toast: 'At least one canvas is required' };
          }
          return {
            canvases: remaining,
            activeCanvasId:
              state.activeCanvasId === id ? remaining[0].id : state.activeCanvasId,
            selectedIds: [],
          };
        }),

      createFolder: (name, parentId = null) => {
        const folder: VaultFolder = {
          id: uid('folder'),
          name: name.trim() || 'New Folder',
          parentId,
          collapsed: false,
        };
        set((state) => ({ folders: [...state.folders, folder] }));
        return folder;
      },

      toggleFolderCollapse: (id) =>
        set((state) => ({
          folders: state.folders.map((f) =>
            f.id === id ? { ...f, collapsed: !f.collapsed } : f,
          ),
        })),

      deleteFolder: (id) =>
        set((state) => ({
          folders: state.folders.filter((f) => f.id !== id),
          notes: state.notes.map((n) =>
            n.folderId === id ? { ...n, folderId: null } : n,
          ),
          canvases: state.canvases.map((c) =>
            c.folderId === id ? { ...c, folderId: null } : c,
          ),
        })),

      openOrCreateNoteByTitle: (title) => {
        const state = get();
        const lower = title.trim().toLowerCase();
        const existing = state.notes.find(
          (n) => n.title.trim().toLowerCase() === lower,
        );
        if (existing) {
          set({ activeNoteId: existing.id });
          return existing;
        }
        return state.createNote(title.trim());
      },

      exportVaultJson: () => {
        const state = get();
        return JSON.stringify(
          {
            version: 1,
            exportedAt: new Date().toISOString(),
            folders: state.folders,
            notes: state.notes,
            canvases: state.canvases,
          },
          null,
          2,
        );
      },

      importVaultJson: (jsonStr) => {
        try {
          const parsed = JSON.parse(jsonStr);
          if (!Array.isArray(parsed.notes) || !Array.isArray(parsed.canvases)) {
            return false;
          }
          set({
            folders: Array.isArray(parsed.folders) ? parsed.folders : [],
            notes: parsed.notes,
            canvases: parsed.canvases,
            activeNoteId: parsed.notes[0]?.id || '',
            activeCanvasId: parsed.canvases[0]?.id || '',
            selectedIds: [],
            history: {},
            toast: 'Workspace imported',
          });
          return true;
        } catch {
          return false;
        }
      },

      resetStarterVault: () =>
        set({
          folders: STARTER_FOLDERS,
          notes: STARTER_NOTES,
          canvases: STARTER_CANVASES,
          activeNoteId: STARTER_NOTES[0].id,
          activeCanvasId: STARTER_CANVASES[0].id,
          selectedIds: [],
          history: {},
          activeTagFilter: null,
          searchQuery: '',
          toast: 'Sample workspace restored',
        }),

      saveSnapshot: (targetType, targetId, label) =>
        set((state) => {
          const createdAt = Date.now();
          if (targetType === 'canvas') {
            const canvas = state.canvases.find((c) => c.id === targetId);
            if (!canvas) return state;
            const snap: WorkspaceSnapshot = {
              id: uid('snap'),
              targetType,
              targetId,
              label: label?.trim() || `${canvas.title} (${new Date(createdAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })})`,
              createdAt,
              data: cloneElements(canvas.elements),
            };
            return {
              snapshots: [snap, ...state.snapshots].slice(0, 40),
              toast: `Snapshot saved: ${snap.label}`,
            };
          }
          const note = state.notes.find((n) => n.id === targetId);
          if (!note) return state;
          const snap: WorkspaceSnapshot = {
            id: uid('snap'),
            targetType,
            targetId,
            label: label?.trim() || `${note.title} (${new Date(createdAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })})`,
            createdAt,
            data: note.content,
          };
          return {
            snapshots: [snap, ...state.snapshots].slice(0, 40),
            toast: `Snapshot saved: ${snap.label}`,
          };
        }),

      restoreSnapshot: (snapshotId) =>
        set((state) => {
          const snap = state.snapshots.find((s) => s.id === snapshotId);
          if (!snap) return state;
          if (snap.targetType === 'canvas' && Array.isArray(snap.data)) {
            const idx = state.canvases.findIndex((c) => c.id === snap.targetId);
            if (idx === -1) return state;
            const cur = state.canvases[idx];
            const nextHistory = pushHistory(state.history, cur.id, cur.elements, 'Restore snapshot');
            const canvases = [...state.canvases];
            canvases[idx] = {
              ...cur,
              elements: cloneElements(snap.data),
              updatedAt: Date.now(),
            };
            return {
              canvases,
              history: nextHistory,
              saveStatus: 'dirty',
              activeCanvasId: cur.id,
              selectedIds: [],
              toast: `Restored "${snap.label}"`,
            };
          }
          if (snap.targetType === 'note' && typeof snap.data === 'string') {
            const existing = state.notes.find((n) => n.id === snap.targetId);
            if (!existing) return state;
            const restoredContent = snap.data;
            const nextNoteHistory = pushNoteHistory(
              state.noteHistory,
              snap.targetId,
              existing.content,
              'Restore snapshot',
              false,
            );
            return {
              notes: state.notes.map((n) =>
                n.id === snap.targetId
                  ? {
                      ...n,
                      content: restoredContent,
                      tags: extractTags(restoredContent),
                      updatedAt: Date.now(),
                    }
                  : n,
              ),
              noteHistory: nextNoteHistory,
              saveStatus: 'dirty',
              activeNoteId: snap.targetId,
              toast: `Restored "${snap.label}"`,
            };
          }
          return state;
        }),

      deleteSnapshot: (snapshotId) =>
        set((state) => ({
          snapshots: state.snapshots.filter((s) => s.id !== snapshotId),
        })),

      updateAiSettings: (patch) =>
        set((state) => ({
          aiSettings: { ...state.aiSettings, ...patch },
        })),

      replaceCanvasElements: (canvasId, elements, recordHistory = true) =>
        set((state) => {
          const idx = state.canvases.findIndex((c) => c.id === canvasId);
          if (idx === -1) return state;
          const cur = state.canvases[idx];
          const nextHistory = recordHistory
            ? pushHistory(state.history, cur.id, cur.elements, 'Replace diagram')
            : state.history;
          const canvases = [...state.canvases];
          canvases[idx] = {
            ...cur,
            elements: cloneElements(elements),
            updatedAt: Date.now(),
          };
          return { canvases, history: nextHistory, saveStatus: 'dirty', selectedIds: [] };
        }),

      applyAutoLayout: (direction, onlySelected = false) =>
        set((state) => {
          const idx = state.canvases.findIndex((c) => c.id === state.activeCanvasId);
          if (idx === -1) return state;
          const canvas = state.canvases[idx];
          const targetIds =
            onlySelected && state.selectedIds.length >= 2
              ? state.selectedIds
              : undefined;
          const patches = computeAutoLayout(canvas.elements, direction, targetIds);
          if (patches.length === 0) return state;
          const patchMap = new Map(patches.map((p) => [p.id, p.patch]));
          const nextHistory = pushHistory(state.history, canvas.id, canvas.elements, `Auto-layout (${direction})`);
          const nextElements = canvas.elements.map((el) => {
            const p = patchMap.get(el.id);
            return p ? { ...el, ...p } : el;
          });
          const canvases = [...state.canvases];
          canvases[idx] = {
            ...canvas,
            elements: nextElements,
            updatedAt: Date.now(),
          };
          return {
            canvases,
            history: nextHistory,
            saveStatus: 'dirty',
            toast: `Auto-layout applied (${direction})`,
          };
        }),

      openOrCreateDailyNote: (date = new Date()) => {
        const state = get();
        const yyyy = date.getFullYear();
        const mm = String(date.getMonth() + 1).padStart(2, '0');
        const dd = String(date.getDate()).padStart(2, '0');
        const dateTitle = `${yyyy}-${mm}-${dd}`;

        const existing = state.notes.find(
          (n) => n.title.trim().toLowerCase() === dateTitle.toLowerCase(),
        );
        if (existing) {
          set({ activeNoteId: existing.id });
          return existing;
        }

        let dailyFolder = state.folders.find(
          (f) => f.name.trim().toLowerCase() === 'daily',
        );
        if (!dailyFolder) {
          dailyFolder = state.createFolder('Daily', null);
        }
        const tpl = NOTE_TEMPLATES.find((t) => t.id === 'note-tpl-daily');
        const content = tpl
          ? tpl.buildContent(dateTitle)
          : `# ${dateTitle}\n\n#daily\n\n- [ ] `;
        return state.createNote(dateTitle, dailyFolder.id, content);
      },

      createCanvasFromTemplate: (templateId) => {
        const tpl = CANVAS_TEMPLATES.find((t) => t.id === templateId);
        if (!tpl) return null;
        const elements = tpl.buildElements();
        const canvas: CanvasDocument = {
          id: uid('canvas'),
          title: tpl.title,
          folderId: null,
          elements,
          background: 'transparent',
          gridType: 'dots',
          gridSize: 20,
          snapToGrid: true,
          defaultRenderStyle: tpl.renderStyle,
          viewport: { x: 60, y: 50, zoom: 0.9 },
          updatedAt: Date.now(),
        };
        set((state) => ({
          canvases: [canvas, ...state.canvases],
          activeCanvasId: canvas.id,
          selectedIds: [],
          activeView: 'canvas',
          toast: `Created "${tpl.title}" from template`,
        }));
        return canvas;
      },

      importWorkspaceState: (data) =>
        set((state) => {
          const nextNotes = data.notes.length > 0 ? data.notes : state.notes;
          const nextCanvases = data.canvases.length > 0 ? data.canvases : state.canvases;
          return {
            folders: data.folders,
            notes: nextNotes,
            canvases: nextCanvases,
            activeNoteId: nextNotes[0]?.id || '',
            activeCanvasId: nextCanvases[0]?.id || '',
            selectedIds: [],
            history: {},
          };
        }),
    }),
    {
      name: 'slatework-workspace-v1',
      partialize: (state) => ({
        theme: state.theme,
        activeView: state.activeView,
        activeCanvasId: state.activeCanvasId,
        activeNoteId: state.activeNoteId,
        leftTab: state.leftTab,
        leftSidebarOpen: state.leftSidebarOpen,
        rightSidebarOpen: state.rightSidebarOpen,
        notes: state.notes,
        canvases: state.canvases,
        folders: state.folders,
        snapshots: state.snapshots,
        aiSettings: state.aiSettings,
      }),
    },
  ),
);
