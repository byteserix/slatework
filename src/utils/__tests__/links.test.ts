import { describe, expect, it } from 'vitest';
import {
  buildKnowledgeGraph,
  filterKnowledgeGraph,
  getBacklinksForNote,
  getOutgoingLinksForNote,
  getUnlinkedMentionsForNote,
  linkUnlinkedMention,
  rewriteNoteReferences,
} from '../links';
import { NoteDocument } from '../../types';

const makeNote = (id: string, title: string, content: string, tags: string[] = []): NoteDocument => ({
  id,
  title,
  folderId: null,
  content,
  tags,
  updatedAt: 1000,
});

describe('Markdown backlinks, mentions, rewrite & graph filters', () => {
  it('detects backlinks with linkKind and line number', () => {
    const target = makeNote('n1', 'Slatework Engine', '# Engine');
    const source = makeNote('n2', 'Architecture', 'Line 1\nSee [[Slatework Engine|SW]] for details.');
    const backlinks = getBacklinksForNote(target, [target, source], []);

    expect(backlinks.length).toBe(1);
    expect(backlinks[0].sourceTitle).toBe('Architecture');
    expect(backlinks[0].linkKind).toBe('wikilink');
    expect(backlinks[0].line).toBe(2);
  });

  it('finds unlinked mentions outside code fences and converts one click to wikilink', () => {
    const target = makeNote('n1', 'Knowledge Graph', '# KG');
    const source = makeNote(
      'n2',
      'Overview',
      'We built a Knowledge Graph view.\n```\nKnowledge Graph inside code\n```',
    );
    const mentions = getUnlinkedMentionsForNote(target, [target, source]);
    expect(mentions.length).toBe(1);
    expect(mentions[0].line).toBe(1);

    const linked = linkUnlinkedMention(source.content, target.title, mentions[0].line);
    expect(linked).toContain('[[Knowledge Graph]]');
    expect(linked).toContain('Knowledge Graph inside code');
  });

  it('flags broken outgoing links', () => {
    const n1 = makeNote('n1', 'Index', 'Go to [[Existing]] and [[Missing Note]].');
    const n2 = makeNote('n2', 'Existing', 'Hello');
    const out = getOutgoingLinksForNote(n1, [n1, n2], []);
    expect(out.find((o) => o.targetTitle === 'Existing')?.exists).toBe(true);
    expect(out.find((o) => o.targetTitle === 'Missing Note')?.exists).toBe(false);
  });

  it('rewrites [[OldTitle]] references on rename while skipping fenced code blocks', () => {
    const notes = [
      makeNote('n1', 'Old Name', '# Old'),
      makeNote(
        'n2',
        'Caller',
        'Link [[Old Name]] and [[Old Name|Alias]].\n```\n[[Old Name]]\n```',
      ),
    ];
    const { notes: updated, updatedLinks } = rewriteNoteReferences(notes, 'Old Name', 'New Name');
    expect(updatedLinks).toBe(2);
    expect(updated[1].content).toContain('[[New Name]]');
    expect(updated[1].content).toContain('[[New Name|Alias]]');
    expect(updated[1].content).toContain('```\n[[Old Name]]\n```');
  });

  it('filters knowledge graph by orphans, tags, and 1-hop neighborhood', () => {
    const notes = [
      makeNote('a', 'Hub', 'Links [[B]]', ['core']),
      makeNote('b', 'B', 'Links [[C]]', ['core']),
      makeNote('c', 'C', 'Leaf note', ['extra']),
      makeNote('d', 'Orphan', 'Unconnected', []),
    ];
    const raw = buildKnowledgeGraph(notes, [], true, false);
    const noOrphans = filterKnowledgeGraph(raw, { hideOrphans: true });
    expect(noOrphans.nodes.some((n) => n.label === 'Orphan')).toBe(false);

    const oneHop = filterKnowledgeGraph(raw, {
      focusNodeId: 'note:a',
      focusDepth: 1,
      includeTags: false,
    });
    expect(oneHop.nodes.map((n) => n.id).sort()).toEqual(['note:a', 'note:b']);
  });
});
