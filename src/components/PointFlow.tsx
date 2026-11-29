// Puntverloop per set (uit .dvw): scoreverschil per punt, reeksen, timing en side-out/break per rotatie.
import { useCallback, useMemo, useState } from 'react';
import type { TeamMatch } from '../lib/analysis.ts';
import { pctFmt } from '../lib/analysis.ts';
import { ralliesOf, rotationRallyStats, runs, timing, exactRallyStats } from '../lib/rallies.ts';
import { Chart, baseOption, cssVar } from './Chart.tsx';
import { Seg, Tile, tone } from './ui.tsx';

const HOW: Record<string, string> = { serve: 'ace', attack: 'aanval', block: 'blok', oppErr: 'fout tegenstander' };
const SKILL: Record<string, string> = { S: 'opslag', R: 'receptie', A: 'aanval', B: 'blok', D: 'verdediging', E: 'set', F: 'vrije bal' };
const sec = (s: number | null) => (s == null ? '–' : `${Math.round(s)} s`);

export function PointFlow({ tm }: { tm: TeamMatch }) {
  const rd = ralliesOf(tm);
  const me = tm.isHome ? 'home' : 'away';
  const sets = useMemo(() => [...new Set(rd?.rallies.map(r => r.set) ?? [])], [rd]);
  const [set, setSet] = useState(1);
  const rs = useMemo(() => rd?.rallies.filter(r => r.set === set) ?? [], [rd, set]);
  const t = useMemo(() => timing(rd?.rallies ?? []), [rd]);
  const ex = exactRallyStats(tm);
  const rot = useMemo(() => rotationRallyStats([tm]), [tm]);
  const allRuns = useMemo(() => runs(rd?.rallies ?? []), [rd]);
  const longest = (side: 'home' | 'away') => Math.max(0, ...allRuns.filter(r => r.side === side).map(r => r.length));

  const option = useCallback(() => {
    const own = cssVar('--s1'), opp = cssVar('--s2'), axis = cssVar('--axis');
    const diff = rs.map(r => (me === 'home' ? r.home - r.away : r.away - r.home));
    const tos = rd?.timeouts.filter(x => x.set === set) ?? [];
    return {
      ...baseOption(),
      grid: { left: 36, right: 12, top: 16, bottom: 28 },
      tooltip: {
        ...(baseOption().tooltip as object),
        formatter: (ps: { dataIndex: number }[]) => {
          const r = rs[ps[0]?.dataIndex]; if (!r) return '';
          const mine = r.winner === me;
          const who = r.player != null ? ` · #${r.player}${r.how === 'oppErr' && r.skill ? ` (${SKILL[r.skill] ?? r.skill})` : ''}` : '';
          return `<strong>${r.home}-${r.away}</strong> · ${mine ? 'punt' : 'punt tegenstander'} via ${HOW[r.how]}${who}<br/>${r.end ? r.end.slice(0, 8) + ' · ' : ''}${r.contacts} contacten`;
        },
      },
      xAxis: { ...(baseOption().xAxis as object), type: 'category', data: rs.map(r => `${r.home}-${r.away}`), axisLabel: { color: cssVar('--muted'), fontSize: 10, interval: Math.max(0, Math.floor(rs.length / 8)) } },
      yAxis: { ...(baseOption().yAxis as object), type: 'value', minInterval: 1, name: 'verschil', nameTextStyle: { color: cssVar('--muted'), fontSize: 11 } },
      series: [{
        type: 'line', step: 'end', data: diff, symbol: 'circle', symbolSize: 5, showSymbol: true,
        lineStyle: { width: 2, color: own },
        itemStyle: { color: (p: { dataIndex: number }) => (rs[p.dataIndex]?.winner === me ? own : opp) },
        areaStyle: { color: own, opacity: 0.08 },
        markLine: {
          symbol: 'none', silent: true, label: { color: cssVar('--muted'), fontSize: 10, formatter: '{b}' },
          lineStyle: { color: axis, type: 'dashed' },
          data: [{ yAxis: 0, name: '' }, ...tos.map(x => ({ xAxis: `${x.home}-${x.away}`, name: `TO ${x.team === me ? tm.name.split(' ')[0] : 'tgst'}` }))],
        },
      }],
    };
  }, [rs, me, rd, set, tm.name]);

  if (!rd || !rd.rallies.length) return null;
  return (
    <>
      <section className="tiles">
        <Tile label="Side-out %" value={pctFmt(ex?.soPct)} sub={`${ex?.so}/${ex?.soOpp} op opslag tegenstander (exact)`} />
        <Tile label="Break %" value={pctFmt(ex?.bpPct)} sub={`${ex?.bp}/${ex?.bpServes} op eigen opslag`} />
        <Tile label="Langste reeks" value={`${longest(me)} – ${longest(me === 'home' ? 'away' : 'home')}`} sub="eigen – tegenstander" />
        <Tile label="Tijd tussen punten" value={sec(t.avgBetween)} sub={`rally gemiddeld ${sec(t.avgRally)} · langste ${t.longestContacts} contacten`} />
      </section>
      <section className="grid grid-2">
        <div className="card">
          <div className="row spread"><h3>Puntverloop · {tm.name}</h3>
            {sets.length > 1 && <Seg value={String(set)} options={sets.map(s => ({ v: String(s), l: `Set ${s}` }))} onChange={v => setSet(Number(v))} />}
          </div>
          <Chart ariaLabel={`Scoreverschil per punt in set ${set}`} option={option} height={240} />
          <p className="small muted">Boven nul = {tm.name} staat voor. Gekleurde punten: eigen punt / punt tegenstander. Stippellijnen: time-outs.{t.perSet.find(p => p.set === set)?.minutes ? ` Set ${set} duurde ${t.perSet.find(p => p.set === set)!.minutes} min.` : ''}</p>
        </div>
        <div className="card">
          <h3>Side-out en break per rotatie · {tm.name}</h3>
          <div className="table-wrap"><table>
            <thead><tr><th className="l">Rotatie</th><th>Side-out</th><th>SO %</th><th>Break</th><th>BP %</th></tr></thead>
            <tbody>{rot.map(r => (
              <tr key={r.rot}><td className="l">S{r.rot}</td><td>{r.so}/{r.soN}</td><td className={tone(r.soN ? r.so / r.soN : null, 0.6, 0.45)}>{pctFmt(r.soN ? r.so / r.soN : null)}</td>
                <td>{r.bp}/{r.bpN}</td><td className={tone(r.bpN ? r.bp / r.bpN : null, 0.45, 0.3)}>{pctFmt(r.bpN ? r.bp / r.bpN : null)}</td></tr>
            ))}</tbody>
          </table></div>
          <p className="small muted">Rotatie = positie van de eigen spelverdeler. Side-out = punt gewonnen op opslag van de tegenstander, break = punt gewonnen op eigen opslag.</p>
          {allRuns.length > 0 && <>
            <h3 style={{ marginTop: 16 }}>Reeksen van 3+ punten</h3>
            <p className="small">{allRuns.map((r, i) => <span key={i} className={r.side === me ? 'icon-good' : 'icon-warn'} style={{ display: 'inline-block', marginRight: 12 }}>set {r.set}: {r.length}× {r.side === me ? 'wij' : 'zij'} ({r.from} → {r.to})</span>)}</p>
          </>}
        </div>
      </section>
    </>
  );
}
