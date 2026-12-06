import React, { useMemo, useState } from 'react';
import { FileText, Link2, Loader2, Settings, Sparkles, Wand2, X } from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import {
  generateDiagramFromPrompt,
  suggestMissingWikiLinks,
  summarizeCanvasToMarkdown,
} from '../../utils/aiAssistant';

interface AiAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AiAssistantModal: React.FC<AiAssistantModalProps> = ({ isOpen, onClose }) => {
  const canvases = useWorkspaceStore((s) => s.canvases);
  const notes = useWorkspaceStore((s) => s.notes);
  const activeCanvasId = useWorkspaceStore((s) => s.activeCanvasId);
  const activeNoteId = useWorkspaceStore((s) => s.activeNoteId);
  const aiSettings = useWorkspaceStore((s) => s.aiSettings);

  const updateAiSettings = useWorkspaceStore((s) => s.updateAiSettings);
  const createCanvas = useWorkspaceStore((s) => s.createCanvas);
  const replaceCanvasElements = useWorkspaceStore((s) => s.replaceCanvasElements);
  const createNote = useWorkspaceStore((s) => s.createNote);
  const updateNoteContent = useWorkspaceStore((s) => s.updateNoteContent);
  const setActiveView = useWorkspaceStore((s) => s.setActiveView);
  const showToast = useWorkspaceStore((s) => s.showToast);

  const [tab, setTab] = useState<'diagram' | 'summarize' | 'links' | 'settings'>('diagram');
  const [prompt, setPrompt] = useState(
    'Client -> API Gateway -> Auth Service -> Users DB, API Gateway -> Core API -> Cache',
  );
  const [renderStyle, setRenderStyle] = useState<'crisp' | 'sketch'>('crisp');
  const [busy, setBusy] = useState(false);

  const activeCanvas = canvases.find((c) => c.id === activeCanvasId) ?? canvases[0];
  const activeNote = notes.find((n) => n.id === activeNoteId) ?? notes[0];

  const linkSuggestions = useMemo(
    () => (activeNote ? suggestMissingWikiLinks(activeNote, notes, canvases) : []),
    [activeNote, notes, canvases],
  );

  if (!isOpen) return null;

