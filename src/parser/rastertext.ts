// Tekst herkennen binnen rasterbeelden (veldkaarten van Team Reception / Team Distribution).
// Werkwijze: inktmasker (zwart of rood, gekleurde cirkels/grijze lijnen genegeerd) → verbonden
// componenten → tekens (componenten die horizontaal overlappen, bv. '%') → woorden.
// Elk teken wordt herkend met een eigen glyph-set voor het rasterlettertype (rasterglyphs.json),
// want de fonts in deze beelden verschillen van de tabelfonts (glyphs.json).
import glyphData from './rasterglyphs.json' with { type: 'json' };

export interface Region { x0: number; y0: number; x1: number; y1: number }
export interface RasterChar { x0: number; y0: number; x1: number; y1: number; red: boolean; w: number; h: number; bm: Uint8Array }
export interface RasterWord { text: string; x: number; y: number; w: number; h: number; red: boolean; conf: number; chars: RasterChar[] }
export interface RGlyph { l: string; w: number; h: number; bm: Uint8Array }

const INK_TH = 100;

/** Inktwaarde 0..255 en kleur van één pixel. */
function ink(r: number, g: number, b: number): [number, boolean] {
  if (r > 120 && r - g > 60 && r - b > 60) return [Math.min(255, (r - Math.max(g, b)) * 1.1), true];
  const mn = Math.min(r, g, b), mx = Math.max(r, g, b);
  if (mx - mn > 40) return [0, false]; // gekleurd (groene/rode cirkels e.d.)
  return [255 - mn, false];
}

let lib: RGlyph[] | null = null;
function b64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
export function rasterLibrary(): RGlyph[] {
  if (!lib) lib = (glyphData as { glyphs: { l: string; w: number; h: number; d: string }[] }).glyphs.map(g => ({ l: g.l, w: g.w, h: g.h, bm: b64(g.d) }));
  return lib;
}

/** Tekens (gegroepeerde inktcomponenten) binnen een regio. */
export function rasterChars(rgba: Uint8ClampedArray, w: number, h: number, region?: Region, maxSize = 40): RasterChar[] {
  const R = region ?? { x0: 0, y0: 0, x1: w, y1: h };
  const x0 = Math.max(0, R.x0 | 0), y0 = Math.max(0, R.y0 | 0), x1 = Math.min(w, Math.ceil(R.x1)), y1 = Math.min(h, Math.ceil(R.y1));
  const A = new Uint8Array(w * h), red = new Uint8Array(w * h);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = y * w + x;
    const [a, rd] = ink(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]);
    A[i] = a; red[i] = rd ? 1 : 0;
  }
  // lange horizontale/verticale lijnen (veldlijnen, kaders, net) wissen: tekst raakt ze soms
  const RUN = 40;
  const kill = new Uint8Array(w * h);
  for (let y = y0; y < y1; y++) {
    let s = x0;
    for (let x = x0; x <= x1; x++) {
      if (x < x1 && A[y * w + x] >= INK_TH) continue;
      if (x - s >= RUN) for (let k = s; k < x; k++) kill[y * w + k] = 1;
      s = x + 1;
    }
  }
  for (let x = x0; x < x1; x++) {
    let s = y0;
    for (let y = y0; y <= y1; y++) {
      if (y < y1 && A[y * w + x] >= INK_TH) continue;
      if (y - s >= RUN) for (let k = s; k < y; k++) kill[k * w + x] = 1;
      s = y + 1;
    }
  }
  for (let i = 0; i < kill.length; i++) if (kill[i]) A[i] = 0;
  const seen = new Uint8Array(w * h);
  interface Comp { x0: number; y0: number; x1: number; y1: number; red: number; n: number; px: number[] }
  const comps: Comp[] = [];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const i = y * w + x;
    if (seen[i] || A[i] < INK_TH) continue;
    const st = [i]; seen[i] = 1;
    const c: Comp = { x0: x, y0: y, x1: x, y1: y, red: 0, n: 0, px: [] };
    while (st.length) {
      const j = st.pop()!; const jx = j % w, jy = (j / w) | 0;
      c.n++; c.red += red[j]; c.px.push(j);
      if (jx < c.x0) c.x0 = jx; if (jx > c.x1) c.x1 = jx; if (jy < c.y0) c.y0 = jy; if (jy > c.y1) c.y1 = jy;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = jx + dx, ny = jy + dy;
        if (nx < x0 || ny < y0 || nx >= x1 || ny >= y1) continue;
        const k = ny * w + nx;
        if (!seen[k] && A[k] >= INK_TH) { seen[k] = 1; st.push(k); }
      }
    }
    const cw = c.x1 - c.x0 + 1, ch = c.y1 - c.y0 + 1;
    if (cw > maxSize || ch > maxSize) continue; // lijnen, balken
    if (cw >= 12 && ch <= 2) continue; // stukje lijn
    if (ch >= 12 && cw <= 2) continue; // stukje stippellijn
    comps.push(c);
  }
  // componenten die horizontaal overlappen en verticaal dicht bij elkaar liggen = één teken
  comps.sort((a, b) => a.x0 - b.x0);
  const groups: Comp[][] = [];
  for (const c of comps) {
    const g = groups.find(g => g.some(o => {
      const ov = Math.min(o.x1, c.x1) - Math.max(o.x0, c.x0) + 1;
      const vgap = Math.max(o.y0, c.y0) - Math.min(o.y1, c.y1);
      return ov >= Math.min(o.x1 - o.x0 + 1, c.x1 - c.x0 + 1) * 0.5 && vgap <= 3 && (o.red > o.n / 2) === (c.red > c.n / 2);
    }));
    if (g) g.push(c); else groups.push([c]);
  }
  const out: RasterChar[] = [];
  for (const g of groups) {
    const cx0 = Math.min(...g.map(c => c.x0)), cx1 = Math.max(...g.map(c => c.x1));
    const cy0 = Math.min(...g.map(c => c.y0)), cy1 = Math.max(...g.map(c => c.y1));
    const cw = cx1 - cx0 + 1, ch = cy1 - cy0 + 1;
    // bitmap: alle (ook zwakke) inkt binnen de box die aan een component grenst
    const bm = new Uint8Array(cw * ch);
    const own = new Set<number>();
    for (const c of g) for (const p of c.px) own.add(p);
    for (let y = cy0; y <= cy1; y++) for (let x = cx0; x <= cx1; x++) {
      const i = y * w + x;
      let near = own.has(i);
      if (!near) for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1 && !near; dx++) if (own.has((y + dy) * w + x + dx)) near = true;
      if (near) bm[(y - cy0) * cw + (x - cx0)] = A[i];
    }
    const nRed = g.reduce((a, c) => a + c.red, 0), n = g.reduce((a, c) => a + c.n, 0);
    out.push({ x0: cx0, y0: cy0, x1: cx1, y1: cy1, red: nRed > n / 2, w: cw, h: ch, bm });
  }
  return out.sort((a, b) => a.x0 - b.x0);
}

