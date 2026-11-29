// Zet gepositioneerde tekst-items om naar gestructureerde rapportdata.
import type { PageContent, PdfContent, TextItem } from './pdf.ts';
import {
  SYMBOLS, type AttackPhase, type AttackStatsData, type Check, type GeneralStatsData, type MatchHeader,
  type MatchReportData, type MRLine, type MRSetRow, type MRTeam, type ParsedReport,
  type PerSet, type PlayerAttackPhases, type PlayerSkills, type ReportType, type SkillLine, type Sym,
} from '../model/types.ts';
import { parseDirections, parseReception, parseDistribution } from './graphics.ts';
import { cleanTeam, teamKey, sameTeam } from '../model/teams.ts';
export { cleanTeam, teamKey };

// ---------- helpers ----------
export type Line = TextItem[];

export function groupLines(items: TextItem[], tol = 3): Line[] {
  const sorted = [...items].sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: Line[] = [];
  for (const it of sorted) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last[0].y - it.y) < tol) last.push(it); else lines.push([it]);
  }
  for (const l of lines) l.sort((a, b) => a.x - b.x);
  return lines;
}

/** Getal uit een cel: '.', '' => 0; '+7' => 7; '42%' => 42; '(47%)' => 47. */
export function num(t: string | undefined | null): number {
  if (!t) return 0;
  const s = t.replace(/[()%\s]/g, '').replace(/^\+/, '');
  if (s === '' || s === '.' || s === '-') return 0;
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) ? n : NaN;
}
export function pct(t: string | undefined | null): number | null {
  if (!t || t === '.' || t.trim() === '') return null;
  const n = num(t);
  return Number.isFinite(n) ? n : null;
}

/** Wijs items toe aan kolommen (dichtstbijzijnde kolom-x binnen tolerantie). */
function byColumns(items: TextItem[], cols: number[], tol = 6): (string | undefined)[] {
  const out: (string | undefined)[] = new Array(cols.length).fill(undefined);
  for (const it of items) {
    let best = -1, bd = tol;
    cols.forEach((c, i) => { const d = Math.abs(c - it.x); if (d < bd) { bd = d; best = i; } });
    if (best >= 0) out[best] = it.text;
  }
  return out;
}

function toIsoDate(d: string): string {
  const m = d.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : d;
}

// ---------- rapporttype ----------
const TITLES: [RegExp, ReportType][] = [
  [/^Player Attack Directions by type$/i, 'playerAttackDirectionsByType'],
  [/^Player Attack Directions$/i, 'playerAttackDirections'],
  [/^Player Serve Directions$/i, 'playerServeDirections'],
  [/^Team Attack Directions$/i, 'teamAttackDirections'],
  [/^Team Distribution$/i, 'teamDistribution'],
  [/^Team Reception$/i, 'teamReception'],
  [/^Attack Statistics$/i, 'attackStatistics'],
  [/^General Statistics$/i, 'generalStatistics'],
  [/^Match Report$/i, 'matchReport'],
  // Nederlandstalige export
  [/^Aanvalsrichtingen speler per type$/i, 'playerAttackDirectionsByType'],
  [/^Aanvalsrichtingen speler$/i, 'playerAttackDirections'],
  [/^Speler opslag ?richting(en)?$/i, 'playerServeDirections'],
  [/^Aanvalsrichtingen Team$/i, 'teamAttackDirections'],
  [/^Team ?(Distributie|Verdeling)$/i, 'teamDistribution'],
  [/^Team ?Receptie$/i, 'teamReception'],
  [/^Aanvalsstatistieken$/i, 'attackStatistics'],
  [/^Algemene Statistieken$/i, 'generalStatistics'],
  [/^Wedstrijd ?Rapport$/i, 'matchReport'],
];

