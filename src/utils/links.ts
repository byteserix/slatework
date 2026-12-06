import { CanvasDocument, GraphEdge, GraphNode, NoteDocument } from '../types';

/**
 * Extracts wiki links (`[[Title]]` or `[[Title|Alias]]`) while excluding embeds (`![[...]]`).
 */
export function extractWikiLinks(content: string): string[] {
  const results = new Set<string>();
  // Strip fenced code blocks and inline code spans so literal examples aren't treated as live links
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
    // Ignore pure markdown headings like `# Title`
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
  snippet: string;
}

/**
 * Finds all notes and canvases that reference the target note.
 */
export function getBacklinksForNote(
  note: NoteDocument,
  notes: NoteDocument[],
  canvases: CanvasDocument[],
): BacklinkItem[] {
  const backlinks: BacklinkItem[] = [];
  const targetLower = note.title.trim().toLowerCase();

  for (const other of notes) {
    if (other.id === note.id) continue;
    const links = extractWikiLinks(other.content).map((l) => l.toLowerCase());
    const embeds = extractEmbeds(other.content).map((e) => e.toLowerCase());
    if (links.includes(targetLower) || embeds.includes(targetLower)) {
      // Find a matching line snippet
      const lines = other.content.split(/\r?\n/);
      const matchedLine =
        lines.find((line) => line.toLowerCase().includes(`[[${targetLower}`)) ||
        lines[0] ||
        '';
      backlinks.push({
        sourceId: other.id,
        sourceTitle: other.title,
        sourceType: 'note',
        snippet: matchedLine.trim().slice(0, 120),
      });
    }
  }

  for (const canvas of canvases) {
    const linkedElements = canvas.elements.filter(
      (el) => el.linkedNoteId === note.id,
    );
    if (linkedElements.length > 0) {
      backlinks.push({
        sourceId: canvas.id,
        sourceTitle: canvas.title,
        sourceType: 'canvas',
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

  const addEdge = (
    source: string,
    target: string,
    kind: GraphEdge['kind'],
  ) => {
    if (source === target) return;
    const key = [source, target, kind].sort().join('|');
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push({
      id: `edge-${edges.length + 1}`,
      source,
      target,
      kind,
    });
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
