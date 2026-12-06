import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileText, Hash, LayoutDashboard, Search, X } from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

interface GlobalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface SearchHit {
  id: string;
  kind: 'note' | 'canvas' | 'shape';
  title: string;
  subtitle: string;
  line?: number;
  open: () => void;
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  isOpen,
  onClose,
}) => {
  const notes = useWorkspaceStore((s) => s.notes);
  const canvases = useWorkspaceStore((s) => s.canvases);
  const setActiveNote = useWorkspaceStore((s) => s.setActiveNote);
  const setActiveCanvas = useWorkspaceStore((s) => s.setActiveCanvas);
  const setSelectedIds = useWorkspaceStore((s) => s.setSelectedIds);
  const setActiveView = useWorkspaceStore((s) => s.setActiveView);

  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [isOpen]);

  const hits = useMemo<SearchHit[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const results: SearchHit[] = [];

    for (const note of notes) {
      const titleHit = note.title.toLowerCase().includes(q);
      const lines = note.content.split(/\r?\n/);
      let matchedLineCount = 0;

      lines.forEach((ln, idx) => {
        if (matchedLineCount >= 3) return;
        if (ln.toLowerCase().includes(q)) {
          matchedLineCount += 1;
          results.push({
            id: `note-${note.id}-l${idx}`,
            kind: 'note',
            title: note.title,
            line: idx + 1,
            subtitle: ln.trim().slice(0, 110),
            open: () => {
              setActiveNote(note.id);
              setActiveView('markdown');
              onClose();
            },
          });
        }
      });

      if (titleHit && matchedLineCount === 0) {
        results.push({
          id: `note-title-${note.id}`,
          kind: 'note',
          title: note.title,
          subtitle: note.tags.map((t) => `#${t}`).join(' ') || 'Note title match',
          open: () => {
            setActiveNote(note.id);
            setActiveView('markdown');
            onClose();
          },
        });
      }
    }

    for (const canvas of canvases) {
      if (canvas.title.toLowerCase().includes(q)) {
        results.push({
          id: `canvas-${canvas.id}`,
          kind: 'canvas',
          title: canvas.title,
          subtitle: `${canvas.elements.length} canvas items`,
          open: () => {
            setActiveCanvas(canvas.id);
            setActiveView('canvas');
            onClose();
          },
        });
      }

      for (const el of canvas.elements) {
        const text = `${el.text} ${el.subtext || ''}`.trim();
        if (text && text.toLowerCase().includes(q)) {
          results.push({
            id: `shape-${canvas.id}-${el.id}`,
            kind: 'shape',
            title: el.text || el.type,
            subtitle: `Inside "${canvas.title}" (${el.type})`,
            open: () => {
              setActiveCanvas(canvas.id);
              setActiveView('canvas');
              setSelectedIds([el.id]);
              onClose();
            },
          });
        }
      }
    }

    return results.slice(0, 60);
  }, [query, notes, canvases, setActiveNote, setActiveCanvas, setSelectedIds, setActiveView, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4"
      style={{ backgroundColor: 'rgba(5, 8, 15, 0.55)', backdropFilter: 'blur(4px)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Global Search"
    >
      <div
        className="w-full max-w-2xl rounded-2xl border overflow-hidden flex flex-col"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border)',
          boxShadow: 'var(--shadow-lg)',
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
        }}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-[var(--border)]">
          <Search className="w-4 h-4 text-[var(--accent)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Full-text search across notes, tags, canvases, and shapes..."
            className="flex-1 bg-transparent outline-none text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <kbd className="text-[10px] px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--bg-elevated)] text-[var(--text-muted)] font-mono-code">
            ESC
          </kbd>
        </div>

        <div className="max-h-[58vh] overflow-y-auto p-2 space-y-1">
          {!query.trim() ? (
            <div className="py-12 text-center text-xs text-[var(--text-muted)]">
              Type any keyword, <span className="font-mono-code">#tag</span>, or component name to search across your entire workspace.
            </div>
          ) : hits.length === 0 ? (
            <div className="py-12 text-center text-xs text-[var(--text-muted)]">
              No matches found for “{query}”.
            </div>
          ) : (
            hits.map((hit) => (
              <button
                key={hit.id}
                type="button"
                onClick={hit.open}
                className="w-full flex items-start gap-3 px-3 py-2.5 rounded-xl text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
              >
                <div className="w-7 h-7 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0 mt-0.5">
                  {hit.kind === 'note' ? (
                    <FileText className="w-3.5 h-3.5 text-[var(--accent)]" />
                  ) : hit.kind === 'canvas' ? (
                    <LayoutDashboard className="w-3.5 h-3.5 text-[var(--teal)]" />
                  ) : (
                    <Hash className="w-3.5 h-3.5 text-[var(--amber)]" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                      {hit.title}
                    </span>
                    {hit.line && (
                      <span className="text-[10px] font-mono-code px-1.5 py-0.2 rounded bg-[var(--bg-elevated)] text-[var(--text-muted)]">
                        Line {hit.line}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)] truncate mt-0.5">
                    {hit.subtitle}
                  </div>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
