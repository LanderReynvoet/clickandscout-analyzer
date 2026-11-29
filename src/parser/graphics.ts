// Beeldanalyse van veldkaarten: pijlen (aanval/opslag), receptie en distributie.
import type { PdfContent, RasterItem, TextItem } from './pdf.ts';
import type { Check, DirectionPanel, ReceptionData, DistributionData, ReportType, ReceptionZone, ReceptionLane, DistributionZone } from '../model/types.ts';
import { RECEPTION_ZONES, ATTACK_ZONES } from '../model/types.ts';
import { rasterWords, type RasterWord } from './rastertext.ts';
import { detectArrows, normalize } from './arrows.ts';

interface Placed { r: RasterItem; page: number; cx: number; cy: number }

/** Groepeer op y (rijen) met tolerantie. */
function rowsOf<T extends { cy: number }>(items: T[], tol = 25): T[][] {
  const sorted = [...items].sort((a, b) => a.cy - b.cy);
  const rows: T[][] = [];
  for (const it of sorted) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(last[0].cy - it.cy) < tol) last.push(it); else rows.push([it]);
  }
  return rows;
}

function courtRasters(c: PdfContent): Placed[] {
  const out: Placed[] = [];
  c.pages.forEach((p, i) => {
    for (const r of p.rasters) {
      if (r.iw > 1000 || r.w > p.width * 0.8) continue; // achtergrond
      if (r.ih < 150) continue; // labels/legendes
      out.push({ r, page: i, cx: r.x + r.w / 2, cy: r.y + r.h / 2 });
    }
  });
  return out;
}

interface PlayerLabel { number: number; name: string; page: number; x: number; y: number }

/** Spelerlabels: ofwel "11 NAAM" in één item, ofwel nummer en naam onder elkaar. */
function playerLabels(c: PdfContent, xMax: number, yMin = 135): PlayerLabel[] {
  const out: PlayerLabel[] = [];
  c.pages.forEach((p, pi) => {
    const items = p.texts.filter(t => t.x < xMax && t.y > yMin && t.y < p.height - 25 && !/Release|Reception|Directions|receptie|richting/i.test(t.text));
    const used = new Set<TextItem>();
    for (const t of items) {
      if (used.has(t)) continue;
      const m = t.text.match(/^(\d{1,3})\s*([^\d].*)$/);
      if (m) { out.push({ number: Number(m[1]), name: m[2].trim(), page: pi, x: t.x, y: t.y }); used.add(t); continue; }
      if (/^\d{1,3}$/.test(t.text)) {
        const nm = items.find(o => !used.has(o) && o !== t && o.y > t.y && o.y - t.y < 40 && Math.abs(o.x - t.x) < 40 && !/^\d+$/.test(o.text));
        if (nm) { used.add(nm); used.add(t); out.push({ number: Number(t.text), name: nm.text, page: pi, x: t.x, y: t.y }); }
      }
    }
  });
  return out;
}

function headers(c: PdfContent, re: RegExp): { text: string; x: number }[] {
  const p = c.pages[0];
  return p.texts.filter(t => t.y > 100 && t.y < 175 && re.test(t.text)).map(t => ({ text: t.text, x: t.x }));
}

function panelArrows(r: RasterItem) {
  const { arrows, court } = detectArrows(r.rgba, r.iw, r.ih);
  return arrows.map(a => normalize(a, court));
}