export function glyphDist(a: { w: number; h: number; bm: Uint8Array }, b: { w: number; h: number; bm: Uint8Array }): number {
  if (Math.abs(a.w - b.w) > 1 || Math.abs(a.h - b.h) > 1) return 9;
  const W = Math.max(a.w, b.w), H = Math.max(a.h, b.h);
  let best = 9;
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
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

/** Beste glyph (of meerdere aaneengeplakte glyphs) voor een teken. */
export function classify(c: RasterChar): { text: string; d: number } {
  const L = rasterLibrary();
  let best = '?', bd = 9;
  for (const g of L) { const d = glyphDist(c, g); if (d < bd) { bd = d; best = g.l; } }
  if (bd < 0.12) return { text: best, d: bd };
  // aaneengeplakte tekens: probeer te splitsen in 2 of 3 glyphs van dezelfde hoogte
  const split = splitTouching(c, L);
  if (split && split.d < Math.min(bd, 0.14)) return split;
  if (bd < 0.2) return { text: best, d: bd };
  // ander formaat van hetzelfde lettertype (bv. grote 0/9 die niet in de samples zaten)
  const sc = scaledMatch(c, L);
  if (sc && sc.d < 0.16) return sc;
  return { text: '?', d: 1 };
}

const NW = 12, NH = 16;
function norm(g: { w: number; h: number; bm: Uint8Array }): Float32Array {
  const out = new Float32Array(NW * NH);
  for (let y = 0; y < NH; y++) for (let x = 0; x < NW; x++) {
    // gemiddelde over het bronvak
    const sx0 = x * g.w / NW, sx1 = (x + 1) * g.w / NW, sy0 = y * g.h / NH, sy1 = (y + 1) * g.h / NH;
    let s = 0, n = 0;
    for (let yy = Math.floor(sy0); yy < Math.ceil(sy1); yy++) for (let xx = Math.floor(sx0); xx < Math.ceil(sx1); xx++) { s += g.bm[yy * g.w + xx]; n++; }
    out[y * NW + x] = n ? s / n / 255 : 0;
  }
  return out;
}
function scaledMatch(c: RasterChar, L: RGlyph[]): { text: string; d: number } | null {
  if (c.h < 8) return null;
  const a = norm(c), ar = c.w / c.h;
  let best: RGlyph | null = null, bd = 9;
  for (const g of L) {
    if (g.h < 8 || g.l.length !== 1 || Math.abs(g.w / g.h - ar) > 0.12) continue;
    const b = norm(g);
    let d = 0;
    for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]);
    d /= a.length;
    if (d < bd) { bd = d; best = g; }
  }
  return best ? { text: best.l, d: bd } : null;
}

