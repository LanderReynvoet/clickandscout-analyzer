// Leest een Click&Scout-PDF in als lijst van gepositioneerde tekst-items en rasterbeelden.
import { recognize } from './ocr.ts';

export interface TextItem {
  x: number; y: number; w: number; h: number; // pagina-coördinaten (pt), oorsprong linksboven
  text: string;
  red: boolean;
  conf: number;
  iw: number; ih: number; // pixelafmetingen van het bronplaatje
  ink: number; // som van alpha / 255 (voor icoon-herkenning)
}
export interface RasterItem {
  x: number; y: number; w: number; h: number;
  iw: number; ih: number;
  rgba: Uint8ClampedArray; // altijd RGBA
}
export interface VectorRect { x: number; y: number; w: number; h: number; op: 'fill' | 'stroke'; lw: number; color: string }
export interface PageContent { width: number; height: number; texts: TextItem[]; rasters: RasterItem[]; rects: VectorRect[] }
export interface PdfContent { pages: PageContent[] }

// Minimale types van pdf.js die we gebruiken (zodat zowel browser- als node-build werkt).
interface PdfJsLike {
  OPS: Record<string, number>;
  getDocument(src: { data: Uint8Array; isEvalSupported?: boolean; verbosity?: number; isOffscreenCanvasSupported?: boolean; isImageDecoderSupported?: boolean }): { promise: Promise<PdfDocLike> };
}
interface PdfDocLike { numPages: number; getPage(n: number): Promise<PdfPageLike> }
interface PdfPageLike {
  getViewport(o: { scale: number }): { width: number; height: number };
  getOperatorList(): Promise<{ fnArray: number[]; argsArray: unknown[][] }>;
  objs: { get(id: string, cb: (o: unknown) => void): void };
  commonObjs: { get(id: string, cb: (o: unknown) => void): void };
}
interface ImgObj { width: number; height: number; kind: number; data?: Uint8Array | Uint8ClampedArray; bitmap?: ImageBitmap }

type M = [number, number, number, number, number, number];
const mul = (m: M, n: M): M => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];

/** Gedeelde cache over alle PDF's: hetzelfde plaatje wordt maar één keer herkend. */
const textCache = new Map<string, { text: string; conf: number; red: boolean; ink: number }>();

function hashBytes(d: Uint8Array | Uint8ClampedArray, w: number, h: number): string {
  let a = 2166136261, b = 5381;
  for (let i = 0; i < d.length; i += 1) { a ^= d[i]; a = Math.imul(a, 16777619); b = (Math.imul(b, 33) + d[i]) | 0; }
  return `${w}x${h}:${a >>> 0}:${b >>> 0}`;
}

function toRgba(img: ImgObj): Uint8ClampedArray | null {
  const { width: w, height: h, kind, data } = img;
  if (data) {
    if (kind === 3) return data instanceof Uint8ClampedArray ? data : new Uint8ClampedArray(data.buffer, data.byteOffset, data.length);
    if (kind === 2) { // RGB 24bpp
      const out = new Uint8ClampedArray(w * h * 4);
      for (let i = 0, j = 0; i < w * h; i++, j += 3) { out[i * 4] = data[j]; out[i * 4 + 1] = data[j + 1]; out[i * 4 + 2] = data[j + 2]; out[i * 4 + 3] = 255; }
      return out;
    }
    return null;
  }
  if (img.bitmap && typeof OffscreenCanvas !== 'undefined') {
    const c = new OffscreenCanvas(w, h);
    const ctx = c.getContext('2d')!;
    ctx.drawImage(img.bitmap, 0, 0);
    return ctx.getImageData(0, 0, w, h).data;
  }
  return null;
}

function getObj(page: PdfPageLike, id: string): Promise<ImgObj> {
  const store = id.startsWith('g_') ? page.commonObjs : page.objs;
  return new Promise(r => store.get(id, o => r(o as ImgObj)));
}

