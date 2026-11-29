import { useCallback, useMemo, useState } from 'react';
import type { AppCtx } from '../App.tsx';
import { teamMatch, teamKpis, setKpis, playerLines, played, pctFmt, dateFmt, PHASE_LABEL, skillEff, teamKey, type Kpis, type TeamMatch } from '../lib/analysis.ts';
import { seasonInsights } from '../lib/insights.ts';
import { ATTACK_PHASES, type LineupCell } from '../model/types.ts';
import { Chart, baseOption, cssVar } from '../components/Chart.tsx';
import { Insights, Seg, SymBar, SymLegend, tone } from '../components/ui.tsx';
import { Butterfly, PhaseGapChart, SegmentBars, type ButterflyRow } from '../components/Gauges.tsx';
import { phaseGaps, rallyStats, segmentTotals } from '../lib/focus.ts';
import { Directions } from '../components/Directions.tsx';
import { ReceptionPanel, DistributionPanel } from '../components/Rotations.tsx';
import { crossChecks } from '../lib/rotations.ts';
import { PointFlow } from '../components/PointFlow.tsx';

const dur = (d?: string | null) => { const m = d?.match(/^(\d+)\.(\d{2})$/); return m ? `${Number(m[1]) * 60 + Number(m[2])} min` : d ?? ''; };

const P = (v: number) => pctFmt(v);
function compareRows(a: Kpis, b: Kpis, ra: ReturnType<typeof rallyStats>, rb: ReturnType<typeof rallyStats>): ButterflyRow[] {
  return [
    { label: ra?.exact ? 'Side-out %' : 'Side-out % (≈)', a: ra?.soPct ?? null, b: rb?.soPct ?? null, fmt: P },
    { label: 'Break % (BP/opslag)', a: a.bpPct, b: b.bpPct, fmt: P },
    { label: 'Aanvalsefficiëntie', a: a.attEff, b: b.attEff, fmt: P },
    { label: 'Kill %', a: a.kill, b: b.kill, fmt: P },
    { label: 'Aanvalsfouten + geblokt', a: a.attErr + a.attBlo, b: b.attErr + b.attBlo, higherIsBetter: false },
    { label: 'Receptie positief', a: a.recPos, b: b.recPos, fmt: P },
    { label: 'Receptie perfect', a: a.recExc, b: b.recExc, fmt: P },
    { label: 'Aces', a: a.srvAce, b: b.srvAce },
    { label: 'Opslagfouten', a: a.srvErr, b: b.srvErr, higherIsBetter: false },
    { label: 'Blokpunten', a: a.blkPts, b: b.blkPts },
    { label: 'Punten uit aanval', a: a.won.attack, b: b.won.attack },
    { label: 'Punten uit fout tgst', a: a.won.oppErr, b: b.won.oppErr },
  ];
}

function Lineup({ cells }: { cells: LineupCell[] }) {
  return (
    <span className="row" style={{ gap: 3, flexWrap: 'nowrap' }}>
      {cells.map((c, i) => (
        <span key={i} title={`Set ${i + 1}: ${c.start ? `start op positie ${c.start}${c.setter ? ' (spelverdeler)' : ''}` : c.sub ? 'ingevallen' : c.played ? 'gespeeld' : 'niet gespeeld'}`}
          style={{ display: 'inline-grid', placeItems: 'center', width: 18, height: c.start ? 18 : 8, fontSize: 11, borderRadius: 4,
            border: c.played ? '1px solid var(--axis)' : '1px dashed var(--grid)', background: c.setter ? 'var(--accent)' : c.start ? 'var(--surface-2)' : 'transparent', color: c.setter ? 'var(--accent-ink)' : 'inherit' }}>
          {c.start ?? ''}
        </span>
      ))}
    </span>
  );
}

