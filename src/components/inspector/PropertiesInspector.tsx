import React, { useState } from 'react';
import {
  AlignCenter,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignLeft,
  AlignRight,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowDown,
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUp,
  ArrowUpDown,
  ArrowUpToLine,
  ChevronDown,
  ChevronRight,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  GitBranch,
  Grid,
  Group,
  Hash,
  Layers,
  Link2,
  ListTree,
  Lock,
  Magnet,
  PenTool,
  Ruler,
  Sliders,
  Trash2,
  Ungroup,
  Unlock,
} from 'lucide-react';
import { Network } from 'lucide-react';
import { LocalGraphWidget } from '../graph/LocalGraphWidget';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import {
  ArrowHead,
  CanvasDocument,
  CanvasElement,
  ConnectorRouting,
  FillStyle,
  NoteDocument,
  RenderStyle,
  ShapeType,
  StrokeDash,
} from '../../types';
import {
  extractEmbeds,
  extractHeadings,
  extractTags,
  extractWikiLinks,
  getBacklinksForNote,
} from '../../utils/links';

export interface PropertiesInspectorProps {
  onOpenNote?: (noteId: string) => void;
}

const STROKE_SWATCHES = [
  '#eef2ff',
  '#94a3b8',
  '#1e293b',
  '#818cf8',
  '#38bdf8',
  '#34d399',
  '#f59e0b',
  '#f472b6',
  '#ef4444',
];

const FILL_SWATCHES = [
  { label: 'Transparent', value: 'transparent' },
  { label: 'Indigo', value: 'rgba(99, 102, 241, 0.16)' },
  { label: 'Blue', value: 'rgba(56, 189, 248, 0.16)' },
  { label: 'Green', value: 'rgba(52, 211, 153, 0.18)' },
  { label: 'Amber', value: 'rgba(251, 191, 36, 0.24)' },
  { label: 'Pink', value: 'rgba(244, 114, 182, 0.20)' },
  { label: 'Red', value: 'rgba(239, 68, 68, 0.18)' },
  { label: 'Slate', value: 'rgba(148, 163, 184, 0.18)' },
];

const CANVAS_BG_SWATCHES = [
  { label: 'Theme', value: 'transparent' },
  { label: 'Midnight', value: '#0d1017' },
  { label: 'Slate', value: '#161b26' },
  { label: 'White', value: '#ffffff' },
  { label: 'Cream', value: '#fefce8' },
  { label: 'Ice', value: '#f0f9ff' },
];

const SHAPE_TYPE_LABELS: Record<ShapeType, string> = {
  rect: 'Rectangle',
  'rounded-rect': 'Rounded Box',
  ellipse: 'Ellipse',
  diamond: 'Decision',
  triangle: 'Triangle',
  cylinder: 'Cylinder',
  cloud: 'Cloud',
  parallelogram: 'Parallelogram',
  hexagon: 'Hexagon',
  sticky: 'Sticky Note',
  text: 'Text',
  freepath: 'Freehand',
  frame: 'Frame',
  'note-card': 'Note Card',
  connector: 'Connector',
  'uml-class': 'UML Class',
  server: 'Server',
  database: 'Database',
  client: 'Client',
  queue: 'Queue',
  image: 'Image',
};

const ARROW_OPTIONS: Array<{ value: ArrowHead; label: string }> = [
  { value: 'none', label: 'None' },
  { value: 'arrow', label: 'Arrow' },
  { value: 'triangle', label: 'Triangle' },
  { value: 'diamond', label: 'Diamond' },
  { value: 'circle', label: 'Circle' },
];

const SectionTitle: React.FC<{
  icon?: React.ReactNode;
  title: string;
  badge?: string | number;
}> = ({ icon, title, badge }) => (
  <div className="flex items-center justify-between mb-2.5">
    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
      {icon}
      <span>{title}</span>
    </div>
    {badge !== undefined && (
      <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
        {badge}
      </span>
    )}
  </div>
);

const CollapsibleSection: React.FC<{
  icon?: React.ReactNode;
  title: string;
  badge?: string | number;
  defaultOpen?: boolean;
  children: React.ReactNode;
}> = ({ icon, title, badge, defaultOpen = false, children }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="pt-3.5 border-t border-[var(--border-subtle)]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between text-left cursor-pointer group"
      >
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] group-hover:text-[var(--text-primary)] transition-colors">
          {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          {icon}
          <span>{title}</span>
        </div>
        {badge !== undefined && (
          <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-[var(--bg-elevated)] text-[var(--text-secondary)]">
            {badge}
          </span>
        )}
      </button>
      {open && <div className="mt-3 space-y-2.5">{children}</div>}
    </section>
  );
};

