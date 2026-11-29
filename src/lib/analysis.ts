// Analyse-laag: kerncijfers per ploeg/match/speler, aggregatie over matchen, pijlen en inzichten.
import type {
  Arrow, AttackStatsData, DirectionsData, GeneralStatsData, Match, MatchReportData, MRLine, MRPlayer, MRTeam,
  PlayerAttackPhases, PlayerSkills, SkillLine, Sym, AttackPhase, ReceptionData, DistributionData,
} from '../model/types.ts';
import { SYMBOLS } from '../model/types.ts';
import { teamKey, sameTeam } from '../model/teams.ts';

export { teamKey };

// ---------- teams ----------
export interface TeamInfo { key: string; name: string; matches: number; subjectReports: number }

export function allTeams(ms: Match[]): TeamInfo[] {
  const map = new Map<string, TeamInfo>();
  const add = (name: string) => { const k = teamKey(name); if (!map.has(k)) map.set(k, { key: k, name, matches: 0, subjectReports: 0 }); return map.get(k)!; };
  for (const m of ms) {
    add(m.header.home).matches++;
    add(m.header.away).matches++;
    for (const r of m.reports) if (r.team) add(r.team).subjectReports++;
  }
  return [...map.values()].sort((a, b) => b.subjectReports - a.subjectReports || b.matches - a.matches);
}

/** Standaard eigen ploeg: de ploeg waarover de meeste rapporten gaan. */
export function guessOwnTeam(ms: Match[]): string | null { return allTeams(ms)[0]?.key ?? null; }

// ---------- per ploeg per match ----------
export interface TeamMatch {
  match: Match;
  key: string; name: string;
  oppKey: string; opp: string;
  isHome: boolean;
  setsFor: number; setsAgainst: number; won: boolean;
  pointsFor: number; pointsAgainst: number;
  setScores: { for: number; against: number }[];
  label: string; date: string;
  mr?: MRTeam; oppMr?: MRTeam;
  gs?: GeneralStatsData; as?: AttackStatsData;
  byType?: DirectionsData; playerDirs?: DirectionsData; teamDirs?: DirectionsData; serveDirs?: DirectionsData;
  rec?: ReceptionData; dist?: DistributionData;
}

export function teamMatch(m: Match, key: string): TeamMatch | null {
  const h = m.header;
  const isHome = teamKey(h.home) === key;
  if (!isHome && teamKey(h.away) !== key) return null;
  const mrRep = m.reports.find(r => r.type === 'matchReport') as MatchReportData | undefined;
  const mine = <T,>(type: string) => m.reports.find(r => r.type === type && r.team && sameTeam(r.team, key)) as T | undefined;
  const setScores = h.sets.map(s => ({ for: isHome ? s.home : s.away, against: isHome ? s.away : s.home }));
  const setsFor = isHome ? h.setsHome : h.setsAway, setsAgainst = isHome ? h.setsAway : h.setsHome;
  return {
    match: m, key, name: isHome ? h.home : h.away, oppKey: teamKey(isHome ? h.away : h.home), opp: isHome ? h.away : h.home,
    isHome, setsFor, setsAgainst, won: setsFor > setsAgainst,
    pointsFor: isHome ? h.pointsHome : h.pointsAway, pointsAgainst: isHome ? h.pointsAway : h.pointsHome,
    setScores, label: h.label, date: h.date,
    mr: mrRep?.teams.find(t => sameTeam(t.team, key)), oppMr: mrRep?.teams.find(t => !sameTeam(t.team, key)),
    gs: mine('generalStatistics'), as: mine('attackStatistics'),
    byType: mine('playerAttackDirectionsByType'), playerDirs: mine('playerAttackDirections'),
    teamDirs: mine('teamAttackDirections'), serveDirs: mine('playerServeDirections'),
    rec: mine('teamReception'), dist: mine('teamDistribution'),
  };
}

export function teamMatches(ms: Match[], key: string, label?: string): TeamMatch[] {
  return ms.map(m => teamMatch(m, key)).filter((x): x is TeamMatch => !!x && (!label || x.label === label));
}

