import { CanvasDocument, NoteDocument, VaultFolder } from '../types';

export const STARTER_FOLDERS: VaultFolder[] = [
  { id: 'folder-guide', name: 'Guides', parentId: null, collapsed: false },
  { id: 'folder-arch', name: 'Architecture', parentId: null, collapsed: false },
  { id: 'folder-projects', name: 'Projects', parentId: null, collapsed: false },
];

export const STARTER_NOTES: NoteDocument[] = [
  {
    id: 'note-welcome',
    title: 'Welcome',
    folderId: 'folder-guide',
    tags: ['getting-started', 'guide'],
    updatedAt: Date.now() - 1000 * 60 * 5,
    content: `---
status: Active
priority: High
owner: Workspace
---

# Welcome to Slatework

#getting-started #guide

**Slatework** brings three complementary workflows together in one calm studio:
- **Freehand Sketching**: Expressive hand-drawn shapes, sticky notes, freehand ink, and rapid idea boards.
- **Structured Diagrams**: Precision vector architecture, magnetic connection ports, orthogonal connectors, UML/cloud blocks, and XML export.
- **Connected Notes**: Bidirectional \`[[WikiLinks]]\`, \`#tag\` filtering, an interactive Knowledge Graph, KaTeX math ($p_{99} < 50\\text{ms}$), and live \`![[Canvas]]\` embeds.

> [!TIP] Quick Tip
> Switch to **Split** view in the top bar to sketch diagrams on the left while reading notes on the right. Press \`Ctrl+K\` for commands or \`Ctrl+Shift+F\` for global search.

## Getting Started
- [x] Explore the workspace and toggle dark or light mode
- [ ] Review [[System Architecture]] and its linked diagram
- [ ] Update milestones inside [[Product Roadmap]]
- [ ] Browse connections between notes and canvases in Graph view

## Quick Flow Preview
\`\`\`mermaid
flowchart LR
  Idea(Idea) --> Sketch(Sketch Board)
  Sketch --> Spec[Markdown Spec]
  Spec --> Ship((Ship))
\`\`\`

## Related Notes
- Technical platform overview: [[System Architecture]]
- Quarterly milestones & tasks: [[Product Roadmap]]

## Live Embedded Diagram
![[Architecture Diagram]]
`,
  },
  {
    id: 'note-arch',
    title: 'System Architecture',
    folderId: 'folder-arch',
    tags: ['architecture', 'design'],
    updatedAt: Date.now() - 1000 * 60 * 18,
    content: `# System Architecture

#architecture #design

This document outlines the high-level distributed service topology and data flow across core platform components.

> [!NOTE] Live Sync
> Nodes on the canvas below link directly to notes in this workspace. Click any node and open the right Inspector to switch between Sketch and Vector styles or link a note.

## Core Components
1. **Client Layer**: Web and desktop clients connect over HTTPS and WebSockets.
2. **[[API Gateway]]**: Handles authentication, rate limiting, and upstream routing.
3. **Auth & Core Services**: Domain-isolated microservices.
4. **[[Database Schema]]**: Primary PostgreSQL datastore paired with an asynchronous Event Bus.

## Topology Overview
![[Architecture Diagram]]
`,
  },
  {
    id: 'note-gateway',
    title: 'API Gateway',
    folderId: 'folder-arch',
    tags: ['architecture', 'backend'],
    updatedAt: Date.now() - 1000 * 60 * 42,
    content: `# API Gateway

#architecture #backend

All external client traffic passes through a unified edge gateway before reaching downstream services in [[System Architecture]].

## Responsibilities
- JWT signature verification and session enforcement
- Token-bucket rate limiting at 120 req/sec per client
- Distributed trace ID injection and structured request logging

\`\`\`typescript
export interface GatewayRoute {
  path: string;
  upstream: 'auth-service' | 'core-api';
  rateLimitPerMin: number;
  requireAuth: boolean;
}

export const routes: GatewayRoute[] = [
  { path: '/api/v1/auth/*', upstream: 'auth-service', rateLimitPerMin: 60, requireAuth: false },
  { path: '/api/v1/workspace/*', upstream: 'core-api', rateLimitPerMin: 300, requireAuth: true },
];
\`\`\`

> [!WARNING] Security Note
> Internal service-to-service mTLS certificates must rotate automatically every 24 hours.
`,
  },
  {
    id: 'note-db',
    title: 'Database Schema',
    folderId: 'folder-arch',
    tags: ['architecture', 'database'],
    updatedAt: Date.now() - 1000 * 60 * 65,
    content: `# Database Schema

#architecture #database

The PostgreSQL schema persists workspace state for Core API and Auth services defined in [[System Architecture]].

## Core Tables

| Table | Primary Key | Purpose | Relation |
| :--- | :--- | :--- | :--- |
| \`users\` | \`uuid\` | User profiles | 1:N \`workspaces\` |
| \`workspaces\` | \`uuid\` | Folder and canvas collections | 1:N \`documents\` |
| \`documents\` | \`uuid\` | Markdown notes and canvas JSON | N:M \`tags\` |
| \`outbox_events\` | \`bigint\` | Event Bus outbox stream | Async consumers |

## Indexing Strategy
- Composite index on \`documents(workspace_id, updated_at DESC)\` for instant workspace loading.
- \`GIN\` index for tag arrays and full-text search.
`,
  },
  {
    id: 'note-roadmap',
    title: 'Product Roadmap',
    folderId: 'folder-projects',
    tags: ['planning', 'product'],
    updatedAt: Date.now() - 1000 * 60 * 90,
    content: `# Product Roadmap

#planning #product

Q4 milestones and brainstorm notes for the unified visual workspace.

## Active Tasks
- [x] Dual rendering engine (Freehand Sketch + Crisp Vector)
- [x] Magnetic ports and orthogonal auto-routing connectors
- [x] Bidirectional \`[[WikiLinks]]\` and live \`![[Canvas]]\` embeds
- [ ] Real-time CRDT multi-user collaboration
- [ ] Custom shape packs and plugin API

## Linked References
- Overview: [[Welcome]]
- Technical blueprint: [[System Architecture]]

## Idea Board Preview
![[Idea Board]]
`,
  },
];

