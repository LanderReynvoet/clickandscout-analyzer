// Analyse van het puntverloop (enkel beschikbaar uit .dvw-bestanden).
import type { RalliesData, Rally } from '../model/types.ts';
import type { TeamMatch } from './analysis.ts';

export function ralliesOf(tm: TeamMatch): RalliesData | undefined {
  return tm.match.reports.find(r => r.type === 'rallies') as RalliesData | undefined;
}

type Side = 'home' | 'away';
const mySide = (tm: TeamMatch): Side => (tm.isHome ? 'home' : 'away');

export interface RotRow { rot: number; so: number; soN: number; bp: number; bpN: number }
/** Exacte side-out en break per rotatie (rotatie = positie van de eigen spelverdeler). */
export function rotationRallyStats(tms: TeamMatch[]): RotRow[] {
  const rows = new Map<number, RotRow>();
  for (const tm of tms) {
    const rd = ralliesOf(tm); if (!rd) continue;
    const me = mySide(tm);
    for (const r of rd.rallies) {
      const rot = me === 'home' ? r.homeRot : r.awayRot;
      if (!rot || !r.server) continue;
      const o = rows.get(rot) ?? { rot, so: 0, soN: 0, bp: 0, bpN: 0 };
      if (r.server === me) { o.bpN++; if (r.winner === me) o.bp++; } else { o.soN++; if (r.winner === me) o.so++; }
      rows.set(rot, o);
    }
  }
  return [1, 6, 5, 4, 3, 2].map(r => rows.get(r)).filter((x): x is RotRow => !!x);
}

/** Exacte side-out/break voor een match, of null zonder .dvw. */
export function exactRallyStats(tm: TeamMatch) {
  const rd = ralliesOf(tm); if (!rd) return null;
  const me = mySide(tm);
  let so = 0, soN = 0, bp = 0, bpN = 0;
  for (const r of rd.rallies) {
    if (!r.server) continue;
    if (r.server === me) { bpN++; if (r.winner === me) bp++; } else { soN++; if (r.winner === me) so++; }
  }
  return { so, soOpp: soN, soPct: soN ? so / soN : null, bp, bpServes: bpN, bpPct: bpN ? bp / bpN : null };
}

export interface Run { set: number; side: Side; length: number; from: string; to: string }
/** Reeksen van opeenvolgende punten (vanaf 3). */
export function runs(rs: Rally[], min = 3): Run[] {
  const out: Run[] = [];
  let i = 0;
  while (i < rs.length) {
    let j = i;
    while (j + 1 < rs.length && rs[j + 1].set === rs[i].set && rs[j + 1].winner === rs[i].winner) j++;
    const len = j - i + 1;
    if (len >= min) {
      const before = i > 0 && rs[i - 1].set === rs[i].set ? rs[i - 1] : null;
      out.push({ set: rs[i].set, side: rs[i].winner, length: len, from: before ? `${before.home}-${before.away}` : '0-0', to: `${rs[j].home}-${rs[j].away}` });
    }
    i = j + 1;
  }
  return out;
}

const secs = (t: string | null) => { if (!t) return null; const [h, m, s] = t.split(':').map(Number); return h * 3600 + m * 60 + (s || 0); };
export interface Timing { avgBetween: number | null; avgRally: number | null; longestContacts: number; perSet: { set: number; minutes: number | null; points: number }[] }
/** Tijd tussen punten (punt tot punt) en duur van de rally (eerste actie tot punt). */
export function timing(rs: Rally[]): Timing {
  const between: number[] = [], dur: number[] = [];
  for (let i = 0; i < rs.length; i++) {
    const e = secs(rs[i].end), s = secs(rs[i].start);
    if (s != null && e != null && e >= s && e - s < 120) dur.push(e - s);
    if (i > 0 && rs[i - 1].set === rs[i].set) { const p = secs(rs[i - 1].end); if (p != null && e != null && e > p && e - p < 300) between.push(e - p); }
  }
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const sets = [...new Set(rs.map(r => r.set))];
  return {
    avgBetween: avg(between), avgRally: avg(dur), longestContacts: Math.max(0, ...rs.map(r => r.contacts)),
    perSet: sets.map(set => {
      const x = rs.filter(r => r.set === set), a = secs(x[0]?.start ?? null), b = secs(x[x.length - 1]?.end ?? null);
      return { set, minutes: a != null && b != null && b > a ? Math.round((b - a) / 60) : null, points: x.length };
    }),
  };
}

/** Hoe punten gewonnen en verloren werden (exact, per rally). */
export function pointSources(tm: TeamMatch) {
  const rd = ralliesOf(tm); if (!rd) return null;
  const me = mySide(tm);
  const won = { serve: 0, attack: 0, block: 0, oppErr: 0 }, lost = { serve: 0, attack: 0, block: 0, oppErr: 0 };
  for (const r of rd.rallies) (r.winner === me ? won : lost)[r.how]++;
  return { won, lost };
}