export function matchLabels(ms: Match[]): string[] { return [...new Set(ms.map(m => m.header.label).filter(Boolean))]; }

// ---------- kerncijfers ----------
export interface Kpis {
  attTot: number; attPts: number; attErr: number; attBlo: number; kill: number | null; attEff: number | null;
  recTot: number; recErr: number; recPos: number | null; recExc: number | null;
  srvTot: number; srvErr: number; srvAce: number; acePct: number | null; srvErrPct: number | null;
  blkPts: number; bp: number; bpPct: number | null;
  won: { serve: number; attack: number; block: number; oppErr: number };
}

const ratio = (a: number, b: number) => (b > 0 ? a / b : null);

export function kpisFromLine(l: MRLine, won?: Kpis['won']): Kpis {
  return {
    attTot: l.attack.tot, attPts: l.attack.pts, attErr: l.attack.err, attBlo: l.attack.blo,
    kill: ratio(l.attack.pts, l.attack.tot), attEff: ratio(l.attack.pts - l.attack.err - l.attack.blo, l.attack.tot),
    recTot: l.reception.tot, recErr: l.reception.err,
    recPos: l.reception.pos != null ? l.reception.pos / 100 : null, recExc: l.reception.exc != null ? l.reception.exc / 100 : null,
    srvTot: l.serve.tot, srvErr: l.serve.err, srvAce: l.serve.pts, acePct: ratio(l.serve.pts, l.serve.tot), srvErrPct: ratio(l.serve.err, l.serve.tot),
    blkPts: l.block.pts, bp: l.points.bp, bpPct: ratio(l.points.bp, l.serve.tot),
    won: won ?? { serve: l.serve.pts, attack: l.attack.pts, block: l.block.pts, oppErr: 0 },
  };
}

export function teamKpis(tm: TeamMatch): Kpis | null {
  if (!tm.mr) return null;
  const won = tm.mr.sets.reduce((a, s) => ({ serve: a.serve + s.pointsWon.serve, attack: a.attack + s.pointsWon.attack, block: a.block + s.pointsWon.block, oppErr: a.oppErr + s.pointsWon.oppErr }), { serve: 0, attack: 0, block: 0, oppErr: 0 });
  return kpisFromLine(tm.mr.totals, won);
}

/** Som van Match Report-lijnen (positie-% wordt gewogen naar aantal recepties). */
export function sumLines(ls: MRLine[]): MRLine {
  const z: MRLine = { points: { tot: 0, bp: 0, wl: 0 }, serve: { tot: 0, err: 0, pts: 0 }, reception: { tot: 0, err: 0, pos: null, exc: null }, attack: { tot: 0, err: 0, blo: 0, pts: 0, pct: null }, block: { pts: 0 } };
  let pos = 0, exc = 0;
  for (const l of ls) {
    z.points.tot += l.points.tot; z.points.bp += l.points.bp; z.points.wl += l.points.wl;
    z.serve.tot += l.serve.tot; z.serve.err += l.serve.err; z.serve.pts += l.serve.pts;
    z.reception.tot += l.reception.tot; z.reception.err += l.reception.err;
    pos += (l.reception.pos ?? 0) * l.reception.tot; exc += (l.reception.exc ?? 0) * l.reception.tot;
    z.attack.tot += l.attack.tot; z.attack.err += l.attack.err; z.attack.blo += l.attack.blo; z.attack.pts += l.attack.pts;
    z.block.pts += l.block.pts;
  }
  if (z.reception.tot) { z.reception.pos = pos / z.reception.tot; z.reception.exc = exc / z.reception.tot; }
  if (z.attack.tot) z.attack.pct = (100 * z.attack.pts) / z.attack.tot;
  return z;
}

export function setKpis(tm: TeamMatch): (Kpis | null)[] {
  if (!tm.mr) return [];
  return tm.mr.sets.map(s => kpisFromLine({ points: { tot: 0, bp: 0, wl: 0 }, serve: s.serve, reception: s.reception, attack: s.attack, block: s.block }, s.pointsWon));
}

