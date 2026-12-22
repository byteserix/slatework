import React, { useEffect, useMemo, useState } from 'react';
import { Keyboard, Search, X } from 'lucide-react';
import { KEYBOARD_SHORTCUTS, ShortcutDef } from '../../utils/shortcuts';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const CATEGORIES: ShortcutDef['category'][] = [
  'Navigation',
  'Canvas Tools',
  'Editing & Layers',
  'View & Zoom',
  'Workspace',
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ open, onClose }) => {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? KEYBOARD_SHORTCUTS.filter(
          (s) =>
            s.label.toLowerCase().includes(q) ||
            s.keys.toLowerCase().includes(q) ||
            s.category.toLowerCase().includes(q),
        )
      : KEYBOARD_SHORTCUTS;

    return CATEGORIES.map((category) => ({
      category,
      items: filtered.filter((s) => s.category === category),
    })).filter((g) => g.items.length > 0);
  }, [query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts cheatsheet"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-700/80 bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-700/60 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-500/20 text-indigo-300">
              <Keyboard className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold">Keyboard Shortcuts</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Navigate canvases, notes, layers, and exports without leaving the keyboard
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-white/10 hover:text-[var(--text-primary)]"
            aria-label="Close shortcuts modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-slate-700/40 px-5 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-secondary)]" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter shortcuts (e.g. export, graph, zoom, undo)..."
              className="w-full rounded-lg border border-slate-700/70 bg-black/20 py-1.5 pl-9 pr-3 text-xs outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 overflow-y-auto p-5 md:grid-cols-2">
          {grouped.map((group) => (
            <section key={group.category}>
              <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-indigo-300">
                {group.category}
              </h3>
              <ul className="space-y-1.5">
                {group.items.map((item) => (
                  <li
                    key={`${item.category}-${item.keys}`}
                    className="flex items-center justify-between gap-2 rounded-lg bg-black/15 px-2.5 py-1.5 text-xs"
                  >
                    <span className="text-[var(--text-secondary)]">{item.label}</span>
                    <kbd className="shrink-0 rounded border border-slate-600/80 bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-primary)]">
                      {item.keys}
                    </kbd>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {grouped.length === 0 && (
            <p className="col-span-full py-6 text-center text-xs text-[var(--text-secondary)]">
              No shortcuts match &ldquo;{query}&rdquo;.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
