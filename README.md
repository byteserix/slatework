# Slatework

[![CI](https://github.com/byteserix/slatework/actions/workflows/ci.yml/badge.svg)](https://github.com/byteserix/slatework/actions/workflows/ci.yml)

**Visual Notes & Diagrams Studio** — combining expressive freehand sketching, structured vector diagramming, and connected Markdown knowledge management in one calm workspace.  
*Built by [ByteSerix](https://byteserix-hub.vercel.app).*

**Live App:** https://slatework-coral.vercel.app

## Features

- **Dual-Engine Infinite Canvas**: Switch any shape or canvas seamlessly between **Sketch** (deterministic hand-drawn strokes and hachure fills) and **Vector** (crisp geometric diagrams).
- **Diagramming & Magnetic Connectors**: 20 shape types (flowchart, UML class, server, database, client, queue, cloud, sticky notes, frames, linked note cards), 4 magnetic connection ports, orthogonal/curved/straight routing, smart alignment guides, snap-to-grid, and a toggleable minimap.
- **Shape Library & Context Inspector**: Drag-and-drop or click-to-insert shapes across 4 categories; customize stroke, fill, patterns, typography, layout, layers, and note links from the collapsible Inspector.
- **Connected Markdown Notes**: Write in `Edit`, `Split`, or `Read` mode with live `[[WikiLink]]` and `![[Canvas]]` autocomplete, interactive task checklists, callouts, tables, KaTeX math, syntax highlighting, and live embedded canvases.
- **Power Suite**: Templates, Mermaid import/export, auto-layout, optional AI assistant, zero-backend Yjs live collaboration, snapshots, presentation mode, and local disk folder sync.
- **Interactive Knowledge Graph**: Force-directed network visualizing notes, canvases, and `#tags` with live search, neighbor highlighting, and physics controls.
- **Split View & Command Palette**: Work side by side with a resizable split divider, jump anywhere with `Ctrl+K`, toggle Dark/Light themes, and export to `.svg`, `.png`, `.xml`, `.md`, or `.json`.

## Tech Stack

- **React 19** + **TypeScript** + **Vite**
- **Tailwind CSS v4**
- **Zustand** (with `localStorage` persistence)
- **Rough.js**, **Yjs**, **KaTeX**, **highlight.js** & **Lucide Icons**

## Getting Started

```bash
npm ci
npm run dev
```

### Production Build

```bash
npm run build
```

## License

MIT — © 2026 ByteSerix
