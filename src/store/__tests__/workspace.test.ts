import { describe, expect, it, beforeEach } from 'vitest';
import {
  selectCanRedo,
  selectCanUndo,
  selectUndoLabel,
  useWorkspaceStore,
} from '../useWorkspaceStore';
import { buildPdfFromJpegPages } from '../../utils/exporter';
import { CANVAS_TEMPLATES } from '../../data/canvasTemplates';

describe('Workspace store Undo/Redo, pinning, rename & PDF 1.4', () => {
  beforeEach(() => {
    useWorkspaceStore.getState().resetStarterVault();
  });

  it('tracks labeled Undo/Redo across canvas CRUD, visibility, and settings', () => {
    const store = useWorkspaceStore.getState();
    const initialCount = store.canvases.find((c) => c.id === store.activeCanvasId)!.elements.length;

    store.addElement({
      id: 'test-el-1',
      type: 'rect',
      x: 10,
      y: 20,
      width: 120,
      height: 60,
      text: 'Test Node',
      renderStyle: 'crisp',
      roughness: 0,
      seed: 1,
      strokeColor: '#818cf8',
      fillColor: 'rgba(129,140,248,0.14)',
      fillStyle: 'solid',
      strokeWidth: 2,
      strokeDash: 'solid',
      opacity: 1,
      fontFamily: 'sans',
      fontSize: 13,
      textAlign: 'center',
    });

    expect(selectCanUndo(useWorkspaceStore.getState(), 'canvas')).toBe(true);
    expect(selectUndoLabel(useWorkspaceStore.getState(), 'canvas')).toContain('Add rect');

    useWorkspaceStore.getState().toggleHideElement('test-el-1');
    expect(
      useWorkspaceStore
        .getState()
        .canvases.find((c) => c.id === useWorkspaceStore.getState().activeCanvasId)!
        .elements.find((e) => e.id === 'test-el-1')?.hidden,
    ).toBe(true);

    useWorkspaceStore.getState().undo('canvas'); // undo hide
    expect(
      useWorkspaceStore
        .getState()
        .canvases.find((c) => c.id === useWorkspaceStore.getState().activeCanvasId)!
        .elements.find((e) => e.id === 'test-el-1')?.hidden,
    ).toBeFalsy();

    useWorkspaceStore.getState().undo('canvas'); // undo add
    expect(
      useWorkspaceStore
        .getState()
        .canvases.find((c) => c.id === useWorkspaceStore.getState().activeCanvasId)!.elements.length,
    ).toBe(initialCount);

    expect(selectCanRedo(useWorkspaceStore.getState(), 'canvas')).toBe(true);
    useWorkspaceStore.getState().redo('canvas');
    expect(
      useWorkspaceStore
        .getState()
        .canvases.find((c) => c.id === useWorkspaceStore.getState().activeCanvasId)!.elements.length,
    ).toBe(initialCount + 1);
  });

  it('pins dangling connector endpoints when deleting a bound shape', () => {
    const store = useWorkspaceStore.getState();
    const canvas = store.canvases.find((c) => c.id === store.activeCanvasId)!;
    const boundConn = canvas.elements.find(
      (e) => e.type === 'connector' && e.startBinding?.elementId && e.endBinding?.elementId,
    );
    if (!boundConn) return;

    const deletedId = boundConn.startBinding!.elementId;
    useWorkspaceStore.getState().deleteElements([deletedId]);

    const updatedCanvas = useWorkspaceStore
      .getState()
      .canvases.find((c) => c.id === store.activeCanvasId)!;
    const survivor = updatedCanvas.elements.find((e) => e.id === boundConn.id)!;
    expect(survivor).toBeDefined();
    expect(survivor.startBinding).toBeNull();
    expect(survivor.startPoint).toBeDefined();
    expect(typeof survivor.startPoint?.x).toBe('number');
  });

  it('supports Note Undo/Redo independently of Canvas history', () => {
    const store = useWorkspaceStore.getState();
    const noteId = store.activeNoteId;
    const original = store.notes.find((n) => n.id === noteId)!.content;

    store.updateNoteContent(noteId, `${original}\n\nAdded paragraph.`, true, 'Append text');
    expect(selectCanUndo(useWorkspaceStore.getState(), 'note')).toBe(true);

    useWorkspaceStore.getState().undo('note');
    expect(useWorkspaceStore.getState().notes.find((n) => n.id === noteId)!.content).toBe(original);

    useWorkspaceStore.getState().redo('note');
    expect(useWorkspaceStore.getState().notes.find((n) => n.id === noteId)!.content).toContain(
      'Added paragraph.',
    );
  });

  it('rewrites incoming wikilinks when renaming a note', () => {
    const store = useWorkspaceStore.getState();
    const target = store.createNote('Alpha Spec', null, '# Alpha');
    const referrer = store.createNote('Beta Spec', null, 'Depends on [[Alpha Spec]].');

    useWorkspaceStore.getState().renameNote(target.id, 'Gamma Spec');
    const updatedRef = useWorkspaceStore.getState().notes.find((n) => n.id === referrer.id)!;
    expect(updatedRef.content).toContain('[[Gamma Spec]]');
  });

  it('builds a valid PDF 1.4 binary stream with xref and EOF markers', () => {
    const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]);
    const pdf = buildPdfFromJpegPages([
      {
        jpegBytes: fakeJpeg,
        imgWidth: 800,
        imgHeight: 600,
        pageWidthPt: 841.89,
        pageHeightPt: 595.28,
      },
    ]);
    const text = new TextDecoder('latin1').decode(pdf);
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('/Subtype /Image');
    expect(text).toContain('/Filter /DCTDecode');
    expect(text).toContain('xref');
    expect(text).toContain('startxref');
    expect(text.trim().endsWith('%%EOF')).toBe(true);
  });

  it('includes the 160-node Large Architecture Stress template', () => {
    const tpl = CANVAS_TEMPLATES.find((t) => t.id === 'tpl-large-arch');
    expect(tpl).toBeDefined();
    const els = tpl!.buildElements();
    const nodes = els.filter((e) => e.type !== 'connector');
    const conns = els.filter((e) => e.type === 'connector');
    expect(nodes.length).toBe(160);
    expect(conns.length).toBe(180);
  });
});