export function detectType(page: PageContent): ReportType | null {
  for (const t of page.texts) {
    if (t.y > 140) continue;
    const s = t.text.replace(/\s+/g, ' ').trim();
    for (const [re, type] of TITLES) if (re.test(s)) return type;
  }
  // fallback: titels met wegvallende spaties
  for (const t of page.texts) {
    if (t.y > 140) continue;
    const s = t.text.replace(/\s+/g, '').toLowerCase();
    for (const [re, type] of TITLES) if (re.source.replace(/[\^$\\i]/g, '').replace(/\s+/g, '').toLowerCase() === s) return type;
  }
  return null;
}

// ---------- kop (statistiek-rapporten) ----------
function parseStatsHeader(page: PageContent): MatchHeader {
  const top = page.texts.filter(t => t.y < 95 && t.x > 200);
  const lines = groupLines(top, 6).filter(l => l.length >= 3);
  const parse = (l: Line) => {
    const name = l.find(i => i.x < 260)?.text ?? '';
    const setsWon = num(l.find(i => i.x > 295 && i.x < 320)?.text);
    const scores = l.filter(i => i.x >= 320 && i.x < 405).map(i => num(i.text));
    const total = num(l.find(i => i.x >= 405 && i.x < 450)?.text);
    const dt = l.find(i => i.x >= 450 && i.x < 540)?.text ?? '';
    const lab = l.filter(i => i.x >= 540).map(i => i.text).join(' ');
    return { name, setsWon, scores, total, dt, lab };
  };
  const a = parse(lines[0] ?? []), b = parse(lines[1] ?? []);
  const n = Math.max(a.scores.length, b.scores.length);
  return {
    home: cleanTeam(a.name), away: cleanTeam(b.name),
    setsHome: a.setsWon, setsAway: b.setsWon,
    sets: Array.from({ length: n }, (_, i) => ({ home: a.scores[i] ?? 0, away: b.scores[i] ?? 0 })),
    pointsHome: a.total, pointsAway: b.total,
    date: toIsoDate(a.dt), time: b.dt, label: a.lab, city: b.lab,
  };
}

/** Ploeg waarover een statistiek-rapport gaat: grote titel onder de kop. */
function subjectTeam(page: PageContent): string | null {
  const cands = page.texts.filter(t => t.y > 85 && t.y < 125 && t.ih >= 60);
  if (cands.length) return cleanTeam(cands[0].text);
  const alt = page.texts.filter(t => t.y > 85 && t.y < 125 && t.text.length > 3).sort((a, b) => a.y - b.y);
  return alt.length ? cleanTeam(alt[0].text) : null;
}

// ---------- Match Report ----------
const MR = { ptsTot: 217, bp: 238, wl: 258, sTot: 283, sErr: 303, sPts: 323, rTot: 352, rErr: 369, rPos: 389, rExc: 419, aTot: 454, aErr: 474, aBlo: 491, aPts: 507, aPct: 524, bk: 569, setServ: 196 };
const MR_COLS = [MR.ptsTot, MR.bp, MR.wl, MR.sTot, MR.sErr, MR.sPts, MR.rTot, MR.rErr, MR.rPos, MR.rExc, MR.aTot, MR.aErr, MR.aBlo, MR.aPts, MR.aPct, MR.bk];

function mrLine(items: TextItem[]): MRLine {
  const v = byColumns(items.filter(i => i.x > 210), MR_COLS);
  return {
    points: { tot: num(v[0]), bp: num(v[1]), wl: num(v[2]) },
    serve: { tot: num(v[3]), err: num(v[4]), pts: num(v[5]) },
    reception: { tot: num(v[6]), err: num(v[7]), pos: pct(v[8]), exc: pct(v[9]) },
    attack: { tot: num(v[10]), err: num(v[11]), blo: num(v[12]), pts: num(v[13]), pct: pct(v[14]) },
    block: { pts: num(v[15]) },
  };
}

