// Diepere patronen uit .dvw: spelverdeling per receptie en rotatie, opslagdoel, time-outs, transitie,
// reactie op fouten, fases van de set, rallylengte, receptie per rotatie en aanvalsinslagen.
import { useMemo, useState } from 'react';
import type { TeamMatch } from '../lib/analysis.ts';
import { pctFmt } from '../lib/analysis.ts';
import { afterTimeout, attackPoints, attackers, byLength, byPhase, errorReactions, hasActs, receptionGrid, setterByPass, sideOutByServe, topOf, transition } from '../lib/patterns.ts';
import { Court, CourtLegend } from './Court.tsx';
import { tone } from './ui.tsx';

const p = (a: number, b: number) => pctFmt(b ? a / b : null);
const list = (m: Map<string, number>, tot: number, n = 3) => topOf(m, n).map(([k, v]) => `${k} ${p(v, tot)}`).join(' · ') || '–';
const ZONES = ['pos 4', 'midden', 'pos 2', 'pipe', 'achter rechts', 'achter links'];

export function Patterns({ tms, own = false }: { tms: TeamMatch[]; own?: boolean }) {
  const ok = useMemo(() => hasActs(tms), [tms]);
  const sp = useMemo(() => setterByPass(tms), [tms]);
  const so = useMemo(() => sideOutByServe(tms), [tms]);
  const to = useMemo(() => afterTimeout(tms), [tms]);
  const tr = useMemo(() => transition(tms), [tms]);
  const er = useMemo(() => errorReactions(tms), [tms]);
  const ph = useMemo(() => byPhase(tms), [tms]);
  const ln = useMemo(() => byLength(tms), [tms]);
  const rg = useMemo(() => receptionGrid(tms), [tms]);
  const att = useMemo(() => attackers(tms), [tms]);
  const [pl, setPl] = useState<string>('');
  const pts = useMemo(() => attackPoints(tms, pl === '' ? null : Number(pl)), [tms, pl]);
  if (!ok) return <section className="card"><p className="small muted">Diepere patronen (spelverdeling, opslagdoel, transitie, …) zijn enkel beschikbaar voor matchen die als .dvw zijn ingeladen. Laad .dvw-bestanden die al in de app stonden opnieuw in.</p></section>;
  const codes = sp.rotations.some(r => r.combos.size > 0);
  const zones = ZONES.filter(z => sp.rows.some(r => r.zones.get(z)));
  const we = own ? 'wij' : 'zij', ours = own ? 'onze' : 'hun';
  return (
    <>
      <section className="row spread"><h2 style={{ margin: 0 }}>Patronen uit de balcontacten</h2><span className="muted small">bron: .dvw</span></section>
      <section className="grid grid-2">
        <div className="card">
          <h3>Spelverdeling volgens receptie</h3>
          <div className="table-wrap"><table>
            <thead><tr><th className="l">Receptie</th><th>n</th>{zones.map(z => <th key={z}>{z}</th>)}<th>Quick</th><th>Kill</th></tr></thead>
            <tbody>{sp.rows.filter(r => r.n).map(r => (
              <tr key={r.q}><td className="l">{r.q}</td><td>{r.n}</td>{zones.map(z => <td key={z}>{p(r.zones.get(z) ?? 0, r.n)}</td>)}<td>{p(r.types.get('quick') ?? 0, r.n)}</td><td>{p(r.kills, r.n)}</td></tr>
            ))}</tbody>
          </table></div>
          <p className="small">{sp.rows.filter(r => r.n >= 4).map(r => <span key={r.q} style={{ display: 'block' }}><strong>{r.q}:</strong> {list(r.players, r.n)}</span>)}</p>
          <p className="small muted">Eerste aanval na {ours} receptie. Hoe slechter de pass, hoe voorspelbaarder de verdeler meestal wordt.</p>
        </div>
        <div className="card">
          <h3>Side-out per rotatie: wie en welke combinatie</h3>
          <div className="table-wrap"><table>
            <thead><tr><th className="l">Rotatie</th><th>n</th><th className="l">Aanvallers</th><th className="l">Zones</th><th className="l">{codes ? 'Codes' : 'Type set'}</th></tr></thead>
            <tbody>{sp.rotations.map(r => (
              <tr key={r.rot}><td className="l">S{r.rot}</td><td>{r.n}</td><td className="l small">{list(r.players, r.n, 2)}</td><td className="l small">{list(r.zones, r.n, 2)}</td><td className="l small">{list(codes ? r.combos : r.types, r.n, 2)}</td></tr>
            ))}</tbody>
          </table></div>
          <p className="small muted">Eerste aanval na receptie, per rotatie (positie van de spelverdeler). {codes ? 'Codes = aanvalscombinaties zoals de scouter ze ingaf (bv. X5, V6).' : 'Type set = hoge bal, quick, gespannen, … (de scouter gaf geen combinatiecodes in).'}</p>
        </div>
      </section>

      <section className="grid grid-2">
        <div className="card">
          <h3>Side-out volgens opslag van de tegenstander</h3>
          <div className="table-wrap"><table>
            <thead><tr><th className="l">Opslag naar</th><th>n</th><th>Side-out</th><th>Receptie positief</th></tr></thead>
            <tbody>{[...so.zones, ...so.types].filter(r => r.n >= 3).map(r => (
              <tr key={r.key}><td className="l">{r.key}</td><td>{r.n}</td><td className={tone(r.won / r.n, 0.6, 0.45)}>{p(r.won, r.n)}</td><td>{p(r.pos, r.rec)}</td></tr>
            ))}</tbody>
          </table></div>
          <p className="small muted">Zones vanuit de ontvangende ploeg (1 = rechtsachter, 5 = linksachter, 6 = midden achter, 7–9 = midden). {own ? 'Laag = daar serveren tegenstanders ons best.' : 'Laag = daar moeten wij opslaan.'} Opslagfouten niet meegeteld.</p>
        </div>
        <div className="card">
          <h3>Na een time-out</h3>
          <div className="table-wrap"><table>
            <thead><tr><th className="l">Time-out van</th><th>Rally's</th><th>Punt voor {we === 'wij' ? 'ons' : 'hen'}</th></tr></thead>
            <tbody>
              <tr><td className="l">{own ? 'ons' : 'hen'}</td><td>{to.own.n}</td><td>{p(to.own.won, to.own.n)}</td></tr>
              <tr><td className="l">tegenstander</td><td>{to.opp.n}</td><td>{p(to.opp.won, to.opp.n)}</td></tr>
            </tbody>
          </table></div>
          <p className="small"><strong>Eerste aanvaller:</strong> {list(to.attackers, [...to.attackers.values()].reduce((a, b) => a + b, 0))}<br /><strong>Serveerder:</strong> {list(to.servers, [...to.servers.values()].reduce((a, b) => a + b, 0))}</p>
          {tr.some(r => r.n) && <>
          <h3 style={{ marginTop: 16 }}>Transitie</h3>
          <div className="table-wrap"><table>
            <thead><tr><th className="l">Situatie</th><th>n</th><th>Kill</th><th>Fout</th><th>Rally gewonnen</th><th className="l">Aanvallers</th></tr></thead>
            <tbody>{tr.map(r => <tr key={r.kind}><td className="l">{r.kind}</td><td>{r.n}</td><td>{p(r.kills, r.n)}</td><td>{p(r.errs, r.n)}</td><td>{p(r.won, r.n)}</td><td className="l small">{list(r.players, r.n, 2)}</td></tr>)}</tbody>
          </table></div>
          </>}
        </div>
      </section>

      <section className="grid grid-2">
        <div className="card">
          <h3>Verloop van de set</h3>
          <div className="table-wrap"><table>
            <thead><tr><th className="l">Stand</th><th>Rally's</th><th>Punten</th><th>Side-out</th><th>Break</th><th>Eigen fouten</th></tr></thead>
            <tbody>{ph.map(r => <tr key={r.phase}><td className="l">{r.phase}</td><td>{r.n}</td><td className={tone(r.n ? r.won / r.n : null, 0.53, 0.47)}>{p(r.won, r.n)}</td><td>{p(r.so, r.soN)}</td><td>{p(r.bp, r.bpN)}</td><td>{p(r.errs, r.n)}</td></tr>)}</tbody>
          </table></div>
          <p className="small muted">Stand = hoogste score vóór de rally (set 5: 0–3, 4–9, 10–11, 12+). Eigen fouten = punten weggegeven via een fout, als deel van alle rally's.</p>
          <h3 style={{ marginTop: 16 }}>Lengte van de rally</h3>
          <div className="table-wrap"><table>
            <thead><tr><th className="l">Rally</th><th>n</th><th>Gewonnen</th></tr></thead>
            <tbody>{ln.map(r => <tr key={r.l}><td className="l">{r.l}</td><td>{r.n}</td><td className={tone(r.n ? r.won / r.n : null, 0.53, 0.47)}>{p(r.won, r.n)}</td></tr>)}</tbody>
          </table></div>
        </div>
        <div className="card">
          <h3>Reactie op fouten</h3>
          <div className="table-wrap"><table>
            <thead><tr><th className="l">Situatie</th><th>n</th><th>Foutenpercentage</th></tr></thead>
            <tbody>
              <tr><td className="l">Aanval: altijd</td><td>{er.att.all.n}</td><td>{p(er.att.all.e, er.att.all.n)}</td></tr>
              <tr><td className="l">Aanval: na eigen aanvalsfout</td><td>{er.att.after.n}</td><td className={tone(er.att.after.n ? er.att.after.e / er.att.after.n : null, er.att.all.e / Math.max(1, er.att.all.n), er.att.all.e / Math.max(1, er.att.all.n) + 0.08, false)}>{p(er.att.after.e, er.att.after.n)}</td></tr>
              <tr><td className="l">Opslag: altijd</td><td>{er.srv.all.n}</td><td>{p(er.srv.all.e, er.srv.all.n)}</td></tr>
              <tr><td className="l">Opslag: na lange rally (8+)</td><td>{er.srv.long.n}</td><td>{p(er.srv.long.e, er.srv.long.n)}</td></tr>
              <tr><td className="l">Opslag: na een opslagfout</td><td>{er.srv.afterErr.n}</td><td>{p(er.srv.afterErr.e, er.srv.afterErr.n)}</td></tr>
            </tbody>
          </table></div>
          {er.players.length > 0 && <p className="small">{er.players.slice(0, 5).map(x => <span key={x.name} style={{ display: 'block' }}>{x.name}: {p(x.after.e, x.after.n)} fout na eigen fout (n {x.after.n}), normaal {p(x.all.e, x.all.n)}</span>)}</p>}
          <p className="small muted">"Na eigen aanvalsfout" = de volgende aanval van dezelfde speler. Kleine aantallen: lees dit als een signaal, niet als zekerheid.</p>
        </div>
      </section>

      <section className="grid grid-2">
        <div className="card">
          <h3>Receptie per speler en rotatie</h3>
          <div className="table-wrap"><table>
            <thead><tr><th className="l">Speler</th>{[1, 6, 5, 4, 3, 2].map(r => <th key={r}>S{r}</th>)}</tr></thead>
            <tbody>{rg.map(x => (
              <tr key={x.name}><td className="l">{x.name}</td>{[1, 6, 5, 4, 3, 2].map(r => { const c = x.row.get(r); return <td key={r} className={c && c.n >= 3 ? tone(c.pos / c.n, 0.55, 0.35) : ''}>{c ? <>{p(c.pos, c.n)} <span className="muted small">({c.n}{c.err ? `, ${c.err}✕` : ''})</span></> : '–'}</td>; })}</tr>
            ))}</tbody>
          </table></div>
          <p className="small muted">% positief (# of +), tussen haakjes het aantal recepties en fouten. Kleur vanaf 3 recepties.</p>
        </div>
        <div className="card">
          <div className="row spread"><h3>Waar de aanvallen landen</h3>
            <select value={pl} onChange={e => setPl(e.target.value)} aria-label="Kies aanvaller">
              <option value="">Hele ploeg</option>
              {att.map(a => <option key={a.number} value={a.number}>#{a.number} {a.name} ({a.n})</option>)}
            </select>
          </div>
          <Court arrows={pts} dots title={`Eindpunten van ${pts.length} aanvallen`} />
          <CourtLegend dots />
          <p className="small muted">Elk bolletje is het eindpunt van een aanval (aanvaller links). Donkerder vak = meer aanvallen.</p>
        </div>
      </section>
    </>
  );
}
