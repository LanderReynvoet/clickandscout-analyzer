// Beeldanalyse van veldkaarten: pijlen (aanval/opslag), receptie en distributie.
import type { PdfContent, RasterItem, TextItem } from './pdf.ts';
import type { Check, DirectionPanel, ReceptionData, DistributionData, ReportType } from '../model/types.ts';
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

/** Spelerlabels: ofwel "11 ACKE" in één item, ofwel nummer en naam onder elkaar. */
function playerLabels(c: PdfContent, xMax: number, yMin = 135): PlayerLabel[] {
  const out: PlayerLabel[] = [];
  c.pages.forEach((p, pi) => {
    const items = p.texts.filter(t => t.x < xMax && t.y > yMin && t.y < p.height - 25 && !/Release|Reception|Directions/.test(t.text));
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

export function parseReception(_c: PdfContent): Pick<ReceptionData, 'rotations' | 'players' | 'checks'> {
  return { rotations: [], players: [], checks: [] };
}
export function parseDistribution(_c: PdfContent): Pick<DistributionData, 'panels' | 'checks'> {
  return { panels: [], checks: [] };
}
