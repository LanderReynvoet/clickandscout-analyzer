import { describe, it, expect } from 'vitest';
import { parseDvw } from '../src/parser/dvw.ts';
import type { MatchReportData, RalliesData, GeneralStatsData, AttackStatsData, DirectionsData } from '../src/model/types.ts';

// Klein synthetisch DataVolley-bestand: 1 set tot 3-1 (geen echte data).
const DVW = `[3DATAVOLLEYSCOUT]
FILEFORMAT: 2.0
[3MATCH]
12/10/2026;20.15.00;;;;;
[3TEAMS]
H;Thuis A;1;;;
V;Bezoek B;0;;;
[3MORE]
;;;;Hal;
[3SET]
True;;;;3-1;5;
[3PLAYERS-H]
0;1;1;1;;;;;h1;Een;Speler;;;5;false;
0;2;2;4;;;;;h2;Twee;Speler;;;2;false;
[3PLAYERS-V]
1;7;1;1;;;;;v7;Zeven;Speler;;;5;false;
1;9;2;4;;;;;v9;Negen;Speler;;;2;false;
[3SCOUT]
*01SH-~~~18A;;;;0669;;7449;20.15.10;1;1;1;;10;;1;2;3;4;5;6;7;9;3;4;5;6;
a09RH+~~~18A;;;;0669;;7449;20.15.11;1;1;1;;11;;1;2;3;4;5;6;7;9;3;4;5;6;
a09AH#~~~41B;;;;4424;;8118;20.15.13;1;1;1;;13;;1;2;3;4;5;6;7;9;3;4;5;6;
*02BH=;;;;;;;20.15.13;1;1;1;;13;;1;2;3;4;5;6;7;9;3;4;5;6;
ap00:01;;;;;;;20.15.14;1;1;1;;14;;1;2;3;4;5;6;7;9;3;4;5;6;
a07SH=~~~16C;;;;;;;20.15.40;1;1;1;;40;;1;2;3;4;5;6;7;9;3;4;5;6;
*p01:01;;;;;;;20.15.41;1;1;1;;41;;1;2;3;4;5;6;7;9;3;4;5;6;
*01SH#~~~15B;;;;;;;20.16.05;1;1;1;;65;;1;2;3;4;5;6;7;9;3;4;5;6;
*p02:01;;;;;;;20.16.06;1;1;1;;66;;1;2;3;4;5;6;7;9;3;4;5;6;
*01SH+~~~15B;;;;;;;20.16.30;1;1;1;;90;;1;2;3;4;5;6;7;9;3;4;5;6;
a07RH-~~~15B;;;;;;;20.16.31;1;1;1;;91;;1;2;3;4;5;6;7;9;3;4;5;6;
a09AH/~~~44;;;;;;;20.16.33;1;1;1;;93;;1;2;3;4;5;6;7;9;3;4;5;6;
*02BH#;;;;;;;20.16.33;1;1;1;;93;;1;2;3;4;5;6;7;9;3;4;5;6;
*p03:01;;;;;;;20.16.34;1;1;1;;94;;1;2;3;4;5;6;7;9;3;4;5;6;
`;

describe('DataVolley (.dvw)', () => {
  const reps = parseDvw(DVW, 'test_HOOFD.dvw');
  const mr = reps.find(r => r.type === 'matchReport') as MatchReportData;
  const ra = reps.find(r => r.type === 'rallies') as RalliesData;

  it('leest kop en sets', () => {
    expect(mr.header.home).toBe('Thuis A');
    expect(mr.header.date).toBe('2026-10-12');
    expect(mr.header.time).toBe('20:15');
    expect(mr.header.label).toBe('Hoofdmatch');
    expect(mr.header.sets[0]).toMatchObject({ home: 3, away: 1 });
    expect(mr.checks.every(c => c.ok)).toBe(true);
  });

  it('volgt elke rally met serveerder en hoe het punt viel', () => {
    expect(ra.rallies.map(r => `${r.home}-${r.away}:${r.winner}:${r.how}:${r.server}`)).toEqual([
      '0-1:away:attack:home', // kill (de blokfout B= erna maakt er geen fout tgst van)
      '1-1:home:oppErr:away', // opslagfout
      '2-1:home:serve:home',  // ace
      '3-1:home:block:home',  // blokpunt
    ]);
  });

  it('telt statistieken en fases', () => {
    const home = mr.teams[0];
    expect(home.totals.serve).toEqual({ tot: 3, err: 0, pts: 1 });
    expect(home.totals.block.pts).toBe(1);
    expect(home.sets[0].pointsWon).toEqual({ serve: 1, attack: 0, block: 1, oppErr: 1 });
    const gs = reps.find(r => r.type === 'generalStatistics' && r.team === 'Bezoek B') as GeneralStatsData;
    expect(gs.rows.find(r => r.number === 9)?.attack?.total.tot).toBe(2);
    const as = reps.find(r => r.type === 'attackStatistics' && r.team === 'Bezoek B') as AttackStatsData;
    const t = as.rows.find(r => r.number === null)!.phases;
    expect(t.afterPosRec?.total.tot).toBe(1); // na receptie +
    expect(t.transNeg?.total.tot).toBe(1);    // na receptie -
  });

  it('zet aanvalspijlen met de aanvaller links', () => {
    const d = reps.find(r => r.type === 'playerAttackDirections' && r.team === 'Bezoek B') as DirectionsData;
    const a = d.panels.flatMap(p => p.arrows);
    expect(a.length).toBe(2);
    expect(a.every(x => x.x1 < 0.5)).toBe(true);
    expect(a.some(x => x.outcome === 'point')).toBe(true);
  });
});