export function parseDirections(c: PdfContent, type: ReportType): { panels: DirectionPanel[]; checks: Check[] } {
  const panels: DirectionPanel[] = [];
  const checks: Check[] = [];
  const rasters = courtRasters(c);

  if (type === 'playerAttackDirectionsByType' || type === 'playerServeDirections') {
    const hdr = headers(c, type === 'playerServeDirections' ? /^(Jump|Jump-Float|Float)$/ : /^(High|Quick|Tense|Super)$/);
    const labels = playerLabels(c, 120);
    for (let pi = 0; pi < c.pages.length; pi++) {
      const rows = rowsOf(rasters.filter(r => r.page === pi));
      const labs = labels.filter(l => l.page === pi).sort((a, b) => a.y - b.y);
      if (rows.length !== labs.length) checks.push({ ok: false, msg: `pagina ${pi + 1}: ${rows.length} rijen velden maar ${labs.length} spelerlabels` });
      rows.forEach((row, k) => {
        const lab = labs[k];
        for (const pl of row) {
          const h = [...hdr].sort((a, b) => Math.abs(a.x - pl.r.x) - Math.abs(b.x - pl.r.x))[0];
          panels.push({ player: lab ? { number: lab.number, name: lab.name } : undefined, category: h?.text ?? '?', arrows: panelArrows(pl.r) });
        }
      });
    }
  } else if (type === 'playerAttackDirections' || type === 'teamAttackDirections') {
    // twee kolommen van "blokken"; elk blok heeft links pos-receptie en rechts transitie/neg
    const mid = c.pages[0].width / 2;
    const labels = type === 'playerAttackDirections' ? playerLabels(c, c.pages[0].width) : [];
    const rotLabels = c.pages.flatMap((p, pi) => p.texts.filter(t => /^S[1-6S]$/.test(t.text) && t.y > 130).map(t => ({ ...t, page: pi, text: t.text === 'SS' ? 'S6' : t.text })));
    for (let pi = 0; pi < c.pages.length; pi++) {
      for (const side of [0, 1]) {
        const rs = rasters.filter(r => r.page === pi && (side === 0 ? r.cx < mid : r.cx >= mid));
        const rows = rowsOf(rs);
        const labs = type === 'playerAttackDirections'
          ? labels.filter(l => l.page === pi && (side === 0 ? l.x < mid : l.x >= mid)).sort((a, b) => a.y - b.y)
          : rotLabels.filter(l => l.page === pi && (side === 0 ? l.x < mid : l.x >= mid)).sort((a, b) => a.y - b.y);
        if (rows.length !== labs.length) checks.push({ ok: false, msg: `pagina ${pi + 1}: ${rows.length} rijen velden maar ${labs.length} labels` });
        rows.forEach((row, k) => {
          const lab = labs[k];
          const blockLeft = side === 0 ? 0 : mid;
          for (const pl of row) {
            const rel = (pl.r.x - blockLeft) / mid; // links in blok = pos-receptie
            const category = rel < 0.4 ? 'afterPosRec' : 'transNeg';
            const panel: DirectionPanel = { category, arrows: panelArrows(pl.r) };
            if (type === 'playerAttackDirections' && lab && 'number' in lab) panel.player = { number: lab.number, name: lab.name };
            if (type === 'teamAttackDirections' && lab) panel.rotation = (lab as TextItem).text;
            panels.push(panel);
          }
        });
      }
    }
  }
  const n = panels.reduce((a, p) => a + p.arrows.length, 0);
  checks.push({ ok: panels.length > 0, msg: `${panels.length} velden, ${n} pijlen herkend` });
  return { panels, checks };
}

// ---------- Team Reception / Team Distribution: getallen in de veldkaarten ----------

/** Veldgeometrie in pixels: buitenlijnen, net en horizontale lijnen onder het net. */
interface CourtGeom { x0: number; x1: number; net: number; lines: number[] }

function courtGeom(r: RasterItem): CourtGeom {
  const { rgba, iw, ih } = r;
  const dark = (x: number, y: number) => { const i = (y * iw + x) * 4; return Math.max(rgba[i], rgba[i + 1], rgba[i + 2]) < 90; };
  // horizontale lijnen: rijen met een lange donkere run
  const rowLen: number[] = [];
  for (let y = 0; y < ih; y++) { let best = 0, run = 0; for (let x = 0; x < iw; x++) { run = dark(x, y) ? run + 1 : 0; if (run > best) best = run; } rowLen.push(best); }
  const lineRows: { y0: number; y1: number }[] = [];
  for (let y = 0; y < ih; y++) if (rowLen[y] > iw * 0.6) { const l = lineRows[lineRows.length - 1]; if (l && l.y1 === y - 1) l.y1 = y; else lineRows.push({ y0: y, y1: y }); }
  // net = dikste lijn (die ook buiten het veld uitsteekt)
  let net = lineRows[0] ?? { y0: ih / 2, y1: ih / 2 };
  for (const l of lineRows) if (l.y1 - l.y0 > net.y1 - net.y0) net = l;
  const netY = Math.round((net.y0 + net.y1) / 2);
  // buitenlijnen: kolommen met een lange donkere verticale run
  const cols: number[] = [];
  for (let x = 0; x < iw; x++) { let run = 0, best = 0; for (let y = 0; y < ih; y++) { run = dark(x, y) ? run + 1 : 0; if (run > best) best = run; } if (best > ih * 0.5) cols.push(x); }
  const x0 = cols.length ? cols[0] : 0, x1 = cols.length ? cols[cols.length - 1] : iw - 1;
  const lines = lineRows.filter(l => l.y0 > net.y1).map(l => Math.round((l.y0 + l.y1) / 2));
  return { x0, x1, net: netY, lines };
}

