import { CanvasDocument, NoteDocument } from '../types';
import { exportCanvasToSvg } from './geometry';

export type ExportFormat = 'svg' | 'png' | 'pdf';
export type ExportScale = 1 | 2 | 3;

export interface CanvasExportOptions {
  transparentBackground?: boolean;
  selectedIds?: string[];
  scale?: ExportScale;
  includeTitle?: boolean;
  pdfPageSize?: 'fit' | 'a4-landscape' | 'a4-portrait';
}

export interface NotePdfOptions {
  theme?: 'dark' | 'light';
  pageSize?: 'a4-portrait' | 'letter-portrait';
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function filterCanvasForSelection(
  canvas: CanvasDocument,
  selectedIds?: string[],
): CanvasDocument {
  if (!selectedIds || selectedIds.length === 0) return canvas;
  const set = new Set(selectedIds);
  const filtered = canvas.elements.filter((el) => {
    if (set.has(el.id)) return true;
    if (
      el.type === 'connector' &&
      el.startBinding?.elementId &&
      el.endBinding?.elementId &&
      set.has(el.startBinding.elementId) &&
      set.has(el.endBinding.elementId)
    ) {
      return true;
    }
    return false;
  });
  return filtered.length > 0 ? { ...canvas, elements: filtered } : canvas;
}

/**
 * Enhanced SVG export supporting transparent background, selection-only export, and optional title header.
 */
export function exportCanvasToSvgEnhanced(
  canvas: CanvasDocument,
  notes: NoteDocument[],
  theme: 'dark' | 'light',
  options: CanvasExportOptions = {},
): string {
  const targetCanvas = filterCanvasForSelection(canvas, options.selectedIds);
  let svg = exportCanvasToSvg(targetCanvas, notes, theme);

  if (options.transparentBackground) {
    // Remove only the very first background <rect ... fill="..." /> injected right after <svg ...>
    svg = svg.replace(/(<svg[^>]*>)<rect x="[^"]+" y="[^"]+" width="[^"]+" height="[^"]+" fill="[^"]+" \/>/, '$1');
  }

  if (options.includeTitle && canvas.title.trim()) {
    const viewBoxMatch = svg.match(/viewBox="([^"]+)"/);
    if (viewBoxMatch) {
      const [vx, vy, vw] = viewBoxMatch[1].split(' ').map(Number);
      const labelColor = theme === 'dark' ? '#e2e8f0' : '#0f172a';
      const titleTag = `<text x="${vx + 18}" y="${vy + 24}" fill="${labelColor}" font-family="Inter, system-ui, sans-serif" font-size="14" font-weight="600" opacity="0.82">${escapeXml(canvas.title)} · ${Math.max(1, Math.round(vw))}px</text>`;
      svg = svg.replace('</svg>', `${titleTag}</svg>`);
    }
  }

  return svg;
}

async function rasterizeSvgToCanvas(
  svgStr: string,
  scale: ExportScale = 2,
  fillBackground?: string,
  maxDim = 4096,
): Promise<HTMLCanvasElement | null> {
  const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = (err) => reject(err);
      image.src = url;
    });

    const natW = Math.max(1, img.width || 1200);
    const natH = Math.max(1, img.height || 800);
    const ratio = Math.min(scale, maxDim / natW, maxDim / natH);
    const width = Math.max(1, Math.round(natW * ratio));
    const height = Math.max(1, Math.round(natH * ratio));

    const offscreen = document.createElement('canvas');
    offscreen.width = width;
    offscreen.height = height;
    const ctx = offscreen.getContext('2d');
    if (!ctx) return null;
    if (fillBackground) {
      ctx.fillStyle = fillBackground;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.drawImage(img, 0, 0, width, height);
    return offscreen;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Enhanced PNG export supporting 1x / 2x / 3x resolution, transparent background, and selection-only.
 */
export async function exportCanvasToPngEnhanced(
  canvas: CanvasDocument,
  notes: NoteDocument[],
  theme: 'dark' | 'light',
  options: CanvasExportOptions = {},
): Promise<Blob | null> {
  const svgStr = exportCanvasToSvgEnhanced(canvas, notes, theme, options);
  const offscreen = await rasterizeSvgToCanvas(svgStr, options.scale ?? 2);
  if (!offscreen) return null;
  return new Promise<Blob | null>((resolve) => {
    offscreen.toBlob((blob) => resolve(blob), 'image/png');
  });
}

export interface PdfJpegPage {
  jpegBytes: Uint8Array;
  imgWidth: number;
  imgHeight: number;
  pageWidthPt: number;
  pageHeightPt: number;
}

function asciiBytes(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    out[i] = str.charCodeAt(i) & 0x7f;
  }
  return out;
}

