import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  applyTextDiffToYText,
  readPayloadFromYDoc,
  syncPayloadToYDoc,
  syncYDocsBidirectional,
} from '../collab';
import { CanvasDocument, CanvasElement, NoteDocument, VaultFolder } from '../../types';

function makeElement(id: string, text: string, x = 0, y = 0): CanvasElement {
  return {
    id,
    type: 'rect',
    x,
    y,
    width: 140,
    height: 70,
    text,
    renderStyle: 'crisp',
    roughness: 0,
    seed: 1,
    strokeColor: '#818cf8',
    fillColor: 'rgba(129, 140, 248, 0.14)',
    fillStyle: 'solid',
    strokeWidth: 2,
    strokeDash: 'solid',
    opacity: 1,
    fontFamily: 'sans',
    fontSize: 13,
    textAlign: 'center',
  };
}

function makeNote(id: string, title: string, content: string): NoteDocument {
  return { id, title, folderId: null, content, tags: [], updatedAt: 1000 };
}

function makeCanvas(id: string, title: string, elements: CanvasElement[]): CanvasDocument {
  return {
    id,
    title,
    folderId: null,
    elements,
    background: 'transparent',
    gridType: 'dots',
    gridSize: 20,
    snapToGrid: true,
    defaultRenderStyle: 'crisp',
    viewport: { x: 0, y: 0, zoom: 1 },
    updatedAt: 1000,
  };
}

describe('Yjs CRDT conflict resolution', () => {
  it('merges concurrent edits to different canvas elements without overwriting', () => {
    const folders: VaultFolder[] = [];
    const baseCanvas = makeCanvas('c1', 'Arch', [
      makeElement('n1', 'API Gateway', 0, 0),
      makeElement('n2', 'Database', 200, 0),
    ]);
    const base = { folders, notes: [makeNote('note1', 'Spec', 'Hello')], canvases: [baseCanvas] };

    const docA = new Y.Doc();
    const docB = new Y.Doc();
    syncPayloadToYDoc(docA, base, 'seed');
    syncYDocsBidirectional(docA, docB);

    // Offline concurrent edits on different elements
    syncPayloadToYDoc(
      docA,
      {
        ...base,
        canvases: [
          makeCanvas('c1', 'Arch', [
            makeElement('n1', 'Edge Gateway v2', 10, 0),
            makeElement('n2', 'Database', 200, 0),
            makeElement('n3', 'Cache (A)', 400, 0),
          ]),
        ],
      },
      'local',
    );

    syncPayloadToYDoc(
      docB,
      {
        ...base,
        canvases: [
          makeCanvas('c1', 'Arch', [
            makeElement('n1', 'API Gateway', 0, 0),
            makeElement('n2', 'PostgreSQL Primary', 220, 40),
            makeElement('n4', 'Queue (B)', 400, 120),
          ]),
        ],
      },
      'local',
    );

    // Reconnect and sync state vectors
    syncYDocsBidirectional(docA, docB);
    const mergedA = readPayloadFromYDoc(docA);
    const mergedB = readPayloadFromYDoc(docB);

    expect(mergedA.canvases[0].elements.map((e) => e.id).sort()).toEqual(
      mergedB.canvases[0].elements.map((e) => e.id).sort(),
    );
    const ids = mergedA.canvases[0].elements.map((e) => e.id);
    expect(ids).toContain('n3');
    expect(ids).toContain('n4');
    // Both peers converge identically
    const n2A = mergedA.canvases[0].elements.find((e) => e.id === 'n2');
    const n2B = mergedB.canvases[0].elements.find((e) => e.id === 'n2');
    expect(n2A?.text).toBe(n2B?.text);
  });

  it('merges concurrent edits inside the same note via Y.Text diffing', () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    const baseText = 'Header\n\nBody paragraph here.\n\nFooter';
    docA.getText('content').insert(0, baseText);
    syncYDocsBidirectional(docA, docB);

    // Peer A edits start, Peer B edits end concurrently while offline
    applyTextDiffToYText(docA.getText('content'), 'Header v2\n\nBody paragraph here.\n\nFooter');
    applyTextDiffToYText(docB.getText('content'), 'Header\n\nBody paragraph here.\n\nFooter v2');

    syncYDocsBidirectional(docA, docB);
    const finalA = docA.getText('content').toString();
    const finalB = docB.getText('content').toString();

    expect(finalA).toBe(finalB);
    expect(finalA).toContain('Header v2');
    expect(finalA).toContain('Footer v2');
  });

  it('handles offline divergence across multiple notes and converges on reconnect', () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    const seed = {
      folders: [],
      notes: [makeNote('n1', 'Shared', 'Line 1\nLine 2')],
      canvases: [],
    };
    syncPayloadToYDoc(docA, seed, 'seed');
    syncYDocsBidirectional(docA, docB);

    syncPayloadToYDoc(
      docA,
      {
        folders: [{ id: 'f1', name: 'Specs', parentId: null }],
        notes: [
          makeNote('n1', 'Shared', 'Line 1\nLine 2'),
          makeNote('nA', 'Note A', 'Created offline on A'),
        ],
        canvases: [],
      },
      'local',
    );
    syncPayloadToYDoc(
      docB,
      {
        folders: [],
        notes: [
          makeNote('n1', 'Shared', 'Line 1\nLine 2'),
          makeNote('nB', 'Note B', 'Created offline on B'),
        ],
        canvases: [],
      },
      'local',
    );

    syncYDocsBidirectional(docA, docB);
    const outA = readPayloadFromYDoc(docA);
    const outB = readPayloadFromYDoc(docB);

    expect(outA.notes.map((n) => n.id).sort()).toEqual(['n1', 'nA', 'nB']);
    expect(outB.notes.map((n) => n.id).sort()).toEqual(['n1', 'nA', 'nB']);
    expect(outA.folders.map((f) => f.id)).toEqual(['f1']);
    expect(outB.folders.map((f) => f.id)).toEqual(['f1']);
  });
});
