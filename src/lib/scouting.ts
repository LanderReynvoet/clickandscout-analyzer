// Speelplan tegen een tegenstander: concrete afspraken afgeleid uit hun cijfers.
import { arrowsOf, playerSeasons, summarize, direction, startLane, pctFmt, type TeamMatch, type TaggedArrow } from './analysis.ts';
import { receptionByRotation, weakZones } from './rotations.ts';
import { phaseGaps } from './focus.ts';
import { rallyPlanPoints } from './rallies.ts';
import type { ReceptionData } from '../model/types.ts';

export interface PlanSection { title: string; points: string[] }

const share = (n: number, d: number) => (d ? n / d : 0);
function mode<T>(xs: T[]): [T, number] | null {
  const m = new Map<T, number>(); for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1])[0] ?? null;
}
const LANE_NAME: Record<string, string> = { '4': 'positie 4', '3': 'positie 3 (midden)', '2': 'positie 2' };
const laneEnd = (a: TaggedArrow) => (a.y2 < 1 / 3 ? 'links' : a.y2 > 2 / 3 ? 'rechts' : 'midden');

export function gamePlan(tms: TeamMatch[]): PlanSection[] {
  const out: PlanSection[] = [];
  const ps = playerSeasons(tms).filter(p => p.matchesPlayed > 0);

  // 1. opslag: op wie en waar
  const serve: string[] = [];
  const rec = ps.filter(p => p.mr.reception.tot >= 5);
  const recTot = rec.reduce((a, p) => a + p.mr.reception.tot, 0);
  const avg = recTot ? rec.reduce((a, p) => a + (p.mr.reception.pos ?? 0) * p.mr.reception.tot, 0) / recTot : null;
  for (const p of [...rec].sort((a, b) => (a.mr.reception.pos ?? 0) - (b.mr.reception.pos ?? 0)).slice(0, 2)) {
    if (avg != null && (p.mr.reception.pos ?? 0) <= avg) serve.push(`Opslaan op #${p.ref.number} ${p.ref.name}: ${Math.round(p.mr.reception.pos ?? 0)}% positief (${p.mr.reception.tot} recepties, ${p.mr.reception.err} fouten; ploeg ${Math.round(avg)}%).`);
  }
  const recs = tms.map(t => t.rec).filter(Boolean) as ReceptionData[];
  const wz = weakZones(recs, 3).slice(0, 2);
  if (wz.length) serve.push(`Zwakke receptiezones: ${wz.map(z => `zone ${z.zone} (${z.posPct}% op ${z.tot}${z.err ? `, ${z.err} fout` : ''})`).join(', ')}.`);
  const big = rec.sort((a, b) => b.mr.reception.tot - a.mr.reception.tot)[0];
  if (big && recTot) serve.push(`#${big.ref.number} ${big.ref.name} ontvangt het meest (${pctFmt(share(big.mr.reception.tot, recTot))}); ${(big.mr.reception.pos ?? 0) >= (avg ?? 0) ? 'sterke ontvanger, dus eerder de anderen opzoeken' : 'en is niet de sterkste: blijven bestoken'}.`);
  const gapT = (() => {
    let n = 0, k = 0, e = 0, np = 0, kp = 0, ep = 0;
    for (const tm of tms) {
      const team = tm.as?.rows.find(r => r.number === null && /team/i.test(r.name));
      const neg = team?.phases.transNeg?.total, pos = team?.phases.afterPosRec?.total;
      if (neg) { n += neg.tot; k += neg.c['#']; e += neg.c['='] + neg.c['/']; }
      if (pos) { np += pos.tot; kp += pos.c['#']; ep += pos.c['='] + pos.c['/']; }
    }
    return n && np ? { neg: (k - e) / n, pos: (kp - ep) / np } : null;
  })();
  if (gapT && gapT.pos - gapT.neg > 0.1) serve.push(`Druk zetten loont: hun efficiëntie zakt van ${pctFmt(gapT.pos)} na positieve receptie naar ${pctFmt(gapT.neg)} in transitie/na negatieve receptie.`);
  if (serve.length) out.push({ title: 'Opslag: op wie en waar', points: serve });

  // 2. blok en verdediging per aanvaller
  const block: string[] = [];
  // per type als dat rapport er is, anders de pijlen per fase (zelfde aanvallen, andere opsplitsing)
  const byType = arrowsOf(tms, 'type').length ? arrowsOf(tms, 'type') : arrowsOf(tms, 'phase');
  const totAtt = ps.reduce((a, p) => a + p.mr.attack.tot, 0);
  const gaps = phaseGaps(tms);
  for (const p of ps.filter(x => x.mr.attack.tot >= 8).sort((a, b) => b.mr.attack.tot - a.mr.attack.tot).slice(0, 4)) {
    const mine = byType.filter(a => a.player === p.ref.number);
    const parts = [`#${p.ref.number} ${p.ref.name}: ${pctFmt(share(p.mr.attack.tot, totAtt))} van de aanvallen, kill ${pctFmt(share(p.mr.attack.pts, p.mr.attack.tot))}`];
    if (mine.length >= 5) {
      const lane = mode(mine.map(startLane)), dir = mode(mine.map(direction)), end = mode(mine.map(laneEnd));
      const deep = share(mine.filter(a => a.x2 > 0.83).length, mine.length), short = share(mine.filter(a => a.x2 > 0.5 && a.x2 < 0.67).length, mine.length);
      if (lane) parts.push(`vooral vanaf ${LANE_NAME[lane[0]]}`);
      if (dir) parts.push(`${pctFmt(share(dir[1], mine.length))} ${dir[0]}`);
      if (end) parts.push(`eindigt meestal ${end[0]} (${pctFmt(share(end[1], mine.length))})`);
      if (deep > 0.45) parts.push('slaat diep: achterlijn dekken'); else if (short > 0.25) parts.push(`${pctFmt(short)} kort (tips/korte ballen): voorzone dekken`);
    }
    const g = gaps.find(x => x.number === p.ref.number);
    if (g && g.pos.n >= 4 && g.neg.n >= 4 && g.pos.eff - g.neg.eff > 0.2) parts.push(`veel zwakker uit transitie (${pctFmt(g.neg.eff)} vs ${pctFmt(g.pos.eff)})`);
    block.push(parts.join(', ') + '.');
  }
  if (block.length) out.push({ title: 'Blok en verdediging', points: block });

  // 3. rotaties
  const rotP: string[] = [];
  const rot = arrowsOf(tms, 'rotation');
  const byRot = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6'].map(r => ({ r, s: summarize(rot.filter(a => a.rotation === r)) })).filter(o => o.s.n >= 8);
  if (byRot.length >= 3) {
    const eff = (o: typeof byRot[number]) => (o.s.point - o.s.error) / o.s.n;
    const lo = byRot.reduce((a, b) => (eff(b) < eff(a) ? b : a)), hi = byRot.reduce((a, b) => (eff(b) > eff(a) ? b : a));
    rotP.push(`Zwakste aanvalsrotatie: ${lo.r} (efficiëntie ${pctFmt(eff(lo))} op ${lo.s.n}); sterkste: ${hi.r} (${pctFmt(eff(hi))}).`);
  }
  const rr = receptionByRotation(recs).filter(r => r.tot >= 5);
  if (rr.length >= 3) {
    const lo = rr.reduce((a, b) => (b.pos / b.tot < a.pos / a.tot ? b : a));
    rotP.push(`Zwakste receptierotatie: ${lo.rotation} (${pctFmt(lo.pos / lo.tot)} positief op ${lo.tot}): daar de opslag forceren.`);
  }
  if (rotP.length) out.push({ title: 'Rotaties', points: rotP });

  // 4. hun opslag
  const sp: string[] = [];
  const serves = arrowsOf(tms, 'serve');
  const sv = ps.reduce((a, p) => a + p.mr.serve.tot, 0), ace = ps.reduce((a, p) => a + p.mr.serve.pts, 0), err = ps.reduce((a, p) => a + p.mr.serve.err, 0);
  if (sv) sp.push(`${ace} aces en ${err} fouten op ${sv} opslagen (${pctFmt(share(ace, sv))} / ${pctFmt(share(err, sv))}): ${err <= ace + 2 && share(err, sv) < 0.1 ? 'veilige opslag, receptie hoeft niet extra te riskeren' : 'ze nemen risico'}.`);
  if (serves.length >= 10) {
    const t = mode(serves.map(a => a.category)), e = mode(serves.map(laneEnd));
    if (t) sp.push(`Opslagtype vooral ${t[0]} (${pctFmt(share(t[1], serves.length))}), meestal naar ${e?.[0]} van onze kant (${pctFmt(share(e?.[1] ?? 0, serves.length))}).`);
    const dangerous = ps.filter(p => p.mr.serve.pts >= 2).map(p => `#${p.ref.number} ${p.ref.name} (${p.mr.serve.pts} aces)`);
    if (dangerous.length) sp.push(`Gevaarlijke serveerders: ${dangerous.join(', ')}.`);
  }
  if (sp.length) out.push({ title: 'Hun opslag', points: sp });
  const rp = rallyPlanPoints(tms);
  if (rp.length) out.push({ title: 'Spelmomenten, rotaties en blok (.dvw)', points: rp });
  return out;
}
