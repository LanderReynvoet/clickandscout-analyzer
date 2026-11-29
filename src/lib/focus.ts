// Focuspunten: werkpunten gerangschikt op geschatte impact (punten), met concrete trainingsfocus.
// Ook: setfases (tussenstanden), side-out/break en verschil pos.-receptie vs. transitie.
import { arrowsOf, playerSeasons, summarize, teamKpis, pctFmt, type TeamMatch } from './analysis.ts';
import { receptionByRotation, weakZones } from './rotations.ts';
import type { ReceptionData } from '../model/types.ts';
import { exactRallyStats, rotationRallyStats } from './rallies.ts';

/** Doelwaarden (amateur-/regionaal niveau); bewust eenvoudig en in één plek aanpasbaar. */
export const TARGETS = {
  effPos: 0.35,      // aanvalsefficiëntie na positieve receptie
  effTrans: 0.25,    // aanvalsefficiëntie in transitie / na negatieve receptie
  srvErr: 0.10,      // maximaal aandeel opslagfouten
  ace: 0.06,         // minimaal aandeel aces
  recPos: 0.60,      // minimaal aandeel positieve recepties
  blocked: 0.06,     // maximaal aandeel geblokte aanvallen
};

// ---------- setfases ----------
export const SEG_LABELS = ['0–8', '8–16', '16–21', '21–einde'];
export interface SetSegments { set: number; segs: { for: number; against: number }[] }

export function setSegments(tm: TeamMatch): SetSegments[] {
  const h = tm.match.header;
  return h.sets.map((s, i) => {
    const pts = (s.partials ?? []).filter(p => /^\d+-\d+$/.test(p)).map(p => p.split('-').map(Number) as [number, number]);
    pts.push([s.home, s.away]);
    let prev: [number, number] = [0, 0];
    const segs = pts.map(p => { const d = { home: p[0] - prev[0], away: p[1] - prev[1] }; prev = p; return tm.isHome ? { for: d.home, against: d.away } : { for: d.away, against: d.home }; });
    return { set: i + 1, segs };
  });
}

/** Som per setfase over sets en matchen. */
export function segmentTotals(tms: TeamMatch[]): { label: string; for: number; against: number; n: number }[] {
  const acc = SEG_LABELS.map(label => ({ label, for: 0, against: 0, n: 0 }));
  for (const tm of tms) for (const s of setSegments(tm)) s.segs.forEach((g, k) => { if (k < 4) { acc[k].for += g.for; acc[k].against += g.against; acc[k].n++; } });
  return acc;
}

// ---------- side-out / break ----------
export interface RallyStats { so: number; soOpp: number; soPct: number | null; bp: number; bpServes: number; bpPct: number | null; exact?: boolean }
/** Benadering: side-outs = gewonnen punten − break points (BP zoals Click&Scout ze telt). */
export function rallyStats(tm: TeamMatch): RallyStats | null {
  const exact = exactRallyStats(tm);
  if (exact) return { ...exact, exact: true };
  if (!tm.mr || !tm.oppMr) return null;
  const bp = tm.mr.totals.points.bp, so = tm.pointsFor - bp, soOpp = tm.oppMr.totals.serve.tot, bpServes = tm.mr.totals.serve.tot;
  return { so, soOpp, soPct: soOpp ? so / soOpp : null, bp, bpServes, bpPct: bpServes ? bp / bpServes : null };
}

// ---------- fases per speler ----------
export interface PhaseGap { number: number; name: string; pos: { n: number; kill: number; eff: number }; neg: { n: number; kill: number; eff: number } }
export function phaseGaps(tms: TeamMatch[]): PhaseGap[] {
  return playerSeasons(tms).map(p => {
    const f = (ph: 'afterPosRec' | 'transNeg') => {
      const l = p.phases[ph]; const n = l?.tot ?? 0;
      return { n, kill: n ? l!.c['#'] / n : 0, eff: n ? (l!.c['#'] - l!.c['/'] - l!.c['=']) / n : 0 };
    };
    return { number: p.ref.number, name: p.ref.name, pos: f('afterPosRec'), neg: f('transNeg') };
  }).filter(g => g.pos.n + g.neg.n >= 5).sort((a, b) => b.pos.n + b.neg.n - (a.pos.n + a.neg.n));
}

// ---------- focuspunten ----------
export type Area = 'Aanval' | 'Opslag' | 'Receptie' | 'Rotatie' | 'Setverloop' | 'Blok';
export interface FocusItem {
  id: string; area: Area; title: string;
  detail: string;       // onderbouwing met cijfers
  advice: string;       // trainingsfocus
  impact: number;       // geschat aantal punten verloren t.o.v. doel, per match
  value?: number; target?: number; higherIsBetter?: boolean;
  perMatch?: { label: string; value: number | null }[];
}