function sub(c: RasterChar, sx: number, ex: number): { w: number; h: number; bm: Uint8Array } {
  // kolommen [sx, ex) en bijsnijden tot de inkt-bbox verticaal
  const w = ex - sx;
  let t = c.h, b = -1;
  for (let y = 0; y < c.h; y++) for (let x = sx; x < ex; x++) if (c.bm[y * c.w + x] >= INK_TH) { if (y < t) t = y; if (y > b) b = y; }
  if (b < 0) return { w, h: 0, bm: new Uint8Array(0) };
  const h = b - t + 1;
  const bm = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) bm[y * w + x] = c.bm[(y + t) * c.w + sx + x];
  return { w, h, bm };
}

function splitTouching(c: RasterChar, L: RGlyph[]): { text: string; d: number } | null {
  const cands = L.filter(g => Math.abs(g.h - c.h) <= 1 && g.w < c.w);
  if (!cands.length) return null;
  // DP over kolomposities: best[x] = minimale gewogen afstand om kolommen [0,x) te dekken
  const W = c.w;
  const best: { d: number; t: string; n: number }[] = Array.from({ length: W + 1 }, () => ({ d: Infinity, t: '', n: 0 }));
  best[0] = { d: 0, t: '', n: 0 };
  for (let x = 0; x < W; x++) {
    if (!isFinite(best[x].d)) continue;
    for (const g of cands) for (const ow of [-1, 0, 1]) {
      const ex = x + g.w + ow;
      if (ex > W || ex <= x + 1) continue;
      const part = sub(c, x, ex);
      if (!part.h) continue;
      const d = glyphDist(part, g);
      if (d > 0.2) continue;
      const tot = best[x].d + d * (ex - x);
      if (tot < best[ex].d) best[ex] = { d: tot, t: best[x].t + g.l, n: best[x].n + 1 };
    }
  }
  const r = best[W];
  if (!isFinite(r.d) || r.n < 2) return null;
  return { text: r.t, d: r.d / W };
}

/** Groepeer tekens tot woorden (zelfde regel, kleine tussenruimte, zelfde kleur). */
export function groupWords(chars: RasterChar[], gapFactor = 0.45): RasterChar[][] {
  const words: RasterChar[][] = [];
  for (const c of [...chars].sort((a, b) => a.x0 - b.x0)) {
    const wd = words.find(g => {
      const last = g[g.length - 1];
      const gy0 = Math.min(...g.map(o => o.y0)), gy1 = Math.max(...g.map(o => o.y1));
      const ov = Math.min(gy1, c.y1) - Math.max(gy0, c.y0) + 1;
      const gh = Math.max(gy1 - gy0 + 1, c.h);
      return ov >= Math.min(gy1 - gy0 + 1, c.h) * 0.5 && c.x0 - last.x1 - 1 <= Math.max(2, gh * gapFactor) && c.red === last.red;
    });
    if (wd) wd.push(c); else words.push([c]);
  }
  return words;
}

export function rasterWords(rgba: Uint8ClampedArray, w: number, h: number, region?: Region, gapFactor = 0.45): RasterWord[] {
  const words = groupWords(rasterChars(rgba, w, h, region), gapFactor);
  return words.map(g => {
    let text = '', worst = 0;
    for (const c of g) { const r = classify(c); text += r.text; worst = Math.max(worst, r.d); }
    text = text.replace(/°/g, ''); // los rondje van '%'
    const x0 = Math.min(...g.map(c => c.x0)), x1 = Math.max(...g.map(c => c.x1));
    const y0 = Math.min(...g.map(c => c.y0)), y1 = Math.max(...g.map(c => c.y1));
    return { text, x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, red: g.some(c => c.red), conf: 1 - worst, chars: g };
  });
}