export function MatchView({ ctx, matchId }: { ctx: AppCtx; matchId?: string }) {
  const m = ctx.matches.find(x => x.id === matchId) ?? ctx.matches[ctx.matches.length - 1];
  const h = m.header;
  const ownSide = ctx.own && teamKey(h.away) === ctx.own ? 'away' : 'home';
  const [side, setSide] = useState<'home' | 'away'>(ownSide);
  const tmHome = useMemo(() => teamMatch(m, teamKey(m.header.home))!, [m]);
  const tmAway = useMemo(() => teamMatch(m, teamKey(m.header.away))!, [m]);
  const tm: TeamMatch = side === 'home' ? tmHome : tmAway;
  const kH = teamKpis(tmHome), kA = teamKpis(tmAway);
  const sets = useMemo(() => setKpis(tm), [tm]);
  const lines = playerLines(tm).filter(played);
  const insights = useMemo(() => seasonInsights([tm]), [tm]);
  const mr = m.reports.find(r => r.type === 'matchReport');
  const badChecks = useMemo(() => crossChecks(tm).filter(c => !c.ok), [tm]);
  const gaps = useMemo(() => phaseGaps([tm]), [tm]);

  const setChart = useCallback(() => ({
    ...baseOption(),
    tooltip: { ...(baseOption().tooltip as object), axisPointer: { type: 'shadow' } },
    xAxis: { ...(baseOption().xAxis as object), type: 'category', data: sets.map((_, i) => `Set ${i + 1}`) },
    yAxis: { ...(baseOption().yAxis as object), type: 'value' },
    series: ([['Aanval', 'attack', '--s1'], ['Blok', 'block', '--s3'], ['Opslag (ace)', 'serve', '--s4'], ['Fout tegenstander', 'oppErr', '--s2']] as const).map(([n, k, c]) => ({
      name: n, type: 'bar', stack: 'p', barMaxWidth: 48, data: sets.map(x => x?.won[k] ?? null), itemStyle: { color: cssVar(c), borderColor: cssVar('--surface'), borderWidth: 1 },
    })),
  }), [sets]);

  return (
    <>
      <section className="card">
        <div className="row spread">
          <select value={m.id} onChange={e => ctx.go('match', e.target.value)} aria-label="Kies match">
            {[...ctx.matches].reverse().map(x => <option key={x.id} value={x.id}>{dateFmt(x.header.date)} {x.header.time} · {x.header.home} – {x.header.away} · {x.header.label}</option>)}
          </select>
          <span className="muted small">{h.city} · {dateFmt(h.date)} {h.time} · {h.label}</span>
        </div>
        <div className="row spread" style={{ marginTop: 12 }}>
          <h2 style={{ margin: 0, fontSize: '1.4rem' }}>{h.home} <span style={{ fontVariantNumeric: 'tabular-nums' }}>{h.setsHome}–{h.setsAway}</span> {h.away}</h2>
          <div className="scoreline">{h.sets.map((s, i) => <span key={i} title={[s.duration && `duur ${dur(s.duration)}`, s.partials?.length && `tussenstanden ${s.partials.join(' · ')}`].filter(Boolean).join(' — ')}>{s.home}-{s.away}{s.duration ? <span className="muted small"> {dur(s.duration)}</span> : null}</span>)}</div>
        </div>
        {!mr && <p className="small icon-warn">Geen Match Report ingeladen voor deze match: veel kerncijfers ontbreken.</p>}
      </section>

      {kH && kA && (
        <section className="card">
          <h2>Ploegen vergeleken</h2>
          <Butterfly left={h.home} right={h.away} rows={compareRows(kH, kA, rallyStats(tmHome), rallyStats(tmAway))} />
          <p className="small muted" style={{ marginTop: 8 }}>Vet = beste waarde. Aanvalsefficiëntie = (punten − fouten − geblokt) / aanvallen. {rallyStats(tmHome)?.exact ? 'Side-out en break zijn exact geteld uit het puntverloop (.dvw).' : 'Side-out ≈ gewonnen punten − break points, gedeeld door de opslagen van de tegenstander.'}</p>
        </section>
      )}

      <section className="row no-print">
        <Seg value={side} options={[{ v: 'home', l: h.home }, { v: 'away', l: h.away }]} onChange={setSide} />
        <span className="muted small">Details hieronder voor {tm.name}</span>
      </section>

      <PointFlow key={tm.key + m.id} tm={tm} />

      <section className="grid grid-2">
        <div className="card"><h3>Inzichten · {tm.name}</h3><Insights items={insights} /></div>
        {sets.length > 0 && <div className="card"><h3>Punten per set · {tm.name}</h3><Chart ariaLabel="Punten per bron per set" option={setChart} /></div>}
      </section>

      <section className="grid grid-2">
        <div className="card"><h3>Verloop van de sets · {tm.name}</h3><SegmentBars segs={segmentTotals([tm])} /></div>
        {gaps.length > 0 && <div className="card"><h3>Aanval per fase per speler · {tm.name}</h3><PhaseGapChart gaps={gaps} /></div>}
      </section>

      {sets.length > 0 && (
        <section className="card">
          <h3>Per set · {tm.name}</h3>
          <div className="table-wrap"><table>
            <thead><tr><th>Set</th><th>Score</th><th>Aanval</th><th>Kill%</th><th>Eff.</th><th>Rec.</th><th>Rec. pos</th><th>Opslag</th><th>Aces</th><th>Fouten</th></tr></thead>
            <tbody>{sets.map((k, i) => k && (
              <tr key={i}><td>{i + 1}</td><td>{tm.setScores[i] ? `${tm.setScores[i].for}-${tm.setScores[i].against}` : ''}</td><td>{k.attTot}</td><td>{pctFmt(k.kill)}</td><td className={tone(k.attEff, 0.35, 0.15)}>{pctFmt(k.attEff)}</td><td>{k.recTot}</td><td className={tone(k.recPos, 0.65, 0.5)}>{pctFmt(k.recPos)}</td><td>{k.srvTot}</td><td>{k.srvAce}</td><td>{k.srvErr}</td></tr>
            ))}</tbody>
          </table></div>
        </section>
      )}

      <section className="card">
        <h3>Spelers · {tm.name}</h3>
        <div className="table-wrap"><table>
          <thead><tr><th>#</th><th className="l">Naam</th><th className="l">Sets</th><th>Ptn</th><th>BP</th><th>+/−</th><th>Opsl.</th><th>Fout</th><th>Ace</th><th>Rec.</th><th>Fout</th><th>Pos</th><th>Exc</th><th>Aanv.</th><th>Fout</th><th>Blo</th><th>Ptn</th><th>Kill</th><th>Eff.</th><th>Blok</th></tr></thead>
          <tbody>
            {lines.map(l => {
              const p = l.mr;
              const eff = p && p.attack.tot ? (p.attack.pts - p.attack.err - p.attack.blo) / p.attack.tot : null;
              return (
                <tr key={l.number} className="clickable" onClick={() => tm.key === ctx.own && ctx.go('players', String(l.number))}>
                  <td>{l.number}</td><td className="l">{l.name}{p?.role ? <span className="badge" style={{ marginLeft: 6 }}>{p.role === 'L' ? 'libero' : 'kapitein'}</span> : null}</td>
                  <td className="l">{p && <Lineup cells={p.lineup} />}</td>
                  <td>{p?.points.tot ?? ''}</td><td>{p?.points.bp ?? ''}</td><td>{p ? (p.points.wl > 0 ? '+' : '') + p.points.wl : ''}</td>
                  <td>{p?.serve.tot || ''}</td><td>{p?.serve.err || ''}</td><td>{p?.serve.pts || ''}</td>
                  <td>{p?.reception.tot || ''}</td><td>{p?.reception.err || ''}</td><td className={p && p.reception.tot >= 3 ? tone((p.reception.pos ?? 0) / 100, 0.65, 0.5) : ''}>{p?.reception.pos != null ? p.reception.pos + '%' : ''}</td><td>{p?.reception.exc != null ? p.reception.exc + '%' : ''}</td>
                  <td>{p?.attack.tot || ''}</td><td>{p?.attack.err || ''}</td><td>{p?.attack.blo || ''}</td><td>{p?.attack.pts || ''}</td><td>{p?.attack.tot ? pctFmt(p.attack.pts / p.attack.tot) : ''}</td><td className={p && p.attack.tot >= 5 ? tone(eff, 0.35, 0.15) : ''}>{eff != null ? pctFmt(eff) : ''}</td>
                  <td>{p?.block.pts || ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table></div>
        <p className="small muted">Groen/rood = sterk/zwak (efficiëntie ≥35% / ≤15%, receptie ≥65% / ≤50%). Sets: vakje met cijfer = startpositie in die set (blauw = startende spelverdeler), smal vakje = ingevallen. +/− = gewonnen − verloren punten (W-L).</p>
      </section>

      {tm.gs && (
        <section className="card">
          <div className="row spread"><h3>Evaluaties per vaardigheid · {tm.name}</h3><SymLegend /></div>
          <div className="table-wrap"><table>
            <thead><tr><th className="l">Speler</th><th className="l">Opslag</th><th>E%</th><th className="l">Receptie</th><th>E%</th><th className="l">Aanval</th><th>E%</th><th className="l">Blok</th><th>E%</th></tr></thead>
            <tbody>{tm.gs.rows.map(r => (
              <tr key={r.name + r.number} className={r.name === 'Team' ? 'total' : ''}>
                <td className="l">{r.number != null ? `#${r.number} ` : ''}{r.name}</td>
                {(['serve', 'reception', 'attack', 'block'] as const).map(sk => [
                  <td key={sk} className="l"><SymBar line={r[sk]?.total} width={120} /></td>,
                  <td key={sk + 'e'}>{r[sk]?.total.tot ? pctFmt(skillEff(sk, r[sk]!.total)) : ''}</td>,
                ])}
              </tr>
            ))}</tbody>
          </table></div>
          <p className="small muted">Uit General Statistics. Hover over een balk voor de aantallen per symbool.</p>
        </section>
      )}

      {tm.as && (
        <section className="card">
          <h3>Aanval per fase · {tm.name}</h3>
          <div className="table-wrap"><table>
            <thead><tr><th className="l">Speler</th>{ATTACK_PHASES.map(p => <th key={p}>{PHASE_LABEL[p]}</th>)}</tr></thead>
            <tbody>{tm.as.rows.map(r => (
              <tr key={r.name + r.number} className={r.name === 'Team' ? 'total' : ''}>
                <td className="l">{r.number != null ? `#${r.number} ` : ''}{r.name}</td>
                {ATTACK_PHASES.map(p => { const l = r.phases[p]?.total; return <td key={p} title={l ? `kill ${l.pct ?? 0}% · E% ${l.eff ?? 0}%` : ''}>{l && l.tot ? <>{l.tot} <span className="muted">· {l.pct ?? 0}% / {l.eff ?? 0}%</span></> : ''}</td>; })}
              </tr>
            ))}</tbody>
          </table></div>
          <p className="small muted">Per cel: aantal · kill% / efficiëntie (Click&amp;Scout E% = #% − /% − =%).</p>
        </section>
      )}

      {tm.rec && (
        <section className="card">
          <h3>Receptie per rotatie en zone · {tm.name}</h3>
          <ReceptionPanel recs={[tm.rec]} />
        </section>
      )}

      {tm.dist && (
        <section className="card">
          <h3>Spelverdeling per rotatie · {tm.name}</h3>
          <DistributionPanel dists={[tm.dist]} />
        </section>
      )}

      {badChecks.length > 0 && (
        <section className="card"><p className="small icon-warn">Controle tussen rapporten mislukt: {badChecks.map(c => c.msg).join(' · ')}</p></section>
      )}

      <section className="card"><h3>Richtingen · {tm.name}</h3><Directions key={tm.key + m.id} tms={[tm]} /></section>
    </>
  );
}
