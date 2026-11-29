// Rapporten groeperen tot matchen (zonder pdf.js, zodat dit licht blijft).
import { teamKey, sameTeam, isTruncated } from '../model/teams.ts';
export { sameTeam };
import type { Match, MatchHeader, ParsedReport } from '../model/types.ts';

export function matchId(r: ParsedReport): string {
  const h = r.header;
  return [h.date, h.time, teamKey(h.home), teamKey(h.away)].join('|');
}

const minutes = (t: string) => { const m = t.match(/(\d{1,2})[:.](\d{2})/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
/** Zelfde match: zelfde dag en ploegen, en ongeveer hetzelfde beginuur (een .dvw kan het geplande uur bevatten). */
function sameMatch(a: MatchHeader, b: MatchHeader): boolean {
  if (a.date !== b.date || !sameTeam(a.home, b.home) || !sameTeam(a.away, b.away)) return false;
  if (a.time === b.time) return true;
  const x = minutes(a.time), y = minutes(b.time);
  return x != null && y != null && Math.abs(x - y) <= 40;
}
/** Vervang afgekorte namen in de kop door de volledige naam uit een rapporttitel, als die er is. */
function fullNames(m: Match): MatchHeader {
  const names = m.reports.map(r => r.team).filter((t): t is string => !!t && !isTruncated(t));
  const fix = (n: string) => (isTruncated(n) ? names.find(f => sameTeam(n, f)) ?? n : n);
  return { ...m.header, home: fix(m.header.home), away: fix(m.header.away) };
}

/** Voeg nieuwe rapporten samen met bestaande matchen (zelfde type + ploeg wordt vervangen). */
export function mergeIntoMatches(existing: Match[], reports: ParsedReport[]): Match[] {
  const byId = new Map(existing.map(m => [m.id, { ...m, reports: [...m.reports] }]));
  for (const r of reports) {
    let m = byId.get(matchId(r)) ?? [...byId.values()].find(x => sameMatch(x.header, r.header));
    if (!m) { const id = matchId(r); m = { id, header: r.header, reports: [], importedAt: new Date().toISOString() }; byId.set(id, m); }
    const k = (x: ParsedReport) => x.type + '|' + (x.team ? teamKey(x.team) : '');
    const same = m.reports.find(x => k(x) === k(r) || (x.team && r.team && x.type === r.type && sameTeam(x.team, r.team)));
    // een rapport uit een .dvw (exact) wordt niet overschreven door een PDF (afgeleid via beeldherkenning)
    if (same && same.source === 'dvw' && r.source !== 'dvw') continue;
    m.reports = m.reports.filter(x => x !== same);
    m.reports.push(r);
    // Match Report heeft de meest volledige kop (setduur, tussenstanden, juiste spaties);
    // een .dvw kent het matchtype (hoofd/reserven) en de plaats niet altijd: die behouden we dan.
    if (r.type === 'matchReport') {
      const prev = m.header;
      m.header = r.source === 'dvw' && m.reports.length > 1
        ? { ...r.header, label: prev.label || r.header.label, city: prev.city || r.header.city, home: prev.home, away: prev.away, time: prev.time || r.header.time }
        : r.header;
    }
    m.header = fullNames(m);
  }
  return [...byId.values()].sort((a, b) => (a.header.date + a.header.time).localeCompare(b.header.date + b.header.time));
}