const cleanWords = (ws: RasterWord[]) => ws.filter(w => w.text && !w.text.includes('?'));
const num = (t: string | undefined): number | null => (t === undefined ? null : t === '-' ? 0 : /^-?\d+$/.test(t) ? Number(t) : null);
/** Kan pct een afgerond percentage k/n zijn? */
const pctOk = (pct: number, n: number) => { for (let k = 0; k <= n; k++) if (Math.round(k / n * 100) === pct || Math.floor(k / n * 100) === pct) return true; return false; };

interface Overlay { r: RasterItem; text: string }
interface Court { r: RasterItem; page: number; label?: Overlay; nameItem?: TextItem }

/** Velden met hun label-overlay (S1..S6 of rugnummer) en (optioneel) naam-tekstitem. */
function courtsWithLabels(c: PdfContent): Court[] {
  const out: Court[] = [];
  c.pages.forEach((p, pi) => {
    const big = p.rasters.filter(r => r.ih >= 400);
    const small = p.rasters.filter(r => r.ih < 100 && r.iw > 200);
    for (const r of big) {
      const ov = small.find(o => o.x >= r.x - 2 && o.x < r.x + r.w && o.y >= r.y && o.y < r.y + r.h);
      const label = ov ? { r: ov, text: cleanWords(rasterWords(ov.rgba, ov.iw, ov.ih)).map(w => w.text).join(' ') } : undefined;
      const nameItem = ov ? p.texts.find(t => t.x > ov.x + 5 && t.x < ov.x + ov.w && t.y >= ov.y - 2 && t.y < ov.y + ov.h && !/^\d+$/.test(t.text)) : undefined;
      out.push({ r, page: pi, label, nameItem });
    }
  });
  return out;
}

