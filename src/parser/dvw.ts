// DataVolley-scoutbestanden (.dvw, ook geëxporteerd door Click&Scout) inlezen.
// Een .dvw bevat elke balcontact als codelijn. Daaruit worden dezelfde rapporten afgeleid als uit de
// PDF's (Match Report, statistieken, richtingen, receptie, distributie) plus een rapport met elke rally.
//
// Codelijn: [ploeg *|a][rugnr 2][vaardigheid][type][evaluatie][combinatie 2][doel][startzone][eindzone][subzone]...
// Velden (;): 0 code, 4-6 coördinaten start/midden/eind, 7 tijd, 8 set, 9-10 rotatie thuis/bezoekers,
// 12 videoseconde, 14-19 posities 1-6 thuis, 20-25 bezoekers.
import { cleanTeam } from '../model/teams.ts';
import { SYMBOLS } from '../model/types.ts';
import type {
  Arrow, AttackPhase, AttackStatsData, Check, DirectionPanel, DirectionsData, DistributionData, DistributionZone,
  GeneralStatsData, LineupCell, MatchHeader, MatchReportData, MRLine, MRPlayer, MRSetRow, MRTeam, ParsedReport,
  PerSet, PlayerAttackPhases, PlayerSkills, RalliesData, Rally, RallyAct, ReceptionData, ReceptionLane, ReceptionZone,
  SkillLine, Sym, Timeout,
} from '../model/types.ts';

type Side = 'home' | 'away';
const sideOf = (c: string): Side => (c === '*' ? 'home' : 'away');

interface Player { number: number; name: string; short: string; role: 'L' | 'C' | null; setsPos: (string | null)[] }
interface Action {
  side: Side; number: number | null; skill: string; type: string; ev: Sym;
  start: number | null; end: number | null; sub: string | null;
  c1: number | null; c3: number | null;
  time: string | null; set: number; homeRot: number | null; awayRot: number | null; video: number | null;
  rally: number; combo: string | null;
}

/** Tekst van een .dvw: UTF-8 als dat geldig is, anders Windows-1252 (oudere DataVolley-bestanden). */
export function decodeDvw(data: Uint8Array): string {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(data); } catch { return new TextDecoder('windows-1252').decode(data); }
}

function sections(text: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  let cur = '';
  for (const raw of text.split(/\r?\n/)) {
    const m = raw.match(/^\[3([A-Z-]+)\]/);
    if (m) { cur = m[1]; out.set(cur, []); continue; }
    if (cur && raw.trim()) out.get(cur)!.push(raw);
  }
  return out;
}

const int = (s: string | undefined) => { const n = parseInt(s ?? '', 10); return Number.isFinite(n) ? n : null; };
const toTime = (s: string | undefined) => (s && /^\d{1,2}[.:]\d{2}[.:]\d{2}$/.test(s) ? s.replace(/\./g, ':').padStart(8, '0') : null);

function parsePlayers(lines: string[]): Player[] {
  return lines.map(l => {
    const f = l.split(';');
    const last = (f[9] ?? '').trim(), first = (f[10] ?? '').trim();
    const role = (f[12] ?? '').trim().toUpperCase();
    const number = int(f[1]) ?? 0;
    return {
      number,
      name: [last, first].filter(Boolean).join(' ') || `Speler ${number}`,
      short: last || first || `Speler ${number}`,
      role: role === 'L' ? 'L' : role === 'C' ? 'C' : null,
      setsPos: [3, 4, 5, 6, 7].map(i => { const v = (f[i] ?? '').trim(); return v === '' ? null : v; }),
    };
  });
}

