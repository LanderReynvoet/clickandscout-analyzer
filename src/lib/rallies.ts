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

// ---------- tendensen per spelmoment, rotaties en blok (voor scouting) ----------
export const MOMENTS = ['Begin', 'Midden', 'Money-time'] as const;
export type Moment = typeof MOMENTS[number];
/** Spelmoment op basis van de stand vóór de rally: begin (0–9), midden (10–19), money-time (20+; set 5: 0–4, 5–11, 12+). */
export function momentOf(set: number, h: number, a: number): Moment {
  const m = Math.max(h, a);
  if (set >= 5) return m >= 12 ? 'Money-time' : m >= 5 ? 'Midden' : 'Begin';
  return m >= 20 ? 'Money-time' : m >= 10 ? 'Midden' : 'Begin';
}
const ZONE_LABEL = (z: number | null) => (z === 4 ? 'pos 4' : z === 3 ? 'midden' : z === 2 ? 'pos 2' : z === 1 || z === 9 ? 'pos 1' : z === 6 || z === 8 ? 'pos 6 (pipe)' : z === 5 || z === 7 ? 'pos 5' : '?');

interface Cell { n: number; k: number; e: number }
const cell = (): Cell => ({ n: 0, k: 0, e: 0 });
const add = (c: Cell, e: string) => { c.n++; if (e === '#') c.k++; if (e === '=' || e === '/') c.e++; };

function* eachRally(tms: TeamMatch[]) {
  for (const tm of tms) {
    const rd = ralliesOf(tm); if (!rd) continue;
    const me = mySide(tm);
    let ph = 0, pa = 0, ps = 0;
    for (const r of rd.rallies) {
      if (r.set !== ps) { ph = 0; pa = 0; ps = r.set; }
      yield { r, me, names: rd.names?.[me] ?? {}, before: { h: ph, a: pa }, moment: momentOf(r.set, ph, pa) };
      ph = r.home; pa = r.away;
    }
  }
}

export interface MomentRow { player: number | null; name: string; by: Record<Moment, Cell>; tot: number }
/** Wie krijgt de bal in welk spelmoment (aanvallen per speler en per zone). */
export function attackByMoment(tms: TeamMatch[]) {
  const players = new Map<number | null, MomentRow>(), zones = new Map<string, MomentRow>();
  const totals: Record<Moment, number> = { Begin: 0, Midden: 0, 'Money-time': 0 };
  const row = (m: Map<any, MomentRow>, key: number | string | null, name: string) => {
    let o = m.get(key); if (!o) { o = { player: typeof key === 'number' ? key : null, name, by: { Begin: cell(), Midden: cell(), 'Money-time': cell() }, tot: 0 }; m.set(key, o); }
    return o;
  };
  for (const { r, me, names, moment } of eachRally(tms)) {
    for (const a of r.acts ?? []) {
      if (a.t !== me || a.k !== 'A') continue;
      totals[moment]++;
      const p = row(players, a.n, a.n != null ? names[a.n] ?? '' : 'onbekend'); add(p.by[moment], a.e); p.tot++;
      const z = row(zones, ZONE_LABEL(a.z), ZONE_LABEL(a.z)); add(z.by[moment], a.e); z.tot++;
    }
  }
  const sort = (m: Map<any, MomentRow>) => [...m.values()].sort((x, y) => y.tot - x.tot);
  return { totals, players: sort(players), zones: sort(zones) };
}

export interface RotPoints { rot: number; won: number; n: number }
/** Puntenpercentage per rotatie (side-out + break samen). */
export function rotationPoints(tms: TeamMatch[]): RotPoints[] {
  return rotationRallyStats(tms).map(r => ({ rot: r.rot, won: r.so + r.bp, n: r.soN + r.bpN }));
}

