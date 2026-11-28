import { useCallback, useMemo } from 'react';
import type { AppCtx } from '../App.tsx';
import { teamMatches, teamKpis, pctFmt, dateFmt, allTeams, type TeamMatch } from '../lib/analysis.ts';
import { seasonInsights } from '../lib/insights.ts';
import { Chart, baseOption, cssVar } from '../components/Chart.tsx';
import { Insights, Tile } from '../components/ui.tsx';

export function matchShort(tm: TeamMatch) { return `${dateFmt(tm.date)} ${tm.isHome ? 'vs' : '@'} ${tm.opp}${tm.label ? ` (${tm.label.replace(/match$/i, '')})` : ''}`; }

export function SeasonView({ ctx }: { ctx: AppCtx }) {
  const tms = useMemo(() => (ctx.own ? teamMatches(ctx.matches, ctx.own, ctx.label || undefined) : []), [ctx.matches, ctx.own, ctx.label]);
  const teamName = allTeams(ctx.matches).find(t => t.key === ctx.own)?.name ?? '';
  const ks = useMemo(() => tms.map(teamKpis), [tms]);
  const sum = (f: (k: NonNullable<typeof ks[number]>) => number) => ks.reduce((a, k) => a + (k ? f(k) : 0), 0);
  const wins = tms.filter(t => t.won).length;
  const att = sum(k => k.attTot), rec = sum(k => k.recTot), srv = sum(k => k.srvTot);
  const recPos = rec ? ks.reduce((a, k) => a + (k?.recPos ?? 0) * (k?.recTot ?? 0), 0) / rec : null;
  const recExc = rec ? ks.reduce((a, k) => a + (k?.recExc ?? 0) * (k?.recTot ?? 0), 0) / rec : null;
  const insights = useMemo(() => seasonInsights(tms), [tms]);
  const xs = useMemo(() => tms.map(matchShort), [tms]);

  const lineChart = useCallback((series: { name: string; data: (number | null)[] }[], pct = true) => () => ({
    ...baseOption(),
    xAxis: { ...(baseOption().xAxis as object), type: 'category', data: xs, axisLabel: { color: cssVar('--muted'), fontSize: 11, interval: 0, hideOverlap: true } },
    yAxis: { ...(baseOption().yAxis as object), type: 'value', axisLabel: { color: cssVar('--muted'), formatter: pct ? (v: number) => `${Math.round(v * 100)}%` : undefined } },
    tooltip: { ...(baseOption().tooltip as object), valueFormatter: (v: number) => (v == null ? '–' : pct ? pctFmt(v) : String(v)) },
    series: series.map((s, i) => ({ name: s.name, type: 'line', data: s.data, symbol: 'circle', symbolSize: 8, lineStyle: { width: 2 }, itemStyle: { color: cssVar(['--s1', '--s2', '--s3'][i]), borderColor: cssVar('--surface'), borderWidth: 2 }, connectNulls: true })),
  }), [xs]);

  const pointsChart = useCallback(() => ({
    ...baseOption(),
    tooltip: { ...(baseOption().tooltip as object), axisPointer: { type: 'shadow' } },
    xAxis: { ...(baseOption().xAxis as object), type: 'category', data: xs },
    yAxis: { ...(baseOption().yAxis as object), type: 'value' },
    series: ([['Aanval', 'attack', '--s1'], ['Blok', 'block', '--s3'], ['Opslag (ace)', 'serve', '--s4'], ['Fout tegenstander', 'oppErr', '--s2']] as const).map(([n, k, c]) => ({
      name: n, type: 'bar', stack: 'p', barMaxWidth: 36, data: ks.map(x => (x ? x.won[k] : null)), itemStyle: { color: cssVar(c), borderColor: cssVar('--surface'), borderWidth: 1 },
    })),
  }), [xs, ks]);

  if (!tms.length) return <div className="card empty">Geen matchen voor deze ploeg/filter.</div>;
  return (
    <>
      <section className="row spread"><h2 style={{ margin: 0 }}>{teamName} · seizoensoverzicht</h2><span className="muted small">{tms.length} match(en){ctx.label ? ` · ${ctx.label}` : ''}</span></section>
      <section className="tiles">
        <Tile label="Matchen" value={`${wins}–${tms.length - wins}`} sub={`sets ${tms.reduce((a, t) => a + t.setsFor, 0)}–${tms.reduce((a, t) => a + t.setsAgainst, 0)}`} />
        <Tile label="Aanvalsefficiëntie" value={pctFmt(att ? (sum(k => k.attPts) - sum(k => k.attErr) - sum(k => k.attBlo)) / att : null)} sub={`kill ${pctFmt(att ? sum(k => k.attPts) / att : null)} · ${att} aanvallen`} />
        <Tile label="Receptie positief" value={pctFmt(recPos)} sub={`perfect ${pctFmt(recExc)} · ${sum(k => k.recErr)} fouten`} />
        <Tile label="Opslag" value={`${sum(k => k.srvAce)} / ${sum(k => k.srvErr)}`} sub={`aces / fouten op ${srv} (${pctFmt(srv ? sum(k => k.srvAce) / srv : null)} / ${pctFmt(srv ? sum(k => k.srvErr) / srv : null)})`} />
        <Tile label="Blokpunten" value={sum(k => k.blkPts)} sub={`${(sum(k => k.blkPts) / Math.max(1, tms.length)).toFixed(1)} per match`} />
        <Tile label="Break points (BP)" value={sum(k => k.bp)} sub={`${pctFmt(srv ? sum(k => k.bp) / srv : null)} van eigen opslagen`} />
      </section>

      <section className="card"><h2>Inzichten</h2><Insights items={insights} /></section>

      <section className="grid grid-2">
        <div className="card"><h3>Aanval per match</h3><Chart ariaLabel="Aanvalsefficiëntie en kill% per match" option={lineChart([{ name: 'Efficiëntie', data: ks.map(k => k?.attEff ?? null) }, { name: 'Kill%', data: ks.map(k => k?.kill ?? null) }])} /></div>
        <div className="card"><h3>Receptie per match</h3><Chart ariaLabel="Receptie positief en perfect per match" option={lineChart([{ name: 'Positief (+#)', data: ks.map(k => k?.recPos ?? null) }, { name: 'Perfect (#)', data: ks.map(k => k?.recExc ?? null) }])} /></div>
        <div className="card"><h3>Opslag per match</h3><Chart ariaLabel="Ace% en foutpercentage opslag per match" option={lineChart([{ name: 'Ace%', data: ks.map(k => k?.acePct ?? null) }, { name: 'Fout%', data: ks.map(k => k?.srvErrPct ?? null) }])} /></div>
        <div className="card"><h3>Herkomst van de punten</h3><Chart ariaLabel="Punten per bron per match" option={pointsChart} /></div>
      </section>

      <section className="card">
        <h2>Matchen</h2>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Datum</th><th className="l">Tegenstander</th><th className="l">Type</th><th>Uitslag</th><th className="l">Sets</th><th>Aanval eff.</th><th>Kill%</th><th>Rec. pos</th><th>Aces</th><th>Opslagfouten</th><th>Blok</th></tr></thead>
            <tbody>
              {tms.map((tm, i) => {
                const k = ks[i];
                return (
                  <tr key={tm.match.id} className="clickable" onClick={() => ctx.go('match', tm.match.id)}>
                    <td>{dateFmt(tm.date)}</td>
                    <td className="l">{tm.isHome ? '' : '@ '}{tm.opp}</td>
                    <td className="l">{tm.label}</td>
                    <td><span className={`badge ${tm.won ? 'win' : 'loss'}`}>{tm.won ? 'W' : 'V'} {tm.setsFor}–{tm.setsAgainst}</span></td>
                    <td className="l">{tm.setScores.map(s => `${s.for}-${s.against}`).join(', ')}</td>
                    <td>{pctFmt(k?.attEff)}</td><td>{pctFmt(k?.kill)}</td><td>{k?.recPos != null ? `${Math.round(k.recPos * 100)}%` : '–'}</td>
                    <td>{k?.srvAce ?? '–'}</td><td>{k?.srvErr ?? '–'}</td><td>{k?.blkPts ?? '–'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
