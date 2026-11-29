// Rapporten groeperen tot matchen (zonder pdf.js, zodat dit licht blijft).
import { teamKey } from '../model/teams.ts';
import type { Match, MatchHeader, ParsedReport } from '../model/types.ts';

export function matchId(r: ParsedReport): string {
  const h = r.header;
  return [h.date, h.time, teamKey(h.home), teamKey(h.away)].join('|');
}

// Click&Scout kort lange ploegnamen in de kop af ("Promo Mo..."): dan volstaat een gelijk begin.
const truncated = (k: string) => k.endsWith('...') || k.endsWith('…');
const stem = (k: string) => k.replace(/(\.\.\.|…)$/, '');
export function sameTeam(a: string, b: string): boolean {
  const x = teamKey(a), y = teamKey(b);
  if (x === y) return true;
  if (truncated(x) && stem(x).length >= 3 && stem(truncated(y) ? stem(y) : y).startsWith(stem(x))) return true;
  if (truncated(y) && stem(y).length >= 3 && stem(truncated(x) ? stem(x) : x).startsWith(stem(y))) return true;
  return false;
}
function sameMatch(a: MatchHeader, b: MatchHeader): boolean {
  return a.date === b.date && a.time === b.time && sameTeam(a.home, b.home) && sameTeam(a.away, b.away);
}
/** Vervang afgekorte namen in de kop door de volledige naam uit een rapporttitel, als die er is. */
function fullNames(m: Match): MatchHeader {
  const names = m.reports.map(r => r.team).filter((t): t is string => !!t && !truncated(teamKey(t)));
  const fix = (n: string) => (truncated(teamKey(n)) ? names.find(f => sameTeam(n, f)) ?? n : n);
  return { ...m.header, home: fix(m.header.home), away: fix(m.header.away) };
}

/** Voeg nieuwe rapporten samen met bestaande matchen (zelfde type + ploeg wordt vervangen). */
export function mergeIntoMatches(existing: Match[], reports: ParsedReport[]): Match[] {
  const byId = new Map(existing.map(m => [m.id, { ...m, reports: [...m.reports] }]));
  for (const r of reports) {
    let m = byId.get(matchId(r)) ?? [...byId.values()].find(x => sameMatch(x.header, r.header));
    if (!m) { const id = matchId(r); m = { id, header: r.header, reports: [], importedAt: new Date().toISOString() }; byId.set(id, m); }
    const k = (x: ParsedReport) => x.type + '|' + (x.team ? teamKey(x.team) : '');
    m.reports = m.reports.filter(x => k(x) !== k(r));
    m.reports.push(r);
    // Match Report heeft de meest volledige kop (setduur, tussenstanden, juiste spaties)
    if (r.type === 'matchReport') m.header = r.header;
    m.header = fullNames(m);
  }
  return [...byId.values()].sort((a, b) => (a.header.date + a.header.time).localeCompare(b.header.date + b.header.time));
}
