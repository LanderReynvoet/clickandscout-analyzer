// Patronen uit de balcontacten van .dvw-bestanden (spelverdeling, opslagdoel, transitie, momenten...).
import type { Arrow, RallyAct, Rally } from '../model/types.ts';
import type { TeamMatch } from './analysis.ts';
import { ralliesOf } from './rallies.ts';

type Side = 'home' | 'away';
export interface Ctx { r: Rally; me: Side; opp: Side; names: Record<number, string>; before: { me: number; opp: number }; prev: Rally | null; tm: TeamMatch; timeout: Side | null }

export function* rallyCtx(tms: TeamMatch[]): Generator<Ctx> {
  for (const tm of tms) {
    const rd = ralliesOf(tm); if (!rd) continue;
    const me: Side = tm.isHome ? 'home' : 'away', opp: Side = me === 'home' ? 'away' : 'home';
    let h = 0, a = 0, set = 0, prev: Rally | null = null;
    for (const r of rd.rallies) {
      if (r.set !== set) { h = 0; a = 0; set = r.set; prev = null; }
      const to = rd.timeouts.filter(t => t.set === r.set && t.home === h && t.away === a).pop();
      yield { r, me, opp, names: rd.names?.[me] ?? {}, before: { me: me === 'home' ? h : a, opp: me === 'home' ? a : h }, prev, tm, timeout: to ? to.team : null };
      h = r.home; a = r.away; prev = r;
    }
  }
}
export const hasActs = (tms: TeamMatch[]) => tms.some(tm => ralliesOf(tm)?.rallies.some(r => r.acts?.some(a => a.k === 'R')));

const pName = (n: number | null, names: Record<number, string>) => (n == null ? 'onbekend' : `#${n} ${names[n] ?? ''}`.trim());
export function zoneLabel(z: number | null | undefined): string {
  switch (z) { case 4: return 'pos 4'; case 3: return 'midden'; case 2: return 'pos 2'; case 8: case 6: return 'pos 6 (pipe)'; case 1: case 9: return 'pos 1'; case 5: case 7: return 'pos 5'; default: return '?'; }
}
const TYPE: Record<string, string> = { H: 'hoge bal', M: 'halfhoog', Q: 'quick', T: 'gespannen', U: 'super', N: 'snel/slide', O: 'overig' };
export const typeLabel = (t?: string) => TYPE[t ?? ''] ?? 'onbekend';
const SERVE_TYPE: Record<string, string> = { Q: 'sprongopslag', M: 'jump-float', H: 'float', T: 'gespannen', N: 'float' };

/** volgende eigen aanval na index i, vóór de bal naar de andere kant gaat */
function nextAttack(acts: RallyAct[], i: number, side: Side): RallyAct | null {
  for (let j = i + 1; j < acts.length; j++) {
    const a = acts[j];
    if (a.t !== side) return null;
    if (a.k === 'A') return a;
  }
  return null;
}
type Counts = Map<string, number>;
const inc = (m: Counts, k: string, by = 1) => m.set(k, (m.get(k) ?? 0) + by);
export const topOf = (m: Counts, n = 3) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);

// 1 + 2: spelverdeling volgens receptiekwaliteit en per rotatie
export const PASS = [
  { q: 'perfect (#)', ev: ['#'] }, { q: 'goed (+)', ev: ['+'] }, { q: 'matig (!)', ev: ['!'] }, { q: 'slecht (− /)', ev: ['-', '/'] },
] as const;
export interface PassRow { q: string; n: number; zones: Counts; players: Counts; types: Counts; kills: number; errs: number }
export function setterByPass(tms: TeamMatch[]) {
  const rows: PassRow[] = PASS.map(p => ({ q: p.q, n: 0, zones: new Map(), players: new Map(), types: new Map(), kills: 0, errs: 0 }));
  const rot = new Map<number, { n: number; players: Counts; combos: Counts; zones: Counts; types: Counts }>();
  for (const { r, me, names } of rallyCtx(tms)) {
    const acts = r.acts ?? [];
    acts.forEach((a, i) => {
      if (a.t !== me || a.k !== 'R') return;
      const g = PASS.findIndex(p => (p.ev as readonly string[]).includes(a.e)); if (g < 0) return;
      const att = nextAttack(acts, i, me); if (!att) return;
      const row = rows[g]; row.n++; inc(row.zones, zoneLabel(att.z)); inc(row.players, pName(att.n, names)); inc(row.types, typeLabel(att.ty));
      if (att.e === '#') row.kills++; if (att.e === '=' || att.e === '/') row.errs++;
      const rr = me === 'home' ? r.homeRot : r.awayRot;
      if (rr) {
        const o = rot.get(rr) ?? { n: 0, players: new Map(), combos: new Map(), zones: new Map(), types: new Map() };
        inc(o.types, typeLabel(att.ty));
        o.n++; inc(o.players, pName(att.n, names)); inc(o.zones, zoneLabel(att.z)); if (att.c) inc(o.combos, att.c);
        rot.set(rr, o);
      }
    });
  }
  return { rows, rotations: [1, 6, 5, 4, 3, 2].filter(x => rot.has(x)).map(x => ({ rot: x, ...rot.get(x)! })) };
}

