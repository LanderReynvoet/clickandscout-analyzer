import { useMemo, useState } from 'react';
import type { AppCtx } from '../App.tsx';
import { allTeams, teamMatches, teamKpis, playerSeasons, arrowsOf, summarize, direction, startLane, pctFmt, dateFmt } from '../lib/analysis.ts';
import { seasonInsights } from '../lib/insights.ts';
import { Insights, Seg, Tile } from '../components/ui.tsx';
import { gamePlan } from '../lib/scouting.ts';
import { Tendencies } from '../components/Tendencies.tsx';
import { Patterns } from '../components/Patterns.tsx';
import { ShortScout } from '../components/ShortScout.tsx';
import { SegmentBars } from '../components/Gauges.tsx';
import { segmentTotals } from '../lib/focus.ts';
import { Directions } from '../components/Directions.tsx';
import { ReceptionPanel, DistributionPanel } from '../components/Rotations.tsx';
import { weakZones, setterTendencies } from '../lib/rotations.ts';
import type { DistributionData, ReceptionData } from '../model/types.ts';

function top<T>(xs: T[]): { v: T; n: number } | null {
  const m = new Map<T, number>(); for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
  const e = [...m.entries()].sort((a, b) => b[1] - a[1])[0];
  return e ? { v: e[0], n: e[1] } : null;
}

