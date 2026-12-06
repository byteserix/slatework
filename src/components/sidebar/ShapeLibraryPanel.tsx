import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  SHAPE_CATEGORIES,
  SHAPE_TEMPLATES,
  ShapeCategoryId,
  ShapeTemplate,
} from '../../data/shapeLibrary';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { CanvasElement } from '../../types';

export interface ShapeLibraryPanelProps {
  onInsertShape?: (template: ShapeTemplate) => void;
}

const ShapePreviewSvg: React.FC<{ template: ShapeTemplate }> = ({ template }) => {
  const stroke = template.strokeColor;
  const fill =
    template.fillColor === 'transparent'
      ? 'rgba(148, 163, 184, 0.08)'
      : template.fillColor;
  const isSketch = template.renderStyle === 'sketch';
  const strokeDash = template.type === 'frame' ? '3 2' : undefined;

  return (
    <svg
      viewBox="0 0 48 34"
      className="w-11 h-8 shrink-0 overflow-visible"
      aria-hidden="true"
    >
      {template.type === 'rect' && (
        <rect
          x="5"
          y="5"
          width="38"
          height="24"
          rx={isSketch ? 2 : 1}
          fill={fill}
          stroke={stroke}
          strokeWidth="1.8"
        />
      )}

      {template.type === 'rounded-rect' && (
        <rect
          x="5"
          y="5"
          width="38"
          height="24"
          rx={(template.borderRadius ?? 12) > 20 ? 12 : 6}
          fill={fill}
          stroke={stroke}
          strokeWidth="1.8"
        />
      )}

      {template.type === 'ellipse' && (
        <ellipse
          cx="24"
          cy="17"
          rx="19"
          ry="12"
          fill={fill}
          stroke={stroke}
          strokeWidth="1.8"
        />
      )}

      {template.type === 'diamond' && (
        <polygon
          points="24,3 44,17 24,31 4,17"
          fill={fill}
          stroke={stroke}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      )}

      {template.type === 'triangle' && (
        <polygon
          points="24,4 43,30 5,30"
          fill={fill}
          stroke={stroke}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      )}

      {template.type === 'parallelogram' && (
        <polygon
          points="12,5 44,5 36,29 4,29"
          fill={fill}
          stroke={stroke}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      )}

      {template.type === 'hexagon' && (
        <polygon
          points="13,5 35,5 44,17 35,29 13,29 4,17"
          fill={fill}
          stroke={stroke}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      )}

      {(template.type === 'cylinder' || template.type === 'database') && (
        <g>
          <path
            d="M10,9 L10,26 C10,29.5 38,29.5 38,26 L38,9"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.8"
          />
          <ellipse
            cx="24"
            cy="9"
            rx="14"
            ry="4.2"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.8"
          />
          {template.type === 'database' && (
            <path
              d="M10,16 C10,19.2 38,19.2 38,16"
              fill="none"
              stroke={stroke}
              strokeWidth="1.2"
              opacity="0.75"
            />
          )}
        </g>
      )}

      {template.type === 'cloud' && (
        <path
          d="M14,27 H35 C39.5,27 42.5,24 42.5,20.5 C42.5,17.2 40,14.7 36.8,14.4 C35.8,9.8 31.6,6.5 26.5,6.5 C21.8,6.5 17.8,9.3 16.4,13.4 C15.6,13.1 14.8,13 14,13 C9.8,13 6.5,16.2 6.5,20 C6.5,23.9 9.8,27 14,27 Z"
          fill={fill}
          stroke={stroke}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      )}

      {template.type === 'sticky' && (
        <g>
          <path
            d="M8,4 H40 V23 L33,30 H8 Z"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d="M33,30 V23 H40"
            fill="none"
            stroke={stroke}
            strokeWidth="1.4"
          />
          <line x1="13" y1="12" x2="33" y2="12" stroke={stroke} strokeWidth="1.3" opacity="0.7" />
          <line x1="13" y1="18" x2="27" y2="18" stroke={stroke} strokeWidth="1.3" opacity="0.7" />
        </g>
      )}

      {template.type === 'text' && (
        <g>
          <text
            x="24"
            y="23"
            textAnchor="middle"
            fill={stroke}
            fontSize="18"
            fontWeight="700"
            fontFamily="serif"
          >
            Aa
          </text>
          <line x1="10" y1="28" x2="38" y2="28" stroke={stroke} strokeWidth="1.2" opacity="0.45" />
        </g>
      )}

      {template.type === 'freepath' && (
        <path
          d="M5,21 Q13,6 22,19 T43,12"
          fill="none"
          stroke={stroke}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      )}

      {template.type === 'frame' && (
        <g>
          <rect
            x="4"
            y="5"
            width="40"
            height="24"
            rx="3"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.6"
            strokeDasharray={strokeDash}
          />
          <rect x="7" y="2" width="16" height="6" rx="2" fill={stroke} />
        </g>
      )}

      {template.type === 'note-card' && (
        <g>
          <rect
            x="5"
            y="4"
            width="38"
            height="26"
            rx="4"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.7"
          />
          <rect x="5" y="4" width="38" height="7" rx="3" fill={stroke} opacity="0.28" />
          <line x1="10" y1="16" x2="35" y2="16" stroke={stroke} strokeWidth="1.4" opacity="0.8" />
          <line x1="10" y1="21" x2="29" y2="21" stroke={stroke} strokeWidth="1.4" opacity="0.6" />
          <line x1="10" y1="25" x2="22" y2="25" stroke={stroke} strokeWidth="1.4" opacity="0.5" />
        </g>
      )}

      {template.type === 'connector' && (
        <g>
          {template.routing === 'curved' ? (
            <path
              d="M6,25 C18,25 28,9 40,9"
              fill="none"
              stroke={stroke}
              strokeWidth="2"
            />
          ) : template.routing === 'straight' ? (
            <line
              x1="6"
              y1="23"
              x2="40"
              y2="11"
              stroke={stroke}
              strokeWidth="2"
            />
          ) : (
            <path
              d="M6,24 H24 V10 H40"
              fill="none"
              stroke={stroke}
              strokeWidth="2"
            />
          )}
          <polygon
            points={
              template.routing === 'straight'
                ? '42,10 34,9 37,16'
                : '43,9.5 36,6 36,13'
            }
            fill={stroke}
          />
        </g>
      )}

      {template.type === 'uml-class' && (
        <g>
          <rect
            x="6"
            y="4"
            width="36"
            height="26"
            rx="2"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.7"
          />
          <line x1="6" y1="12" x2="42" y2="12" stroke={stroke} strokeWidth="1.3" />
          <line x1="6" y1="21" x2="42" y2="21" stroke={stroke} strokeWidth="1.3" />
          <line x1="11" y1="16.5" x2="31" y2="16.5" stroke={stroke} strokeWidth="1.2" opacity="0.7" />
          <line x1="11" y1="25.5" x2="34" y2="25.5" stroke={stroke} strokeWidth="1.2" opacity="0.7" />
        </g>
      )}

      {template.type === 'server' && (
        <g>
          <rect
            x="8"
            y="4"
            width="32"
            height="26"
            rx="3"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.7"
          />
          <line x1="8" y1="13" x2="40" y2="13" stroke={stroke} strokeWidth="1.2" />
          <line x1="8" y1="21" x2="40" y2="21" stroke={stroke} strokeWidth="1.2" />
          <circle cx="13" cy="8.5" r="1.4" fill={stroke} />
          <circle cx="13" cy="17" r="1.4" fill={stroke} />
          <circle cx="13" cy="25.5" r="1.4" fill={stroke} />
        </g>
      )}

      {template.type === 'client' && (
        <g>
          <rect
            x="7"
            y="5"
            width="34"
            height="20"
            rx="2.5"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.7"
          />
          <line x1="18" y1="29" x2="30" y2="29" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
          <line x1="24" y1="25" x2="24" y2="29" stroke={stroke} strokeWidth="1.8" />
        </g>
      )}

      {template.type === 'queue' && (
        <g>
          <rect
            x="5"
            y="9"
            width="38"
            height="16"
            rx="3"
            fill={fill}
            stroke={stroke}
            strokeWidth="1.7"
          />
          <line x1="15" y1="9" x2="15" y2="25" stroke={stroke} strokeWidth="1.3" />
          <line x1="25" y1="9" x2="25" y2="25" stroke={stroke} strokeWidth="1.3" />
          <line x1="35" y1="9" x2="35" y2="25" stroke={stroke} strokeWidth="1.3" />
        </g>
      )}
    </svg>
  );
};

