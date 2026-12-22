import { describe, expect, it } from 'vitest';
import {
  buildSpatialGrid,
  cullElementsForViewport,
  hitTestWithSpatialGrid,
} from '../spatial';
import { buildKnowledgeGraph, getBacklinksForNote, filterKnowledgeGraph } from '../links';
import { CanvasDocument, CanvasElement, NoteDocument } from '../../types';

function makeLargeDiagram(cols = 40, rows = 25): CanvasElement[] {
  const els: CanvasElement[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      els.push({
        id: `n-${r}-${c}`,
        type: 'rect',
        x: c * 220,
        y: r * 130,
        width: 160,
        height: 70,
        text: `Node ${r}-${c}`,
        renderStyle: 'crisp',
        roughness: 0,
        seed: r * 31 + c,
        strokeColor: '#818cf8',
        fillColor: 'rgba(129, 140, 248, 0.14)',
        fillStyle: 'solid',
        strokeWidth: 2,
        strokeDash: 'solid',
        opacity: 1,
        fontFamily: 'sans',
        fontSize: 13,
        textAlign: 'center',
      });
    }
  }
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols; c++) {
      els.push({
        id: `c-${r}-${c}`,
        type: 'connector',
        x: c * 220 + 80,
        y: r * 130 + 70,
        width: 2,
        height: 60,
        text: '',
        renderStyle: 'crisp',
        roughness: 0,
        seed: r * 100 + c,
        strokeColor: '#64748b',
        fillColor: 'transparent',
        fillStyle: 'none',
        strokeWidth: 1.5,
        strokeDash: 'solid',
        opacity: 1,
        fontFamily: 'mono',
        fontSize: 11,
        textAlign: 'center',
        startBinding: { elementId: `n-${r}-${c}`, port: 'bottom' },
        endBinding: { elementId: `n-${r + 1}-${c}`, port: 'top' },
      });
    }
  }
  return els;
}

describe('Large diagram & document performance', () => {
  it('culls a 1,960-element diagram down to viewport subset in < 50ms', () => {
    const elements = makeLargeDiagram(40, 25); // 1,000 nodes + 960 connectors
    expect(elements.length).toBe(1960);

    const t0 = performance.now();
    const result = cullElementsForViewport(
      elements,
      { x: 0, y: 0, zoom: 1 },
      { width: 1440, height: 900 },
      [],
      180,
    );
    const elapsed = performance.now() - t0;

    expect(result.totalCount).toBe(1960);
    expect(result.culledCount).toBeGreaterThan(1500);
    expect(result.visibleElements.length).toBeLessThan(260);
    expect(elapsed).toBeLessThan(50);
  });

  it('activates low-detail LOD when zoomed out on large diagrams', () => {
    const elements = makeLargeDiagram(20, 15);
    const res = cullElementsForViewport(
      elements,
      { x: 0, y: 0, zoom: 0.3 },
      { width: 1200, height: 800 },
      [],
    );
    expect(res.isLowDetail).toBe(true);
  });

  it('builds spatial grid and hit-tests accurately in < 50ms', () => {
    const elements = makeLargeDiagram(35, 30); // 1,050 nodes + 1,015 connectors
    const byId = new Map(elements.map((e) => [e.id, e]));

    const t0 = performance.now();
    const grid = buildSpatialGrid(elements, byId, 380);
    const hit = hitTestWithSpatialGrid(grid, byId, elements, { x: 10 * 220 + 60, y: 5 * 130 + 30 });
    const elapsed = performance.now() - t0;

    expect(hit?.id).toBe('n-5-10');
    expect(elapsed).toBeLessThan(50);
  });

  it('builds & filters a 120-note Knowledge Graph and computes backlinks quickly', () => {
    const notes: NoteDocument[] = Array.from({ length: 120 }, (_, i) => ({
      id: `note-${i}`,
      title: `Topic ${i}`,
      folderId: null,
      content:
        `# Topic ${i}\n\nReferences [[Topic ${(i + 1) % 120}]] and [[Topic ${(i + 7) % 120}]].\n` +
        'Detail paragraph. '.repeat(25) +
        `\n#group-${i % 4}`,
      tags: [`group-${i % 4}`],
      updatedAt: Date.now(),
    }));
    const canvases: CanvasDocument[] = [];

    const t0 = performance.now();
    const graph = buildKnowledgeGraph(notes, canvases, true, false);
    const filtered = filterKnowledgeGraph(graph, {
      selectedTags: ['group-1'],
      hideOrphans: true,
    });
    const backlinks = getBacklinksForNote(notes[0], notes, canvases);
    const elapsed = performance.now() - t0;

    expect(graph.nodes.length).toBeGreaterThan(120);
    expect(filtered.nodes.length).toBeGreaterThan(0);
    expect(filtered.nodes.length).toBeLessThan(graph.nodes.length);
    expect(backlinks.length).toBeGreaterThanOrEqual(2);
    expect(elapsed).toBeLessThan(100);
  });
});
