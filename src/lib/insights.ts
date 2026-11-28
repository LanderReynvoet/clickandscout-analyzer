// Regelgebaseerde inzichten: korte, onderbouwde vaststellingen uit de data.
import {
  arrowsOf, playerSeasons, pctFmt, summarize, teamKpis, setKpis, skillEff, startLane, direction,
  type TeamMatch,
} from './analysis.ts';

export interface Insight { level: 'good' | 'warn' | 'info'; topic: string; text: string }

const MIN_ATT = 8, MIN_REC = 8, MIN_SRV = 8;

export function seasonInsights(tms: TeamMatch[]): Insight[] {
  const out: Insight[] = [];
  if (!tms.length) return out;
  const ks = tms.map(teamKpis).filter(Boolean) as NonNullable<ReturnType<typeof teamKpis>>[];
  const sum = (f: (k: typeof ks[number]) => number) => ks.reduce((a, k) => a + f(k), 0);
  const att = sum(k => k.attTot);
  if (att) {
    const eff = (sum(k => k.attPts) - sum(k => k.attErr) - sum(k => k.attBlo)) / att;
    out.push({ level: eff >= 0.3 ? 'good' : eff < 0.15 ? 'warn' : 'info', topic: 'Aanval', text: `Aanvalsefficiëntie over ${ks.length} match(en): ${pctFmt(eff)} (kill ${pctFmt(sum(k => k.attPts) / att)}, ${sum(k => k.attErr)} fouten, ${sum(k => k.attBlo)} keer geblokt op ${att} aanvallen).` });
  }
  const won = { serve: sum(k => k.won.serve), attack: sum(k => k.won.attack), block: sum(k => k.won.block), oppErr: sum(k => k.won.oppErr) };
  const tot = won.serve + won.attack + won.block + won.oppErr;
  if (tot) {
    const oe = won.oppErr / tot;
    out.push({ level: oe > 0.3 ? 'warn' : 'info', topic: 'Punten', text: `${pctFmt(won.attack / tot)} van de punten komt uit aanval, ${pctFmt(won.block / tot)} uit blok, ${pctFmt(won.serve / tot)} uit opslag en ${pctFmt(oe)} uit fouten van de tegenstander${oe > 0.3 ? ' — sterk afhankelijk van tegenstandersfouten' : ''}.` });
  }
  const srv = sum(k => k.srvTot);
  if (srv >= MIN_SRV) {
    const er = sum(k => k.srvErr) / srv, ace = sum(k => k.srvAce) / srv;
    out.push({ level: er > 0.15 ? 'warn' : 'info', topic: 'Opslag', text: `Opslag: ${pctFmt(ace)} aces tegenover ${pctFmt(er)} fouten (${sum(k => k.srvAce)} / ${sum(k => k.srvErr)} op ${srv}).${er > 2 * ace && er > 0.1 ? ' Fouten wegen zwaarder dan aces.' : ''}` });
  }
  // fases
  const phase = (ph: 'afterPosRec' | 'transNeg') => {
    const as = arrowsOf(tms, 'phase').filter(a => a.category === ph);
    return summarize(as);
  };
  const pos = phase('afterPosRec'), neg = phase('transNeg');
  if (pos.n >= MIN_ATT && neg.n >= MIN_ATT && pos.kill != null && neg.kill != null) {
    out.push({ level: Math.abs(pos.kill - neg.kill) > 0.15 ? 'warn' : 'info', topic: 'Fases', text: `Kill% na positieve receptie ${pctFmt(pos.kill)} vs. in transitie/negatieve receptie ${pctFmt(neg.kill)} (op basis van ${pos.n + neg.n} herkende pijlen).` });
  }
  // rotaties (efficiëntie = (punt − fout) / aanvallen, zelfde maat als speelplan en focuspunten)
  const rot = arrowsOf(tms, 'rotation');
  const reff = (x: ReturnType<typeof summarize>) => (x.point - x.error) / x.n;
  const byRot = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6'].map(r => ({ r, s: summarize(rot.filter(a => a.rotation === r)) })).filter(o => o.s.n >= MIN_ATT);
  if (byRot.length >= 3) {
    const sorted = [...byRot].sort((a, b) => reff(a.s) - reff(b.s));
    const lo = sorted[0], hi = sorted[sorted.length - 1];
    out.push({ level: 'warn', topic: 'Rotaties', text: `Zwakste rotatie in aanval: ${lo.r} (efficiëntie ${pctFmt(reff(lo.s))}, kill ${pctFmt(lo.s.kill)} op ${lo.s.n}); sterkste: ${hi.r} (efficiëntie ${pctFmt(reff(hi.s))} op ${hi.s.n}).` });
  }
  // sets
  const perSet = new Map<number, { pts: number; err: number; blo: number; tot: number }>();
  for (const tm of tms) setKpis(tm).forEach((k, i) => { if (!k) return; const o = perSet.get(i) ?? { pts: 0, err: 0, blo: 0, tot: 0 }; o.pts += k.attPts; o.err += k.attErr; o.blo += k.attBlo; o.tot += k.attTot; perSet.set(i, o); });
  const setEff = [...perSet.entries()].filter(([, o]) => o.tot >= MIN_ATT).map(([i, o]) => ({ i, eff: (o.pts - o.err - o.blo) / o.tot }));
  if (setEff.length >= 2) {
    const lo = setEff.reduce((a, b) => (b.eff < a.eff ? b : a)), hi = setEff.reduce((a, b) => (b.eff > a.eff ? b : a));
    if (hi.eff - lo.eff > 0.12) out.push({ level: 'warn', topic: 'Sets', text: `Aanvalsefficiëntie schommelt per set: set ${hi.i + 1} ${pctFmt(hi.eff)} tegenover set ${lo.i + 1} ${pctFmt(lo.eff)}.` });
  }
  out.push(...playerInsights(tms));
  return out;
}