export interface BlockerRow { player: number; name: string; front: number; pts: number; touch: number; err: number }
export interface FrontRow { key: string; names: string; n: number; oppKill: number; oppAtt: number; blockPts: number }
/** Blokkers (blokpunten, aanrakingen, fouten per rally in voorlijn) en de beste blokopstellingen (voorlijn-trio). */
export function blockStats(tms: TeamMatch[]) {
  const bl = new Map<number, BlockerRow>(), fr = new Map<string, FrontRow>();
  for (const { r, me, names } of eachRally(tms)) {
    const opp = me === 'home' ? 'away' : 'home';
    const front = r.front?.[me]?.filter((x): x is number => x != null) ?? [];
    for (const n of front) { const o = bl.get(n) ?? { player: n, name: names[n] ?? '', front: 0, pts: 0, touch: 0, err: 0 }; o.front++; bl.set(n, o); }
    for (const a of r.acts ?? []) {
      if (a.t !== me || a.k !== 'B' || a.n == null) continue;
      const o = bl.get(a.n) ?? { player: a.n, name: names[a.n] ?? '', front: 0, pts: 0, touch: 0, err: 0 };
      if (a.e === '#') o.pts++; else if (a.e === '=' || a.e === '/') o.err++; else o.touch++;
      bl.set(a.n, o);
    }
    if (front.length === 3) {
      const key = [...front].sort((x, y) => x - y).join('-');
      const o = fr.get(key) ?? { key, names: front.map(n => `#${n} ${names[n] ?? ''}`.trim()).join(', '), n: 0, oppKill: 0, oppAtt: 0, blockPts: 0 };
      o.n++;
      for (const a of r.acts ?? []) {
        if (a.t === opp && a.k === 'A') { o.oppAtt++; if (a.e === '#') o.oppKill++; }
        if (a.t === me && a.k === 'B' && a.e === '#') o.blockPts++;
      }
      fr.set(key, o);
    }
  }
  return {
    blockers: [...bl.values()].filter(b => b.front >= 20).sort((a, b) => b.pts / b.front - a.pts / a.front),
    fronts: [...fr.values()].filter(f => f.oppAtt >= 8).sort((a, b) => a.oppKill / a.oppAtt - b.oppKill / b.oppAtt),
  };
}

/** Kernzinnen voor het speelplan. */
export function rallyPlanPoints(tms: TeamMatch[]): string[] {
  const out: string[] = [];
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const am = attackByMoment(tms);
  const mt = am.totals['Money-time'], all = MOMENTS.reduce((s, m) => s + am.totals[m], 0);
  if (mt >= 8 && all) {
    const lead = am.players.filter(p => p.by['Money-time'].n > 0).sort((a, b) => b.by['Money-time'].n - a.by['Money-time'].n)[0];
    if (lead) {
      const shareMt = lead.by['Money-time'].n / mt, shareRest = (lead.tot - lead.by['Money-time'].n) / Math.max(1, all - mt);
      out.push(`Money-time (20+): ${pct(shareMt)} van de aanvallen naar #${lead.player} ${lead.name} (rest van de set ${pct(shareRest)}), kill ${pct(lead.by['Money-time'].k / lead.by['Money-time'].n)}.${shareMt - shareRest > 0.08 ? ' Duidelijke voorkeur: blok daar zetten.' : ''}`);
    }
    const z = am.zones.filter(x => x.name !== '?' && x.by['Money-time'].n > 0).sort((a, b) => b.by['Money-time'].n - a.by['Money-time'].n)[0];
    if (z) out.push(`In money-time komt ${pct(z.by['Money-time'].n / mt)} van hun aanvallen via ${z.name}.`);
  }
  const rp = rotationPoints(tms).filter(r => r.n >= 10);
  if (rp.length >= 3) {
    const best = rp.reduce((a, b) => (b.won / b.n > a.won / a.n ? b : a)), worst = rp.reduce((a, b) => (b.won / b.n < a.won / a.n ? b : a));
    out.push(`Beste rotatie: S${best.rot} (${pct(best.won / best.n)} punten gewonnen op ${best.n}); zwakste: S${worst.rot} (${pct(worst.won / worst.n)}).`);
  }
  const bs = blockStats(tms);
  const b = bs.blockers.filter(x => x.pts > 0).slice(0, 2);
  if (b.length) out.push(`Beste blokkers: ${b.map(x => `#${x.player} ${x.name} (${x.pts} blokpunten in ${x.front} rally's voorlijn)`).join(', ')}.`);
  if (bs.fronts.length >= 2) { const f = bs.fronts[0]; out.push(`Sterkste blokopstelling: ${f.names}: tegenstander scoort maar ${pct(f.oppKill / f.oppAtt)} kills op ${f.oppAtt} aanvallen.`); }
  return out;
}
