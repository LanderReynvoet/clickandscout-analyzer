// Korte scouting per rol (uit .dvw-balcontacten van de tegenstander). Tekst met **bold** voor de kern.
import type { TeamMatch } from './analysis.ts';
import type { Arrow, RallyAct } from '../model/types.ts';
import { rallyCtx, sideOutByServe, setterByPass, STD_ZONE, zoneLabel, typeLabel, topOf } from './patterns.ts';
import { attackByMoment, blockStats, rotationPoints, rotationRallyStats } from './rallies.ts';

export type Zones = Record<number, number>;
export type Visual =
  | { kind: 'servers'; items: { label: string; type: string; ends: Zones; ace: number; err: number; n: number; arrows: Arrow[] }[] }
  | { kind: 'attackerCourts'; items: { label: string; n: number; kill: number; role: string; dirs: { cat: string; share: number; x1: number; y1: number; x2: number; y2: number; kill: number }[] }[] }
  | { kind: 'blockRot'; items: { rot: number; front: { label: string; tag: 'best' | 'weak' | null }[] }[] }
  | { kind: 'recRot'; items: { rot: number; players: { label: string; n: number; pos: number; weak: boolean; zone: number | null }[] }[] }
  | { kind: 'attackers'; items: { label: string; n: number; kill: number; dirs: Record<string, number> }[] }
  | { kind: 'court'; title: string; values: Zones; counts: Zones; lowGood: boolean }
  | { kind: 'rotations'; items: { rot: number; v: number; n: number }[] }
  | { kind: 'rotZones'; items: { rot: number; n: number; zones: Record<string, number>; player: string }[] }
  | { kind: 'passZones'; items: { q: string; n: number; zones: Record<string, number>; player: string }[] }
  | { kind: 'block'; best?: { label: string; slot: string }; weak?: { label: string; slot: string } };
const arrowOfAct = (a: RallyAct): Arrow | null => (a.x == null || a.y == null ? null : { x1: a.sx ?? a.x, y1: a.sy ?? a.y, x2: a.x, y2: a.y, outcome: a.e === '#' ? 'point' : a.e === '=' || a.e === '/' ? 'error' : 'continue' });
/** richting uit de pijl zelf (aanvaller links; y = 0 is de kant van pos 4) */
function geoDir(a: Arrow): string {
  const dy = a.y2 - a.y1;
  if (a.y1 < 0.4) return dy > 0.22 ? 'diagonaal' : 'lijn';
  if (a.y1 > 0.6) return dy < -0.22 ? 'diagonaal' : 'lijn';
  return dy < -0.22 ? 'naar pos 4-kant' : dy > 0.22 ? 'naar pos 2-kant' : 'rechtdoor';
}
export interface Block { title: string; who: string; points: string[]; visual?: Visual }
const pc = (a: number, b: number) => `${b ? Math.round((100 * a) / b) : 0}%`;
const std = (z: number | null | undefined) => (z == null ? null : STD_ZONE[z] ?? z);
const inc = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
const zmap = (m: Map<string, number>): Zones => Object.fromEntries([...m].map(([k, v]) => [Number(k.replace('zone ', '')), v]));
const SERVE: Record<string, string> = { Q: 'jump', M: 'jump-float', H: 'float', N: 'float', T: 'float' };
/** richting vanuit de aanvaller: lijn, diagonaal of midden (zones op het veld van de verdediger) */
function dir(start: number | null, end: number | null): string | null {
  const e = std(end); if (e == null) return null;
  const left = [4, 5, 7], right = [2, 1, 9];
  if (start === 4) return right.includes(e) ? 'lijn' : left.includes(e) ? 'diagonaal' : 'midden';
  if (start === 2 || start === 1 || start === 9) return left.includes(e) ? 'lijn' : right.includes(e) ? 'diagonaal' : 'midden';
  return e === 6 || e === 3 ? 'midden' : left.includes(e) ? 'zone ' + e : 'zone ' + e;
}

interface PStat { cats: Map<string, Arrow[]>; arrows: Arrow[]; n: number; kills: number; errs: number; zones: Map<string, number>; types: Map<string, number>; dirs: Map<string, number>; ends: Map<string, number>; short: number; name: string }

