// Datamodel voor Click&Scout-analyses.

/** Evaluatiesymbolen (zie legende): = fout, / , -, !, +, # (best). */
export const SYMBOLS = ['=', '/', '-', '!', '+', '#'] as const;
export type Sym = typeof SYMBOLS[number];

export interface SkillLine {
  tot: number;
  c: Record<Sym, number>;
  /** #% zoals gerapporteerd (0-100) */
  pct?: number | null;
  /** efficiëntie *E% zoals gerapporteerd (kan negatief zijn) */
  eff?: number | null;
}

export type Skill = 'serve' | 'reception' | 'attack' | 'block';
export type AttackPhase = 'all' | 'afterRec' | 'afterPosRec' | 'transNeg' | 'transition';
export const ATTACK_PHASES: AttackPhase[] = ['all', 'afterRec', 'afterPosRec', 'transNeg', 'transition'];

/** Waarde per set (index 0 = set 1) + totaal. */
export interface PerSet<T> { total: T; sets: (T | null)[] }

export interface SetScore { home: number; away: number; duration?: string | null; partials?: string[] }

export interface MatchHeader {
  home: string;
  away: string;
  setsHome: number;
  setsAway: number;
  sets: SetScore[];
  pointsHome: number;
  pointsAway: number;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  label: string; // bv. Hoofdmatch / Reservenmatch
  city: string;
}

/** start = startpositie (1-6) in die set; setter = startende spelverdeler; played = speelde in die set (start of wissel). */
export interface LineupCell { start: number | null; setter: boolean; sub: boolean; played: boolean }

/** Regel uit het Match Report (per speler of team). */
export interface MRLine {
  points: { tot: number; bp: number; wl: number };
  serve: { tot: number; err: number; pts: number };
  reception: { tot: number; err: number; pos: number | null; exc: number | null };
  attack: { tot: number; err: number; blo: number; pts: number; pct: number | null };
  block: { pts: number };
}

export interface MRPlayer extends MRLine {
  number: number;
  name: string;
  role: 'L' | 'C' | null;
  lineup: LineupCell[];
}

export interface MRSetRow extends Omit<MRLine, 'points'> {
  pointsWon: { serve: number; attack: number; block: number; oppErr: number };
}

export interface MRTeam {
  team: string;
  players: MRPlayer[];
  totals: MRLine;
  sets: MRSetRow[];
  coach?: string;
  assistant?: string;
}

export interface PlayerSkills {
  number: number | null; // null = team-regel
  name: string;
  serve?: PerSet<SkillLine>;
  reception?: PerSet<SkillLine>;
  attack?: PerSet<SkillLine>;
  block?: PerSet<SkillLine>;
}

export interface PlayerAttackPhases {
  number: number | null;
  name: string;
  phases: Partial<Record<AttackPhase, PerSet<SkillLine>>>;
}

/** Pijl uit een richtingenrapport (coördinaten genormaliseerd 0..1 binnen het veldbeeld). */
export interface Arrow {
  x1: number; y1: number; x2: number; y2: number;
  outcome: 'point' | 'error' | 'continue';
}

export interface DirectionPanel {
  player?: { number: number; name: string };
  rotation?: string; // S1..S6
  category: string; // bv. Quick / Jump-Float / afterPosRec / transNeg / all
  arrows: Arrow[];
}

export type ReportType =
  | 'matchReport' | 'generalStatistics' | 'attackStatistics' | 'teamReception' | 'teamDistribution'
  | 'teamAttackDirections' | 'playerAttackDirections' | 'playerAttackDirectionsByType' | 'playerServeDirections'
  | 'rallies';

export interface Check { ok: boolean; msg: string }

export interface ParsedReportBase {
  type: ReportType;
  header: MatchHeader;
  /** Ploeg waarover het rapport gaat (null voor Match Report = beide). */
  team: string | null;
  checks: Check[];
  fileName?: string;
  /** herkomst: PDF-rapport of afgeleid uit een DataVolley-bestand (.dvw) */
  source?: 'pdf' | 'dvw';
}

