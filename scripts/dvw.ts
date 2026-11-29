// Debug: een .dvw-bestand inlezen en de afgeleide rapporten samenvatten.
// Gebruik: node scripts/dvw.ts <bestand.dvw>
import fs from 'node:fs';
import { parseDvw, decodeDvw } from '../src/parser/dvw.ts';
import type { MatchReportData, RalliesData, DirectionsData } from '../src/model/types.ts';
const f = process.argv[2];
const reps = parseDvw(decodeDvw(new Uint8Array(fs.readFileSync(f))), f.split('/').pop());
const h = reps[0].header;
console.log(`${h.date} ${h.time} ${h.home} ${h.setsHome}-${h.setsAway} ${h.away} [${h.label}] sets=${h.sets.map(s => `${s.home}-${s.away}(${s.duration})`).join(',')}`);
for (const r of reps) {
  const bad = r.checks.filter(c => !c.ok);
  let extra = '';
  if (r.type === 'matchReport') extra = (r as MatchReportData).teams.map(t => `${t.team}: ${t.players.length} sp, aanval ${t.totals.attack.pts}/${t.totals.attack.tot}, opslag ${t.totals.serve.pts}#/${t.totals.serve.err}= op ${t.totals.serve.tot}, rec ${t.totals.reception.pos}% op ${t.totals.reception.tot}, BP ${t.totals.points.bp}, gewonnen ${t.sets.map(s => s.pointsWon.serve + s.pointsWon.attack + s.pointsWon.block + s.pointsWon.oppErr).join('/')}`).join(' | ');
  if (r.type === 'rallies') { const rs = (r as RalliesData).rallies; extra = `${rs.length} rally's, ${(r as RalliesData).timeouts.length} time-outs, eerste ${rs[0]?.start}, laatste ${rs[rs.length - 1]?.end}`; }
  if ('panels' in r && r.type !== 'teamDistribution') extra = `${(r as DirectionsData).panels.length} panelen, ${(r as DirectionsData).panels.reduce((a, p) => a + p.arrows.length, 0)} pijlen`;
  console.log(r.type.padEnd(30), (r.team ?? '').padEnd(16), `checks ${r.checks.length - bad.length}/${r.checks.length}`, extra);
  for (const b of bad) console.log('   ✗', b.msg);
}