function parseMatchReport(page: PageContent): Omit<MatchReportData, 'checks'> & { checks: Check[] } {
  const texts = page.texts;
  const lines = groupLines(texts.filter(t => !(t.x > 138 && t.x < 205 && (t.ih === 32 || t.ih === 12))), 3);
  // kop
  const hdr = lines.filter(l => l[0].x > 370 && l[0].x < 390 && l.some(i => i.x > 560) && l[0].y < 140);
  const kv = (...ks: string[]) => lines.find(l => ks.includes(l[0].text) && l[0].x < 30 && l[0].y < 200)?.find(i => i.x > 50)?.text ?? '';
  const setRows = lines
    .filter(l => l[0].y < 200 && l.some(i => i.x > 372 && i.x < 385 && /^\d$/.test(i.text)))
    .map(l => l.filter(i => i.x > 370));
  const label = texts.find(t => t.y < 60 && t.x > 190 && t.x < 260)?.text ?? '';
  const sets = setRows.map(l => {
    const sc = l.find(i => i.x > 550)?.text ?? '0-0';
    const [h, a] = sc.split('-').map(Number);
    return { home: h || 0, away: a || 0, duration: l.find(i => i.x > 395 && i.x < 430)?.text ?? null, partials: l.filter(i => i.x > 430 && i.x < 550).map(i => i.text) };
  });
  // totaalregel: score 'xx-yy' rechts, zonder setnummer (staat soms op dezelfde regel als 'Referees')
  const totalRow = lines.find(l => l[0].y < 200 && l.some(i => i.x > 550 && /^\d+-\d+$/.test(i.text)) && !l.some(i => i.x > 372 && i.x < 385 && /^\d$/.test(i.text)));
  const [ph, pa] = (totalRow?.find(i => i.x > 550)?.text ?? '0-0').split('-').map(Number);
  const header: MatchHeader = {
    home: cleanTeam(hdr[0]?.[0]?.text ?? ''), away: cleanTeam(hdr[1]?.[0]?.text ?? ''),
    setsHome: num(hdr[0]?.find(i => i.x > 560)?.text), setsAway: num(hdr[1]?.find(i => i.x > 560)?.text),
    sets, pointsHome: ph || 0, pointsAway: pa || 0,
    date: toIsoDate(kv('Date', 'Datum')), time: kv('Time', 'Tijd'), label, city: kv('City', 'Plaats'),
  };

  // ploegtabellen: regel met teamnaam op x≈27 net boven een 'Tot'-kopregel
  const teams: MRTeam[] = [];
  const checks: Check[] = [];
  const teamStarts = lines.map((l, i) => ({ l, i })).filter(({ l, i }) => l.length === 1 && l[0].x > 22 && l[0].x < 35 && l[0].text.length > 2 && (lines[i + 1] ?? []).some(x => x.text === 'Tot'));
  teamStarts.forEach(({ l, i }, ti) => {
    const end = ti + 1 < teamStarts.length ? teamStarts[ti + 1].i : lines.length;
    const block = lines.slice(i + 1, end);
    const team: MRTeam = { team: cleanTeam(l[0].text), players: [], totals: mrLine([]), sets: [] };
    const yTop = l[0].y, yBottom = end < lines.length ? lines[end][0].y : page.height;
    for (const row of block) {
      const first = row[0];
      if (first.x < 25 && /^\d+$/.test(first.text) && row.some(i => i.x > 40 && i.x < 60)) {
        const roleItem = row.find(i => i.x > 28 && i.x < 40 && /^[LC]$/.test(i.text));
        const nameItem = row.find(i => i.x > 40 && i.x < 60);
        team.players.push({ number: Number(first.text), name: nameItem?.text ?? '', role: (roleItem?.text as 'L' | 'C') ?? null, lineup: [], ...mrLine(row) });
      } else if (/^Team\s*(Totals|totaal)$/i.test(first.text)) {
        team.totals = mrLine(row);
      } else {
        const setItem = row.find(i => i.x > 165 && i.x < 185 && /^Set\s*\d$/i.test(i.text));
        if (setItem) {
          const v = byColumns(row.filter(i => i.x > 190 && i.x < 265), [MR.setServ, MR.ptsTot, MR.bp, MR.wl]);
          const base = mrLine(row.filter(i => i.x > 275));
          team.sets.push({ pointsWon: { serve: num(v[0]), attack: num(v[1]), block: num(v[2]), oppErr: num(v[3]) }, serve: base.serve, reception: base.reception, attack: base.attack, block: base.block } as MRSetRow);
        }
        if (/^(head|hoofd)\s*coach$/i.test(first.text)) team.coach = row.find(i => i.x > 50 && i.x < 160)?.text;
        if (/^assist[ae]nt$/i.test(first.text)) team.assistant = row.find(i => i.x > 50 && i.x < 160)?.text;
      }
    }
    // opstelling per set: grijze/witte vierkantjes = startpositie (wit = startende spelverdeler),
    // smalle rechthoekjes = ingevallen. Cijfers staan als plaatjes bovenop de vierkantjes.
    const rowsY = block.filter(r => r[0].x < 25 && /^\d+$/.test(r[0].text) && r.some(i => i.x > 40 && i.x < 60)).map(r => r[0].y + r[0].h / 2);
    const nSets = header.sets.length || 5;
    for (const p of team.players) p.lineup = Array.from({ length: nSets }, () => ({ start: null, setter: false, sub: false, played: false }));
    const locate = (x: number, y: number, h: number) => {
      const cy = y + h / 2;
      let best = -1, bd = 6;
      rowsY.forEach((ry, k) => { const d = Math.abs(ry - cy); if (d < bd) { bd = d; best = k; } });
      const s = Math.round((x - 142) / 13.5);
      const p = team.players[best];
      return p && s >= 0 && s < p.lineup.length ? p.lineup[s] : null;
    };
    for (const r of page.rects) {
      if (r.op !== 'fill' || r.x < 138 || r.x > 205 || r.y < yTop || r.y > yBottom) continue;
      const cell = locate(r.x, r.y, r.h);
      if (!cell) continue;
      if (Math.abs(r.w - r.h) < 1 && r.w > 7 && r.w < 11) { cell.played = true; if (r.color === '#ffffff') cell.setter = true; }
      else if (r.w > 7 && r.w < 11 && r.h < 5) { cell.played = true; cell.sub = true; }
    }
    for (const it of texts) {
      if (!(it.x > 138 && it.x < 205 && it.ih === 32 && it.y > yTop && it.y < yBottom && /^[1-6]$/.test(it.text))) continue;
      const cell = locate(it.x, it.y, it.h);
      if (cell) { cell.start = Number(it.text); cell.played = true; }
    }
    teams.push(team);
  });

  // teamnamen uit de tabellen hebben betrouwbaardere spaties dan de kop
  for (const t of teams) {
    if (teamKey(t.team) === teamKey(header.home)) header.home = t.team;
    if (teamKey(t.team) === teamKey(header.away)) header.away = t.team;
  }
  // controles
  for (const t of teams) {
    const sum = (f: (p: MRLine) => number) => t.players.reduce((a, p) => a + f(p), 0);
    const pairs: [string, (p: MRLine) => number][] = [
      ['opslag', p => p.serve.tot], ['opslagfouten', p => p.serve.err], ['aces', p => p.serve.pts],
      ['recepties', p => p.reception.tot], ['aanvallen', p => p.attack.tot], ['aanvalspunten', p => p.attack.pts],
      ['blokpunten', p => p.block.pts], ['punten', p => p.points.tot],
    ];
    for (const [lab, f] of pairs) {
      const s = sum(f), tot = f(t.totals);
      checks.push({ ok: s === tot, msg: `${t.team}: som ${lab} spelers (${s}) = teamtotaal (${tot})` });
    }
    const setSum = (f: (r: MRSetRow) => number) => t.sets.reduce((a, r) => a + f(r), 0);
    checks.push({ ok: setSum(r => r.attack.tot) === t.totals.attack.tot, msg: `${t.team}: som aanvallen per set = totaal` });
    checks.push({ ok: setSum(r => r.serve.tot) === t.totals.serve.tot, msg: `${t.team}: som opslagen per set = totaal` });
    t.sets.forEach((r, i) => {
      const won = r.pointsWon.serve + r.pointsWon.attack + r.pointsWon.block + r.pointsWon.oppErr;
      const sc = header.sets[i];
      if (!sc) return;
      const isHome = sameTeam(t.team, header.home);
      const exp = isHome ? sc.home : sc.away;
      checks.push({ ok: won === exp, msg: `${t.team} set ${i + 1}: punten (opslag+aanval+blok+fout tgst = ${won}) = setscore (${exp})` });
    });
  }
  return { type: 'matchReport', header, team: null, teams, checks };
}

