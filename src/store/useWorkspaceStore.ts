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
import { extractTags } from '../utils/links';

export interface HistoryStack {
  past: CanvasElement[][];
  future: CanvasElement[][];
}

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
  clipboard: CanvasElement[];
  activeTagFilter: string | null;
  searchQuery: string;
  toast: string | null;
  snapshots: WorkspaceSnapshot[];
  aiSettings: AiSettings;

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

  // Canvas Element CRUD
  addElement: (
    el: CanvasElement,
    recordHistory?: boolean,
    selectAfterAdd?: boolean,
  ) => void;
  updateElements: (
    updates: Array<{ id: string; patch: Partial<CanvasElement> }>,
    recordHistory?: boolean,
  ) => void;
  deleteElements: (ids: string[]) => void;
  duplicateSelected: () => void;
  copySelected: () => void;
  pasteClipboard: () => void;
  undo: () => void;
  redo: () => void;
  setViewport: (viewport: Partial<CanvasViewportState>, canvasId?: string) => void;
  updateCanvasSettings: (
    patch: Partial<
      Pick<
        CanvasDocument,
        'background' | 'gridType' | 'gridSize' | 'snapToGrid' | 'defaultRenderStyle' | 'title'
      >
    >,
  ) => void;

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
  updateNoteContent: (id: string, content: string) => void;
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

