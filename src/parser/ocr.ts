// Herkenning van tekst in Click&Scout-PDF's.
// Click&Scout rendert elke tekst als een klein transparant plaatje (alpha = glyph).
// We knippen zo'n plaatje op in tekens (lege kolommen = scheiding) en vergelijken
// elk teken met een bibliotheek van gelabelde voorbeelden (template matching).
import glyphData from './glyphs.json' with { type: 'json' };

export interface Glyph { l: string; ih: number; w: number; h: number; t: number; bm: Uint8Array }
interface Segment { x: number; w: number; h: number; t: number; bm: Uint8Array; gap: number }

const ALPHA_TH = 40;

function b64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

let library: Glyph[] | null = null;
let byIh: Map<number, Glyph[]> = new Map();
const exact = new Map<string, string>();

function key(ih: number, w: number, h: number, t: number, bm: Uint8Array): string {
  // snelle hash (FNV-1a) over de bitmap
  let hsh = 2166136261;
  for (let i = 0; i < bm.length; i++) { hsh ^= bm[i]; hsh = Math.imul(hsh, 16777619); }
  return `${ih}|${w}|${h}|${t}|${hsh >>> 0}`;
}

export function getLibrary(): Glyph[] {
  if (!library) {
    library = (glyphData as { glyphs: { l: string; ih: number; w: number; h: number; t: number; d: string }[] }).glyphs
      .map(g => ({ l: g.l, ih: g.ih, w: g.w, h: g.h, t: g.t, bm: b64(g.d) }));
    byIh = new Map();
    for (const g of library) {
      if (!byIh.has(g.ih)) byIh.set(g.ih, []);
      byIh.get(g.ih)!.push(g);
      exact.set(key(g.ih, g.w, g.h, g.t, g.bm), g.l);
    }
  }
  return library;
}

export function segment(alpha: Uint8Array | Uint8ClampedArray, iw: number, ih: number, stride = 1, offset = 0): Segment[] {
  const A = (x: number, y: number) => alpha[(y * iw + x) * stride + offset];
  const on: boolean[] = [];
  for (let x = 0; x < iw; x++) {
    let s = false;
    for (let y = 0; y < ih; y++) if (A(x, y) > ALPHA_TH) { s = true; break; }
    on.push(s);
  }
  const segs: Segment[] = [];
  let x = 0;
  while (x < iw) {
    if (!on[x]) { x++; continue; }
    let x2 = x;
    while (x2 < iw && on[x2]) x2++;
    let y0 = ih, y1 = -1;
    for (let yy = 0; yy < ih; yy++) for (let xx = x; xx < x2; xx++) if (A(xx, yy) > ALPHA_TH) { if (yy < y0) y0 = yy; if (yy > y1) y1 = yy; }
    const w = x2 - x, h = y1 - y0 + 1;
    const bm = new Uint8Array(w * h);
    for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++) bm[yy * w + xx] = A(x + xx, y0 + yy);
    segs.push({ x, w, h, t: y0, bm, gap: segs.length ? x - (segs[segs.length - 1].x + segs[segs.length - 1].w) : 0 });
    x = x2;
  }
  return segs;
}

function dist(a: { w: number; h: number; t: number; bm: Uint8Array }, b: Glyph, maxShift = 1): number {
  if (Math.abs(a.w - b.w) > 2 || Math.abs(a.h - b.h) > 2 || Math.abs(a.t - b.t) > 2) return 9;
  const W = Math.max(a.w, b.w), H = Math.max(a.h, b.h);
  let best = 9;
  for (let dx = -maxShift; dx <= maxShift; dx++) for (let dy = -maxShift; dy <= maxShift; dy++) {
    let d = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const va = x < a.w && y < a.h ? a.bm[y * a.w + x] : 0;
      const xb = x + dx, yb = y + dy;
      const vb = xb >= 0 && yb >= 0 && xb < b.w && yb < b.h ? b.bm[yb * b.w + xb] : 0;
      d += Math.abs(va - vb);
    }
    d /= 255 * W * H;
    if (d < best) best = d;
  }
  return best;
}

export interface Recognized { text: string; confidence: number; unknown: number }

/** Herkent een tekstplaatje. alpha = alpha-kanaal (of RGBA met stride 4, offset 3). */
export function recognize(alpha: Uint8Array | Uint8ClampedArray, iw: number, ih: number, stride = 1, offset = 0): Recognized {
  getLibrary();
  const segs = segment(alpha, iw, ih, stride, offset);
  const cands = byIh.get(ih) ?? [];
  let text = '', worst = 0, unknown = 0;
  // spatie = gat groter dan 0.35 x mediane tekenhoogte (gekalibreerd op referentie-OCR)
  const maxH = Math.max(0, ...segs.map(s => s.h));
  const hs = segs.map(s => s.h).filter(h => h >= maxH * 0.5).sort((a, b) => a - b);
  const medH = hs.length ? hs[hs.length >> 1] : ih;
  for (const s of segs) {
    if (s.gap > medH * 0.35 && text.length) text += ' ';
    const k = key(ih, s.w, s.h, s.t, s.bm);
    const ex = exact.get(k);
    if (ex !== undefined) { text += ex; continue; }
    let best: Glyph | null = null, bd = 9;
    for (const g of cands) { const d = dist(s, g); if (d < bd) { bd = d; best = g; } }
    if (best && bd < 0.22) { text += best.l; worst = Math.max(worst, bd); }
    else { text += '?'; unknown++; worst = Math.max(worst, 1); }
  }
  return { text: text.trim(), confidence: 1 - worst, unknown };
}
