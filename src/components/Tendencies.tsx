// Scouting uit .dvw: wie krijgt de bal per spelmoment, punten per rotatie, blokkers en blokopstellingen.
import { useMemo } from 'react';
import type { TeamMatch } from '../lib/analysis.ts';
import { pctFmt } from '../lib/analysis.ts';
import { MOMENTS, attackByMoment, blockStats, rotationPoints, type MomentRow } from '../lib/rallies.ts';
import { Pb } from './Patterns.tsx';

function MomentTable({ rows, totals, first }: { rows: MomentRow[]; totals: Record<string, number>; first: string }) {
  if (!rows.length) return null;
  return (
    <div className="table-wrap"><table>
      <thead><tr><th className="l">{first}</th>{MOMENTS.map(m => <th key={m}>{m}<div className="small muted">aandeel</div></th>)}</tr></thead>
      <tbody>{rows.map(r => (
        <tr key={r.name + r.player}>
          <td className="l">{r.player != null ? `#${r.player} ` : ''}{r.name}</td>
          {MOMENTS.map(m => { const c = r.by[m]; const top = Math.max(...rows.map(x => x.by[m].n)); return <td key={m}>{c.n ? <><Pb v={c.n / totals[m]} bold={c.n === top} /> <span className="muted small">kill {pctFmt(c.k / c.n)}</span></> : '–'}</td>; })}
        </tr>
      ))}</tbody>
    </table></div>
  );
}

export function Tendencies({ tms }: { tms: TeamMatch[] }) {
  const am = useMemo(() => attackByMoment(tms), [tms]);
  const rp = useMemo(() => rotationPoints(tms), [tms]);
  const bs = useMemo(() => blockStats(tms), [tms]);
  if (!MOMENTS.some(m => am.totals[m])) return null;
  return (
    <section className="grid grid-2">
      <div className="card">
        <h3>Wie krijgt de bal per spelmoment</h3>
        <MomentTable rows={am.players.filter(p => p.tot >= 3)} totals={am.totals} first="Aanvaller" />
        {am.zones.some(z => z.name !== '?') && <h4 style={{ marginTop: 12 }}>Per zone</h4>}
        <MomentTable rows={am.zones.filter(z => z.name !== '?')} totals={am.totals} first="Zone" />
        <p className="small muted">Spelmoment volgens de hoogste score vóór de rally: begin 0–9, midden 10–19, money-time 20+ (set 5: 0–4, 5–11, 12+). Aandeel = deel van hun aanvallen in dat moment. Bron: .dvw.</p>
      </div>
      <div className="card">
        <h3>Punten per rotatie</h3>
        <div className="table-wrap"><table>
          <thead><tr><th className="l">Rotatie</th><th>Gewonnen</th><th>%</th></tr></thead>
          <tbody>{rp.map(r => <tr key={r.rot}><td className="l">S{r.rot}</td><td>{r.won}/{r.n}</td><td><Pb v={r.n ? r.won / r.n : null} good={0.55} bad={0.45} bold={r.n > 0 && r.won / r.n === Math.max(...rp.map(x => x.won / Math.max(1, x.n)))} /></td></tr>)}</tbody>
        </table></div>
        <h3 style={{ marginTop: 16 }}>Blokkers</h3>
        <div className="table-wrap"><table>
          <thead><tr><th className="l">Speler</th><th>Rally's voorlijn</th><th>Blokpunten</th><th>Aanrakingen</th><th>Fouten</th><th>Punt per 10 rally's</th></tr></thead>
          <tbody>{bs.blockers.map(b => <tr key={b.player}><td className="l">{b === bs.blockers[0] ? <strong>#{b.player} {b.name}</strong> : <>#{b.player} {b.name}</>}</td><td>{b.front}</td><td>{b.pts}</td><td>{b.touch}</td><td>{b.err}</td><td>{(b.pts / b.front * 10).toFixed(1)}</td></tr>)}</tbody>
        </table></div>
        {bs.fronts.length > 0 && <>
          <h3 style={{ marginTop: 16 }}>Blokopstellingen (voorlijn)</h3>
          <div className="table-wrap"><table>
            <thead><tr><th className="l">Voorlijn (pos 4, 3, 2)</th><th>Rally's</th><th>Kill% tegenstander</th><th>Blokpunten</th></tr></thead>
            <tbody>{bs.fronts.map(f => <tr key={f.key}><td className="l">{f === bs.fronts[0] ? <strong>{f.names}</strong> : f.names}</td><td>{f.n}</td><td><Pb v={f.oppKill / f.oppAtt} n={f.oppAtt} good={0.35} bad={0.45} lowGood bold={f === bs.fronts[0]} /></td><td>{f.blockPts}</td></tr>)}</tbody>
          </table></div>
          <p className="small muted">Gesorteerd van sterkste naar zwakste: laagste kill% van de tegenstander tegen dat trio. Minstens 8 aanvallen.</p>
        </>}
      </div>
    </section>
  );
}