const perMatchLabel = (tm: TeamMatch) => `${tm.date.slice(8, 10)}/${tm.date.slice(5, 7)} ${tm.label.replace(/match$/i, '')}`;

export function focusItems(tms: TeamMatch[]): FocusItem[] {
  const out: FocusItem[] = [];
  const nM = Math.max(1, tms.length);
  // 1. aanval per fase (Attack Statistics)
  const asTeam = (ph: 'afterPosRec' | 'transNeg') => {
    let n = 0, k = 0, e = 0;
    for (const tm of tms) { const l = tm.as?.rows.find(r => r.number === null && /team/i.test(r.name))?.phases[ph]?.total; if (l) { n += l.tot; k += l.c['#']; e += l.c['='] + l.c['/']; } }
    return { n, eff: n ? (k - e) / n : null, kill: n ? k / n : null };
  };
  const pos = asTeam('afterPosRec'), neg = asTeam('transNeg');
  if (neg.n >= 10 && neg.eff != null) {
    const gap = TARGETS.effTrans - neg.eff;
    out.push({
      id: 'trans', area: 'Aanval', title: 'Aanval in transitie en na negatieve receptie',
      detail: `${neg.n} aanvallen (${pctFmt(neg.n / Math.max(1, neg.n + pos.n))} van alle aanvallen) met ${pctFmt(neg.eff)} efficiëntie en ${pctFmt(neg.kill)} kill, tegenover ${pctFmt(pos.eff)} / ${pctFmt(pos.kill)} na positieve receptie.`,
      advice: 'Train de "bad ball": hoge ballen naar buiten na een slechte receptie of verdediging, slimme tips en push-ballen naar vrije zones, en bewust aanvallen tegen een 2-mansblok in plaats van forceren.',
      impact: Math.max(0, gap * neg.n) / nM, value: neg.eff, target: TARGETS.effTrans, higherIsBetter: true,
      perMatch: tms.map(tm => { const l = tm.as?.rows.find(r => r.number === null && /team/i.test(r.name))?.phases.transNeg?.total; return { label: perMatchLabel(tm), value: l && l.tot ? (l.c['#'] - l.c['='] - l.c['/']) / l.tot : null }; }),
    });
  }
  if (pos.n >= 10 && pos.eff != null && pos.eff < TARGETS.effPos) {
    out.push({
      id: 'pos', area: 'Aanval', title: 'Side-out na goede receptie afwerken',
      detail: `Na positieve receptie maar ${pctFmt(pos.eff)} efficiëntie op ${pos.n} aanvallen.`,
      advice: 'Combinaties en tempo na perfecte receptie inslijpen (spelverdeler + aanvallers), varieer de verdeling zodat het blok niet kan lezen.',
      impact: (TARGETS.effPos - pos.eff) * pos.n / nM, value: pos.eff, target: TARGETS.effPos, higherIsBetter: true,
    });
  }
  // 2. opslag
  const ks = tms.map(teamKpis);
  const srv = ks.reduce((a, k) => a + (k?.srvTot ?? 0), 0), err = ks.reduce((a, k) => a + (k?.srvErr ?? 0), 0), ace = ks.reduce((a, k) => a + (k?.srvAce ?? 0), 0);
  if (srv >= 15) {
    const excessErr = Math.max(0, err - TARGETS.srvErr * srv), lackAce = Math.max(0, TARGETS.ace * srv - ace);
    const oppRec = tms.reduce((a, tm) => a + (tm.oppMr?.totals.reception.tot ?? 0), 0);
    const oppPos = oppRec ? tms.reduce((a, tm) => a + (tm.oppMr?.totals.reception.pos ?? 0) * (tm.oppMr?.totals.reception.tot ?? 0), 0) / oppRec / 100 : null;
    const servers = playerSeasons(tms).filter(p => p.mr.serve.tot >= 8).map(p => ({ p, e: p.mr.serve.err / p.mr.serve.tot })).filter(x => x.e > 0.2).sort((a, b) => b.e - a.e);
    out.push({
      id: 'serve', area: 'Opslag', title: 'Opslag: meer druk, minder fouten',
      detail: `${ace} aces tegenover ${err} fouten op ${srv} opslagen (${pctFmt(ace / srv)} / ${pctFmt(err / srv)}). Tegenstander ontving ${pctFmt(oppPos)} positief.${servers.length ? ` Meeste fouten: ${servers.slice(0, 3).map(x => `#${x.p.ref.number} (${pctFmt(x.e)})`).join(', ')}.` : ''}`,
      advice: 'Opslag op doel trainen (zones 1/5/6 en tussen twee ontvangers), met een vaste routine. Spreek per serveerder één risicoprofiel af: veilig-op-doel of agressief.',
      impact: (excessErr + lackAce) / nM, value: err / srv, target: TARGETS.srvErr, higherIsBetter: false,
      perMatch: tms.map((tm, i) => ({ label: perMatchLabel(tm), value: ks[i]?.srvErrPct ?? null })),
    });
  }
  // 3. receptie: zwakste ontvanger + zones
  const ps = playerSeasons(tms).filter(p => p.mr.reception.tot >= 8);
  const recTot = ps.reduce((a, p) => a + p.mr.reception.tot, 0);
  const teamPos = recTot ? ps.reduce((a, p) => a + (p.mr.reception.pos ?? 0) * p.mr.reception.tot, 0) / recTot / 100 : null;
  for (const p of ps) {
    const v = (p.mr.reception.pos ?? 0) / 100;
    if (teamPos != null && v < Math.min(TARGETS.recPos, teamPos - 0.08)) {
      out.push({
        id: 'rec-' + p.ref.number, area: 'Receptie', title: `Receptie #${p.ref.number} ${p.ref.name}`,
        detail: `${pctFmt(v)} positief op ${p.mr.reception.tot} recepties (${p.mr.reception.err} fouten); ploeggemiddelde ${pctFmt(teamPos)}.`,
        advice: 'Extra receptiereeksen op de zone en het opslagtype dat het moeilijkst gaat; eventueel de receptieformatie aanpassen zodat deze speler minder oppervlakte dekt.',
        impact: (teamPos - v) * p.mr.reception.tot * 0.5 / nM, value: v, target: teamPos, higherIsBetter: true,
      });
    }
  }
  const recs = tms.map(t => t.rec).filter(Boolean) as ReceptionData[];
  const wz = weakZones(recs, 4).slice(0, 2);
  for (const z of wz) out.push({
    id: 'zone-' + z.zone, area: 'Receptie', title: `Receptiezone ${z.zone}`,
    detail: `${z.posPct}% positief op ${z.tot} recepties in zone ${z.zone}${z.err ? `, ${z.err} fouten` : ''}.`,
    advice: `Verantwoordelijkheid in zone ${z.zone} afspreken (wie neemt de bal tussen twee ontvangers?) en die zone gericht laten bestoken in training.`,
    impact: Math.max(0.3, (0.6 - z.posPct / 100) * z.tot * 0.5 + z.err) / nM,
  });
  const rr = receptionByRotation(recs).filter(r => r.tot >= 5).map(r => ({ ...r, pct: r.pos / r.tot }));
  if (rr.length >= 3) {
    const lo = rr.reduce((a, b) => (b.pct < a.pct ? b : a));
    const avg = rr.reduce((a, r) => a + r.pos, 0) / rr.reduce((a, r) => a + r.tot, 0);
    if (lo.pct < avg - 0.1) out.push({
      id: 'recrot', area: 'Rotatie', title: `Receptie in rotatie ${lo.rotation}`,
      detail: `${pctFmt(lo.pct)} positief in ${lo.rotation} (${lo.tot} recepties, ${lo.err} fouten) tegenover ${pctFmt(avg)} gemiddeld.`,
      advice: `Receptieformatie in ${lo.rotation} herbekijken: wie ontvangt, en kan de spelverdeler sneller vrijkomen?`,
      impact: (avg - lo.pct) * lo.tot * 0.5 / nM,
    });
  }
  // 4. aanval per rotatie
  const rot = arrowsOf(tms, 'rotation');
  const byRot = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6'].map(r => ({ r, s: summarize(rot.filter(a => a.rotation === r)) })).filter(o => o.s.n >= 8);
  if (byRot.length >= 3) {
    const eff = (s: typeof byRot[number]['s']) => ((s.point - s.error) / s.n);
    const avg = byRot.reduce((a, o) => a + o.s.point - o.s.error, 0) / byRot.reduce((a, o) => a + o.s.n, 0);
    const lo = byRot.reduce((a, b) => (eff(b.s) < eff(a.s) ? b : a));
    if (eff(lo.s) < avg - 0.08) out.push({
      id: 'atrot', area: 'Rotatie', title: `Aanval in rotatie ${lo.r}`,
      detail: `In ${lo.r}: ${lo.s.n} aanvallen, ${pctFmt(lo.s.kill)} punt en ${pctFmt(lo.s.err)} fout (efficiëntie ${pctFmt(eff(lo.s))} tegenover ${pctFmt(avg)} gemiddeld).`,
      advice: `Speelpatronen voor ${lo.r} uitwerken: welke aanvallers staan voor, welke combinatie werkt, en wie krijgt de bal in transitie?`,
      impact: (avg - eff(lo.s)) * lo.s.n / nM,
    });
  }
  // 5. setverloop: zwakste fase van de sets
  const seg = segmentTotals(tms).filter(g => g.n >= 2);
  if (seg.length) {
    const worst = seg.reduce((x, y) => (y.for - y.against < x.for - x.against ? y : x));
    const d = worst.for - worst.against;
    const ADV: Record<string, string> = {
      '0–8': 'Opwarming en eerste rotatie scherper: start in de sterkste rotatie, vaste openingspatronen en een bewuste eerste opslagserie.',
      '8–16': 'Het middenstuk van de set: let op rotaties die daar vallen en wissel tijdig (time-out of wissel bij 2-3 punten op rij tegen).',
      '16–21': 'Druk in de aanloop naar het einde: oefenvormen met tussenstand 16-16, focus op foutloze opslag en side-out.',
      '21–einde': 'Sets afmaken: "game point"-situaties trainen (vanaf 21-21), veilige opslag op doel en een vaste afmaakbal naar de beste aanvaller.',
    };
    if (d < 0) out.push({
      id: 'seg', area: 'Setverloop', title: `Setfase ${worst.label}`,
      detail: `In de fase ${worst.label} van de sets: ${worst.for}–${worst.against} over ${worst.n} sets (saldo ${d}), terwijl de andere fases samen ${seg.filter(g => g !== worst).reduce((a, g) => a + g.for - g.against, 0) >= 0 ? '+' : ''}${seg.filter(g => g !== worst).reduce((a, g) => a + g.for - g.against, 0)} opleveren.`,
      advice: ADV[worst.label] ?? '',
      impact: -d / nM,
    });
  }
  // 6. geblokt / fasekloof per speler
  for (const p of playerSeasons(tms).filter(x => x.mr.attack.tot >= 12)) {
    const b = p.mr.attack.blo / p.mr.attack.tot;
    if (b > TARGETS.blocked + 0.03) out.push({
      id: 'blo-' + p.ref.number, area: 'Blok', title: `#${p.ref.number} ${p.ref.name} wordt vaak geblokt`,
      detail: `${p.mr.attack.blo} keer geblokt op ${p.mr.attack.tot} aanvallen (${pctFmt(b)}).`,
      advice: 'Blok-out en tip-over het blok trainen, en de aanvalslijn variëren (lijn/diagonaal/kort-diagonaal).',
      impact: (b - TARGETS.blocked) * p.mr.attack.tot / nM,
    });
  }
  for (const g of phaseGaps(tms)) {
    if (g.pos.n >= 5 && g.neg.n >= 5 && g.pos.eff - g.neg.eff > 0.3) out.push({
      id: 'gap-' + g.number, area: 'Aanval', title: `#${g.number} ${g.name}: groot verschil tussen fases`,
      detail: `Efficiëntie ${pctFmt(g.pos.eff)} na positieve receptie (${g.pos.n}) maar ${pctFmt(g.neg.eff)} in transitie/negatieve receptie (${g.neg.n}).`,
      advice: 'Individueel werken op aanvallen uit een moeilijke situatie (verre/hoge pass, korte aanloop).',
      impact: (g.pos.eff - g.neg.eff) * g.neg.n * 0.3 / nM,
    });
  }
  // side-out per rotatie, exact uit het puntverloop (.dvw)
  const soRows = rotationRallyStats(tms).filter(r => r.soN >= 8);
  if (soRows.length >= 3) {
    const soAll = soRows.reduce((a, r) => a + r.so, 0) / soRows.reduce((a, r) => a + r.soN, 0);
    const lo = soRows.reduce((a, b) => (b.so / b.soN < a.so / a.soN ? b : a));
    const p = lo.so / lo.soN;
    if (soAll - p > 0.08) out.push({
      id: 'so-rot', area: 'Rotatie', title: `Side-out in rotatie S${lo.rot}`,
      detail: `In S${lo.rot} wint de ploeg ${pctFmt(p)} van de rally's op opslag van de tegenstander (${lo.so}/${lo.soN}), tegenover ${pctFmt(soAll)} gemiddeld over alle rotaties. Exact geteld uit het puntverloop.`,
      advice: `Side-out-oefenvormen specifiek in S${lo.rot}: receptieopstelling en aanvalsopties (wie is voor, waar staat de spelverdeler) in die rotatie automatiseren, ook met een tweede optie na mindere receptie.`,
      impact: ((soAll - p) * lo.soN) / nM, value: p, target: soAll, higherIsBetter: true,
    });
  }
  return out.sort((a, b) => b.impact - a.impact);
}
