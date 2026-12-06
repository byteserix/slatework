import { CanvasDocument, CanvasElement, RenderStyle, ShapeType } from '../types';
import { computeAutoLayout, LayoutDirection } from './autoLayout';

const uid = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

interface ParsedNodeDef {
  key: string;
  label: string;
  type: ShapeType;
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

/**
 * Parses Mermaid flowchart / graph syntax into auto-laid-out CanvasElements.
 */
export function parseMermaidToCanvasElements(
  code: string,
  renderStyle: RenderStyle = 'crisp',
): CanvasElement[] {
  const lines = code
    .split(/[\r\n;]+/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('%%'));

  let direction: LayoutDirection = 'LR';
  const nodeMap = new Map<string, ParsedNodeDef>();
  const edges: Array<{ from: string; to: string; label: string; dashed: boolean }> = [];

  const ensureNode = (def: ParsedNodeDef) => {
    const existing = nodeMap.get(def.key);
    if (!existing) {
      nodeMap.set(def.key, def);
    } else if (def.label !== def.key) {
      nodeMap.set(def.key, def);
    }
  };

  for (const line of lines) {
    const headerMatch = /^(?:flowchart|graph)\s+(TD|TB|LR|RL|BT)/i.exec(line);
    if (headerMatch) {
      const dir = headerMatch[1].toUpperCase();
      direction = dir === 'LR' || dir === 'RL' ? 'LR' : 'TB';
      continue;
    }

    if (/^(?:subgraph|end|classDef|class|style|linkStyle)\b/i.test(line)) {
      continue;
    }

    // Match edge forms:
    // A -->|label| B
    // A -- label --> B
    // A -.-> B / A ==> B / A --> B
    const pipeEdge = /^(.+?)\s*(-->|-.->|==>|--o|--x)\s*\|([^|]*)\|\s*(.+?);?$/.exec(line);
    if (pipeEdge) {
      const left = parseNodeToken(pipeEdge[1]);
      const right = parseNodeToken(pipeEdge[4]);
      ensureNode(left);
      ensureNode(right);
      edges.push({
        from: left.key,
        to: right.key,
        label: pipeEdge[3].trim(),
        dashed: pipeEdge[2].includes('.'),
      });
      continue;
    }

    const textArrowEdge = /^(.+?)\s*--\s+(.+?)\s+(-->|-.->)\s*(.+?);?$/.exec(line);
    if (textArrowEdge) {
      const left = parseNodeToken(textArrowEdge[1]);
      const right = parseNodeToken(textArrowEdge[4]);
      ensureNode(left);
      ensureNode(right);
      edges.push({
        from: left.key,
        to: right.key,
        label: textArrowEdge[2].trim(),
        dashed: textArrowEdge[3].includes('.'),
      });
      continue;
    }

    const simpleEdge = /^(.+?)\s*(-->|-.->|==>|---)\s*(.+?);?$/.exec(line);
    if (simpleEdge) {
      const left = parseNodeToken(simpleEdge[1]);
      const right = parseNodeToken(simpleEdge[3]);
      ensureNode(left);
      ensureNode(right);
      edges.push({
        from: left.key,
        to: right.key,
        label: '',
        dashed: simpleEdge[2].includes('.'),
      });
      continue;
    }

    // Standalone node declaration
    const standalone = parseNodeToken(line.replace(/;$/, ''));
    if (standalone.key) {
      ensureNode(standalone);
    }
  }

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

    const w =
      def.type === 'database'
        ? 140
        : def.type === 'diamond'
          ? 165
          : Math.max(150, Math.min(240, def.label.length * 8 + 46));
    const h = def.type === 'diamond' ? 105 : def.type === 'database' ? 100 : 80;

    elements.push({
      id,
      type: def.type,
      x: 80,
      y: 80,
      width: w,
      height: h,
      text: def.label,
      renderStyle,
      roughness: isSketch ? 1.6 : 0,
      seed: Math.floor(Math.random() * 90000) + 100,
      strokeColor: palette.stroke,
      fillColor: palette.fill,
      fillStyle: isSketch ? 'hachure' : 'solid',
      strokeWidth: 2,
      strokeDash: 'solid',
      opacity: 1,
      borderRadius: def.type === 'rounded-rect' ? 12 : 0,
      fontFamily: isSketch ? 'sketch' : 'sans',
      fontSize: isSketch ? 18 : 13,
      textAlign: 'center',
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
      strokeColor: '#94a3b8',
      fillColor: 'transparent',
      fillStyle: 'none',
      strokeWidth: 2,
      strokeDash: edge.dashed ? 'dashed' : 'solid',
      opacity: 1,
      fontFamily: isSketch ? 'sketch' : 'mono',
      fontSize: 11,
      textAlign: 'center',
      routing: isSketch ? 'curved' : 'orthogonal',
      startArrow: 'none',
      endArrow: 'arrow',
      startBinding: { elementId: srcId, port: direction === 'LR' ? 'right' : 'bottom' },
      endBinding: { elementId: dstId, port: direction === 'LR' ? 'left' : 'top' },
    });
  }

  const patches = computeAutoLayout(elements, direction);
  const patchMap = new Map(patches.map((p) => [p.id, p.patch]));
  return elements.map((el) => {
    const p = patchMap.get(el.id);
    return p ? { ...el, ...p } : el;
  });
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
 * Exports a CanvasDocument into clean Mermaid flowchart syntax.
 */
export function exportCanvasToMermaid(canvas: CanvasDocument): string {
  const visible = canvas.elements.filter((e) => !e.hidden);
  const nodes = visible.filter(
    (e) => e.type !== 'connector' && e.type !== 'freepath' && e.type !== 'frame',
  );
  const connectors = visible.filter((e) => e.type === 'connector');

  const idToMmd = new Map<string, string>();
  const lines: string[] = ['flowchart LR'];

  nodes.forEach((n, idx) => {
    const mmdId = sanitizeMermaidId(n.id, idx);
    idToMmd.set(n.id, mmdId);
    lines.push(`  ${wrapMermaidNode(mmdId, n)}`);
  });

  for (const c of connectors) {
    const src = c.startBinding?.elementId ? idToMmd.get(c.startBinding.elementId) : null;
    const dst = c.endBinding?.elementId ? idToMmd.get(c.endBinding.elementId) : null;
    if (!src || !dst) continue;
    const arrow = c.strokeDash === 'dashed' ? '-.->' : '-->';
    const label = c.text?.trim();
    if (label) {
      lines.push(`  ${src} ${arrow}|${label.replace(/\|/g, '/')}| ${dst}`);
    } else {
      lines.push(`  ${src} ${arrow} ${dst}`);
    }
  }

  return lines.join('\n');
}
