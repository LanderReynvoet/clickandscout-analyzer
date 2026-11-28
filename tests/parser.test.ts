// Tests op echte Click&Scout-PDF's. De PDF's staan niet in de repo (privacy):
// zet ze lokaal in ./samples om deze tests te draaien.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { readPdf } from '../src/parser/pdf.ts';
import { parseReport } from '../src/parser/reports.ts';
import type { MatchReportData, GeneralStatsData, AttackStatsData, DirectionsData, ParsedReport, ReceptionData, DistributionData } from '../src/model/types.ts';
import { parseBarLabel } from '../src/parser/graphics.ts';
import { mergeIntoMatches } from '../src/lib/merge.ts';
import { teamMatch, teamKey } from '../src/lib/analysis.ts';
import { crossChecks } from '../src/lib/rotations.ts';

const ROOT = path.resolve(__dirname, '../samples');
const files: string[] = [];
if (fs.existsSync(ROOT)) (function walk(d: string) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (f.startsWith('Click') && f.endsWith('.pdf')) files.push(p); } })(ROOT);
const has = files.length > 0;

async function load(match: RegExp): Promise<ParsedReport> {
  const f = files.find(x => match.test(x));
  if (!f) throw new Error('sample ontbreekt: ' + match);
  return parseReport(await readPdf(pdfjs as never, new Uint8Array(fs.readFileSync(f))), path.basename(f));
}

