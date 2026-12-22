import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import katex from 'katex';
import hljs from 'highlight.js';
import {
  AlertTriangle,
  ArrowUpRight,
  Bold,
  Check,
  CheckSquare,
  Code,
  Code2,
  Columns2,
  Copy,
  Edit3,
  ExternalLink,
  FileText,
  Hash,
  Heading1,
  Heading2,
  Info,
  Italic,
  LayoutDashboard,
  Lightbulb,
  Link2,
  PenTool,
  Plus,
  Sparkles,
  Square,
  Table,
  Tag,
  Eye,
  Clock,
  Wand2,
} from 'lucide-react';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { CanvasDocument, NoteDocument } from '../../types';
import { NOTE_TEMPLATES } from '../../data/canvasTemplates';
import { parseMermaidToCanvasElements } from '../../utils/mermaid';
import {
  extractEmbeds,
  extractTags,
  extractWikiLinks,
  getBacklinksForNote,
  getOutgoingLinksForNote,
  getUnlinkedMentionsForNote,
  linkUnlinkedMention,
} from '../../utils/links';
import { CanvasViewport } from '../canvas/CanvasViewport';

interface FrontmatterEntry {
  key: string;
  value: string;
}

function parseYamlFrontmatter(content: string): {
  entries: FrontmatterEntry[];
  body: string;
  hasFrontmatter: boolean;
} {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(content);
  if (!match) {
    return { entries: [], body: content, hasFrontmatter: false };
  }
  const entries: FrontmatterEntry[] = [];
  for (const rawLine of match[1].split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const colonIdx = line.indexOf(':');
    if (colonIdx <= 0) continue;
    entries.push({
      key: line.slice(0, colonIdx).trim(),
      value: line.slice(colonIdx + 1).trim(),
    });
  }
  return {
    entries,
    body: content.slice(match[0].length),
    hasFrontmatter: true,
  };
}

function serializeYamlFrontmatter(entries: FrontmatterEntry[], body: string): string {
  if (entries.length === 0) return body;
  const yaml = entries.map((e) => `${e.key}: ${e.value}`).join('\n');
  return `---\n${yaml}\n---\n${body.replace(/^\r?\n/, '')}`;
}

export interface MarkdownEditorProps {
  noteId: string;
  defaultMode?: ViewMode;
  onOpenNote: (noteId: string) => void;
  onOpenCanvas: (canvasId: string) => void;
}

type ViewMode = 'edit' | 'split' | 'preview';

interface AutocompleteState {
  isEmbed: boolean;
  query: string;
  triggerIndex: number;
  cursorIndex: number;
  top: number;
  left: number;
}

interface AutocompleteItem {
  id: string;
  title: string;
  kind: 'note' | 'canvas';
  subtitle: string;
}

function getCaretCoordinates(
  textarea: HTMLTextAreaElement,
  position: number,
): { top: number; left: number } {
  const style = window.getComputedStyle(textarea);
  const mirror = document.createElement('div');
  const props = [
    'boxSizing',
    'width',
    'paddingTop',
    'paddingRight',
    'paddingBottom',
    'paddingLeft',
    'borderTopWidth',
    'borderRightWidth',
    'borderBottomWidth',
    'borderLeftWidth',
    'fontFamily',
    'fontSize',
    'fontWeight',
    'lineHeight',
    'letterSpacing',
    'whiteSpace',
    'wordWrap',
    'overflowWrap',
    'tabSize',
  ] as const;

  mirror.style.position = 'absolute';
  mirror.style.visibility = 'hidden';
  mirror.style.pointerEvents = 'none';
  mirror.style.top = '0';
  mirror.style.left = '-9999px';
  mirror.style.whiteSpace = 'pre-wrap';

  for (const prop of props) {
    mirror.style[prop] = style[prop];
  }

  mirror.textContent = textarea.value.slice(0, position);
  const marker = document.createElement('span');
  marker.textContent = textarea.value.slice(position) || '.';
  mirror.appendChild(marker);
  document.body.appendChild(mirror);

  const top = marker.offsetTop - textarea.scrollTop + 24;
  const left = Math.min(marker.offsetLeft - textarea.scrollLeft, Math.max(12, textarea.clientWidth - 260));
  document.body.removeChild(mirror);

  return {
    top: Math.max(8, Math.min(top, textarea.clientHeight - 40)),
    left: Math.max(12, left),
  };
}