export const STARTER_CANVASES: CanvasDocument[] = [
  {
    id: 'canvas-arch',
    title: 'Architecture Diagram',
    folderId: 'folder-arch',
    background: 'transparent',
    gridType: 'dots',
    gridSize: 20,
    snapToGrid: true,
    defaultRenderStyle: 'crisp',
    viewport: { x: 42, y: 40, zoom: 0.78 },
    updatedAt: Date.now() - 1000 * 60 * 10,
    elements: [
      {
        id: 'arch-frame-1',
        type: 'frame',
        x: 30,
        y: 20,
        width: 960,
        height: 540,
        text: 'Microservice Platform Architecture',
        renderStyle: 'crisp',
        roughness: 0,
        seed: 101,
        strokeColor: '#475569',
        fillColor: 'rgba(99, 102, 241, 0.04)',
        fillStyle: 'solid',
        strokeWidth: 1.5,
        strokeDash: 'dashed',
        opacity: 1,
        fontFamily: 'sans',
        fontSize: 13,
        textAlign: 'left',
      },
      {
        id: 'arch-client',
        type: 'client',
        x: 70,
        y: 210,
        width: 150,
        height: 92,
        text: 'Web & Mobile Client',
        subtext: 'React + WSS',
        renderStyle: 'crisp',
        roughness: 0,
        seed: 102,
        strokeColor: '#38bdf8',
        fillColor: 'rgba(56, 189, 248, 0.14)',
        fillStyle: 'solid',
        strokeWidth: 2,
        strokeDash: 'solid',
        opacity: 1,
        fontFamily: 'sans',
        fontSize: 14,
        textAlign: 'center',
      },
      {
        id: 'arch-gateway',
        type: 'server',
        x: 310,
        y: 205,
        width: 170,
        height: 102,
        text: 'API Gateway',
        subtext: 'JWT · Rate Limit',
        renderStyle: 'crisp',
        roughness: 0,
        seed: 103,
        strokeColor: '#818cf8',
        fillColor: 'rgba(129, 140, 248, 0.16)',
        fillStyle: 'solid',
        strokeWidth: 2,
        strokeDash: 'solid',
        opacity: 1,
        fontFamily: 'sans',
        fontSize: 14,
        textAlign: 'center',
        linkedNoteId: 'note-gateway',
      },
      {
        id: 'arch-auth',
        type: 'rounded-rect',
        x: 565,
        y: 105,
        width: 175,
        height: 88,
        text: 'Auth Service',
        subtext: 'OAuth2 / OIDC',
        renderStyle: 'crisp',
        roughness: 0,
        seed: 104,
        strokeColor: '#a78bfa',
        fillColor: 'rgba(167, 139, 250, 0.15)',
        fillStyle: 'solid',
        strokeWidth: 2,
        strokeDash: 'solid',
        opacity: 1,
        borderRadius: 12,
        fontFamily: 'sans',
        fontSize: 14,
        textAlign: 'center',
      },
      {
        id: 'arch-core',
        type: 'rounded-rect',
        x: 565,
        y: 300,
        width: 175,
        height: 88,
        text: 'Core API',
        subtext: 'GraphQL + REST',
        renderStyle: 'crisp',
        roughness: 0,
        seed: 105,
        strokeColor: '#34d399',
        fillColor: 'rgba(52, 211, 153, 0.15)',
        fillStyle: 'solid',
        strokeWidth: 2,
        strokeDash: 'solid',
        opacity: 1,
        borderRadius: 12,
        fontFamily: 'sans',
        fontSize: 14,
        textAlign: 'center',
      },
      {
        id: 'arch-db',
        type: 'database',
        x: 825,
        y: 110,
        width: 135,
        height: 105,
        text: 'PostgreSQL',
        subtext: 'Primary Store',
        renderStyle: 'crisp',
        roughness: 0,
        seed: 106,
        strokeColor: '#2dd4bf',
        fillColor: 'rgba(45, 212, 191, 0.15)',
        fillStyle: 'solid',
        strokeWidth: 2,
        strokeDash: 'solid',
        opacity: 1,
        fontFamily: 'sans',
        fontSize: 14,
        textAlign: 'center',
        linkedNoteId: 'note-db',
      },
      {
        id: 'arch-queue',
        type: 'queue',
        x: 820,
        y: 305,
        width: 145,
        height: 82,
        text: 'Event Bus',
        subtext: 'Kafka / Streams',
        renderStyle: 'crisp',
        roughness: 0,
        seed: 107,
        strokeColor: '#fbbf24',
        fillColor: 'rgba(251, 191, 36, 0.15)',
        fillStyle: 'solid',
        strokeWidth: 2,
        strokeDash: 'solid',
        opacity: 1,
        fontFamily: 'sans',
        fontSize: 14,
        textAlign: 'center',
      },
      {
        id: 'arch-notecard-1',
        type: 'note-card',
        x: 60,
        y: 385,
        width: 245,
        height: 140,
        text: 'System Architecture',
        renderStyle: 'crisp',
        roughness: 0,
        seed: 108,
        strokeColor: '#6366f1',
        fillColor: 'rgba(99, 102, 241, 0.12)',
        fillStyle: 'solid',
        strokeWidth: 1.5,
        strokeDash: 'solid',
        opacity: 1,
        fontFamily: 'sans',
        fontSize: 13,
        textAlign: 'left',
        linkedNoteId: 'note-arch',
      },
      {
        id: 'arch-notecard-2',
        type: 'note-card',
        x: 340,
        y: 385,
        width: 245,
        height: 140,
        text: 'Database Schema',
        renderStyle: 'crisp',
        roughness: 0,
        seed: 109,
        strokeColor: '#14b8a6',
        fillColor: 'rgba(20, 184, 166, 0.12)',
        fillStyle: 'solid',
        strokeWidth: 1.5,
        strokeDash: 'solid',
        opacity: 1,
        fontFamily: 'sans',
        fontSize: 13,
        textAlign: 'left',
        linkedNoteId: 'note-db',
      },
      {
        id: 'arch-conn-1',
        type: 'connector',
        x: 220,
        y: 256,
        width: 90,
        height: 2,
        text: 'HTTPS',
        renderStyle: 'crisp',
        roughness: 0,
        seed: 110,
        strokeColor: '#94a3b8',
        fillColor: 'transparent',
        fillStyle: 'none',
        strokeWidth: 2,
        strokeDash: 'solid',
        opacity: 1,
        fontFamily: 'mono',
        fontSize: 11,
        textAlign: 'center',
        routing: 'orthogonal',
        startArrow: 'none',
        endArrow: 'arrow',
        startBinding: { elementId: 'arch-client', port: 'right' },
        endBinding: { elementId: 'arch-gateway', port: 'left' },
      },
      {
        id: 'arch-conn-2',
        type: 'connector',
        x: 480,
        y: 149,
        width: 85,
        height: 107,
        text: 'Auth',
        renderStyle: 'crisp',
        roughness: 0,
        seed: 111,
        strokeColor: '#a78bfa',
        fillColor: 'transparent',
        fillStyle: 'none',
        strokeWidth: 2,
        strokeDash: 'solid',
        opacity: 1,
        fontFamily: 'mono',
        fontSize: 11,
        textAlign: 'center',
        routing: 'orthogonal',
        startArrow: 'none',
        endArrow: 'arrow',
        startBinding: { elementId: 'arch-gateway', port: 'right' },
        endBinding: { elementId: 'arch-auth', port: 'left' },
      },
      {
        id: 'arch-conn-3',
        type: 'connector',
        x: 480,
        y: 256,
        width: 85,
        height: 88,
        text: 'gRPC',
        renderStyle: 'crisp',
        roughness: 0,
        seed: 112,
        strokeColor: '#34d399',
        fillColor: 'transparent',
        fillStyle: 'none',
        strokeWidth: 2,
        strokeDash: 'solid',
        opacity: 1,
        fontFamily: 'mono',
        fontSize: 11,
        textAlign: 'center',
        routing: 'orthogonal',
        startArrow: 'none',
        endArrow: 'arrow',
        startBinding: { elementId: 'arch-gateway', port: 'right' },
        endBinding: { elementId: 'arch-core', port: 'left' },
      },
      {
        id: 'arch-conn-4',
        type: 'connector',
        x: 740,
        y: 162,
        width: 85,
        height: 182,
        text: 'SQL',
        renderStyle: 'crisp',
        roughness: 0,
        seed: 113,
        strokeColor: '#2dd4bf',
        fillColor: 'transparent',
        fillStyle: 'none',
        strokeWidth: 2,
        strokeDash: 'solid',
        opacity: 1,
        fontFamily: 'mono',
        fontSize: 11,
        textAlign: 'center',
        routing: 'orthogonal',
        startArrow: 'none',
        endArrow: 'arrow',
        startBinding: { elementId: 'arch-core', port: 'right' },
        endBinding: { elementId: 'arch-db', port: 'left' },
      },
      {
        id: 'arch-conn-5',
        type: 'connector',
        x: 740,
        y: 344,
        width: 80,
        height: 2,
        text: 'Async',
        renderStyle: 'crisp',
        roughness: 0,
        seed: 114,
        strokeColor: '#fbbf24',
        fillColor: 'transparent',
        fillStyle: 'none',
        strokeWidth: 2,
        strokeDash: 'dashed',
        opacity: 1,
        fontFamily: 'mono',
        fontSize: 11,
        textAlign: 'center',
        routing: 'orthogonal',
        startArrow: 'none',
        endArrow: 'arrow',
        startBinding: { elementId: 'arch-core', port: 'right' },
        endBinding: { elementId: 'arch-queue', port: 'left' },
      },
    ],
  },
  {
    id: 'canvas-brainstorm',
    title: 'Idea Board',
    folderId: 'folder-projects',
    background: 'transparent',
    gridType: 'dots',
    gridSize: 20,
    snapToGrid: false,
    defaultRenderStyle: 'sketch',
    viewport: { x: 80, y: 60, zoom: 0.92 },
    updatedAt: Date.now() - 1000 * 60 * 35,
    elements: [
      {
        id: 'sketch-frame-1',
        type: 'frame',
        x: 35,
        y: 25,
        width: 860,
        height: 495,
        text: 'Product Brainstorm',
        renderStyle: 'sketch',
        roughness: 1.8,
        seed: 201,
        strokeColor: '#818cf8',
        fillColor: 'rgba(129, 140, 248, 0.04)',
        fillStyle: 'none',
        strokeWidth: 1.8,
        strokeDash: 'dashed',
        opacity: 1,
        fontFamily: 'sketch',
        fontSize: 20,
        textAlign: 'left',
      },
      {
        id: 'sketch-title',
        type: 'text',
        x: 70,
        y: 72,
        width: 340,
        height: 46,
        text: 'One Calm Space to Think',
        renderStyle: 'sketch',
        roughness: 1.5,
        seed: 202,
        strokeColor: '#f59e0b',
        fillColor: 'transparent',
        fillStyle: 'none',
        strokeWidth: 2,
        strokeDash: 'solid',
        opacity: 1,
        fontFamily: 'sketch',
        fontSize: 28,
        textAlign: 'left',
      },
      {
        id: 'sketch-sticky-1',
        type: 'sticky',
        x: 75,
        y: 145,
        width: 195,
        height: 145,
        text: 'Fast hand-drawn sketches should feel effortless and immediate.',
        renderStyle: 'sketch',
        roughness: 1.6,
        seed: 203,
        strokeColor: '#f59e0b',
        fillColor: 'rgba(251, 191, 36, 0.25)',
        fillStyle: 'hachure',
        strokeWidth: 2,
        strokeDash: 'solid',
        opacity: 1,
        fontFamily: 'sketch',
        fontSize: 19,
        textAlign: 'center',
      },
      {
        id: 'sketch-diamond-1',
        type: 'diamond',
        x: 345,
        y: 155,
        width: 175,
        height: 125,
        text: 'Diagram or Note?',
        renderStyle: 'sketch',
        roughness: 2.0,
        seed: 204,
        strokeColor: '#38bdf8',
        fillColor: 'rgba(56, 189, 248, 0.2)',
        fillStyle: 'cross-hatch',
        strokeWidth: 2.2,
        strokeDash: 'solid',
        opacity: 1,
        fontFamily: 'sketch',
        fontSize: 19,
        textAlign: 'center',
      },
      {
        id: 'sketch-ellipse-1',
        type: 'ellipse',
        x: 615,
        y: 145,
        width: 210,
        height: 120,
        text: 'Both — Side by Side',
        renderStyle: 'sketch',
        roughness: 2.1,
        seed: 205,
        strokeColor: '#34d399',
        fillColor: 'rgba(52, 211, 153, 0.2)',
        fillStyle: 'hachure',
        strokeWidth: 2.2,
        strokeDash: 'solid',
        opacity: 1,
        fontFamily: 'sketch',
        fontSize: 19,
        textAlign: 'center',
      },
      {
        id: 'sketch-sticky-2',
        type: 'sticky',
        x: 110,
        y: 345,
        width: 210,
        height: 135,
        text: 'Bidirectional WikiLinks turn every shape into a living knowledge node.',
        renderStyle: 'sketch',
        roughness: 1.7,
        seed: 206,
        strokeColor: '#f472b6',
        fillColor: 'rgba(244, 114, 182, 0.22)',
        fillStyle: 'solid',
        strokeWidth: 2,
        strokeDash: 'solid',
        opacity: 1,
        fontFamily: 'sketch',
        fontSize: 18,
        textAlign: 'center',
      },
      {
        id: 'sketch-notecard',
        type: 'note-card',
        x: 420,
        y: 340,
        width: 270,
        height: 145,
        text: 'Product Roadmap',
        renderStyle: 'sketch',
        roughness: 1.6,
        seed: 207,
        strokeColor: '#a78bfa',
        fillColor: 'rgba(167, 139, 250, 0.16)',
        fillStyle: 'solid',
        strokeWidth: 2,
        strokeDash: 'solid',
        opacity: 1,
        fontFamily: 'sans',
        fontSize: 13,
        textAlign: 'left',
        linkedNoteId: 'note-roadmap',
      },
      {
        id: 'sketch-conn-1',
        type: 'connector',
        x: 270,
        y: 215,
        width: 75,
        height: 2,
        text: '',
        renderStyle: 'sketch',
        roughness: 2.0,
        seed: 208,
        strokeColor: '#f59e0b',
        fillColor: 'transparent',
        fillStyle: 'none',
        strokeWidth: 2.2,
        strokeDash: 'solid',
        opacity: 1,
        fontFamily: 'sketch',
        fontSize: 16,
        textAlign: 'center',
        routing: 'curved',
        startArrow: 'none',
        endArrow: 'arrow',
        startBinding: { elementId: 'sketch-sticky-1', port: 'right' },
        endBinding: { elementId: 'sketch-diamond-1', port: 'left' },
      },
      {
        id: 'sketch-conn-2',
        type: 'connector',
        x: 520,
        y: 210,
        width: 95,
        height: 10,
        text: 'Yes!',
        renderStyle: 'sketch',
        roughness: 2.0,
        seed: 209,
        strokeColor: '#34d399',
        fillColor: 'transparent',
        fillStyle: 'none',
        strokeWidth: 2.2,
        strokeDash: 'solid',
        opacity: 1,
        fontFamily: 'sketch',
        fontSize: 18,
        textAlign: 'center',
        routing: 'curved',
        startArrow: 'none',
        endArrow: 'arrow',
        startBinding: { elementId: 'sketch-diamond-1', port: 'right' },
        endBinding: { elementId: 'sketch-ellipse-1', port: 'left' },
      },
    ],
  },
];