export const ShapeLibraryPanel: React.FC<ShapeLibraryPanelProps> = ({
  onInsertShape,
}) => {
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<Record<ShapeCategoryId, boolean>>({
    basic: false,
    flowchart: false,
    architecture: true,
    cards: true,
  });

  const filteredByCategory = useMemo(() => {
    const q = query.trim().toLowerCase();
    const map = new Map<ShapeCategoryId, ShapeTemplate[]>();
    for (const cat of SHAPE_CATEGORIES) {
      map.set(cat.id, []);
    }
    for (const tpl of SHAPE_TEMPLATES) {
      if (
        !q ||
        tpl.label.toLowerCase().includes(q) ||
        tpl.type.toLowerCase().includes(q) ||
        tpl.text.toLowerCase().includes(q)
      ) {
        map.get(tpl.category)?.push(tpl);
      }
    }
    return map;
  }, [query]);

  const totalMatches = useMemo(() => {
    let count = 0;
    filteredByCategory.forEach((items) => {
      count += items.length;
    });
    return count;
  }, [filteredByCategory]);

  const toggleCategory = (id: ShapeCategoryId) => {
    setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleInsert = (template: ShapeTemplate) => {
    const state = useWorkspaceStore.getState();
    const canvas = state.canvases.find((c) => c.id === state.activeCanvasId);
    const renderStyle = canvas?.defaultRenderStyle ?? template.renderStyle;

    // Estimate canvas viewport dimensions to center inserted shape
    const vpEl = document.querySelector('[data-canvas-viewport]');
    const vpRect = vpEl?.getBoundingClientRect();
    const vpWidth =
      vpRect && vpRect.width > 0
        ? vpRect.width
        : Math.max(
            480,
            window.innerWidth -
              (state.leftSidebarOpen ? 248 : 0) -
              (state.rightSidebarOpen ? 280 : 0),
          );
    const vpHeight =
      vpRect && vpRect.height > 0
        ? vpRect.height
        : Math.max(360, window.innerHeight - 60);

    const zoom = canvas?.viewport.zoom || 1;
    const vx = canvas?.viewport.x ?? 60;
    const vy = canvas?.viewport.y ?? 60;
    const cascade = (((canvas?.elements.length ?? 0) % 5) - 2) * 18;

    let x = (vpWidth / 2 - vx) / zoom - template.width / 2 + cascade;
    let y = (vpHeight / 2 - vy) / zoom - template.height / 2 + cascade;

    if (canvas?.snapToGrid && canvas.gridSize > 0) {
      x = Math.round(x / canvas.gridSize) * canvas.gridSize;
      y = Math.round(y / canvas.gridSize) * canvas.gridSize;
    } else {
      x = Math.round(x);
      y = Math.round(y);
    }

    const newElement: CanvasElement = {
      id: `el-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      type: template.type,
      x,
      y,
      width: template.width,
      height: template.height,
      rotation: 0,
      text: template.text,
      ...(template.subtext ? { subtext: template.subtext } : {}),
      renderStyle,
      roughness: renderStyle === 'sketch' ? 1.6 : 0,
      seed: Math.floor(Math.random() * 100000) + 1,
      strokeColor: template.strokeColor,
      fillColor: template.fillColor,
      fillStyle: template.fillStyle,
      strokeWidth: template.type === 'frame' ? 1.5 : 2,
      strokeDash: template.type === 'frame' ? 'dashed' : 'solid',
      opacity: 1,
      ...(template.borderRadius !== undefined
        ? { borderRadius: template.borderRadius }
        : {}),
      fontFamily:
        template.type === 'connector'
          ? 'mono'
          : renderStyle === 'sketch'
            ? 'sketch'
            : 'sans',
      fontSize:
        template.type === 'text'
          ? 24
          : template.type === 'connector'
            ? 12
            : renderStyle === 'sketch'
              ? 17
              : 13,
      textAlign:
        template.type === 'note-card' || template.type === 'frame'
          ? 'left'
          : 'center',
      ...(template.type === 'connector'
        ? {
            routing: template.routing ?? 'orthogonal',
            startArrow: 'none' as const,
            endArrow: template.endArrow ?? 'arrow',
            startPoint: { x, y: y + template.height / 2 },
            endPoint: { x: x + template.width, y: y + template.height / 2 },
            startBinding: null,
            endBinding: null,
          }
        : {}),
      ...(template.type === 'freepath'
        ? {
            points: [
              { x: 0, y: template.height * 0.65 },
              { x: template.width * 0.25, y: template.height * 0.15 },
              { x: template.width * 0.55, y: template.height * 0.85 },
              { x: template.width * 0.8, y: template.height * 0.2 },
              { x: template.width, y: template.height * 0.45 },
            ],
          }
        : {}),
      ...(template.type === 'note-card'
        ? { linkedNoteId: state.activeNoteId || null }
        : {}),
    };

    state.addElement(newElement, true);
    state.setActiveTool('select');
    if (state.activeView === 'markdown' || state.activeView === 'graph') {
      state.setActiveView('canvas');
    }
    onInsertShape?.(template);
  };

  const handleDragStart = (
    e: React.DragEvent<HTMLButtonElement>,
    template: ShapeTemplate,
  ) => {
    const payload = JSON.stringify(template);
    e.dataTransfer.effectAllowed = 'copy';
    e.dataTransfer.setData('application/slatework-shape', payload);
    e.dataTransfer.setData('text/plain', payload);
  };

  return (
    <div className="flex flex-col h-full select-none text-[var(--text-primary)]">
      {/* Search Bar */}
      <div className="p-3 border-b border-[var(--border-subtle)]">
        <div className="relative flex items-center">
          <Search
            size={14}
            className="absolute left-2.5 text-[var(--text-muted)] pointer-events-none"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search shapes..."
            className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg bg-[var(--bg-app)] border border-[var(--border)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              title="Clear search"
            >
              <X size={13} />
            </button>
          )}
        </div>
        <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
          <span className="flex items-center gap-1">
            <Sparkles size={11} className="text-[var(--accent)]" />
            Click or drag onto canvas
          </span>
          <span>{totalMatches}</span>
        </div>
      </div>

      {/* Category Accordions */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
        {totalMatches === 0 ? (
          <div className="text-center py-8 px-3 text-xs text-[var(--text-muted)]">
            No shapes matching "{query}".
          </div>
        ) : (
          SHAPE_CATEGORIES.map((category) => {
            const items = filteredByCategory.get(category.id) || [];
            if (items.length === 0) return null;
            const isCollapsed = !query && collapsed[category.id];

            return (
              <div
                key={category.id}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/40 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => toggleCategory(category.id)}
                  className="w-full flex items-center justify-between px-3 py-2 text-left hover:bg-[var(--bg-hover)] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {isCollapsed ? (
                      <ChevronRight size={14} className="text-[var(--text-muted)] shrink-0" />
                    ) : (
                      <ChevronDown size={14} className="text-[var(--text-muted)] shrink-0" />
                    )}
                    <span className="text-xs font-medium truncate text-[var(--text-primary)]">
                      {category.label}
                    </span>
                  </div>
                  <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-[var(--bg-surface)] text-[var(--text-muted)]">
                    {items.length}
                  </span>
                </button>

                {!isCollapsed && (
                  <div className="p-2 pt-1 grid grid-cols-2 gap-2">
                    {items.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        draggable
                        onDragStart={(e) => handleDragStart(e, tpl)}
                        onClick={() => handleInsert(tpl)}
                        title={`${tpl.label} — Click or drag onto canvas`}
                        className="group flex flex-col items-center justify-center gap-1.5 p-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--accent)] hover:bg-[var(--bg-hover)] transition-all cursor-grab active:cursor-grabbing text-center"
                      >
                        <div className="flex items-center justify-center h-9 w-full">
                          <ShapePreviewSvg template={tpl} />
                        </div>
                        <span className="text-[11px] leading-tight font-medium text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] line-clamp-1 w-full">
                          {tpl.label}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
