// Rapporten groeperen tot matchen (zonder pdf.js, zodat dit licht blijft).
import { teamKey } from '../model/teams.ts';
import type { Match, ParsedReport } from '../model/types.ts';

export function matchId(r: ParsedReport): string {
  const h = r.header;
  return [h.date, h.time, teamKey(h.home), teamKey(h.away)].join('|');
}

/** Voeg nieuwe rapporten samen met bestaande matchen (zelfde type + ploeg wordt vervangen). */
export function mergeIntoMatches(existing: Match[], reports: ParsedReport[]): Match[] {
  const byId = new Map(existing.map(m => [m.id, { ...m, reports: [...m.reports] }]));
  for (const r of reports) {
    const id = matchId(r);
    let m = byId.get(id);
    if (!m) { m = { id, header: r.header, reports: [], importedAt: new Date().toISOString() }; byId.set(id, m); }
    const k = (x: ParsedReport) => x.type + '|' + (x.team ? teamKey(x.team) : '');
    m.reports = m.reports.filter(x => k(x) !== k(r));
    m.reports.push(r);
    // Match Report heeft de meest volledige kop (setduur, tussenstanden, juiste spaties)
    if (r.type === 'matchReport') m.header = r.header;
  }
  return [...byId.values()].sort((a, b) => (a.header.date + a.header.time).localeCompare(b.header.date + b.header.time));
}