/** DataVolley gebruikt 9 zones (7–9 = midden van het veld); wij tonen de gewone 6 volleybalzones. */
const STD_ZONE: Record<number, number> = { 7: 5, 8: 6, 9: 1 };
// 3: opslag van de tegenstander → onze side-out
export interface SoRow { key: string; n: number; won: number; pos: number; rec: number }
export function sideOutByServe(tms: TeamMatch[]) {
  const zones = new Map<string, SoRow>(), types = new Map<string, SoRow>();
  for (const { r, me, opp } of rallyCtx(tms)) {
    if (r.server !== opp) continue;
    const s = r.acts?.find(a => a.k === 'S' && a.t === opp); if (!s || s.e === '=') continue;
    const rec = r.acts?.find(a => a.k === 'R' && a.t === me);
    for (const [m, k] of [[zones, s.ze ? `zone ${STD_ZONE[s.ze] ?? s.ze}` : '?'], [types, SERVE_TYPE[s.ty ?? ''] ?? 'onbekend']] as const) {
      const o = m.get(k) ?? { key: k, n: 0, won: 0, pos: 0, rec: 0 };
      o.n++; if (r.winner === me) o.won++;
      if (rec) { o.rec++; if (rec.e === '#' || rec.e === '+') o.pos++; }
      m.set(k, o);
    }
  }
  const zoneOrder = ['zone 4', 'zone 3', 'zone 2', 'zone 5', 'zone 6', 'zone 1'];
  return { zones: zoneOrder.map(z => zones.get(z)).filter((x): x is SoRow => !!x), types: [...types.values()].sort((a, b) => b.n - a.n) };
}

// 4: na een time-out
export function afterTimeout(tms: TeamMatch[]) {
  const res = { own: { n: 0, won: 0 }, opp: { n: 0, won: 0 }, attackers: new Map() as Counts, servers: new Map() as Counts };
  for (const { r, me, names, timeout } of rallyCtx(tms)) {
    if (!timeout) continue;
    const o = timeout === me ? res.own : res.opp; o.n++; if (r.winner === me) o.won++;
    const att = r.acts?.find(a => a.t === me && a.k === 'A'); if (att) inc(res.attackers, pName(att.n, names));
    const s = r.acts?.find(a => a.t === me && a.k === 'S'); if (s) inc(res.servers, pName(s.n, names));
  }
  return res;
}

// 5: transitie na verdediging of vrije bal
export interface TransRow { kind: string; n: number; kills: number; errs: number; won: number; players: Counts }
export function transition(tms: TeamMatch[]) {
  const rows: Record<string, TransRow> = { D: { kind: 'na verdediging', n: 0, kills: 0, errs: 0, won: 0, players: new Map() }, F: { kind: 'na vrije bal', n: 0, kills: 0, errs: 0, won: 0, players: new Map() } };
  for (const { r, me, names } of rallyCtx(tms)) {
    const acts = r.acts ?? [];
    acts.forEach((a, i) => {
      if (a.t !== me || (a.k !== 'D' && a.k !== 'F') || a.e === '=') return;
      const att = nextAttack(acts, i, me); if (!att) return;
      const o = rows[a.k]; o.n++; inc(o.players, pName(att.n, names));
      if (att.e === '#') o.kills++; if (att.e === '=' || att.e === '/') o.errs++;
      if (r.winner === me) o.won++;
    });
  }
  return [rows.D, rows.F];
}

// 6: reactie op fouten
export function errorReactions(tms: TeamMatch[]) {
  const att = { all: { n: 0, e: 0 }, after: { n: 0, e: 0 } };
  const srv = { all: { n: 0, e: 0 }, long: { n: 0, e: 0 }, afterErr: { n: 0, e: 0 } };
  const players = new Map<string, { all: { n: number; e: number }; after: { n: number; e: number } }>();
  for (const tm of tms) {
    const lastAttErr = new Map<number, boolean>(); let lastServeErr = false;
    for (const { r, me, prev, names } of rallyCtx([tm])) {
      for (const a of r.acts ?? []) {
        if (a.t !== me || a.n == null) continue;
        const err = a.e === '=' || a.e === '/';
        if (a.k === 'A') {
          const key = pName(a.n, names), p = players.get(key) ?? { all: { n: 0, e: 0 }, after: { n: 0, e: 0 } };
          att.all.n++; p.all.n++; if (err) { att.all.e++; p.all.e++; }
          if (lastAttErr.get(a.n)) { att.after.n++; p.after.n++; if (err) { att.after.e++; p.after.e++; } }
          lastAttErr.set(a.n, err); players.set(key, p);
        }
        if (a.k === 'S') {
          const se = a.e === '=';
          srv.all.n++; if (se) srv.all.e++;
          if (prev && prev.contacts >= 8) { srv.long.n++; if (se) srv.long.e++; }
          if (lastServeErr) { srv.afterErr.n++; if (se) srv.afterErr.e++; }
          lastServeErr = se;
        }
      }
    }
  }
  return { att, srv, players: [...players.entries()].filter(([, p]) => p.after.n >= 3).map(([name, p]) => ({ name, ...p })).sort((a, b) => b.after.e / b.after.n - a.after.e / a.after.n) };
}

