import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Eye, FileText, FolderTree, PenTool, Shapes, X } from 'lucide-react';
import { useWorkspaceStore } from './store/useWorkspaceStore';
import { RemotePeer, CollabConnectionStatus } from './types';
import { TopBar } from './components/shell/TopBar';
import { CommandPalette } from './components/shell/CommandPalette';
import { GlobalSearchModal } from './components/shell/GlobalSearchModal';
import { VaultExplorer } from './components/sidebar/VaultExplorer';
import { ShapeLibraryPanel } from './components/sidebar/ShapeLibraryPanel';
import { CanvasViewport } from './components/canvas/CanvasViewport';
import { PresentationOverlay } from './components/canvas/PresentationOverlay';
import { MarkdownEditor } from './components/markdown/MarkdownEditor';
import { KnowledgeGraphView } from './components/graph/KnowledgeGraphView';
import { PropertiesInspector } from './components/inspector/PropertiesInspector';
import { TemplatesModal } from './components/modals/TemplatesModal';
import { AiAssistantModal } from './components/modals/AiAssistantModal';
import { SnapshotsModal } from './components/modals/SnapshotsModal';
import { CollabModal } from './components/modals/CollabModal';
import { ExportModal } from './components/modals/ExportModal';
import { ShortcutsModal } from './components/modals/ShortcutsModal';
import { CollabSession, decodeShareSnapshot, SharePayload } from './utils/collab';
import {
  createSessionId,
  markSessionActive,
  markSessionCleanExit,
  readRecoveryCheckpoint,
  shouldOfferRecovery,
  writeRecoveryCheckpoint,
} from './utils/persistence';

