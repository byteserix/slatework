import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Presentation, X } from 'lucide-react';
import { CanvasDocument, CanvasElement } from '../../types';
import { getElementBounds } from '../../utils/geometry';
import { ShapeRenderer } from './ShapeRenderer';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';

interface PresentationOverlayProps {
  canvas: CanvasDocument;
  onClose: () => void;
  onOpenNote?: (noteId: string) => void;
}

interface Slide {
  id: string;
  title: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export const PresentationOverlay: React.FC<PresentationOverlayProps> = ({
  canvas,
  onClose,
  onOpenNote,
}) => {
  const theme = useWorkspaceStore((s) => s.theme);
  const notes = useWorkspaceStore((s) => s.notes);

  const visible = useMemo(
    () => canvas.elements.filter((el) => !el.hidden),
    [canvas.elements],
  );

  const slides = useMemo<Slide[]>(() => {
    const frames = visible
      .filter((el) => el.type === 'frame')
      .sort((a, b) => (Math.abs(a.y - b.y) > 80 ? a.y - b.y : a.x - b.x));

    if (frames.length > 0) {
      return frames.map((f: CanvasElement, idx: number) => ({
        id: f.id,
        title: f.text || `Slide ${idx + 1}`,
        x: f.x,
        y: f.y,
        width: Math.max(100, f.width),
        height: Math.max(100, f.height),
      }));
    }

    if (visible.length === 0) {
      return [{ id: 'empty', title: canvas.title, x: 0, y: 0, width: 960, height: 600 }];
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const el of visible) {
      const b = getElementBounds(el, visible);
      minX = Math.min(minX, b.x);
      minY = Math.min(minY, b.y);
      maxX = Math.max(maxX, b.x + b.width);
      maxY = Math.max(maxY, b.y + b.height);
    }

    return [
      {
        id: 'overview',
        title: canvas.title,
        x: minX,
        y: minY,
        width: Math.max(200, maxX - minX),
        height: Math.max(200, maxY - minY),
      },
    ];
  }, [visible, canvas.title]);

  const [slideIdx, setSlideIdx] = useState(0);
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });

  useEffect(() => {
    const onResize = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown') {
        e.preventDefault();
        setSlideIdx((prev) => Math.min(slides.length - 1, prev + 1));
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        setSlideIdx((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [slides.length, onClose]);

  const activeSlide = slides[Math.min(slideIdx, slides.length - 1)];
  const pad = 72;
  const zoom = Math.min(
    2.2,
    Math.max(
      0.2,
      Math.min(
        (size.w - pad * 2) / activeSlide.width,
        (size.h - pad * 2 - 40) / activeSlide.height,
      ),
    ),
  );
  const tx = size.w / 2 - (activeSlide.x + activeSlide.width / 2) * zoom;
  const ty = (size.h - 32) / 2 - (activeSlide.y + activeSlide.height / 2) * zoom;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col select-none"
      style={{ backgroundColor: 'var(--canvas-bg)' }}
    >
      <svg className="w-full h-full block">
        <g
          transform={`translate(${tx}, ${ty}) scale(${zoom})`}
          style={{ transition: 'transform 380ms cubic-bezier(0.22, 1, 0.36, 1)' }}
        >
          {visible.map((el) => (
            <ShapeRenderer
              key={el.id}
              element={el}
              allElements={visible}
              notes={notes}
              theme={theme}
              readOnly
              onOpenNote={(nid) => {
                onClose();
                onOpenNote?.(nid);
              }}
            />
          ))}
        </g>
      </svg>

      {/* Bottom Floating Presentation Controls */}
      <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 px-4 py-2 rounded-2xl border border-[var(--border)] bg-[var(--bg-surface)]/95 backdrop-blur-md shadow-[var(--shadow-lg)]">
        <div className="flex items-center gap-2 pr-2 border-r border-[var(--border-subtle)] text-xs font-medium text-[var(--text-primary)]">
          <Presentation className="w-4 h-4 text-[var(--accent)]" />
          <span className="max-w-[220px] truncate">{activeSlide.title}</span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
            disabled={slideIdx === 0}
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-30 cursor-pointer"
            title="Previous slide (Left Arrow)"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-xs font-mono-code px-2 text-[var(--text-secondary)]">
            {slideIdx + 1} / {slides.length}
          </span>
          <button
            type="button"
            onClick={() => setSlideIdx((i) => Math.min(slides.length - 1, i + 1))}
            disabled={slideIdx >= slides.length - 1}
            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-30 cursor-pointer"
            title="Next slide (Right Arrow / Space)"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="ml-1 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
          <span>Exit</span>
        </button>
      </div>
    </div>
  );
};