// ---------- coördinaten ----------
// DataVolley-raster: 100 kolommen (breedte) x 101 rijen (lengte), net op rij 50.
// Wij gebruiken: aanvaller links, net bij x = 0.5, y = 0 boven (= kant van positie 4).
function coord(s: string | undefined): { x: number; y: number } | null {
  if (!s || !/^\d{4}$/.test(s.trim())) return null;
  const i = parseInt(s, 10), row = Math.floor(i / 100), col = i % 100;
  return { x: (row * 0.07 - 0.5) / 6, y: (col * 0.04 - 0.5) / 3 };
}
// zonemiddens vanuit de eigen kant (aanvaller/serveerder) en vanuit de kant van de tegenstander
const OWN: Record<number, [number, number]> = { 4: [0.42, 0.17], 3: [0.42, 0.5], 2: [0.42, 0.83], 7: [0.25, 0.17], 8: [0.25, 0.5], 9: [0.25, 0.83], 5: [0.08, 0.17], 6: [0.08, 0.5], 1: [0.08, 0.83] };
const OPP: Record<number, [number, number]> = { 4: [0.58, 0.83], 3: [0.58, 0.5], 2: [0.58, 0.17], 7: [0.75, 0.83], 8: [0.75, 0.5], 9: [0.75, 0.17], 5: [0.92, 0.83], 6: [0.92, 0.5], 1: [0.92, 0.17] };
const SUB: Record<string, [number, number]> = { A: [-0.05, 0.05], B: [-0.05, -0.05], C: [0.05, -0.05], D: [0.05, 0.05] };

function arrowOf(a: Action, f: string[], isServe: boolean): Arrow | null {
  const outcome: Arrow['outcome'] = a.ev === '#' ? 'point' : a.ev === '=' || (!isServe && a.ev === '/') ? 'error' : 'continue';
  let s = coord(f[4]), e = coord(f[6]);
  if (s && e) {
    if (s.x > 0.5) { s = { x: 1 - s.x, y: 1 - s.y }; e = { x: 1 - e.x, y: 1 - e.y }; }
    return { x1: s.x, y1: s.y, x2: e.x, y2: e.y, outcome };
  }
  if (a.end == null || !OPP[a.end]) return null;
  const st = isServe
    ? [-0.02, a.start === 1 ? 0.83 : a.start === 6 ? 0.5 : a.start === 5 ? 0.17 : a.start === 7 ? 0.33 : a.start === 9 ? 0.67 : 0.5] as [number, number]
    : OWN[a.start ?? 3] ?? OWN[3];
  const [ex, ey] = OPP[a.end], [dx, dy] = a.sub && SUB[a.sub] ? SUB[a.sub] : [0, 0];
  return { x1: st[0], y1: st[1], x2: ex + dx, y2: ey + dy, outcome };
}

// ---------- tellen ----------
const zeroLine = (): SkillLine => ({ tot: 0, c: { '=': 0, '/': 0, '-': 0, '!': 0, '+': 0, '#': 0 }, pct: null, eff: null });
function finish(l: SkillLine, skill: 'serve' | 'reception' | 'attack' | 'block'): SkillLine {
  if (!l.tot) return l;
  const p = (s: Sym) => l.c[s] / l.tot;
  const eff = skill === 'serve' ? p('#') + p('/') + p('+') + p('!') : skill === 'reception' ? p('#') + p('+') : skill === 'attack' ? p('#') - p('/') - p('=') : p('#') + p('+') - p('/') - p('=');
  return { ...l, pct: Math.round(100 * p('#')), eff: Math.round(100 * eff) };
}
const SKILL_OF: Record<string, 'serve' | 'reception' | 'attack' | 'block'> = { S: 'serve', R: 'reception', A: 'attack', B: 'block' };

/** Telt acties per (sleutel, set) op tot PerSet-lijnen. */
function perSet(actions: Action[], nSets: number, skill: 'serve' | 'reception' | 'attack' | 'block'): PerSet<SkillLine> | undefined {
  if (!actions.length) return undefined;
  const total = zeroLine(), sets = Array.from({ length: nSets }, () => zeroLine());
  for (const a of actions) { total.tot++; total.c[a.ev]++; const s = sets[a.set - 1]; if (s) { s.tot++; s.c[a.ev]++; } }
  return { total: finish(total, skill), sets: sets.map(s => (s.tot ? finish(s, skill) : null)) };
}