// ---------- General Statistics ----------
const GS_BLOCKS: Record<'serve' | 'reception' | 'attack' | 'block', number[]> = {
  serve: [84, 110, 126, 142, 158, 174, 190, 206, 231],
  reception: [256, 282, 298, 314, 330, 346, 362, 378, 403],
  attack: [429, 455, 471, 487, 503, 519, 535, 551, 576],
  block: [601, 627, 643, 659, 675, 691, 707, 723, 748],
};
const AS_BLOCKS: Record<AttackPhase, number[]> = {
  all: [85, 107, 119, 131, 142, 154, 166, 177, 202],
  afterRec: [226, 248, 260, 272, 283, 295, 307, 318, 342],
  afterPosRec: [366, 389, 401, 412, 424, 436, 447, 459, 483],
  transNeg: [507, 530, 542, 553, 565, 577, 588, 600, 624],
  transition: [648, 671, 682, 694, 706, 717, 729, 741, 765],
};

function skillLine(items: TextItem[], cols: number[]): SkillLine | null {
  const inRange = items.filter(i => i.x > cols[0] - 8 && i.x < cols[8] + 12);
  if (!inRange.length) return null;
  const v = byColumns(inRange, cols, 5.5);
  const c = {} as Record<Sym, number>;
  SYMBOLS.forEach((s, i) => { c[s] = num(v[i + 1]); });
  return { tot: num(v[0]), c, pct: pct(v[7]), eff: pct(v[8]) };
}

