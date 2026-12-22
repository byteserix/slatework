import { CanvasDocument, CanvasElement, RenderStyle, ShapeType } from '../types';
import { computeAutoLayout, LayoutDirection } from './autoLayout';

const uid = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

interface ParsedNodeDef {
  key: string;
  label: string;
  subtext?: string;
  type: ShapeType;
}

interface ParsedEdgeDef {
  from: string;
  to: string;
  label: string;
  dashed: boolean;
  thick?: boolean;
  bidirectional?: boolean;
}

const COLOR_CYCLE = [
  { stroke: '#818cf8', fill: 'rgba(129, 140, 248, 0.16)' },
  { stroke: '#38bdf8', fill: 'rgba(56, 189, 248, 0.16)' },
  { stroke: '#34d399', fill: 'rgba(52, 211, 153, 0.16)' },
  { stroke: '#f59e0b', fill: 'rgba(245, 158, 11, 0.16)' },
  { stroke: '#f472b6', fill: 'rgba(244, 114, 182, 0.16)' },
  { stroke: '#2dd4bf', fill: 'rgba(45, 212, 191, 0.16)' },
];

function parseNodeToken(rawToken: string): ParsedNodeDef {
  const token = rawToken.trim();
  const patterns: Array<{ re: RegExp; type: ShapeType }> = [
    { re: /^([A-Za-z0-9_-]+)\s*\[\((.+?)\)\]$/, type: 'database' },
    { re: /^([A-Za-z0-9_-]+)\s*\(\((.+?)\)\)$/, type: 'ellipse' },
    { re: /^([A-Za-z0-9_-]+)\s*\(\[(.+?)\]\)$/, type: 'rounded-rect' },
    { re: /^([A-Za-z0-9_-]+)\s*\{\{(.+?)\}\}$/, type: 'hexagon' },
    { re: /^([A-Za-z0-9_-]+)\s*\{(.+?)\}$/, type: 'diamond' },
    { re: /^([A-Za-z0-9_-]+)\s*\[\/(.+?)\/\]$/, type: 'parallelogram' },
    { re: /^([A-Za-z0-9_-]+)\s*\((.+?)\)$/, type: 'rounded-rect' },
    { re: /^([A-Za-z0-9_-]+)\s*\[(.+?)\]$/, type: 'rect' },
  ];

  for (const { re, type } of patterns) {
    const m = re.exec(token);
    if (m) {
      return {
        key: m[1].trim(),
        label: m[2].replace(/^["']|["']$/g, '').trim(),
        type,
      };
    }
  }

  const key = token.replace(/[^A-Za-z0-9_-]/g, '') || token;
  return { key, label: token, type: 'rounded-rect' };
}

function buildElementsFromGraph(
  nodeMap: Map<string, ParsedNodeDef>,
  edges: ParsedEdgeDef[],
  subgraphs: Array<{ title: string; members: string[] }>,
  direction: LayoutDirection,
  renderStyle: RenderStyle,
): CanvasElement[] {
  if (nodeMap.size === 0) return [];
  const isSketch = renderStyle === 'sketch';
  const idByKey = new Map<string, string>();
  const elements: CanvasElement[] = [];

  let colorIdx = 0;
  for (const def of nodeMap.values()) {
    const id = uid('mmd');
    idByKey.set(def.key, id);
    const palette = COLOR_CYCLE[colorIdx % COLOR_CYCLE.length];
    colorIdx += 1;

    const lineCount = def.subtext ? def.subtext.split('\n').length : 0;
    const w =
      def.type === 'uml-class'
        ? Math.max(190, Math.min(280, Math.max(def.label.length, 18) * 8.5 + 32))
        : def.type === 'database'
          ? 140
          : def.type === 'diamond'
            ? 165
            : Math.max(150, Math.min(240, def.label.length * 8 + 46));
    const h =
      def.type === 'uml-class'
        ? Math.max(96, 54 + lineCount * 19)
        : def.type === 'diamond'
          ? 105
          : def.type === 'database'
            ? 100
            : 80;

    elements.push({
      id,
      type: def.type,
      x: 80,
      y: 80,
      width: w,
      height: h,
      text: def.label,
      ...(def.subtext ? { subtext: def.subtext } : {}),
      renderStyle,
      roughness: isSketch ? 1.6 : 0,
      seed: Math.floor(Math.random() * 90000) + 100,
      strokeColor: palette.stroke,
      fillColor: palette.fill,
      fillStyle: def.type === 'uml-class' ? 'solid' : isSketch ? 'hachure' : 'solid',
      strokeWidth: 2,
      strokeDash: 'solid',
      opacity: 1,
      borderRadius: def.type === 'rounded-rect' ? 12 : 0,
      fontFamily: isSketch && def.type !== 'uml-class' ? 'sketch' : def.type === 'uml-class' ? 'mono' : 'sans',
      fontSize: def.type === 'uml-class' ? 12 : isSketch ? 18 : 13,
      textAlign: def.type === 'uml-class' ? 'left' : 'center',
    });
  }

  for (const edge of edges) {
    const srcId = idByKey.get(edge.from);
    const dstId = idByKey.get(edge.to);
    if (!srcId || !dstId) continue;
    elements.push({
      id: uid('mmd-e'),
      type: 'connector',
      x: 80,
      y: 80,
      width: 80,
      height: 2,
      text: edge.label,
      renderStyle,
      roughness: isSketch ? 1.5 : 0,
      seed: Math.floor(Math.random() * 90000) + 100,
      strokeColor: edge.thick ? '#818cf8' : '#94a3b8',
      fillColor: 'transparent',
      fillStyle: 'none',
      strokeWidth: edge.thick ? 3 : 2,
      strokeDash: edge.dashed ? 'dashed' : 'solid',
      opacity: 1,
      fontFamily: isSketch ? 'sketch' : 'mono',
      fontSize: 11,
      textAlign: 'center',
      routing: isSketch ? 'curved' : 'orthogonal',
      startArrow: edge.bidirectional ? 'arrow' : 'none',
      endArrow: 'arrow',
      startBinding: { elementId: srcId, port: direction === 'LR' ? 'right' : 'bottom' },
      endBinding: { elementId: dstId, port: direction === 'LR' ? 'left' : 'top' },
    });
  }

  const patches = computeAutoLayout(elements, direction);
  const patchMap = new Map(patches.map((p) => [p.id, p.patch]));
  const laidOut = elements.map((el) => {
    const p = patchMap.get(el.id);
    return p ? { ...el, ...p } : el;
  });

  // Create surrounding frame elements for Mermaid subgraphs (placed behind member nodes!)
  const frames: CanvasElement[] = [];
  const elById = new Map(laidOut.map((el) => [el.id, el]));
  for (const sg of subgraphs) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const memberKey of sg.members) {
      const mId = idByKey.get(memberKey);
      const mEl = mId ? elById.get(mId) : undefined;
      if (!mEl) continue;
      minX = Math.min(minX, mEl.x);
      minY = Math.min(minY, mEl.y);
      maxX = Math.max(maxX, mEl.x + mEl.width);
      maxY = Math.max(maxY, mEl.y + mEl.height);
    }
    if (!Number.isFinite(minX)) continue;
    frames.push({
      id: uid('mmd-f'),
      type: 'frame',
      x: minX - 28,
      y: minY - 46,
      width: Math.max(200, maxX - minX + 56),
      height: Math.max(140, maxY - minY + 74),
      text: sg.title,
      renderStyle,
      roughness: 0,
      seed: Math.floor(Math.random() * 90000) + 100,
      strokeColor: '#64748b',
      fillColor: 'rgba(99, 102, 241, 0.05)',
      fillStyle: 'solid',
      strokeWidth: 1.5,
      strokeDash: 'dashed',
      opacity: 1,
      fontFamily: 'sans',
      fontSize: 12,
      textAlign: 'left',
    });
  }

  return [...frames, ...laidOut];
}

