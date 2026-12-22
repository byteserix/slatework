import { CanvasElement, RenderStyle } from '../types';

export interface CanvasTemplate {
  id: string;
  title: string;
  description: string;
  category: 'Architecture' | 'Flowchart' | 'Data' | 'Brainstorm' | 'Planning';
  renderStyle: RenderStyle;
  buildElements: () => CanvasElement[];
}

export interface NoteTemplate {
  id: string;
  title: string;
  description: string;
  buildContent: (title?: string) => string;
}

const idGen = (prefix: string) =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

function baseEl(partial: Partial<CanvasElement> & { type: CanvasElement['type']; x: number; y: number; width: number; height: number; text: string }): CanvasElement {
  const isSketch = partial.renderStyle === 'sketch';
  return {
    id: idGen('el'),
    rotation: 0,
    renderStyle: partial.renderStyle ?? 'crisp',
    roughness: isSketch ? 1.6 : 0,
    seed: Math.floor(Math.random() * 90000) + 100,
    strokeColor: '#818cf8',
    fillColor: 'rgba(129, 140, 248, 0.14)',
    fillStyle: isSketch ? 'hachure' : 'solid',
    strokeWidth: 2,
    strokeDash: 'solid',
    opacity: 1,
    fontFamily: partial.type === 'connector' ? 'mono' : isSketch ? 'sketch' : 'sans',
    fontSize: partial.type === 'connector' ? 11 : isSketch ? 18 : 13,
    textAlign: 'center',
    ...partial,
  };
}

