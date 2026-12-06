import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FileText, FolderTree, PenTool, Shapes } from 'lucide-react';
import { useWorkspaceStore } from './store/useWorkspaceStore';
import { TopBar } from './components/shell/TopBar';
import { CommandPalette } from './components/shell/CommandPalette';
import { VaultExplorer } from './components/sidebar/VaultExplorer';
import { ShapeLibraryPanel } from './components/sidebar/ShapeLibraryPanel';
import { CanvasViewport } from './components/canvas/CanvasViewport';
import { MarkdownEditor } from './components/markdown/MarkdownEditor';
import { KnowledgeGraphView } from './components/graph/KnowledgeGraphView';
import { PropertiesInspector } from './components/inspector/PropertiesInspector';

export default function App() {
  const theme = useWorkspaceStore((s) => s.theme);
  const activeView = useWorkspaceStore((s) => s.activeView);
  const activeCanvasId = useWorkspaceStore((s) => s.activeCanvasId);
  const activeNoteId = useWorkspaceStore((s) => s.activeNoteId);
  const canvases = useWorkspaceStore((s) => s.canvases);
  const notes = useWorkspaceStore((s) => s.notes);
  const leftTab = useWorkspaceStore((s) => s.leftTab);
  const leftSidebarOpen = useWorkspaceStore((s) => s.leftSidebarOpen);
  const rightSidebarOpen = useWorkspaceStore((s) => s.rightSidebarOpen);
  const toast = useWorkspaceStore((s) => s.toast);

  const setLeftTab = useWorkspaceStore((s) => s.setLeftTab);
  const setActiveNote = useWorkspaceStore((s) => s.setActiveNote);
  const setActiveCanvas = useWorkspaceStore((s) => s.setActiveCanvas);
  const setActiveView = useWorkspaceStore((s) => s.setActiveView);
  const showToast = useWorkspaceStore((s) => s.showToast);

  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [splitRatio, setSplitRatio] = useState(0.52);
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const splitContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => {
      showToast(null);
    }, 2800);
    return () => window.clearTimeout(timer);
  }, [toast, showToast]);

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

  const resolvedCanvasId =
    canvases.find((c) => c.id === activeCanvasId)?.id ?? canvases[0]?.id ?? '';
  const resolvedNoteId =
    notes.find((n) => n.id === activeNoteId)?.id ?? notes[0]?.id ?? '';

  return (
    <div
      className="h-screen w-screen flex flex-col overflow-hidden"
      style={{
        backgroundColor: 'var(--bg-app)',
        color: 'var(--text-primary)',
      }}
    >
      <TopBar onOpenCommandPalette={() => setCommandPaletteOpen(true)} />

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Sidebar (248px, collapsible, clean underline tabs) */}
        {leftSidebarOpen && (
          <aside
            className="w-[248px] shrink-0 flex flex-col border-r min-h-0 overflow-hidden"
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
                />
              ) : (
                <ShapeLibraryPanel onInsertShape={handleInsertShape} />
              )}
            </div>
          </aside>
        )}

        {/* Center Stage */}
        <main className="flex-1 min-w-0 relative flex min-h-0 overflow-hidden">
          {activeView === 'canvas' && (
            <div className="flex-1 min-w-0 min-h-0 relative">
              <CanvasViewport onOpenNote={handleOpenNote} />
            </div>
          )}

          {activeView === 'split' && (
            <div
              ref={splitContainerRef}
              className={`flex-1 flex min-w-0 min-h-0 overflow-hidden ${
                isDraggingSplit ? 'select-none' : ''
              }`}
            >
              {/* Left Split Pane: Canvas */}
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
                    {canvases.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex-1 min-h-0 relative">
                  <CanvasViewport
                    canvasId={resolvedCanvasId}
                    onOpenNote={handleOpenNote}
                  />
                </div>
              </div>

              {/* Clean thin draggable divider */}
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

              {/* Right Split Pane: Markdown Note */}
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
                    {notes.map((n) => (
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

        {/* Right Inspector (280px, collapsible, hidden by default for airy workspace) */}
        {rightSidebarOpen && activeView !== 'graph' && (
          <aside
            className="w-[280px] shrink-0 border-l min-h-0 overflow-hidden flex flex-col"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border)',
            }}
          >
            <PropertiesInspector onOpenNote={handleOpenNote} />
          </aside>
        )}
      </div>

      <CommandPalette
        isOpen={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full border text-xs font-medium flex items-center gap-2 pointer-events-none"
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
