import { CanvasDocument, GraphEdge, GraphNode, NoteDocument } from '../types';

/**
 * Extracts wiki links (`[[Title]]` or `[[Title|Alias]]`) while excluding embeds (`![[...]]`).
 */
export function extractWikiLinks(content: string): string[] {
  const results = new Set<string>();
  const cleaned = content
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`[^`\r\n]*`/g, '');
  const regex = /(^|[^!])\[\[([^[\]]+?)\]\]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(cleaned)) !== null) {
    const raw = match[2].split('|')[0].split('#')[0].trim();
    if (raw) results.add(raw);
  }
  return Array.from(results);
}

/**
 * Extracts inline embeds (`![[Name]]` or `![[Name|Size]]`).
 */
export function extractEmbeds(content: string): string[] {
  const results = new Set<string>();
  const cleaned = content
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`[^`\r\n]*`/g, '');
  const regex = /!\[\[([^[\]]+?)\]\]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(cleaned)) !== null) {
    const raw = match[1].split('|')[0].split('#')[0].trim();
    if (raw) results.add(raw);
  }
  return Array.from(results);
}

/**
 * Extracts inline tags (including Turkish Unicode characters), ignoring markdown headings and code blocks.
 */
export function extractTags(content: string): string[] {
  const results = new Set<string>();
  const cleaned = content.replace(/```[\s\S]*?```/g, '').replace(/`[^`]*`/g, '');
  const lines = cleaned.split(/\r?\n/);
  const tagRegex = /(?:^|\s)#([\p{L}\p{N}_-]+)(?=\s|$|[.,;:!?)\]])/gu;

  for (const line of lines) {
    if (/^\s{0,3}#{1,6}\s/.test(line)) continue;
    let match: RegExpExecArray | null;
    tagRegex.lastIndex = 0;
    while ((match = tagRegex.exec(line)) !== null) {
      const tag = match[1].toLowerCase();
      if (tag && !/^\d+$/.test(tag)) {
        results.add(tag);
      }
    }
  }
  return Array.from(results);
}

/**
 * Extracts markdown headings for Document Outline navigation.
 */
export function extractHeadings(
  content: string,
): Array<{ level: number; text: string; line: number }> {
  const headings: Array<{ level: number; text: string; line: number }> = [];
  const lines = content.split(/\r?\n/);
  let inCodeFence = false;

  lines.forEach((line, idx) => {
    if (/^\s*```/.test(line)) {
      inCodeFence = !inCodeFence;
      return;
    }
    if (inCodeFence) return;
    const match = /^\s*(#{1,6})\s+(.+?)\s*$/.exec(line);
    if (match) {
      headings.push({
        level: match[1].length,
        text: match[2].replace(/[*_`~]/g, ''),
        line: idx + 1,
      });
    }
  });
  return headings;
}

export interface BacklinkItem {
  sourceId: string;
  sourceTitle: string;
  sourceType: 'note' | 'canvas';
  linkKind: 'wikilink' | 'embed' | 'canvas-link';
  line?: number;
  matchCount: number;
  snippet: string;
}

export interface UnlinkedMentionItem {
  sourceId: string;
  sourceTitle: string;
  line: number;
  snippet: string;
}

export interface OutgoingLinkItem {
  targetTitle: string;
  kind: 'wikilink' | 'embed';
  exists: boolean;
  targetType?: 'note' | 'canvas';
  targetId?: string;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Finds all notes and canvases that explicitly reference the target note.
 */
export function getBacklinksForNote(
  note: NoteDocument,
  notes: NoteDocument[],
  canvases: CanvasDocument[],
): BacklinkItem[] {
  const backlinks: BacklinkItem[] = [];
  const targetLower = note.title.trim().toLowerCase();
  if (!targetLower) return backlinks;

  for (const other of notes) {
    if (other.id === note.id) continue;
    const links = extractWikiLinks(other.content).map((l) => l.toLowerCase());
    const embeds = extractEmbeds(other.content).map((e) => e.toLowerCase());
    const hasWiki = links.includes(targetLower);
    const hasEmbed = embeds.includes(targetLower);
    if (hasWiki || hasEmbed) {
      const lines = other.content.split(/\r?\n/);
      let matchCount = 0;
      let firstLine = 1;
      let snippet = '';
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].toLowerCase().includes(`[[${targetLower}`)) {
          matchCount++;
          if (!snippet) {
            firstLine = i + 1;
            snippet = lines[i].trim().slice(0, 140);
          }
        }
      }
      backlinks.push({
        sourceId: other.id,
        sourceTitle: other.title,
        sourceType: 'note',
        linkKind: hasEmbed && !hasWiki ? 'embed' : 'wikilink',
        line: firstLine,
        matchCount: Math.max(1, matchCount),
        snippet: snippet || (lines[0] || '').trim().slice(0, 140),
      });
    }
  }

  for (const canvas of canvases) {
    const linkedElements = canvas.elements.filter((el) => el.linkedNoteId === note.id);
    if (linkedElements.length > 0) {
      backlinks.push({
        sourceId: canvas.id,
        sourceTitle: canvas.title,
        sourceType: 'canvas',
        linkKind: 'canvas-link',
        matchCount: linkedElements.length,
        snippet: `${linkedElements.length} linked item(s) (${linkedElements
          .map((e) => e.text || e.type)
          .slice(0, 2)
          .join(', ')})`,
      });
    }
  }

  return backlinks;
}

/**
 * Finds unlinked plain-text mentions of a note's title across other notes (outside code fences and [[...]]).
 */
export function getUnlinkedMentionsForNote(
  note: NoteDocument,
  notes: NoteDocument[],
): UnlinkedMentionItem[] {
  const title = note.title.trim();
  if (title.length < 3) return [];
  const re = new RegExp(`\\b${escapeRegExp(title)}\\b`, 'i');
  const results: UnlinkedMentionItem[] = [];

  for (const other of notes) {
    if (other.id === note.id) continue;
    const lines = other.content.split(/\r?\n/);
    let inFence = false;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (/^\s*```/.test(line)) {
        inFence = !inFence;
        continue;
      }
      if (inFence) continue;
      // Strip existing wikilinks and inline code before searching
      const stripped = line.replace(/!?\[\[[^\]]+\]\]/g, '').replace(/`[^`]*`/g, '');
      if (re.test(stripped)) {
        results.push({
          sourceId: other.id,
          sourceTitle: other.title,
          line: i + 1,
          snippet: line.trim().slice(0, 140),
        });
        if (results.length >= 60) return results;
      }
    }
  }
  return results;
}

/**
 * Converts one plain-text mention on the given 1-based line into a [[Title]] wikilink.
 */
export function linkUnlinkedMention(content: string, title: string, lineNumber: number): string {
  const lines = content.split('\n');
  const idx = lineNumber - 1;
  if (idx < 0 || idx >= lines.length) return content;
  const line = lines[idx];
  const re = new RegExp(`\\b(${escapeRegExp(title.trim())})\\b`, 'i');
  // Avoid double-wrapping inside [[...]]
  if (new RegExp(`\\[\\[${escapeRegExp(title.trim())}(?:\\||#|\\]\\])`, 'i').test(line)) {
    return content;
  }
  lines[idx] = line.replace(re, '[[$1]]');
  return lines.join('\n');
}

/**
 * Returns outgoing wikilinks and embeds from a note, flagged with whether targets exist.
 */
export function getOutgoingLinksForNote(
  note: NoteDocument,
  notes: NoteDocument[],
  canvases: CanvasDocument[],
): OutgoingLinkItem[] {
  const noteByTitle = new Map(notes.map((n) => [n.title.trim().toLowerCase(), n]));
  const canvasByTitle = new Map(canvases.map((c) => [c.title.trim().toLowerCase(), c]));
  const items: OutgoingLinkItem[] = [];

  for (const target of extractWikiLinks(note.content)) {
    const matchNote = noteByTitle.get(target.toLowerCase());
    items.push({
      targetTitle: target,
      kind: 'wikilink',
      exists: Boolean(matchNote),
      targetType: matchNote ? 'note' : undefined,
      targetId: matchNote?.id,
    });
  }
  for (const target of extractEmbeds(note.content)) {
    const matchCanvas = canvasByTitle.get(target.toLowerCase());
    const matchNote = noteByTitle.get(target.toLowerCase());
    items.push({
      targetTitle: target,
      kind: 'embed',
      exists: Boolean(matchCanvas || matchNote),
      targetType: matchCanvas ? 'canvas' : matchNote ? 'note' : undefined,
      targetId: matchCanvas?.id ?? matchNote?.id,
    });
  }
  return items;
}

/**
 * Safely rewrites [[OldTitle]], [[OldTitle|Alias]], [[OldTitle#Heading]], and ![[OldTitle]] across notes.
 */
export function rewriteNoteReferences(
  notes: NoteDocument[],
  oldTitle: string,
  newTitle: string,
): { notes: NoteDocument[]; updatedLinks: number } {
  const oldClean = oldTitle.trim();
  const newClean = newTitle.trim();
  if (!oldClean || !newClean || oldClean.toLowerCase() === newClean.toLowerCase()) {
    return { notes, updatedLinks: 0 };
  }

  const re = new RegExp(`(!?\\[\\[)(${escapeRegExp(oldClean)})([|#][^\\]]*)?(\\]\\])`, 'gi');
  let updatedLinks = 0;

  const updated = notes.map((n) => {
    const lines = n.content.split('\n');
    let inFence = false;
    let changed = false;
    const nextLines = lines.map((line) => {
      if (/^\s*```/.test(line)) {
        inFence = !inFence;
        return line;
      }
      if (inFence) return line;
      return line.replace(re, (_, open: string, _match: string, suffix: string | undefined, close: string) => {
        updatedLinks++;
        changed = true;
        return `${open}${newClean}${suffix ?? ''}${close}`;
      });
    });
    if (!changed) return n;
    const nextContent = nextLines.join('\n');
    return {
      ...n,
      content: nextContent,
      tags: extractTags(nextContent),
      updatedAt: Date.now(),
    };
  });

  return { notes: updated, updatedLinks };
}

/**
 * Builds the Knowledge Graph nodes and edges from notes, canvases, and tags.
 */
export function buildKnowledgeGraph(
  notes: NoteDocument[],
  canvases: CanvasDocument[],
  includeTags: boolean,
  includeCanvases: boolean,
): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const nodesMap = new Map<string, GraphNode>();
  const edges: GraphEdge[] = [];
  const edgeKeys = new Set<string>();

  const noteByTitle = new Map<string, NoteDocument>();
  for (const n of notes) {
    noteByTitle.set(n.title.trim().toLowerCase(), n);
    nodesMap.set(`note:${n.id}`, {
      id: `note:${n.id}`,
      refId: n.id,
      kind: 'note',
      label: n.title,
      degree: 0,
    });
  }

  const canvasByTitle = new Map<string, CanvasDocument>();
  if (includeCanvases) {
    for (const c of canvases) {
      canvasByTitle.set(c.title.trim().toLowerCase(), c);
      nodesMap.set(`canvas:${c.id}`, {
        id: `canvas:${c.id}`,
        refId: c.id,
        kind: 'canvas',
        label: c.title,
        degree: 0,
      });
    }
  }

  const addEdge = (source: string, target: string, kind: GraphEdge['kind']) => {
    if (source === target) return;
    const key = [source, target, kind].sort().join('|');
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push({ id: `edge-${edges.length + 1}`, source, target, kind });
    const sNode = nodesMap.get(source);
    const tNode = nodesMap.get(target);
    if (sNode) sNode.degree += 1;
    if (tNode) tNode.degree += 1;
  };

  for (const n of notes) {
    const sourceId = `note:${n.id}`;
    for (const targetTitle of extractWikiLinks(n.content)) {
      const targetNote = noteByTitle.get(targetTitle.toLowerCase());
      if (targetNote) {
        addEdge(sourceId, `note:${targetNote.id}`, 'wikilink');
      }
    }

    if (includeCanvases) {
      for (const embedTitle of extractEmbeds(n.content)) {
        const targetCanvas = canvasByTitle.get(embedTitle.toLowerCase());
        if (targetCanvas) {
          addEdge(sourceId, `canvas:${targetCanvas.id}`, 'embed');
        } else {
          const targetNote = noteByTitle.get(embedTitle.toLowerCase());
          if (targetNote) {
            addEdge(sourceId, `note:${targetNote.id}`, 'embed');
          }
        }
      }
    }

    if (includeTags) {
      const tags = n.tags.length > 0 ? n.tags : extractTags(n.content);
      for (const tag of tags) {
        const tagId = `tag:${tag}`;
        if (!nodesMap.has(tagId)) {
          nodesMap.set(tagId, {
            id: tagId,
            refId: tag,
            kind: 'tag',
            label: `#${tag}`,
            degree: 0,
          });
        }
        addEdge(sourceId, tagId, 'tag');
      }
    }
  }

  if (includeCanvases) {
    for (const c of canvases) {
      const canvasNodeId = `canvas:${c.id}`;
      for (const el of c.elements) {
        if (el.linkedNoteId && nodesMap.has(`note:${el.linkedNoteId}`)) {
          addEdge(canvasNodeId, `note:${el.linkedNoteId}`, 'canvas-link');
        }
      }
    }
  }

  return {
    nodes: Array.from(nodesMap.values()),
    edges,
  };
}

export interface GraphFilterOptions {
  hideOrphans?: boolean;
  includeNotes?: boolean;
  includeCanvases?: boolean;
  includeTags?: boolean;
  selectedTags?: string[];
  focusNodeId?: string | null;
  focusDepth?: 1 | 2;
}

/**
 * Filters a built Knowledge Graph by node kind, orphans, selected tags, and neighborhood hops.
 */
export function filterKnowledgeGraph(
  graph: { nodes: GraphNode[]; edges: GraphEdge[] },
  opts: GraphFilterOptions,
): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const incNotes = opts.includeNotes ?? true;
  const incCanvases = opts.includeCanvases ?? true;
  const incTags = opts.includeTags ?? true;

  let allowed = new Set<string>();
  for (const n of graph.nodes) {
    if (n.kind === 'note' && !incNotes) continue;
    if (n.kind === 'canvas' && !incCanvases) continue;
    if (n.kind === 'tag' && !incTags) continue;
    if (opts.hideOrphans && n.degree === 0) continue;
    allowed.add(n.id);
  }

  // Filter by selected tags (keep matching tag nodes + nodes connected to them)
  if (opts.selectedTags && opts.selectedTags.length > 0) {
    const tagIds = new Set(opts.selectedTags.map((t) => `tag:${t.toLowerCase()}`));
    const tagMatches = new Set<string>();
    for (const id of tagIds) {
      if (allowed.has(id)) tagMatches.add(id);
    }
    for (const e of graph.edges) {
      if (tagIds.has(e.source) && allowed.has(e.target)) tagMatches.add(e.target);
      if (tagIds.has(e.target) && allowed.has(e.source)) tagMatches.add(e.source);
    }
    allowed = tagMatches;
  }

  // Focus neighborhood (1-hop or 2-hop BFS)
  if (opts.focusNodeId && allowed.has(opts.focusNodeId)) {
    const depth = opts.focusDepth ?? 1;
    const adj = new Map<string, string[]>();
    for (const e of graph.edges) {
      if (!allowed.has(e.source) || !allowed.has(e.target)) continue;
      if (!adj.has(e.source)) adj.set(e.source, []);
      if (!adj.has(e.target)) adj.set(e.target, []);
      adj.get(e.source)!.push(e.target);
      adj.get(e.target)!.push(e.source);
    }
    const visited = new Set<string>([opts.focusNodeId]);
    let frontier = [opts.focusNodeId];
    for (let hop = 0; hop < depth; hop++) {
      const next: string[] = [];
      for (const cur of frontier) {
        for (const nb of adj.get(cur) ?? []) {
          if (!visited.has(nb)) {
            visited.add(nb);
            next.push(nb);
          }
        }
      }
      frontier = next;
    }
    allowed = visited;
  }

  const nodes = graph.nodes.filter((n) => allowed.has(n.id));
  const edges = graph.edges.filter((e) => allowed.has(e.source) && allowed.has(e.target));
  return { nodes, edges };
}
