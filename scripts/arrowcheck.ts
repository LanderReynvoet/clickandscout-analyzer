import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import fs from 'node:fs'; import path from 'node:path';
import { readPdf } from '../src/parser/pdf.ts';
import { parseReport } from '../src/parser/reports.ts';
import type { ParsedReport, AttackStatsData, DirectionsData, MatchReportData } from '../src/model/types.ts';
const files: string[] = [];
(function walk(d: string) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (f.startsWith('Click') && f.endsWith('.pdf')) files.push(p); } })('samples');
const reps: ParsedReport[] = [];
for (const f of files) reps.push(parseReport(await readPdf(pdfjs as never, new Uint8Array(fs.readFileSync(f))), path.basename(f)));
const key = (r: ParsedReport) => r.header.time + '|' + r.team;
let tot = 0, totExp = 0;
for (const d of reps.filter(r => r.type.endsWith('Directions') || r.type === 'playerAttackDirectionsByType') as DirectionsData[]) {
  const as = reps.find(r => r.type === 'attackStatistics' && key(r) === key(d)) as AttackStatsData | undefined;
  const mr = reps.find(r => r.type === 'matchReport' && r.header.time === d.header.time) as MatchReportData | undefined;
  const lines: string[] = [];
  const by = new Map<string, number>();
  for (const p of d.panels) { const k = (p.player ? p.player.number : p.rotation ?? '') + '|' + p.category; by.set(k, (by.get(k) ?? 0) + p.arrows.length); }
  if (d.type === 'playerAttackDirectionsByType') {
    const per = new Map<number, number>(); for (const p of d.panels) if (p.player) per.set(p.player.number, (per.get(p.player.number) ?? 0) + p.arrows.length);
    for (const [n, c] of per) { const e = as?.rows.find(r => r.number === n)?.phases.all?.total.tot; lines.push(`#${n} ${c}/${e}`); tot += c; totExp += e ?? 0; }
  } else if (d.type === 'playerAttackDirections') {
    for (const [k, c] of by) { const [n, cat] = k.split('|'); const e = as?.rows.find(r => r.number === Number(n))?.phases[cat as 'afterPosRec']?.total.tot; lines.push(`#${n}${cat === 'afterPosRec' ? 'P' : 'T'} ${c}/${e}`); tot += c; totExp += e ?? 0; }
  } else if (d.type === 'playerServeDirections') {
    const team = mr?.teams.find(t => t.team === d.team);
    const per = new Map<number, number>(); for (const p of d.panels) if (p.player) per.set(p.player.number, (per.get(p.player.number) ?? 0) + p.arrows.length);
    for (const [n, c] of per) { const e = team?.players.find(p => p.number === n)?.serve.tot; lines.push(`#${n} ${c}/${e}`); tot += c; totExp += e ?? 0; }
  } else {
    const s = d.panels.reduce((a, p) => a + p.arrows.length, 0); const e = as?.rows.find(r => r.name === 'Team')?.phases.all?.total.tot; lines.push(`team ${s}/${e}`); tot += s; totExp += e ?? 0;
  }
  console.log(d.type.padEnd(30), d.header.label.padEnd(14), (d.team ?? '').padEnd(15), lines.join('  '), d.checks.filter(c => !c.ok).map(c => c.msg).join(';'));
}
console.log('totaal pijlen', tot, 'verwacht', totExp);
