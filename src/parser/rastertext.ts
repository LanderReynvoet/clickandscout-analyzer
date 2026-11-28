// Tekst herkennen binnen rasterbeelden (veldkaarten): zoek inktvlekken (zwart/rood),
// groepeer ze tot woorden en herken elk teken met de glyph-bibliotheek (zonder vaste regelhoogte).
import { getLibrary, type Glyph } from './ocr.ts';

export interface RasterWord { text: string; x: number; y: number; w: number; h: number; red: boolean; conf: number }

interface Comp { x0: number; y0: number; x1: number; y1: number; red: boolean; n: number }

function ink(r: number, g: number, b: number): { a: number; red: boolean } {
  if (r - g > 80 && r - b > 80) return { a: Math.min(255, (r - g) * 1.4), red: true };
  const mn = Math.min(r, g, b), mx = Math.max(r, g, b);
  if (mx - mn > 40) return { a: 0, red: false }; // gekleurd (groen e.d.) = geen tekst
  return { a: 255 - mn, red: false };
}

const ALLOWED_DEFAULT = '0123456789%-+.()#=/!';

export function rasterWords(rgba: Uint8ClampedArray, w: number, h: number, region?: { x0: number; y0: number; x1: number; y1: number }, allowed = ALLOWED_DEFAULT): RasterWord[] {
  const R = region ?? { x0: 0, y0: 0, x1: w, y1: h };
  const A = new Uint8Array(w * h), red = new Uint8Array(w * h);
  for (let y = R.y0; y < R.y1; y++) for (let x = R.x0; x < R.x1; x++) {
    const i = y * w + x;
    const v = ink(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);
    A[i] = v.a; red[i] = v.red ? 1 : 0;
  }
  // verbonden componenten van duidelijke inkt
  const seen = new Uint8Array(w * h);
  const comps: Comp[] = [];
  for (let y = R.y0; y < R.y1; y++) for (let x = R.x0; x < R.x1; x++) {
    const i = y * w + x;
    if (seen[i] || A[i] < 110) continue;
    const st = [i]; seen[i] = 1;
    const c: Comp = { x0: x, y0: y, x1: x, y1: y, red: false, n: 0 };
    while (st.length) {
      const j = st.pop()!; const jx = j % w, jy = (j / w) | 0;
      c.n++; if (red[j]) c.red = true;
      if (jx < c.x0) c.x0 = jx; if (jx > c.x1) c.x1 = jx; if (jy < c.y0) c.y0 = jy; if (jy > c.y1) c.y1 = jy;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = jx + dx, ny = jy + dy;
        if (nx < R.x0 || ny < R.y0 || nx >= R.x1 || ny >= R.y1) continue;
        const k = ny * w + nx;
        if (!seen[k] && A[k] >= 110) { seen[k] = 1; st.push(k); }
      }
    }
    comps.push(c);
  }
  // tekstachtige componenten: niet te groot, niet extreem langgerekt (lijnen)
  const textish = comps.filter(c => {
    const cw = c.x1 - c.x0 + 1, ch = c.y1 - c.y0 + 1;
    if (ch > 45 || cw > 45) return false;
    if (cw > 25 && ch <= 3) return false;
    if (ch > 25 && cw <= 3) return false;
    return true;
  });
  // groepeer tot woorden: zelfde basislijn, kleine horizontale afstand
  textish.sort((a, b) => a.x0 - b.x0);
  const words: Comp[][] = [];
  for (const c of textish) {
    const ch = c.y1 - c.y0 + 1;
    const wd = words.find(g => {
      const last = g[g.length - 1];
      const gh = Math.max(...g.map(o => o.y1 - o.y0 + 1));
      const sameLine = Math.abs(Math.max(...g.map(o => o.y1)) - c.y1) <= Math.max(3, gh * 0.25) || (c.y0 >= Math.min(...g.map(o => o.y0)) - 2 && c.y1 <= Math.max(...g.map(o => o.y1)) + 2);
      return sameLine && c.x0 - last.x1 <= Math.max(3, Math.max(gh, ch) * 0.3) && c.red === last.red;
    });
    if (wd) wd.push(c); else words.push([c]);
  }
  const lib = getLibrary().filter(g => [...g.l].every(ch => allowed.includes(ch)));
  const out: RasterWord[] = [];
  for (const g of words) {
    const x0 = Math.min(...g.map(c => c.x0)), x1 = Math.max(...g.map(c => c.x1));
    const y0 = Math.min(...g.map(c => c.y0)), y1 = Math.max(...g.map(c => c.y1));
    const lineH = y1 - y0 + 1;
    let text = '', worst = 0;
    // tekens = kolom-segmenten binnen het woord
    const cols: boolean[] = [];
    for (let x = x0; x <= x1; x++) { let on = false; for (let y = y0; y <= y1; y++) if (A[y * w + x] > 40) { on = true; break; } cols.push(on); }
    let x = 0;
    while (x < cols.length) {
      if (!cols[x]) { x++; continue; }
      let x2 = x; while (x2 < cols.length && cols[x2]) x2++;
      let sy0 = y1, sy1 = y0;
      for (let yy = y0; yy <= y1; yy++) for (let xx = x0 + x; xx < x0 + x2; xx++) if (A[yy * w + xx] > 40) { if (yy < sy0) sy0 = yy; if (yy > sy1) sy1 = yy; }
      const sw = x2 - x, sh = sy1 - sy0 + 1;
      const bm = new Uint8Array(sw * sh);
      for (let yy = 0; yy < sh; yy++) for (let xx = 0; xx < sw; xx++) bm[yy * sw + xx] = A[(sy0 + yy) * w + x0 + x + xx];
      const relTop = (sy0 - y0) / lineH;
      let best: Glyph | null = null, bd = 9;
      for (const t of lib) {
        if (Math.abs(t.w - sw) > 2 || Math.abs(t.h - sh) > 2) continue;
        const d = dist(bm, sw, sh, t);
        // kleine tekens (., -) onderscheiden via verticale positie
        const pen = t.l === '.' && relTop < 0.5 ? 1 : t.l === '-' && relTop > 0.7 ? 1 : 0;
        if (d + pen < bd) { bd = d + pen; best = t; }
      }
      if (best && bd < 0.3) { text += best.l; worst = Math.max(worst, bd); } else { text += '?'; worst = 1; }
      x = x2;
    }
    out.push({ text, x: x0, y: y0, w: x1 - x0 + 1, h: lineH, red: g.some(c => c.red), conf: 1 - worst });
  }
  return out;
}

function dist(bm: Uint8Array, w: number, h: number, b: Glyph): number {
  const W = Math.max(w, b.w), H = Math.max(h, b.h);
  let best = 9;
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
    let d = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const va = x < w && y < h ? bm[y * w + x] : 0;
      const xb = x + dx, yb = y + dy;
      const vb = xb >= 0 && yb >= 0 && xb < b.w && yb < b.h ? b.bm[yb * b.w + xb] : 0;
      d += Math.abs(va - vb);
    }
    d /= 255 * W * H;
    if (d < best) best = d;
  }
  return best;
}