function concatUint8Arrays(parts: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
  if (typeof atob === 'function') {
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }
  // Node fallback for Vitest environments without global atob
  const nodeBuf = (globalThis as unknown as { Buffer?: { from: (s: string, enc: string) => Uint8Array } }).Buffer;
  if (nodeBuf) {
    return new Uint8Array(nodeBuf.from(base64, 'base64'));
  }
  return new Uint8Array();
}

/**
 * Pure zero-dependency PDF 1.4 binary builder embedding one or more JPEG pages with exact xref offsets.
 * Runs identically in both browser and Node/Vitest environments.
 */
export function buildPdfFromJpegPages(pages: PdfJpegPage[]): Uint8Array {
  if (pages.length === 0) {
    throw new Error('At least one page is required to build a PDF.');
  }

  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0]; // index 0 unused (object 0)
  let bytePos = 0;

  const push = (bytes: Uint8Array) => {
    chunks.push(bytes);
    bytePos += bytes.length;
  };
  const pushStr = (s: string) => push(asciiBytes(s));

  pushStr('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n'.replace(/\xFF/g, '~'));

  // Object numbering:
  // 1 = Catalog
  // 2 = Pages
  // For each page i (0..n-1):
  //   pageObj = 3 + i * 3
  //   contentObj = 4 + i * 3
  //   imageObj = 5 + i * 3
  const pageIds = pages.map((_, i) => 3 + i * 3);

  // 1: Catalog
  offsets.push(bytePos);
  pushStr('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // 2: Pages
  offsets.push(bytePos);
  pushStr(`2 0 obj\n<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`);

  pages.forEach((page, i) => {
    const pageObj = 3 + i * 3;
    const contentObj = 4 + i * 3;
    const imageObj = 5 + i * 3;
    const pw = Math.max(72, Number(page.pageWidthPt.toFixed(2)));
    const ph = Math.max(72, Number(page.pageHeightPt.toFixed(2)));

    // Fit image inside page preserving aspect ratio with subtle margin
    const margin = pw > 120 && ph > 120 ? 18 : 0;
    const availW = pw - margin * 2;
    const availH = ph - margin * 2;
    const scale = Math.min(availW / Math.max(1, page.imgWidth), availH / Math.max(1, page.imgHeight));
    const drawW = page.imgWidth * scale;
    const drawH = page.imgHeight * scale;
    const drawX = (pw - drawW) / 2;
    const drawY = (ph - drawH) / 2;

    // Page object
    offsets.push(bytePos);
    pushStr(
      `${pageObj} 0 obj\n` +
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] ` +
        `/Resources << /XObject << /Im0 ${imageObj} 0 R >> >> ` +
        `/Contents ${contentObj} 0 R >>\nendobj\n`,
    );

    // Content stream
    const stream = `q\n${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${drawX.toFixed(2)} ${drawY.toFixed(2)} cm\n/Im0 Do\nQ\n`;
    offsets.push(bytePos);
    pushStr(
      `${contentObj} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}endstream\nendobj\n`,
    );

    // Image XObject (DCTDecode JPEG)
    offsets.push(bytePos);
    pushStr(
      `${imageObj} 0 obj\n` +
        `<< /Type /XObject /Subtype /Image /Width ${Math.round(page.imgWidth)} /Height ${Math.round(page.imgHeight)} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpegBytes.length} >>\nstream\n`,
    );
    push(page.jpegBytes);
    pushStr('\nendstream\nendobj\n');
  });

  // xref table
  const xrefStart = bytePos;
  const totalObjs = offsets.length;
  pushStr(`xref\n0 ${totalObjs}\n`);
  pushStr('0000000000 65535 f \n');
  for (let i = 1; i < totalObjs; i++) {
    pushStr(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  pushStr(
    `trailer\n<< /Size ${totalObjs} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`,
  );

  return concatUint8Arrays(chunks);
}

/**
 * Exports a CanvasDocument as a downloadable PDF 1.4 Blob.
 */
export async function exportCanvasToPdf(
  canvas: CanvasDocument,
  notes: NoteDocument[],
  theme: 'dark' | 'light',
  options: CanvasExportOptions = {},
): Promise<Blob | null> {
  const bg =
    canvas.background && canvas.background !== 'transparent'
      ? canvas.background
      : theme === 'dark'
        ? '#10141d'
        : '#ffffff';
  const svgStr = exportCanvasToSvgEnhanced(canvas, notes, theme, {
    ...options,
    transparentBackground: false,
  });
  const offscreen = await rasterizeSvgToCanvas(svgStr, options.scale ?? 2, bg);
  if (!offscreen) return null;

  const dataUrl = offscreen.toDataURL('image/jpeg', 0.92);
  const jpegBytes = dataUrlToBytes(dataUrl);
  if (jpegBytes.length === 0) return null;

  let pageWidthPt = Math.max(400, offscreen.width * 0.75);
  let pageHeightPt = Math.max(300, offscreen.height * 0.75);
  if (options.pdfPageSize === 'a4-landscape') {
    pageWidthPt = 841.89;
    pageHeightPt = 595.28;
  } else if (options.pdfPageSize === 'a4-portrait') {
    pageWidthPt = 595.28;
    pageHeightPt = 841.89;
  }

  const pdfBytes = buildPdfFromJpegPages([
    {
      jpegBytes,
      imgWidth: offscreen.width,
      imgHeight: offscreen.height,
      pageWidthPt,
      pageHeightPt,
    },
  ]);
  return new Blob([pdfBytes.slice().buffer], { type: 'application/pdf' });
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  if (!text) return [''];
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const candidate = current ? `${current} ${w}` : w;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Exports a Markdown note as a multi-page PDF 1.4 document with clean typography.
 */
export async function exportNoteToPdf(
  note: NoteDocument,
  options: NotePdfOptions = {},
): Promise<Blob | null> {
  const isDark = options.theme === 'dark';
  const pageWidthPt = options.pageSize === 'letter-portrait' ? 612 : 595.28;
  const pageHeightPt = options.pageSize === 'letter-portrait' ? 792 : 841.89;
  const pxScale = 2;
  const canvasW = Math.round(pageWidthPt * pxScale);
  const canvasH = Math.round(pageHeightPt * pxScale);
  const padX = 56 * pxScale;
  const padY = 58 * pxScale;
  const maxW = canvasW - padX * 2;

  const bg = isDark ? '#0f141e' : '#ffffff';
  const fg = isDark ? '#e2e8f0' : '#0f172a';
  const muted = isDark ? '#94a3b8' : '#64748b';
  const accent = isDark ? '#818cf8' : '#4f46e5';

  const makePageCanvas = () => {
    const c = document.createElement('canvas');
    c.width = canvasW;
    c.height = canvasH;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, canvasW, canvasH);
    }
    return { canvas: c, ctx };
  };

  const renderedPages: HTMLCanvasElement[] = [];
  let current = makePageCanvas();
  if (!current.ctx) return null;
  let y = padY;

  const ensureSpace = (needed: number) => {
    if (y + needed > canvasH - padY) {
      renderedPages.push(current.canvas);
      current = makePageCanvas();
      y = padY;
    }
  };

  // Header title
  current.ctx.fillStyle = fg;
  current.ctx.font = `700 ${26 * pxScale}px Inter, system-ui, sans-serif`;
  current.ctx.fillText(note.title || 'Untitled Note', padX, y + 20 * pxScale);
  y += 42 * pxScale;

  current.ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.22)' : 'rgba(15,23,42,0.12)';
  current.ctx.lineWidth = pxScale;
  current.ctx.beginPath();
  current.ctx.moveTo(padX, y);
  current.ctx.lineTo(canvasW - padX, y);
  current.ctx.stroke();
  y += 22 * pxScale;

  const rawLines = note.content.split(/\r?\n/);
  let inCode = false;

  for (const raw of rawLines) {
    const trimmed = raw.trim();
    if (trimmed.startsWith('```')) {
      inCode = !inCode;
      y += 8 * pxScale;
      continue;
    }

    const ctx = current.ctx!;
    if (inCode) {
      ctx.font = `400 ${11 * pxScale}px "JetBrains Mono", ui-monospace, monospace`;
      const wrapped = wrapCanvasText(ctx, raw, maxW - 18 * pxScale);
      for (const ln of wrapped) {
        ensureSpace(18 * pxScale);
        const c2 = current.ctx!;
        c2.fillStyle = isDark ? '#1e293b' : '#f1f5f9';
        c2.fillRect(padX, y - 12 * pxScale, maxW, 18 * pxScale);
        c2.fillStyle = isDark ? '#a5b4fc' : '#334155';
        c2.font = `400 ${11 * pxScale}px "JetBrains Mono", ui-monospace, monospace`;
        c2.fillText(ln, padX + 10 * pxScale, y);
        y += 17 * pxScale;
      }
      continue;
    }

    if (!trimmed) {
      y += 10 * pxScale;
      continue;
    }

    if (trimmed.startsWith('### ')) {
      ensureSpace(28 * pxScale);
      const c2 = current.ctx!;
      c2.fillStyle = accent;
      c2.font = `600 ${14 * pxScale}px Inter, system-ui, sans-serif`;
      c2.fillText(trimmed.slice(4), padX, y + 6 * pxScale);
      y += 26 * pxScale;
      continue;
    }

    if (trimmed.startsWith('## ')) {
      ensureSpace(34 * pxScale);
      const c2 = current.ctx!;
      c2.fillStyle = fg;
      c2.font = `700 ${17 * pxScale}px Inter, system-ui, sans-serif`;
      c2.fillText(trimmed.slice(3), padX, y + 8 * pxScale);
      y += 30 * pxScale;
      continue;
    }

    if (trimmed.startsWith('# ')) {
      ensureSpace(36 * pxScale);
      const c2 = current.ctx!;
      c2.fillStyle = fg;
      c2.font = `700 ${20 * pxScale}px Inter, system-ui, sans-serif`;
      c2.fillText(trimmed.slice(2), padX, y + 10 * pxScale);
      y += 34 * pxScale;
      continue;
    }

    const display = trimmed
      .replace(/^[-*]\s+\[([ xX])\]\s+/, (_, chk) => (chk === ' ' ? '☐ ' : '☑ '))
      .replace(/^[-*]\s+/, '• ')
      .replace(/^>\s*/, '│ ')
      .replace(/\*\*([^*]+)\*\*/g, '$1')
      .replace(/`([^`]+)`/g, '$1');

    ctx.font = `400 ${12.5 * pxScale}px Inter, system-ui, sans-serif`;
    const wrapped = wrapCanvasText(ctx, display, maxW);
    for (const ln of wrapped) {
      ensureSpace(20 * pxScale);
      const c2 = current.ctx!;
      c2.fillStyle = trimmed.startsWith('>') ? muted : fg;
      c2.font = `400 ${12.5 * pxScale}px Inter, system-ui, sans-serif`;
      c2.fillText(ln, padX, y);
      y += 19 * pxScale;
    }
  }

  renderedPages.push(current.canvas);

  const pdfPages: PdfJpegPage[] = [];
  renderedPages.forEach((c, idx) => {
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = muted;
      ctx.font = `400 ${9.5 * pxScale}px Inter, system-ui, sans-serif`;
      ctx.fillText(
        `Slatework · ${note.title} · Page ${idx + 1} / ${renderedPages.length}`,
        padX,
        canvasH - 22 * pxScale,
      );
    }
    const bytes = dataUrlToBytes(c.toDataURL('image/jpeg', 0.9));
    if (bytes.length > 0) {
      pdfPages.push({
        jpegBytes: bytes,
        imgWidth: canvasW,
        imgHeight: canvasH,
        pageWidthPt,
        pageHeightPt,
      });
    }
  });

  if (pdfPages.length === 0) return null;
  const pdfBytes = buildPdfFromJpegPages(pdfPages);
  return new Blob([pdfBytes.slice().buffer], { type: 'application/pdf' });
}

export function slugifyFilename(name: string, fallback = 'slatework-export'): string {
  const s = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return s || fallback;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function triggerTextDownload(
  content: string,
  filename: string,
  mimeType = 'text/plain;charset=utf-8',
): void {
  triggerBlobDownload(new Blob([content], { type: mimeType }), filename);
}
