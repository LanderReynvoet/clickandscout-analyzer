// Detectie van pijlen (aanvals-/opslagrichtingen) in de veldafbeeldingen van Click&Scout.
// Werkwijze: pixels per kleur classificeren, veldlijnen wegnemen, pijlpunten zoeken als
// "dikke" vlekken, en vanuit elke pijlpunt de lijn terug volgen tot het startpunt.
import type { Arrow } from '../model/types.ts';

export const Col = { None: 0, Black: 1, Green: 2, Red: 3, Grey: 4 } as const;
export type Col = typeof Col[keyof typeof Col];

export interface Court { x0: number; x1: number; y0: number; y1: number; netX: number | null; netY: number | null }

export function classify(rgba: Uint8ClampedArray, w: number, h: number): Uint8Array {
  const m = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2];
    if (g - r > 40 && g - b > 30) m[i] = Col.Green;
    else if (r - g > 80 && r - b > 80) m[i] = Col.Red;
    else if (Math.max(r, g, b) < 110) m[i] = Col.Black;
    else if (Math.max(r, g, b) < 215 && Math.abs(r - g) < 20 && Math.abs(g - b) < 20) m[i] = Col.Grey;
  }
  return m;
}

/** Zoek het veld: lange zwarte horizontale/verticale lijnen. */
export function findCourt(m: Uint8Array, w: number, h: number): { court: Court; lineMask: Uint8Array } {
  const colCov = new Array(w).fill(0), rowCov = new Array(h).fill(0);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x] === Col.Black) { colCov[x]++; rowCov[y]++; }
  const lineMask = new Uint8Array(w * h);
  const longCols = colCov.map((c, x) => ({ c, x })).filter(o => o.c > h * 0.55).map(o => o.x);
  const longRows = rowCov.map((c, y) => ({ c, y })).filter(o => o.c > w * 0.45).map(o => o.y);
  // markeer lange lijnen (enkel aaneengesloten stukken > 40% van de lengte)
  for (const x of longCols) markRuns(m, w, h, x, true, lineMask);
  for (const y of longRows) markRuns(m, w, h, y, false, lineMask);
  const clusters = (v: number[]) => { const out: number[][] = []; for (const x of v) { const l = out[out.length - 1]; if (l && x - l[l.length - 1] <= 2) l.push(x); else out.push([x]); } return out.map(c => (c[0] + c[c.length - 1]) / 2); };
  const cx = clusters(longCols), cy = clusters(longRows);
  const court: Court = {
    x0: cx.length ? cx[0] : 0, x1: cx.length > 1 ? cx[cx.length - 1] : w - 1,
    y0: cy.length ? cy[0] : 0, y1: cy.length > 1 ? cy[cy.length - 1] : h - 1,
    netX: null, netY: null,
  };
  const innerX = cx.filter(x => x > court.x0 + 5 && x < court.x1 - 5);
  const innerY = cy.filter(y => y > court.y0 + 5 && y < court.y1 - 5);
  if (court.x1 - court.x0 >= court.y1 - court.y0) court.netX = innerX.length ? innerX[0] : (court.x0 + court.x1) / 2;
  else court.netY = innerY.length ? innerY[0] : (court.y0 + court.y1) / 2;
  return { court, lineMask };
}

function markRuns(m: Uint8Array, w: number, h: number, k: number, vertical: boolean, out: Uint8Array) {
  const len = vertical ? h : w;
  let start = -1;
  const at = (i: number) => (vertical ? i * w + k : k * w + i);
  for (let i = 0; i <= len; i++) {
    const on = i < len && m[at(i)] === Col.Black;
    if (on && start < 0) start = i;
    if (!on && start >= 0) {
      if (i - start > len * 0.3) for (let j = start; j < i; j++) for (let d = -2; d <= 2; d++) {
        const kk = k + d; if (kk < 0 || kk >= (vertical ? w : h)) continue;
        const idx = vertical ? j * w + kk : kk * w + j;
        if (m[idx] === Col.Black) out[idx] = 1;
      }
      start = -1;
    }
  }
}