export function shortScout(tms: TeamMatch[]): Block[] {
  const atk = new Map<number, PStat>(), rec = new Map<number, { n: number; pos: number; err: number; name: string }>();
  const srv = new Map<number, { n: number; ace: number; err: number; types: Map<string, number>; ends: Map<string, number>; name: string; arrows: Arrow[]; mt: Map<string, number>; mtN: number }>();
  const recRot = new Map<number, Map<number, { n: number; pos: number; zones: Map<string, number> }>>();
  const pressure = new Map<string, number>(); let pressureN = 0;
  const frontRot = new Map<number, Map<string, number>>();
  const vsEnd = new Map<number, { n: number; k: number }>();
  const slot = new Map<number, Map<string, number>>();
  let lostRun = 0, runSet = 0, runTm: TeamMatch | null = null;
  for (const { r, me, names, before, tm } of rallyCtx(tms)) {
    if (r.set !== runSet || tm !== runTm) { lostRun = 0; runSet = r.set; runTm = tm; }
    if (lostRun >= 3) { const f = r.acts?.find(a => a.t === me && a.k === 'A'); if (f) { inc(pressure, f.n != null ? `#${f.n}${names[f.n] ? ' ' + names[f.n] : ''}` : 'onbekend'); pressureN++; } }
    lostRun = r.winner === me ? 0 : lostRun + 1;
    { const rot = me === 'home' ? r.homeRot : r.awayRot, f = r.front?.[me]; if (rot && f && f.every(x => x != null)) { const m = frontRot.get(rot) ?? new Map(); inc(m, f.join(',')); frontRot.set(rot, m); } }
    (r.front?.[me] ?? []).forEach((n, i) => { if (n != null) { const m = slot.get(n) ?? new Map(); inc(m, ['pos 4', 'pos 3', 'pos 2'][i]); slot.set(n, m); } });
    for (const a of r.acts ?? []) {
      if (a.t !== me) { // aanvallen van de andere ploeg tegen hen: waar vallen de punten?
        if (a.k === 'A') { const e = std(a.ze); if (e != null) { const o = vsEnd.get(e) ?? { n: 0, k: 0 }; o.n++; if (a.e === '#') o.k++; vsEnd.set(e, o); } }
        continue;
      }
      if (a.n == null) continue;
      const name = names[a.n] ?? '';
      if (a.k === 'A') {
        const o = atk.get(a.n) ?? { cats: new Map(), arrows: [] as Arrow[], n: 0, kills: 0, errs: 0, zones: new Map(), types: new Map(), dirs: new Map(), ends: new Map(), short: 0, name };
        o.n++; if (a.e === '#') o.kills++; if (a.e === '=' || a.e === '/') o.errs++;
        inc(o.zones, zoneLabel(a.z)); inc(o.types, typeLabel(a.ty));
        const ar0 = arrowOfAct(a), g = ar0 && ar0.x1 < 0.5 && ar0.x2 > 0.5 ? geoDir(ar0) : null, d = g ?? dir(a.z, a.ze ?? null);
        if (d) inc(o.dirs, d);
        if (ar0 && g) { const l = o.cats.get(g) ?? []; l.push(ar0); o.cats.set(g, l); }
        const e = std(a.ze); if (e != null) { inc(o.ends, `zone ${e}`); if ([2, 3, 4].includes(e)) o.short++; }
        { const ar = arrowOfAct(a); if (ar) o.arrows.push(ar); }
        atk.set(a.n, o);
      }
      if (a.k === 'R') {
        const o = rec.get(a.n) ?? { n: 0, pos: 0, err: 0, name }; o.n++; if (a.e === '#' || a.e === '+') o.pos++; if (a.e === '=') o.err++; rec.set(a.n, o);
        const rot = me === 'home' ? r.homeRot : r.awayRot;
        if (rot) { const m = recRot.get(rot) ?? new Map(), c = m.get(a.n) ?? { n: 0, pos: 0, zones: new Map<string, number>() }; c.n++; { const z = std(a.ze); if (z != null) inc(c.zones, String(z)); } if (a.e === '#' || a.e === '+') c.pos++; m.set(a.n, c); recRot.set(rot, m); }
      }
      if (a.k === 'S') {
        const o = srv.get(a.n) ?? { n: 0, ace: 0, err: 0, types: new Map(), ends: new Map(), name, arrows: [] as Arrow[], mt: new Map(), mtN: 0 };
        { const ar = arrowOfAct(a); if (ar) o.arrows.push(ar); }
        if (Math.max(before.me, before.opp) >= (r.set >= 5 ? 12 : 20)) { o.mtN++; inc(o.mt, SERVE[a.ty ?? ''] ?? 'onbekend'); }
        o.n++; if (a.e === '#') o.ace++; if (a.e === '=') o.err++;
        inc(o.types, SERVE[a.ty ?? ''] ?? 'onbekend'); const e = std(a.ze); if (e != null && a.e !== '=') inc(o.ends, `zone ${e}`);
        srv.set(a.n, o);
      }
    }
  }
  const nm = (n: number, name: string) => `#${n}${name ? ' ' + name : ''}`;
  const out: Block[] = [];
  const zonePart = (o: PStat) => [...o.zones.entries()].filter(([z]) => z !== '?');
  const mainZone = (o: PStat) => { const z = zonePart(o).sort((a, b) => b[1] - a[1])[0]; return z ? z[0] : null; };

  // ---- algemeen ----
  const gen: string[] = [];
  const recs = [...rec.entries()].filter(([, o]) => o.n >= 6);
  const recAvg = recs.reduce((s, [, o]) => s + o.pos, 0) / Math.max(1, recs.reduce((s, [, o]) => s + o.n, 0));
  const weakRec = [...recs].sort((a, b) => a[1].pos / a[1].n - b[1].pos / b[1].n)[0];
  if (weakRec && weakRec[1].pos / weakRec[1].n < recAvg) gen.push(`Opslaan op **${nm(weakRec[0], weakRec[1].name)}**: ${pc(weakRec[1].pos, weakRec[1].n)} positieve receptie (ploeg ${Math.round(recAvg * 100)}%).`);
  const so = sideOutByServe(tms).zones.filter(z => z.n >= 4);
  if (so.length >= 2) { const w = so.reduce((a, b) => (b.won / b.n < a.won / a.n ? b : a)); gen.push(`Opslaan naar **${w.key}**: daar maar ${pc(w.won, w.n)} side-out.`); }
  const am = attackByMoment(tms), mt = am.totals['Money-time'];
  const lead = am.players.filter(p => p.by['Money-time'].n > 0).sort((a, b) => b.by['Money-time'].n - a.by['Money-time'].n)[0];
  if (lead && mt >= 6) gen.push(`Money-time: **#${lead.player} ${lead.name}** krijgt ${pc(lead.by['Money-time'].n, mt)} van de ballen.`);
  const soAll = sideOutByServe(tms).zones;
  if (gen.length) out.push({ title: 'Algemeen', who: 'iedereen', points: gen, visual: soAll.length ? { kind: 'court', title: 'Hun side-out per opslagzone', values: Object.fromEntries(soAll.map(z => [Number(z.key.replace('zone ', '')), z.won / z.n])), counts: Object.fromEntries(soAll.map(z => [Number(z.key.replace('zone ', '')), z.n])), lowGood: true } : undefined });

  const ROLE_ORDER = ['pos 4', 'midden', 'pos 2', 'pos 1', 'pos 6 (pipe)', ''];
  const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const ap = [...atk.entries()].filter(([, o]) => o.n >= 4 && o.arrows.length >= 3).sort((a, b) => b[1].n - a[1].n).slice(0, 12)
    .map(([n, o]) => {
      const tot = [...o.cats.values()].reduce((s2, l) => s2 + l.length, 0) || 1;
      const dirs = [...o.cats.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 2).map(([cat, l]) => ({
        cat, share: l.length / tot, kill: l.filter(a => a.outcome === 'point').length / l.length,
        x1: avg(l.map(a => a.x1)), y1: avg(l.map(a => a.y1)), x2: avg(l.map(a => a.x2)), y2: avg(l.map(a => a.y2)),
      }));
      return { label: nm(n, o.name), n: o.n, kill: o.kills / o.n, role: mainZone(o) ?? '', dirs };
    }).sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) || b.n - a.n);
  if (ap.length) out.push({ title: 'Aanvalsrichting per speler', who: 'blok en verdediging: dominante richting (dik) en backup (stippellijn)', points: [], visual: { kind: 'attackerCourts', items: ap } });
  if (pressureN >= 4) { const t = topOf(pressure, 1)[0]; if (t) out[0]?.points.push(`Na 3 punten tegen: bal naar **${t[0]}** (${pc(t[1], pressureN)}).`); }

  // ---- spelverdeler: hun blok ----
  const bs = blockStats(tms), setP: string[] = [];
  const slotName = (n: number) => bs.blockers.find(b => b.player === n)?.name ?? atk.get(n)?.name ?? rec.get(n)?.name ?? '';
  const slotOf = (n: number) => { const t = topOf(slot.get(n) ?? new Map(), 1)[0]; return t ? t[0] : '?'; };
  const blk = bs.blockers.map(b => ({ ...b, score: (b.pts * 2 + b.touch) / b.front }));
  const bestB = [...blk].sort((a, b) => b.score - a.score)[0], weakB = [...blk].sort((a, b) => a.score - b.score)[0];
  if (bestB) setP.push(`Vermijd **${nm(bestB.player, bestB.name)}**, hun sterkste blokker (meestal ${slotOf(bestB.player)}).`);
  if (weakB && weakB !== bestB) setP.push(`Speel tegenover **${nm(weakB.player, weakB.name)}**, hun zwakste blokker (meestal ${slotOf(weakB.player)}).`);
  if (bs.fronts.length >= 2) { const w = bs.fronts[bs.fronts.length - 1]; setP.push(`Zwakste voorlijn: **${w.names}** (${pc(w.oppKill, w.oppAtt)} kills tegen).`); }
  const blkScore = new Map(blk.map(b => [b.player, b.score]));
  const br = [1, 6, 5, 4, 3, 2].filter(x => frontRot.has(x)).map(rot => {
    const key = topOf(frontRot.get(rot)!, 1)[0][0], ns = key.split(',').map(Number);
    const scored = ns.filter(n => blkScore.has(n)), best = scored.sort((a, b) => blkScore.get(b)! - blkScore.get(a)!)[0], weak = scored[scored.length - 1];
    return { rot, front: ns.map(n => ({ label: nm(n, slotName(n)), tag: (n === best ? 'best' : n === weak && scored.length > 1 ? 'weak' : null) as 'best' | 'weak' | null })) };
  });
  if (br.length) out.push({ title: 'Voor de spelverdeler', who: 'spelverdeler: hun voorlijn per rotatie (pos 4 · 3 · 2)', points: setP.slice(2), visual: { kind: 'blockRot', items: br } });
  else if (setP.length) out.push({ title: 'Voor de spelverdeler', who: 'spelverdeler', points: setP, visual: { kind: 'block', best: bestB ? { label: nm(bestB.player, bestB.name), slot: slotOf(bestB.player) } : undefined, weak: weakB && weakB !== bestB ? { label: nm(weakB.player, weakB.name), slot: slotOf(weakB.player) } : undefined } });

  // ---- receptie ----
  const recP: string[] = [];
  const srvTop = [...srv.entries()].filter(([, o]) => o.n >= 5).sort((a, b) => b[1].n - a[1].n).slice(0, 6);
  const srvVis = srvTop.map(([n, o]) => ({ label: nm(n, o.name), type: topOf(o.types, 1)[0]?.[0] ?? '?', ends: zmap(o.ends), ace: o.ace, err: o.err, n: o.n, arrows: o.arrows }));
  for (const [n, o] of srvTop) {
    const t = topOf(o.types, 1)[0], e = topOf(o.ends, 2), tot = [...o.ends.values()].reduce((a, b) => a + b, 0);
    recP.push(`**${nm(n, o.name)}**: **${t?.[0] ?? '?'}**${e.length ? `, vooral naar **${e.map(([z, v]) => `${z} (${pc(v, tot)})`).join(' en ')}**` : ''}; ${o.ace} aces, ${o.err} fouten op ${o.n}.`);
  }
  const mtBy = new Map<string, string[]>();
  for (const [n, o] of srvTop.filter(([, o]) => o.mtN >= 3)) { const t = topOf(o.mt, 1)[0]?.[0]; if (t) mtBy.set(t, [...(mtBy.get(t) ?? []), `#${n}`]); }
  const mtP = [...mtBy].map(([t, ns]) => `Money-time: ${ns.length > 1 ? `**${ns.slice(0, -1).join(', ')} en ${ns[ns.length - 1]}** serveren` : `**${ns[0]}** serveert`} **${t}**.`);
  if (recP.length) out.push({ title: 'Voor de receptie', who: 'receptie-hoeken en libero: hun serveerders (pijl = van opslagplaats naar landing)', points: mtP, visual: { kind: 'servers', items: srvVis } });
  // receptie per rotatie: wie ontvangt en wie is zwak
  const rr = [1, 6, 5, 4, 3, 2].filter(x => recRot.has(x)).map(rot => {
    const ps = [...recRot.get(rot)!].filter(([, c]) => c.n >= 2).sort((a, b) => b[1].n - a[1].n).slice(0, 3);
    const weak = ps.filter(([, c]) => c.n >= 3).sort((a, b) => a[1].pos / a[1].n - b[1].pos / b[1].n)[0]?.[0];
    return { rot, players: ps.map(([n, c]) => ({ label: nm(n, rec.get(n)?.name ?? ''), n: c.n, pos: c.pos / c.n, weak: n === weak, zone: topOf(c.zones, 1)[0] ? Number(topOf(c.zones, 1)[0][0]) : null })) };
  }).filter(x => x.players.length);
  if (rr.length) out.push({ title: 'Op wie serveren per rotatie', who: 'serveerders: wie ontvangt in elke rotatie (rood = zwakste ontvanger)', points: [], visual: { kind: 'recRot', items: rr } });

  // ---- middens ----
  const midP: string[] = [];
  const mids = [...atk.entries()].filter(([, o]) => o.n >= 5 && (o.zones.get('midden') ?? 0) / o.n >= 0.5).sort((a, b) => b[1].n - a[1].n);
  for (const [n, o] of mids.slice(0, 3)) {
    const e = topOf(o.ends, 1);
    midP.push(`**${nm(n, o.name)}**: vooral ${topOf(o.types, 1)[0]?.[0] ?? '?'}${e.length ? `, slaat naar **${e[0][0]}**` : ''} (kill ${pc(o.kills, o.n)}).`);
  }
  const sp = setterByPass(tms);
  const rz = sp.rotations.filter(r => r.n >= 4).map(r => ({ rot: r.rot, n: r.n, zones: Object.fromEntries([...r.zones].filter(([k]) => k !== '?')), player: topOf(r.players, 1)[0]?.[0] ?? '' }));
  { const conc = rz.map(r => { const t = topOf(new Map(Object.entries(r.zones)), 1)[0]; return t ? { rot: r.rot, z: t[0], share: t[1] / r.n } : null; }).filter((x): x is { rot: number; z: string; share: number } => !!x).sort((a, b) => b.share - a.share)[0];
    if (conc && conc.share >= 0.5) midP.unshift(`Voorspelbaarst in **S${conc.rot}**: ${pc(conc.share * 100, 100)} naar **${conc.z}**.`); }
  if (midP.length || rz.length) out.push({ title: 'Voor de middens', who: 'middenblokkers: waar gaat de eerste bal na receptie, per rotatie', points: midP, visual: rz.some(r => Object.keys(r.zones).length) ? { kind: 'rotZones', items: rz } : undefined });

  const pz = sp.rows.filter(r => r.n >= 3).map(r => ({ q: r.q, n: r.n, zones: Object.fromEntries([...r.zones].filter(([k]) => k !== '?')), player: topOf(r.players, 1)[0]?.[0] ?? '' }));
  if (pz.some(r => Object.keys(r.zones).length)) {
    const goodR = sp.rows.filter(r => r.q.startsWith('perfect') || r.q.startsWith('goed'));
    const gz = new Map<string, number>(); let gn = 0;
    for (const r of goodR) for (const [k, v] of r.zones) if (k !== '?') { gz.set(k, (gz.get(k) ?? 0) + v); gn += v; }
    const t = topOf(gz, 1)[0];
    out.push({ title: 'Middens: na de receptie', who: 'middenblokkers: welke positie wordt gespeeld volgens de kwaliteit van hun pass', points: t && gn >= 5 ? [`Bij een goede pass (# of +) gaat **${pc(t[1], gn)} naar ${t[0]}**.`] : [], visual: { kind: 'passZones', items: pz } });
  }

  // ---- opposite: blok op hun pos 4 + hun opposite ----
  const oppP: string[] = [];
  const outs = [...atk.entries()].filter(([, o]) => o.n >= 6 && mainZone(o) === 'pos 4').sort((a, b) => b[1].n - a[1].n).slice(0, 3);
  const av = (xs: [number, PStat][]) => ({ kind: 'attackers' as const, items: xs.map(([n, o]) => ({ label: nm(n, o.name), n: o.n, kill: o.kills / o.n, dirs: Object.fromEntries(o.dirs) })) });
  for (const [n, o] of outs.slice(0, 2)) oppP.push(`**${nm(n, o.name)}**: vooral **${topOf(o.dirs, 1)[0]?.[0] ?? '?'}** (${pc(topOf(o.dirs, 1)[0]?.[1] ?? 0, [...o.dirs.values()].reduce((a, b) => a + b, 0))}).`);
  if (oppP.length) out.push({ title: 'Voor de opposite', who: 'opposite: blok op hun pos 4', points: oppP, visual: av(outs) });

  // ---- receptie-hoeken als blokkers op pos 4: hun opposite ----
  const hP: string[] = [];
  const opps = [...atk.entries()].filter(([, o]) => o.n >= 6 && ['pos 2', 'pos 1'].includes(mainZone(o) ?? '')).sort((a, b) => b[1].n - a[1].n).slice(0, 2);
  for (const [n, o] of opps.slice(0, 2)) hP.push(`**${nm(n, o.name)}**: vooral **${topOf(o.dirs, 1)[0]?.[0] ?? '?'}** (${pc(topOf(o.dirs, 1)[0]?.[1] ?? 0, [...o.dirs.values()].reduce((a, b) => a + b, 0))}).`);
  if (hP.length) out.push({ title: 'Voor de hoeken', who: 'receptie-hoeken: blok op hun opposite', points: hP, visual: av(opps) });

  // ---- aanvallers: waar scoren tegen hen ----
  const aP: string[] = [];
  const ends = [...vsEnd.entries()].filter(([, o]) => o.n >= 5);
  const totEnd = ends.reduce((s, [, o]) => s + o.n, 0), totK = ends.reduce((s, [, o]) => s + o.k, 0);
  const holes = [...ends].sort((a, b) => b[1].k / b[1].n - a[1].k / a[1].n).slice(0, 2).filter(([, o]) => o.k / o.n > totK / Math.max(1, totEnd));
  if (holes.length) aP.push(`Aanvallen naar **${holes.map(([z]) => `zone ${z}`).join(' en ')}**: daar scoren ploegen het meest (${pc(holes[0][1].k, holes[0][1].n)}).`);
  const front = ends.filter(([z]) => [2, 3, 4].includes(z)), fN = front.reduce((s, [, o]) => s + o.n, 0), fK = front.reduce((s, [, o]) => s + o.k, 0);
  if (fN >= 5) aP.push(fK / fN > totK / Math.max(1, totEnd) ? `Dropballen lonen: **${pc(fK, fN)} kills** kort in zone 2‑3‑4.` : `Dropballen lonen niet: ze dekken kort goed af (${pc(fK, fN)} kills).`);
  if (weakB) aP.push(`Val aan tegenover **${nm(weakB.player, weakB.name)}**, hun zwakste blokker.`);
  if (aP.length) out.push({ title: 'Voor de aanvallers', who: 'alle aanvallers', points: aP, visual: ends.length ? { kind: 'court', title: 'Kill% van aanvallen tegen hen, per landingszone', values: Object.fromEntries(ends.map(([z, o]) => [z, o.k / o.n])), counts: Object.fromEntries(ends.map(([z, o]) => [z, o.n])), lowGood: false } : undefined });

  // ---- rotaties ----
  const rP: string[] = [];
  const rp = rotationPoints(tms).filter(r => r.n >= 8);
  if (rp.length >= 3) {
    const best = rp.reduce((a, b) => (b.won / b.n > a.won / a.n ? b : a)), worst = rp.reduce((a, b) => (b.won / b.n < a.won / a.n ? b : a));
    rP.push(`Sterkste rotatie **S${best.rot}** (${pc(best.won, best.n)}), zwakste **S${worst.rot}** (${pc(worst.won, worst.n)}).`);
  }
  const rs = rotationRallyStats(tms).filter(r => r.soN >= 5);
  if (rs.length >= 3) { const w = rs.reduce((a, b) => (b.so / b.soN < a.so / a.soN ? b : a)); rP.push(`Wij serveren: opslagdruk in **S${w.rot}** (side-out maar ${pc(w.so, w.soN)}).`); }
  const rb = rotationRallyStats(tms).filter(r => r.bpN >= 5);
  if (rb.length >= 3) { const b = rb.reduce((a, c) => (c.bp / c.bpN > a.bp / a.bpN ? c : a)); rP.push(`Zij serveren: opletten in **S${b.rot}** (${pc(b.bp, b.bpN)} breaks).`); }
  if (rP.length) out.push({ title: 'Rotaties', who: 'coach en iedereen', points: rP, visual: { kind: 'rotations', items: rotationPoints(tms).map(r => ({ rot: r.rot, v: r.n ? r.won / r.n : 0, n: r.n })) } });
  return out;
}