export const MarkdownEditor: React.FC<MarkdownEditorProps> = ({
  noteId,
  defaultMode = 'split',
  onOpenNote,
  onOpenCanvas,
}) => {
  const {
    notes,
    canvases,
    updateNoteContent,
    renameNote,
    createCanvas,
    replaceCanvasElements,
    setActiveCanvas,
    showToast,
    openOrCreateNoteByTitle,
    setActiveTagFilter,
  } = useWorkspaceStore();

  const note = useMemo(
    () => notes.find((n) => n.id === noteId) ?? notes[0] ?? null,
    [notes, noteId],
  );

  const [viewMode, setViewMode] = useState<ViewMode>(defaultMode);
  const [titleDraft, setTitleDraft] = useState(note?.title ?? '');
  const [isNarrow, setIsNarrow] = useState(false);
  const [autocomplete, setAutocomplete] = useState<AutocompleteState | null>(null);
  const [acIndex, setAcIndex] = useState(0);
  const [copiedCodeIdx, setCopiedCodeIdx] = useState<number | null>(null);
  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const [addingProp, setAddingProp] = useState(false);
  const [newPropKey, setNewPropKey] = useState('');
  const [newPropVal, setNewPropVal] = useState('');

  const containerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setViewMode(defaultMode);
  }, [defaultMode]);

  useEffect(() => {
    const handler = (ev: Event) => {
      const detail = (ev as CustomEvent<{ noteId: string; line: number; text: string }>).detail;
      if (!detail || detail.noteId !== note?.id) return;
      const ta = textareaRef.current;
      if (ta) {
        const lineHeight = 24;
        ta.scrollTo({ top: Math.max(0, (detail.line - 2) * lineHeight), behavior: 'smooth' });
      }
    };
    window.addEventListener('slatework:scroll-heading', handler);
    return () => window.removeEventListener('slatework:scroll-heading', handler);
  }, [note?.id]);

  useEffect(() => {
    setTitleDraft(note?.title ?? '');
    setAutocomplete(null);
  }, [note?.id, note?.title]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setIsNarrow(entry.contentRect.width < 680);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const noteMapByTitle = useMemo(() => {
    const map = new Map<string, NoteDocument>();
    for (const n of notes) {
      map.set(n.title.trim().toLowerCase(), n);
    }
    return map;
  }, [notes]);

  const canvasMapByTitle = useMemo(() => {
    const map = new Map<string, CanvasDocument>();
    for (const c of canvases) {
      map.set(c.title.trim().toLowerCase(), c);
    }
    return map;
  }, [canvases]);

  const tags = useMemo(() => {
    if (!note) return [];
    return note.tags.length > 0 ? note.tags : extractTags(note.content);
  }, [note]);

  const outgoingWikiLinks = useMemo(
    () => (note ? extractWikiLinks(note.content) : []),
    [note],
  );

  const outgoingEmbeds = useMemo(
    () => (note ? extractEmbeds(note.content) : []),
    [note],
  );

  const backlinks = useMemo(() => {
    if (!note) return [];
    return getBacklinksForNote(note, notes, canvases);
  }, [note, notes, canvases]);

  const unlinkedMentions = useMemo(() => {
    if (!note) return [];
    return getUnlinkedMentionsForNote(note, notes);
  }, [note, notes]);

  const outgoingItems = useMemo(() => {
    if (!note) return [];
    return getOutgoingLinksForNote(note, notes, canvases);
  }, [note, notes, canvases]);

  const [connTab, setConnTab] = useState<'backlinks' | 'mentions' | 'outgoing'>('backlinks');
  const [connExpanded, setConnExpanded] = useState(false);

  const handleLinkMention = (sourceId: string, lineNumber: number) => {
    if (!note) return;
    const source = notes.find((n) => n.id === sourceId);
    if (!source) return;
    const updated = linkUnlinkedMention(source.content, note.title, lineNumber);
    if (updated !== source.content) {
      updateNoteContent(sourceId, updated, true, `Link [[${note.title}]]`);
      showToast(`Linked "${note.title}" in ${source.title}`);
    }
  };

  const autocompleteItems = useMemo<AutocompleteItem[]>(() => {
    if (!autocomplete) return [];
    const q = autocomplete.query.trim().toLowerCase();
    const canvasItems: AutocompleteItem[] = canvases.map((c) => ({
      id: c.id,
      title: c.title,
      kind: 'canvas',
      subtitle: c.defaultRenderStyle === 'sketch' ? 'Sketch Board' : 'Vector Diagram',
    }));
    const noteItems: AutocompleteItem[] = notes
      .filter((n) => n.id !== note?.id)
      .map((n) => ({
        id: n.id,
        title: n.title,
        kind: 'note',
        subtitle: 'Markdown Note',
      }));

    const pool = autocomplete.isEmbed ? [...canvasItems, ...noteItems] : [...noteItems, ...canvasItems];
    if (!q) return pool.slice(0, 10);
    return pool.filter((item) => item.title.toLowerCase().includes(q)).slice(0, 10);
  }, [autocomplete, canvases, notes, note?.id]);

  useEffect(() => {
    setAcIndex(0);
  }, [autocomplete?.query, autocomplete?.isEmbed]);

  const commitTitle = () => {
    if (!note) return;
    const trimmed = titleDraft.trim();
    if (trimmed && trimmed !== note.title) {
      renameNote(note.id, trimmed);
    } else {
      setTitleDraft(note.title);
    }
  };

  const detectAutocomplete = useCallback((value: string, cursorPos: number) => {
    const ta = textareaRef.current;
    const textBefore = value.slice(0, cursorPos);
    const lineStart = textBefore.lastIndexOf('\n') + 1;
    const currentLine = textBefore.slice(lineStart);

    // Match trailing ![[query or [[query without closing ]]
    const match = /(!?)\[\[([^[\]]*)$/.exec(currentLine);
    if (!match || !ta) {
      setAutocomplete(null);
      return;
    }

    const isEmbed = match[1] === '!';
    const query = match[2];
    const triggerIndex = lineStart + match.index;
    const coords = getCaretCoordinates(ta, cursorPos);

    setAutocomplete({
      isEmbed,
      query,
      triggerIndex,
      cursorIndex: cursorPos,
      top: coords.top,
      left: coords.left,
    });
  }, []);

  const insertAutocompleteItem = (item: AutocompleteItem) => {
    if (!note || !autocomplete || !textareaRef.current) return;
    const prefix = autocomplete.isEmbed || item.kind === 'canvas' ? '![[' : '[[';
    const insertion = `${prefix}${item.title}]]`;
    const before = note.content.slice(0, autocomplete.triggerIndex);
    const after = note.content.slice(autocomplete.cursorIndex);
    const nextContent = `${before}${insertion}${after}`;
    const nextCursor = before.length + insertion.length;

    updateNoteContent(note.id, nextContent);
    setAutocomplete(null);

    requestAnimationFrame(() => {
      const ta = textareaRef.current;
      if (ta) {
        ta.focus();
        ta.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  const applySnippet = (
    type:
      | 'h1'
      | 'h2'
      | 'bold'
      | 'italic'
      | 'code'
      | 'codeblock'
      | 'task'
      | 'callout'
      | 'table'
      | 'wikilink'
      | 'embed',
  ) => {
    if (!note) return;
    const ta = textareaRef.current;
    if (!ta) {
      if (viewMode === 'preview') setViewMode('split');
      return;
    }

    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const val = note.content;
    const selected = val.slice(start, end);

    let replacement = '';
    let selStartOffset = 0;
    let selEndOffset = 0;

    switch (type) {
      case 'h1':
        replacement = `# ${selected || 'Heading 1'}`;
        selStartOffset = 2;
        selEndOffset = replacement.length;
        break;
      case 'h2':
        replacement = `## ${selected || 'Heading 2'}`;
        selStartOffset = 3;
        selEndOffset = replacement.length;
        break;
      case 'bold':
        replacement = `**${selected || 'bold text'}**`;
        selStartOffset = 2;
        selEndOffset = replacement.length - 2;
        break;
      case 'italic':
        replacement = `*${selected || 'italic text'}*`;
        selStartOffset = 1;
        selEndOffset = replacement.length - 1;
        break;
      case 'code':
        replacement = `\`${selected || 'code'}\``;
        selStartOffset = 1;
        selEndOffset = replacement.length - 1;
        break;
      case 'codeblock':
        replacement = `\n\`\`\`typescript\n${selected || '// write code here'}\n\`\`\`\n`;
        selStartOffset = 15;
        selEndOffset = replacement.length - 5;
        break;
      case 'task':
        replacement = `- [ ] ${selected || 'New task'}`;
        selStartOffset = 6;
        selEndOffset = replacement.length;
        break;
      case 'callout':
        replacement = `\n> [!TIP] Tip\n> ${selected || 'Add an important callout note here.'}\n`;
        selStartOffset = 14;
        selEndOffset = replacement.length - 1;
        break;
      case 'table':
        replacement = `\n| Column 1 | Column 2 |\n| :--- | :--- |\n| Value 1 | Value 2 |\n`;
        selStartOffset = 3;
        selEndOffset = 11;
        break;
      case 'wikilink': {
        replacement = `[[${selected}`;
        const next = val.slice(0, start) + replacement + val.slice(end);
        updateNoteContent(note.id, next);
        const cursor = start + replacement.length;
        requestAnimationFrame(() => {
          ta.focus();
          ta.setSelectionRange(cursor, cursor);
          detectAutocomplete(next, cursor);
        });
        return;
      }
      case 'embed': {
        replacement = `![[${selected}`;
        const next = val.slice(0, start) + replacement + val.slice(end);
        updateNoteContent(note.id, next);
        const cursor = start + replacement.length;
        requestAnimationFrame(() => {
          ta.focus();
          ta.setSelectionRange(cursor, cursor);
          detectAutocomplete(next, cursor);
        });
        return;
      }
    }

    const next = val.slice(0, start) + replacement + val.slice(end);
    updateNoteContent(note.id, next);
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(start + selStartOffset, start + selEndOffset);
    });
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (autocomplete && autocompleteItems.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setAcIndex((i) => (i + 1) % autocompleteItems.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setAcIndex((i) => (i - 1 + autocompleteItems.length) % autocompleteItems.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        insertAutocompleteItem(autocompleteItems[acIndex]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setAutocomplete(null);
        return;
      }
    }

    if (e.key === 'Tab' && note) {
      e.preventDefault();
      const ta = e.currentTarget;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const val = note.content;

      if (start === end && !e.shiftKey) {
        const next = val.slice(0, start) + '  ' + val.slice(end);
        updateNoteContent(note.id, next);
        requestAnimationFrame(() => {
          ta.setSelectionRange(start + 2, start + 2);
        });
        return;
      }

      // Multi-line or Shift+Tab indentation
      const lineStart = val.lastIndexOf('\n', start - 1) + 1;
      const block = val.slice(lineStart, end);
      const lines = block.split('\n');
      let delta = 0;
      const transformed = lines.map((line, idx) => {
        if (e.shiftKey) {
          if (line.startsWith('  ')) {
            if (idx === 0) delta -= 2;
            return line.slice(2);
          }
          if (line.startsWith('\t')) {
            if (idx === 0) delta -= 1;
            return line.slice(1);
          }
          return line;
        }
        if (idx === 0) delta += 2;
        return '  ' + line;
      });
      const nextBlock = transformed.join('\n');
      const nextVal = val.slice(0, lineStart) + nextBlock + val.slice(end);
      updateNoteContent(note.id, nextVal);
      requestAnimationFrame(() => {
        const newStart = Math.max(lineStart, start + delta);
        const newEnd = lineStart + nextBlock.length;
        ta.setSelectionRange(newStart, newEnd);
      });
    }
  };

  const toggleTaskAtLine = (lineIndex: number) => {
    if (!note) return;
    const lines = note.content.split(/\r?\n/);
    const target = lines[lineIndex];
    if (target === undefined) return;
    if (/^(\s*[-*]\s+)\[ \](\s+.*)$/.test(target)) {
      lines[lineIndex] = target.replace(/^(\s*[-*]\s+)\[ \](\s+.*)$/, '$1[x]$2');
    } else if (/^(\s*[-*]\s+)\[[xX]\](\s+.*)$/.test(target)) {
      lines[lineIndex] = target.replace(/^(\s*[-*]\s+)\[[xX]\](\s+.*)$/, '$1[ ]$2');
    } else {
      return;
    }
    updateNoteContent(note.id, lines.join('\n'));
  };

  const handleOpenWikiLink = (rawTitle: string) => {
    const cleanTitle = rawTitle.split('|')[0].split('#')[0].trim();
    if (!cleanTitle) return;
    const target = openOrCreateNoteByTitle(cleanTitle);
    onOpenNote(target.id);
  };

  const renderInline = (text: string, keyPrefix: string): React.ReactNode[] => {
    const nodes: React.ReactNode[] = [];
    // Tokenize inline code, inline LaTeX ($...$), embeds, wikilinks, bold, italic, strikethrough, and #tags
    const tokenRegex =
      /(`[^`]+`)|(\$[^$\n]+\$)|(!\[\[[^[\]]+?\]\])|(\[\[[^[\]]+?\]\])|(\*\*[^*]+?\*\*)|(__[^_]+?__)|(~~[^~]+?~~)|(\*[^*\n]+?\*)|((?:^|\s)#[\p{L}\p{N}_-]+(?=\s|$|[.,;:!?)\]]))/gu;

    let lastIndex = 0;
    let match: RegExpExecArray | null;
    let partIdx = 0;

    while ((match = tokenRegex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        nodes.push(text.slice(lastIndex, match.index));
      }
      const token = match[0];
      const key = `${keyPrefix}-${partIdx++}`;

      if (match[1]) {
        // Inline code
        nodes.push(<code key={key}>{token.slice(1, -1)}</code>);
      } else if (match[2]) {
        // Inline LaTeX math
        const expr = token.slice(1, -1).trim();
        const html = katex.renderToString(expr, { displayMode: false, throwOnError: false });
        nodes.push(
          <span
            key={key}
            className="inline-block align-middle mx-0.5"
            dangerouslySetInnerHTML={{ __html: html }}
          />,
        );
      } else if (match[3]) {
        // Inline embed ![[...]]
        const inner = token.slice(3, -2);
        const name = inner.split('|')[0].split('#')[0].trim();
        const canvas = canvasMapByTitle.get(name.toLowerCase());
        const linkedNote = noteMapByTitle.get(name.toLowerCase());
        if (canvas) {
          nodes.push(
            <button
              key={key}
              type="button"
              onClick={() => onOpenCanvas(canvas.id)}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--teal-soft)] text-[var(--teal)] text-xs font-medium hover:underline cursor-pointer"
            >
              <LayoutDashboard className="w-3 h-3" />
              <span>{canvas.title}</span>
            </button>,
          );
        } else if (linkedNote) {
          nodes.push(
            <button
              key={key}
              type="button"
              onClick={() => onOpenNote(linkedNote.id)}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] text-xs font-medium hover:underline cursor-pointer"
            >
              <FileText className="w-3 h-3" />
              <span>{linkedNote.title}</span>
            </button>,
          );
        } else {
          nodes.push(
            <span
              key={key}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] border border-dashed border-[var(--border)] text-xs text-[var(--text-muted)]"
            >
              ![[{name}]]
            </span>,
          );
        }
      } else if (match[4]) {
        // [[WikiLink]] or [[Title|Alias]]
        const inner = token.slice(2, -2);
        const [targetPart, aliasPart] = inner.split('|');
        const cleanTarget = targetPart.split('#')[0].trim();
        const label = (aliasPart || targetPart).trim();
        const exists = noteMapByTitle.has(cleanTarget.toLowerCase());
        nodes.push(
          <button
            key={key}
            type="button"
            onClick={() => handleOpenWikiLink(cleanTarget)}
            title={exists ? `Open note: ${cleanTarget}` : `Create note: ${cleanTarget}`}
            className={`inline-flex items-center gap-0.5 font-medium underline underline-offset-3 decoration-1 cursor-pointer transition-colors ${
              exists
                ? 'text-[var(--accent-hover)] hover:text-[var(--accent)]'
                : 'text-[var(--amber)] decoration-dashed hover:opacity-80'
            }`}
          >
            <span>{label}</span>
          </button>,
        );
      } else if (match[5] || match[6]) {
        // Bold
        const inner = token.slice(2, -2);
        nodes.push(<strong key={key}>{renderInline(inner, `${key}-b`)}</strong>);
      } else if (match[7]) {
        // Strikethrough
        const inner = token.slice(2, -2);
        nodes.push(
          <del key={key} className="opacity-70">
            {renderInline(inner, `${key}-s`)}
          </del>,
        );
      } else if (match[8]) {
        // Italic
        const inner = token.slice(1, -1);
        nodes.push(<em key={key}>{renderInline(inner, `${key}-i`)}</em>);
      } else if (match[9]) {
        // #tag (preserve leading whitespace if captured)
        const hashPos = token.indexOf('#');
        const leadingSpace = token.slice(0, hashPos);
        const tagText = token.slice(hashPos + 1);
        if (leadingSpace) nodes.push(leadingSpace);
        nodes.push(
          <button
            key={key}
            type="button"
            onClick={() => setActiveTagFilter(tagText.toLowerCase())}
            className="inline-flex items-center px-1.5 py-0.2 rounded-full text-xs font-medium bg-[var(--amber-soft)] text-[var(--amber)] hover:brightness-110 cursor-pointer"
          >
            #{tagText}
          </button>,
        );
      }

      lastIndex = tokenRegex.lastIndex;
    }

    if (lastIndex < text.length) {
      nodes.push(text.slice(lastIndex));
    }
    return nodes;
  };

  const renderMarkdownBlocks = (content: string): React.ReactNode[] => {
    const { body } = parseYamlFrontmatter(content);
    const lines = body.split(/\r?\n/);
    const elements: React.ReactNode[] = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      // Empty line
      if (!line.trim()) {
        i += 1;
        continue;
      }

      // Display Math Block ($$ ... $$)
      if (line.trim().startsWith('$$')) {
        const blockIdx = i;
        const singleLine = /^\s*\$\$(.+?)\$\$\s*$/.exec(line);
        let expr = '';
        if (singleLine) {
          expr = singleLine[1].trim();
          i += 1;
        } else {
          const mathLines: string[] = [];
          i += 1;
          while (i < lines.length && !lines[i].trim().startsWith('$$')) {
            mathLines.push(lines[i]);
            i += 1;
          }
          if (i < lines.length) i += 1;
          expr = mathLines.join('\n').trim();
        }
        const html = katex.renderToString(expr, { displayMode: true, throwOnError: false });
        elements.push(
          <div
            key={`math-${blockIdx}`}
            className="my-3 px-4 py-2 rounded-xl bg-[var(--bg-elevated)]/60 border border-[var(--border-subtle)] overflow-x-auto"
            dangerouslySetInnerHTML={{ __html: html }}
          />,
        );
        continue;
      }

      // Standalone Embed ![[Canvas Name]]
      const standaloneEmbed = /^\s*!\[\[([^[\]]+?)\]\]\s*$/.exec(line);
      if (standaloneEmbed) {
        const rawName = standaloneEmbed[1].split('|')[0].split('#')[0].trim();
        const matchedCanvas = canvasMapByTitle.get(rawName.toLowerCase());
        const matchedNote = noteMapByTitle.get(rawName.toLowerCase());

        if (matchedCanvas) {
          elements.push(
            <div
              key={`embed-${i}`}
              className="my-4 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] overflow-hidden shadow-[var(--shadow-sm)]"
            >
              <div className="flex items-center justify-between px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
                <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                  {matchedCanvas.defaultRenderStyle === 'sketch' ? (
                    <PenTool className="w-3.5 h-3.5 text-[var(--amber)]" />
                  ) : (
                    <LayoutDashboard className="w-3.5 h-3.5 text-[var(--teal)]" />
                  )}
                  <span>{matchedCanvas.title}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
                      matchedCanvas.defaultRenderStyle === 'sketch'
                        ? 'bg-[var(--amber-soft)] text-[var(--amber)]'
                        : 'bg-[var(--teal-soft)] text-[var(--teal)]'
                    }`}
                  >
                    {matchedCanvas.defaultRenderStyle === 'sketch' ? 'Sketch' : 'Vector'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenCanvas(matchedCanvas.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium bg-[var(--teal-soft)] text-[var(--teal)] hover:bg-[var(--teal)] hover:text-white transition-colors cursor-pointer"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Open Canvas</span>
                </button>
              </div>
              <div className="h-[320px] w-full relative bg-[var(--canvas-bg)]">
                <CanvasViewport
                  canvasId={matchedCanvas.id}
                  readOnly
                  compact
                  onOpenNote={onOpenNote}
                />
              </div>
            </div>,
          );
        } else if (matchedNote) {
          elements.push(
            <div
              key={`embed-note-${i}`}
              className="my-3 p-3 rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)]"
            >
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-[var(--accent)]" />
                  {matchedNote.title}
                </span>
                <button
                  type="button"
                  onClick={() => onOpenNote(matchedNote.id)}
                  className="text-[11px] text-[var(--accent)] hover:underline cursor-pointer"
                >
                  Open Note
                </button>
              </div>
              <p className="text-xs text-[var(--text-secondary)] line-clamp-3 m-0">
                {matchedNote.content.replace(/^#.*\n?/gm, '').slice(0, 220)}
              </p>
            </div>,
          );
        } else {
          elements.push(
            <div
              key={`embed-missing-${i}`}
              className="my-3 px-3 py-2.5 rounded-lg border border-dashed border-[var(--border)] bg-[var(--bg-elevated)] text-xs text-[var(--text-muted)]"
            >
              Canvas or note not found: <strong>{rawName}</strong>
            </div>,
          );
        }
        i += 1;
        continue;
      }

      // Fenced Code Block
      const fenceMatch = /^\s*```(\w*)\s*$/.exec(line);
      if (fenceMatch) {
        const lang = fenceMatch[1] || 'text';
        const codeLines: string[] = [];
        const blockIdx = i;
        i += 1;
        while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
          codeLines.push(lines[i]);
          i += 1;
        }
        if (i < lines.length) i += 1;
        const codeStr = codeLines.join('\n');
        const isMermaid = lang.toLowerCase() === 'mermaid';
        let highlightedHtml: string | null = null;
        if (!isMermaid && lang !== 'text') {
          try {
            highlightedHtml = hljs.getLanguage(lang)
              ? hljs.highlight(codeStr, { language: lang }).value
              : hljs.highlightAuto(codeStr).value;
          } catch {
            highlightedHtml = null;
          }
        }

        elements.push(
          <div key={`code-${blockIdx}`} className="my-3 relative group">
            <div className="flex items-center justify-between px-3 py-1.5 bg-[var(--bg-elevated)] border border-b-0 border-[var(--border)] rounded-t-[10px] text-[10px] font-mono-code uppercase tracking-wider text-[var(--text-muted)]">
              <span>{lang}</span>
              <div className="flex items-center gap-2.5">
                {isMermaid && (
                  <button
                    type="button"
                    onClick={() => {
                      const els = parseMermaidToCanvasElements(codeStr, 'crisp');
                      if (els.length === 0) {
                        showToast('Could not parse Mermaid diagram');
                        return;
                      }
                      const c = createCanvas(`${note?.title || 'Diagram'} Flow`, note?.folderId ?? null, 'crisp');
                      replaceCanvasElements(c.id, els, false);
                      setActiveCanvas(c.id);
                      onOpenCanvas(c.id);
                      showToast('Converted Mermaid block to Canvas');
                    }}
                    className="inline-flex items-center gap-1 text-[10px] normal-case font-sans font-medium px-2 py-0.5 rounded bg-[var(--teal-soft)] text-[var(--teal)] hover:bg-[var(--teal)] hover:text-white transition-colors cursor-pointer"
                  >
                    <Wand2 className="w-3 h-3" />
                    <span>Convert to Canvas</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(codeStr);
                    setCopiedCodeIdx(blockIdx);
                    setTimeout(() => setCopiedCodeIdx(null), 1500);
                  }}
                  className="inline-flex items-center gap-1 text-[10px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  {copiedCodeIdx === blockIdx ? (
                    <>
                      <Check className="w-3 h-3 text-[var(--teal)]" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
            </div>
            <pre className="!mt-0 !rounded-t-none">
              {highlightedHtml ? (
                <code
                  className={`hljs language-${lang}`}
                  dangerouslySetInnerHTML={{ __html: highlightedHtml }}
                />
              ) : (
                <code>{codeStr}</code>
              )}
            </pre>
          </div>,
        );
        continue;
      }

      // Horizontal rule
      if (/^\s*(?:---+|___+|\*\*\*+)\s*$/.test(line)) {
        elements.push(<hr key={`hr-${i}`} className="my-5 border-[var(--border)]" />);
        i += 1;
        continue;
      }

      // Headings #..######
      const headingMatch = /^\s*(#{1,6})\s+(.+?)\s*$/.exec(line);
      if (headingMatch) {
        const level = headingMatch[1].length;
        const contentNodes = renderInline(headingMatch[2], `h-${i}`);
        if (level === 1) elements.push(<h1 key={`h-${i}`}>{contentNodes}</h1>);
        else if (level === 2) elements.push(<h2 key={`h-${i}`}>{contentNodes}</h2>);
        else if (level === 3) elements.push(<h3 key={`h-${i}`}>{contentNodes}</h3>);
        else if (level === 4)
          elements.push(
            <h4 key={`h-${i}`} className="text-base font-semibold mt-4 mb-1.5 text-[var(--text-primary)]">
              {contentNodes}
            </h4>,
          );
        else
          elements.push(
            <h5 key={`h-${i}`} className="text-sm font-semibold mt-3 mb-1 text-[var(--text-primary)]">
              {contentNodes}
            </h5>,
          );
        i += 1;
        continue;
      }

      // Callout or Blockquote (> ...)
      if (/^\s*>\s?/.test(line)) {
        const quoteLines: string[] = [];
        const startIdx = i;
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
          quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
          i += 1;
        }
        const calloutMatch = /^\[!(NOTE|TIP|WARNING|IMPORTANT)\](?:\s+(.*))?$/i.exec(
          quoteLines[0] ?? '',
        );
        if (calloutMatch) {
          const kind = calloutMatch[1].toUpperCase() as 'NOTE' | 'TIP' | 'WARNING' | 'IMPORTANT';
          const title =
            calloutMatch[2]?.trim() ||
            (kind === 'TIP'
              ? 'Tip'
              : kind === 'WARNING'
                ? 'Warning'
                : kind === 'IMPORTANT'
                  ? 'Important'
                  : 'Note');
          const bodyLines = quoteLines.slice(1);
          const styleMap = {
            NOTE: {
              border: 'border-[var(--accent)]',
              bg: 'bg-[var(--accent-soft)]',
              text: 'text-[var(--accent-hover)]',
              Icon: Info,
            },
            TIP: {
              border: 'border-[var(--teal)]',
              bg: 'bg-[var(--teal-soft)]',
              text: 'text-[var(--teal)]',
              Icon: Lightbulb,
            },
            WARNING: {
              border: 'border-[var(--amber)]',
              bg: 'bg-[var(--amber-soft)]',
              text: 'text-[var(--amber)]',
              Icon: AlertTriangle,
            },
            IMPORTANT: {
              border: 'border-purple-500',
              bg: 'bg-purple-500/15',
              text: 'text-purple-400',
              Icon: Sparkles,
            },
          }[kind];
          const IconComp = styleMap.Icon;

          elements.push(
            <div
              key={`callout-${startIdx}`}
              className={`my-3 rounded-lg border-l-4 ${styleMap.border} ${styleMap.bg} px-3.5 py-2.5`}
            >
              <div className={`flex items-center gap-1.5 text-xs font-semibold mb-1 ${styleMap.text}`}>
                <IconComp className="w-3.5 h-3.5 shrink-0" />
                <span>{title}</span>
              </div>
              <div className="space-y-1 text-sm text-[var(--text-secondary)]">
                {bodyLines.map((bl, bi) => (
                  <p key={bi} className="!my-0.5">
                    {renderInline(bl, `co-${startIdx}-${bi}`)}
                  </p>
                ))}
              </div>
            </div>,
          );
        } else {
          elements.push(
            <blockquote key={`bq-${startIdx}`}>
              {quoteLines.map((ql, qi) => (
                <p key={qi} className="!my-0.5">
                  {renderInline(ql, `bq-${startIdx}-${qi}`)}
                </p>
              ))}
            </blockquote>,
          );
        }
        continue;
      }

      // Markdown Table
      if (
        line.trim().startsWith('|') &&
        i + 1 < lines.length &&
        /^\s*\|?(?:\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?\s*$/.test(lines[i + 1])
      ) {
        const startIdx = i;
        const parseRow = (row: string) =>
          row
            .trim()
            .replace(/^\|/, '')
            .replace(/\|$/, '')
            .split('|')
            .map((cell) => cell.trim());

        const headers = parseRow(lines[i]);
        const aligns = parseRow(lines[i + 1]).map((sep) => {
          if (sep.startsWith(':') && sep.endsWith(':')) return 'center';
          if (sep.endsWith(':')) return 'right';
          return 'left';
        });
        i += 2;
        const rows: string[][] = [];
        while (i < lines.length && lines[i].trim().startsWith('|')) {
          rows.push(parseRow(lines[i]));
          i += 1;
        }

        elements.push(
          <div key={`tbl-${startIdx}`} className="overflow-x-auto my-3">
            <table>
              <thead>
                <tr>
                  {headers.map((h, hi) => (
                    <th key={hi} style={{ textAlign: aligns[hi] as 'left' | 'center' | 'right' }}>
                      {renderInline(h, `th-${startIdx}-${hi}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, ri) => (
                  <tr key={ri}>
                    {headers.map((_, ci) => (
                      <td
                        key={ci}
                        style={{ textAlign: aligns[ci] as 'left' | 'center' | 'right' }}
                      >
                        {renderInline(row[ci] ?? '', `td-${startIdx}-${ri}-${ci}`)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>,
        );
        continue;
      }

      // Task list or Bullet list
      if (/^\s*[-*]\s+/.test(line)) {
        const startIdx = i;
        const items: Array<{
          lineIdx: number;
          indent: number;
          isTask: boolean;
          checked: boolean;
          text: string;
        }> = [];
        while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
          const cur = lines[i];
          const indentMatch = /^(\s*)/.exec(cur);
          const indent = indentMatch ? Math.floor(indentMatch[1].length / 2) : 0;
          const taskMatch = /^\s*[-*]\s+\[([ xX])\]\s+(.*)$/.exec(cur);
          if (taskMatch) {
            items.push({
              lineIdx: i,
              indent,
              isTask: true,
              checked: taskMatch[1].toLowerCase() === 'x',
              text: taskMatch[2],
            });
          } else {
            items.push({
              lineIdx: i,
              indent,
              isTask: false,
              checked: false,
              text: cur.replace(/^\s*[-*]\s+/, ''),
            });
          }
          i += 1;
        }

        const hasTasks = items.some((it) => it.isTask);
        elements.push(
          <ul
            key={`ul-${startIdx}`}
            className={hasTasks ? 'list-none !pl-1 space-y-1.5' : undefined}
          >
            {items.map((item) => (
              <li
                key={item.lineIdx}
                style={{ marginLeft: item.indent > 0 ? `${item.indent * 16}px` : undefined }}
                className={item.isTask ? 'flex items-start gap-2' : undefined}
              >
                {item.isTask ? (
                  <>
                    <button
                      type="button"
                      onClick={() => toggleTaskAtLine(item.lineIdx)}
                      aria-label={item.checked ? 'Mark task incomplete' : 'Mark task complete'}
                      className="mt-1 shrink-0 text-[var(--accent)] hover:scale-110 transition-transform cursor-pointer"
                    >
                      {item.checked ? (
                        <CheckSquare className="w-4 h-4 text-[var(--teal)]" />
                      ) : (
                        <Square className="w-4 h-4 text-[var(--text-muted)]" />
                      )}
                    </button>
                    <span className={item.checked ? 'line-through opacity-60' : undefined}>
                      {renderInline(item.text, `li-${item.lineIdx}`)}
                    </span>
                  </>
                ) : (
                  renderInline(item.text, `li-${item.lineIdx}`)
                )}
              </li>
            ))}
          </ul>,
        );
        continue;
      }

      // Ordered list
      if (/^\s*\d+\.\s+/.test(line)) {
        const startIdx = i;
        const items: Array<{ lineIdx: number; text: string }> = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          items.push({
            lineIdx: i,
            text: lines[i].replace(/^\s*\d+\.\s+/, ''),
          });
          i += 1;
        }
        elements.push(
          <ol key={`ol-${startIdx}`}>
            {items.map((item) => (
              <li key={item.lineIdx}>{renderInline(item.text, `ol-${item.lineIdx}`)}</li>
            ))}
          </ol>,
        );
        continue;
      }

      // Paragraph (collect consecutive plain lines)
      const paraStart = i;
      const paraLines: string[] = [];
      while (
        i < lines.length &&
        lines[i].trim() !== '' &&
        !/^\s*(#{1,6}\s|```|>\s?|[-*]\s+|\d+\.\s+|!\[\[[^[\]]+\]\]\s*$|(?:---+|___+|\*\*\*+)\s*$)/.test(
          lines[i],
        )
      ) {
        paraLines.push(lines[i]);
        i += 1;
      }
      elements.push(
        <p key={`p-${paraStart}`}>
          {renderInline(paraLines.join(' '), `p-${paraStart}`)}
        </p>,
      );
    }

    return elements;
  };

  if (!note) {
    return (
      <div className="h-full flex items-center justify-center bg-[var(--bg-app)] text-sm text-[var(--text-muted)]">
        Select a note to view.
      </div>
    );
  }

  const formattedUpdatedAt = new Date(note.updatedAt).toLocaleString('en-US', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

  const showEditorPane = viewMode === 'edit' || viewMode === 'split';
  const showPreviewPane = viewMode === 'preview' || viewMode === 'split';
  const frontmatter = parseYamlFrontmatter(note.content);

  const handleUpdateFrontmatter = (nextEntries: FrontmatterEntry[]) => {
    updateNoteContent(note.id, serializeYamlFrontmatter(nextEntries, frontmatter.body));
  };

  return (
    <div
      ref={containerRef}
      className="h-full flex flex-col bg-[var(--bg-app)] text-[var(--text-primary)] min-w-0"
    >
      {/* Header */}
      <div className="px-5 py-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex-1 min-w-[200px]">
          <input
            type="text"
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                commitTitle();
                e.currentTarget.blur();
              }
            }}
            aria-label="Note title"
            className="w-full bg-transparent text-base font-semibold text-[var(--text-primary)] outline-none border-b border-transparent focus:border-[var(--accent)] pb-0.5 transition-colors"
          />
          <div className="flex flex-wrap items-center gap-1.5 mt-1">
            <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)] mr-1">
              <Clock className="w-3 h-3" />
              {formattedUpdatedAt}
            </span>
            {tags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setActiveTagFilter(tag)}
                className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-medium bg-[var(--amber-soft)] text-[var(--amber)] hover:brightness-110 cursor-pointer"
              >
                <Hash className="w-2.5 h-2.5" />
                {tag}
              </button>
            ))}
          </div>
        </div>

        {/* Segmented View Mode Toggle */}
        <div className="inline-flex items-center p-0.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border)] shrink-0">
          {(
            [
              { id: 'edit', label: 'Edit', Icon: Edit3 },
              { id: 'split', label: 'Split', Icon: Columns2 },
              { id: 'preview', label: 'Read', Icon: Eye },
            ] as const
          ).map(({ id, label, Icon }) => {
            const active = viewMode === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setViewMode(id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* YAML Frontmatter Properties Bar */}
      {(frontmatter.entries.length > 0 || addingProp) && (
        <div className="px-5 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/50 flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mr-1">
            <Tag className="w-3 h-3" />
            Properties
          </span>
          {frontmatter.entries.map((entry, idx) => (
            <div
              key={`${entry.key}-${idx}`}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border-subtle)]"
            >
              <span className="text-[11px] font-medium text-[var(--text-muted)]">
                {entry.key}:
              </span>
              <input
                type="text"
                value={entry.value}
                onChange={(e) => {
                  const next = [...frontmatter.entries];
                  next[idx] = { ...entry, value: e.target.value };
                  handleUpdateFrontmatter(next);
                }}
                className="w-20 bg-transparent text-[11px] text-[var(--text-primary)] outline-none focus:text-[var(--accent-hover)]"
              />
            </div>
          ))}
          {addingProp ? (
            <div className="inline-flex items-center gap-1">
              <input
                autoFocus
                type="text"
                value={newPropKey}
                onChange={(e) => setNewPropKey(e.target.value)}
                placeholder="key"
                className="w-16 px-1.5 py-0.5 rounded bg-[var(--bg-app)] border border-[var(--border)] text-[11px] outline-none"
              />
              <input
                type="text"
                value={newPropVal}
                onChange={(e) => setNewPropVal(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newPropKey.trim()) {
                    handleUpdateFrontmatter([
                      ...frontmatter.entries,
                      { key: newPropKey.trim(), value: newPropVal.trim() || 'Value' },
                    ]);
                    setNewPropKey('');
                    setNewPropVal('');
                    setAddingProp(false);
                  } else if (e.key === 'Escape') {
                    setAddingProp(false);
                  }
                }}
                placeholder="value"
                className="w-20 px-1.5 py-0.5 rounded bg-[var(--bg-app)] border border-[var(--border)] text-[11px] outline-none"
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setAddingProp(true)}
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[10px] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>Property</span>
            </button>
          )}
        </div>
      )}

      {/* Formatting Toolbar */}
      {showEditorPane && (
        <div className="px-4 py-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 flex flex-wrap items-center gap-1">
          {(
            [
              { id: 'h1', label: '', title: 'Heading 1', Icon: Heading1 },
              { id: 'h2', label: '', title: 'Heading 2', Icon: Heading2 },
              { id: 'bold', label: '', title: 'Bold', Icon: Bold },
              { id: 'italic', label: '', title: 'Italic', Icon: Italic },
              { id: 'code', label: '', title: 'Inline Code', Icon: Code },
              { id: 'codeblock', label: 'Code', title: 'Code Block', Icon: Code2 },
              { id: 'task', label: 'Task', title: 'Task List (- [ ])', Icon: CheckSquare },
              { id: 'callout', label: 'Callout', title: 'Callout (> [!TIP])', Icon: Lightbulb },
              { id: 'table', label: 'Table', title: 'Markdown Table', Icon: Table },
            ] as const
          ).map(({ id, label, title, Icon }) => (
            <button
              key={id}
              type="button"
              title={title}
              onClick={() => applySnippet(id)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors shrink-0 cursor-pointer"
            >
              <Icon className="w-3.5 h-3.5" />
              {label && <span>{label}</span>}
            </button>
          ))}

          <div className="h-4 w-px bg-[var(--border)] mx-1 shrink-0" />

          <button
            type="button"
            title="Insert WikiLink ([[...]])"
            onClick={() => applySnippet('wikilink')}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-[var(--accent-soft)] text-[var(--accent-hover)] hover:bg-[var(--accent)] hover:text-white transition-colors shrink-0 cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
            <span>[[Link]]</span>
          </button>

          <button
            type="button"
            title="Embed Live Canvas (![[Canvas]])"
            onClick={() => applySnippet('embed')}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-[var(--teal-soft)] text-[var(--teal)] hover:bg-[var(--teal)] hover:text-white transition-colors shrink-0 cursor-pointer"
          >
            <LayoutDashboard className="w-3.5 h-3.5" />
            <span>![[Canvas]]</span>
          </button>

          <div className="relative ml-auto">
            <button
              type="button"
              onClick={() => setTemplateMenuOpen((v) => !v)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Template</span>
            </button>
            {templateMenuOpen && (
              <div
                onMouseLeave={() => setTemplateMenuOpen(false)}
                className="absolute right-0 top-full mt-1 w-48 rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] shadow-[var(--shadow-lg)] p-1 z-30"
              >
                {NOTE_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => {
                      updateNoteContent(note.id, tpl.buildContent(note.title));
                      setTemplateMenuOpen(false);
                      showToast(`Applied "${tpl.title}" template`);
                    }}
                    className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-[var(--text-primary)] hover:bg-[var(--bg-hover)] cursor-pointer"
                  >
                    {tpl.title}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main Editor + Preview Split Area */}
      <div
        className={`flex-1 min-h-0 flex ${
          viewMode === 'split' && isNarrow ? 'flex-col' : 'flex-row'
        } overflow-hidden`}
      >
        {showEditorPane && (
          <div
            className={`relative flex-1 min-h-0 min-w-0 flex flex-col ${
              showPreviewPane
                ? isNarrow
                  ? 'border-b border-[var(--border)]'
                  : 'border-r border-[var(--border)]'
                : ''
            }`}
          >
            <textarea
              ref={textareaRef}
              value={note.content}
              onChange={(e) => {
                const nextVal = e.target.value;
                const cursor = e.target.selectionStart;
                updateNoteContent(note.id, nextVal);
                detectAutocomplete(nextVal, cursor);
              }}
              onClick={(e) => {
                detectAutocomplete(e.currentTarget.value, e.currentTarget.selectionStart);
              }}
              onKeyUp={(e) => {
                if (['ArrowUp', 'ArrowDown', 'Enter', 'Escape'].includes(e.key)) return;
                detectAutocomplete(e.currentTarget.value, e.currentTarget.selectionStart);
              }}
              onKeyDown={handleTextareaKeyDown}
              spellCheck={false}
              placeholder="Write your Markdown note... Use [[WikiLink]] or ![[Canvas]] to connect items."
              className="w-full h-full flex-1 resize-none bg-[var(--bg-app)] text-[var(--text-primary)] font-mono-code text-[13px] leading-6 p-6 outline-none"
            />

            {/* Live [[WikiLink]] / ![[Canvas]] Autocomplete Popup */}
            {autocomplete && (
              <div
                style={{ top: autocomplete.top, left: autocomplete.left }}
                className="absolute z-40 w-64 max-h-56 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--bg-surface)] shadow-[var(--shadow-lg)] p-1.5"
              >
                <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)] border-b border-[var(--border-subtle)] mb-1">
                  {autocomplete.isEmbed ? 'Embed Canvas or Note (![[...]])' : 'Link Note or Canvas ([[...]])'}
                </div>
                {autocompleteItems.length === 0 ? (
                  <div className="px-2 py-2 text-xs text-[var(--text-muted)]">
                    No matching items. Keep typing.
                  </div>
                ) : (
                  autocompleteItems.map((item, idx) => (
                    <button
                      key={`${item.kind}-${item.id}`}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        insertAutocompleteItem(item);
                      }}
                      onMouseEnter={() => setAcIndex(idx)}
                      className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-left text-xs transition-colors cursor-pointer ${
                        idx === acIndex
                          ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      {item.kind === 'canvas' ? (
                        <LayoutDashboard className="w-3.5 h-3.5 text-[var(--teal)] shrink-0" />
                      ) : (
                        <FileText className="w-3.5 h-3.5 text-[var(--accent)] shrink-0" />
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="truncate font-medium">{item.title}</div>
                        <div className="text-[10px] text-[var(--text-muted)]">{item.subtitle}</div>
                      </div>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        )}

        {showPreviewPane && (
          <div className="flex-1 min-h-0 min-w-0 overflow-y-auto bg-[var(--bg-surface)]/30 px-8 py-6">
            <div className="md-prose max-w-3xl mx-auto">
              {renderMarkdownBlocks(note.content)}
            </div>
          </div>
        )}
      </div>

      {/* Connections Panel: Backlinks, Unlinked Mentions & Outgoing/Broken Links */}
      <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs shrink-0">
        <div className="px-4 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setConnTab('backlinks');
                setConnExpanded(true);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                connTab === 'backlinks' && connExpanded
                  ? 'bg-[var(--teal-soft)] text-[var(--teal)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              <Link2 className="w-3.5 h-3.5 text-[var(--teal)]" />
              Backlinks ({backlinks.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setConnTab('mentions');
                setConnExpanded(true);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                connTab === 'mentions' && connExpanded
                  ? 'bg-amber-500/15 text-amber-300'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              Unlinked ({unlinkedMentions.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setConnTab('outgoing');
                setConnExpanded(true);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                connTab === 'outgoing' && connExpanded
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-hover)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              <ArrowUpRight className="w-3.5 h-3.5 text-[var(--accent)]" />
              Outgoing ({outgoingItems.length})
              {outgoingItems.some((o) => !o.exists) && (
                <span className="h-1.5 w-1.5 rounded-full bg-rose-400" title="Contains unresolved links" />
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setConnExpanded((v) => !v)}
            className="text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)] px-2 py-0.5 rounded hover:bg-[var(--bg-hover)] cursor-pointer"
          >
            {connExpanded ? 'Hide' : 'Expand'}
          </button>
        </div>

        {connExpanded && (
          <div className="max-h-44 overflow-y-auto border-t border-[var(--border-subtle)] px-4 py-2.5 space-y-1.5 bg-[var(--bg-app)]/40">
            {connTab === 'backlinks' && (
              backlinks.length === 0 ? (
                <p className="text-[11px] text-[var(--text-muted)]">
                  No notes or canvases link to &ldquo;{note.title}&rdquo; yet.
                </p>
              ) : (
                backlinks.map((bl, idx) => (
                  <button
                    key={`bl-${bl.sourceType}-${bl.sourceId}-${idx}`}
                    type="button"
                    onClick={() => {
                      if (bl.sourceType === 'note') onOpenNote(bl.sourceId);
                      else onOpenCanvas(bl.sourceId);
                    }}
                    className="w-full text-left flex flex-col gap-0.5 rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1.5 hover:border-[var(--accent)] transition cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)] text-[11px]">
                        {bl.sourceType === 'note' ? (
                          <FileText className="w-3 h-3 text-[var(--accent)]" />
                        ) : (
                          <LayoutDashboard className="w-3 h-3 text-[var(--teal)]" />
                        )}
                        {bl.sourceTitle}
                      </span>
                      <span className="text-[10px] font-mono text-[var(--text-muted)]">
                        {bl.linkKind}
                        {bl.line ? ` · L${bl.line}` : ''}
                      </span>
                    </div>
                    {bl.snippet && (
                      <p className="text-[10px] text-[var(--text-secondary)] truncate">{bl.snippet}</p>
                    )}
                  </button>
                ))
              )
            )}

            {connTab === 'mentions' && (
              unlinkedMentions.length === 0 ? (
                <p className="text-[11px] text-[var(--text-muted)]">
                  No unlinked plain-text mentions found for &ldquo;{note.title}&rdquo;.
                </p>
              ) : (
                unlinkedMentions.map((m, idx) => (
                  <div
                    key={`um-${m.sourceId}-${m.line}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg-surface)] px-2.5 py-1.5"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenNote(m.sourceId)}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-primary)]">
                        <FileText className="w-3 h-3 text-amber-400 shrink-0" />
                        <span className="truncate">{m.sourceTitle}</span>
                        <span className="text-[10px] font-mono text-[var(--text-muted)]">L{m.line}</span>
                      </div>
                      <p className="text-[10px] text-[var(--text-secondary)] truncate">{m.snippet}</p>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleLinkMention(m.sourceId, m.line)}
                      className="shrink-0 rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-1 text-[10px] font-semibold text-amber-300 hover:bg-amber-500/25 cursor-pointer"
                    >
                      Link
                    </button>
                  </div>
                ))
              )
            )}

            {connTab === 'outgoing' && (
              outgoingItems.length === 0 ? (
                <p className="text-[11px] text-[var(--text-muted)]">
                  No outgoing wikilinks or embeds in this note.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {outgoingItems.map((item, idx) => (
                    <button
                      key={`out-${item.kind}-${item.targetTitle}-${idx}`}
                      type="button"
                      onClick={() => {
                        if (item.exists && item.targetId) {
                          if (item.targetType === 'canvas') onOpenCanvas(item.targetId);
                          else onOpenNote(item.targetId);
                        } else {
                          handleOpenWikiLink(item.targetTitle);
                        }
                      }}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] border cursor-pointer ${
                        item.exists
                          ? item.kind === 'embed'
                            ? 'border-[var(--teal)]/30 bg-[var(--teal-soft)] text-[var(--teal)]'
                            : 'border-[var(--accent)]/30 bg-[var(--accent-soft)] text-[var(--accent-hover)]'
                          : 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                      }`}
                    >
                      <span>{item.kind === 'embed' ? `![[${item.targetTitle}]]` : `[[${item.targetTitle}]]`}</span>
                      {!item.exists && <span className="text-[9px] uppercase font-semibold">Create</span>}
                    </button>
                  ))}
                </div>
              )
            )}
          </div>
        )}
      </div>
    </div>
  );
};
