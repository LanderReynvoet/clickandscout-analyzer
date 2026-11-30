// Diepere patronen uit .dvw, visueel: balkjes, gestapelde verdeling, opslagzones op het veld en kernzinnen in bold.
import { useMemo, useState, type ReactNode } from 'react';
import type { TeamMatch } from '../lib/analysis.ts';
import { pctFmt } from '../lib/analysis.ts';
import { afterTimeout, attackPoints, attackers, byLength, byPhase, errorReactions, hasActs, receptionGrid, setterByPass, sideOutByServe, topOf, transition } from '../lib/patterns.ts';
import { Court, CourtLegend } from './Court.tsx';

const r0 = (a: number, b: number) => (b ? a / b : null);
const p = (a: number, b: number) => pctFmt(r0(a, b));

/** percentage met balkje; kleur volgens drempels (hoger = beter, tenzij lowGood) */
export function Pb({ v, n, good, bad, lowGood = false, bold = false }: { v: number | null; n?: number; good?: number; bad?: number; lowGood?: boolean; bold?: boolean }) {
  if (v == null) return <span className="muted">–</span>;
  const cls = good == null || bad == null ? '' : lowGood ? (v <= good ? 'good' : v >= bad ? 'bad' : '') : (v >= good ? 'good' : v <= bad ? 'bad' : '');
  const t = pctFmt(v);
  return <span className={`pb ${cls}`}><span className="bar"><i style={{ width: `${Math.max(2, Math.min(100, v * 100))}%` }} /></span><span className="t">{bold ? <strong>{t}</strong> : t}</span>{n != null && <span className="muted small">({n})</span>}</span>;
}
const Key = ({ children }: { children: ReactNode }) => <p className="key">{children}</p>;
const B = ({ children }: { children: ReactNode }) => <strong>{children}</strong>;