const ATTACK_TYPE: Record<string, string> = { H: 'High', Q: 'Quick', T: 'Tense', U: 'Super', M: 'Quick', N: 'Tense', O: 'High' };
const SERVE_TYPE: Record<string, string> = { Q: 'Jump', M: 'Jump-Float', H: 'Float', T: 'Jump', O: 'Float', N: 'Float', U: 'Jump' };
const LANE: Record<number, ReceptionLane['lane']> = { 4: 'L', 7: 'L', 5: 'L', 3: 'M', 8: 'M', 6: 'M', 2: 'R', 9: 'R', 1: 'R' };
const ATT_ZONE: Record<number, string> = { 4: '4', 3: '3', 2: '2', 5: '5', 7: '5', 6: '6', 8: '6', 1: '1', 9: '1' };

export function parseDvw(text: string, fileName?: string): ParsedReport[] {
  const sec = sections(text);
  const checks: Check[] = [];
  if (!sec.has('SCOUT')) throw new Error('Geen DataVolley-scoutbestand (sectie [3SCOUT] ontbreekt)');

  // ---- kop ----
  const mf = (sec.get('MATCH')?.[0] ?? '').split(';');
  const [d, mo, y] = (mf[0] ?? '').split(/[/.-]/);
  const date = y && mo && d ? `${y.length === 2 ? '20' + y : y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}` : '';
  const teams = (sec.get('TEAMS') ?? []).map(l => l.split(';'));
  const homeName = cleanTeam(teams[0]?.[1] ?? 'Thuis'), awayName = cleanTeam(teams[1]?.[1] ?? 'Bezoekers');
  const more = (sec.get('MORE')?.[0] ?? '').split(';');
  const label = /res|voor/i.test(fileName ?? '') ? 'Reservenmatch' : /hoofd/i.test(fileName ?? '') ? 'Hoofdmatch' : (mf[4] || mf[3] || '').trim();
  const players = { home: parsePlayers(sec.get('PLAYERS-H') ?? []), away: parsePlayers(sec.get('PLAYERS-V') ?? []) };
  const pName = (side: Side, n: number | null) => players[side].find(p => p.number === n);

  // ---- scoutlijnen ----
  const actions: Action[] = [];
  const rallies: Rally[] = [];
  const timeouts: Timeout[] = [];
  const raw: { a: Action; f: string[] }[] = [];
  let rallyIdx = 0, rallyStart: string | null = null, rallyVideo: number | null = null, home = 0, away = 0, lastSet = 1;
  let cur: Action[] = [];
  let curFront: Rally['front'];
  const fieldsOf = new Map<Action, string[]>();
  let firstTime: string | null = null;
  for (const line of sec.get('SCOUT') ?? []) {
    const f = line.split(';');
    const code = f[0] ?? '';
    const set = int(f[8]) ?? lastSet;
    if (set !== lastSet) { home = 0; away = 0; lastSet = set; }
    const time = toTime(f[7]);
    if (time && !firstTime) firstTime = time;
    const pm = code.match(/^([*a])p(\d+):(\d+)/);
    if (pm) {
      const nh = Number(pm[2]), na = Number(pm[3]);
      const winner: Side = nh > home ? 'home' : na > away ? 'away' : sideOf(pm[1]);
      home = nh; away = na;
      const skills = cur.filter(a => a.skill !== '$');
      const serve = skills.find(a => a.skill === 'S');
      // Eerst een eigen puntactie (#) van de winnaar: na een kill via het blok noteert DataVolley nog
      // een blokfout (B=) van de tegenstander, die mag het punt niet tot "fout tegenstander" maken.
      const rev = [...skills].reverse();
      const scored = rev.find(a => a.side === winner && a.ev === '#' && (a.skill === 'S' || a.skill === 'A' || a.skill === 'B'));
      const fault = rev.find(a => a.side !== winner && (a.ev === '=' || (a.skill === 'A' && a.ev === '/')));
      const last = scored ?? fault ?? rev[0];
      let how: Rally['how'] = 'oppErr';
      if (scored) how = scored.skill === 'S' ? 'serve' : scored.skill === 'A' ? 'attack' : 'block';
      else if (fault && fault.skill === 'A' && fault.ev === '/') how = 'block';
      const homeRot = int(f[9]), awayRot = int(f[10]);
      rallies.push({
        set, home: nh, away: na, winner, server: serve ? serve.side : null,
        homeRot: cur[0]?.homeRot ?? homeRot, awayRot: cur[0]?.awayRot ?? awayRot,
        start: rallyStart ?? time, end: time, video: rallyVideo ?? int(f[12]),
        how, player: last?.number ?? null, playerTeam: last?.side ?? null, skill: last?.skill ?? null,
        contacts: skills.length,
        acts: skills.map(a => {
          const o: RallyAct = { t: a.side, n: a.number, k: a.skill, e: a.ev, z: a.start, ty: a.type, ze: a.end, c: a.combo };
          if (a.skill === 'A' || a.skill === 'S') { const ar = arrowOf(a, fieldsOf.get(a) ?? [], a.skill === 'S'); if (ar) { const q = (v: number) => Math.round(v * 1000) / 1000; o.x = q(ar.x2); o.y = q(ar.y2); o.sx = q(ar.x1); o.sy = q(ar.y1); } }
          return o;
        }),
        front: curFront,
      });
      rallyIdx++; cur = []; curFront = undefined; rallyStart = null; rallyVideo = null;
      continue;
    }
    const tm = code.match(/^([*a])T/);
    if (tm) { timeouts.push({ set, team: sideOf(tm[1]), home, away }); continue; }
    const m = code.match(/^([*a])(\d\d|\$\$)([SREABDF])(.)?(.)?(..)?(.)?(.)?(.)?(.)?/);
    if (!m) continue;
    const ev = (SYMBOLS as readonly string[]).includes(m[5] ?? '') ? (m[5] as Sym) : null;
    if (!ev) continue;
    const a: Action = {
      side: sideOf(m[1]), number: m[2] === '$$' ? null : Number(m[2]), skill: m[3], type: m[4] ?? '~', ev,
      start: int(m[8]), end: int(m[9]), sub: m[10] && /[A-D]/.test(m[10]) ? m[10] : null,
      c1: null, c3: null, time, set, homeRot: int(f[9]), awayRot: int(f[10]), video: int(f[12]), rally: rallyIdx, combo: m[6] && m[6] !== '~~' && /\w/.test(m[6]) ? m[6] : null,
    };
    fieldsOf.set(a, f);
    if (!rallyStart) {
      rallyStart = time; rallyVideo = a.video;
      const pos = (i: number) => int(f[i]);
      if (pos(15) != null) curFront = { home: [pos(17), pos(16), pos(15)], away: [pos(23), pos(22), pos(21)] };
    }
    cur.push(a); actions.push(a); raw.push({ a, f });
  }
  const nSets = Math.max(1, ...rallies.map(r => r.set));

  // ---- sets en controles ----
  const setLines = (sec.get('SET') ?? []).map(l => l.split(';'));
  const sets = Array.from({ length: nSets }, (_, i) => {
    const rs = rallies.filter(r => r.set === i + 1), lastR = rs[rs.length - 1];
    const sl = setLines[i] ?? [];
    const fin = (sl[4] ?? '').match(/(\d+)-(\d+)/);
    const h = lastR?.home ?? (fin ? Number(fin[1]) : 0), aw = lastR?.away ?? (fin ? Number(fin[2]) : 0);
    if (fin) checks.push({ ok: Number(fin[1]) === h && Number(fin[2]) === aw, msg: `set ${i + 1}: stand uit de rally's (${h}-${aw}) = setscore (${fin[1]}-${fin[2]})` });
    const mins = int(sl[5]);
    const partials = [1, 2, 3].map(k => (sl[k] ?? '').trim()).filter(Boolean);
    const dur = mins != null ? `${Math.floor(mins / 60)}.${String(mins % 60).padStart(2, '0')}` : (rs[0]?.start && lastR?.end ? minutesBetween(rs[0].start, lastR.end) : null);
    return { home: h, away: aw, duration: dur, partials };
  });
  const setsHome = sets.filter(s => s.home > s.away).length, setsAway = sets.filter(s => s.away > s.home).length;
  const header: MatchHeader = {
    home: homeName, away: awayName, setsHome, setsAway, sets,
    pointsHome: sets.reduce((a, s) => a + s.home, 0), pointsAway: sets.reduce((a, s) => a + s.away, 0),
    date, time: (toTime(mf[1]) ?? firstTime ?? '').slice(0, 5), label, city: (more[4] ?? '').trim(),
  };
  checks.push({ ok: rallies.length > 0, msg: `${rallies.length} rally's, ${actions.length} acties` });

  // ---- fases: eerste aanval na eigen receptie ----
  const phaseOf = new Map<Action, { afterRec: boolean; pos: boolean }>();
  {
    let rec: Action | null = null, done = false, r = -1;
    for (const a of actions) {
      if (a.rally !== r) { r = a.rally; rec = null; done = false; }
      if (a.skill === 'R') { rec = a; done = false; continue; }
      if (a.skill === 'A') {
        const first = !!rec && !done && rec.side === a.side;
        phaseOf.set(a, { afterRec: first, pos: first && (rec!.ev === '#' || rec!.ev === '+') });
        done = true;
      } else if (rec && a.side !== rec.side && a.skill !== 'B') done = true;
    }
  }
  const rotOf = (a: Action) => (a.side === 'home' ? a.homeRot : a.awayRot);
  const base = { header, checks: [] as Check[], fileName, source: 'dvw' as const };
  const out: ParsedReport[] = [];

  // ---- Match Report ----
  const mrLine = (as: Action[], won: Rally[], side: Side, player?: number): MRLine => {
    const n = (sk: string, ev?: Sym | Sym[]) => as.filter(a => a.skill === sk && (!ev || (Array.isArray(ev) ? ev.includes(a.ev) : a.ev === ev))).length;
    const rTot = n('R');
    const pts = n('S', '#') + n('A', '#') + n('B', '#');
    const errs = n('S', '=') + n('R', '=') + n('A', '=') + n('A', '/') + n('B', '=') + n('E', '=') + n('D', '=');
    const bp = player == null
      ? won.filter(r => r.server === side).length
      : won.filter(r => r.server === side && rallyServer(r) === player).length;
    return {
      points: { tot: pts, bp, wl: pts - errs },
      serve: { tot: n('S'), err: n('S', '='), pts: n('S', '#') },
      reception: { tot: rTot, err: n('R', '='), pos: rTot ? Math.round((100 * n('R', ['#', '+'])) / rTot) : null, exc: rTot ? Math.round((100 * n('R', '#')) / rTot) : null },
      attack: { tot: n('A'), err: n('A', '='), blo: n('A', '/'), pts: n('A', '#'), pct: n('A') ? Math.round((100 * n('A', '#')) / n('A')) : null },
      block: { pts: n('B', '#') },
    };
  };
  const serverOfRally = new Map<number, number | null>();
  actions.forEach(a => { if (a.skill === 'S' && !serverOfRally.has(a.rally)) serverOfRally.set(a.rally, a.number); });
  const rallyServer = (r: Rally) => serverOfRally.get(rallies.indexOf(r)) ?? null;

  const mrTeams: MRTeam[] = (['home', 'away'] as Side[]).map(side => {
    const mine = actions.filter(a => a.side === side);
    const won = rallies.filter(r => r.winner === side);
    const ps: MRPlayer[] = players[side].map(p => {
      const as = mine.filter(a => a.number === p.number);
      const lineup: LineupCell[] = Array.from({ length: nSets }, (_, i) => {
        const v = p.setsPos[i];
        const start = v && /^\d$/.test(v) ? Number(v) : null;
        const firstR = rallies.find(r => r.set === i + 1);
        const rot = firstR ? (side === 'home' ? firstR.homeRot : firstR.awayRot) : null;
        return { start, setter: start != null && rot === start, sub: v === '*', played: v != null || as.some(a => a.set === i + 1) };
      });
      return { ...mrLine(as, won, side, p.number), number: p.number, name: p.name, role: p.role, lineup };
    }).filter(p => p.lineup.some(c => c.played));
    const setsRows: MRSetRow[] = Array.from({ length: nSets }, (_, i) => {
      const l = mrLine(mine.filter(a => a.set === i + 1), won.filter(r => r.set === i + 1), side);
      const w = won.filter(r => r.set === i + 1);
      const { points: _p, ...rest } = l;
      return { ...rest, pointsWon: { serve: w.filter(r => r.how === 'serve').length, attack: w.filter(r => r.how === 'attack').length, block: w.filter(r => r.how === 'block').length, oppErr: w.filter(r => r.how === 'oppErr').length } };
    });
    return { team: side === 'home' ? homeName : awayName, players: ps, totals: mrLine(mine, won, side), sets: setsRows };
  });
  out.push({ ...base, checks, type: 'matchReport', team: null, teams: mrTeams } as MatchReportData);

  // ---- per ploeg ----
  for (const side of ['home', 'away'] as Side[]) {
    const team = side === 'home' ? homeName : awayName;
    const mine = actions.filter(a => a.side === side);
    const tb = { ...base, team };
    const roster = [...new Set(mine.map(a => a.number))];
    const label = (n: number | null) => (n == null ? '(niet toegewezen)' : pName(side, n)?.short ?? `Speler ${n}`);

    // Algemene statistieken
    const gsRow = (as: Action[], number: number | null, name: string): PlayerSkills => {
      const r: PlayerSkills = { number, name };
      for (const sk of ['S', 'R', 'A', 'B']) { const ps = perSet(as.filter(a => a.skill === sk), nSets, SKILL_OF[sk]); if (ps) r[SKILL_OF[sk]] = ps; }
      return r;
    };
    const gsRows = [gsRow(mine, null, 'Team'), ...roster.map(n => gsRow(mine.filter(a => a.number === n), n, label(n)))];
    out.push({ ...tb, type: 'generalStatistics', rows: gsRows } as GeneralStatsData);

    // Aanval per fase
    const att = mine.filter(a => a.skill === 'A');
    const phaseRow = (as: Action[], number: number | null, name: string): PlayerAttackPhases => {
      const sel: Record<AttackPhase, (a: Action) => boolean> = {
        all: () => true, afterRec: a => !!phaseOf.get(a)?.afterRec, afterPosRec: a => !!phaseOf.get(a)?.pos,
        transNeg: a => !phaseOf.get(a)?.pos, transition: a => !phaseOf.get(a)?.afterRec,
      };
      const phases: PlayerAttackPhases['phases'] = {};
      for (const ph of Object.keys(sel) as AttackPhase[]) { const ps = perSet(as.filter(sel[ph]), nSets, 'attack'); if (ps) phases[ph] = ps; }
      return { number, name, phases };
    };
    out.push({ ...tb, type: 'attackStatistics', rows: [phaseRow(att, null, 'Team'), ...[...new Set(att.map(a => a.number))].map(n => phaseRow(att.filter(a => a.number === n), n, label(n)))] } as AttackStatsData);

    // Richtingen
    const rawMine = raw.filter(x => x.a.side === side);
    const attRaw = rawMine.filter(x => x.a.skill === 'A');
    const mkPanels = (items: typeof raw, key: (a: Action) => { player?: number | null; rotation?: string; category: string } | null, isServe = false): DirectionPanel[] => {
      const map = new Map<string, DirectionPanel>();
      for (const { a, f } of items) {
        const k = key(a); if (!k) continue;
        const arrow = arrowOf(a, f, isServe); if (!arrow) continue;
        const id = `${k.player ?? ''}|${k.rotation ?? ''}|${k.category}`;
        if (!map.has(id)) map.set(id, { player: k.player != null ? { number: k.player, name: label(k.player) } : undefined, rotation: k.rotation, category: k.category, arrows: [] });
        map.get(id)!.arrows.push(arrow);
      }
      return [...map.values()];
    };
    const ph = (a: Action) => (phaseOf.get(a)?.pos ? 'afterPosRec' : 'transNeg');
    out.push({ ...tb, type: 'playerAttackDirections', panels: mkPanels(attRaw, a => (a.number == null ? null : { player: a.number, category: ph(a) })) } as DirectionsData);
    out.push({ ...tb, type: 'playerAttackDirectionsByType', panels: mkPanels(attRaw, a => (a.number == null ? null : { player: a.number, category: ATTACK_TYPE[a.type] ?? 'High' })) } as DirectionsData);
    out.push({ ...tb, type: 'teamAttackDirections', panels: mkPanels(attRaw, a => (rotOf(a) ? { rotation: `S${rotOf(a)}`, category: ph(a) } : null)) } as DirectionsData);
    out.push({ ...tb, type: 'playerServeDirections', panels: mkPanels(rawMine.filter(x => x.a.skill === 'S'), a => (a.number == null ? null : { player: a.number, category: SERVE_TYPE[a.type] ?? 'Float' }), true) } as DirectionsData);

    // Receptie per rotatie en zone, per ontvanger per baan
    const recs = mine.filter(a => a.skill === 'R');
    const zoneStats = (as: Action[]): ReceptionZone[] => {
      const byZ = new Map<number, Action[]>();
      for (const a of as) if (a.end != null) { if (!byZ.has(a.end)) byZ.set(a.end, []); byZ.get(a.end)!.push(a); }
      return [...byZ.entries()].map(([z, xs]) => ({ zone: String(z), tot: xs.length, err: xs.filter(a => a.ev === '=').length, pos: Math.round((100 * xs.filter(a => a.ev === '#' || a.ev === '+').length) / xs.length) }));
    };
    const rotations = [1, 6, 5, 4, 3, 2].map(r => ({ rotation: `S${r}`, zones: zoneStats(recs.filter(a => rotOf(a) === r)) })).filter(r => r.zones.length);
    const recPlayers = [...new Set(recs.map(a => a.number))].filter((n): n is number => n != null).map(n => {
      const xs = recs.filter(a => a.number === n);
      const lanes: ReceptionLane[] = (['L', 'M', 'R'] as const).map(l => {
        const ys = xs.filter(a => a.end != null && LANE[a.end] === l);
        return { lane: l, pos: ys.length ? Math.round((100 * ys.filter(a => a.ev === '#' || a.ev === '+').length) / ys.length) : null, err: ys.filter(a => a.ev === '=').length };
      });
      return { name: label(n), number: n, lanes };
    });
    if (recs.length) out.push({ ...tb, type: 'teamReception', rotations, players: recPlayers } as ReceptionData);

    // Distributie: aanvallen na positieve receptie per zone, rotatie en set
    const posAtt = att.filter(a => phaseOf.get(a)?.pos && a.start != null);
    const distZones = (as: Action[]): DistributionZone[] => {
      const byZ = new Map<string, Action[]>();
      for (const a of as) { const z = ATT_ZONE[a.start!]; if (!z) continue; if (!byZ.has(z)) byZ.set(z, []); byZ.get(z)!.push(a); }
      return [...byZ.entries()].map(([zone, xs]) => {
        const k = xs.filter(a => a.ev === '#').length, e = xs.filter(a => a.ev === '=' || a.ev === '/').length;
        return { zone, tot: xs.length, eff: Math.round((100 * (k - e)) / xs.length), kill: Math.round((100 * k) / xs.length) };
      });
    };
    const panels: DistributionData['panels'] = [];
    for (const scope of ['Match', ...Array.from({ length: nSets }, (_, i) => `Set ${i + 1}`)]) {
      const inScope = scope === 'Match' ? posAtt : posAtt.filter(a => `Set ${a.set}` === scope);
      for (const r of [1, 6, 5, 4, 3, 2]) { const zones = distZones(inScope.filter(a => rotOf(a) === r)); if (zones.length) panels.push({ scope, rotation: `S${r}`, zones }); }
    }
    if (posAtt.length) out.push({ ...tb, type: 'teamDistribution', panels } as DistributionData);
  }

  out.push({ ...base, checks: [], type: 'rallies', team: null, rallies, timeouts,
    names: { home: Object.fromEntries(players.home.map(p => [p.number, p.short])), away: Object.fromEntries(players.away.map(p => [p.number, p.short])) } } as RalliesData);
  return out;
}

function minutesBetween(a: string, b: string): string | null {
  const s = (t: string) => { const [h, m, x] = t.split(':').map(Number); return h * 3600 + m * 60 + (x || 0); };
  let d = s(b) - s(a); if (d < 0) d += 86400;
  const mins = Math.round(d / 60);
  return `${Math.floor(mins / 60)}.${String(mins % 60).padStart(2, '0')}`;
}