// 7: per fase van de set
export const PHASES = ['Start (0–5)', '6–14', '15–19', 'Slot (20+)'] as const;
const phaseOf = (set: number, m: number) => set >= 5 ? (m <= 3 ? 0 : m <= 9 ? 1 : m <= 11 ? 2 : 3) : (m <= 5 ? 0 : m <= 14 ? 1 : m <= 19 ? 2 : 3);
export function byPhase(tms: TeamMatch[]) {
  const rows = PHASES.map(p => ({ phase: p, n: 0, won: 0, so: 0, soN: 0, bp: 0, bpN: 0, errs: 0 }));
  for (const { r, me, before } of rallyCtx(tms)) {
    const o = rows[phaseOf(r.set, Math.max(before.me, before.opp))];
    o.n++; if (r.winner === me) o.won++;
    if (r.server === me) { o.bpN++; if (r.winner === me) o.bp++; } else if (r.server) { o.soN++; if (r.winner === me) o.so++; }
    if (r.winner !== me && r.how === 'oppErr') o.errs++;
  }
  return rows;
}

// 8: lengte van de rally
export const LENGTHS = [{ l: '1–2 contacten', min: 1, max: 2 }, { l: '3–5', min: 3, max: 5 }, { l: '6–8', min: 6, max: 8 }, { l: '9+', min: 9, max: 999 }];
export function byLength(tms: TeamMatch[]) {
  const rows = LENGTHS.map(x => ({ l: x.l, n: 0, won: 0 }));
  for (const { r, me } of rallyCtx(tms)) {
    const i = LENGTHS.findIndex(x => r.contacts >= x.min && r.contacts <= x.max); if (i < 0) continue;
    rows[i].n++; if (r.winner === me) rows[i].won++;
  }
  return rows;
}

// 10: receptie per speler per rotatie
export function receptionGrid(tms: TeamMatch[]) {
  const m = new Map<string, Map<number, { n: number; pos: number; err: number }>>();
  for (const { r, me, names } of rallyCtx(tms)) {
    const rot = me === 'home' ? r.homeRot : r.awayRot; if (!rot) continue;
    for (const a of r.acts ?? []) {
      if (a.t !== me || a.k !== 'R') continue;
      const key = pName(a.n, names), row = m.get(key) ?? new Map(), c = row.get(rot) ?? { n: 0, pos: 0, err: 0 };
      c.n++; if (a.e === '#' || a.e === '+') c.pos++; if (a.e === '=') c.err++;
      row.set(rot, c); m.set(key, row);
    }
  }
  return [...m.entries()].map(([name, row]) => ({ name, row, tot: [...row.values()].reduce((s, c) => s + c.n, 0) })).filter(x => x.tot >= 5).sort((a, b) => b.tot - a.tot);
}

// 11: eindpunten van aanvallen
export function attackPoints(tms: TeamMatch[], player?: number | null): Arrow[] {
  const out: Arrow[] = [];
  for (const { r, me } of rallyCtx(tms)) for (const a of r.acts ?? []) {
    if (a.t !== me || a.k !== 'A' || a.x == null || a.y == null || (player != null && a.n !== player)) continue;
    out.push({ x1: a.sx ?? a.x, y1: a.sy ?? a.y, x2: a.x, y2: a.y, outcome: a.e === '#' ? 'point' : a.e === '=' || a.e === '/' ? 'error' : 'continue' });
  }
  return out;
}
export function attackers(tms: TeamMatch[]) {
  const m = new Map<number, { n: number; name: string }>();
  for (const { r, me, names } of rallyCtx(tms)) for (const a of r.acts ?? []) if (a.t === me && a.k === 'A' && a.n != null && a.x != null) { const o = m.get(a.n) ?? { n: 0, name: names[a.n] ?? '' }; o.n++; m.set(a.n, o); }
  return [...m.entries()].map(([n, o]) => ({ number: n, ...o })).sort((a, b) => b.n - a.n);
}