const NoteInspector: React.FC<{
  note: NoteDocument;
  notes: NoteDocument[];
  canvases: CanvasDocument[];
  onOpenNote?: (noteId: string) => void;
}> = ({ note, notes, canvases, onOpenNote }) => {
  const activeTagFilter = useWorkspaceStore((s) => s.activeTagFilter);
  const setActiveTagFilter = useWorkspaceStore((s) => s.setActiveTagFilter);
  const setLeftTab = useWorkspaceStore((s) => s.setLeftTab);
  const setActiveNote = useWorkspaceStore((s) => s.setActiveNote);
  const setActiveCanvas = useWorkspaceStore((s) => s.setActiveCanvas);
  const openOrCreateNoteByTitle = useWorkspaceStore((s) => s.openOrCreateNoteByTitle);

  const headings = extractHeadings(note.content);
  const tags = note.tags.length > 0 ? note.tags : extractTags(note.content);
  const backlinks = getBacklinksForNote(note, notes, canvases);
  const wikiLinks = extractWikiLinks(note.content);
  const embeds = extractEmbeds(note.content);

  const handleHeadingClick = (line: number, text: string) => {
    window.dispatchEvent(
      new CustomEvent('slatework:scroll-heading', {
        detail: { noteId: note.id, line, text },
      }),
    );
    const proseHeadings = document.querySelectorAll(
      '.md-prose h1, .md-prose h2, .md-prose h3, .md-prose h4, .md-prose h5, .md-prose h6',
    );
    for (const el of Array.from(proseHeadings)) {
      if (el.textContent?.trim().toLowerCase() === text.trim().toLowerCase()) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        break;
      }
    }
  };

  const handleOpenNoteId = (noteId: string) => {
    if (onOpenNote) onOpenNote(noteId);
    else setActiveNote(noteId);
  };

  const handleOpenWikiLink = (title: string) => {
    const target = openOrCreateNoteByTitle(title);
    handleOpenNoteId(target.id);
  };

  const handleOpenEmbed = (title: string) => {
    const lower = title.trim().toLowerCase();
    const matchedCanvas = canvases.find((c) => c.title.trim().toLowerCase() === lower);
    if (matchedCanvas) {
      setActiveCanvas(matchedCanvas.id);
      return;
    }
    const target = openOrCreateNoteByTitle(title);
    handleOpenNoteId(target.id);
  };

  return (
    <div className="flex flex-col h-full overflow-y-auto text-[var(--text-primary)]">
      <div className="px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="flex items-center gap-2">
          <FileText size={14} className="text-[var(--accent)] shrink-0" />
          <span className="text-xs font-semibold truncate">Note Inspector</span>
        </div>
        <p className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">{note.title}</p>
      </div>

      <div className="p-4 space-y-5">
        <CollapsibleSection
          icon={<Network size={12} />}
          title="Local Graph"
          defaultOpen={true}
        >
          <LocalGraphWidget
            noteId={note.id}
            notes={notes}
            canvases={canvases}
            onOpenNote={handleOpenNoteId}
            onOpenCanvas={(cid) => setActiveCanvas(cid)}
          />
        </CollapsibleSection>

        <section className="pt-3.5 border-t border-[var(--border-subtle)]">
          <SectionTitle icon={<ListTree size={12} />} title="Outline" badge={headings.length} />
          {headings.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] italic">
              No headings yet (add with #)
            </p>
          ) : (
            <div className="space-y-0.5">
              {headings.map((h, idx) => (
                <button
                  key={`${h.line}-${idx}`}
                  type="button"
                  onClick={() => handleHeadingClick(h.line, h.text)}
                  style={{ paddingLeft: `${Math.max(0, h.level - 1) * 10 + 8}px` }}
                  className="w-full text-left py-1.5 pr-2 rounded-lg text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors truncate block cursor-pointer"
                  title={`Line ${h.line}: ${h.text}`}
                >
                  <span className="text-[10px] text-[var(--text-muted)] mr-1.5">H{h.level}</span>
                  {h.text}
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="pt-3.5 border-t border-[var(--border-subtle)]">
          <SectionTitle icon={<Hash size={12} />} title="Tags" badge={tags.length} />
          {tags.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] italic">No tags yet (#tag)</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {tags.map((tag) => {
                const active = activeTagFilter === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => {
                      setActiveTagFilter(active ? null : tag);
                      setLeftTab('vault');
                    }}
                    className={`px-2 py-0.5 rounded-full text-[11px] font-medium border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--amber-soft)] text-[var(--amber)] border-[var(--amber)]'
                        : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    #{tag}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section className="pt-3.5 border-t border-[var(--border-subtle)]">
          <SectionTitle icon={<GitBranch size={12} />} title="Backlinks" badge={backlinks.length} />
          {backlinks.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] italic">No incoming references yet</p>
          ) : (
            <div className="space-y-1.5">
              {backlinks.map((b) => (
                <button
                  key={`${b.sourceType}-${b.sourceId}`}
                  type="button"
                  onClick={() => {
                    if (b.sourceType === 'note') handleOpenNoteId(b.sourceId);
                    else setActiveCanvas(b.sourceId);
                  }}
                  className="w-full text-left p-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/50 hover:border-[var(--accent)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                      {b.sourceTitle}
                    </span>
                    <span
                      className={`text-[9px] px-1.5 py-0.5 rounded uppercase font-semibold shrink-0 ${
                        b.sourceType === 'canvas'
                          ? 'bg-[var(--teal-soft)] text-[var(--teal)]'
                          : 'bg-[var(--accent-soft)] text-[var(--accent)]'
                      }`}
                    >
                      {b.sourceType === 'canvas' ? 'Canvas' : 'Note'}
                    </span>
                  </div>
                  {b.snippet && (
                    <p className="text-[11px] text-[var(--text-muted)] mt-1 line-clamp-2">
                      {b.snippet}
                    </p>
                  )}
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="pt-3.5 border-t border-[var(--border-subtle)]">
          <SectionTitle
            icon={<Link2 size={12} />}
            title="Outgoing Links"
            badge={wikiLinks.length + embeds.length}
          />
          {wikiLinks.length === 0 && embeds.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] italic">
              No [[WikiLinks]] or ![[Canvas]] embeds yet
            </p>
          ) : (
            <div className="space-y-1">
              {wikiLinks.map((title) => (
                <button
                  key={`wiki-${title}`}
                  type="button"
                  onClick={() => handleOpenWikiLink(title)}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs bg-[var(--bg-elevated)]/50 hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
                >
                  <span className="truncate">[[{title}]]</span>
                  <ExternalLink size={11} className="shrink-0 text-[var(--text-muted)]" />
                </button>
              ))}
              {embeds.map((title) => (
                <button
                  key={`embed-${title}`}
                  type="button"
                  onClick={() => handleOpenEmbed(title)}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs bg-[var(--teal-soft)]/50 hover:bg-[var(--teal-soft)] text-[var(--teal)] transition-colors cursor-pointer"
                >
                  <span className="truncate">![[{title}]]</span>
                  <ExternalLink size={11} className="shrink-0" />
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

const CanvasSettingsAndLayers: React.FC<{ canvas: CanvasDocument }> = ({ canvas }) => {
  const updateCanvasSettings = useWorkspaceStore((s) => s.updateCanvasSettings);
  const setSelectedIds = useWorkspaceStore((s) => s.setSelectedIds);
  const toggleHideElement = useWorkspaceStore((s) => s.toggleHideElement);
  const updateElements = useWorkspaceStore((s) => s.updateElements);
  const deleteElements = useWorkspaceStore((s) => s.deleteElements);

  const reversedLayers = [...canvas.elements].reverse();

  return (
    <div className="flex flex-col h-full overflow-y-auto text-[var(--text-primary)]">
      <div className="px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="flex items-center gap-2">
          <Sliders size={14} className="text-[var(--accent)] shrink-0" />
          <span className="text-xs font-semibold truncate">Canvas Settings</span>
        </div>
        <p className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">{canvas.title}</p>
      </div>

      <div className="p-4 space-y-5">
        <section>
          <SectionTitle icon={<PenTool size={12} />} title="Default Style" />
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border)]">
            {(
              [
                { id: 'sketch', label: 'Sketch' },
                { id: 'crisp', label: 'Vector' },
              ] as Array<{ id: RenderStyle; label: string }>
            ).map((opt) => {
              const active = canvas.defaultRenderStyle === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateCanvasSettings({ defaultRenderStyle: opt.id })}
                  className={`py-1.5 px-2 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--accent)] text-white shadow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </section>

        <section className="pt-3.5 border-t border-[var(--border-subtle)] space-y-3">
          <SectionTitle icon={<Grid size={12} />} title="Grid & Snapping" />
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border)]">
            {(
              [
                { id: 'dots', label: 'Dots' },
                { id: 'lines', label: 'Lines' },
                { id: 'none', label: 'None' },
              ] as Array<{ id: CanvasDocument['gridType']; label: string }>
            ).map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => updateCanvasSettings({ gridType: g.id })}
                className={`py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                  canvas.gridType === g.id
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>

          <label className="flex items-center justify-between px-3 py-2 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] cursor-pointer">
            <span className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <Magnet size={13} className="text-[var(--accent)]" />
              Snap to grid
            </span>
            <input
              type="checkbox"
              checked={canvas.snapToGrid}
              onChange={(e) => updateCanvasSettings({ snapToGrid: e.target.checked })}
              className="accent-[var(--accent)] w-3.5 h-3.5"
            />
          </label>
        </section>

        <section className="pt-3.5 border-t border-[var(--border-subtle)]">
          <SectionTitle title="Background" />
          <div className="flex flex-wrap gap-1.5">
            {CANVAS_BG_SWATCHES.map((sw) => {
              const active = canvas.background === sw.value;
              return (
                <button
                  key={sw.value}
                  type="button"
                  onClick={() => updateCanvasSettings({ background: sw.value })}
                  title={sw.label}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] border transition-all cursor-pointer ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                      : 'border-[var(--border)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--text-muted)]'
                  }`}
                >
                  <span
                    className="w-3 h-3 rounded-sm border border-[var(--border)] shrink-0"
                    style={{
                      background:
                        sw.value === 'transparent'
                          ? 'linear-gradient(135deg, var(--bg-surface) 50%, var(--bg-hover) 50%)'
                          : sw.value,
                    }}
                  />
                  {sw.label}
                </button>
              );
            })}
          </div>
        </section>

        <CollapsibleSection
          icon={<Layers size={12} />}
          title="Layers"
          badge={canvas.elements.length}
          defaultOpen={false}
        >
          {reversedLayers.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] italic">
              No items yet. Add shapes from the left panel or toolbar.
            </p>
          ) : (
            <div className="space-y-1 max-h-[300px] overflow-y-auto pr-0.5">
              {reversedLayers.map((el) => {
                const label =
                  el.text?.trim() ||
                  el.subtext?.trim() ||
                  SHAPE_TYPE_LABELS[el.type] ||
                  el.type;
                return (
                  <div
                    key={el.id}
                    onClick={() => setSelectedIds([el.id])}
                    className={`group flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 hover:border-[var(--accent)] hover:bg-[var(--bg-hover)] cursor-pointer transition-colors ${
                      el.hidden ? 'opacity-50' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0 border"
                        style={{
                          borderColor: el.strokeColor,
                          backgroundColor:
                            el.fillColor === 'transparent' ? 'transparent' : el.fillColor,
                        }}
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                          {label}
                        </div>
                        <div className="text-[10px] text-[var(--text-muted)] truncate">
                          {SHAPE_TYPE_LABELS[el.type] || el.type}
                        </div>
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-0.5 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => toggleHideElement(el.id)}
                        title={el.hidden ? 'Show' : 'Hide'}
                        className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-surface)]"
                      >
                        {el.hidden ? <EyeOff size={12} /> : <Eye size={12} />}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateElements([{ id: el.id, patch: { locked: !el.locked } }])
                        }
                        title={el.locked ? 'Unlock' : 'Lock'}
                        className={`p-1 rounded hover:bg-[var(--bg-surface)] ${
                          el.locked
                            ? 'text-[var(--amber)]'
                            : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        {el.locked ? <Lock size={12} /> : <Unlock size={12} />}
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteElements([el.id])}
                        title="Delete"
                        className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--bg-surface)]"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CollapsibleSection>
      </div>
    </div>
  );
};

export const PropertiesInspector: React.FC<PropertiesInspectorProps> = ({ onOpenNote }) => {
  const activeView = useWorkspaceStore((s) => s.activeView);
  const activeNoteId = useWorkspaceStore((s) => s.activeNoteId);
  const activeCanvasId = useWorkspaceStore((s) => s.activeCanvasId);
  const selectedIds = useWorkspaceStore((s) => s.selectedIds);
  const notes = useWorkspaceStore((s) => s.notes);
  const canvases = useWorkspaceStore((s) => s.canvases);

  const updateElements = useWorkspaceStore((s) => s.updateElements);
  const deleteElements = useWorkspaceStore((s) => s.deleteElements);
  const duplicateSelected = useWorkspaceStore((s) => s.duplicateSelected);
  const bringToFront = useWorkspaceStore((s) => s.bringToFront);
  const sendToBack = useWorkspaceStore((s) => s.sendToBack);
  const bringForward = useWorkspaceStore((s) => s.bringForward);
  const sendBackward = useWorkspaceStore((s) => s.sendBackward);
  const alignSelected = useWorkspaceStore((s) => s.alignSelected);
  const distributeSelected = useWorkspaceStore((s) => s.distributeSelected);
  const groupSelected = useWorkspaceStore((s) => s.groupSelected);
  const ungroupSelected = useWorkspaceStore((s) => s.ungroupSelected);
  const toggleLockSelected = useWorkspaceStore((s) => s.toggleLockSelected);
  const setActiveNote = useWorkspaceStore((s) => s.setActiveNote);

  if (activeView === 'markdown') {
    const activeNote = notes.find((n) => n.id === activeNoteId) || notes[0];
    if (!activeNote) {
      return <div className="p-4 text-xs text-[var(--text-muted)]">No active note selected.</div>;
    }
    return (
      <NoteInspector
        note={activeNote}
        notes={notes}
        canvases={canvases}
        onOpenNote={onOpenNote}
      />
    );
  }

  const activeCanvas = canvases.find((c) => c.id === activeCanvasId) || canvases[0];
  if (!activeCanvas) {
    return <div className="p-4 text-xs text-[var(--text-muted)]">No active canvas selected.</div>;
  }

  const selectedSet = new Set(selectedIds);
  const selectedElements = activeCanvas.elements.filter((el) => selectedSet.has(el.id));

  if (selectedElements.length === 0) {
    return <CanvasSettingsAndLayers canvas={activeCanvas} />;
  }

  const primary = selectedElements[0];
  const isMulti = selectedElements.length > 1;
  const hasConnector = selectedElements.some((el) => el.type === 'connector');
  const hasRadius = selectedElements.some((el) =>
    ['rect', 'rounded-rect', 'frame', 'note-card', 'sticky'].includes(el.type),
  );
  const allLocked = selectedElements.every((el) => el.locked);
  const anyGrouped = selectedElements.some((el) => Boolean(el.groupId));

  const patchSelected = (patch: Partial<CanvasElement>, recordHistory = true) => {
    updateElements(
      selectedElements.map((el) => ({ id: el.id, patch })),
      recordHistory,
    );
  };

  const handleNumberInput = (
    field: 'x' | 'y' | 'width' | 'height' | 'rotation',
    raw: string,
  ) => {
    const val = Number(raw);
    if (!Number.isFinite(val)) return;
    if ((field === 'width' || field === 'height') && val < 8) return;
    patchSelected({ [field]: val }, true);
  };

  const handleOpenLinkedNote = () => {
    if (!primary.linkedNoteId) return;
    if (onOpenNote) onOpenNote(primary.linkedNoteId);
    else setActiveNote(primary.linkedNoteId);
  };

  return (
    <div className="flex flex-col h-full overflow-y-auto text-[var(--text-primary)]">
      {/* Header */}
      <div className="px-4 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-between">
        <div className="min-w-0">
          <div className="text-xs font-semibold truncate">
            {isMulti
              ? `${selectedElements.length} Items Selected`
              : SHAPE_TYPE_LABELS[primary.type] || primary.type}
          </div>
          {!isMulti && primary.text && (
            <div className="text-[11px] text-[var(--text-muted)] truncate">{primary.text}</div>
          )}
        </div>
        <span className="text-[10px] px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] font-medium shrink-0">
          {primary.renderStyle === 'sketch' ? 'Sketch' : 'Vector'}
        </span>
      </div>

      <div className="p-4 space-y-5">
        {/* Style & Roughness */}
        <section>
          <SectionTitle icon={<PenTool size={12} />} title="Style" />
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border)]">
            <button
              type="button"
              onClick={() =>
                patchSelected({
                  renderStyle: 'sketch',
                  roughness: primary.roughness === 0 ? 1.6 : primary.roughness,
                })
              }
              className={`py-1.5 px-2 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                primary.renderStyle === 'sketch'
                  ? 'bg-[var(--accent)] text-white shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Sketch
            </button>
            <button
              type="button"
              onClick={() =>
                patchSelected({
                  renderStyle: 'crisp',
                  roughness: 0,
                })
              }
              className={`py-1.5 px-2 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                primary.renderStyle === 'crisp'
                  ? 'bg-[var(--accent)] text-white shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Vector
            </button>
          </div>

          <div className="mt-3">
            <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] mb-1">
              <span>Roughness</span>
              <span className="font-mono-code text-[10px]">{primary.roughness.toFixed(1)}</span>
            </div>
            <input
              type="range"
              min={0}
              max={3}
              step={0.1}
              value={primary.roughness}
              onChange={(e) => {
                const r = Number(e.target.value);
                patchSelected(
                  {
                    roughness: r,
                    renderStyle: r > 0 ? 'sketch' : primary.renderStyle,
                  },
                  true,
                );
              }}
              className="w-full accent-[var(--accent)] h-1.5 cursor-pointer"
            />
          </div>
        </section>

        {/* Appearance: Colors, Fill, Stroke, Opacity */}
        <section className="pt-3.5 border-t border-[var(--border-subtle)] space-y-3">
          <SectionTitle title="Appearance" />

          <div>
            <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] mb-1.5">
              <span>Stroke</span>
              <input
                type="color"
                value={primary.strokeColor.startsWith('#') ? primary.strokeColor : '#818cf8'}
                onChange={(e) => patchSelected({ strokeColor: e.target.value })}
                className="w-5 h-5 rounded cursor-pointer bg-transparent border-0 p-0"
                title="Custom stroke color"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {STROKE_SWATCHES.map((color) => (
                <button
                  key={color}
                  type="button"
                  onClick={() => patchSelected({ strokeColor: color })}
                  className={`w-5 h-5 rounded-md border transition-transform hover:scale-110 cursor-pointer ${
                    primary.strokeColor === color
                      ? 'ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-[var(--bg-surface)] border-white'
                      : 'border-[var(--border)]'
                  }`}
                  style={{ backgroundColor: color }}
                  title={color}
                />
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] mb-1.5">
              <span>Fill</span>
              <input
                type="color"
                value={primary.fillColor.startsWith('#') ? primary.fillColor : '#6366f1'}
                onChange={(e) =>
                  patchSelected({
                    fillColor: e.target.value,
                    fillStyle: primary.fillStyle === 'none' ? 'solid' : primary.fillStyle,
                  })
                }
                className="w-5 h-5 rounded cursor-pointer bg-transparent border-0 p-0"
                title="Custom fill color"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {FILL_SWATCHES.map((sw) => (
                <button
                  key={sw.value}
                  type="button"
                  onClick={() =>
                    patchSelected({
                      fillColor: sw.value,
                      fillStyle:
                        sw.value === 'transparent'
                          ? 'none'
                          : primary.fillStyle === 'none'
                            ? 'solid'
                            : primary.fillStyle,
                    })
                  }
                  className={`w-5 h-5 rounded-md border transition-transform hover:scale-110 cursor-pointer ${
                    primary.fillColor === sw.value
                      ? 'ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-[var(--bg-surface)] border-white'
                      : 'border-[var(--border)]'
                  }`}
                  style={{
                    background:
                      sw.value === 'transparent'
                        ? 'repeating-linear-gradient(45deg, transparent, transparent 3px, var(--border) 3px, var(--border) 4px)'
                        : sw.value,
                  }}
                  title={sw.label}
                />
              ))}
            </div>
          </div>

          <div>
            <div className="text-[11px] text-[var(--text-secondary)] mb-1">Fill Pattern</div>
            <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border)]">
              {(
                [
                  { id: 'solid', label: 'Solid' },
                  { id: 'hachure', label: 'Hachure' },
                  { id: 'cross-hatch', label: 'Cross' },
                  { id: 'none', label: 'None' },
                ] as Array<{ id: FillStyle; label: string }>
              ).map((fs) => (
                <button
                  key={fs.id}
                  type="button"
                  onClick={() => patchSelected({ fillStyle: fs.id })}
                  className={`py-1 rounded-lg text-[10px] font-medium transition-colors cursor-pointer ${
                    primary.fillStyle === fs.id
                      ? 'bg-[var(--accent)] text-white'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {fs.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <div className="text-[11px] text-[var(--text-secondary)] mb-1">Width</div>
              <div className="grid grid-cols-4 gap-1">
                {[1, 2, 3, 5].map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => patchSelected({ strokeWidth: w })}
                    className={`py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                      Math.round(primary.strokeWidth) === w
                        ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                        : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {w}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-[11px] text-[var(--text-secondary)] mb-1">Dash</div>
              <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border)]">
                {(
                  [
                    { id: 'solid', label: 'Solid' },
                    { id: 'dashed', label: 'Dash' },
                    { id: 'dotted', label: 'Dot' },
                  ] as Array<{ id: StrokeDash; label: string }>
                ).map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => patchSelected({ strokeDash: d.id })}
                    className={`py-1 rounded text-[10px] font-medium transition-colors cursor-pointer ${
                      primary.strokeDash === d.id
                        ? 'bg-[var(--accent)] text-white'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] mb-1">
              <span>Opacity</span>
              <span className="font-mono-code text-[10px]">{Math.round(primary.opacity * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={primary.opacity}
              onChange={(e) => patchSelected({ opacity: Number(e.target.value) }, true)}
              className="w-full accent-[var(--accent)] h-1.5 cursor-pointer"
            />
          </div>

          {hasRadius && (
            <div>
              <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)] mb-1">
                <span>Corner Radius</span>
                <span className="font-mono-code text-[10px]">
                  {primary.borderRadius ?? (primary.type === 'rounded-rect' ? 12 : 0)}px
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={40}
                step={2}
                value={primary.borderRadius ?? (primary.type === 'rounded-rect' ? 12 : 0)}
                onChange={(e) => patchSelected({ borderRadius: Number(e.target.value) }, true)}
                className="w-full accent-[var(--accent)] h-1.5 cursor-pointer"
              />
            </div>
          )}
        </section>

        {/* Connector Settings */}
        {hasConnector && (
          <section className="pt-3.5 border-t border-[var(--border-subtle)] space-y-2.5">
            <SectionTitle title="Connector" />

            <div>
              <div className="text-[11px] text-[var(--text-secondary)] mb-1">Routing</div>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border)]">
                {(
                  [
                    { id: 'orthogonal', label: 'Orthogonal' },
                    { id: 'curved', label: 'Curved' },
                    { id: 'straight', label: 'Straight' },
                  ] as Array<{ id: ConnectorRouting; label: string }>
                ).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => patchSelected({ routing: r.id })}
                    className={`py-1 rounded-lg text-[10px] font-medium transition-colors cursor-pointer ${
                      (primary.routing ?? 'orthogonal') === r.id
                        ? 'bg-[var(--accent)] text-white'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-[var(--text-muted)] mb-1">Start Arrow</label>
                <select
                  value={primary.startArrow ?? 'none'}
                  onChange={(e) => patchSelected({ startArrow: e.target.value as ArrowHead })}
                  className="w-full px-2 py-1.5 text-xs rounded-lg bg-[var(--bg-elevated)] border border-[var(--border)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                >
                  {ARROW_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-[var(--text-muted)] mb-1">End Arrow</label>
                <select
                  value={primary.endArrow ?? 'arrow'}
                  onChange={(e) => patchSelected({ endArrow: e.target.value as ArrowHead })}
                  className="w-full px-2 py-1.5 text-xs rounded-lg bg-[var(--bg-elevated)] border border-[var(--border)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
                >
                  {ARROW_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>
        )}

        {/* Typography */}
        <section className="pt-3.5 border-t border-[var(--border-subtle)] space-y-2.5">
          <SectionTitle title="Typography" />

          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border)]">
            {(
              [
                { id: 'sketch', label: 'Sketch' },
                { id: 'sans', label: 'Sans' },
                { id: 'mono', label: 'Mono' },
              ] as Array<{ id: CanvasElement['fontFamily']; label: string }>
            ).map((ff) => (
              <button
                key={ff.id}
                type="button"
                onClick={() => patchSelected({ fontFamily: ff.id })}
                className={`py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                  primary.fontFamily === ff.id
                    ? 'bg-[var(--accent)] text-white'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {ff.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 flex-1 bg-[var(--bg-elevated)] border border-[var(--border)] rounded-lg px-2.5 py-1.5">
              <span className="text-[10px] text-[var(--text-muted)]">Size</span>
              <input
                type="number"
                min={9}
                max={64}
                value={primary.fontSize}
                onChange={(e) => {
                  const s = Number(e.target.value);
                  if (Number.isFinite(s) && s >= 8 && s <= 72) {
                    patchSelected({ fontSize: s });
                  }
                }}
                className="w-full bg-transparent text-xs text-right font-mono-code focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-3 gap-0.5 p-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border)]">
              {(
                [
                  { id: 'left', icon: <AlignLeft size={13} /> },
                  { id: 'center', icon: <AlignCenter size={13} /> },
                  { id: 'right', icon: <AlignRight size={13} /> },
                ] as Array<{
                  id: CanvasElement['textAlign'];
                  icon: React.ReactNode;
                }>
              ).map((al) => (
                <button
                  key={al.id}
                  type="button"
                  onClick={() => patchSelected({ textAlign: al.id })}
                  className={`p-1.5 rounded transition-colors cursor-pointer ${
                    primary.textAlign === al.id
                      ? 'bg-[var(--accent)] text-white'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                  title={al.id}
                >
                  {al.icon}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Linked Note */}
        <section className="pt-3.5 border-t border-[var(--border-subtle)] space-y-2">
          <SectionTitle icon={<Link2 size={12} />} title="Linked Note" />
          <select
            value={primary.linkedNoteId ?? ''}
            onChange={(e) =>
              patchSelected({
                linkedNoteId: e.target.value ? e.target.value : null,
              })
            }
            className="w-full px-2.5 py-1.5 text-xs rounded-lg bg-[var(--bg-elevated)] border border-[var(--border)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--accent)]"
          >
            <option value="">(None)</option>
            {notes.map((n) => (
              <option key={n.id} value={n.id}>
                {n.title}
              </option>
            ))}
          </select>

          {primary.linkedNoteId && (
            <button
              type="button"
              onClick={handleOpenLinkedNote}
              className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-medium bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white transition-colors cursor-pointer"
            >
              <ExternalLink size={12} />
              Open Note
            </button>
          )}
        </section>

        {/* Collapsible Position & Size */}
        <CollapsibleSection icon={<Ruler size={12} />} title="Position & Size" defaultOpen={false}>
          <div className="grid grid-cols-2 gap-1.5">
            <label className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border)] text-xs">
              <span className="text-[10px] text-[var(--text-muted)]">X</span>
              <input
                type="number"
                value={Math.round(primary.x)}
                onChange={(e) => handleNumberInput('x', e.target.value)}
                className="w-16 bg-transparent text-right font-mono-code focus:outline-none"
              />
            </label>
            <label className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border)] text-xs">
              <span className="text-[10px] text-[var(--text-muted)]">Y</span>
              <input
                type="number"
                value={Math.round(primary.y)}
                onChange={(e) => handleNumberInput('y', e.target.value)}
                className="w-16 bg-transparent text-right font-mono-code focus:outline-none"
              />
            </label>
            <label className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border)] text-xs">
              <span className="text-[10px] text-[var(--text-muted)]">W</span>
              <input
                type="number"
                min={8}
                value={Math.round(primary.width)}
                onChange={(e) => handleNumberInput('width', e.target.value)}
                className="w-16 bg-transparent text-right font-mono-code focus:outline-none"
              />
            </label>
            <label className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border)] text-xs">
              <span className="text-[10px] text-[var(--text-muted)]">H</span>
              <input
                type="number"
                min={8}
                value={Math.round(primary.height)}
                onChange={(e) => handleNumberInput('height', e.target.value)}
                className="w-16 bg-transparent text-right font-mono-code focus:outline-none"
              />
            </label>
          </div>

          <label className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border)] text-xs">
            <span className="text-[10px] text-[var(--text-muted)]">Angle (deg)</span>
            <input
              type="number"
              min={-360}
              max={360}
              value={Math.round(primary.rotation ?? 0)}
              onChange={(e) => handleNumberInput('rotation', e.target.value)}
              className="w-20 bg-transparent text-right font-mono-code focus:outline-none"
            />
          </label>
        </CollapsibleSection>

        {/* Collapsible Arrange */}
        <CollapsibleSection icon={<Layers size={12} />} title="Arrange" defaultOpen={false}>
          {selectedElements.length >= 2 && (
            <div className="grid grid-cols-6 gap-1">
              <button
                type="button"
                onClick={() => alignSelected('left')}
                title="Align Left"
                className="p-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border)] hover:border-[var(--accent)] flex justify-center cursor-pointer"
              >
                <AlignStartVertical size={13} />
              </button>
              <button
                type="button"
                onClick={() => alignSelected('center-x')}
                title="Align Center Horizontally"
                className="p-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border)] hover:border-[var(--accent)] flex justify-center cursor-pointer"
              >
                <AlignCenterVertical size={13} />
              </button>
              <button
                type="button"
                onClick={() => alignSelected('right')}
                title="Align Right"
                className="p-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border)] hover:border-[var(--accent)] flex justify-center cursor-pointer"
              >
                <AlignEndVertical size={13} />
              </button>
              <button
                type="button"
                onClick={() => alignSelected('top')}
                title="Align Top"
                className="p-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border)] hover:border-[var(--accent)] flex justify-center cursor-pointer"
              >
                <AlignStartHorizontal size={13} />
              </button>
              <button
                type="button"
                onClick={() => alignSelected('center-y')}
                title="Align Middle Vertically"
                className="p-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border)] hover:border-[var(--accent)] flex justify-center cursor-pointer"
              >
                <AlignCenterHorizontal size={13} />
              </button>
              <button
                type="button"
                onClick={() => alignSelected('bottom')}
                title="Align Bottom"
                className="p-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border)] hover:border-[var(--accent)] flex justify-center cursor-pointer"
              >
                <AlignEndHorizontal size={13} />
              </button>
            </div>
          )}

          {selectedElements.length >= 3 && (
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => distributeSelected('horizontal')}
                className="flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] bg-[var(--bg-elevated)] border border-[var(--border)] hover:border-[var(--accent)] cursor-pointer"
              >
                <ArrowLeftRight size={12} />
                Distribute H
              </button>
              <button
                type="button"
                onClick={() => distributeSelected('vertical')}
                className="flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] bg-[var(--bg-elevated)] border border-[var(--border)] hover:border-[var(--accent)] cursor-pointer"
              >
                <ArrowUpDown size={12} />
                Distribute V
              </button>
            </div>
          )}

          <div className="grid grid-cols-4 gap-1">
            <button
              type="button"
              onClick={() => bringToFront(selectedIds)}
              title="Bring to Front"
              className="flex items-center justify-center py-1.5 rounded-lg text-[10px] bg-[var(--bg-elevated)] border border-[var(--border)] hover:border-[var(--accent)] cursor-pointer"
            >
              <ArrowUpToLine size={12} />
            </button>
            <button
              type="button"
              onClick={() => bringForward(selectedIds)}
              title="Bring Forward"
              className="flex items-center justify-center py-1.5 rounded-lg text-[10px] bg-[var(--bg-elevated)] border border-[var(--border)] hover:border-[var(--accent)] cursor-pointer"
            >
              <ArrowUp size={12} />
            </button>
            <button
              type="button"
              onClick={() => sendBackward(selectedIds)}
              title="Send Backward"
              className="flex items-center justify-center py-1.5 rounded-lg text-[10px] bg-[var(--bg-elevated)] border border-[var(--border)] hover:border-[var(--accent)] cursor-pointer"
            >
              <ArrowDown size={12} />
            </button>
            <button
              type="button"
              onClick={() => sendToBack(selectedIds)}
              title="Send to Back"
              className="flex items-center justify-center py-1.5 rounded-lg text-[10px] bg-[var(--bg-elevated)] border border-[var(--border)] hover:border-[var(--accent)] cursor-pointer"
            >
              <ArrowDownToLine size={12} />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {selectedElements.length >= 2 && (
              <button
                type="button"
                onClick={groupSelected}
                className="flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] bg-[var(--bg-elevated)] border border-[var(--border)] hover:border-[var(--accent)] cursor-pointer"
              >
                <Group size={12} />
                Group
              </button>
            )}
            {anyGrouped && (
              <button
                type="button"
                onClick={ungroupSelected}
                className="flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] bg-[var(--bg-elevated)] border border-[var(--border)] hover:border-[var(--accent)] cursor-pointer"
              >
                <Ungroup size={12} />
                Ungroup
              </button>
            )}
            <button
              type="button"
              onClick={toggleLockSelected}
              className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] border cursor-pointer ${
                allLocked
                  ? 'bg-[var(--amber-soft)] text-[var(--amber)] border-[var(--amber)]'
                  : 'bg-[var(--bg-elevated)] border-[var(--border)] hover:border-[var(--accent)]'
              }`}
            >
              {allLocked ? <Unlock size={12} /> : <Lock size={12} />}
              {allLocked ? 'Unlock' : 'Lock'}
            </button>
            <button
              type="button"
              onClick={duplicateSelected}
              className="flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] bg-[var(--bg-elevated)] border border-[var(--border)] hover:border-[var(--accent)] cursor-pointer"
            >
              <Copy size={12} />
              Duplicate
            </button>
            <button
              type="button"
              onClick={() => deleteElements(selectedIds)}
              className="flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] bg-[var(--bg-elevated)] border border-[var(--border)] text-[var(--danger)] hover:bg-[var(--danger)]/10 hover:border-[var(--danger)] col-span-2 cursor-pointer"
            >
              <Trash2 size={12} />
              Delete Selected
            </button>
          </div>
        </CollapsibleSection>
      </div>
    </div>
  );
};