export interface MatchReportData extends ParsedReportBase { type: 'matchReport'; teams: MRTeam[] }
export interface GeneralStatsData extends ParsedReportBase { type: 'generalStatistics'; rows: PlayerSkills[] }
export interface AttackStatsData extends ParsedReportBase { type: 'attackStatistics'; rows: PlayerAttackPhases[] }
export interface DirectionsData extends ParsedReportBase {
  type: 'teamAttackDirections' | 'playerAttackDirections' | 'playerAttackDirectionsByType' | 'playerServeDirections';
  panels: DirectionPanel[];
}
/** Zones in DataVolley-nummering vanuit de ploeg zelf (net boven): voor 4 3 2, midden 7 8 9, achter 5 6 1. */
export const RECEPTION_ZONES = [['4', '3', '2'], ['7', '8', '9'], ['5', '6', '1']] as const;
/** Aanvalszones: voorlijn 4 3 2, achterlijn 5 6 1. */
export const ATTACK_ZONES = [['4', '3', '2'], ['5', '6', '1']] as const;

/** Receptie in één zone: pos = positiviteit (+#) %, err = fouten (=), tot = aantal recepties. */
export interface ReceptionZone { zone: string; pos: number | null; err: number | null; tot: number | null }
export interface ReceptionLane { lane: 'L' | 'M' | 'R'; pos: number | null; err: number | null }
export interface ReceptionData extends ParsedReportBase {
  type: 'teamReception';
  /** per rotatie S1..S6 enkel de zones waar gereceptioneerd werd */
  rotations: { rotation: string; zones: ReceptionZone[] }[];
  /** per ontvanger: positiviteit en fouten per baan (links/midden/rechts) */
  players: { name: string; number: number | null; lanes: ReceptionLane[] }[];
}
/** Aanvallen na positieve receptie in één aanvalszone: tot = aantal, eff = efficiëntie %, kill = punt %. */
export interface DistributionZone { zone: string; tot: number; eff: number | null; kill: number | null }
export interface DistributionData extends ParsedReportBase {
  type: 'teamDistribution';
  /** per scope (Match / Set n) en rotatie */
  panels: { scope: string; rotation: string; zones: DistributionZone[] }[];
}

/** Eén rally uit een .dvw-bestand (punt-voor-punt). Scores zijn de stand ná de rally. */
export interface Rally {
  set: number;
  home: number; away: number;
  winner: 'home' | 'away';
  server: 'home' | 'away' | null;
  /** positie van de spelverdeler (= rotatie S1..S6) bij de start van de rally */
  homeRot: number | null; awayRot: number | null;
  /** tijdstip eerste actie en punt (uu:mm:ss), video in seconden */
  start: string | null; end: string | null; video: number | null;
  /** hoe het punt viel, vanuit de winnaar: eigen ace/aanval/blok of fout van de tegenstander */
  how: 'serve' | 'attack' | 'block' | 'oppErr';
  /** speler die het punt maakte (of de fout beging bij oppErr) en zijn ploeg */
  player: number | null; playerTeam: 'home' | 'away' | null;
  skill: string | null;
  /** aantal balcontacten in de rally */
  contacts: number;
  /** alle balcontacten in de rally (t: ploeg, n: speler, k: vaardigheid, ty: type, z/ze: start-/eindzone, c: aanvalscode, x/y: eindpunt aanval/opslag) */
  acts?: RallyAct[];
  /** voorste lijn (posities 4, 3, 2) bij de start van de rally */
  front?: { home: (number | null)[]; away: (number | null)[] };
}
export interface RallyAct { t: 'home' | 'away'; n: number | null; k: string; e: Sym; z: number | null; ty?: string; ze?: number | null; c?: string | null; x?: number; y?: number; sx?: number; sy?: number }
export interface Timeout { set: number; team: 'home' | 'away'; home: number; away: number }
export interface RalliesData extends ParsedReportBase { type: 'rallies'; rallies: Rally[]; timeouts: Timeout[]; names?: { home: Record<number, string>; away: Record<number, string> } }

export type ParsedReport = MatchReportData | GeneralStatsData | AttackStatsData | DirectionsData | ReceptionData | DistributionData | RalliesData;

/** Samengevoegde match (alle rapporten van één match). */
export interface Match {
  id: string;
  header: MatchHeader;
  reports: ParsedReport[];
  importedAt: string;
}