export function parseReception(c: PdfContent): Pick<ReceptionData, 'rotations' | 'players' | 'checks'> {
  const checks: Check[] = [];
  const rotations: ReceptionData['rotations'] = [];
  const players: ReceptionData['players'] = [];
  let bad = 0;
  for (const ct of courtsWithLabels(c)) {
    const g = courtGeom(ct.r);
    const { rgba, iw, ih } = ct.r;
    const back = g.lines[g.lines.length - 1] ?? ih - 60;
    const laneW = (g.x1 - g.x0) / 3;
    const laneOf = (x: number) => Math.max(0, Math.min(2, Math.floor((x - g.x0) / laneW)));
    const label = ct.label?.text ?? '';
    if (/^S[1-6]$/.test(label)) {
      const depthH = (back - g.net) / 3;
      const words = cleanWords(rasterWords(rgba, iw, ih, { x0: g.x0 + 2, y0: g.net + 3, x1: g.x1 - 1, y1: back - 1 }));
      const zones: ReceptionZone[] = [];
      for (let d = 0; d < 3; d++) for (let l = 0; l < 3; l++) {
        const ws = words.filter(w => laneOf(w.x + w.w / 2) === l && Math.floor((w.y + w.h / 2 - g.net) / depthH) === d);
        if (!ws.length) continue;
        const big = ws.filter(w => !w.red && w.h >= 18);
        const small = ws.filter(w => w.h < 18);
        const pw = small.find(w => !w.red), ew = small.find(w => w.red);
        const pos = pw ? num(pw.text.replace('%', '')) : null;
        const err = ew ? num(ew.text) : null;
        const tot = big.length === 1 ? num(big[0].text) : null;
        const zone = RECEPTION_ZONES[d][l];
        zones.push({ zone, pos, err, tot });
        const ok = tot !== null && tot > 0 && pos !== null && err !== null && err <= tot && pctOk(pos, tot);
        if (!ok) { bad++; checks.push({ ok: false, msg: `${label} zone ${zone}: onleesbaar (${ws.map(w => w.text + (w.red ? '*' : '')).join(' ')})` }); }
      }
      rotations.push({ rotation: label, zones });
    } else {
      // spelersveld: positiviteit + fouten per baan onder het veld
      const words = cleanWords(rasterWords(rgba, iw, ih, { x0: 0, y0: back + 3, x1: iw, y1: ih }));
      const lanes: ReceptionLane[] = (['L', 'M', 'R'] as const).map((lane, l) => {
        const ws = words.filter(w => laneOf(w.x + w.w / 2) === l);
        const pw = ws.find(w => !w.red), ew = ws.find(w => w.red);
        // '-' als positiviteit = geen positieve recepties (of geen recepties) in die baan → null
        const pos = pw && pw.text !== '-' ? num(pw.text.replace('%', '')) : null;
        const err = ew ? num(ew.text) : null;
        if (!pw || (pos === null && pw.text !== '-') || err === null || (pos ?? 0) > 100) { bad++; checks.push({ ok: false, msg: `speler ${label}: baan ${lane} onleesbaar (${ws.map(w => w.text).join(' ')})` }); }
        return { lane, pos, err };
      });
      const n = /^\d{1,3}$/.test(label) ? Number(label) : null;
      players.push({ name: ct.nameItem?.text.replace(/\s*\(L\)$/, '') ?? '?', number: n, lanes });
    }
  }
  const order = ['S1', 'S6', 'S5', 'S4', 'S3', 'S2'];
  rotations.sort((a, b) => order.indexOf(a.rotation) - order.indexOf(b.rotation));
  checks.push({ ok: rotations.length === 6 && new Set(rotations.map(r => r.rotation)).size === 6, msg: `${rotations.length} rotaties herkend` });
  const tot = rotations.reduce((a, r) => a + r.zones.reduce((b, z) => b + (z.tot ?? 0), 0), 0);
  checks.push({ ok: bad === 0, msg: `${tot} recepties in ${rotations.reduce((a, r) => a + r.zones.length, 0)} zones, ${players.length} ontvangers` });
  return { rotations, players, checks };
}

/** Splits de labeltekens van een aanvalsbalk ("2 50 50", "1 100100", "1 - -") in aantal/eff%/kill%. */
export function parseBarLabel(tokens: string[]): { tot: number; eff: number; kill: number } | null {
  const cands: number[][] = [];
  const valid = (s: string) => s === '-' || /^-?(0|[1-9]\d*)$/.test(s);
  const rec = (i: number, acc: string[]) => {
    if (acc.length > 3) return;
    if (i === tokens.length) { if (acc.length === 3) cands.push(acc.map(t => (t === '-' ? 0 : Number(t)))); return; }
    const t = tokens[i];
    // een token kan uit meerdere aaneengeplakte getallen bestaan
    const splits = (s: string): string[][] => {
      const out: string[][] = [[s]];
      for (let k = 1; k < s.length; k++) for (const rest of splits(s.slice(k))) out.push([s.slice(0, k), ...rest]);
      return out;
    };
    for (const parts of splits(t)) if (parts.every(valid)) rec(i + 1, [...acc, ...parts]);
  };
  rec(0, []);
  const ok = cands.filter(([n, eff, kill]) => {
    if (n < 1 || kill < 0 || kill > 100 || eff < -100 || eff > 100) return false;
    // Click&Scout kapt percentages af (2/3 = 66); afronden ook toelaten
    const is = (v: number, x: number) => Math.trunc(x) === v || Math.round(x) === v;
    for (let k = 0; k <= n; k++) for (let e = 0; k + e <= n; e++) if (is(kill, k / n * 100) && is(eff, (k - e) / n * 100)) return true;
    return false;
  });
  if (!ok.length) return null;
  ok.sort((a, b) => a.join('').length - b.join('').length); // minste extra splitsingen eerst
  const [tot, eff, kill] = ok[0];
  return { tot, eff, kill };
}