export const CANVAS_TEMPLATES: CanvasTemplate[] = [
  {
    id: 'tpl-large-arch',
    title: 'Large Architecture Stress (160 nodes)',
    description: 'High-density platform topology (160 nodes + 180 links) for testing viewport culling & LOD.',
    category: 'Architecture',
    renderStyle: 'crisp',
    buildElements: () => {
      const elements: CanvasElement[] = [];
      const tiers = [
        { name: 'Edge & CDN', type: 'client' as const, stroke: '#38bdf8', fill: 'rgba(56, 189, 248, 0.14)' },
        { name: 'API Gateways', type: 'server' as const, stroke: '#818cf8', fill: 'rgba(129, 140, 248, 0.14)' },
        { name: 'Domain Services', type: 'rounded-rect' as const, stroke: '#34d399', fill: 'rgba(52, 211, 153, 0.14)' },
        { name: 'Workers & Queues', type: 'queue' as const, stroke: '#fbbf24', fill: 'rgba(251, 191, 36, 0.14)' },
        { name: 'Data Stores', type: 'database' as const, stroke: '#2dd4bf', fill: 'rgba(45, 212, 191, 0.14)' },
        { name: 'Observability', type: 'hexagon' as const, stroke: '#f472b6', fill: 'rgba(244, 114, 182, 0.14)' },
        { name: 'ML Pipelines', type: 'rect' as const, stroke: '#c084fc', fill: 'rgba(192, 132, 252, 0.14)' },
        { name: 'Audit & Archive', type: 'cylinder' as const, stroke: '#94a3b8', fill: 'rgba(148, 163, 184, 0.14)' },
      ];
      const cols = 16;
      const rows = 10; // 160 nodes
      const colGap = 240;
      const rowGap = 150;
      const nodeIds: string[][] = [];

      for (let r = 0; r < rows; r++) {
        const tier = tiers[r % tiers.length];
        const rowIds: string[] = [];
        for (let c = 0; c < cols; c++) {
          const id = `stress-n-${r}-${c}`;
          rowIds.push(id);
          elements.push(
            baseEl({
              id,
              type: tier.type,
              x: c * colGap,
              y: r * rowGap,
              width: 170,
              height: 78,
              text: `${tier.name.split(' ')[0]} ${r + 1}.${c + 1}`,
              subtext: `node-${r}-${c} · v2`,
              borderRadius: tier.type === 'rounded-rect' ? 12 : undefined,
              strokeColor: tier.stroke,
              fillColor: tier.fill,
              seed: (r * 31 + c * 17 + 7) * 13,
            }),
          );
        }
        nodeIds.push(rowIds);
      }

      // 180 connectors: 144 vertical links + 36 horizontal cross-links
      let connCount = 0;
      for (let r = 0; r < rows - 1; r++) {
        for (let c = 0; c < cols; c++) {
          elements.push(
            baseEl({
              id: `stress-c-${connCount++}`,
              type: 'connector',
              x: c * colGap + 85,
              y: r * rowGap + 78,
              width: 2,
              height: rowGap - 78,
              text: '',
              fillColor: 'transparent',
              fillStyle: 'none',
              strokeColor: r % 2 === 0 ? '#64748b' : '#818cf8',
              strokeWidth: 1.5,
              routing: 'straight',
              endArrow: 'arrow',
              startBinding: { elementId: nodeIds[r][c], port: 'bottom' },
              endBinding: { elementId: nodeIds[r + 1][c], port: 'top' },
              seed: connCount + 500,
            }),
          );
        }
      }

      for (let r = 0; r < rows && connCount < 180; r++) {
        for (let c = 0; c < cols - 1 && connCount < 180; c += 4) {
          elements.push(
            baseEl({
              id: `stress-c-${connCount++}`,
              type: 'connector',
              x: c * colGap + 170,
              y: r * rowGap + 39,
              width: colGap - 170,
              height: 2,
              text: '',
              fillColor: 'transparent',
              fillStyle: 'none',
              strokeColor: '#34d399',
              strokeDash: 'dashed',
              strokeWidth: 1.5,
              routing: 'straight',
              endArrow: 'arrow',
              startBinding: { elementId: nodeIds[r][c], port: 'right' },
              endBinding: { elementId: nodeIds[r][c + 1], port: 'left' },
              seed: connCount + 900,
            }),
          );
        }
      }

      return elements;
    },
  },
  {
    id: 'tpl-system-arch',
    title: 'System Architecture',
    description: 'Edge CDN, load balancer, API & worker tier, database and cache.',
    category: 'Architecture',
    renderStyle: 'crisp',
    buildElements: () => {
      const client = baseEl({
        id: 'sa-client',
        type: 'client',
        x: 60,
        y: 200,
        width: 145,
        height: 88,
        text: 'Client App',
        subtext: 'HTTPS / WSS',
        strokeColor: '#38bdf8',
        fillColor: 'rgba(56, 189, 248, 0.14)',
      });
      const lb = baseEl({
        id: 'sa-lb',
        type: 'server',
        x: 280,
        y: 196,
        width: 155,
        height: 96,
        text: 'Edge Gateway',
        subtext: 'TLS · Rate Limit',
        strokeColor: '#818cf8',
        fillColor: 'rgba(129, 140, 248, 0.15)',
      });
      const api = baseEl({
        id: 'sa-api',
        type: 'rounded-rect',
        x: 520,
        y: 105,
        width: 165,
        height: 84,
        text: 'Core API',
        subtext: 'REST / GraphQL',
        borderRadius: 12,
        strokeColor: '#34d399',
        fillColor: 'rgba(52, 211, 153, 0.14)',
      });
      const worker = baseEl({
        id: 'sa-worker',
        type: 'rounded-rect',
        x: 520,
        y: 295,
        width: 165,
        height: 84,
        text: 'Async Worker',
        subtext: 'Jobs & Webhooks',
        borderRadius: 12,
        strokeColor: '#fbbf24',
        fillColor: 'rgba(251, 191, 36, 0.14)',
      });
      const db = baseEl({
        id: 'sa-db',
        type: 'database',
        x: 770,
        y: 96,
        width: 135,
        height: 102,
        text: 'PostgreSQL',
        subtext: 'Primary DB',
        strokeColor: '#2dd4bf',
        fillColor: 'rgba(45, 212, 191, 0.14)',
      });
      const queue = baseEl({
        id: 'sa-queue',
        type: 'queue',
        x: 765,
        y: 296,
        width: 145,
        height: 82,
        text: 'Event Stream',
        subtext: 'Pub / Sub',
        strokeColor: '#f472b6',
        fillColor: 'rgba(244, 114, 182, 0.14)',
      });
      const c1 = baseEl({
        type: 'connector',
        x: 205,
        y: 244,
        width: 75,
        height: 2,
        text: 'TLS',
        fillColor: 'transparent',
        fillStyle: 'none',
        strokeColor: '#94a3b8',
        routing: 'orthogonal',
        endArrow: 'arrow',
        startBinding: { elementId: client.id, port: 'right' },
        endBinding: { elementId: lb.id, port: 'left' },
      });
      const c2 = baseEl({
        type: 'connector',
        x: 435,
        y: 147,
        width: 85,
        height: 97,
        text: 'HTTP',
        fillColor: 'transparent',
        fillStyle: 'none',
        strokeColor: '#34d399',
        routing: 'orthogonal',
        endArrow: 'arrow',
        startBinding: { elementId: lb.id, port: 'right' },
        endBinding: { elementId: api.id, port: 'left' },
      });
      const c3 = baseEl({
        type: 'connector',
        x: 435,
        y: 244,
        width: 85,
        height: 93,
        text: 'Tasks',
        fillColor: 'transparent',
        fillStyle: 'none',
        strokeColor: '#fbbf24',
        routing: 'orthogonal',
        endArrow: 'arrow',
        startBinding: { elementId: lb.id, port: 'right' },
        endBinding: { elementId: worker.id, port: 'left' },
      });
      const c4 = baseEl({
        type: 'connector',
        x: 685,
        y: 147,
        width: 85,
        height: 2,
        text: 'SQL',
        fillColor: 'transparent',
        fillStyle: 'none',
        strokeColor: '#2dd4bf',
        routing: 'orthogonal',
        endArrow: 'arrow',
        startBinding: { elementId: api.id, port: 'right' },
        endBinding: { elementId: db.id, port: 'left' },
      });
      const c5 = baseEl({
        type: 'connector',
        x: 685,
        y: 337,
        width: 80,
        height: 2,
        text: 'Events',
        fillColor: 'transparent',
        fillStyle: 'none',
        strokeColor: '#f472b6',
        strokeDash: 'dashed',
        routing: 'orthogonal',
        endArrow: 'arrow',
        startBinding: { elementId: worker.id, port: 'right' },
        endBinding: { elementId: queue.id, port: 'left' },
      });
      return [client, lb, api, worker, db, queue, c1, c2, c3, c4, c5];
    },
  },
  {
    id: 'tpl-flowchart',
    title: 'Decision Flowchart',
    description: 'Start, validation, branching decision, retry loop, and completion.',
    category: 'Flowchart',
    renderStyle: 'crisp',
    buildElements: () => {
      const start = baseEl({
        id: 'fc-start',
        type: 'rounded-rect',
        x: 270,
        y: 50,
        width: 160,
        height: 60,
        text: 'Start Request',
        borderRadius: 30,
        strokeColor: '#10b981',
        fillColor: 'rgba(16, 185, 129, 0.16)',
      });
      const validate = baseEl({
        id: 'fc-val',
        type: 'rect',
        x: 265,
        y: 165,
        width: 170,
        height: 74,
        text: 'Validate Payload',
        strokeColor: '#38bdf8',
        fillColor: 'rgba(56, 189, 248, 0.14)',
      });
      const decide = baseEl({
        id: 'fc-dec',
        type: 'diamond',
        x: 265,
        y: 295,
        width: 170,
        height: 112,
        text: 'Valid Input?',
        strokeColor: '#f59e0b',
        fillColor: 'rgba(245, 158, 11, 0.16)',
      });
      const success = baseEl({
        id: 'fc-ok',
        type: 'rounded-rect',
        x: 100,
        y: 470,
        width: 165,
        height: 74,
        text: 'Execute & Save',
        borderRadius: 12,
        strokeColor: '#34d399',
        fillColor: 'rgba(52, 211, 153, 0.16)',
      });
      const err = baseEl({
        id: 'fc-err',
        type: 'rounded-rect',
        x: 440,
        y: 470,
        width: 165,
        height: 74,
        text: 'Return 400 Error',
        borderRadius: 12,
        strokeColor: '#ef4444',
        fillColor: 'rgba(239, 68, 68, 0.15)',
      });
      return [
        start,
        validate,
        decide,
        success,
        err,
        baseEl({
          type: 'connector',
          x: 350,
          y: 110,
          width: 2,
          height: 55,
          text: '',
          fillColor: 'transparent',
          fillStyle: 'none',
          strokeColor: '#94a3b8',
          routing: 'orthogonal',
          endArrow: 'arrow',
          startBinding: { elementId: start.id, port: 'bottom' },
          endBinding: { elementId: validate.id, port: 'top' },
        }),
        baseEl({
          type: 'connector',
          x: 350,
          y: 239,
          width: 2,
          height: 56,
          text: '',
          fillColor: 'transparent',
          fillStyle: 'none',
          strokeColor: '#94a3b8',
          routing: 'orthogonal',
          endArrow: 'arrow',
          startBinding: { elementId: validate.id, port: 'bottom' },
          endBinding: { elementId: decide.id, port: 'top' },
        }),
        baseEl({
          type: 'connector',
          x: 182,
          y: 351,
          width: 83,
          height: 119,
          text: 'Yes',
          fillColor: 'transparent',
          fillStyle: 'none',
          strokeColor: '#34d399',
          routing: 'orthogonal',
          endArrow: 'arrow',
          startBinding: { elementId: decide.id, port: 'left' },
          endBinding: { elementId: success.id, port: 'top' },
        }),
        baseEl({
          type: 'connector',
          x: 435,
          y: 351,
          width: 87,
          height: 119,
          text: 'No',
          fillColor: 'transparent',
          fillStyle: 'none',
          strokeColor: '#ef4444',
          routing: 'orthogonal',
          endArrow: 'arrow',
          startBinding: { elementId: decide.id, port: 'right' },
          endBinding: { elementId: err.id, port: 'top' },
        }),
      ];
    },
  },
  {
    id: 'tpl-erd',
    title: 'Entity Relationship (ERD)',
    description: 'Relational data model with UML class entities and cardinality links.',
    category: 'Data',
    renderStyle: 'crisp',
    buildElements: () => {
      const users = baseEl({
        id: 'erd-users',
        type: 'uml-class',
        x: 70,
        y: 120,
        width: 210,
        height: 135,
        text: 'Users',
        subtext: '+ id: uuid [PK]\n+ email: string\n+ name: string',
        strokeColor: '#818cf8',
        fillColor: 'rgba(129, 140, 248, 0.14)',
      });
      const workspaces = baseEl({
        id: 'erd-ws',
        type: 'uml-class',
        x: 370,
        y: 120,
        width: 220,
        height: 135,
        text: 'Workspaces',
        subtext: '+ id: uuid [PK]\n+ owner_id: uuid [FK]\n+ title: string',
        strokeColor: '#38bdf8',
        fillColor: 'rgba(56, 189, 248, 0.14)',
      });
      const docs = baseEl({
        id: 'erd-docs',
        type: 'uml-class',
        x: 680,
        y: 120,
        width: 220,
        height: 135,
        text: 'Documents',
        subtext: '+ id: uuid [PK]\n+ workspace_id: uuid [FK]\n+ kind: note | canvas',
        strokeColor: '#34d399',
        fillColor: 'rgba(52, 211, 153, 0.14)',
      });
      return [
        users,
        workspaces,
        docs,
        baseEl({
          type: 'connector',
          x: 280,
          y: 187,
          width: 90,
          height: 2,
          text: '1 : N',
          fillColor: 'transparent',
          fillStyle: 'none',
          strokeColor: '#94a3b8',
          routing: 'orthogonal',
          endArrow: 'arrow',
          startBinding: { elementId: users.id, port: 'right' },
          endBinding: { elementId: workspaces.id, port: 'left' },
        }),
        baseEl({
          type: 'connector',
          x: 590,
          y: 187,
          width: 90,
          height: 2,
          text: '1 : N',
          fillColor: 'transparent',
          fillStyle: 'none',
          strokeColor: '#94a3b8',
          routing: 'orthogonal',
          endArrow: 'arrow',
          startBinding: { elementId: workspaces.id, port: 'right' },
          endBinding: { elementId: docs.id, port: 'left' },
        }),
      ];
    },
  },
  {
    id: 'tpl-mindmap',
    title: 'Mind Map',
    description: 'Hand-drawn central concept branching into 4 curved topic nodes.',
    category: 'Brainstorm',
    renderStyle: 'sketch',
    buildElements: () => {
      const center = baseEl({
        id: 'mm-core',
        type: 'ellipse',
        x: 340,
        y: 190,
        width: 200,
        height: 110,
        text: 'Core Concept',
        renderStyle: 'sketch',
        strokeColor: '#818cf8',
        fillColor: 'rgba(129, 140, 248, 0.2)',
      });
      const b1 = baseEl({
        id: 'mm-b1',
        type: 'rounded-rect',
        x: 70,
        y: 70,
        width: 170,
        height: 76,
        text: 'User Problem',
        borderRadius: 14,
        renderStyle: 'sketch',
        strokeColor: '#f59e0b',
        fillColor: 'rgba(251, 191, 36, 0.2)',
      });
      const b2 = baseEl({
        id: 'mm-b2',
        type: 'rounded-rect',
        x: 70,
        y: 330,
        width: 170,
        height: 76,
        text: 'Key Metrics',
        borderRadius: 14,
        renderStyle: 'sketch',
        strokeColor: '#f472b6',
        fillColor: 'rgba(244, 114, 182, 0.2)',
      });
      const b3 = baseEl({
        id: 'mm-b3',
        type: 'rounded-rect',
        x: 640,
        y: 70,
        width: 170,
        height: 76,
        text: 'Architecture',
        borderRadius: 14,
        renderStyle: 'sketch',
        strokeColor: '#34d399',
        fillColor: 'rgba(52, 211, 153, 0.2)',
      });
      const b4 = baseEl({
        id: 'mm-b4',
        type: 'rounded-rect',
        x: 640,
        y: 330,
        width: 170,
        height: 76,
        text: 'Launch Plan',
        borderRadius: 14,
        renderStyle: 'sketch',
        strokeColor: '#38bdf8',
        fillColor: 'rgba(56, 189, 248, 0.2)',
      });
      return [
        center,
        b1,
        b2,
        b3,
        b4,
        baseEl({
          type: 'connector',
          x: 240,
          y: 108,
          width: 100,
          height: 137,
          text: '',
          renderStyle: 'sketch',
          fillColor: 'transparent',
          fillStyle: 'none',
          strokeColor: '#f59e0b',
          routing: 'curved',
          endArrow: 'arrow',
          startBinding: { elementId: center.id, port: 'left' },
          endBinding: { elementId: b1.id, port: 'right' },
        }),
        baseEl({
          type: 'connector',
          x: 240,
          y: 245,
          width: 100,
          height: 123,
          text: '',
          renderStyle: 'sketch',
          fillColor: 'transparent',
          fillStyle: 'none',
          strokeColor: '#f472b6',
          routing: 'curved',
          endArrow: 'arrow',
          startBinding: { elementId: center.id, port: 'left' },
          endBinding: { elementId: b2.id, port: 'right' },
        }),
        baseEl({
          type: 'connector',
          x: 540,
          y: 108,
          width: 100,
          height: 137,
          text: '',
          renderStyle: 'sketch',
          fillColor: 'transparent',
          fillStyle: 'none',
          strokeColor: '#34d399',
          routing: 'curved',
          endArrow: 'arrow',
          startBinding: { elementId: center.id, port: 'right' },
          endBinding: { elementId: b3.id, port: 'left' },
        }),
        baseEl({
          type: 'connector',
          x: 540,
          y: 245,
          width: 100,
          height: 123,
          text: '',
          renderStyle: 'sketch',
          fillColor: 'transparent',
          fillStyle: 'none',
          strokeColor: '#38bdf8',
          routing: 'curved',
          endArrow: 'arrow',
          startBinding: { elementId: center.id, port: 'right' },
          endBinding: { elementId: b4.id, port: 'left' },
        }),
      ];
    },
  },
  {
    id: 'tpl-kanban',
    title: 'Kanban Board',
    description: 'Three presentation frames (Backlog, In Progress, Done) with sticky cards.',
    category: 'Planning',
    renderStyle: 'sketch',
    buildElements: () => {
      const f1 = baseEl({
        type: 'frame',
        x: 40,
        y: 40,
        width: 260,
        height: 440,
        text: 'Backlog',
        renderStyle: 'crisp',
        strokeColor: '#64748b',
        strokeDash: 'dashed',
        fillColor: 'rgba(148, 163, 184, 0.05)',
        textAlign: 'left',
      });
      const f2 = baseEl({
        type: 'frame',
        x: 340,
        y: 40,
        width: 260,
        height: 440,
        text: 'In Progress',
        renderStyle: 'crisp',
        strokeColor: '#818cf8',
        strokeDash: 'dashed',
        fillColor: 'rgba(129, 140, 248, 0.05)',
        textAlign: 'left',
      });
      const f3 = baseEl({
        type: 'frame',
        x: 640,
        y: 40,
        width: 260,
        height: 440,
        text: 'Done',
        renderStyle: 'crisp',
        strokeColor: '#34d399',
        strokeDash: 'dashed',
        fillColor: 'rgba(52, 211, 153, 0.05)',
        textAlign: 'left',
      });
      const s1 = baseEl({
        type: 'sticky',
        x: 70,
        y: 95,
        width: 200,
        height: 120,
        text: 'Define API contracts and schema migrations',
        renderStyle: 'sketch',
        strokeColor: '#f59e0b',
        fillColor: 'rgba(251, 191, 36, 0.24)',
        fillStyle: 'solid',
      });
      const s2 = baseEl({
        type: 'sticky',
        x: 70,
        y: 235,
        width: 200,
        height: 120,
        text: 'Design dark & light visual tokens',
        renderStyle: 'sketch',
        strokeColor: '#f472b6',
        fillColor: 'rgba(244, 114, 182, 0.22)',
        fillStyle: 'solid',
      });
      const s3 = baseEl({
        type: 'sticky',
        x: 370,
        y: 95,
        width: 200,
        height: 120,
        text: 'Build interactive canvas & live note embeds',
        renderStyle: 'sketch',
        strokeColor: '#38bdf8',
        fillColor: 'rgba(56, 189, 248, 0.22)',
        fillStyle: 'solid',
      });
      const s4 = baseEl({
        type: 'sticky',
        x: 670,
        y: 95,
        width: 200,
        height: 120,
        text: 'Ship initial workspace & keyboard palette',
        renderStyle: 'sketch',
        strokeColor: '#34d399',
        fillColor: 'rgba(52, 211, 153, 0.22)',
        fillStyle: 'solid',
      });
      return [f1, f2, f3, s1, s2, s3, s4];
    },
  },
];