function pushHistory(
  history: Record<string, HistoryStack>,
  canvasId: string,
  prevElements: CanvasElement[],
): Record<string, HistoryStack> {
  const existing = history[canvasId] || { past: [], future: [] };
  const nextPast = [...existing.past, cloneElements(prevElements)].slice(-50);
  return {
    ...history,
    [canvasId]: { past: nextPast, future: [] },
  };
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

      addElement: (el, recordHistory = true, selectAfterAdd = true) =>
        set((state) => {
          const idx = state.canvases.findIndex((c) => c.id === state.activeCanvasId);
          if (idx === -1) return state;
          const canvas = state.canvases[idx];
          const nextHistory = recordHistory
            ? pushHistory(state.history, canvas.id, canvas.elements)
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
            selectedIds: selectAfterAdd ? [el.id] : state.selectedIds,
          };
        }),

      updateElements: (updates, recordHistory = true) =>
        set((state) => {
          if (updates.length === 0) return state;
          const idx = state.canvases.findIndex((c) => c.id === state.activeCanvasId);
          if (idx === -1) return state;
          const canvas = state.canvases[idx];
          const patchMap = new Map(updates.map((u) => [u.id, u.patch]));
          const nextHistory = recordHistory
            ? pushHistory(state.history, canvas.id, canvas.elements)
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
          return { canvases, history: nextHistory };
        }),

      deleteElements: (ids) =>
        set((state) => {
          if (ids.length === 0) return state;
          const idx = state.canvases.findIndex((c) => c.id === state.activeCanvasId);
          if (idx === -1) return state;
          const canvas = state.canvases[idx];
          const idSet = new Set(ids);
          const nextHistory = pushHistory(state.history, canvas.id, canvas.elements);
          const nextElements = canvas.elements.filter((el) => {
            if (idSet.has(el.id)) return false;
            return true;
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
          const nextHistory = pushHistory(s.history, cur.id, cur.elements);
          const canvases = [...s.canvases];
          canvases[idx] = {
            ...cur,
            elements: [...cur.elements, ...clones],
            updatedAt: Date.now(),
          };
          return {
            canvases,
            history: nextHistory,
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
          const nextHistory = pushHistory(state.history, canvas.id, canvas.elements);
          const canvases = [...state.canvases];
          canvases[idx] = {
            ...canvas,
            elements: [...canvas.elements, ...pasted],
            updatedAt: Date.now(),
          };
          return {
            canvases,
            history: nextHistory,
            selectedIds: pasted.map((p) => p.id),
          };
        }),

      undo: () =>
        set((state) => {
          const idx = state.canvases.findIndex((c) => c.id === state.activeCanvasId);
          if (idx === -1) return state;
          const canvas = state.canvases[idx];
          const stack = state.history[canvas.id];
          if (!stack || stack.past.length === 0) return state;
          const previous = stack.past[stack.past.length - 1];
          const nextPast = stack.past.slice(0, -1);
          const nextFuture = [cloneElements(canvas.elements), ...stack.future].slice(
            0,
            50,
          );
          const canvases = [...state.canvases];
          canvases[idx] = {
            ...canvas,
            elements: cloneElements(previous),
            updatedAt: Date.now(),
          };
          return {
            canvases,
            selectedIds: [],
            history: {
              ...state.history,
              [canvas.id]: { past: nextPast, future: nextFuture },
            },
          };
        }),

      redo: () =>
        set((state) => {
          const idx = state.canvases.findIndex((c) => c.id === state.activeCanvasId);
          if (idx === -1) return state;
          const canvas = state.canvases[idx];
          const stack = state.history[canvas.id];
          if (!stack || stack.future.length === 0) return state;
          const next = stack.future[0];
          const nextFuture = stack.future.slice(1);
          const nextPast = [...stack.past, cloneElements(canvas.elements)].slice(
            -50,
          );
          const canvases = [...state.canvases];
          canvases[idx] = {
            ...canvas,
            elements: cloneElements(next),
            updatedAt: Date.now(),
          };
          return {
            canvases,
            selectedIds: [],
            history: {
              ...state.history,
              [canvas.id]: { past: nextPast, future: nextFuture },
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

      updateCanvasSettings: (patch) =>
        set((state) => {
          const idx = state.canvases.findIndex((c) => c.id === state.activeCanvasId);
          if (idx === -1) return state;
          const canvases = [...state.canvases];
          canvases[idx] = {
            ...canvases[idx],
            ...patch,
            updatedAt: Date.now(),
          };
          return { canvases };
        }),

      bringToFront: (ids) =>
        set((state) => {
          const idx = state.canvases.findIndex((c) => c.id === state.activeCanvasId);
          if (idx === -1 || ids.length === 0) return state;
          const canvas = state.canvases[idx];
          const setIds = new Set(ids);
          const rest = canvas.elements.filter((e) => !setIds.has(e.id));
          const moved = canvas.elements.filter((e) => setIds.has(e.id));
          const nextHistory = pushHistory(state.history, canvas.id, canvas.elements);
          const canvases = [...state.canvases];
          canvases[idx] = { ...canvas, elements: [...rest, ...moved], updatedAt: Date.now() };
          return { canvases, history: nextHistory };
        }),

      sendToBack: (ids) =>
        set((state) => {
          const idx = state.canvases.findIndex((c) => c.id === state.activeCanvasId);
          if (idx === -1 || ids.length === 0) return state;
          const canvas = state.canvases[idx];
          const setIds = new Set(ids);
          const rest = canvas.elements.filter((e) => !setIds.has(e.id));
          const moved = canvas.elements.filter((e) => setIds.has(e.id));
          const nextHistory = pushHistory(state.history, canvas.id, canvas.elements);
          const canvases = [...state.canvases];
          canvases[idx] = { ...canvas, elements: [...moved, ...rest], updatedAt: Date.now() };
          return { canvases, history: nextHistory };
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
          const nextHistory = pushHistory(state.history, canvas.id, canvas.elements);
          const canvases = [...state.canvases];
          canvases[idx] = { ...canvas, elements: arr, updatedAt: Date.now() };
          return { canvases, history: nextHistory };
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
          const nextHistory = pushHistory(state.history, canvas.id, canvas.elements);
          const canvases = [...state.canvases];
          canvases[idx] = { ...canvas, elements: arr, updatedAt: Date.now() };
          return { canvases, history: nextHistory };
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

          const nextHistory = pushHistory(state.history, canvas.id, canvas.elements);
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
          return { canvases, history: nextHistory };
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

          const nextHistory = pushHistory(state.history, canvas.id, canvas.elements);
          const nextElements = canvas.elements.map((el) => {
            const patch = posMap.get(el.id);
            return patch && !el.locked ? { ...el, ...patch } : el;
          });
          const canvases = [...state.canvases];
          canvases[idx] = { ...canvas, elements: nextElements, updatedAt: Date.now() };
          return { canvases, history: nextHistory };
        }),

      groupSelected: () =>
        set((state) => {
          const idx = state.canvases.findIndex((c) => c.id === state.activeCanvasId);
          if (idx === -1 || state.selectedIds.length < 2) return state;
          const canvas = state.canvases[idx];
          const setIds = new Set(state.selectedIds);
          const groupId = uid('grp');
          const nextHistory = pushHistory(state.history, canvas.id, canvas.elements);
          const nextElements = canvas.elements.map((el) =>
            setIds.has(el.id) ? { ...el, groupId } : el,
          );
          const canvases = [...state.canvases];
          canvases[idx] = { ...canvas, elements: nextElements, updatedAt: Date.now() };
          return { canvases, history: nextHistory, toast: 'Items grouped' };
        }),

      ungroupSelected: () =>
        set((state) => {
          const idx = state.canvases.findIndex((c) => c.id === state.activeCanvasId);
          if (idx === -1 || state.selectedIds.length === 0) return state;
          const canvas = state.canvases[idx];
          const setIds = new Set(state.selectedIds);
          const nextHistory = pushHistory(state.history, canvas.id, canvas.elements);
          const nextElements = canvas.elements.map((el) =>
            setIds.has(el.id) ? { ...el, groupId: null } : el,
          );
          const canvases = [...state.canvases];
          canvases[idx] = { ...canvas, elements: nextElements, updatedAt: Date.now() };
          return { canvases, history: nextHistory, toast: 'Group ungrouped' };
        }),

      toggleLockSelected: () =>
        set((state) => {
          const idx = state.canvases.findIndex((c) => c.id === state.activeCanvasId);
          if (idx === -1 || state.selectedIds.length === 0) return state;
          const canvas = state.canvases[idx];
          const setIds = new Set(state.selectedIds);
          const selected = canvas.elements.filter((e) => setIds.has(e.id));
          const allLocked = selected.every((e) => e.locked);
          const nextHistory = pushHistory(state.history, canvas.id, canvas.elements);
          const nextElements = canvas.elements.map((el) =>
            setIds.has(el.id) ? { ...el, locked: !allLocked } : el,
          );
          const canvases = [...state.canvases];
          canvases[idx] = { ...canvas, elements: nextElements, updatedAt: Date.now() };
          return { canvases, history: nextHistory };
        }),

      toggleHideElement: (id) =>
        set((state) => {
          const idx = state.canvases.findIndex((c) => c.id === state.activeCanvasId);
          if (idx === -1) return state;
          const canvas = state.canvases[idx];
          const nextElements = canvas.elements.map((el) =>
            el.id === id ? { ...el, hidden: !el.hidden } : el,
          );
          const canvases = [...state.canvases];
          canvases[idx] = { ...canvas, elements: nextElements, updatedAt: Date.now() };
          return { canvases };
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

      updateNoteContent: (id, content) =>
        set((state) => ({
          notes: state.notes.map((n) =>
            n.id === id
              ? { ...n, content, tags: extractTags(content), updatedAt: Date.now() }
              : n,
          ),
        })),

      renameNote: (id, title) =>
        set((state) => {
          const clean = title.trim();
          if (!clean) return state;
          return {
            notes: state.notes.map((n) =>
              n.id === id ? { ...n, title: clean, updatedAt: Date.now() } : n,
            ),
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
            const nextHistory = pushHistory(state.history, cur.id, cur.elements);
            const canvases = [...state.canvases];
            canvases[idx] = {
              ...cur,
              elements: cloneElements(snap.data),
              updatedAt: Date.now(),
            };
            return {
              canvases,
              history: nextHistory,
              activeCanvasId: cur.id,
              selectedIds: [],
              toast: `Restored "${snap.label}"`,
            };
          }
          if (snap.targetType === 'note' && typeof snap.data === 'string') {
            const exists = state.notes.some((n) => n.id === snap.targetId);
            if (!exists) return state;
            const restoredContent = snap.data;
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
            ? pushHistory(state.history, cur.id, cur.elements)
            : state.history;
          const canvases = [...state.canvases];
          canvases[idx] = {
            ...cur,
            elements: cloneElements(elements),
            updatedAt: Date.now(),
          };
          return { canvases, history: nextHistory, selectedIds: [] };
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
          const nextHistory = pushHistory(state.history, canvas.id, canvas.elements);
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