// ---------- symbolen ----------
export function emptyLine(): SkillLine { return { tot: 0, c: { '=': 0, '/': 0, '-': 0, '!': 0, '+': 0, '#': 0 } }; }
export function addLine(a: SkillLine, b?: SkillLine | null): SkillLine {
  if (!b) return a;
  const c = { ...a.c }; for (const s of SYMBOLS) c[s] += b.c[s];
  return { tot: a.tot + b.tot, c };
}
/** Efficiëntie volgens Click&Scout-definities per vaardigheid. */
export function skillEff(skill: 'serve' | 'reception' | 'attack' | 'block', l: SkillLine): number | null {
  if (!l.tot) return null;
  const p = (s: Sym) => l.c[s] / l.tot;
  switch (skill) {
    case 'serve': return p('#') + p('/') + p('+') + p('!');
    case 'reception': return p('#') + p('+');
    case 'attack': return p('#') - p('/') - p('=');
    case 'block': return p('#') + p('+') - p('/') - p('=');
  }
}

// ---------- spelers ----------
export interface PlayerRef { key: string; number: number; name: string }
export interface PlayerMatchLine {
  tm: TeamMatch; number: number; name: string;
  mr?: MRPlayer; gs?: PlayerSkills; as?: PlayerAttackPhases;
}

function fullName(names: string[]): string {
  return names.sort((a, b) => b.replace(/\.\.\.$/, '').length - a.replace(/\.\.\.$/, '').length)[0] ?? '';
}

export function playerLines(tm: TeamMatch): PlayerMatchLine[] {
  const nums = new Set<number>();
  tm.mr?.players.forEach(p => nums.add(p.number));
  tm.gs?.rows.forEach(r => r.number != null && nums.add(r.number));
  tm.as?.rows.forEach(r => r.number != null && nums.add(r.number));
  return [...nums].sort((a, b) => a - b).map(n => {
    const mr = tm.mr?.players.find(p => p.number === n);
    const gs = tm.gs?.rows.find(r => r.number === n);
    const as = tm.as?.rows.find(r => r.number === n);
    return { tm, number: n, name: fullName([mr?.name, gs?.name, as?.name].filter(Boolean) as string[]), mr, gs, as };
  });
}

export function played(l: PlayerMatchLine): boolean {
  if (l.mr) return l.mr.lineup.some(c => c.played) || l.mr.attack.tot + l.mr.serve.tot + l.mr.reception.tot + l.mr.block.pts > 0;
  return true;
}

export interface PlayerSeason {
  ref: PlayerRef; lines: PlayerMatchLine[]; matchesPlayed: number;
  mr: MRLine; serve: SkillLine; reception: SkillLine; attack: SkillLine; block: SkillLine;
  phases: Partial<Record<AttackPhase, SkillLine>>;
  sets: number; setsStarted: number;
}

export function playerSeasons(tms: TeamMatch[]): PlayerSeason[] {
  const map = new Map<number, PlayerMatchLine[]>();
  for (const tm of tms) for (const l of playerLines(tm)) { if (!map.has(l.number)) map.set(l.number, []); map.get(l.number)!.push(l); }
  return [...map.entries()].map(([n, lines]) => {
    const pl = lines.filter(played);
    const phases: Partial<Record<AttackPhase, SkillLine>> = {};
    for (const l of pl) for (const [ph, v] of Object.entries(l.as?.phases ?? {})) phases[ph as AttackPhase] = addLine(phases[ph as AttackPhase] ?? emptyLine(), v?.total);
    return {
      ref: { key: `${tms[0]?.key}#${n}`, number: n, name: fullName(lines.map(l => l.name)) },
      lines, matchesPlayed: pl.length,
      mr: sumLines(pl.map(l => l.mr).filter(Boolean) as MRLine[]),
      serve: pl.reduce((a, l) => addLine(a, l.gs?.serve?.total), emptyLine()),
      reception: pl.reduce((a, l) => addLine(a, l.gs?.reception?.total), emptyLine()),
      attack: pl.reduce((a, l) => addLine(a, l.gs?.attack?.total ?? l.as?.phases.all?.total), emptyLine()),
      block: pl.reduce((a, l) => addLine(a, l.gs?.block?.total), emptyLine()),
      phases,
      sets: pl.reduce((a, l) => a + (l.mr?.lineup.filter(c => c.played).length ?? 0), 0),
      setsStarted: pl.reduce((a, l) => a + (l.mr?.lineup.filter(c => c.start != null).length ?? 0), 0),
    };
  }).sort((a, b) => a.ref.number - b.ref.number);
}

