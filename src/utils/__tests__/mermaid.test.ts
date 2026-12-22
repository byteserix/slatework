import { describe, expect, it } from 'vitest';
import { exportCanvasToMermaid, parseMermaidToCanvasElements } from '../mermaid';
import { CanvasDocument } from '../../types';

describe('Mermaid import/export', () => {
  it('parses subgraphs as frames, chained edges, and & multi-node edges', () => {
    const src = `flowchart LR
      subgraph Backend["Core Backend"]
        A[Client] --> B[Gateway] --> C[API]
        C & D[Worker] --> E[(Postgres)]
      end
      A -.-> F((Metrics))`;
    const elements = parseMermaidToCanvasElements(src);

    const frames = elements.filter((e) => e.type === 'frame');
    expect(frames.length).toBe(1);
    expect(frames[0].text).toBe('Core Backend');

    const connectors = elements.filter((e) => e.type === 'connector');
    expect(connectors.length).toBeGreaterThanOrEqual(5);
    expect(connectors.some((c) => c.strokeDash === 'dashed')).toBe(true);
  });

  it('parses sequenceDiagram into participant nodes and labeled messages', () => {
    const src = `sequenceDiagram
      participant Web
      participant API
      Web->>API: POST /login
      API-->>Web: 200 JWT`;
    const elements = parseMermaidToCanvasElements(src);
    const nodes = elements.filter((e) => e.type !== 'connector');
    const connectors = elements.filter((e) => e.type === 'connector');

    expect(nodes.map((n) => n.text)).toEqual(expect.arrayContaining(['Web', 'API']));
    expect(connectors.some((c) => c.text.includes('POST /login'))).toBe(true);
    expect(connectors.some((c) => c.text.includes('200 JWT'))).toBe(true);
  });

  it('parses erDiagram into uml-class cards and cardinality connectors', () => {
    const src = `erDiagram
      USERS ||--o{ ORDERS : places
      USERS {
        uuid id
        string email
      }`;
    const elements = parseMermaidToCanvasElements(src);
    const entities = elements.filter((e) => e.type === 'uml-class');
    const links = elements.filter((e) => e.type === 'connector');

    expect(entities.length).toBeGreaterThanOrEqual(2);
    expect(entities.some((e) => e.text === 'USERS' && (e.subtext || '').includes('email'))).toBe(true);
    expect(links.length).toBe(1);
  });

  it('round-trips frames and connectors cleanly through exportCanvasToMermaid', () => {
    const parsed = parseMermaidToCanvasElements(`flowchart LR
      subgraph Tier1["Edge"]
        A[Browser] --> B[CDN]
      end
      B ==> C[(Origin)]`);

    const canvas: CanvasDocument = {
      id: 'c-rt',
      title: 'RoundTrip',
      folderId: null,
      elements: parsed,
      background: 'transparent',
      gridType: 'dots',
      gridSize: 20,
      snapToGrid: true,
      defaultRenderStyle: 'crisp',
      viewport: { x: 0, y: 0, zoom: 1 },
      updatedAt: 1,
    };

    const exported = exportCanvasToMermaid(canvas);
    expect(exported).toContain('flowchart');
    expect(exported).toContain('subgraph');
    expect(exported).toContain('end');
    expect(exported).toContain('Edge');

    const reparsed = parseMermaidToCanvasElements(exported);
    expect(reparsed.filter((e) => e.type === 'frame').length).toBe(1);
    expect(reparsed.filter((e) => e.type === 'connector').length).toBeGreaterThanOrEqual(2);
  });
});
