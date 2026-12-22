import React, { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  Code2,
  Columns2,
  Download,
  ExternalLink,
  FileCode2,
  FileJson,
  FileText,
  History,
  Image,
  Keyboard,
  LayoutGrid,
  Moon,
  MoreHorizontal,
  Network,
  PanelLeft,
  PanelRight,
  PenTool,
  Presentation,
  Redo2,
  RotateCcw,
  Search,
  Sparkles,
  Sun,
  Undo2,
  Upload,
  Users,
  Wand2,
} from 'lucide-react';
import {
  selectCanRedo,
  selectCanUndo,
  selectRedoLabel,
  selectUndoLabel,
  useWorkspaceStore,
} from '../../store/useWorkspaceStore';
import { CollabConnectionStatus, RemotePeer, WorkspaceView } from '../../types';
import {
  exportCanvasToDiagramXml,
  exportCanvasToPng,
  exportCanvasToSvg,
} from '../../utils/geometry';
import { exportCanvasToMermaid } from '../../utils/mermaid';

interface TopBarProps {
  onOpenCommandPalette: () => void;
  onOpenAiAssistant: () => void;
  onOpenCollab: () => void;
  onOpenTemplates: () => void;
  onOpenGlobalSearch: () => void;
  onOpenSnapshots: () => void;
  onStartPresentation: () => void;
  onOpenExport?: () => void;
  onOpenShortcuts?: () => void;
  isLiveCollab?: boolean;
  isDiskSynced?: boolean;
  collabStatus?: CollabConnectionStatus;
  remotePeers?: RemotePeer[];
  queuedUpdates?: number;
  onPeerClick?: (peer: RemotePeer) => void;
}

const VIEW_TABS: Array<{
  id: WorkspaceView;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'canvas', label: 'Canvas', icon: PenTool },
  { id: 'split', label: 'Split', icon: Columns2 },
  { id: 'markdown', label: 'Notes', icon: FileText },
  { id: 'graph', label: 'Graph', icon: Network },
];