// ---------- pijlen ----------
export interface TaggedArrow extends Arrow {
  matchId: string; player?: number; playerName?: string; category: string; rotation?: string; source: 'type' | 'phase' | 'rotation' | 'serve';
}

export function arrowsOf(tms: TeamMatch[], source: TaggedArrow['source']): TaggedArrow[] {
  const out: TaggedArrow[] = [];
  for (const tm of tms) {
    const rep = source === 'type' ? tm.byType : source === 'phase' ? tm.playerDirs : source === 'rotation' ? tm.teamDirs : tm.serveDirs;
    for (const p of rep?.panels ?? []) for (const a of p.arrows) out.push({ ...a, matchId: tm.match.id, player: p.player?.number, playerName: p.player?.name, category: p.category, rotation: p.rotation, source });
  }
  return out;
}

/** Startbaan van de aanvaller (vanuit aanvaller gezien, aanvaller links op het veld): pos 4 / 3 / 2. */
export function startLane(a: Arrow): '4' | '3' | '2' { return a.y1 < 1 / 3 ? '4' : a.y1 > 2 / 3 ? '2' : '3'; }

/** Eindzone op het tegenoverliggende veld als 3x3 (diepte x baan). Buiten het veld = 'uit'. */
export function endCell(a: Arrow): { depth: 0 | 1 | 2; lane: 0 | 1 | 2 } | null {
  if (a.x2 < 0.5 || a.x2 > 1.02 || a.y2 < -0.02 || a.y2 > 1.02) return null;
  const d = (a.x2 - 0.5) / 0.5; // 0 = net, 1 = achterlijn
  const depth = d < 1 / 3 ? 0 : d < 2 / 3 ? 1 : 2;
  const lane = a.y2 < 1 / 3 ? 0 : a.y2 > 2 / 3 ? 2 : 1;
  return { depth: depth as 0 | 1 | 2, lane: lane as 0 | 1 | 2 };
}

export interface ArrowSummary { n: number; point: number; error: number; cont: number; kill: number | null; err: number | null }
export function summarize(as: Arrow[]): ArrowSummary {
  const point = as.filter(a => a.outcome === 'point').length, error = as.filter(a => a.outcome === 'error').length;
  return { n: as.length, point, error, cont: as.length - point - error, kill: ratio(point, as.length), err: ratio(error, as.length) };
}

/** Richting: 'lijn' als de bal in dezelfde baan blijft, anders 'diagonaal'. */
export function direction(a: Arrow): 'lijn' | 'diagonaal' | 'midden' {
  const dl = Math.abs(a.y2 - a.y1);
  if (dl < 0.22) return a.y1 > 1 / 3 && a.y1 < 2 / 3 ? 'midden' : 'lijn';
  return 'diagonaal';
}

// ---------- opmaak ----------
export const pctFmt = (v: number | null | undefined, digits = 0) => (v == null || !Number.isFinite(v) ? '–' : `${(v * 100).toFixed(digits)}%`);
export const numFmt = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? '–' : String(Math.round(v * 10) / 10));
export const dateFmt = (iso: string) => { const [y, m, d] = iso.split('-'); return d && m ? `${d}/${m}/${y.slice(2)}` : iso; };
export const PHASE_LABEL: Record<AttackPhase, string> = { all: 'Totaal', afterRec: 'Na receptie', afterPosRec: 'Na pos. receptie', transNeg: 'Transitie + neg. receptie', transition: 'Transitie' };
