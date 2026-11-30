import { Patterns } from '../components/Patterns.tsx';
import { useMemo } from 'react';
import type { AppCtx } from '../App.tsx';
import { teamMatches, allTeams, pctFmt, dateFmt, playerSeasons, arrowsOf, skillEff } from '../lib/analysis.ts';
import { focusItems, phaseGaps, rallyStats, segmentTotals, setSegments, SEG_LABELS, TARGETS } from '../lib/focus.ts';
import { rotationRallyStats } from '../lib/rallies.ts';
import { PhaseGapChart, SegmentBars, TargetBar } from '../components/Gauges.tsx';
import { Tile, tone } from '../components/ui.tsx';

export function FocusView({ ctx }: { ctx: AppCtx }) {
  const tms = useMemo(() => (ctx.own ? teamMatches(ctx.matches, ctx.own, ctx.label || undefined) : []), [ctx.matches, ctx.own, ctx.label]);
  const items = useMemo(() => focusItems(tms), [tms]);
  const gaps = useMemo(() => phaseGaps(tms), [tms]);
  const segs = useMemo(() => segmentTotals(tms), [tms]);
  const rallies = tms.map(rallyStats);
  const rotRows = useMemo(() => rotationRallyStats(tms), [tms]);
  const servers = useMemo(() => playerSeasons(tms).filter(p => p.mr.serve.tot >= 3).sort((a, b) => b.mr.serve.tot - a.mr.serve.tot), [tms]);
  const serveArrows = useMemo(() => arrowsOf(tms, 'serve'), [tms]);
  const teamName = allTeams(ctx.matches).find(t => t.key === ctx.own)?.name ?? '';
  if (!tms.length) return <div className="card empty">Geen matchen voor deze ploeg/filter.</div>;

  const so = rallies.reduce((a, r) => a + (r?.so ?? 0), 0), soN = rallies.reduce((a, r) => a + (r?.soOpp ?? 0), 0);
  const bp = rallies.reduce((a, r) => a + (r?.bp ?? 0), 0), bpN = rallies.reduce((a, r) => a + (r?.bpServes ?? 0), 0);
  return (
    <>
      <section className="row spread"><h2 style={{ margin: 0 }}>{teamName} · focuspunten</h2><span className="muted small">{tms.length} match(en){ctx.label ? ` · ${ctx.label}` : ' · tip: filter bovenaan op één matchtype'}</span></section>

      <section className="tiles">
        <Tile label={rallies.every(r => r?.exact) ? 'Side-out' : 'Side-out (benadering)'} value={pctFmt(soN ? so / soN : null)} sub={`${so} van ${soN} rally's op opslag tegenstander`} />
        <Tile label="Break (BP per opslag)" value={pctFmt(bpN ? bp / bpN : null)} sub={`${bp} break points op ${bpN} eigen opslagen`} />
        <Tile label="Werkpunten gevonden" value={items.length} sub="gerangschikt op geschat puntenverlies" />
      </section>

      <section className="card">
        <h2>Werkpunten, belangrijkste eerst</h2>
        <p className="small muted">Impact = geschat aantal punten per match dat verloren gaat t.o.v. een doelwaarde (bv. transitie-efficiëntie ≥ {pctFmt(TARGETS.effTrans)}, opslagfouten ≤ {pctFmt(TARGETS.srvErr)}). Een ruwe maat om te prioriteren, geen exacte telling.</p>
        {items.length === 0 ? <p className="muted">Geen duidelijke werkpunten in de geselecteerde matchen.</p> : (
          <div className="focus-list">
            {items.map((it, i) => (
              <article key={it.id} className="focus-card">
                <div className="row spread">
                  <div className="row"><span className="rank">{i + 1}</span><span className="badge">{it.area}</span><h3 style={{ margin: 0 }}>{it.title}</h3></div>
                  <span className="impact" title="geschat puntenverlies per match">≈ {it.impact.toFixed(1)} ptn/match</span>
                </div>
                <p>{it.detail}</p>
                {it.value != null && it.target != null && <TargetBar value={it.value} target={it.target} higherIsBetter={it.higherIsBetter} />}
                {it.perMatch && it.perMatch.length > 1 && (
                  <div className="row small ink2" style={{ gap: 12 }}>{it.perMatch.map(p => <span key={p.label}>{p.label}: <strong>{pctFmt(p.value)}</strong></span>)}</div>
                )}
                <p className="advice"><strong>Trainingsfocus:</strong> {it.advice}</p>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="grid grid-2">
        <div className="card">
          <h3>Verloop van de sets</h3>
          <SegmentBars segs={segs} />
          <div className="table-wrap" style={{ marginTop: 12 }}><table>
            <thead><tr><th className="l">Match</th><th>Set</th>{SEG_LABELS.map(l => <th key={l}>{l}</th>)}</tr></thead>
            <tbody>{tms.flatMap(tm => setSegments(tm).map(s => (
              <tr key={tm.match.id + s.set}><td className="l">{dateFmt(tm.date)} {tm.label.replace(/match$/i, '')}</td><td>{s.set}</td>
                {SEG_LABELS.map((l, k) => { const g = s.segs[k]; return <td key={l} className={g ? (g.for > g.against ? 'icon-good' : g.for < g.against ? 'icon-warn' : '') : ''}>{g ? `${g.for}-${g.against}` : ''}</td>; })}
              </tr>)))}</tbody>
          </table></div>
        </div>
        <div className="card">
          <h3>Aanval per fase per speler</h3>
          {gaps.length ? <PhaseGapChart gaps={gaps} /> : <p className="muted">Geen Attack Statistics beschikbaar.</p>}
          <p className="small muted">Hoe verder de twee punten uit elkaar liggen, hoe meer een speler afhangt van een goede receptie.</p>
        </div>
      </section>


      <section className="card">
        <h3>Opslag per serveerder</h3>
        <div className="table-wrap"><table>
          <thead><tr><th className="l">Speler</th><th>Opslagen</th><th>Aces</th><th>Fouten</th><th>Fout%</th><th>E% (druk)</th><th className="l">Type</th><th>Landt links / midden / rechts</th><th>Diep</th></tr></thead>
          <tbody>{servers.map(p => {
            const a = serveArrows.filter(x => x.player === p.ref.number);
            const types = [...new Set(a.map(x => x.category))].join(', ');
            const l = a.filter(x => x.y2 < 1 / 3).length, m = a.filter(x => x.y2 >= 1 / 3 && x.y2 <= 2 / 3).length, r = a.length - l - m;
            const er = p.mr.serve.err / p.mr.serve.tot, eff = p.serve.tot ? skillEff('serve', p.serve) : null;
            return (
              <tr key={p.ref.number}><td className="l">#{p.ref.number} {p.ref.name}</td><td>{p.mr.serve.tot}</td><td>{p.mr.serve.pts}</td><td>{p.mr.serve.err}</td>
                <td className={tone(er, 0.08, 0.2, false)}>{pctFmt(er)}</td><td className={tone(eff, 0.5, 0.3)}>{pctFmt(eff)}</td><td className="l">{types || '–'}</td>
                <td>{a.length ? `${l} / ${m} / ${r}` : '–'}</td><td>{a.length ? pctFmt(a.filter(x => x.x2 > 0.83).length / a.length) : '–'}</td></tr>
            );
          })}</tbody>
        </table></div>
        <p className="small muted">E% = Click&amp;Scout-opslagefficiëntie (aandeel opslagen die de receptie onder druk zetten: # / + ! samen). Landingsplaats uit de opslagpijlen, gezien vanuit de serveerder; "diep" = laatste derde van het veld.</p>
      </section>

      {rotRows.length > 0 && (
        <section className="card">
          <h3>Side-out en break per rotatie (uit .dvw)</h3>
          <div className="table-wrap"><table>
            <thead><tr><th className="l">Rotatie</th><th>Side-out</th><th>SO %</th><th>Break</th><th>BP %</th></tr></thead>
            <tbody>{rotRows.map(r => (
              <tr key={r.rot}><td className="l">S{r.rot}</td><td>{r.so}/{r.soN}</td><td className={tone(r.soN ? r.so / r.soN : null, 0.6, 0.45)}>{pctFmt(r.soN ? r.so / r.soN : null)}</td>
                <td>{r.bp}/{r.bpN}</td><td className={tone(r.bpN ? r.bp / r.bpN : null, 0.45, 0.3)}>{pctFmt(r.bpN ? r.bp / r.bpN : null)}</td></tr>
            ))}</tbody>
          </table></div>
          <p className="small muted">Enkel matchen waarvoor een .dvw-bestand ingeladen is. Rotatie = positie van de eigen spelverdeler.</p>
        </section>
      )}

      <section className="card">
        <h3>Side-out en break per match</h3>
        <div className="table-wrap"><table>
          <thead><tr><th className="l">Match</th><th>Side-out</th><th>Side-out%</th><th>Break points</th><th>Break%</th></tr></thead>
          <tbody>{tms.map((tm, i) => { const r = rallies[i]; return (
            <tr key={tm.match.id} className="clickable" onClick={() => ctx.go('match', tm.match.id)}><td className="l">{dateFmt(tm.date)} {tm.isHome ? 'vs' : '@'} {tm.opp} <span className="muted">{tm.label}</span></td><td>{r ? `${r.so}/${r.soOpp}` : '–'}</td><td>{pctFmt(r?.soPct)}</td><td>{r ? `${r.bp}/${r.bpServes}` : '–'}</td><td>{pctFmt(r?.bpPct)}</td></tr>
          ); })}</tbody>
        </table></div>
        <p className="small muted">Matchen met een .dvw-bestand worden exact geteld uit het puntverloop. Anders benaderd uit het Match Report: side-outs = gewonnen punten − break points (BP zoals Click&amp;Scout ze telt), gedeeld door het aantal opslagen van de tegenstander.</p>
      </section>
      <Patterns tms={tms} own />
    </>
  );
}