export function playerInsights(tms: TeamMatch[]): Insight[] {
  const out: Insight[] = [];
  const ps = playerSeasons(tms);
  const byType = arrowsOf(tms, 'type');
  // aanvallers
  const attackers = ps.filter(p => p.mr.attack.tot >= MIN_ATT).sort((a, b) => b.mr.attack.tot - a.mr.attack.tot);
  if (attackers.length) {
    const totAtt = ps.reduce((a, p) => a + p.mr.attack.tot, 0);
    const top = attackers[0];
    out.push({ level: 'info', topic: 'Aanval', text: `#${top.ref.number} ${top.ref.name} krijgt ${pctFmt(top.mr.attack.tot / totAtt)} van alle aanvallen (${top.mr.attack.tot}), kill ${pctFmt(top.mr.attack.pts / top.mr.attack.tot)}.` });
  }
  for (const p of attackers) {
    const a = p.mr.attack; const eff = (a.pts - a.err - a.blo) / a.tot;
    if (eff >= 0.4) out.push({ level: 'good', topic: 'Aanval', text: `#${p.ref.number} ${p.ref.name}: zeer efficiënt (${pctFmt(eff)} efficiëntie op ${a.tot} aanvallen).` });
    else if (eff < 0.1) out.push({ level: 'warn', topic: 'Aanval', text: `#${p.ref.number} ${p.ref.name}: lage efficiëntie (${pctFmt(eff)} op ${a.tot} aanvallen, ${a.err} fouten, ${a.blo} geblokt).` });
    // per type
    const mine = byType.filter(x => x.player === p.ref.number);
    const types = [...new Set(mine.map(x => x.category))].map(t => ({ t, s: summarize(mine.filter(x => x.category === t)) })).filter(o => o.s.n >= 4);
    if (types.length >= 2) {
      const best = types.reduce((x, y) => ((y.s.kill ?? 0) > (x.s.kill ?? 0) ? y : x)), worst = types.reduce((x, y) => ((y.s.kill ?? 0) < (x.s.kill ?? 0) ? y : x));
      if ((best.s.kill ?? 0) - (worst.s.kill ?? 0) > 0.2) out.push({ level: 'info', topic: 'Aanvalstype', text: `#${p.ref.number} ${p.ref.name}: ${best.t} kill ${pctFmt(best.s.kill)} (${best.s.n}) vs. ${worst.t} ${pctFmt(worst.s.kill)} (${worst.s.n}).` });
    }
    if (mine.length >= MIN_ATT) {
      const dirs = mine.map(direction); const cross = dirs.filter(d => d === 'diagonaal').length / dirs.length;
      if (cross > 0.75 || cross < 0.25) out.push({ level: 'info', topic: 'Richting', text: `#${p.ref.number} ${p.ref.name} slaat ${pctFmt(cross > 0.5 ? cross : 1 - cross)} ${cross > 0.5 ? 'diagonaal' : 'in de lijn/midden'} (vooral vanaf positie ${mode(mine.map(startLane))}).` });
    }
  }
  // receptie
  const rec = ps.filter(p => p.mr.reception.tot >= MIN_REC);
  if (rec.length >= 2) {
    const team = rec.reduce((a, p) => a + (p.mr.reception.pos ?? 0) * p.mr.reception.tot, 0) / rec.reduce((a, p) => a + p.mr.reception.tot, 0);
    for (const p of rec) {
      const pos = p.mr.reception.pos ?? 0;
      if (pos < team - 12) out.push({ level: 'warn', topic: 'Receptie', text: `#${p.ref.number} ${p.ref.name}: receptie ${pos.toFixed(0)}% positief tegenover ploeggemiddelde ${team.toFixed(0)}% (${p.mr.reception.tot} recepties, ${p.mr.reception.err} fouten).` });
      else if (pos > team + 10) out.push({ level: 'good', topic: 'Receptie', text: `#${p.ref.number} ${p.ref.name}: sterkste ontvanger met ${pos.toFixed(0)}% positief (${p.mr.reception.tot} recepties).` });
    }
  }
  // opslag
  for (const p of ps.filter(x => x.mr.serve.tot >= MIN_SRV)) {
    const e = p.mr.serve.err / p.mr.serve.tot;
    if (e > 0.2) out.push({ level: 'warn', topic: 'Opslag', text: `#${p.ref.number} ${p.ref.name}: ${pctFmt(e)} opslagfouten (${p.mr.serve.err}/${p.mr.serve.tot}).` });
    const eff = skillEff('serve', p.serve);
    if (p.serve.tot >= MIN_SRV && eff != null && eff > 0.45) out.push({ level: 'good', topic: 'Opslag', text: `#${p.ref.number} ${p.ref.name}: opslag zet druk (E% ${pctFmt(eff)}).` });
  }
  return out;
}

function mode<T>(xs: T[]): T | undefined {
  const m = new Map<T, number>(); for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}