export async function readPdf(pdfjs: PdfJsLike, data: Uint8Array): Promise<PdfContent> {
  const doc = await pdfjs.getDocument({ data, isEvalSupported: false, verbosity: 0, isOffscreenCanvasSupported: false, isImageDecoderSupported: false }).promise;
  const pages: PageContent[] = [];
  const O = pdfjs.OPS;
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const ops = await page.getOperatorList();
    let ctm: M = [1, 0, 0, 1, 0, 0];
    const stack: M[] = [];
    const texts: TextItem[] = [];
    const rasters: RasterItem[] = [];
    const rects: VectorRect[] = [];
    let lw = 1, fillC = '#000', strokeC = '#000';
    const lwStack: [number, string, string][] = [];
    const hex = (a: unknown[]) => typeof a[0] === 'string' ? a[0] as string : '#' + (a as number[]).slice(0, 3).map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
    for (let i = 0; i < ops.fnArray.length; i++) {
      const fn = ops.fnArray[i], a = ops.argsArray[i];
      if (fn === O.save) { stack.push(ctm); lwStack.push([lw, fillC, strokeC]); }
      else if (fn === O.restore) { ctm = stack.pop() ?? [1, 0, 0, 1, 0, 0]; [lw, fillC, strokeC] = lwStack.pop() ?? [1, '#000', '#000']; }
      else if (fn === O.setLineWidth) lw = a[0] as number;
      else if (fn === O.setFillRGBColor) fillC = hex(a);
      else if (fn === O.setStrokeRGBColor) strokeC = hex(a);
      else if (fn === O.constructPath) {
        const paint = a[0] as number;
        const mm = a[2] as number[] | null;
        if (mm && (paint === O.fill || paint === O.stroke || paint === O.eoFill || paint === O.fillStroke || paint === O.closeStroke)) {
          const px = [mm[0] * ctm[0] + mm[1] * ctm[2] + ctm[4], mm[2] * ctm[0] + mm[3] * ctm[2] + ctm[4]];
          const py = [mm[0] * ctm[1] + mm[1] * ctm[3] + ctm[5], mm[2] * ctm[1] + mm[3] * ctm[3] + ctm[5]];
          const isStroke = paint === O.stroke || paint === O.closeStroke;
          rects.push({ x: Math.min(...px), y: vp.height - Math.max(...py), w: Math.abs(px[1] - px[0]), h: Math.abs(py[1] - py[0]), op: isStroke ? 'stroke' : 'fill', lw: lw * Math.abs(ctm[0]), color: isStroke ? strokeC : fillC });
        }
      }
      else if (fn === O.transform) ctm = mul(ctm, a as M);
      else if (fn === O.paintImageXObject) {
        const img = await getObj(page, a[0] as string);
        const rgba = toRgba(img);
        if (!rgba) continue;
        const x0 = ctm[4], y0 = ctm[5], x1 = ctm[0] + ctm[4], y1 = ctm[3] + ctm[5];
        const box = { x: Math.min(x0, x1), y: vp.height - Math.max(y0, y1), w: Math.abs(ctm[0]), h: Math.abs(ctm[3]) };
        const iw = img.width, ih = img.height;
        let transparent = false;
        for (let k = 3; k < rgba.length; k += 4) if (rgba[k] < 255) { transparent = true; break; }
        if (transparent && ih <= 100) {
          const hk = hashBytes(rgba, iw, ih);
          let r = textCache.get(hk);
          if (!r) {
            const rec = recognize(rgba, iw, ih, 4, 3);
            let red = false, ink = 0;
            for (let k = 0; k < rgba.length; k += 4) { ink += rgba[k + 3]; if (!red && rgba[k + 3] > 40 && rgba[k] > 150 && rgba[k + 1] < 100) red = true; }
            r = { text: rec.text, conf: rec.confidence, red, ink: Math.round(ink / 255) };
            textCache.set(hk, r);
          }
          if (r.text || r.ink > 0) texts.push({ ...box, text: r.text, red: r.red, conf: r.conf, iw, ih, ink: r.ink });
        } else if (!transparent && iw > 50 && ih > 50) {
          rasters.push({ ...box, iw, ih, rgba: new Uint8ClampedArray(rgba) });
        }
      }
    }
    pages.push({ width: vp.width, height: vp.height, texts, rasters, rects });
  }
  await (doc as unknown as { loadingTask?: { destroy(): Promise<void> } }).loadingTask?.destroy?.();
  return { pages };
}

/** Hulp: tekst-items als regels (voor debug). */
export function toLines(page: PageContent, tol = 3): string[] {
  const items = [...page.texts].sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: TextItem[][] = [];
  for (const it of items) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last[0].y - it.y) < tol) last.push(it); else lines.push([it]);
  }
  return lines.map(l => l.sort((a, b) => a.x - b.x).map(i => `${i.text}${i.red ? '*' : ''}@${i.x.toFixed(0)}`).join('  '));
}
