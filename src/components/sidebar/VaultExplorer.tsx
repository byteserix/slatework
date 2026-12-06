import React, { useMemo, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronRight,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Hash,
  LayoutDashboard,
  Link2,
  Pencil,
  PenTool,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { CanvasDocument, NoteDocument, VaultFolder } from '../../types';
import { extractTags, getBacklinksForNote } from '../../utils/links';

export interface VaultExplorerProps {
  onSelectNote: (noteId: string) => void;
  onSelectCanvas: (canvasId: string) => void;
  onOpenTemplates?: () => void;
}

type RenameTarget = {
  kind: 'note' | 'canvas';
  id: string;
  draft: string;
} | null;

export const VaultExplorer: React.FC<VaultExplorerProps> = ({
  onSelectNote,
  onSelectCanvas,
  onOpenTemplates,
}) => {
  const {
    notes,
    canvases,
    folders,
    activeNoteId,
    activeCanvasId,
    activeTagFilter,
    searchQuery,
    setActiveNote,
    setActiveCanvas,
    setActiveTagFilter,
    setSearchQuery,
    createNote,
    renameNote,
    deleteNote,
    createCanvas,
    renameCanvas,
    deleteCanvas,
    createFolder,
    toggleFolderCollapse,
    deleteFolder,
    openOrCreateDailyNote,
  } = useWorkspaceStore();

  const [renameTarget, setRenameTarget] = useState<RenameTarget>(null);
  const [showCanvasMenu, setShowCanvasMenu] = useState(false);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [tagsOpen, setTagsOpen] = useState(false);
  const [backlinksOpen, setBacklinksOpen] = useState(false);

  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const note of notes) {
      const noteTags = note.tags.length > 0 ? note.tags : extractTags(note.content);
      const uniqueForNote = new Set(noteTags.map((t) => t.toLowerCase()));
      for (const tag of uniqueForNote) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [notes]);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const isFiltering = Boolean(normalizedQuery || activeTagFilter);

  const filteredNotes = useMemo(() => {
    return notes.filter((note) => {
      const noteTags = (note.tags.length > 0 ? note.tags : extractTags(note.content)).map((t) =>
        t.toLowerCase(),
      );
      if (activeTagFilter && !noteTags.includes(activeTagFilter.toLowerCase())) {
        return false;
      }
      if (!normalizedQuery) return true;
      return (
        note.title.toLowerCase().includes(normalizedQuery) ||
        note.content.toLowerCase().includes(normalizedQuery) ||
        noteTags.some((t) => t.includes(normalizedQuery))
      );
    });
  }, [notes, activeTagFilter, normalizedQuery]);

  const filteredCanvases = useMemo(() => {
    if (activeTagFilter) {
      const matchingNoteIds = new Set(filteredNotes.map((n) => n.id));
      return canvases.filter((canvas) => {
        const linked = canvas.elements.some(
          (el) => el.linkedNoteId && matchingNoteIds.has(el.linkedNoteId),
        );
        if (!linked) return false;
        if (!normalizedQuery) return true;
        return canvas.title.toLowerCase().includes(normalizedQuery);
      });
    }
    if (!normalizedQuery) return canvases;
    return canvases.filter(
      (canvas) =>
        canvas.title.toLowerCase().includes(normalizedQuery) ||
        canvas.elements.some((el) => el.text.toLowerCase().includes(normalizedQuery)),
    );
  }, [canvases, activeTagFilter, filteredNotes, normalizedQuery]);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeNoteId) ?? null,
    [notes, activeNoteId],
  );

  const backlinks = useMemo(() => {
    if (!activeNote) return [];
    return getBacklinksForNote(activeNote, notes, canvases);
  }, [activeNote, notes, canvases]);

  const folderIdsSet = useMemo(() => new Set(folders.map((f) => f.id)), [folders]);

  const handleCreateNote = (folderId: string | null = null) => {
    const note = createNote('Untitled Note', folderId);
    onSelectNote(note.id);
    setRenameTarget({ kind: 'note', id: note.id, draft: note.title });
  };

  const handleCreateCanvas = (renderStyle: 'crisp' | 'sketch', folderId: string | null = null) => {
    const title = renderStyle === 'sketch' ? 'New Sketch Board' : 'New Vector Diagram';
    const canvas = createCanvas(title, folderId, renderStyle);
    setShowCanvasMenu(false);
    onSelectCanvas(canvas.id);
    setRenameTarget({ kind: 'canvas', id: canvas.id, draft: canvas.title });
  };

  const handleCommitFolder = () => {
    const trimmed = newFolderName.trim();
    if (trimmed) {
      createFolder(trimmed, null);
    }
    setNewFolderName('');
    setCreatingFolder(false);
  };

  const commitRename = () => {
    if (!renameTarget) return;
    const trimmed = renameTarget.draft.trim();
    if (trimmed) {
      if (renameTarget.kind === 'note') {
        renameNote(renameTarget.id, trimmed);
      } else {
        renameCanvas(renameTarget.id, trimmed);
      }
    }
    setRenameTarget(null);
  };

  const renderNoteRow = (note: NoteDocument, depth: number) => {
    const isActive = note.id === activeNoteId;
    const isRenaming = renameTarget?.kind === 'note' && renameTarget.id === note.id;

    return (
      <div
        key={note.id}
        style={{ paddingLeft: `${depth * 14 + 10}px` }}
        className={`group flex items-center gap-2 pr-2 py-1.5 rounded-lg text-xs cursor-pointer transition-colors ${
          isActive
            ? 'bg-[var(--accent-soft)] text-[var(--text-primary)] font-medium'
            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
        }`}
        onClick={() => {
          if (isRenaming) return;
          setActiveNote(note.id);
          onSelectNote(note.id);
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          setRenameTarget({ kind: 'note', id: note.id, draft: note.title });
        }}
      >
        <FileText
          className={`w-3.5 h-3.5 shrink-0 ${
            isActive ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
          }`}
        />
        {isRenaming ? (
          <input
            autoFocus
            value={renameTarget.draft}
            onChange={(e) => setRenameTarget({ ...renameTarget, draft: e.target.value })}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitRename();
              if (e.key === 'Escape') setRenameTarget(null);
            }}
            onClick={(e) => e.stopPropagation()}
            className="flex-1 min-w-0 bg-[var(--bg-app)] text-[var(--text-primary)] border border-[var(--accent)] rounded px-1.5 py-0.5 text-xs outline-none"
          />
        ) : (
          <>
            <span className="flex-1 truncate" title={note.title}>
              {note.title}
            </span>
            <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                title="Rename"
                onClick={(e) => {
                  e.stopPropagation();
                  setRenameTarget({ kind: 'note', id: note.id, draft: note.title });
                }}
                className="p-0.5 rounded hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <Pencil className="w-3 h-3" />
              </button>
              <button
                type="button"
                title="Delete note"
                onClick={(e) => {
                  e.stopPropagation();
                  deleteNote(note.id);
                }}
                className="p-0.5 rounded hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--danger)]"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          </>
        )}
      </div>
    );
  };

  const renderCanvasRow = (canvas: CanvasDocument, depth: number) => {
    const isActive = canvas.id === activeCanvasId;
    const isRenaming = renameTarget?.kind === 'canvas' && renameTarget.id === canvas.id;
    const isSketch = canvas.defaultRenderStyle === 'sketch';

    return (
      <div
        key={canvas.id}
        style={{ paddingLeft: `${depth * 14 + 10}px` }}
        className={`group flex items-center gap-2 pr-2 py-1.5 rounded-lg text-xs cursor-pointer transition-colors ${
          isActive
            ? 'bg-[var(--teal-soft)] text-[var(--text-primary)] font-medium'
            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
        }`}
        onClick={() => {
          if (isRenaming) return;
          setActiveCanvas(canvas.id);
          onSelectCanvas(canvas.id);
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          setRenameTarget({ kind: 'canvas', id: canvas.id, draft: canvas.title });
        }}
      >
        {isSketch ? (
          <PenTool
            className={`w-3.5 h-3.5 shrink-0 ${
              isActive ? 'text-[var(--amber)]' : 'text-[var(--teal)]'
            }`}
          />
        ) : (
          <LayoutDashboard className="w-3.5 h-3.5 shrink-0 text-[var(--teal)]" />
        )}
        {isRenaming ? (
          <input
            autoFocus
            value={renameTarget.draft}
            onChange={(e) => setRenameTarget({ ...renameTarget, draft: e.target.value })}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitRename();
              if (e.key === 'Escape') setRenameTarget(null);
            }}
            onClick={(e) => e.stopPropagation()}
            className="flex-1 min-w-0 bg-[var(--bg-app)] text-[var(--text-primary)] border border-[var(--teal)] rounded px-1.5 py-0.5 text-xs outline-none"
          />
        ) : (
          <>
            <span className="flex-1 truncate" title={canvas.title}>
              {canvas.title}
            </span>
            <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                title="Rename"
                onClick={(e) => {
                  e.stopPropagation();
                  setRenameTarget({ kind: 'canvas', id: canvas.id, draft: canvas.title });
                }}
                className="p-0.5 rounded hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <Pencil className="w-3 h-3" />
              </button>
              <button
                type="button"
                title="Delete canvas"
                onClick={(e) => {
                  e.stopPropagation();
                  deleteCanvas(canvas.id);
                }}
                className="p-0.5 rounded hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--danger)]"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          </>
        )}
      </div>
    );
  };

  const renderFolderTree = (parentId: string | null, depth: number): React.ReactNode => {
    const childFolders = folders.filter((f) => f.parentId === parentId);
    return childFolders.map((folder: VaultFolder) => {
      const folderNotes = filteredNotes.filter((n) => n.folderId === folder.id);
      const folderCanvases = filteredCanvases.filter((c) => c.folderId === folder.id);
      const subFolders = folders.filter((f) => f.parentId === folder.id);
      const hasMatches =
        folderNotes.length > 0 || folderCanvases.length > 0 || subFolders.length > 0;

      if (isFiltering && folderNotes.length === 0 && folderCanvases.length === 0 && !hasMatches) {
        return null;
      }

      const isExpanded = isFiltering ? true : !folder.collapsed;

      return (
        <div key={folder.id} className="mb-1">
          <div
            style={{ paddingLeft: `${depth * 12 + 6}px` }}
            className="group flex items-center gap-1.5 pr-2 py-1.5 rounded-lg text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] cursor-pointer select-none"
            onClick={() => toggleFolderCollapse(folder.id)}
          >
            {isExpanded ? (
              <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[var(--text-muted)]" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[var(--text-muted)]" />
            )}
            {isExpanded ? (
              <FolderOpen className="w-3.5 h-3.5 shrink-0 text-[var(--accent)]" />
            ) : (
              <Folder className="w-3.5 h-3.5 shrink-0 text-[var(--text-muted)]" />
            )}
            <span className="flex-1 truncate font-medium">{folder.name}</span>
            <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                title="New note in folder"
                onClick={(e) => {
                  e.stopPropagation();
                  handleCreateNote(folder.id);
                }}
                className="p-0.5 rounded hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--accent)]"
              >
                <Plus className="w-3 h-3" />
              </button>
              <button
                type="button"
                title="Delete folder (items move to root)"
                onClick={(e) => {
                  e.stopPropagation();
                  deleteFolder(folder.id);
                }}
                className="p-0.5 rounded hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--danger)]"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          </div>

          {isExpanded && (
            <div className="mt-0.5 space-y-0.5">
              {renderFolderTree(folder.id, depth + 1)}
              {folderCanvases.map((canvas) => renderCanvasRow(canvas, depth + 1))}
              {folderNotes.map((note) => renderNoteRow(note, depth + 1))}
            </div>
          )}
        </div>
      );
    });
  };

  const rootNotes = filteredNotes.filter((n) => !n.folderId || !folderIdsSet.has(n.folderId));
  const rootCanvases = filteredCanvases.filter((c) => !c.folderId || !folderIdsSet.has(c.folderId));

  return (
    <div className="h-full flex flex-col bg-[var(--bg-surface)] text-[var(--text-primary)] select-none">
      {/* Search + Quick Actions */}
      <div className="p-3 border-b border-[var(--border-subtle)] space-y-2.5">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search workspace..."
            className="w-full bg-[var(--bg-app)] border border-[var(--border)] focus:border-[var(--accent)] rounded-lg pl-8 pr-7 py-1.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Clean single-row actions */}
        <div className="relative flex items-center gap-1">
          <button
            type="button"
            onClick={() => handleCreateNote(null)}
            className="flex-1 min-w-0 flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white transition-colors cursor-pointer"
          >
            <FilePlus2 className="w-3.5 h-3.5 shrink-0" />
            <span>+ Note</span>
          </button>

          <div className="relative flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setShowCanvasMenu((prev) => !prev)}
              className="w-full flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-lg text-[11px] font-medium whitespace-nowrap bg-[var(--teal-soft)] text-[var(--teal)] hover:bg-[var(--teal)] hover:text-white transition-colors cursor-pointer"
            >
              <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
              <span>+ Canvas</span>
            </button>
            {showCanvasMenu && (
              <div
                onMouseLeave={() => setShowCanvasMenu(false)}
                className="absolute left-0 right-0 top-full mt-1.5 z-30 bg-[var(--bg-surface)] border border-[var(--border)] rounded-xl shadow-[var(--shadow-lg)] p-1 space-y-0.5"
              >
                <button
                  type="button"
                  onClick={() => handleCreateCanvas('crisp', null)}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11px] text-left text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
                >
                  <LayoutDashboard className="w-3.5 h-3.5 text-[var(--teal)] shrink-0" />
                  <span>Vector Diagram</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleCreateCanvas('sketch', null)}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11px] text-left text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
                >
                  <PenTool className="w-3.5 h-3.5 text-[var(--amber)] shrink-0" />
                  <span>Sketch Board</span>
                </button>
                {onOpenTemplates && (
                  <>
                    <div className="my-1 border-t border-[var(--border-subtle)]" />
                    <button
                      type="button"
                      onClick={() => {
                        setShowCanvasMenu(false);
                        onOpenTemplates();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11px] text-left text-[var(--accent-hover)] hover:bg-[var(--bg-hover)] cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 shrink-0" />
                      <span>From Template...</span>
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            title="Today's Daily Note"
            aria-label="Open Daily Note"
            onClick={() => {
              const daily = openOrCreateDailyNote();
              onSelectNote(daily.id);
            }}
            className="flex items-center justify-center p-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer shrink-0"
          >
            <Calendar className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            title="New Folder"
            aria-label="New Folder"
            onClick={() => setCreatingFolder((prev) => !prev)}
            className="flex items-center justify-center p-1.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer shrink-0"
          >
            <FolderPlus className="w-3.5 h-3.5" />
          </button>
        </div>

        {creatingFolder && (
          <div className="flex items-center gap-1.5 pt-0.5">
            <input
              autoFocus
              type="text"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleCommitFolder();
                if (e.key === 'Escape') {
                  setCreatingFolder(false);
                  setNewFolderName('');
                }
              }}
              placeholder="Folder name..."
              className="flex-1 min-w-0 bg-[var(--bg-app)] border border-[var(--accent)] rounded-lg px-2.5 py-1 text-xs text-[var(--text-primary)] outline-none"
            />
            <button
              type="button"
              onClick={handleCommitFolder}
              className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-white text-[11px] font-medium cursor-pointer"
            >
              Add
            </button>
          </div>
        )}
      </div>

      {/* Folder & File Tree */}
      <div className="flex-1 min-h-0 overflow-y-auto px-2 py-2.5 space-y-0.5">
        {renderFolderTree(null, 0)}

        {(rootCanvases.length > 0 || rootNotes.length > 0) && (
          <div className="pt-1.5 space-y-0.5">
            {folders.length > 0 && (
              <div className="px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                Root
              </div>
            )}
            {rootCanvases.map((canvas) => renderCanvasRow(canvas, 0))}
            {rootNotes.map((note) => renderNoteRow(note, 0))}
          </div>
        )}

        {filteredNotes.length === 0 && filteredCanvases.length === 0 && (
          <div className="px-3 py-8 text-center text-xs text-[var(--text-muted)]">
            No matching notes or canvases.
          </div>
        )}
      </div>

      {/* Collapsible Tags Section */}
      <div className="border-t border-[var(--border-subtle)]">
        <button
          type="button"
          onClick={() => setTagsOpen((v) => !v)}
          className="w-full px-3 py-2 flex items-center justify-between text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-1.5">
            {tagsOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            <Hash className="w-3 h-3 text-[var(--amber)]" />
            <span>Tags</span>
          </span>
          <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-[var(--bg-elevated)] text-[var(--text-muted)]">
            {allTags.length}
          </span>
        </button>

        {(tagsOpen || activeTagFilter) && (
          <div className="px-3 pb-2.5 space-y-1.5">
            {activeTagFilter && (
              <button
                type="button"
                onClick={() => setActiveTagFilter(null)}
                className="text-[10px] text-[var(--accent)] hover:underline cursor-pointer"
              >
                Clear filter (#{activeTagFilter})
              </button>
            )}
            {allTags.length === 0 ? (
              <p className="text-[11px] text-[var(--text-muted)]">No tags yet.</p>
            ) : (
              <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                {allTags.map(([tag, count]) => {
                  const isSelected = activeTagFilter?.toLowerCase() === tag.toLowerCase();
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => setActiveTagFilter(isSelected ? null : tag)}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[var(--amber)] text-slate-950 border-[var(--amber)]'
                          : 'bg-[var(--amber-soft)] text-[var(--amber)] border-transparent hover:border-[var(--amber)]/50'
                      }`}
                    >
                      <span>#{tag}</span>
                      <span className="opacity-70">{count}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Collapsible Backlinks Section */}
      <div className="border-t border-[var(--border-subtle)]">
        <button
          type="button"
          onClick={() => setBacklinksOpen((v) => !v)}
          className="w-full px-3 py-2 flex items-center justify-between text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-1.5">
            {backlinksOpen ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" />
            )}
            <Link2 className="w-3.5 h-3.5 text-[var(--accent)]" />
            <span>Backlinks</span>
          </span>
          <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-[var(--bg-elevated)] text-[var(--text-muted)]">
            {backlinks.length}
          </span>
        </button>

        {backlinksOpen && (
          <div className="px-3 pb-2.5 max-h-36 overflow-y-auto space-y-1">
            {!activeNote ? (
              <p className="text-[11px] text-[var(--text-muted)]">No active note selected.</p>
            ) : backlinks.length === 0 ? (
              <p className="text-[11px] text-[var(--text-muted)] truncate">
                No backlinks to "{activeNote.title}".
              </p>
            ) : (
              backlinks.map((item) => (
                <button
                  key={`${item.sourceType}-${item.sourceId}`}
                  type="button"
                  onClick={() => {
                    if (item.sourceType === 'note') {
                      setActiveNote(item.sourceId);
                      onSelectNote(item.sourceId);
                    } else {
                      setActiveCanvas(item.sourceId);
                      onSelectCanvas(item.sourceId);
                    }
                  }}
                  className="w-full text-left p-2 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-primary)]">
                    {item.sourceType === 'note' ? (
                      <FileText className="w-3 h-3 text-[var(--accent)] shrink-0" />
                    ) : (
                      <LayoutDashboard className="w-3 h-3 text-[var(--teal)] shrink-0" />
                    )}
                    <span className="truncate">{item.sourceTitle}</span>
                  </div>
                  {item.snippet && (
                    <div className="text-[10px] text-[var(--text-muted)] truncate mt-0.5">
                      {item.snippet}
                    </div>
                  )}
                </button>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
};
