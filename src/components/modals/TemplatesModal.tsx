import React, { useMemo, useState } from 'react';
import { Code2, Copy, FileText, LayoutDashboard, Sparkles, X } from 'lucide-react';
import { CANVAS_TEMPLATES, NOTE_TEMPLATES } from '../../data/canvasTemplates';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { exportCanvasToMermaid, parseMermaidToCanvasElements } from '../../utils/mermaid';

interface TemplatesModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const TemplatesModal: React.FC<TemplatesModalProps> = ({ isOpen, onClose }) => {
  const canvases = useWorkspaceStore((s) => s.canvases);
  const activeCanvasId = useWorkspaceStore((s) => s.activeCanvasId);
  const createCanvasFromTemplate = useWorkspaceStore((s) => s.createCanvasFromTemplate);
  const createNote = useWorkspaceStore((s) => s.createNote);
  const createCanvas = useWorkspaceStore((s) => s.createCanvas);
  const replaceCanvasElements = useWorkspaceStore((s) => s.replaceCanvasElements);
  const setActiveView = useWorkspaceStore((s) => s.setActiveView);
  const showToast = useWorkspaceStore((s) => s.showToast);

  const [tab, setTab] = useState<'canvas' | 'note' | 'mermaid'>('canvas');
  const [mermaidCode, setMermaidCode] = useState(
    `flowchart LR\n  Client(Web App) --> Gateway[API Gateway]\n  Gateway --> Auth(Auth Service)\n  Gateway --> Core(Core API)\n  Core --> DB[(PostgreSQL)]`,
  );
  const [mermaidStyle, setMermaidStyle] = useState<'crisp' | 'sketch'>('crisp');

  const activeCanvas = useMemo(
    () => canvases.find((c) => c.id === activeCanvasId) ?? canvases[0],
    [canvases, activeCanvasId],
  );

  const exportedMermaid = useMemo(
    () => (activeCanvas ? exportCanvasToMermaid(activeCanvas) : ''),
    [activeCanvas],
  );

  if (!isOpen) return null;

  const handleImportMermaid = () => {
    const els = parseMermaidToCanvasElements(mermaidCode, mermaidStyle);
    if (els.length === 0) {
      showToast('Could not parse any nodes from Mermaid syntax');
      return;
    }
    const c = createCanvas(
      `Mermaid Diagram ${canvases.length + 1}`,
      null,
      mermaidStyle,
    );
    replaceCanvasElements(c.id, els, false);
    setActiveView('canvas');
    showToast(`Generated ${els.length} canvas items from Mermaid`);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(5, 8, 15, 0.55)', backdropFilter: 'blur(4px)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Templates and Mermaid Converter"
    >
      <div className="w-full max-w-3xl rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] shadow-[var(--shadow-lg)] overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[var(--accent)]" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              Templates &amp; Mermaid
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-3 flex items-center gap-2 border-b border-[var(--border-subtle)]">
          {(
            [
              { id: 'canvas', label: 'Canvas Templates', Icon: LayoutDashboard },
              { id: 'note', label: 'Note Templates', Icon: FileText },
              { id: 'mermaid', label: 'Mermaid ↔ Canvas', Icon: Code2 },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
                tab === id
                  ? 'border-[var(--accent)] text-[var(--text-primary)]'
                  : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="p-5 overflow-y-auto flex-1">
          {tab === 'canvas' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {CANVAS_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    createCanvasFromTemplate(tpl.id);
                    onClose();
                  }}
                  className="text-left p-4 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)]/40 hover:border-[var(--accent)] hover:bg-[var(--bg-hover)] transition-all cursor-pointer group"
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-hover)]">
                      {tpl.title}
                    </span>
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
                        tpl.renderStyle === 'sketch'
                          ? 'bg-[var(--amber-soft)] text-[var(--amber)]'
                          : 'bg-[var(--teal-soft)] text-[var(--teal)]'
                      }`}
                    >
                      {tpl.category}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    {tpl.description}
                  </p>
                </button>
              ))}
            </div>
          )}

          {tab === 'note' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {NOTE_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    createNote(tpl.title, null, tpl.buildContent(tpl.title));
                    setActiveView('markdown');
                    showToast(`Created note from "${tpl.title}"`);
                    onClose();
                  }}
                  className="text-left p-4 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)]/40 hover:border-[var(--accent)] hover:bg-[var(--bg-hover)] transition-all cursor-pointer"
                >
                  <div className="text-xs font-semibold text-[var(--text-primary)] mb-1">
                    {tpl.title}
                  </div>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    {tpl.description}
                  </p>
                </button>
              ))}
            </div>
          )}

          {tab === 'mermaid' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Mermaid → New Canvas
                  </span>
                  <div className="inline-flex p-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border)]">
                    {(['crisp', 'sketch'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setMermaidStyle(st)}
                        className={`px-2 py-0.5 rounded text-[10px] font-medium cursor-pointer ${
                          mermaidStyle === st
                            ? 'bg-[var(--accent)] text-white'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {st === 'crisp' ? 'Vector' : 'Sketch'}
                      </button>
                    ))}
                  </div>
                </div>
                <textarea
                  value={mermaidCode}
                  onChange={(e) => setMermaidCode(e.target.value)}
                  rows={10}
                  spellCheck={false}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-app)] p-3 font-mono-code text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
                <button
                  type="button"
                  onClick={handleImportMermaid}
                  className="w-full py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium transition-colors cursor-pointer"
                >
                  Generate Canvas Diagram
                </button>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--text-primary)]">
                    Current Canvas → Mermaid
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(exportedMermaid);
                      showToast('Mermaid code copied');
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border)] text-[11px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>Copy</span>
                  </button>
                </div>
                <textarea
                  readOnly
                  value={exportedMermaid}
                  rows={10}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-app)] p-3 font-mono-code text-xs text-[var(--text-secondary)] outline-none"
                />
                <div className="text-[11px] text-[var(--text-muted)]">
                  Source canvas: <span className="text-[var(--text-primary)]">{activeCanvas?.title}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