const GROUPS = [
  { g: 'pos 4', zones: ['pos 4'], c: 'var(--s1)' }, { g: 'midden', zones: ['midden'], c: 'var(--s2)' },
  { g: 'pos 2', zones: ['pos 2'], c: 'var(--s3)' }, { g: 'pos 1', zones: ['pos 1'], c: 'var(--s4)' },
  { g: 'pos 6 (pipe)', zones: ['pos 6 (pipe)'], c: 'var(--s5)' }, { g: 'pos 5', zones: ['pos 5'], c: 'var(--s6)' },
];
const ZLAYOUT = [4, 3, 2, 5, 6, 1];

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
  const arrows = useMemo(() => attackPoints(tms, pl === '' ? null : Number(pl)), [tms, pl]);
  if (!ok) return <section className="card"><p className="small muted">Diepere patronen zijn enkel beschikbaar voor matchen die als .dvw zijn ingeladen. Laad .dvw-bestanden die al in de app stonden opnieuw in.</p></section>;

  const ours = own ? 'onze' : 'hun', team = own ? 'we' : 'ze';
  // 1. verdeling volgens receptie
  const passRows = sp.rows.filter(r => r.n >= 3).map(r => {
    const known = GROUPS.reduce((s, g) => s + g.zones.reduce((a, z) => a + (r.zones.get(z) ?? 0), 0), 0);
    return { ...r, known, parts: GROUPS.map(g => ({ ...g, v: g.zones.reduce((a, z) => a + (r.zones.get(z) ?? 0), 0) })) };
  });
  const hasZones = passRows.some(r => r.known > 0);
  const bad = passRows.find(r => r.q.startsWith('slecht')), perf = passRows.find(r => r.q.startsWith('perfect'));
  const badTop = bad && bad.known ? [...bad.parts].sort((a, b) => b.v - a.v)[0] : null;
  const badPlayer = bad ? topOf(bad.players, 1)[0] : null;
  // 2. rotaties
  const rotConc = sp.rotations.filter(r => r.n >= 5).map(r => ({ r, top: topOf(r.players, 1)[0] })).filter(x => x.top).sort((a, b) => b.top[1] / b.r.n - a.top[1] / a.r.n)[0];
  // 3. opslag
  const zByNum = new Map(so.zones.map(z => [Number(z.key.replace('zone ', '')), z]));
  const zRated = so.zones.filter(z => z.n >= 4);
  const worstZ = zRated.length ? zRated.reduce((a, b) => (b.won / b.n < a.won / a.n ? b : a)) : null;
  const avgSo = so.zones.reduce((s, z) => s + z.won, 0) / Math.max(1, so.zones.reduce((s, z) => s + z.n, 0));
  // 6-8
  const phR = ph.filter(r => r.n >= 5), worstPh = phR.length ? phR.reduce((a, b) => (b.won / b.n < a.won / a.n ? b : a)) : null, bestPh = phR.length ? phR.reduce((a, b) => (b.won / b.n > a.won / a.n ? b : a)) : null;
  const lnR = ln.filter(r => r.n >= 5), longR = lnR.filter(r => r.l === '6–8' || r.l === '9+'), longN = longR.reduce((s, r) => s + r.n, 0), longW = longR.reduce((s, r) => s + r.won, 0);
  const attBase = r0(er.att.all.e, er.att.all.n) ?? 0, attAfter = r0(er.att.after.e, er.att.after.n);
  const totTo = [...to.attackers.values()].reduce((a, b) => a + b, 0), toTop = topOf(to.attackers, 1)[0];

  return (
    <>
      <section className="row spread"><h2 style={{ margin: 0 }}>Patronen uit de balcontacten</h2><span className="muted small">bron: .dvw</span></section>
      <section className="grid grid-2">
        <div className="card">
          <h3>Waar gaat de bal heen na de receptie?</h3>
          {badTop && bad && <Key>Na een <B>slechte pass</B> gaat <B>{p(badTop.v, bad.known)}</B> naar <B>{badTop.g}</B>{perf && perf.known ? <> (na een perfecte pass {p(perf.parts.find(x => x.g === badTop.g)!.v, perf.known)})</> : null}{badPlayer ? <>, vooral <B>{badPlayer[0]}</B> ({p(badPlayer[1], bad.n)})</> : null}.</Key>}
          {hasZones ? <>
            {passRows.map(r => (
              <div className="stack-row" key={r.q}>
                <span>{r.q} <span className="muted small">({r.n})</span></span>
                <div className="stack" role="img" aria-label={r.parts.map(x => `${x.g} ${p(x.v, r.known)}`).join(', ')}>
                  {r.parts.filter(x => x.v).map(x => <span key={x.g} style={{ width: `${(100 * x.v) / r.known}%`, background: x.c }} title={`${x.g}: ${p(x.v, r.known)}`}>{x.v / r.known >= 0.14 ? p(x.v, r.known) : ''}</span>)}
                </div>
                <span className="small">kill <B>{p(r.kills, r.n)}</B></span>
              </div>
            ))}
            <div className="legend">{GROUPS.map(g => <span key={g.g}><span className="swatch" style={{ background: g.c }} />{g.g}</span>)}</div>
          </> : <div className="table-wrap"><table><thead><tr><th className="l">Receptie</th><th>n</th><th>Kill</th></tr></thead><tbody>{passRows.map(r => <tr key={r.q}><td className="l">{r.q}</td><td>{r.n}</td><td><Pb v={r0(r.kills, r.n)} /></td></tr>)}</tbody></table></div>}
          <div className="table-wrap" style={{ marginTop: 8 }}><table>
            <thead><tr><th className="l">Receptie</th><th className="l">Krijgt de bal</th></tr></thead>
            <tbody>{passRows.map(r => <tr key={r.q}><td className="l">{r.q}</td><td className="l">{topOf(r.players, 3).map(([k, v], i) => <span key={k} style={{ marginRight: 12 }}>{i === 0 ? <B>{k} {p(v, r.n)}</B> : <>{k} {p(v, r.n)}</>}</span>)}</td></tr>)}</tbody>
          </table></div>
          <p className="small muted">Eerste aanval na {ours} receptie.</p>
        </div>
        <div className="card">
          <h3>Side-out per rotatie: wie krijgt de bal?</h3>
          {rotConc && <Key>In <B>S{rotConc.r.rot}</B> krijgt <B>{rotConc.top[0]}</B> <B>{p(rotConc.top[1], rotConc.r.n)}</B> van de eerste ballen.</Key>}
          <div className="table-wrap"><table>
            <thead><tr><th className="l">Rotatie</th><th className="l">Favoriet</th><th>Aandeel</th><th className="l">Daarna</th><th className="l">Zone / type</th></tr></thead>
            <tbody>{sp.rotations.map(r => { const t = topOf(r.players, 2), z = topOf(r.zones.size && !(r.zones.size === 1 && r.zones.has('?')) ? r.zones : r.types, 1)[0]; return (
              <tr key={r.rot}><td className="l">S{r.rot} <span className="muted small">({r.n})</span></td><td className="l"><B>{t[0]?.[0]}</B></td><td><Pb v={t[0] ? t[0][1] / r.n : null} /></td><td className="l small">{t[1] ? `${t[1][0]} ${p(t[1][1], r.n)}` : ''}</td><td className="l small">{z ? `${z[0]} ${p(z[1], r.n)}` : ''}</td></tr>
            ); })}</tbody>
          </table></div>
          <p className="small muted">Rotatie = positie van de spelverdeler.</p>
        </div>
      </section>

      <section className="grid grid-2">
        <div className="card">
          <h3>Side-out volgens opslagzone</h3>
          {worstZ && <Key>{own ? <>Tegen opslag naar <B>zone {worstZ.key.replace('zone ', '')}</B> halen we maar <B>{p(worstZ.won, worstZ.n)}</B> side-out (gemiddeld {pctFmt(avgSo)}).</> : <>Opslaan naar <B>zone {worstZ.key.replace('zone ', '')}</B>: daar halen ze maar <B>{p(worstZ.won, worstZ.n)}</B> side-out (gemiddeld {pctFmt(avgSo)}).</>}</Key>}
          {so.zones.length > 0 && <div className="zgrid" role="img" aria-label="Side-out per zone">
            <div className="net">net</div>
            {ZLAYOUT.map(z => { const o = zByNum.get(z); const v = o && o.n >= 2 ? o.won / o.n : null;
              const bg = v == null ? 'transparent' : v < avgSo - 0.08 ? 'color-mix(in srgb, var(--critical) 35%, transparent)' : v > avgSo + 0.08 ? 'color-mix(in srgb, var(--good) 30%, transparent)' : 'var(--surface-2)';
              return <div key={z} className="z" style={{ background: bg }}><span className="muted">zone {z}</span><strong>{v == null ? '–' : pctFmt(v)}</strong><span className="muted small">{o ? `${o.n} opsl.` : ''}</span></div>; })}
          </div>}
          {so.types.filter(t => t.n >= 3).length > 0 && <div className="table-wrap" style={{ marginTop: 10 }}><table>
            <thead><tr><th className="l">Opslagtype</th><th>Side-out</th><th>Receptie positief</th></tr></thead>
            <tbody>{so.types.filter(t => t.n >= 3).map(t => <tr key={t.key}><td className="l">{t.key}</td><td><Pb v={r0(t.won, t.n)} n={t.n} good={0.6} bad={0.45} /></td><td><Pb v={r0(t.pos, t.rec)} /></td></tr>)}</tbody>
          </table></div>}
          <p className="small muted">Veld van de ontvangende ploeg, net bovenaan: 4-3-2 vooraan, 5-6-1 achteraan. Rood = duidelijk minder side-out dan gemiddeld, groen = meer. Opslagfouten niet meegeteld.</p>
        </div>
        <div className="card">
          <h3>Na een time-out</h3>
          <div className="bigpair">
            <div><span className="muted small">na time-out van {own ? 'ons' : 'hen'}</span><strong>{p(to.own.won, to.own.n)}</strong><span className="muted small">punt voor {own ? 'ons' : 'hen'} ({to.own.n})</span></div>
            <div><span className="muted small">na time-out tegenstander</span><strong>{p(to.opp.won, to.opp.n)}</strong><span className="muted small">punt voor {own ? 'ons' : 'hen'} ({to.opp.n})</span></div>
          </div>
          {toTop && <Key>Eerste aanval na een time-out: <B>{toTop[0]}</B> ({p(toTop[1], totTo)}).</Key>}
          {tr.some(r => r.n) && <>
            <h3 style={{ marginTop: 16 }}>Transitie</h3>
            <div className="table-wrap"><table>
              <thead><tr><th className="l">Situatie</th><th>Kill</th><th>Rally gewonnen</th><th className="l">Krijgt de bal</th></tr></thead>
              <tbody>{tr.filter(r => r.n).map(r => { const t = topOf(r.players, 1)[0]; return <tr key={r.kind}><td className="l">{r.kind} <span className="muted small">({r.n})</span></td><td><Pb v={r0(r.kills, r.n)} /></td><td><Pb v={r0(r.won, r.n)} /></td><td className="l">{t && <><B>{t[0]}</B> {p(t[1], r.n)}</>}</td></tr>; })}</tbody>
            </table></div>
          </>}
        </div>
      </section>

      <section className="grid grid-2">
        <div className="card">
          <h3>Verloop van de set</h3>
          {worstPh && bestPh && worstPh !== bestPh && <Key>{own ? 'We' : 'Ze'} zijn het sterkst bij <B>{bestPh.phase}</B> ({p(bestPh.won, bestPh.n)} punten) en het zwakst bij <B>{worstPh.phase}</B> ({p(worstPh.won, worstPh.n)}).</Key>}
          <div className="table-wrap"><table>
            <thead><tr><th className="l">Stand</th><th>Punten gewonnen</th><th>Side-out</th><th>Break</th></tr></thead>
            <tbody>{ph.map(r => <tr key={r.phase}><td className="l">{r.phase}</td><td><Pb v={r0(r.won, r.n)} n={r.n} good={0.53} bad={0.47} bold={r === worstPh || r === bestPh} /></td><td><Pb v={r0(r.so, r.soN)} /></td><td><Pb v={r0(r.bp, r.bpN)} /></td></tr>)}</tbody>
          </table></div>
          <h3 style={{ marginTop: 16 }}>Lengte van de rally</h3>
          {longN >= 8 && <Key>Lange rally's (6+ contacten) winnen {team} <B>{p(longW, longN)}</B> van de keren.</Key>}
          <div className="table-wrap"><table>
            <thead><tr><th className="l">Rally</th><th>Gewonnen</th></tr></thead>
            <tbody>{ln.map(r => <tr key={r.l}><td className="l">{r.l}</td><td><Pb v={r0(r.won, r.n)} n={r.n} good={0.53} bad={0.47} /></td></tr>)}</tbody>
          </table></div>
        </div>
        <div className="card">
          <h3>Reactie op fouten</h3>
          {attAfter != null && er.att.after.n >= 5 && <Key>Na een eigen aanvalsfout is de volgende aanval {attAfter > attBase + 0.08 ? <B>vaker fout ({pctFmt(attAfter)} i.p.v. {pctFmt(attBase)})</B> : <>niet vaker fout ({pctFmt(attAfter)} vs {pctFmt(attBase)})</>}.</Key>}
          <div className="table-wrap"><table>
            <thead><tr><th className="l">Situatie</th><th>Fout</th></tr></thead>
            <tbody>
              <tr><td className="l">Aanval: normaal</td><td><Pb v={r0(er.att.all.e, er.att.all.n)} n={er.att.all.n} /></td></tr>
              <tr><td className="l">Aanval: na eigen fout</td><td><Pb v={attAfter} n={er.att.after.n} good={attBase} bad={attBase + 0.08} lowGood /></td></tr>
              <tr><td className="l">Opslag: normaal</td><td><Pb v={r0(er.srv.all.e, er.srv.all.n)} n={er.srv.all.n} /></td></tr>
              <tr><td className="l">Opslag: na lange rally</td><td><Pb v={r0(er.srv.long.e, er.srv.long.n)} n={er.srv.long.n} /></td></tr>
              <tr><td className="l">Opslag: na opslagfout</td><td><Pb v={r0(er.srv.afterErr.e, er.srv.afterErr.n)} n={er.srv.afterErr.n} /></td></tr>
            </tbody>
          </table></div>
          {er.players.length > 0 && <p className="small">{er.players.slice(0, 3).map(x => <span key={x.name} style={{ display: 'block' }}><B>{x.name}</B>: {p(x.after.e, x.after.n)} fout na eigen fout, normaal {p(x.all.e, x.all.n)}</span>)}</p>}
        </div>
      </section>

      <section className="grid grid-2">
        <div className="card">
          <h3>Receptie per speler en rotatie</h3>
          <div className="table-wrap"><table>
            <thead><tr><th className="l">Speler</th>{[1, 6, 5, 4, 3, 2].map(r => <th key={r}>S{r}</th>)}</tr></thead>
            <tbody>{rg.map(x => (
              <tr key={x.name}><td className="l">{x.name}</td>{[1, 6, 5, 4, 3, 2].map(r => { const c = x.row.get(r); const v = c && c.n >= 3 ? c.pos / c.n : null;
                const bg = v == null ? undefined : v >= 0.55 ? 'color-mix(in srgb, var(--good) 28%, transparent)' : v <= 0.35 ? 'color-mix(in srgb, var(--critical) 30%, transparent)' : undefined;
                return <td key={r} style={{ background: bg }}>{c ? <>{v != null && (v >= 0.55 || v <= 0.35) ? <B>{p(c.pos, c.n)}</B> : p(c.pos, c.n)} <span className="muted small">({c.n})</span></> : '–'}</td>; })}</tr>
            ))}</tbody>
          </table></div>
          <p className="small muted">% positieve recepties (# of +), tussen haakjes het aantal. Groen ≥ 55%, rood ≤ 35% (vanaf 3 recepties).</p>
        </div>
        <div className="card">
          <div className="row spread"><h3>Waar de aanvallen landen</h3>
            <select value={pl} onChange={e => setPl(e.target.value)} aria-label="Kies aanvaller">
              <option value="">Hele ploeg</option>
              {att.map(a => <option key={a.number} value={a.number}>#{a.number} {a.name} ({a.n})</option>)}
            </select>
          </div>
          <Court arrows={arrows} dots title={`${arrows.length} aanvallen met eindpunt`} />
          <CourtLegend dots />
          <p className="small muted">Lijn = aanval van start naar eindpunt (aanvaller links), bolletje = waar de bal landt. Donkerder vak = meer aanvallen. Kies een speler voor een duidelijker beeld.</p>
        </div>
      </section>
    </>
  );
}