export function parseDistribution(c: PdfContent): Pick<DistributionData, 'panels' | 'checks'> {
  const checks: Check[] = [];
  const panels: DistributionData['panels'] = [];
  const courts = courtsWithLabels(c);
  let bad = 0;
  c.pages.forEach((p, pi) => {
    const scopes = p.texts.filter(t => /^(Match|Set \d)$/.test(t.text) && t.x < 60).sort((a, b) => a.y - b.y);
    const rows = rowsOf(courts.filter(ct => ct.page === pi).map(ct => ({ ...ct, cy: ct.r.y })), 20);
    if (rows.length !== scopes.length) checks.push({ ok: false, msg: `pagina ${pi + 1}: ${rows.length} rijen velden maar ${scopes.length} scopelabels` });
    rows.forEach((row, k) => {
      const scope = scopes[k]?.text ?? '?';
      for (const ct of row) {
        const rotation = ct.label?.text ?? '?';
        const g = courtGeom(ct.r);
        const attackLine = g.lines[0] ?? g.net + (ct.r.ih - g.net) / 3;
        const laneW = (g.x1 - g.x0) / 3;
        const words = cleanWords(rasterWords(ct.r.rgba, ct.r.iw, ct.r.ih, { x0: g.x0 + 2, y0: g.net + 1, x1: g.x1 - 1, y1: ct.r.ih }, 0.3)).filter(w => w.h <= 12);
        // labels per regel en baan
        const groups = new Map<string, RasterWord[]>();
        for (const w of words) {
          const l = Math.max(0, Math.min(2, Math.floor((w.x + w.w / 2 - g.x0) / laneW)));
          const line = [...groups.keys()].find(key => { const [ly, ll] = key.split('|').map(Number); return ll === l && Math.abs(ly - w.y) <= 6; });
          const key = line ?? `${w.y}|${l}`;
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key)!.push(w);
        }
        const zones: DistributionZone[] = [];
        for (const [key, ws] of groups) {
          const [ly, l] = key.split('|').map(Number);
          const zone = ATTACK_ZONES[ly < attackLine ? 0 : 1][l];
          const toks = ws.sort((a, b) => a.x - b.x).map(w => w.text);
          const v = parseBarLabel(toks);
          if (!v) { bad++; checks.push({ ok: false, msg: `${scope} ${rotation} zone ${zone}: label onleesbaar (${toks.join(' ')})` }); continue; }
          if (zones.some(z => z.zone === zone)) { bad++; checks.push({ ok: false, msg: `${scope} ${rotation}: zone ${zone} dubbel` }); continue; }
          zones.push({ zone, ...v });
        }
        panels.push({ scope, rotation, zones });
      }
    });
  });
  // controle: per rotatie is de som over de sets gelijk aan de match
  const sum = (scope: (s: string) => boolean, rot: string, zone?: string) => panels.filter(pn => scope(pn.scope) && pn.rotation === rot).reduce((a, pn) => a + pn.zones.filter(z => !zone || z.zone === zone).reduce((b, z) => b + z.tot, 0), 0);
  const rots = [...new Set(panels.map(pn => pn.rotation))];
  const hasSets = panels.some(pn => pn.scope.startsWith('Set'));
  for (const rot of rots) {
    if (!/^S[1-6]$/.test(rot)) { checks.push({ ok: false, msg: `onbekend rotatielabel "${rot}"` }); continue; }
    if (!hasSets) continue;
    const m = sum(s => s === 'Match', rot), s = sum(s => s.startsWith('Set'), rot);
    checks.push({ ok: m === s, msg: `${rot}: aanvallen match (${m}) = som sets (${s})` });
  }
  const n = panels.filter(pn => pn.scope === 'Match').reduce((a, pn) => a + pn.zones.reduce((b, z) => b + z.tot, 0), 0);
  checks.push({ ok: bad === 0 && panels.length > 0, msg: `${panels.length} velden, ${n} aanvallen na positieve receptie (match)` });
  return { panels, checks };
}