interface Head { color: Col; px: number[]; cx: number; cy: number }

function findHeads(m: Uint8Array, lineMask: Uint8Array, w: number, h: number): Head[] {
  const r = 2;
  const thick = new Uint8Array(w * h);
  for (let y = r; y < h - r; y++) for (let x = r; x < w - r; x++) {
    const c = m[y * w + x];
    if (c !== Col.Black && c !== Col.Green && c !== Col.Red) continue;
    if (lineMask[y * w + x]) continue;
    let ok = true;
    for (let dy = -r; dy <= r && ok; dy++) for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy > r * r + 1) continue;
      const i = (y + dy) * w + x + dx;
      if (m[i] !== c || lineMask[i]) { ok = false; break; }
    }
    if (ok) thick[y * w + x] = c;
  }
  const seen = new Uint8Array(w * h);
  const heads: Head[] = [];
  for (let i = 0; i < w * h; i++) {
    if (!thick[i] || seen[i]) continue;
    const c = thick[i];
    const stack = [i], px: number[] = [];
    seen[i] = 1;
    while (stack.length) {
      const j = stack.pop()!; px.push(j);
      const x = j % w, y = (j / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const k = ny * w + nx; if (!seen[k] && thick[k] === c) { seen[k] = 1; stack.push(k); }
      }
    }
    if (px.length < 3) continue;
    let sx = 0, sy = 0; for (const j of px) { sx += j % w; sy += (j / w) | 0; }
    heads.push({ color: c as Col, px, cx: sx / px.length, cy: sy / px.length });
  }
  return heads;
}

export interface RawArrow { x1: number; y1: number; x2: number; y2: number; color: Col; len: number }

