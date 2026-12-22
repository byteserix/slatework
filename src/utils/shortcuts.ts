export interface ShortcutDef {
  keys: string;
  label: string;
  category: 'Navigation' | 'Canvas Tools' | 'Editing & Layers' | 'View & Zoom' | 'Workspace';
}

export const KEYBOARD_SHORTCUTS: ShortcutDef[] = [
  // Navigation
  { keys: 'Alt + 1', label: 'Switch to Canvas view', category: 'Navigation' },
  { keys: 'Alt + 2', label: 'Switch to Split view', category: 'Navigation' },
  { keys: 'Alt + 3', label: 'Switch to Notes view', category: 'Navigation' },
  { keys: 'Alt + 4', label: 'Switch to Knowledge Graph', category: 'Navigation' },
  { keys: 'Ctrl + K', label: 'Open Command Palette', category: 'Navigation' },
  { keys: 'Ctrl + Shift + F', label: 'Global Search across notes & canvases', category: 'Navigation' },

  // Canvas Tools
  { keys: 'V', label: 'Select tool', category: 'Canvas Tools' },
  { keys: 'H / Space', label: 'Pan / Hand tool', category: 'Canvas Tools' },
  { keys: 'R / D / O', label: 'Rectangle / Diamond / Ellipse', category: 'Canvas Tools' },
  { keys: 'A / L', label: 'Connector / Line', category: 'Canvas Tools' },
  { keys: 'P', label: 'Freehand Pen', category: 'Canvas Tools' },
  { keys: 'T / S', label: 'Text / Sticky Note', category: 'Canvas Tools' },
  { keys: 'F / N', label: 'Frame / Note Card', category: 'Canvas Tools' },
  { keys: 'E', label: 'Eraser', category: 'Canvas Tools' },

  // Editing & Layers
  { keys: 'Ctrl + Z', label: 'Undo (Canvas & Notes)', category: 'Editing & Layers' },
  { keys: 'Ctrl + Shift + Z / Ctrl + Y', label: 'Redo (Canvas & Notes)', category: 'Editing & Layers' },
  { keys: 'Ctrl + C / Ctrl + V', label: 'Copy / Paste selected shapes', category: 'Editing & Layers' },
  { keys: 'Ctrl + D', label: 'Duplicate selected shapes', category: 'Editing & Layers' },
  { keys: 'Delete / Backspace', label: 'Delete selected shapes', category: 'Editing & Layers' },
  { keys: 'Ctrl + G / Ctrl + Shift + G', label: 'Group / Ungroup selection', category: 'Editing & Layers' },
  { keys: ']', label: 'Bring selection forward / front', category: 'Editing & Layers' },
  { keys: '[', label: 'Send selection backward / back', category: 'Editing & Layers' },

  // View & Zoom
  { keys: 'Ctrl + =', label: 'Zoom in', category: 'View & Zoom' },
  { keys: 'Ctrl + -', label: 'Zoom out', category: 'View & Zoom' },
  { keys: 'Ctrl + 0', label: 'Reset zoom to 100%', category: 'View & Zoom' },
  { keys: 'Ctrl + 1', label: 'Fit diagram to viewport', category: 'View & Zoom' },
  { keys: 'Two-finger pinch', label: 'Pinch-to-zoom & pan on touch', category: 'View & Zoom' },

  // Workspace
  { keys: 'Ctrl + \\', label: 'Toggle left sidebar', category: 'Workspace' },
  { keys: 'Ctrl + .', label: 'Toggle right inspector', category: 'Workspace' },
  { keys: 'Ctrl + E', label: 'Open Export dialog (PDF/SVG/PNG)', category: 'Workspace' },
  { keys: '? / Ctrl + /', label: 'Show keyboard shortcuts', category: 'Workspace' },
];