interface RowGroup { number: number | null; name: string; total: Line; sets: (Line | null)[] }

// Tabellen kunnen over meerdere pagina's lopen: elke pagina herhaalt de kop, de rijen lopen door.
function statRowGroups(pages: PageContent[]): RowGroup[] {
  const lines = pages.flatMap(page => groupLines(page.texts.filter(t => t.y > 150 && t.y < page.height - 30), 3));
  const groups: RowGroup[] = [];
  let cur: RowGroup | null = null;
  for (const l of lines) {
    const f = l[0];
    const setM = f.x < 40 ? f.text.match(/^Set\s*(\d)$/i) : null;
    if (setM && cur) { const k = Number(setM[1]) - 1; cur.sets[k] = l.slice(1); continue; }
    if (f.x < 40) {
      const m = f.text.match(/^(\d+)\s*(.*)$/);
      cur = { number: m ? Number(m[1]) : null, name: m ? m[2].trim() : f.text, total: l.slice(1), sets: [] };
      groups.push(cur);
    } else if (/^\d+%?$/.test(f.text) || f.text === '.') {
      // regel zonder naam (bv. blokacties zonder toegewezen speler)
      cur = { number: null, name: '(niet toegewezen)', total: l, sets: [] };
      groups.push(cur);
    }
  }
  return groups;
}

function perSet(g: RowGroup, cols: number[]): PerSet<SkillLine> | undefined {
  const total = skillLine(g.total, cols);
  const sets = g.sets.map(s => (s ? skillLine(s, cols) : null));
  if (!total && sets.every(s => !s)) return undefined;
  const zero: SkillLine = { tot: 0, c: { '=': 0, '/': 0, '-': 0, '!': 0, '+': 0, '#': 0 }, pct: null, eff: null };
  return { total: total ?? zero, sets };
}

