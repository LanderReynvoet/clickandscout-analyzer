import { useCallback, useMemo } from 'react';
import type { AppCtx } from '../App.tsx';
import { teamMatches, playerSeasons, played, pctFmt, skillEff, PHASE_LABEL, arrowsOf, summarize, direction, startLane } from '../lib/analysis.ts';
import { playerInsights } from '../lib/insights.ts';
import { ATTACK_PHASES } from '../model/types.ts';
import { Chart, baseOption, cssVar } from '../components/Chart.tsx';
import { Insights, SymBar, SymLegend, Tile } from '../components/ui.tsx';
import { Directions } from '../components/Directions.tsx';
import { matchShort } from './SeasonView.tsx';

export function PlayersView({ ctx, playerId }: { ctx: AppCtx; playerId?: string }) {
  const tms = useMemo(() => (ctx.own ? teamMatches(ctx.matches, ctx.own, ctx.label || undefined) : []), [ctx.matches, ctx.own, ctx.label]);
  const ps = useMemo(() => playerSeasons(tms).filter(p => p.matchesPlayed > 0), [tms]);
  const p = ps.find(x => String(x.ref.number) === playerId) ?? ps[0];
  const lines = useMemo(() => (p ? p.lines.filter(played) : []), [p]);
  const insights = useMemo(() => (p ? playerInsights(tms).filter(i => i.text.startsWith(`#${p.ref.number} `)) : []), [tms, p]);
  const xs = useMemo(() => lines.map(l => matchShort(l.tm)), [lines]);

  const trend = useCallback(() => ({
    ...baseOption(),
    xAxis: { ...(baseOption().xAxis as object), type: 'category', data: xs },
    yAxis: { ...(baseOption().yAxis as object), type: 'value', axisLabel: { color: cssVar('--muted'), formatter: (v: number) => `${Math.round(v * 100)}%` } },
    tooltip: { ...(baseOption().tooltip as object), valueFormatter: (v: number) => pctFmt(v) },
    series: [
      { name: 'Aanvalsefficiëntie', data: lines.map(l => (l.mr?.attack.tot ? (l.mr.attack.pts - l.mr.attack.err - l.mr.attack.blo) / l.mr.attack.tot : null)) },
      { name: 'Receptie positief', data: lines.map(l => (l.mr?.reception.tot && l.mr.reception.pos != null ? l.mr.reception.pos / 100 : null)) },
      { name: 'Opslagfout%', data: lines.map(l => (l.mr?.serve.tot ? l.mr.serve.err / l.mr.serve.tot : null)) },
    ].filter(s => s.data.some(v => v != null)).map((s, i) => ({ ...s, type: 'line', symbol: 'circle', symbolSize: 8, connectNulls: true, lineStyle: { width: 2 }, itemStyle: { color: cssVar(['--s1', '--s2', '--s3'][i]), borderColor: cssVar('--surface'), borderWidth: 2 } })),
  }), [xs, lines]);

  // per set (gemiddeld over matchen): aanvalsefficiëntie
  const perSet = useMemo(() => {
    const acc: { tot: number; pts: number; err: number; srv: number; srvErr: number }[] = [];
    for (const l of lines) l.gs?.attack?.sets.forEach((s, i) => { if (!s) return; acc[i] ??= { tot: 0, pts: 0, err: 0, srv: 0, srvErr: 0 }; acc[i].tot += s.tot; acc[i].pts += s.c['#']; acc[i].err += s.c['='] + s.c['/']; });
    for (const l of lines) l.as?.phases.all?.sets.forEach((s, i) => { if (!s || l.gs?.attack) return; acc[i] ??= { tot: 0, pts: 0, err: 0, srv: 0, srvErr: 0 }; acc[i].tot += s.tot; acc[i].pts += s.c['#']; acc[i].err += s.c['='] + s.c['/']; });
    return acc;
  }, [lines]);

  if (!p) return <div className="card empty">Geen spelers gevonden.</div>;
  const a = p.mr.attack, r = p.mr.reception, s = p.mr.serve;
  const typeArrows = arrowsOf(tms, 'type').filter(x => x.player === p.ref.number);
  const types = [...new Set(typeArrows.map(x => x.category))];
  return (
    <>
      <section className="card row spread">
        <select value={p.ref.number} onChange={e => ctx.go('players', e.target.value)} aria-label="Kies speler">
          {ps.map(x => <option key={x.ref.number} value={x.ref.number}>#{x.ref.number} {x.ref.name}</option>)}
        </select>
        <span className="muted small">{p.matchesPlayed} match(en) · {p.sets} sets gespeeld · {p.setsStarted} keer in de basis</span>
      </section>

      <section className="tiles">
        <Tile label="Punten" value={p.mr.points.tot} sub={`${(p.mr.points.tot / Math.max(1, p.sets)).toFixed(1)} per set · +/− ${p.mr.points.wl}`} />
        <Tile label="Aanval" value={a.tot ? pctFmt((a.pts - a.err - a.blo) / a.tot) : '–'} sub={a.tot ? `eff. · kill ${pctFmt(a.pts / a.tot)} · ${a.tot} aanv.` : 'geen aanvallen'} />
        <Tile label="Receptie" value={r.tot ? `${Math.round(r.pos ?? 0)}%` : '–'} sub={r.tot ? `positief · perfect ${Math.round(r.exc ?? 0)}% · ${r.tot} rec. · ${r.err} fout` : 'geen recepties'} />
        <Tile label="Opslag" value={s.tot ? `${s.pts} / ${s.err}` : '–'} sub={s.tot ? `aces / fouten op ${s.tot}` : 'geen opslagen'} />
        <Tile label="Blokpunten" value={p.mr.block.pts} sub={`${(p.mr.block.pts / Math.max(1, p.sets)).toFixed(2)} per set`} />
      </section>

      <section className="grid grid-2">
        <div className="card"><h3>Inzichten</h3><Insights items={insights} /></div>
        {lines.length > 1 ? <div className="card"><h3>Evolutie per match</h3><Chart ariaLabel="Evolutie van de speler per match" option={trend} /></div>
          : <div className="card"><h3>Evolutie per match</h3><p className="muted">Laad meer matchen in om de evolutie te zien.</p></div>}
      </section>

      <section className="grid grid-2">
        <div className="card">
          <div className="row spread"><h3>Evaluaties (seizoen)</h3><SymLegend /></div>
          <table><tbody>
            {(['serve', 'reception', 'attack', 'block'] as const).map(sk => (
              <tr key={sk}><td className="l">{{ serve: 'Opslag', reception: 'Receptie', attack: 'Aanval', block: 'Blok' }[sk]}</td><td className="l"><SymBar line={p[sk]} width={220} /></td><td>{p[sk].tot || ''}</td><td>{p[sk].tot ? `E% ${pctFmt(skillEff(sk, p[sk]))}` : ''}</td></tr>
            ))}
          </tbody></table>
          <p className="small muted">Enkel matchen met General/Attack Statistics tellen mee.</p>
        </div>
        <div className="card">
          <h3>Aanval per fase en per set</h3>
          <table><tbody>
            {ATTACK_PHASES.filter(ph => p.phases[ph]?.tot).map(ph => { const l = p.phases[ph]!; return <tr key={ph}><td className="l">{PHASE_LABEL[ph]}</td><td>{l.tot}</td><td>kill {pctFmt(l.c['#'] / l.tot)}</td><td>eff. {pctFmt(skillEff('attack', l))}</td></tr>; })}
            {perSet.map((o, i) => o && o.tot ? <tr key={'s' + i}><td className="l">Set {i + 1}</td><td>{o.tot}</td><td>kill {pctFmt(o.pts / o.tot)}</td><td>eff. {pctFmt((o.pts - o.err) / o.tot)}</td></tr> : null)}
          </tbody></table>
        </div>
      </section>

      {types.length > 0 && (
        <section className="card">
          <h3>Aanvalstypes en richting</h3>
          <div className="table-wrap"><table>
            <thead><tr><th className="l">Type</th><th>Aantal</th><th>Punt</th><th>Fout</th><th>Diagonaal</th><th>Lijn</th><th>Vanaf pos. 4 / 3 / 2</th></tr></thead>
            <tbody>{types.map(t => {
              const as = typeArrows.filter(x => x.category === t); const sm = summarize(as); const d = as.map(direction);
              const lanes = (['4', '3', '2'] as const).map(l => as.filter(x => startLane(x) === l).length);
              return <tr key={t}><td className="l">{t}</td><td>{sm.n}</td><td>{pctFmt(sm.kill)}</td><td>{pctFmt(sm.err)}</td><td>{pctFmt(d.filter(x => x === 'diagonaal').length / sm.n)}</td><td>{pctFmt(d.filter(x => x === 'lijn').length / sm.n)}</td><td>{lanes.join(' / ')}</td></tr>;
            })}</tbody>
          </table></div>
        </section>
      )}

      <section className="card"><h3>Richtingen</h3><Directions key={p.ref.number} tms={tms} player={p.ref.number} modes={['type', 'phase', 'serve']} /></section>

      <section className="card">
        <h3>Per match</h3>
        <div className="table-wrap"><table>
          <thead><tr><th className="l">Match</th><th>Sets</th><th>Ptn</th><th>Aanv.</th><th>Kill</th><th>Eff.</th><th>Rec.</th><th>Pos</th><th>Opsl.</th><th>Ace</th><th>Fout</th><th>Blok</th></tr></thead>
          <tbody>{lines.map(l => { const m = l.mr; return (
            <tr key={l.tm.match.id} className="clickable" onClick={() => ctx.go('match', l.tm.match.id)}>
              <td className="l">{matchShort(l.tm)} <span className="muted">{l.tm.label}</span></td>
              <td>{m?.lineup.filter(c => c.played).length ?? ''}</td><td>{m?.points.tot ?? ''}</td>
              <td>{m?.attack.tot || ''}</td><td>{m?.attack.tot ? pctFmt(m.attack.pts / m.attack.tot) : ''}</td><td>{m?.attack.tot ? pctFmt((m.attack.pts - m.attack.err - m.attack.blo) / m.attack.tot) : ''}</td>
              <td>{m?.reception.tot || ''}</td><td>{m?.reception.tot ? `${m.reception.pos}%` : ''}</td>
              <td>{m?.serve.tot || ''}</td><td>{m?.serve.pts || ''}</td><td>{m?.serve.err || ''}</td><td>{m?.block.pts || ''}</td>
            </tr>); })}</tbody>
        </table></div>
      </section>
    </>
  );
}
