import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Columns2,
  FileText,
  History,
  LayoutGrid,
  Moon,
  Network,
  PenTool,
  Plus,
  Presentation,
  RotateCcw,
  Search,
  Sparkles,
  Sun,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { WorkspaceView } from '../../types';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenAiAssistant: () => void;
  onOpenCollab: () => void;
  onOpenTemplates: () => void;
  onOpenGlobalSearch: () => void;
  onOpenSnapshots: () => void;
  onStartPresentation: () => void;
}

interface PaletteItem {
  id: string;
  category: 'note' | 'canvas' | 'view' | 'action';
  categoryLabel: string;
  title: string;
  subtitle?: string;
  keywords: string;
  icon: React.FC<{ className?: string }>;
  accentColor: string;
  run: () => void;
}

function fuzzyScore(query: string, target: string): number {
  const q = query.trim().toLowerCase();
  if (!q) return 1;
  const t = target.toLowerCase();

  const exactIdx = t.indexOf(q);
  if (exactIdx === 0) return 120 - t.length * 0.1;
  if (exactIdx > 0) return 90 - exactIdx * 0.5;

  let qi = 0;
  let score = 0;
  let streak = 0;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      qi++;
      streak++;
      score += 10 + streak * 3;
    } else {
      streak = 0;
    }
  }
  return qi === q.length ? score : -1;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  onOpenAiAssistant,
  onOpenCollab,
  onOpenTemplates,
  onOpenGlobalSearch,
  onOpenSnapshots,
  onStartPresentation,
}) => {
  const notes = useWorkspaceStore((s) => s.notes);
  const canvases = useWorkspaceStore((s) => s.canvases);
  const theme = useWorkspaceStore((s) => s.theme);

  const setActiveNote = useWorkspaceStore((s) => s.setActiveNote);
  const setActiveCanvas = useWorkspaceStore((s) => s.setActiveCanvas);
  const setActiveView = useWorkspaceStore((s) => s.setActiveView);
  const createNote = useWorkspaceStore((s) => s.createNote);
  const createCanvas = useWorkspaceStore((s) => s.createCanvas);
  const openOrCreateDailyNote = useWorkspaceStore((s) => s.openOrCreateDailyNote);
  const applyAutoLayout = useWorkspaceStore((s) => s.applyAutoLayout);
  const setTheme = useWorkspaceStore((s) => s.setTheme);
  const resetStarterVault = useWorkspaceStore((s) => s.resetStarterVault);
  const showToast = useWorkspaceStore((s) => s.showToast);

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  }, [isOpen]);

  const allItems = useMemo<PaletteItem[]>(() => {
    const viewItems: Array<{
      id: WorkspaceView;
      title: string;
      subtitle: string;
      icon: React.FC<{ className?: string }>;
    }> = [
      { id: 'canvas', title: 'Canvas', subtitle: 'View · Infinite Sketch & Vector Canvas', icon: PenTool },
      { id: 'split', title: 'Split', subtitle: 'View · Canvas + Markdown Side by Side', icon: Columns2 },
      { id: 'markdown', title: 'Notes', subtitle: 'View · Markdown Notes & Links', icon: FileText },
      { id: 'graph', title: 'Graph', subtitle: 'View · Interactive Knowledge Graph', icon: Network },
    ];

    const items: PaletteItem[] = [
      ...notes.map<PaletteItem>((note) => ({
        id: `note-${note.id}`,
        category: 'note',
        categoryLabel: 'Note',
        title: note.title,
        subtitle:
          note.tags.length > 0
            ? note.tags.map((t) => `#${t}`).join(' ')
            : 'Markdown Note',
        keywords: `${note.title} ${note.tags.join(' ')} note markdown`,
        icon: FileText,
        accentColor: 'var(--accent)',
        run: () => {
          setActiveNote(note.id);
          onClose();
        },
      })),
      ...canvases.map<PaletteItem>((canvas) => ({
        id: `canvas-${canvas.id}`,
        category: 'canvas',
        categoryLabel: canvas.defaultRenderStyle === 'sketch' ? 'Sketch' : 'Vector',
        title: canvas.title,
        subtitle: `${canvas.elements.length} items · ${
          canvas.defaultRenderStyle === 'sketch' ? 'Sketch Style' : 'Vector Style'
        }`,
        keywords: `${canvas.title} canvas diagram sketch vector`,
        icon: PenTool,
        accentColor: 'var(--teal)',
        run: () => {
          setActiveCanvas(canvas.id);
          onClose();
        },
      })),
      ...viewItems.map<PaletteItem>((v) => ({
        id: `view-${v.id}`,
        category: 'view',
        categoryLabel: 'View',
        title: v.title,
        subtitle: v.subtitle,
        keywords: `${v.title} ${v.subtitle} view`,
        icon: v.icon,
        accentColor: 'var(--amber)',
        run: () => {
          setActiveView(v.id);
          onClose();
        },
      })),
      {
        id: 'action-new-note',
        category: 'action',
        categoryLabel: 'Action',
        title: 'New Note',
        subtitle: 'Create a new Markdown note in the workspace',
        keywords: 'new note create markdown',
        icon: Plus,
        accentColor: 'var(--accent)',
        run: () => {
          createNote(`Untitled Note ${notes.length + 1}`);
          setActiveView('markdown');
          showToast('New note created');
          onClose();
        },
      },
      {
        id: 'action-new-sketch',
        category: 'action',
        categoryLabel: 'Action',
        title: 'New Sketch Canvas',
        subtitle: 'Create a hand-drawn style sketch board',
        keywords: 'new sketch canvas hand-drawn board',
        icon: Sparkles,
        accentColor: 'var(--teal)',
        run: () => {
          createCanvas(`Sketch Board ${canvases.length + 1}`, null, 'sketch');
          setActiveView('canvas');
          showToast('New sketch board created');
          onClose();
        },
      },
      {
        id: 'action-new-diagram',
        category: 'action',
        categoryLabel: 'Action',
        title: 'New Vector Diagram',
        subtitle: 'Create a structured vector diagram canvas',
        keywords: 'new vector diagram structured canvas',
        icon: Network,
        accentColor: 'var(--teal)',
        run: () => {
          createCanvas(`Diagram ${canvases.length + 1}`, null, 'crisp');
          setActiveView('canvas');
          showToast('New vector diagram created');
          onClose();
        },
      },
      {
        id: 'action-daily-note',
        category: 'action',
        categoryLabel: 'Action',
        title: "Open Today's Daily Note",
        subtitle: 'Create or open today’s journal note',
        keywords: 'daily note journal today',
        icon: Calendar,
        accentColor: 'var(--teal)',
        run: () => {
          openOrCreateDailyNote();
          setActiveView('markdown');
          onClose();
        },
      },
      {
        id: 'action-templates',
        category: 'action',
        categoryLabel: 'Action',
        title: 'Templates & Mermaid Converter',
        subtitle: 'Create from canvas/note templates or convert Mermaid',
        keywords: 'templates mermaid diagram import export',
        icon: LayoutGrid,
        accentColor: 'var(--accent)',
        run: () => {
          onClose();
          onOpenTemplates();
        },
      },
      {
        id: 'action-global-search',
        category: 'action',
        categoryLabel: 'Action',
        title: 'Global Full-Text Search (Ctrl+Shift+F)',
        subtitle: 'Search across all notes, tags, canvases, and shapes',
        keywords: 'global search find fulltext',
        icon: Search,
        accentColor: 'var(--accent)',
        run: () => {
          onClose();
          onOpenGlobalSearch();
        },
      },
      {
        id: 'action-ai',
        category: 'action',
        categoryLabel: 'Action',
        title: 'AI Diagram & Note Assistant',
        subtitle: 'Generate diagrams from prompts, summarize canvases, suggest links',
        keywords: 'ai assistant generate prompt summarize',
        icon: Sparkles,
        accentColor: 'var(--accent)',
        run: () => {
          onClose();
          onOpenAiAssistant();
        },
      },
      {
        id: 'action-presentation',
        category: 'action',
        categoryLabel: 'Action',
        title: 'Start Presentation Mode',
        subtitle: 'Present canvas frames as fullscreen slides',
        keywords: 'presentation slides frames fullscreen',
        icon: Presentation,
        accentColor: 'var(--amber)',
        run: () => {
          onClose();
          onStartPresentation();
        },
      },
      {
        id: 'action-snapshots',
        category: 'action',
        categoryLabel: 'Action',
        title: 'Version Snapshots',
        subtitle: 'Save or restore canvas and note checkpoints',
        keywords: 'snapshots version history checkpoint restore',
        icon: History,
        accentColor: 'var(--accent)',
        run: () => {
          onClose();
          onOpenSnapshots();
        },
      },
      {
        id: 'action-collab',
        category: 'action',
        categoryLabel: 'Action',
        title: 'Collaborate, Share Link & Local Sync',
        subtitle: 'Live CRDT room, read-only share URL, or disk folder sync',
        keywords: 'collaborate live room webrtc share link disk folder sync',
        icon: Users,
        accentColor: 'var(--teal)',
        run: () => {
          onClose();
          onOpenCollab();
        },
      },
      {
        id: 'action-layout-tb',
        category: 'action',
        categoryLabel: 'Action',
        title: 'Auto-Layout Canvas (Top-Down)',
        subtitle: 'Organize connected nodes top to bottom',
        keywords: 'auto layout arrange top down hierarchical',
        icon: Wand2,
        accentColor: 'var(--teal)',
        run: () => {
          applyAutoLayout('TB');
          onClose();
        },
      },
      {
        id: 'action-layout-lr',
        category: 'action',
        categoryLabel: 'Action',
        title: 'Auto-Layout Canvas (Left-Right)',
        subtitle: 'Organize connected nodes left to right',
        keywords: 'auto layout arrange left right horizontal',
        icon: Wand2,
        accentColor: 'var(--teal)',
        run: () => {
          applyAutoLayout('LR');
          onClose();
        },
      },
      {
        id: 'action-toggle-theme',
        category: 'action',
        categoryLabel: 'Action',
        title: 'Toggle Theme',
        subtitle: theme === 'dark' ? 'Switch to Light theme' : 'Switch to Dark theme',
        keywords: 'toggle theme dark light appearance',
        icon: theme === 'dark' ? Sun : Moon,
        accentColor: 'var(--amber)',
        run: () => {
          const next = theme === 'dark' ? 'light' : 'dark';
          setTheme(next);
          showToast(next === 'dark' ? 'Dark theme enabled' : 'Light theme enabled');
          onClose();
        },
      },
      {
        id: 'action-reset-vault',
        category: 'action',
        categoryLabel: 'Action',
        title: 'Reset Sample Workspace',
        subtitle: 'Restore starter notes and canvases',
        keywords: 'reset sample demo starter workspace',
        icon: RotateCcw,
        accentColor: 'var(--danger)',
        run: () => {
          resetStarterVault();
          onClose();
        },
      },
    ];

    return items;
  }, [
    notes,
    canvases,
    theme,
    setActiveNote,
    setActiveCanvas,
    setActiveView,
    createNote,
    createCanvas,
    openOrCreateDailyNote,
    applyAutoLayout,
    setTheme,
    resetStarterVault,
    showToast,
    onClose,
    onOpenAiAssistant,
    onOpenCollab,
    onOpenTemplates,
    onOpenGlobalSearch,
    onOpenSnapshots,
    onStartPresentation,
  ]);

  const filteredItems = useMemo(() => {
    if (!query.trim()) return allItems;
    return allItems
      .map((item) => ({
        item,
        score: Math.max(
          fuzzyScore(query, item.title),
          fuzzyScore(query, item.keywords) * 0.85,
        ),
      }))
      .filter((entry) => entry.score >= 0)
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.item);
  }, [allItems, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    const activeEl = itemRefs.current[selectedIndex];
    if (activeEl) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex]);

  if (!isOpen) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filteredItems.length > 0) {
        setSelectedIndex((prev) => (prev + 1) % filteredItems.length);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filteredItems.length > 0) {
        setSelectedIndex((prev) => (prev - 1 + filteredItems.length) % filteredItems.length);
      }
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const target = filteredItems[selectedIndex];
      if (target) target.run();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4"
      style={{ backgroundColor: 'rgba(5, 8, 15, 0.55)', backdropFilter: 'blur(4px)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Command Palette"
    >
      <div
        className="w-full max-w-xl rounded-2xl border overflow-hidden flex flex-col"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border)',
          boxShadow: 'var(--shadow-lg)',
        }}
        onKeyDown={handleKeyDown}
      >
        <div
          className="flex items-center gap-3 px-4 py-3.5 border-b"
          style={{ borderColor: 'var(--border)' }}
        >
          <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search notes, canvases, or commands..."
            className="flex-1 bg-transparent outline-none text-sm"
            style={{ color: 'var(--text-primary)' }}
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="p-1 rounded-md cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
              aria-label="Clear search"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <kbd
            className="text-[10px] px-1.5 py-0.5 rounded border font-mono-code"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border)',
              color: 'var(--text-muted)',
            }}
          >
            ESC
          </kbd>
        </div>

        <div className="max-h-[55vh] overflow-y-auto p-2 space-y-0.5">
          {filteredItems.length === 0 ? (
            <div
              className="py-10 text-center text-xs"
              style={{ color: 'var(--text-muted)' }}
            >
              No results found for “{query}”.
            </div>
          ) : (
            filteredItems.map((item, idx) => {
              const Icon = item.icon;
              const isSelected = idx === selectedIndex;
              return (
                <button
                  key={item.id}
                  ref={(el) => {
                    itemRefs.current[idx] = el;
                  }}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => item.run()}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer"
                  style={{
                    backgroundColor: isSelected ? 'var(--accent-soft)' : 'transparent',
                  }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        borderColor: isSelected ? 'var(--accent)' : 'var(--border-subtle)',
                        color: item.accentColor,
                      }}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div
                        className="text-xs font-medium truncate"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {item.title}
                      </div>
                      {item.subtitle && (
                        <div
                          className="text-[11px] truncate"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          {item.subtitle}
                        </div>
                      )}
                    </div>
                  </div>
                  <span
                    className="text-[10px] px-2 py-0.5 rounded-full border shrink-0 font-medium"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    {item.categoryLabel}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div
          className="flex items-center justify-between px-4 py-2 border-t text-[11px]"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-muted)',
          }}
        >
          <div className="flex items-center gap-3">
            <span>↑↓ Navigate</span>
            <span>↵ Select</span>
            <span>Esc Close</span>
          </div>
          <span>{filteredItems.length} results</span>
        </div>
      </div>
    </div>
  );
};
