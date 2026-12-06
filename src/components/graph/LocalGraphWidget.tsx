import React, { useMemo, useState } from 'react';
import { CanvasDocument, NoteDocument } from '../../types';
import { buildKnowledgeGraph } from '../../utils/links';

interface LocalGraphWidgetProps {
  noteId: string;
  notes: NoteDocument[];
  canvases: CanvasDocument[];
  onOpenNote: (noteId: string) => void;
  onOpenCanvas: (canvasId: string) => void;
}

export const LocalGraphWidget: React.FC<LocalGraphWidgetProps> = ({
  noteId,
  notes,
  canvases,
  onOpenNote,
  onOpenCanvas,
}) => {
  const [depth, setDepth] = useState<1 | 2>(1);

  const localData = useMemo(() => {
    const full = buildKnowledgeGraph(notes, canvases, false, true);
    const centerId = `note:${noteId}`;

    const adj = new Map<string, Set<string>>();
    for (const e of full.edges) {
      if (!adj.has(e.source)) adj.set(e.source, new Set());
      if (!adj.has(e.target)) adj.set(e.target, new Set());
      adj.get(e.source)!.add(e.target);
      adj.get(e.target)!.add(e.source);
    }

    const visited = new Map<string, number>();
    visited.set(centerId, 0);
    const queue = [centerId];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      const curDist = visited.get(cur)!;
      if (curDist >= depth) continue;
      for (const nb of adj.get(cur) || []) {
        if (!visited.has(nb)) {
          visited.set(nb, curDist + 1);
          queue.push(nb);
        }
      }
    }

    const nodeById = new Map(full.nodes.map((n) => [n.id, n]));
    const subNodes = Array.from(visited.keys())
      .map((id) => nodeById.get(id))
      .filter((n): n is NonNullable<typeof n> => Boolean(n));

    const subEdges = full.edges.filter(
      (e) => visited.has(e.source) && visited.has(e.target),
    );

    // Radial placement around center (140, 100)
    const cx = 140;
    const cy = 100;
    const hop1 = subNodes.filter((n) => visited.get(n.id) === 1);
    const hop2 = subNodes.filter((n) => visited.get(n.id) === 2);

    const pos = new Map<string, { x: number; y: number }>();
    pos.set(centerId, { x: cx, y: cy });

    hop1.forEach((n, idx) => {
      const angle = (idx / Math.max(1, hop1.length)) * Math.PI * 2 - Math.PI / 2;
      pos.set(n.id, {
        x: cx + Math.cos(angle) * 64,
        y: cy + Math.sin(angle) * 52,
      });
    });

    hop2.forEach((n, idx) => {
      const angle = (idx / Math.max(1, hop2.length)) * Math.PI * 2 - Math.PI / 3;
      pos.set(n.id, {
        x: cx + Math.cos(angle) * 106,
        y: cy + Math.sin(angle) * 80,
      });
    });

    return { subNodes, subEdges, pos, centerId };
  }, [noteId, notes, canvases, depth]);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
        <span>{localData.subNodes.length} nodes</span>
        <div className="inline-flex p-0.5 rounded-lg bg-[var(--bg-elevated)] border border-[var(--border)]">
          {([1, 2] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDepth(d)}
              className={`px-2 py-0.5 rounded text-[10px] font-medium cursor-pointer ${
                depth === d
                  ? 'bg-[var(--accent)] text-white'
                  : 'text-[var(--text-secondary)]'
              }`}
            >
              {d}-hop
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-app)] overflow-hidden">
        <svg viewBox="0 0 280 200" className="w-full h-[175px] block">
          {localData.subEdges.map((e) => {
            const p1 = localData.pos.get(e.source);
            const p2 = localData.pos.get(e.target);
            if (!p1 || !p2) return null;
            return (
              <line
                key={e.id}
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke="var(--border)"
                strokeWidth={1.2}
                strokeDasharray={e.kind === 'embed' || e.kind === 'canvas-link' ? '3 3' : undefined}
              />
            );
          })}

          {localData.subNodes.map((n) => {
            const p = localData.pos.get(n.id);
            if (!p) return null;
            const isCenter = n.id === localData.centerId;
            const isCanvas = n.kind === 'canvas';
            const fill = isCenter
              ? '#818cf8'
              : isCanvas
                ? '#14b8a6'
                : '#6366f1';

            return (
              <g
                key={n.id}
                transform={`translate(${p.x}, ${p.y})`}
                className="cursor-pointer"
                onClick={() => {
                  if (n.kind === 'note') onOpenNote(n.refId);
                  else if (n.kind === 'canvas') onOpenCanvas(n.refId);
                }}
              >
                {isCanvas ? (
                  <rect
                    x={-6}
                    y={-6}
                    width={12}
                    height={12}
                    rx={3}
                    fill={fill}
                    stroke="#ffffff"
                    strokeWidth={1.2}
                  />
                ) : (
                  <circle
                    r={isCenter ? 8 : 5.5}
                    fill={fill}
                    stroke={isCenter ? '#ffffff' : 'transparent'}
                    strokeWidth={1.5}
                  />
                )}
                <text
                  y={isCenter ? 18 : 14}
                  textAnchor="middle"
                  fill="var(--text-secondary)"
                  fontSize={8.5}
                  fontWeight={isCenter ? 600 : 400}
                >
                  {n.label.length > 14 ? `${n.label.slice(0, 13)}…` : n.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};