function parseErDiagram(rawLines: string[], renderStyle: RenderStyle): CanvasElement[] {
  const nodeMap = new Map<string, ParsedNodeDef>();
  const edges: ParsedEdgeDef[] = [];
  let activeEntity: string | null = null;
  let entityFields: string[] = [];

  for (const line of rawLines) {
    if (/^erDiagram\b/i.test(line)) continue;
    if (activeEntity) {
      if (line === '}') {
        const existing = nodeMap.get(activeEntity);
        nodeMap.set(activeEntity, {
          key: activeEntity,
          label: existing?.label ?? activeEntity,
          subtext: entityFields.join('\n'),
          type: 'uml-class',
        });
        activeEntity = null;
        entityFields = [];
      } else {
        entityFields.push(line.replace(/["']/g, ''));
      }
      continue;
    }

    const openEntity = /^([A-Za-z0-9_]+)\s*\{$/.exec(line);
    if (openEntity) {
      activeEntity = openEntity[1];
      entityFields = [];
      if (!nodeMap.has(activeEntity)) {
        nodeMap.set(activeEntity, { key: activeEntity, label: activeEntity, type: 'uml-class' });
      }
      continue;
    }

    const relMatch = /^([A-Za-z0-9_]+)\s+([|}{o.-]+)\s+([A-Za-z0-9_]+)\s*(?::\s*(.+))?$/.exec(line);
    if (relMatch) {
      const from = relMatch[1];
      const rel = relMatch[2];
      const to = relMatch[3];
      const label = (relMatch[4] ?? '').replace(/^["']|["']$/g, '').trim();
      if (!nodeMap.has(from)) nodeMap.set(from, { key: from, label: from, type: 'uml-class' });
      if (!nodeMap.has(to)) nodeMap.set(to, { key: to, label: to, type: 'uml-class' });
      edges.push({
        from,
        to,
        label,
        dashed: rel.includes('.'),
      });
    }
  }

  return buildElementsFromGraph(nodeMap, edges, [], 'LR', renderStyle);
}

function parseSequenceDiagram(rawLines: string[], renderStyle: RenderStyle): CanvasElement[] {
  const nodeMap = new Map<string, ParsedNodeDef>();
  const edges: ParsedEdgeDef[] = [];

  for (const line of rawLines) {
    if (/^sequenceDiagram\b/i.test(line)) continue;
    const partMatch = /^(participant|actor)\s+([A-Za-z0-9_-]+)(?:\s+as\s+(.+))?$/i.exec(line);
    if (partMatch) {
      const key = partMatch[2];
      const label = (partMatch[3] ?? key).trim();
      nodeMap.set(key, {
        key,
        label,
        type: partMatch[1].toLowerCase() === 'actor' ? 'ellipse' : 'rounded-rect',
      });
      continue;
    }
    const msgMatch = /^([A-Za-z0-9_-]+)\s*(-->>|->>|-->|->)\s*([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line);
    if (msgMatch) {
      const from = msgMatch[1];
      const arrow = msgMatch[2];
      const to = msgMatch[3];
      const label = msgMatch[4].trim();
      if (!nodeMap.has(from)) nodeMap.set(from, { key: from, label: from, type: 'rounded-rect' });
      if (!nodeMap.has(to)) nodeMap.set(to, { key: to, label: to, type: 'rounded-rect' });
      edges.push({
        from,
        to,
        label,
        dashed: arrow.startsWith('--'),
      });
    }
  }

  return buildElementsFromGraph(nodeMap, edges, [], 'LR', renderStyle);
}

/**
 * Parses Mermaid flowchart/graph (with subgraphs, chained edges, & groups),
 * sequenceDiagram, and erDiagram syntax into auto-laid-out CanvasElements.
 */
export function parseMermaidToCanvasElements(
  code: string,
  renderStyle: RenderStyle = 'crisp',
): CanvasElement[] {
  const lines = code
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('%%'));

  if (lines.length === 0) return [];
  if (/^erDiagram\b/i.test(lines[0])) {
    return parseErDiagram(lines, renderStyle);
  }
  if (/^sequenceDiagram\b/i.test(lines[0])) {
    return parseSequenceDiagram(lines, renderStyle);
  }

  let direction: LayoutDirection = 'LR';
  const nodeMap = new Map<string, ParsedNodeDef>();
  const edges: ParsedEdgeDef[] = [];
  const subgraphs: Array<{ title: string; members: string[] }> = [];
  const sgStack: Array<{ title: string; members: string[] }> = [];

  const ensureNode = (def: ParsedNodeDef) => {
    const existing = nodeMap.get(def.key);
    if (!existing || def.label !== def.key) {
      nodeMap.set(def.key, def);
    }
    for (const sg of sgStack) {
      if (!sg.members.includes(def.key)) sg.members.push(def.key);
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.replace(/;$/, '').trim();
    const headerMatch = /^(?:flowchart|graph)\s+(TD|TB|LR|RL|BT)/i.exec(line);
    if (headerMatch) {
      const dir = headerMatch[1].toUpperCase();
      direction = dir === 'LR' || dir === 'RL' ? 'LR' : 'TB';
      continue;
    }

    const sgMatch = /^subgraph\s+(?:[A-Za-z0-9_-]+\s*\[(.+?)\]|(.+))$/i.exec(line);
    if (sgMatch) {
      const title = (sgMatch[1] || sgMatch[2] || 'Group').replace(/^["']|["']$/g, '').trim();
      const sg = { title, members: [] as string[] };
      sgStack.push(sg);
      subgraphs.push(sg);
      continue;
    }
    if (/^end$/i.test(line)) {
      sgStack.pop();
      continue;
    }
    if (/^(?:classDef|class|style|linkStyle)\b/i.test(line)) {
      continue;
    }

    // Handle chained edges (A --> B --> C) and & multi-node groups (A & B --> C)
    const tokenParts = line.split(/\s*(<-->|o--o|-.->|==>|-->|--o|--x|---)\s*/);
    if (tokenParts.length >= 3) {
      for (let i = 0; i < tokenParts.length - 2; i += 2) {
        const leftGroup = tokenParts[i];
        const arrow = tokenParts[i + 1];
        let rightRaw = tokenParts[i + 2];
        let label = '';
        const pipeLabel = /^\|([^|]*)\|\s*(.+)$/.exec(rightRaw);
        if (pipeLabel) {
          label = pipeLabel[1].trim();
          rightRaw = pipeLabel[2].trim();
        }
        const leftTokens = leftGroup.split(/\s*&\s*/).map((s) => s.trim()).filter(Boolean);
        const rightTokens = rightRaw.split(/\s*&\s*/).map((s) => s.trim()).filter(Boolean);
        for (const lt of leftTokens) {
          const lDef = parseNodeToken(lt);
          ensureNode(lDef);
          for (const rt of rightTokens) {
            const rDef = parseNodeToken(rt);
            ensureNode(rDef);
            edges.push({
              from: lDef.key,
              to: rDef.key,
              label,
              dashed: arrow.includes('.'),
              thick: arrow === '==>',
              bidirectional: arrow === '<-->' || arrow === 'o--o',
            });
          }
        }
      }
      continue;
    }

    const standalone = parseNodeToken(line);
    if (standalone.key) {
      ensureNode(standalone);
    }
  }

  return buildElementsFromGraph(nodeMap, edges, subgraphs, direction, renderStyle);
}

function sanitizeMermaidId(raw: string, index: number): string {
  const clean = raw.replace(/[^A-Za-z0-9_]/g, '_');
  return clean ? `n_${clean}` : `n_${index}`;
}

function wrapMermaidNode(id: string, el: CanvasElement): string {
  const safeLabel = (el.text || el.type).replace(/["\n]/g, ' ').trim();
  switch (el.type) {
    case 'diamond':
      return `${id}{"${safeLabel}"}`;
    case 'ellipse':
      return `${id}(("${safeLabel}"))`;
    case 'database':
    case 'cylinder':
      return `${id}[("${safeLabel}")]`;
    case 'hexagon':
      return `${id}{{"${safeLabel}"}}`;
    case 'rounded-rect':
      return `${id}("${safeLabel}")`;
    default:
      return `${id}["${safeLabel}"]`;
  }
}

/**
 * Exports a CanvasDocument into Mermaid flowchart syntax, preserving subgraphs (frames),
 * inferred direction (LR/TB), and arrow styles (dashed, thick, bidirectional).
 */
export function exportCanvasToMermaid(canvas: CanvasDocument): string {
  const visible = canvas.elements.filter((e) => !e.hidden);
  const frames = visible.filter((e) => e.type === 'frame');
  const nodes = visible.filter(
    (e) => e.type !== 'connector' && e.type !== 'freepath' && e.type !== 'frame',
  );
  const connectors = visible.filter((e) => e.type === 'connector');

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const n of nodes) {
    minX = Math.min(minX, n.x);
    maxX = Math.max(maxX, n.x + n.width);
    minY = Math.min(minY, n.y);
    maxY = Math.max(maxY, n.y + n.height);
  }
  const direction = maxY - minY > (maxX - minX) * 1.15 ? 'TD' : 'LR';

  const idToMmd = new Map<string, string>();
  nodes.forEach((n, idx) => {
    idToMmd.set(n.id, sanitizeMermaidId(n.id, idx));
  });

  const lines: string[] = [`flowchart ${direction}`];
  const groupedNodeIds = new Set<string>();

  frames.forEach((frame, fIdx) => {
    const inside = nodes.filter(
      (n) =>
        n.x >= frame.x &&
        n.y >= frame.y &&
        n.x + n.width <= frame.x + frame.width &&
        n.y + n.height <= frame.y + frame.height,
    );
    if (inside.length === 0) return;
    const sgTitle = (frame.text || `Group ${fIdx + 1}`).replace(/["\n]/g, ' ').trim();
    lines.push(`  subgraph sg_${fIdx}["${sgTitle}"]`);
    for (const n of inside) {
      groupedNodeIds.add(n.id);
      lines.push(`    ${wrapMermaidNode(idToMmd.get(n.id)!, n)}`);
    }
    lines.push('  end');
  });

  for (const n of nodes) {
    if (groupedNodeIds.has(n.id)) continue;
    lines.push(`  ${wrapMermaidNode(idToMmd.get(n.id)!, n)}`);
  }

  for (const c of connectors) {
    const src = c.startBinding?.elementId ? idToMmd.get(c.startBinding.elementId) : null;
    const dst = c.endBinding?.elementId ? idToMmd.get(c.endBinding.elementId) : null;
    if (!src || !dst) continue;
    const arrow =
      c.startArrow && c.startArrow !== 'none' && c.endArrow && c.endArrow !== 'none'
        ? '<-->'
        : c.strokeDash === 'dashed'
          ? '-.->'
          : (c.strokeWidth || 2) >= 3
            ? '==>'
            : '-->';
    const label = c.text?.trim();
    if (label) {
      lines.push(`  ${src} ${arrow}|${label.replace(/\|/g, '/')}| ${dst}`);
    } else {
      lines.push(`  ${src} ${arrow} ${dst}`);
    }
  }

  return lines.join('\n');
}