function sanitizeFilename(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\-_\s]/gi, '')
      .replace(/\s+/g, '-') || 'slatework-export'
  );
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const TopBar: React.FC<TopBarProps> = ({
  onOpenCommandPalette,
  onOpenAiAssistant,
  onOpenCollab,
  onOpenTemplates,
  onOpenGlobalSearch,
  onOpenSnapshots,
  onStartPresentation,
  onOpenExport,
  onOpenShortcuts,
  isLiveCollab = false,
  isDiskSynced = false,
  collabStatus = 'disconnected',
  remotePeers = [],
  queuedUpdates = 0,
  onPeerClick,
}) => {
  const theme = useWorkspaceStore((s) => s.theme);
  const activeView = useWorkspaceStore((s) => s.activeView);
  const activeCanvasId = useWorkspaceStore((s) => s.activeCanvasId);
  const activeNoteId = useWorkspaceStore((s) => s.activeNoteId);
  const canvases = useWorkspaceStore((s) => s.canvases);
  const notes = useWorkspaceStore((s) => s.notes);
  const saveStatus = useWorkspaceStore((s) => s.saveStatus);
  const canUndo = useWorkspaceStore((s) => selectCanUndo(s));
  const canRedo = useWorkspaceStore((s) => selectCanRedo(s));
  const undoLabel = useWorkspaceStore((s) => selectUndoLabel(s));
  const redoLabel = useWorkspaceStore((s) => selectRedoLabel(s));
  const leftSidebarOpen = useWorkspaceStore((s) => s.leftSidebarOpen);
  const rightSidebarOpen = useWorkspaceStore((s) => s.rightSidebarOpen);

  const setTheme = useWorkspaceStore((s) => s.setTheme);
  const setActiveView = useWorkspaceStore((s) => s.setActiveView);
  const toggleLeftSidebar = useWorkspaceStore((s) => s.toggleLeftSidebar);
  const toggleRightSidebar = useWorkspaceStore((s) => s.toggleRightSidebar);
  const undo = useWorkspaceStore((s) => s.undo);
  const redo = useWorkspaceStore((s) => s.redo);
  const applyAutoLayout = useWorkspaceStore((s) => s.applyAutoLayout);
  const openOrCreateDailyNote = useWorkspaceStore((s) => s.openOrCreateDailyNote);
  const exportVaultJson = useWorkspaceStore((s) => s.exportVaultJson);
  const importVaultJson = useWorkspaceStore((s) => s.importVaultJson);
  const resetStarterVault = useWorkspaceStore((s) => s.resetStarterVault);
  const showToast = useWorkspaceStore((s) => s.showToast);

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeCanvas = canvases.find((c) => c.id === activeCanvasId) ?? canvases[0];
  const activeNote = notes.find((n) => n.id === activeNoteId) ?? notes[0];
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  useEffect(() => {
    const onUp = () => setIsOnline(true);
    const onDown = () => setIsOnline(false);
    window.addEventListener('online', onUp);
    window.addEventListener('offline', onDown);
    return () => {
      window.removeEventListener('online', onUp);
      window.removeEventListener('offline', onDown);
    };
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [menuOpen]);

  const handleExportSvg = () => {
    if (!activeCanvas) return;
    const svg = exportCanvasToSvg(activeCanvas, notes, theme);
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    triggerDownload(blob, `${sanitizeFilename(activeCanvas.title)}.svg`);
    setMenuOpen(false);
    showToast('SVG downloaded');
  };

  const handleExportPng = async () => {
    if (!activeCanvas) return;
    setMenuOpen(false);
    const blob = await exportCanvasToPng(activeCanvas, notes, theme);
    if (!blob) {
      showToast('PNG export failed');
      return;
    }
    triggerDownload(blob, `${sanitizeFilename(activeCanvas.title)}.png`);
    showToast('PNG image downloaded');
  };

  const handleExportXml = () => {
    if (!activeCanvas) return;
    const xml = exportCanvasToDiagramXml(activeCanvas);
    const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' });
    triggerDownload(blob, `${sanitizeFilename(activeCanvas.title)}.xml`);
    setMenuOpen(false);
    showToast('Diagram XML downloaded');
  };

  const handleExportMermaid = () => {
    if (!activeCanvas) return;
    const mmd = exportCanvasToMermaid(activeCanvas);
    navigator.clipboard?.writeText(mmd);
    setMenuOpen(false);
    showToast('Mermaid code copied to clipboard');
  };

  const handleExportMarkdown = () => {
    if (!activeNote) return;
    const blob = new Blob([activeNote.content], { type: 'text/markdown;charset=utf-8' });
    triggerDownload(blob, `${sanitizeFilename(activeNote.title)}.md`);
    setMenuOpen(false);
    showToast('Markdown note downloaded');
  };

  const handleExportJson = () => {
    const json = exportVaultJson();
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    triggerDownload(blob, `slatework-workspace-${new Date().toISOString().slice(0, 10)}.json`);
    setMenuOpen(false);
    showToast('Workspace JSON downloaded');
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setMenuOpen(false);
    if (!file) return;
    try {
      const text = await file.text();
      const ok = importVaultJson(text);
      if (!ok) {
        showToast('Invalid workspace JSON file');
      }
    } catch {
      showToast('Could not read file');
    }
  };

  const docTitleText = (() => {
    if (activeView === 'canvas') {
      return activeCanvas ? activeCanvas.title : 'Canvas';
    }
    if (activeView === 'markdown') {
      return activeNote ? activeNote.title : 'Notes';
    }
    if (activeView === 'split') {
      return `${activeCanvas?.title ?? 'Canvas'}  ·  ${activeNote?.title ?? 'Note'}`;
    }
    return `${notes.length} notes · ${canvases.length} canvases`;
  })();

  return (
    <header
      className="h-13 shrink-0 flex items-center justify-between gap-1 sm:gap-4 px-1.5 sm:px-4 border-b select-none z-30"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border)',
      }}
    >
      {/* Left: Ghost sidebar toggle, minimal Slatework mark, quiet doc title */}
      <div className="flex items-center gap-1 sm:gap-2.5 min-w-0 shrink-0">
        <button
          type="button"
          onClick={toggleLeftSidebar}
          title={leftSidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
          aria-label="Toggle left sidebar"
          className="p-1.5 sm:p-2 rounded-lg transition-colors cursor-pointer hover:bg-[var(--bg-hover)] shrink-0"
          style={{
            color: leftSidebarOpen ? 'var(--text-primary)' : 'var(--text-muted)',
          }}
        >
          <PanelLeft className="w-4 h-4" />
        </button>

        <div className="hidden sm:flex items-center gap-2 pr-1">
          <div
            className="w-6 h-6 rounded-md flex items-center justify-center shrink-0 shadow-sm"
            style={{
              background: 'linear-gradient(135deg, #6366f1 0%, #14b8a6 100%)',
            }}
          >
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
              <rect x="2" y="2" width="7" height="7" rx="2" stroke="white" strokeWidth="1.8" />
              <rect x="7" y="7" width="7" height="7" rx="2" fill="white" fillOpacity="0.9" />
            </svg>
          </div>
          <span
            className="font-semibold text-[13px] tracking-tight hidden sm:inline"
            style={{ color: 'var(--text-primary)' }}
          >
            Slatework
          </span>
          <a
            href="https://byteserix-hub.vercel.app"
            target="_blank"
            rel="noopener noreferrer"
            className="hidden xl:inline font-mono text-[10px] uppercase tracking-wider hover:opacity-100 opacity-70 transition-opacity"
            style={{ color: 'var(--text-muted)' }}
          >
            by ByteSerix
          </a>
        </div>

        <span className="hidden lg:inline text-[var(--border)]">/</span>

        <span
          className="hidden lg:inline text-xs font-medium truncate max-w-[200px]"
          style={{ color: 'var(--text-secondary)' }}
          title={docTitleText}
        >
          {docTitleText}
        </span>

        {/* Calm Autosave / Offline Status Pill */}
        <span
          data-testid="save-status-pill"
          className="hidden xl:inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium shrink-0"
          style={{
            borderColor: !isOnline
              ? 'rgba(244, 63, 94, 0.4)'
              : saveStatus === 'saving' || saveStatus === 'dirty'
                ? 'rgba(245, 158, 11, 0.35)'
                : 'rgba(16, 185, 129, 0.3)',
            color: !isOnline
              ? '#fda4af'
              : saveStatus === 'saving' || saveStatus === 'dirty'
                ? '#fcd34d'
                : '#6ee7b7',
            backgroundColor: !isOnline
              ? 'rgba(244, 63, 94, 0.1)'
              : saveStatus === 'saving' || saveStatus === 'dirty'
                ? 'rgba(245, 158, 11, 0.08)'
                : 'rgba(16, 185, 129, 0.08)',
          }}
          title={!isOnline ? 'Working offline — changes saved locally' : 'Autosaved locally'}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              !isOnline
                ? 'bg-rose-400'
                : saveStatus === 'saving' || saveStatus === 'dirty'
                  ? 'bg-amber-400'
                  : 'bg-emerald-400'
            }`}
          />
          {!isOnline
            ? 'Offline'
            : saveStatus === 'saving'
              ? 'Saving…'
              : saveStatus === 'dirty'
                ? 'Unsaved'
                : 'Saved'}
        </span>
      </div>

      {/* Center: Spacious 4-way View Switcher */}
      <nav
        aria-label="Workspace views"
        className="flex items-center p-0.5 sm:p-1 rounded-xl gap-0.5 sm:gap-1 shrink-0"
        style={{
          backgroundColor: 'var(--bg-elevated)',
        }}
      >
        {VIEW_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeView === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveView(tab.id)}
              className="flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: isActive ? 'var(--bg-surface)' : 'transparent',
                color: isActive ? 'var(--text-primary)' : 'var(--text-muted)',
                boxShadow: isActive ? 'var(--shadow-sm)' : 'none',
              }}
            >
              <Icon className="w-3.5 h-3.5" />
              <span className="hidden md:inline">{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Right: Quiet controls + AI + Collab + unified ... menu */}
      <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
        {(activeView === 'canvas' || activeView === 'split' || activeView === 'markdown') && (
          <div className="hidden sm:flex items-center gap-0.5 mr-0.5">
            <button
              type="button"
              onClick={() => undo()}
              disabled={!canUndo}
              title={undoLabel ? `Undo: ${undoLabel} (Ctrl+Z)` : 'Undo (Ctrl+Z)'}
              aria-label="Undo"
              className="p-2 rounded-lg transition-colors cursor-pointer hover:bg-[var(--bg-hover)] disabled:opacity-30 disabled:cursor-not-allowed"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => redo()}
              disabled={!canRedo}
              title={redoLabel ? `Redo: ${redoLabel} (Ctrl+Shift+Z)` : 'Redo (Ctrl+Shift+Z)'}
              aria-label="Redo"
              className="p-2 rounded-lg transition-colors cursor-pointer hover:bg-[var(--bg-hover)] disabled:opacity-30 disabled:cursor-not-allowed"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Redo2 className="w-4 h-4" />
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={onOpenCommandPalette}
          title="Command Palette (Ctrl+K)"
          aria-label="Command Palette"
          className="flex items-center gap-1.5 p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg text-xs transition-colors cursor-pointer hover:bg-[var(--bg-hover)]"
          style={{ color: 'var(--text-secondary)' }}
        >
          <Search className="w-3.5 h-3.5" />
          <span className="hidden xl:inline">Search</span>
          <kbd
            className="hidden md:inline-block text-[10px] px-1.5 py-0.5 rounded font-mono-code"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              color: 'var(--text-muted)',
            }}
          >
            Ctrl+K
          </kbd>
        </button>

        <button
          type="button"
          onClick={onOpenAiAssistant}
          title="AI Assistant"
          aria-label="AI Assistant"
          className="hidden sm:inline-flex p-2 rounded-lg transition-colors cursor-pointer hover:bg-[var(--bg-hover)]"
          style={{ color: 'var(--accent-hover)' }}
        >
          <Sparkles className="w-4 h-4" />
        </button>

        {remotePeers.length > 0 && (
          <div className="hidden md:flex items-center -space-x-1.5 mr-1">
            {remotePeers.slice(0, 4).map((peer) => (
              <button
                key={`hdr-peer-${peer.id}`}
                type="button"
                onClick={() => onPeerClick?.(peer)}
                title={`${peer.name}${peer.status ? ` (${peer.status})` : ''} — click to jump`}
                className="w-6 h-6 rounded-full border-2 border-[var(--bg-surface)] text-[10px] font-bold text-white flex items-center justify-center shadow-sm cursor-pointer hover:scale-110 transition-transform"
                style={{ backgroundColor: peer.color }}
              >
                {peer.name.slice(0, 1).toUpperCase()}
              </button>
            ))}
          </div>
        )}

        {onOpenExport && (
          <button
            type="button"
            onClick={onOpenExport}
            title="Export PDF / SVG / PNG (Ctrl+E)"
            aria-label="Export document"
            className="hidden sm:inline-flex p-2 rounded-lg transition-colors cursor-pointer hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Download className="w-4 h-4" />
          </button>
        )}

        {onOpenShortcuts && (
          <button
            type="button"
            onClick={onOpenShortcuts}
            title="Keyboard Shortcuts (?)"
            aria-label="Keyboard shortcuts"
            className="hidden lg:inline-flex p-2 rounded-lg transition-colors cursor-pointer hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Keyboard className="w-4 h-4" />
          </button>
        )}

        <button
          type="button"
          onClick={onOpenCollab}
          title={
            isLiveCollab
              ? `Live room: ${collabStatus}${queuedUpdates > 0 ? ` (${queuedUpdates} queued)` : ''}`
              : 'Collaborate, Share & Local Sync'
          }
          aria-label="Collaborate and Sync"
          className="relative p-1.5 sm:p-2 rounded-lg transition-colors cursor-pointer hover:bg-[var(--bg-hover)]"
          style={{ color: isLiveCollab || isDiskSynced ? 'var(--teal)' : 'var(--text-secondary)' }}
        >
          <Users className="w-4 h-4" />
          {(isLiveCollab || isDiskSynced) && (
            <span
              className={`absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full ${
                collabStatus === 'offline'
                  ? 'bg-rose-400'
                  : collabStatus === 'reconnecting' || collabStatus === 'connecting'
                    ? 'bg-amber-400 animate-pulse'
                    : 'bg-emerald-400'
              }`}
            />
          )}
        </button>

        <button
          type="button"
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          title={theme === 'dark' ? 'Switch to Light theme' : 'Switch to Dark theme'}
          aria-label="Toggle theme"
          className="p-1.5 sm:p-2 rounded-lg transition-colors cursor-pointer hover:bg-[var(--bg-hover)]"
          style={{ color: 'var(--text-secondary)' }}
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        {/* Unified Workspace / Export / Tools Menu */}
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          onChange={handleImportFile}
          className="hidden"
          aria-label="Import workspace JSON"
        />

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            title="Tools & Export"
            aria-label="Workspace menu"
            className="p-1.5 sm:p-2 rounded-lg transition-colors cursor-pointer hover:bg-[var(--bg-hover)]"
            style={{
              backgroundColor: menuOpen ? 'var(--bg-hover)' : 'transparent',
              color: 'var(--text-secondary)',
            }}
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>

          {menuOpen && (
            <div
              className="absolute right-0 mt-2 w-60 rounded-xl border py-1.5 z-50"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border)',
                boxShadow: 'var(--shadow-lg)',
              }}
            >
              <div
                className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                Studio Tools
              </div>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenTemplates();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-1.5 text-xs text-left hover:bg-[var(--bg-hover)] text-[var(--text-primary)] cursor-pointer"
              >
                <LayoutGrid className="w-3.5 h-3.5 text-indigo-400" />
                <span>Templates &amp; Mermaid</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  openOrCreateDailyNote();
                  setActiveView('markdown');
                }}
                className="w-full flex items-center gap-2.5 px-3 py-1.5 text-xs text-left hover:bg-[var(--bg-hover)] text-[var(--text-primary)] cursor-pointer"
              >
                <Calendar className="w-3.5 h-3.5 text-teal-400" />
                <span>Open Daily Note</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenGlobalSearch();
                }}
                className="w-full flex items-center justify-between px-3 py-1.5 text-xs text-left hover:bg-[var(--bg-hover)] text-[var(--text-primary)] cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <Search className="w-3.5 h-3.5 text-sky-400" />
                  <span>Global Search</span>
                </span>
                <span className="text-[10px] font-mono-code text-[var(--text-muted)]">Ctrl+Shift+F</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onStartPresentation();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-1.5 text-xs text-left hover:bg-[var(--bg-hover)] text-[var(--text-primary)] cursor-pointer"
              >
                <Presentation className="w-3.5 h-3.5 text-amber-400" />
                <span>Presentation Mode</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onOpenSnapshots();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-1.5 text-xs text-left hover:bg-[var(--bg-hover)] text-[var(--text-primary)] cursor-pointer"
              >
                <History className="w-3.5 h-3.5 text-purple-400" />
                <span>Version Snapshots</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  applyAutoLayout('LR');
                }}
                className="w-full flex items-center gap-2.5 px-3 py-1.5 text-xs text-left hover:bg-[var(--bg-hover)] text-[var(--text-primary)] cursor-pointer"
              >
                <Wand2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>Auto-Layout Canvas</span>
              </button>

              <div className="my-1.5 border-t" style={{ borderColor: 'var(--border-subtle)' }} />
              <div
                className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                Export
              </div>
              <button
                type="button"
                onClick={handleExportSvg}
                className="w-full flex items-center gap-2.5 px-3 py-1.5 text-xs text-left hover:bg-[var(--bg-hover)] text-[var(--text-primary)] cursor-pointer"
              >
                <FileCode2 className="w-3.5 h-3.5 text-indigo-400" />
                <span>Download SVG (.svg)</span>
              </button>
              <button
                type="button"
                onClick={handleExportPng}
                className="w-full flex items-center gap-2.5 px-3 py-1.5 text-xs text-left hover:bg-[var(--bg-hover)] text-[var(--text-primary)] cursor-pointer"
              >
                <Image className="w-3.5 h-3.5 text-teal-400" />
                <span>Download PNG (.png)</span>
              </button>
              <button
                type="button"
                onClick={handleExportXml}
                className="w-full flex items-center gap-2.5 px-3 py-1.5 text-xs text-left hover:bg-[var(--bg-hover)] text-[var(--text-primary)] cursor-pointer"
              >
                <Network className="w-3.5 h-3.5 text-amber-400" />
                <span>Diagram XML (.xml)</span>
              </button>
              <button
                type="button"
                onClick={handleExportMermaid}
                className="w-full flex items-center gap-2.5 px-3 py-1.5 text-xs text-left hover:bg-[var(--bg-hover)] text-[var(--text-primary)] cursor-pointer"
              >
                <Code2 className="w-3.5 h-3.5 text-sky-400" />
                <span>Copy Mermaid Code</span>
              </button>
              <button
                type="button"
                onClick={handleExportMarkdown}
                className="w-full flex items-center gap-2.5 px-3 py-1.5 text-xs text-left hover:bg-[var(--bg-hover)] text-[var(--text-primary)] cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-sky-400" />
                <span>Download Markdown (.md)</span>
              </button>
              <button
                type="button"
                onClick={handleExportJson}
                className="w-full flex items-center gap-2.5 px-3 py-1.5 text-xs text-left hover:bg-[var(--bg-hover)] text-[var(--text-primary)] cursor-pointer"
              >
                <FileJson className="w-3.5 h-3.5 text-emerald-400" />
                <span>Export Workspace (.json)</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full flex items-center gap-2.5 px-3 py-1.5 text-xs text-left hover:bg-[var(--bg-hover)] text-[var(--text-primary)] cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-indigo-400" />
                <span>Import Workspace (.json)</span>
              </button>

              <div className="my-1.5 border-t" style={{ borderColor: 'var(--border-subtle)' }} />
              <button
                type="button"
                onClick={() => {
                  resetStarterVault();
                  setMenuOpen(false);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-1.5 text-xs text-left hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Sample Workspace</span>
              </button>

              <div className="my-1.5 border-t" style={{ borderColor: 'var(--border-subtle)' }} />
              <a
                href="https://byteserix-hub.vercel.app"
                target="_blank"
                rel="noopener noreferrer"
                className="w-full flex items-center justify-between gap-2 px-3 py-1.5 text-xs hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]"
              >
                <span>More projects by ByteSerix</span>
                <ExternalLink className="w-3 h-3 opacity-60" />
              </a>
              <a
                href="https://github.com/byteserix/slatework"
                target="_blank"
                rel="noopener noreferrer"
                className="w-full flex items-center justify-between gap-2 px-3 py-1.5 text-xs hover:bg-[var(--bg-hover)] text-[var(--text-secondary)]"
              >
                <span>GitHub (byteserix/slatework)</span>
                <ExternalLink className="w-3 h-3 opacity-60" />
              </a>
            </div>
          )}
        </div>

        {activeView !== 'graph' && (
          <button
            type="button"
            onClick={toggleRightSidebar}
            title={rightSidebarOpen ? 'Hide inspector' : 'Show inspector'}
            aria-label="Toggle right inspector"
            className="p-1.5 sm:p-2 rounded-lg transition-colors cursor-pointer hover:bg-[var(--bg-hover)]"
            style={{
              backgroundColor: rightSidebarOpen ? 'var(--accent-soft)' : 'transparent',
              color: rightSidebarOpen ? 'var(--accent-hover)' : 'var(--text-muted)',
            }}
          >
            <PanelRight className="w-4 h-4" />
          </button>
        )}
      </div>
    </header>
  );
};