function lineChecks(label: string, l: SkillLine | null | undefined, checks: Check[]) {
  if (!l) return;
  const s = SYMBOLS.reduce((a, k) => a + l.c[k], 0);
  if (s !== l.tot) checks.push({ ok: false, msg: `${label}: Tot ${l.tot} ≠ som symbolen ${s}` });
  else checks.push({ ok: true, msg: `${label}: Tot = som symbolen` });
  if (l.tot > 0 && l.pct != null) {
    const exp = Math.round((100 * l.c['#']) / l.tot);
    if (Math.abs(exp - l.pct) > 1) checks.push({ ok: false, msg: `${label}: #% ${l.pct} ≠ berekend ${exp}` });
  }
}

function parseGeneral(pages: PageContent[]): Pick<GeneralStatsData, 'rows' | 'checks'> {
  const checks: Check[] = [];
  const rows: PlayerSkills[] = statRowGroups(pages).map(g => {
    const r: PlayerSkills = { number: g.number, name: g.name };
    for (const sk of ['serve', 'reception', 'attack', 'block'] as const) {
      const ps = perSet(g, GS_BLOCKS[sk]);
      if (ps) {
        r[sk] = ps;
        lineChecks(`${g.name} ${sk}`, ps.total, checks);
        const n = ps.sets.filter(Boolean).length;
        if (n) {
          const st = ps.sets.reduce((a, s) => a + (s?.tot ?? 0), 0);
          checks.push({ ok: st === ps.total.tot, msg: `${g.name} ${sk}: som sets (${st}) = totaal (${ps.total.tot})` });
        }
      }
    }
    return r;
  });
  const team = rows.find(r => /^team$/i.test(r.name));
  if (team) {
    for (const sk of ['serve', 'reception', 'attack', 'block'] as const) {
      const s = rows.filter(r => r !== team).reduce((a, r) => a + (r[sk]?.total.tot ?? 0), 0);
      const t = team[sk]?.total.tot ?? 0;
      checks.push({ ok: s === t, msg: `Team ${sk}: som spelers (${s}) = team (${t})` });
    }
  }
  return { rows, checks };
}

function parseAttack(pages: PageContent[]): Pick<AttackStatsData, 'rows' | 'checks'> {
  const checks: Check[] = [];
  const rows: PlayerAttackPhases[] = statRowGroups(pages).map(g => {
    const r: PlayerAttackPhases = { number: g.number, name: g.name, phases: {} };
    for (const ph of Object.keys(AS_BLOCKS) as AttackPhase[]) {
      const ps = perSet(g, AS_BLOCKS[ph]);
      if (ps) { r.phases[ph] = ps; lineChecks(`${g.name} ${ph}`, ps.total, checks); }
    }
    const t = (ph: AttackPhase) => r.phases[ph]?.total.tot ?? 0;
    if (r.phases.all) {
      checks.push({ ok: t('afterRec') + t('transition') === t('all'), msg: `${g.name}: na receptie + transitie = totaal` });
      checks.push({ ok: t('afterPosRec') + t('transNeg') === t('all'), msg: `${g.name}: na pos.rec + trans/neg = totaal` });
    }
    return r;
  });
  return { rows, checks };
}

// ---------- hoofdingang ----------
export function parseReport(content: PdfContent, fileName?: string): ParsedReport {
  const page = content.pages[0];
  const type = detectType(page);
  if (!type) throw new Error('Onbekend rapporttype (geen Click&Scout-titel gevonden)');
  if (type === 'matchReport') return { ...parseMatchReport(page), fileName };
  const header = parseStatsHeader(page);
  const team = subjectTeam(page);
  const base = { header, team, fileName };
  switch (type) {
    case 'generalStatistics': return { type, ...base, ...parseGeneral(content.pages) };
    case 'attackStatistics': return { type, ...base, ...parseAttack(content.pages) };
    case 'teamReception': return { type, ...base, ...parseReception(content) };
    case 'teamDistribution': return { type, ...base, ...parseDistribution(content) };
    case 'rallies': throw new Error('Puntverloop komt enkel uit .dvw-bestanden');
    default: return { type, ...base, ...parseDirections(content, type) };
  }
}