  const handleGenerateDiagram = async () => {
    if (!prompt.trim()) return;
    setBusy(true);
    try {
      const res = await generateDiagramFromPrompt(prompt, aiSettings, renderStyle);
      if (res.elements.length === 0) {
        showToast('Could not generate diagram from prompt');
        return;
      }
      const c = createCanvas(`AI Diagram ${canvases.length + 1}`, null, renderStyle);
      replaceCanvasElements(c.id, res.elements, false);
      setActiveView('canvas');
      showToast(
        res.source === 'ai'
          ? 'Generated diagram via AI model'
          : 'Generated diagram via Local Smart Engine',
      );
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleSummarizeCanvas = async () => {
    if (!activeCanvas) return;
    setBusy(true);
    try {
      const res = await summarizeCanvasToMarkdown(activeCanvas, notes, aiSettings);
      createNote(res.title, activeCanvas.folderId, res.content);
      setActiveView('markdown');
      showToast(
        res.source === 'ai'
          ? 'Created AI specification note'
          : 'Created structured summary note',
      );
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleApplyLinkSuggestion = (title: string, kind: 'note' | 'canvas', matchedText: string) => {
    if (!activeNote) return;
    const escaped = matchedText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?<!\\[\\[)${escaped}(?!\\]\\])`, 'i');
    const replacement = kind === 'canvas' ? `![[${title}]]` : `[[${title}]]`;
    const next = activeNote.content.replace(regex, replacement);
    if (next !== activeNote.content) {
      updateNoteContent(activeNote.id, next);
      showToast(`Linked ${replacement}`);
    }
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
      aria-label="AI Assistant"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)] shadow-[var(--shadow-lg)] overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[var(--accent)]" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">
              AI Diagram &amp; Note Assistant
            </h2>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--bg-elevated)] text-[var(--text-muted)] border border-[var(--border-subtle)]">
              {aiSettings.provider === 'local' || !aiSettings.apiKey
                ? 'Local Smart Engine'
                : `${aiSettings.provider.toUpperCase()} Connected`}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pt-2 flex items-center gap-2 border-b border-[var(--border-subtle)] overflow-x-auto">
          {(
            [
              { id: 'diagram', label: 'Prompt → Diagram', Icon: Wand2 },
              { id: 'summarize', label: 'Canvas → Note', Icon: FileText },
              { id: 'links', label: `Suggest Links (${linkSuggestions.length})`, Icon: Link2 },
              { id: 'settings', label: 'Settings', Icon: Settings },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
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

        <div className="p-5 overflow-y-auto space-y-4">
          {tab === 'diagram' && (
            <div className="space-y-3">
              <p className="text-xs text-[var(--text-secondary)]">
                Describe an architecture, flow, or pipeline (e.g.{' '}
                <span className="font-mono-code text-[var(--text-primary)]">
                  Client -&gt; Gateway -&gt; Auth -&gt; Postgres
                </span>{' '}
                or natural language like “RAG AI pipeline with vector search”).
              </p>
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                rows={5}
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg-app)] p-3 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                placeholder="Describe your diagram..."
              />
              <div className="flex items-center justify-between gap-3">
                <div className="inline-flex p-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border)]">
                  {(['crisp', 'sketch'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setRenderStyle(st)}
                      className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer ${
                        renderStyle === st
                          ? 'bg-[var(--accent)] text-white'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {st === 'crisp' ? 'Vector' : 'Sketch'}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleGenerateDiagram}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium transition-colors cursor-pointer disabled:opacity-50"
                >
                  {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Wand2 className="w-3.5 h-3.5" />}
                  <span>Generate Diagram</span>
                </button>
              </div>
            </div>
          )}

          {tab === 'summarize' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)]/50">
                <div className="text-xs font-semibold text-[var(--text-primary)] mb-1">
                  Active Canvas: {activeCanvas?.title}
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  Generates a structured Markdown specification note containing component inventory, connector flows, a live canvas embed, and Mermaid code.
                </p>
              </div>
              <button
                type="button"
                disabled={busy || !activeCanvas}
                onClick={handleSummarizeCanvas}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium cursor-pointer disabled:opacity-50"
              >
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileText className="w-3.5 h-3.5" />}
                <span>Create Summary Note</span>
              </button>
            </div>
          )}

          {tab === 'links' && (
            <div className="space-y-3">
              <div className="text-xs text-[var(--text-secondary)]">
                Scanning <strong className="text-[var(--text-primary)]">{activeNote?.title}</strong> for unlinked mentions of notes and canvases:
              </div>
              {linkSuggestions.length === 0 ? (
                <div className="py-8 text-center text-xs text-[var(--text-muted)] border border-dashed border-[var(--border)] rounded-xl">
                  All mentions in this note are already linked!
                </div>
              ) : (
                <div className="space-y-2">
                  {linkSuggestions.map((s) => (
                    <div
                      key={`${s.kind}-${s.title}`}
                      className="flex items-center justify-between gap-3 p-3 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)]/40"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {s.title}
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)] truncate">
                          {s.reason}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleApplyLinkSuggestion(s.title, s.kind, s.matchedText)}
                        className="px-3 py-1.5 rounded-lg bg-[var(--accent-soft)] text-[var(--accent-hover)] hover:bg-[var(--accent)] hover:text-white text-xs font-medium shrink-0 cursor-pointer transition-colors"
                      >
                        Link
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'settings' && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  AI Provider
                </label>
                <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border)]">
                  {(
                    [
                      { id: 'local', label: 'Local Engine' },
                      { id: 'gemini', label: 'Gemini API' },
                      { id: 'openai', label: 'OpenAI API' },
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() =>
                        updateAiSettings({
                          provider: p.id,
                          model:
                            p.id === 'gemini'
                              ? 'gemini-2.5-flash'
                              : p.id === 'openai'
                                ? 'gpt-4o-mini'
                                : aiSettings.model,
                        })
                      }
                      className={`py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                        aiSettings.provider === p.id
                          ? 'bg-[var(--accent)] text-white'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {aiSettings.provider !== 'local' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                      API Key (stored locally in your browser)
                    </label>
                    <input
                      type="password"
                      value={aiSettings.apiKey}
                      onChange={(e) => updateAiSettings({ apiKey: e.target.value })}
                      placeholder="Paste your API key..."
                      className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--bg-app)] text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                      Model
                    </label>
                    <input
                      type="text"
                      value={aiSettings.model}
                      onChange={(e) => updateAiSettings({ model: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--bg-app)] text-xs font-mono-code text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                    />
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