export const NOTE_TEMPLATES: NoteTemplate[] = [
  {
    id: 'note-tpl-daily',
    title: 'Daily Note',
    description: 'Focus goals, task checklist, and quick notes with frontmatter.',
    buildContent: (title) => {
      const dateStr = title || new Date().toISOString().slice(0, 10);
      return `---
date: ${dateStr}
status: Active
type: Daily
---

# ${dateStr}

#daily #journal

## Today's Priorities
- [ ] Top priority task
- [ ] Review [[Welcome]] or open diagrams

## Notes & Reflections
- 

## Tomorrow
- [ ] Follow up on open items
`;
    },
  },
  {
    id: 'note-tpl-meeting',
    title: 'Meeting Notes',
    description: 'Agenda, attendees, key decisions, and action items.',
    buildContent: (title) => {
      const dateStr = new Date().toISOString().slice(0, 10);
      return `---
date: ${dateStr}
status: Scheduled
type: Meeting
---

# ${title || 'Meeting Notes'}

#meeting #notes

## Attendees
- 

## Agenda
1. Context & goals
2. Open blockers

## Decisions
> [!NOTE] Decision Summary
> Record key agreements and owners here.

## Action Items
- [ ] Follow-up action 1
- [ ] Follow-up action 2
`;
    },
  },
  {
    id: 'note-tpl-rfc',
    title: 'Architecture RFC',
    description: 'Context, proposed design, tradeoffs, and diagram embed.',
    buildContent: (title) => {
      const dateStr = new Date().toISOString().slice(0, 10);
      return `---
date: ${dateStr}
status: Draft
priority: High
---

# ${title || 'Architecture RFC'}

#architecture #rfc

## Context & Problem
Describe the motivation and constraints.

## Proposed Design
Link related specs like [[System Architecture]] or embed a canvas:

\`\`\`mermaid
flowchart LR
  Client[Client] --> Gateway[API Gateway]
  Gateway --> Service[Core Service]
  Service --> DB[(Database)]
\`\`\`

## Tradeoffs & Risks
- **Latency**: Target $p_{99} < 50\\text{ms}$
- **Reliability**: Graceful degradation on upstream timeout
`;
    },
  },
  {
    id: 'note-tpl-brief',
    title: 'Project Brief',
    description: 'Goals, scope, milestones, and success metrics.',
    buildContent: (title) => {
      const dateStr = new Date().toISOString().slice(0, 10);
      return `---
date: ${dateStr}
status: Planning
priority: Medium
---

# ${title || 'Project Brief'}

#planning #project

## Objective
Summarize what this project achieves and why it matters now.

## Scope
- **In Scope**: Core deliverables
- **Out of Scope**: Deferred work

## Milestones
- [ ] Milestone 1: Research & Diagramming
- [ ] Milestone 2: Implementation
- [ ] Milestone 3: Launch & Review
`;
    },
  },
];