export default function App() {
  const theme = useWorkspaceStore((s) => s.theme);
  const activeView = useWorkspaceStore((s) => s.activeView);
  const activeCanvasId = useWorkspaceStore((s) => s.activeCanvasId);
  const activeNoteId = useWorkspaceStore((s) => s.activeNoteId);
  const canvases = useWorkspaceStore((s) => s.canvases);
  const notes = useWorkspaceStore((s) => s.notes);
  const folders = useWorkspaceStore((s) => s.folders);
  const leftTab = useWorkspaceStore((s) => s.leftTab);
  const leftSidebarOpen = useWorkspaceStore((s) => s.leftSidebarOpen);
  const rightSidebarOpen = useWorkspaceStore((s) => s.rightSidebarOpen);
  const selectedIds = useWorkspaceStore((s) => s.selectedIds);
  const pendingRecovery = useWorkspaceStore((s) => s.pendingRecovery);
  const exportModalOpen = useWorkspaceStore((s) => s.exportModalOpen);
  const shortcutsModalOpen = useWorkspaceStore((s) => s.shortcutsModalOpen);
  const toast = useWorkspaceStore((s) => s.toast);

  const setLeftTab = useWorkspaceStore((s) => s.setLeftTab);
  const toggleLeftSidebar = useWorkspaceStore((s) => s.toggleLeftSidebar);
  const toggleRightSidebar = useWorkspaceStore((s) => s.toggleRightSidebar);
  const setActiveNote = useWorkspaceStore((s) => s.setActiveNote);
  const setActiveCanvas = useWorkspaceStore((s) => s.setActiveCanvas);
  const setActiveView = useWorkspaceStore((s) => s.setActiveView);
  const setSaveStatus = useWorkspaceStore((s) => s.setSaveStatus);
  const setPendingRecovery = useWorkspaceStore((s) => s.setPendingRecovery);
  const restorePendingRecovery = useWorkspaceStore((s) => s.restorePendingRecovery);
  const dismissPendingRecovery = useWorkspaceStore((s) => s.dismissPendingRecovery);
  const setExportModalOpen = useWorkspaceStore((s) => s.setExportModalOpen);
  const setShortcutsModalOpen = useWorkspaceStore((s) => s.setShortcutsModalOpen);
  const undo = useWorkspaceStore((s) => s.undo);
  const redo = useWorkspaceStore((s) => s.redo);
  const importWorkspaceState = useWorkspaceStore((s) => s.importWorkspaceState);
  const showToast = useWorkspaceStore((s) => s.showToast);

  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [snapshotsOpen, setSnapshotsOpen] = useState(false);
  const [collabOpen, setCollabOpen] = useState(false);
  const [presenting, setPresenting] = useState(false);

  // Shareable read-only snapshot state (when opened via #share=...)
  const [sharedSnapshot, setSharedSnapshot] = useState<SharePayload | null>(null);

  // Zero-backend Yjs CRDT Live Collab state
  const collabRef = useRef<CollabSession | null>(null);
  const isApplyingRemoteRef = useRef(false);
  const [collabRoom, setCollabRoom] = useState<string | null>(null);
  const [peerName, setPeerName] = useState('Designer');
  const [remotePeers, setRemotePeers] = useState<RemotePeer[]>([]);
  const [rtcStatus, setRtcStatus] = useState<'disconnected' | 'connecting' | 'connected'>('disconnected');
  const [collabStatus, setCollabStatus] = useState<CollabConnectionStatus>('disconnected');
  const [queuedUpdates, setQueuedUpdates] = useState(0);
  const sessionIdRef = useRef(createSessionId());
  const saveTimerRef = useRef<number | null>(null);
  const latestWorkspaceRef = useRef({ folders, notes, canvases, activeCanvasId, activeNoteId });
  latestWorkspaceRef.current = { folders, notes, canvases, activeCanvasId, activeNoteId };

  // Local Disk Folder Sync handle
  const [dirHandle, setDirHandle] = useState<FileSystemDirectoryHandle | null>(null);

  const [splitRatio, setSplitRatio] = useState(0.52);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const splitContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  // Parse #share=... URL hash if present
  useEffect(() => {
    const checkHash = async () => {
      if (window.location.hash.startsWith('#share=')) {
        const decoded = await decodeShareSnapshot(window.location.hash);
        if (decoded) {
          setSharedSnapshot(decoded);
        }
      }
    };
    void checkHash();
    window.addEventListener('hashchange', checkHash);
    return () => window.removeEventListener('hashchange', checkHash);
  }, []);

  // Crash recovery check on mount + clean exit markers
  useEffect(() => {
    const unclean = markSessionActive(sessionIdRef.current);
    const checkpoint = readRecoveryCheckpoint();
    if (shouldOfferRecovery(unclean, checkpoint, 0)) {
      setPendingRecovery(checkpoint);
    }
    const flushCheckpoint = () => {
      writeRecoveryCheckpoint(sessionIdRef.current, latestWorkspaceRef.current, false);
      setSaveStatus('saved', Date.now());
    };
    const handlePageHide = () => {
      flushCheckpoint();
      markSessionCleanExit();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') flushCheckpoint();
    };
    window.addEventListener('pagehide', handlePageHide);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [setPendingRecovery, setSaveStatus]);

  // Debounced autosave recovery checkpoint whenever workspace content changes
  useEffect(() => {
    setSaveStatus('saving');
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      const res = writeRecoveryCheckpoint(
        sessionIdRef.current,
        { folders, notes, canvases, activeCanvasId, activeNoteId },
        false,
      );
      setSaveStatus(res.ok ? 'saved' : 'error', res.savedAt);
    }, 650);
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [folders, notes, canvases, activeCanvasId, activeNoteId, setSaveStatus]);

  // Global keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.isContentEditable),
      );
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod && e.shiftKey && key === 'f') {
        e.preventDefault();
        setGlobalSearchOpen((prev) => !prev);
        return;
      }
      if (mod && !e.shiftKey && key === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
        return;
      }
      if (mod && !e.shiftKey && key === 'e') {
        e.preventDefault();
        setExportModalOpen(true);
        return;
      }
      if (mod && !e.shiftKey && e.key === '\\') {
        e.preventDefault();
        toggleLeftSidebar();
        return;
      }
      if (mod && !e.shiftKey && e.key === '.') {
        e.preventDefault();
        toggleRightSidebar();
        return;
      }
      if ((mod && e.key === '/') || (!isTyping && e.key === '?')) {
        e.preventDefault();
        setShortcutsModalOpen(!shortcutsModalOpen);
        return;
      }
      if (e.altKey && !mod) {
        if (e.key === '1') {
          e.preventDefault();
          setActiveView('canvas');
          return;
        }
        if (e.key === '2') {
          e.preventDefault();
          setActiveView('split');
          return;
        }
        if (e.key === '3') {
          e.preventDefault();
          setActiveView('markdown');
          return;
        }
        if (e.key === '4') {
          e.preventDefault();
          setActiveView('graph');
          return;
        }
      }
      if (mod && activeView === 'markdown' && !isTyping) {
        if (key === 'z' && e.shiftKey) {
          e.preventDefault();
          redo('note');
        } else if (key === 'z') {
          e.preventDefault();
          undo('note');
        } else if (key === 'y') {
          e.preventDefault();
          redo('note');
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeView,
    redo,
    setActiveView,
    setExportModalOpen,
    setShortcutsModalOpen,
    shortcutsModalOpen,
    toggleLeftSidebar,
    toggleRightSidebar,
    undo,
  ]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => {
      showToast(null);
    }, 2800);
    return () => window.clearTimeout(timer);
  }, [toast, showToast]);

  // Push local workspace changes to active Yjs CollabSession
  useEffect(() => {
    if (!collabRef.current || isApplyingRemoteRef.current) return;
    collabRef.current.pushLocalState({ notes, canvases, folders });
  }, [notes, canvases, folders]);

  useEffect(() => {
    return () => {
      collabRef.current?.destroy();
    };
  }, []);

  const handleJoinRoom = useCallback(
    (roomId: string, name: string) => {
      collabRef.current?.destroy();
      const session = new CollabSession(roomId, name);
      session.onPeersChange = (peers) => setRemotePeers(peers);
      session.onRtcStatusChange = (st) => setRtcStatus(st);
      session.onStatusChange = (st, queued) => {
        setCollabStatus(st);
        setQueuedUpdates(queued);
      };
      session.onRemoteState = (payload) => {
        isApplyingRemoteRef.current = true;
        importWorkspaceState(payload);
        queueMicrotask(() => {
          isApplyingRemoteRef.current = false;
        });
      };
      session.pushLocalState({ notes, canvases, folders });
      collabRef.current = session;
      setCollabRoom(session.roomId);
      setPeerName(session.peerName);
      showToast(`Joined live room "${session.roomId}"`);
    },
    [notes, canvases, folders, importWorkspaceState, showToast],
  );

  // Broadcast rich presence (active view/canvas/note/selection) to collab room
  useEffect(() => {
    collabRef.current?.updatePresence({
      canvasId: activeCanvasId,
      noteId: activeNoteId,
      view: activeView,
      selectedIds,
    });
  }, [activeCanvasId, activeNoteId, activeView, selectedIds]);

  const handleLeaveRoom = useCallback(() => {
    collabRef.current?.destroy();
    collabRef.current = null;
    setCollabRoom(null);
    setRemotePeers([]);
    setRtcStatus('disconnected');
    setCollabStatus('disconnected');
    setQueuedUpdates(0);
    showToast('Left live room');
  }, [showToast]);

  const handlePeerClick = useCallback(
    (peer: RemotePeer) => {
      if (peer.view === 'markdown' && peer.noteId) {
        setActiveNote(peer.noteId);
        showToast(`Jumped to ${peer.name}'s note`);
      } else if (peer.canvasId) {
        setActiveCanvas(peer.canvasId);
        showToast(`Jumped to ${peer.name}'s canvas`);
      }
    },
    [setActiveCanvas, setActiveNote, showToast],
  );

  useEffect(() => {
    if (!isDraggingSplit) return;
    const handleMouseMove = (e: MouseEvent) => {
      const container = splitContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const next = (e.clientX - rect.left) / rect.width;
      setSplitRatio(Math.min(0.75, Math.max(0.25, next)));
    };
    const handleMouseUp = () => {
      setIsDraggingSplit(false);
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDraggingSplit]);

  const handleOpenNote = useCallback(
    (noteId: string) => {
      setActiveNote(noteId);
    },
    [setActiveNote],
  );

  const handleOpenCanvas = useCallback(
    (canvasId: string) => {
      setActiveCanvas(canvasId);
    },
    [setActiveCanvas],
  );

  const handleInsertShape = useCallback(() => {
    if (activeView === 'markdown' || activeView === 'graph') {
      setActiveView('canvas');
    }
  }, [activeView, setActiveView]);

  const activeCanvases = sharedSnapshot ? sharedSnapshot.canvases : canvases;
  const activeNotes = sharedSnapshot ? sharedSnapshot.notes : notes;
  const resolvedCanvasId =
    activeCanvases.find((c) => c.id === activeCanvasId)?.id ?? activeCanvases[0]?.id ?? '';
  const resolvedNoteId =
    activeNotes.find((n) => n.id === activeNoteId)?.id ?? activeNotes[0]?.id ?? '';
  const resolvedCanvasObj =
    activeCanvases.find((c) => c.id === resolvedCanvasId) ?? activeCanvases[0];

  const isReadOnlyShare = Boolean(sharedSnapshot);

  return (
    <div
      className="h-screen w-screen flex flex-col overflow-hidden"
      style={{
        backgroundColor: 'var(--bg-app)',
        color: 'var(--text-primary)',
      }}
    >
      {sharedSnapshot && (
        <div className="px-4 py-1.5 bg-[var(--accent)] text-white text-xs flex items-center justify-between gap-3 shrink-0 z-40">
          <div className="flex items-center gap-2">
            <Eye className="w-3.5 h-3.5" />
            <span>
              Viewing shared read-only snapshot (<strong>{sharedSnapshot.canvases.length}</strong> canvases,{' '}
              <strong>{sharedSnapshot.notes.length}</strong> notes)
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                importWorkspaceState({
                  folders: sharedSnapshot.folders || [],
                  notes: sharedSnapshot.notes,
                  canvases: sharedSnapshot.canvases,
                });
                window.history.replaceState(null, '', window.location.pathname);
                setSharedSnapshot(null);
                showToast('Imported shared snapshot into workspace');
              }}
              className="px-2.5 py-0.5 rounded bg-white text-[var(--accent)] font-semibold cursor-pointer"
            >
              Clone to My Workspace
            </button>
            <button
              type="button"
              onClick={() => {
                window.history.replaceState(null, '', window.location.pathname);
                setSharedSnapshot(null);
              }}
              className="p-1 rounded hover:bg-white/20 cursor-pointer"
              aria-label="Exit shared view"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {pendingRecovery && (
        <div
          role="alert"
          className="px-4 py-2 bg-amber-500/15 border-b border-amber-500/40 text-xs flex flex-wrap items-center justify-between gap-2 shrink-0 z-40"
        >
          <span className="text-amber-200">
            Recover unsaved changes from{' '}
            <strong>{new Date(pendingRecovery.savedAt).toLocaleTimeString()}</strong>?
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={restorePendingRecovery}
              className="rounded-md bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-amber-400 cursor-pointer"
            >
              Restore Session
            </button>
            <button
              type="button"
              onClick={dismissPendingRecovery}
              className="rounded-md border border-amber-500/40 px-2.5 py-1 text-[11px] text-amber-200 hover:bg-amber-500/15 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <TopBar
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        onOpenAiAssistant={() => setAiOpen(true)}
        onOpenCollab={() => setCollabOpen(true)}
        onOpenTemplates={() => setTemplatesOpen(true)}
        onOpenGlobalSearch={() => setGlobalSearchOpen(true)}
        onOpenSnapshots={() => setSnapshotsOpen(true)}
        onStartPresentation={() => setPresenting(true)}
        onOpenExport={() => setExportModalOpen(true)}
        onOpenShortcuts={() => setShortcutsModalOpen(true)}
        isLiveCollab={Boolean(collabRoom)}
        isDiskSynced={Boolean(dirHandle)}
        collabStatus={collabStatus}
        remotePeers={remotePeers}
        queuedUpdates={queuedUpdates}
        onPeerClick={handlePeerClick}
      />

      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {leftSidebarOpen && (
          <>
            <div
              className="fixed inset-0 z-30 bg-black/45 md:hidden"
              onClick={toggleLeftSidebar}
            />
            <aside
              className="fixed md:static inset-y-0 left-0 z-40 md:z-auto w-[264px] md:w-[248px] shrink-0 flex flex-col border-r min-h-0 overflow-hidden shadow-2xl md:shadow-none"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border)',
              }}
            >
            <div
              className="grid grid-cols-2 px-2 pt-1.5 border-b shrink-0"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <button
                type="button"
                onClick={() => setLeftTab('vault')}
                className="flex items-center justify-center gap-1.5 py-2 text-xs font-medium transition-colors cursor-pointer border-b-2"
                style={{
                  borderColor: leftTab === 'vault' ? 'var(--accent)' : 'transparent',
                  color: leftTab === 'vault' ? 'var(--text-primary)' : 'var(--text-muted)',
                }}
              >
                <FolderTree className="w-3.5 h-3.5" />
                <span>Workspace</span>
              </button>
              <button
                type="button"
                onClick={() => setLeftTab('shapes')}
                className="flex items-center justify-center gap-1.5 py-2 text-xs font-medium transition-colors cursor-pointer border-b-2"
                style={{
                  borderColor: leftTab === 'shapes' ? 'var(--teal)' : 'transparent',
                  color: leftTab === 'shapes' ? 'var(--text-primary)' : 'var(--text-muted)',
                }}
              >
                <Shapes className="w-3.5 h-3.5" />
                <span>Shapes</span>
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-hidden">
              {leftTab === 'vault' ? (
                <VaultExplorer
                  onSelectNote={handleOpenNote}
                  onSelectCanvas={handleOpenCanvas}
                  onOpenTemplates={() => setTemplatesOpen(true)}
                />
              ) : (
                <ShapeLibraryPanel onInsertShape={handleInsertShape} />
              )}
            </div>
          </aside>
          </>
        )}

        <main className="flex-1 min-w-0 relative flex min-h-0 overflow-hidden">
          {activeView === 'canvas' && (
            <div className="flex-1 min-w-0 min-h-0 relative">
              <CanvasViewport
                canvasId={resolvedCanvasId}
                readOnly={isReadOnlyShare}
                onOpenNote={handleOpenNote}
                remotePeers={remotePeers}
                onCursorMove={(pt) => {
                  collabRef.current?.broadcastCursor(pt, resolvedCanvasId);
                }}
                onStartPresentation={() => setPresenting(true)}
              />
            </div>
          )}

          {activeView === 'split' && (
            <div
              ref={splitContainerRef}
              className={`flex-1 flex min-w-0 min-h-0 overflow-hidden ${
                isDraggingSplit ? 'select-none' : ''
              }`}
            >
              <div
                style={{ width: `${splitRatio * 100}%` }}
                className="min-w-[260px] flex flex-col min-h-0 overflow-hidden"
              >
                <div
                  className="h-10 px-3 flex items-center justify-between gap-2 border-b shrink-0"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <PenTool className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                    <span
                      className="text-[11px] font-medium uppercase tracking-wider shrink-0"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      Canvas
                    </span>
                  </div>
                  <select
                    aria-label="Select split view canvas"
                    value={resolvedCanvasId}
                    onChange={(e) => handleOpenCanvas(e.target.value)}
                    className="text-xs px-2 py-1 rounded-lg border outline-none max-w-[200px] truncate cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {activeCanvases.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex-1 min-h-0 relative">
                  <CanvasViewport
                    canvasId={resolvedCanvasId}
                    readOnly={isReadOnlyShare}
                    onOpenNote={handleOpenNote}
                    remotePeers={remotePeers}
                    onCursorMove={(pt) => {
                      collabRef.current?.broadcastCursor(pt, resolvedCanvasId);
                    }}
                    onStartPresentation={() => setPresenting(true)}
                  />
                </div>
              </div>

              <div
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize split view"
                onMouseDown={(e) => {
                  e.preventDefault();
                  setIsDraggingSplit(true);
                }}
                className="w-1 shrink-0 cursor-col-resize relative flex items-center justify-center transition-colors group"
                style={{
                  backgroundColor: isDraggingSplit ? 'var(--accent)' : 'var(--border)',
                }}
              >
                <div className="absolute inset-y-0 -left-1 -right-1" />
              </div>

              <div className="flex-1 min-w-[260px] flex flex-col min-h-0 overflow-hidden">
                <div
                  className="h-10 px-3 flex items-center justify-between gap-2 border-b shrink-0"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <FileText className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                    <span
                      className="text-[11px] font-medium uppercase tracking-wider shrink-0"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      Note
                    </span>
                  </div>
                  <select
                    aria-label="Select split view note"
                    value={resolvedNoteId}
                    onChange={(e) => handleOpenNote(e.target.value)}
                    className="text-xs px-2 py-1 rounded-lg border outline-none max-w-[200px] truncate cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      borderColor: 'var(--border)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {activeNotes.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex-1 min-h-0 relative overflow-hidden">
                  <MarkdownEditor
                    noteId={resolvedNoteId}
                    defaultMode="preview"
                    onOpenNote={handleOpenNote}
                    onOpenCanvas={handleOpenCanvas}
                  />
                </div>
              </div>
            </div>
          )}

          {activeView === 'markdown' && (
            <div className="flex-1 min-w-0 min-h-0 relative overflow-hidden">
              <MarkdownEditor
                noteId={resolvedNoteId}
                onOpenNote={handleOpenNote}
                onOpenCanvas={handleOpenCanvas}
              />
            </div>
          )}

          {activeView === 'graph' && (
            <div className="flex-1 min-w-0 min-h-0 relative overflow-hidden">
              <KnowledgeGraphView
                onOpenNote={handleOpenNote}
                onOpenCanvas={handleOpenCanvas}
              />
            </div>
          )}
        </main>

        {rightSidebarOpen && activeView !== 'graph' && !isReadOnlyShare && (
          <>
            <div
              className="fixed inset-0 z-30 bg-black/45 md:hidden"
              onClick={toggleRightSidebar}
            />
            <aside
              className="fixed md:static inset-y-0 right-0 z-40 md:z-auto w-[280px] shrink-0 border-l min-h-0 overflow-hidden flex flex-col shadow-2xl md:shadow-none"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border)',
              }}
            >
              <PropertiesInspector onOpenNote={handleOpenNote} />
            </aside>
          </>
        )}
      </div>

      <CommandPalette
        isOpen={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        onOpenAiAssistant={() => setAiOpen(true)}
        onOpenCollab={() => setCollabOpen(true)}
        onOpenTemplates={() => setTemplatesOpen(true)}
        onOpenGlobalSearch={() => setGlobalSearchOpen(true)}
        onOpenSnapshots={() => setSnapshotsOpen(true)}
        onStartPresentation={() => setPresenting(true)}
      />

      <GlobalSearchModal
        isOpen={globalSearchOpen}
        onClose={() => setGlobalSearchOpen(false)}
      />

      <TemplatesModal
        isOpen={templatesOpen}
        onClose={() => setTemplatesOpen(false)}
      />

      <AiAssistantModal
        isOpen={aiOpen}
        onClose={() => setAiOpen(false)}
      />

      <SnapshotsModal
        isOpen={snapshotsOpen}
        onClose={() => setSnapshotsOpen(false)}
      />

      <CollabModal
        isOpen={collabOpen}
        onClose={() => setCollabOpen(false)}
        collabRoom={collabRoom}
        peerName={peerName}
        remotePeers={remotePeers}
        rtcStatus={rtcStatus}
        collabStatus={collabStatus}
        queuedUpdates={queuedUpdates}
        onJoinRoom={handleJoinRoom}
        onLeaveRoom={handleLeaveRoom}
        onCreateWebRtcOffer={async () => {
          if (!collabRef.current) throw new Error('Join a room first');
          return collabRef.current.createOfferCode();
        }}
        onAcceptWebRtcOffer={async (code) => {
          if (!collabRef.current) throw new Error('Join a room first');
          return collabRef.current.acceptOfferAndCreateAnswer(code);
        }}
        onAcceptWebRtcAnswer={async (code) => {
          if (!collabRef.current) throw new Error('Join a room first');
          await collabRef.current.acceptAnswer(code);
        }}
        dirHandle={dirHandle}
        onSetDirHandle={setDirHandle}
      />

      <ExportModal
        open={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
      />

      <ShortcutsModal
        open={shortcutsModalOpen}
        onClose={() => setShortcutsModalOpen(false)}
      />

      {presenting && resolvedCanvasObj && (
        <PresentationOverlay
          canvas={resolvedCanvasObj}
          onClose={() => setPresenting(false)}
          onOpenNote={handleOpenNote}
        />
      )}

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-16 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full border text-xs font-medium flex items-center gap-2 pointer-events-none"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--accent)',
            color: 'var(--text-primary)',
            boxShadow: 'var(--shadow-lg)',
          }}
        >
          <span
            className="w-2 h-2 rounded-full"
            style={{ backgroundColor: 'var(--accent)' }}
          />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