export function ScoutingView({ ctx, teamId }: { ctx: AppCtx; teamId?: string }) {
  const teams = allTeams(ctx.matches).filter(t => t.key !== ctx.own);
  const team = teams.find(t => t.key === teamId) ?? teams[0];
  const allTms = useMemo(() => (team ? teamMatches(ctx.matches, team.key) : []), [ctx.matches, team]);
  const labels = [...new Set(allTms.map(t => t.label))];
  // standaard één matchtype: A-ploeg en reserven zijn verschillende ploegen
  const defLabel = ctx.label || labels.find(l => /hoofd/i.test(l)) || labels[0] || '';
  const [labelSel, setLabelSel] = useState<string | null>(null);
  const [short, setShort] = useState(false);
  const label = labelSel ?? defLabel;
  const tms = useMemo(() => allTms.filter(t => !label || t.label === label), [allTms, label]);
  const plan = useMemo(() => gamePlan(tms), [tms]);
  const ps = useMemo(() => playerSeasons(tms).filter(p => p.matchesPlayed > 0), [tms]);
  const insights = useMemo(() => seasonInsights(tms), [tms]);
  if (!team) return <div className="card empty">Geen tegenstanders in de data.</div>;
  if (short) return <ShortScout tms={tms} team={team.name} label={label} onBack={() => setShort(false)} />;

  const ks = tms.map(teamKpis).filter(Boolean) as NonNullable<ReturnType<typeof teamKpis>>[];
  const sum = (f: (k: typeof ks[number]) => number) => ks.reduce((a, k) => a + f(k), 0);
  const totAtt = ps.reduce((a, p) => a + p.mr.attack.tot, 0);
  const byType = arrowsOf(tms, 'type').length ? arrowsOf(tms, 'type') : arrowsOf(tms, 'phase'), serves = arrowsOf(tms, 'serve'), rot = arrowsOf(tms, 'rotation');
  const recs = tms.map(t => t.rec).filter(Boolean) as ReceptionData[];
  const dists = tms.map(t => t.dist).filter(Boolean) as DistributionData[];
  const weak = weakZones(recs);
  const tend = setterTendencies(dists).filter(t => t.tot >= 2);
  const ownReports = tms.reduce((a, t) => a + t.match.reports.filter(r => r.team && r.team === t.name).length, 0);

  const attackers = ps.filter(p => p.mr.attack.tot > 0).sort((a, b) => b.mr.attack.tot - a.mr.attack.tot);
  const receivers = ps.filter(p => p.mr.reception.tot >= 3).sort((a, b) => (a.mr.reception.pos ?? 0) - (b.mr.reception.pos ?? 0));
  const servers = ps.filter(p => p.mr.serve.tot > 0).sort((a, b) => b.mr.serve.tot - a.mr.serve.tot);

  return (
    <>
      <section className="card">
        <div className="row spread">
          <div className="row">
            <select value={team.key} onChange={e => ctx.go('scouting', e.target.value)} aria-label="Kies tegenstander">
              {teams.map(t => <option key={t.key} value={t.key}>{t.name}</option>)}
            </select>
            <span className="muted small">{tms.length} match(en): {tms.map(t => `${dateFmt(t.date)} ${t.label}`).join(', ')}</span>
          </div>
          <span className="row no-print"><button onClick={() => setShort(true)}>Korte scouting (afdrukbaar)</button><button onClick={() => window.print()}>Afdrukken / PDF</button></span>
        </div>
        <div className="row spread" style={{ marginTop: 12 }}>
          <h2 style={{ margin: 0 }}>Scoutingrapport · {team.name}{label ? ` · ${label}` : ''}</h2>
          {labels.length > 1 && <span className="no-print"><Seg value={label} options={[...labels.map(l => ({ v: l, l })), { v: '', l: 'Alles samen' }]} onChange={v => setLabelSel(v)} /></span>}
        </div>
        {labels.length > 1 && !label && <p className="small icon-warn">Let op: verschillende matchtypes samen (bv. A-ploeg en reserven) zijn meestal verschillende ploegen.</p>}
        {ownReports === 0 && <p className="small icon-warn">Van deze ploeg zijn enkel Match Report-gegevens beschikbaar (geen eigen rapporten zoals richtingen). Laad ook hun submap in voor een volledig rapport.</p>}
      </section>

      <section className="tiles">
        <Tile label="Resultaten" value={`${tms.filter(t => t.won).length}–${tms.filter(t => !t.won).length}`} sub="in de ingeladen matchen" />
        <Tile label="Aanvalsefficiëntie" value={pctFmt(sum(k => k.attTot) ? (sum(k => k.attPts) - sum(k => k.attErr) - sum(k => k.attBlo)) / sum(k => k.attTot) : null)} sub={`kill ${pctFmt(sum(k => k.attTot) ? sum(k => k.attPts) / sum(k => k.attTot) : null)}`} />
        <Tile label="Receptie positief" value={pctFmt(sum(k => k.recTot) ? ks.reduce((a, k) => a + (k.recPos ?? 0) * k.recTot, 0) / sum(k => k.recTot) : null)} sub={`${sum(k => k.recErr)} receptiefouten`} />
        <Tile label="Opslag" value={`${sum(k => k.srvAce)} / ${sum(k => k.srvErr)}`} sub="aces / fouten" />
        <Tile label="Blokpunten" value={sum(k => k.blkPts)} />
      </section>

      {plan.length > 0 && (
        <section className="card">
          <h2>Speelplan</h2>
          <div className="plan">{plan.map(sec => <div key={sec.title}><h4>{sec.title}</h4><ul>{sec.points.map((p, i) => <li key={i}>{p}</li>)}</ul></div>)}</div>
          <p className="small muted" style={{ marginTop: 8 }}>Automatisch afgeleid uit {tms.length} match(en); hoe meer matchen, hoe betrouwbaarder. Richtingen: "links/rechts" vanuit de aanvaller gezien.</p>
        </section>
      )}

      <Tendencies tms={tms} />
      <Patterns tms={tms} />

      <section className="grid grid-2">
        <div className="card"><h3>Vaststellingen</h3><Insights items={insights} max={3} /></div>
        <div className="card"><h3>Hun setverloop</h3><SegmentBars segs={segmentTotals(tms)} /></div>
      </section>

      <section className="card">
        <h3>Aanvallers</h3>
        <div className="table-wrap"><table>
          <thead><tr><th className="l">Speler</th><th>Aanvallen</th><th>Aandeel</th><th>Kill</th><th>Eff.</th><th className="l">Hoofdtype</th><th className="l">Voorkeursrichting</th><th>Vanaf pos. 4/3/2</th></tr></thead>
          <tbody>{attackers.map(p => {
            const a = p.mr.attack, mine = byType.filter(x => x.player === p.ref.number);
            const t = top(mine.filter(x => x.source === 'type').map(x => x.category)), d = top(mine.map(direction));
            return (
              <tr key={p.ref.number}>
                <td className="l">#{p.ref.number} {p.ref.name}</td><td>{a.tot}</td><td>{pctFmt(a.tot / Math.max(1, totAtt))}</td><td>{pctFmt(a.pts / a.tot)}</td><td>{pctFmt((a.pts - a.err - a.blo) / a.tot)}</td>
                <td className="l">{t ? `${t.v} (${pctFmt(t.n / mine.length)})` : '–'}</td>
                <td className="l">{d ? `${d.v} (${pctFmt(d.n / mine.length)})` : '–'}</td>
                <td>{mine.length ? (['4', '3', '2'] as const).map(l => mine.filter(x => startLane(x) === l).length).join(' / ') : '–'}</td>
              </tr>
            );
          })}</tbody>
        </table></div>
      </section>

      <section className="grid grid-2">
        <div className="card">
          <h3>Receptie — wie onder druk zetten?</h3>
          <table>
            <thead><tr><th className="l">Speler</th><th>Rec.</th><th>Positief</th><th>Perfect</th><th>Fouten</th></tr></thead>
            <tbody>{receivers.map((p, i) => (
              <tr key={p.ref.number}><td className="l">{i === 0 && receivers.length > 1 ? '◎ ' : ''}#{p.ref.number} {p.ref.name}</td><td>{p.mr.reception.tot}</td><td>{Math.round(p.mr.reception.pos ?? 0)}%</td><td>{Math.round(p.mr.reception.exc ?? 0)}%</td><td>{p.mr.reception.err}</td></tr>
            ))}</tbody>
          </table>
          <p className="small muted">Gesorteerd van zwakste naar sterkste ontvanger (◎ = suggestie als opslagdoelwit).</p>
        </div>
        <div className="card">
          <h3>Serveerders</h3>
          <table>
            <thead><tr><th className="l">Speler</th><th>Opsl.</th><th>Aces</th><th>Fouten</th><th className="l">Type</th></tr></thead>
            <tbody>{servers.map(p => {
              const t = top(serves.filter(x => x.player === p.ref.number).map(x => x.category));
              return <tr key={p.ref.number}><td className="l">#{p.ref.number} {p.ref.name}</td><td>{p.mr.serve.tot}</td><td>{p.mr.serve.pts}</td><td>{p.mr.serve.err}</td><td className="l">{t?.v ?? '–'}</td></tr>;
            })}</tbody>
          </table>
        </div>
      </section>

      {rot.length > 0 && (
        <section className="card">
          <h3>Aanval per rotatie</h3>
          <div className="table-wrap"><table>
            <thead><tr><th className="l">Rotatie</th><th>Aanvallen</th><th>Punt</th><th>Fout</th><th>Pos. receptie / transitie</th></tr></thead>
            <tbody>{['S1', 'S2', 'S3', 'S4', 'S5', 'S6'].map(r => { const as = rot.filter(x => x.rotation === r), s = summarize(as); return s.n ? <tr key={r}><td className="l">{r}</td><td>{s.n}</td><td>{pctFmt(s.kill)}</td><td>{pctFmt(s.err)}</td><td>{as.filter(x => x.category === 'afterPosRec').length} / {as.filter(x => x.category === 'transNeg').length}</td></tr> : null; })}</tbody>
          </table></div>
          <p className="small muted">Rotatie volgens Click&amp;Scout (S1 = spelverdeler op positie 1).</p>
        </section>
      )}

      {recs.length > 0 && (
        <section className="card">
          <h3>Receptie per zone — waar opslaan?</h3>
          {weak.length > 0
            ? <ul className="insights">{weak.slice(0, 4).map(z => (
                <li key={z.zone}><span className="icon-warn">●</span><span className="topic">Zone {z.zone}</span><span>{z.posPct}% positief op {z.tot} recepties{z.err ? `, ${z.err} fout${z.err > 1 ? 'en' : ''}` : ''}</span></li>
              ))}</ul>
            : <p className="muted small">Geen duidelijk zwakke receptiezone (minstens 3 recepties en ≥10 procentpunt onder het gemiddelde).</p>}
          <ReceptionPanel recs={recs} players={recs.length === 1} />
        </section>
      )}

      {dists.length > 0 && (
        <section className="card">
          <h3>Spelverdeler — tendensen per rotatie</h3>
          {tend.length > 0 && <ul className="insights">{tend.filter(t => t.zones[0].share >= 0.5).map(t => (
            <li key={t.rotation}><span className="icon-info">◆</span><span className="topic">{t.rotation}</span><span>{Math.round(t.zones[0].share * 100)}% van de aanvallen na positieve receptie via zone {t.zones[0].zone} ({t.zones[0].tot}/{t.tot})</span></li>
          ))}</ul>}
          <DistributionPanel dists={dists} />
        </section>
      )}

      <section className="card"><h3>Richtingen</h3><Directions key={team.key} tms={tms} /></section>
    </>
  );
}
