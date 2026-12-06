# Slatework

**Visual Notes & Diagrams Studio** — combining expressive freehand sketching, structured vector diagramming, and connected Markdown knowledge management in one calm workspace.

## Features

- **Dual-Engine Infinite Canvas**: Switch any shape or canvas seamlessly between **Sketch** (deterministic hand-drawn strokes and hachure fills) and **Vector** (crisp geometric diagrams).
- **Diagramming & Magnetic Connectors**: 20 shape types (flowchart, UML class, server, database, client, queue, cloud, sticky notes, frames, linked note cards), 4 magnetic connection ports, orthogonal/curved/straight routing, smart alignment guides, snap-to-grid, and a toggleable minimap.
- **Shape Library & Context Inspector**: Drag-and-drop or click-to-insert shapes across 4 categories; customize stroke, fill, patterns, typography, layout, layers, and note links from the collapsible Inspector.
- **Connected Markdown Notes**: Write in `Edit`, `Split`, or `Read` mode with live `[[WikiLink]]` and `![[Canvas]]` autocomplete, interactive task checklists, callouts, tables, and live embedded canvases.
- **Interactive Knowledge Graph**: Force-directed network visualizing notes, canvases, and `#tags` with live search, neighbor highlighting, and physics controls.
- **Split View & Command Palette**: Work side by side with a resizable split divider, jump anywhere with `Ctrl+K`, toggle Dark/Light themes, and export to `.svg`, `.png`, `.xml`, `.md`, or `.json`.

## Tech Stack

- **React 19** + **TypeScript** + **Vite**
- **Tailwind CSS v4**
- **Zustand** (with `localStorage` persistence)
- **Rough.js** & **Lucide Icons**

## Getting Started

```bash
npm install
npm run dev
```

### Production Build

```bash
npm run build
```
