// Receptie per rotatie/zone en spelverdeling per rotatie (uit Team Reception / Team Distribution),
// plus controles tegen de andere rapporten van dezelfde match.
import type { Check, ReceptionData, DistributionData, DistributionZone, ReceptionZone } from '../model/types.ts';
import type { TeamMatch } from './analysis.ts';

export const ROTATIONS = ['S1', 'S6', 'S5', 'S4', 'S3', 'S2'] as const;

/** Totaal aantal recepties uit de veldkaarten. */
export function receptionTotal(rec: ReceptionData): number {
  return rec.rotations.reduce((a, r) => a + r.zones.reduce((b, z) => b + (z.tot ?? 0), 0), 0);
}

/** Aantal aanvallen na positieve receptie (scope Match). */
export function distributionTotal(dist: DistributionData, scope = 'Match'): number {
  return dist.panels.filter(p => p.scope === scope).reduce((a, p) => a + p.zones.reduce((b, z) => b + z.tot, 0), 0);
}

/** Controles van receptie/distributie tegen Match Report, General Statistics en Attack Statistics. */
export function crossChecks(tm: TeamMatch): Check[] {
  const out: Check[] = [];
  if (tm.rec) {
    const n = receptionTotal(tm.rec);
    const errs = tm.rec.rotations.reduce((a, r) => a + r.zones.reduce((b, z) => b + (z.err ?? 0), 0), 0);
    if (tm.mr) {
      out.push({ ok: n === tm.mr.totals.reception.tot, msg: `Receptie: som rotaties (${n}) = Match Report (${tm.mr.totals.reception.tot})` });
      out.push({ ok: errs === tm.mr.totals.reception.err, msg: `Receptiefouten: som rotaties (${errs}) = Match Report (${tm.mr.totals.reception.err})` });
    }
    const gsTeam = tm.gs?.rows.find(r => r.number === null)?.reception?.total;
    if (gsTeam) out.push({ ok: n === gsTeam.tot, msg: `Receptie: som rotaties (${n}) = General Statistics (${gsTeam.tot})` });
  }
  if (tm.dist) {
    const n = distributionTotal(tm.dist);
    const asTeam = tm.as?.rows.find(r => r.number === null)?.phases.afterPosRec?.total;
    if (asTeam) out.push({ ok: n === asTeam.tot, msg: `Distributie: aanvallen na pos. receptie (${n}) = Attack Statistics (${asTeam.tot})` });
  }
  return out;
}

// ---------- receptie ----------
export interface ZoneAgg { zone: string; tot: number; pos: number; err: number }

/** Positieve recepties terugrekenen uit pos% (afgekapt percentage) en totaal. */
export function posCount(z: ReceptionZone): number {
  if (!z.tot || z.pos === null) return 0;
  for (let k = 0; k <= z.tot; k++) if (Math.trunc(k / z.tot * 100) === z.pos || Math.round(k / z.tot * 100) === z.pos) return k;
  return Math.round(z.pos * z.tot / 100);
}

/** Receptie per zone, opgeteld over rotaties (en eventueel over meerdere matchen). */
const STD6: Record<string, string> = { '7': '5', '8': '6', '9': '1' };
export function receptionByZone(recs: ReceptionData[], rotation?: string): Map<string, ZoneAgg> {
  const m = new Map<string, ZoneAgg>();
  for (const rec of recs) for (const r of rec.rotations) {
    if (rotation && r.rotation !== rotation) continue;
    for (const z of r.zones) {
      const key = STD6[z.zone] ?? z.zone; // midden van het veld (7-8-9) telt bij de gewone zones 5-6-1
      const a = m.get(key) ?? { zone: key, tot: 0, pos: 0, err: 0 };
      a.tot += z.tot ?? 0; a.pos += posCount(z); a.err += z.err ?? 0;
      m.set(key, a);
    }
  }
  return m;
}

export interface RotationRec { rotation: string; tot: number; pos: number; err: number }
export function receptionByRotation(recs: ReceptionData[]): RotationRec[] {
  return ROTATIONS.map(rotation => {
    const zs = [...receptionByZone(recs, rotation).values()];
    return { rotation, tot: zs.reduce((a, z) => a + z.tot, 0), pos: zs.reduce((a, z) => a + z.pos, 0), err: zs.reduce((a, z) => a + z.err, 0) };
  });
}

/** Zwakke receptiezones: genoeg volume en lage positiviteit of fouten. */
export function weakZones(recs: ReceptionData[], minTot = 3): (ZoneAgg & { posPct: number })[] {
  const all = [...receptionByZone(recs).values()].filter(z => z.tot >= minTot).map(z => ({ ...z, posPct: Math.round(z.pos / z.tot * 100) }));
  const teamPct = all.reduce((a, z) => a + z.pos, 0) / Math.max(1, all.reduce((a, z) => a + z.tot, 0)) * 100;
  return all.filter(z => z.posPct < teamPct - 10 || z.err > 0).sort((a, b) => a.posPct - b.posPct || b.err - a.err);
}

// ---------- distributie ----------
export interface DistAgg { zone: string; tot: number; kills: number; errs: number }

/** Aanvallen per zone voor één rotatie (of alle), opgeteld over matchen; kills/fouten teruggerekend. */
export function distributionByZone(dists: DistributionData[], rotation?: string, scope = 'Match'): Map<string, DistAgg> {
  const m = new Map<string, DistAgg>();
  for (const d of dists) for (const p of d.panels) {
    if (p.scope !== scope || (rotation && p.rotation !== rotation)) continue;
    for (const z of p.zones) {
      const a = m.get(z.zone) ?? { zone: z.zone, tot: 0, kills: 0, errs: 0 };
      const { kills, errs } = killsErrs(z);
      a.tot += z.tot; a.kills += kills; a.errs += errs;
      m.set(z.zone, a);
    }
  }
  return m;
}

/** Kills en fouten (incl. geblokt) terugrekenen uit kill% en eff%. */
export function killsErrs(z: DistributionZone): { kills: number; errs: number } {
  const is = (v: number | null, x: number) => v !== null && (Math.trunc(x) === v || Math.round(x) === v);
  for (let k = 0; k <= z.tot; k++) for (let e = 0; k + e <= z.tot; e++) if (is(z.kill, k / z.tot * 100) && is(z.eff, (k - e) / z.tot * 100)) return { kills: k, errs: e };
  return { kills: 0, errs: 0 };
}

/** Voorkeurzone van de spelverdeler per rotatie (meeste aanvallen na positieve receptie). */
export function setterTendencies(dists: DistributionData[]): { rotation: string; tot: number; zones: (DistAgg & { share: number })[] }[] {
  return ROTATIONS.map(rotation => {
    const zs = [...distributionByZone(dists, rotation).values()];
    const tot = zs.reduce((a, z) => a + z.tot, 0);
    return { rotation, tot, zones: zs.map(z => ({ ...z, share: tot ? z.tot / tot : 0 })).sort((a, b) => b.tot - a.tot) };
  });
}
