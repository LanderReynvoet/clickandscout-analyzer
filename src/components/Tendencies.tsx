// Scouting uit .dvw: wie krijgt de bal per spelmoment, punten per rotatie, blokkers en blokopstellingen.
import { useMemo } from 'react';
import type { TeamMatch } from '../lib/analysis.ts';
import { pctFmt } from '../lib/analysis.ts';
import { MOMENTS, attackByMoment, blockStats, rotationPoints, type MomentRow } from '../lib/rallies.ts';
import { tone } from './ui.tsx';

function MomentTable({ rows, totals, first }: { rows: MomentRow[]; totals: Record<string, number>; first: string }) {
  if (!rows.length) return null;
  return (
    <div className="table-wrap"><table>
      <thead><tr><th className="l">{first}</th>{MOMENTS.map(m => <th key={m}>{m}<div className="small muted">aandeel · kill</div></th>)}</tr></thead>
      <tbody>{rows.map(r => (
        <tr key={r.name + r.player}>
          <td className="l">{r.player != null ? `#${r.player} ` : ''}{r.name}</td>
          {MOMENTS.map(m => { const c = r.by[m]; return <td key={m}>{c.n ? <><strong>{pctFmt(c.n / totals[m])}</strong> <span className="muted small">({c.n}) · {pctFmt(c.k / c.n)}</span></> : '–'}</td>; })}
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
          <tbody>{rp.map(r => <tr key={r.rot}><td className="l">S{r.rot}</td><td>{r.won}/{r.n}</td><td className={tone(r.n ? r.won / r.n : null, 0.55, 0.45)}>{pctFmt(r.n ? r.won / r.n : null)}</td></tr>)}</tbody>
        </table></div>
        <h3 style={{ marginTop: 16 }}>Blokkers</h3>
        <div className="table-wrap"><table>
          <thead><tr><th className="l">Speler</th><th>Rally's voorlijn</th><th>Blokpunten</th><th>Aanrakingen</th><th>Fouten</th><th>Punt per 10 rally's</th></tr></thead>
          <tbody>{bs.blockers.map(b => <tr key={b.player}><td className="l">#{b.player} {b.name}</td><td>{b.front}</td><td>{b.pts}</td><td>{b.touch}</td><td>{b.err}</td><td>{(b.pts / b.front * 10).toFixed(1)}</td></tr>)}</tbody>
        </table></div>
        {bs.fronts.length > 0 && <>
          <h3 style={{ marginTop: 16 }}>Blokopstellingen (voorlijn)</h3>
          <div className="table-wrap"><table>
            <thead><tr><th className="l">Voorlijn (pos 4, 3, 2)</th><th>Rally's</th><th>Kill% tegenstander</th><th>Blokpunten</th></tr></thead>
            <tbody>{bs.fronts.map(f => <tr key={f.key}><td className="l">{f.names}</td><td>{f.n}</td><td className={tone(f.oppKill / f.oppAtt, 0.35, 0.45, false)}>{pctFmt(f.oppKill / f.oppAtt)} <span className="muted small">({f.oppAtt})</span></td><td>{f.blockPts}</td></tr>)}</tbody>
          </table></div>
          <p className="small muted">Gesorteerd van sterkste naar zwakste: laagste kill% van de tegenstander tegen dat trio. Minstens 8 aanvallen.</p>
        </>}
      </div>
    </section>
  );
}