describe.skipIf(!has)('Click&Scout parser (lokale samples)', () => {
  it('alle rapporten herkend en alle controles OK', async () => {
    for (const f of files) {
      const r = parseReport(await readPdf(pdfjs as never, new Uint8Array(fs.readFileSync(f))), path.basename(f));
      const bad = r.checks.filter(c => !c.ok);
      expect(bad, f).toEqual([]);
      expect(r.header.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  }, 120_000);

  it('Match Report hoofdmatch: score en totalen', async () => {
    const r = await load(/Hoofdmatch\/Click&Scout - Match Report/) as MatchReportData;
    expect(r.header.sets.map(s => [s.home, s.away])).toEqual([[21, 25], [14, 25], [22, 25]]);
    expect([r.header.pointsHome, r.header.pointsAway]).toEqual([57, 75]);
    expect(r.header.time).toBe('17:48');
    const away = r.teams[1];
    expect(away.totals.attack).toEqual({ tot: 125, err: 10, blo: 5, pts: 52, pct: 42 });
    expect(away.totals.reception).toEqual({ tot: 54, err: 2, pos: 67, exc: 50 });
    expect(away.sets.map(s => s.pointsWon)).toEqual([
      { serve: 0, attack: 18, block: 3, oppErr: 4 },
      { serve: 0, attack: 15, block: 0, oppErr: 10 },
      { serve: 2, attack: 19, block: 2, oppErr: 2 },
    ]);
    const p6 = away.players.find(p => p.number === 6)!;
    expect(p6.lineup.map(l => l.start)).toEqual([4, 5, 4]);
    const p9 = away.players.find(p => p.number === 9)!;
    expect(p9.lineup.map(l => l.setter)).toEqual([false, true, true]);
  });

  it('General Statistics reserven: teamopslag', async () => {
    const r = await load(/Voormatch\/Click&Scout - General Statistics VCK/) as GeneralStatsData;
    const team = r.rows.find(x => x.name === 'Team')!;
    expect(team.serve!.total).toEqual({ tot: 65, c: { '=': 9, '/': 5, '-': 31, '!': 6, '+': 7, '#': 7 }, pct: 11, eff: 38 });
    expect(team.block!.total.eff).toBe(-10);
  });

  it('Attack Statistics hoofdmatch: fases', async () => {
    const r = await load(/Hoofdmatch\/Click&Scout - Attack Statistics VCK/) as AttackStatsData;
    const team = r.rows.find(x => x.name === 'Team')!;
    expect(team.phases.all!.total.tot).toBe(125);
    expect(team.phases.afterPosRec!.total).toMatchObject({ tot: 33, pct: 52, eff: 42 });
    expect(team.phases.transition!.sets.map(s => s?.tot)).toEqual([40, 18, 20]);
  });

  it('pijlen: aantallen en kleurbetekenis kloppen met Attack Statistics', async () => {
    const d = await load(/Hoofdmatch\/Click&Scout - Player Attack Directions VCK/) as DirectionsData;
    const as = await load(/Hoofdmatch\/Click&Scout - Attack Statistics VCK/) as AttackStatsData;
    let arrows = 0, points = 0, expTot = 0, expPts = 0;
    for (const p of d.panels) {
      const l = as.rows.find(r => r.number === p.player?.number)?.phases[p.category as 'afterPosRec']?.total;
      arrows += p.arrows.length; points += p.arrows.filter(a => a.outcome === 'point').length;
      expTot += l?.tot ?? 0; expPts += l?.c['#'] ?? 0;
    }
    expect(Math.abs(arrows - expTot) / expTot).toBeLessThan(0.08);
    expect(Math.abs(points - expPts) / expPts).toBeLessThan(0.15);
  });

  it('Team Reception hoofdmatch: zones per rotatie en banen per ontvanger', async () => {
    const r = await load(/Hoofdmatch\/Click&Scout - Team Reception VCK/) as ReceptionData;
    expect(r.rotations.map(x => x.rotation)).toEqual(['S1', 'S6', 'S5', 'S4', 'S3', 'S2']);
    expect(r.rotations[0].zones).toEqual([
      { zone: '4', pos: 100, err: 0, tot: 1 }, { zone: '7', pos: 100, err: 0, tot: 3 }, { zone: '8', pos: 100, err: 0, tot: 6 },
    ]);
    expect(r.rotations[2].zones.find(z => z.zone === '8')).toEqual({ zone: '8', pos: 57, err: 1, tot: 7 });
    expect(r.rotations[2].zones.find(z => z.zone === '6')).toEqual({ zone: '6', pos: 0, err: 1, tot: 1 });
    const p11 = r.players.find(p => p.number === 11)!;
    expect(p11.lanes.map(l => l.pos)).toEqual([89, 57, 50]);
  });

  it('Team Distribution hoofdmatch: aanvalszones per scope en rotatie', async () => {
    const d = await load(/Hoofdmatch\/Click&Scout - Team Distribution VCK/) as DistributionData;
    expect(new Set(d.panels.map(p => p.scope))).toEqual(new Set(['Match', 'Set 1', 'Set 2', 'Set 3']));
    const m1 = d.panels.find(p => p.scope === 'Match' && p.rotation === 'S1')!;
    expect(m1.zones).toEqual([{ zone: '4', tot: 7, eff: 28, kill: 28 }, { zone: '3', tot: 3, eff: 66, kill: 66 }]);
    const s2 = d.panels.find(p => p.scope === 'Set 2' && p.rotation === 'S1')!;
    expect(s2.zones).toEqual([{ zone: '3', tot: 2, eff: 50, kill: 50 }]);
  });

  it('receptie en distributie kloppen met Match Report / General / Attack Statistics', async () => {
    const reps: ParsedReport[] = [];
    for (const f of files) reps.push(parseReport(await readPdf(pdfjs as never, new Uint8Array(fs.readFileSync(f))), path.basename(f)));
    let n = 0;
    for (const m of mergeIntoMatches([], reps)) for (const t of [m.header.home, m.header.away]) {
      const cs = crossChecks(teamMatch(m, teamKey(t))!);
      n += cs.length;
      expect(cs.filter(c => !c.ok), `${m.header.label} ${t}`).toEqual([]);
    }
    expect(n).toBeGreaterThan(4);
  }, 120_000);
});

describe('labels van aanvalsbalken', () => {
  it('splitst aaneengeplakte getallen', () => {
    expect(parseBarLabel(['1', '100100'])).toEqual({ tot: 1, eff: 100, kill: 100 });
    expect(parseBarLabel(['2', '50', '50'])).toEqual({ tot: 2, eff: 50, kill: 50 });
    expect(parseBarLabel(['1', '-', '-'])).toEqual({ tot: 1, eff: 0, kill: 0 });
    expect(parseBarLabel(['3', '-33', '-'])).toEqual({ tot: 3, eff: -33, kill: 0 });
    expect(parseBarLabel(['12', '2550'])).toEqual({ tot: 12, eff: 25, kill: 50 });
    expect(parseBarLabel(['7', '99', '99'])).toBeNull();
  });
});