export function detectArrows(rgba: Uint8ClampedArray, w: number, h: number): { arrows: RawArrow[]; court: Court } {
  const m = classify(rgba, w, h);
  const { court, lineMask } = findCourt(m, w, h);
  const heads = findHeads(m, lineMask, w, h);
  const arrows: RawArrow[] = [];
  const same = (x: number, y: number, c: Col) => {
    const xi = Math.round(x), yi = Math.round(y);
    if (xi < 0 || yi < 0 || xi >= w || yi >= h) return false;
    // tolerantie van 1 pixel rondom (anti-aliasing)
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = xi + dx, yy = yi + dy;
      if (xx >= 0 && yy >= 0 && xx < w && yy < h && m[yy * w + xx] === c) return true;
    }
    return false;
  };
  const trace = (hd: Head, a: number, tolerant: boolean) => {
    const dx = Math.cos((a * Math.PI) / 180), dy = Math.sin((a * Math.PI) / 180);
    let last = 0, gap = 0, strict = 0;
    for (let t = 1; t < Math.max(w, h) * 1.5; t++) {
      const x = hd.cx + dx * t, y = hd.cy + dy * t;
      if (x < 0 || y < 0 || x >= w || y >= h) break;
      const on = m[Math.round(y) * w + Math.round(x)] === hd.color;
      if (on) strict++;
      if (tolerant ? same(x, y, hd.color) : on) { last = t; gap = 0; } else if (++gap > 7) break;
    }
    // voorkeur voor stralen die echt op de lijn liggen
    return last + strict * 0.05;
  };
  // typische oppervlakte van één pijlpunt (mediaan); grotere vlekken = samengesmolten pijlpunten
  const areas = heads.map(h => h.px.length).sort((a, b) => a - b);
  const typArea = areas.length ? Math.max(areas[areas.length >> 1], 12) : 12;
  for (const hd of heads) {
    const k = Math.min(4, Math.max(1, Math.round(hd.px.length / typArea)));
    const scores: { a: number; s: number }[] = [];
    for (let a = 0; a < 360; a += 1) scores.push({ a, s: trace(hd, a, true) });
    // lokale maxima, gesorteerd op score
    const peaks = scores.filter((o, i) => o.s >= scores[(i + 359) % 360].s && o.s >= scores[(i + 1) % 360].s).sort((x, y) => y.s - x.s);
    const chosen: { a: number; s: number }[] = [];
    for (const pk of peaks) {
      if (chosen.length >= k) break;
      if (pk.s < 12 || (chosen.length && pk.s < chosen[0].s * 0.3)) break;
      if (chosen.some(c => Math.min(Math.abs(c.a - pk.a), 360 - Math.abs(c.a - pk.a)) < 6)) continue;
      chosen.push(pk);
    }
    for (const ch of chosen) {
    let bestA = ch.a, bestL = ch.s;
    // verfijn hoek in stappen van 0.25°
    for (let a = ch.a - 1; a <= ch.a + 1; a += 0.25) {
      const sc = trace(hd, a, false) + 0.001;
      if (sc > bestL) { bestL = sc; bestA = a; }
    }
    const L = Math.floor(bestL);
    if (L < 12) continue;
    const dx = Math.cos((bestA * Math.PI) / 180), dy = Math.sin((bestA * Math.PI) / 180);
    // punt van de pijl: verste kop-pixel tegen de lijnrichting in
    let tip = 0;
    for (const j of hd.px) { const px = j % w - hd.cx, py = ((j / w) | 0) - hd.cy; tip = Math.max(tip, -(px * dx + py * dy)); }
    // vormcontrole 1: een echte pijlpunt is een brede driehoek (breedte loodrecht op de lijn)
    const at = (x: number, y: number) => { const xi = Math.round(x), yi = Math.round(y); return xi >= 0 && yi >= 0 && xi < w && yi < h && m[yi * w + xi] === hd.color; };
    let maxWidth = 0;
    for (let t = -tip; t <= tip + 6; t += 1) {
      const ax = hd.cx + dx * t, ay = hd.cy + dy * t;
      if (!at(ax, ay)) continue;
      let a1 = 0, a2 = 0;
      while (a1 < 20 && at(ax - dy * (a1 + 1), ay + dx * (a1 + 1))) a1++;
      while (a2 < 20 && at(ax + dy * (a2 + 1), ay - dx * (a2 + 1))) a2++;
      maxWidth = Math.max(maxWidth, a1 + a2 + 1);
    }
    if (maxWidth < 6) continue;
    // vormcontrole 2: voorbij de punt mag de lijn niet doorlopen (anders is het een kruising)
    let beyond = 0;
    for (let k = 3; k <= 12; k++) if (at(hd.cx - dx * (tip + k), hd.cy - dy * (tip + k))) beyond++;
    if (beyond >= 6) continue;
    arrows.push({ x1: hd.cx + dx * L, y1: hd.cy + dy * L, x2: hd.cx - dx * (tip + 2), y2: hd.cy - dy * (tip + 2), color: hd.color, len: L });
    }
  }
  return { arrows, court };
}

/** Normaliseer naar veldcoördinaten: x langs het veld (0..1, net op 0.5), y over de breedte (0..1). */
export function normalize(a: RawArrow, c: Court): Arrow {
  const landscape = c.netX !== null;
  const nx = (x: number, y: number) => landscape ? (x - c.x0) / (c.x1 - c.x0) : (y - c.y0) / (c.y1 - c.y0);
  const ny = (x: number, y: number) => landscape ? (y - c.y0) / (c.y1 - c.y0) : 1 - (x - c.x0) / (c.x1 - c.x0);
  // Click&Scout-kleuren (geverifieerd tegen Attack Statistics): zwart = punt (#), rood = fout (= of /), groen = bal in spel
  const outcome = a.color === Col.Black ? 'point' : a.color === Col.Red ? 'error' : 'continue';
  const r = (v: number) => Math.round(v * 1000) / 1000;
  return { x1: r(nx(a.x1, a.y1)), y1: r(ny(a.x1, a.y1)), x2: r(nx(a.x2, a.y2)), y2: r(ny(a.x2, a.y2)), outcome };
}
