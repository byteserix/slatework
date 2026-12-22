import React, { useEffect, useState } from 'react';
import {
  Download,
  FileCode2,
  FileImage,
  FileText,
  Layers,
  Loader2,
  X,
} from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import {
  exportCanvasToPdf,
  exportCanvasToPngEnhanced,
  exportCanvasToSvgEnhanced,
  exportNoteToPdf,
  ExportFormat,
  ExportScale,
  slugifyFilename,
  triggerBlobDownload,
  triggerTextDownload,
} from '../../utils/exporter';
import { exportCanvasToMermaid } from '../../utils/mermaid';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({ open, onClose }) => {
  const activeView = useWorkspaceStore((s) => s.activeView);
  const canvases = useWorkspaceStore((s) => s.canvases);
  const activeCanvasId = useWorkspaceStore((s) => s.activeCanvasId);
  const notes = useWorkspaceStore((s) => s.notes);
  const activeNoteId = useWorkspaceStore((s) => s.activeNoteId);
  const selectedIds = useWorkspaceStore((s) => s.selectedIds);
  const theme = useWorkspaceStore((s) => s.theme);
  const showToast = useWorkspaceStore((s) => s.showToast);

  const [target, setTarget] = useState<'canvas' | 'note'>(
    activeView === 'markdown' ? 'note' : 'canvas',
  );
  const [format, setFormat] = useState<ExportFormat>('pdf');
  const [scale, setScale] = useState<ExportScale>(2);
  const [transparentBg, setTransparentBg] = useState(false);
  const [selectedOnly, setSelectedOnly] = useState(false);
  const [includeTitle, setIncludeTitle] = useState(true);
  const [pdfPageSize, setPdfPageSize] = useState<'fit' | 'a4-landscape' | 'a4-portrait'>('fit');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const canvas = canvases.find((c) => c.id === activeCanvasId) ?? canvases[0];
  const note = notes.find((n) => n.id === activeNoteId) ?? notes[0];
  const canSelectOnly = Boolean(selectedIds.length > 0 && target === 'canvas');

  const handleExport = async () => {
    setBusy(true);
    try {
      if (target === 'note' && note) {
        const slug = slugifyFilename(note.title, 'slatework-note');
        if (format === 'pdf') {
          const blob = await exportNoteToPdf(note, {
            theme,
            pageSize: 'a4-portrait',
          });
          if (!blob) throw new Error('Could not generate PDF');
          triggerBlobDownload(blob, `${slug}.pdf`);
          showToast(`Exported ${slug}.pdf`);
        } else {
          triggerTextDownload(note.content, `${slug}.md`, 'text/markdown;charset=utf-8');
          showToast(`Exported ${slug}.md`);
        }
        onClose();
        return;
      }

      if (!canvas) return;
      const slug = slugifyFilename(canvas.title, 'slatework-canvas');
      const opts = {
        transparentBackground: transparentBg,
        selectedIds: selectedOnly && selectedIds.length > 0 ? selectedIds : undefined,
        scale,
        includeTitle,
        pdfPageSize,
      };

      if (format === 'svg') {
        const svg = exportCanvasToSvgEnhanced(canvas, notes, theme, opts);
        triggerTextDownload(svg, `${slug}.svg`, 'image/svg+xml;charset=utf-8');
        showToast(`Exported ${slug}.svg`);
      } else if (format === 'png') {
        const blob = await exportCanvasToPngEnhanced(canvas, notes, theme, opts);
        if (!blob) throw new Error('Could not rasterize PNG');
        triggerBlobDownload(blob, `${slug}-${scale}x.png`);
        showToast(`Exported ${slug}-${scale}x.png`);
      } else {
        const blob = await exportCanvasToPdf(canvas, notes, theme, opts);
        if (!blob) throw new Error('Could not generate PDF');
        triggerBlobDownload(blob, `${slug}.pdf`);
        showToast(`Exported ${slug}.pdf`);
      }
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? `Export failed: ${err.message}` : 'Export failed');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyMermaid = async () => {
    if (!canvas) return;
    const mmd = exportCanvasToMermaid(canvas);
    try {
      await navigator.clipboard.writeText(mmd);
      showToast('Copied Mermaid diagram to clipboard');
    } catch {
      triggerTextDownload(mmd, `${slugifyFilename(canvas.title)}.mmd`);
      showToast('Downloaded Mermaid diagram (.mmd)');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Export workspace document"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-700/80 bg-[var(--bg-elevated)] p-5 text-[var(--text-primary)] shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold">Export Document</h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Vector SVG, high-DPI PNG, or zero-dependency PDF 1.4
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-white/10 hover:text-[var(--text-primary)]"
            aria-label="Close export modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Target switcher */}
        <div className="mb-4 grid grid-cols-2 gap-2 rounded-xl bg-black/20 p-1">
          <button
            type="button"
            onClick={() => setTarget('canvas')}
            className={`flex items-center justify-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              target === 'canvas'
                ? 'bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-500/40'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            Canvas ({canvas?.elements.length ?? 0})
          </button>
          <button
            type="button"
            onClick={() => {
              setTarget('note');
              setFormat('pdf');
            }}
            className={`flex items-center justify-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              target === 'note'
                ? 'bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-500/40'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            Note ({note?.title.slice(0, 16) || 'Untitled'})
          </button>
        </div>

        {target === 'canvas' ? (
          <div className="space-y-4">
            {/* Format picker */}
            <div>
              <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-[var(--text-secondary)]">
                Format
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'pdf', label: 'PDF 1.4', icon: FileText, hint: 'Print-ready' },
                    { id: 'svg', label: 'SVG', icon: FileCode2, hint: 'Crisp vector' },
                    { id: 'png', label: 'PNG', icon: FileImage, hint: 'Raster HD' },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = format === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setFormat(item.id)}
                      className={`flex flex-col items-center gap-1 rounded-xl border p-3 text-xs transition ${
                        active
                          ? 'border-indigo-500/70 bg-indigo-500/15 text-indigo-200'
                          : 'border-slate-700/70 bg-black/15 text-[var(--text-secondary)] hover:border-slate-500'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      <span className="font-semibold">{item.label}</span>
                      <span className="text-[10px] opacity-75">{item.hint}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Resolution / Page Size */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(format === 'png' || format === 'pdf') && (
                <div>
                  <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-[var(--text-secondary)]">
                    Resolution Scale
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {([1, 2, 3] as ExportScale[]).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setScale(s)}
                        className={`rounded-lg border px-2 py-1.5 text-xs font-medium ${
                          scale === s
                            ? 'border-indigo-500 bg-indigo-500/20 text-indigo-200'
                            : 'border-slate-700/70 text-[var(--text-secondary)] hover:border-slate-500'
                        }`}
                      >
                        {s}x
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {format === 'pdf' && (
                <div>
                  <label className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-[var(--text-secondary)]">
                    PDF Page Size
                  </label>
                  <select
                    value={pdfPageSize}
                    onChange={(e) =>
                      setPdfPageSize(e.target.value as 'fit' | 'a4-landscape' | 'a4-portrait')
                    }
                    className="w-full rounded-lg border border-slate-700/80 bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500"
                  >
                    <option value="fit">Fit to Diagram</option>
                    <option value="a4-landscape">A4 Landscape</option>
                    <option value="a4-portrait">A4 Portrait</option>
                  </select>
                </div>
              )}
            </div>

            {/* Toggles */}
            <div className="space-y-2 rounded-xl border border-slate-700/50 bg-black/15 p-3 text-xs">
              <label className="flex cursor-pointer items-center justify-between">
                <span>Include canvas title header</span>
                <input
                  type="checkbox"
                  checked={includeTitle}
                  onChange={(e) => setIncludeTitle(e.target.checked)}
                  className="accent-indigo-500"
                />
              </label>
              {format !== 'pdf' && (
                <label className="flex cursor-pointer items-center justify-between">
                  <span>Transparent background</span>
                  <input
                    type="checkbox"
                    checked={transparentBg}
                    onChange={(e) => setTransparentBg(e.target.checked)}
                    className="accent-indigo-500"
                  />
                </label>
              )}
              <label
                className={`flex items-center justify-between ${
                  canSelectOnly ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'
                }`}
              >
                <span>Export selected items only ({selectedIds.length})</span>
                <input
                  type="checkbox"
                  disabled={!canSelectOnly}
                  checked={selectedOnly && canSelectOnly}
                  onChange={(e) => setSelectedOnly(e.target.checked)}
                  className="accent-indigo-500"
                />
              </label>
            </div>
          </div>
        ) : (
          <div className="space-y-3 rounded-xl border border-slate-700/50 bg-black/15 p-3.5 text-xs text-[var(--text-secondary)]">
            <p className="font-medium text-[var(--text-primary)]">{note?.title}</p>
            <p>
              Export as a formatted multi-page PDF 1.4 document with headings, checklists, and code
              blocks — or download raw Markdown.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setFormat('pdf')}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                  format === 'pdf'
                    ? 'border-indigo-500 bg-indigo-500/20 text-indigo-200'
                    : 'border-slate-700 text-[var(--text-secondary)]'
                }`}
              >
                PDF (.pdf)
              </button>
              <button
                type="button"
                onClick={() => setFormat('svg')}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium ${
                  format !== 'pdf'
                    ? 'border-indigo-500 bg-indigo-500/20 text-indigo-200'
                    : 'border-slate-700 text-[var(--text-secondary)]'
                }`}
              >
                Markdown (.md)
              </button>
            </div>
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
          {target === 'canvas' ? (
            <button
              type="button"
              onClick={handleCopyMermaid}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:border-slate-500 hover:text-[var(--text-primary)]"
            >
              Copy Mermaid
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-white/10"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              {target === 'note'
                ? format === 'pdf'
                  ? 'Download PDF'
                  : 'Download Markdown'
                : `Export ${format.toUpperCase()}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
