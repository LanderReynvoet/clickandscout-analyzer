import { useRef, useState } from 'react';
import type { AppCtx } from '../App.tsx';
import type { Match, ReportType } from '../model/types.ts';
import { exportJson, importJson } from '../lib/db.ts';
import { mergeIntoMatches } from '../lib/merge.ts';
import { dateFmt } from '../lib/analysis.ts';
import { sameTeam } from '../model/teams.ts';
import { TYPE_LABEL } from './ImportView.tsx';

const TYPES: ReportType[] = ['matchReport', 'generalStatistics', 'attackStatistics', 'playerAttackDirectionsByType', 'playerAttackDirections', 'teamAttackDirections', 'playerServeDirections', 'teamReception', 'teamDistribution', 'rallies'];
const SHORT: Record<ReportType, string> = { matchReport: 'MR', generalStatistics: 'GS', attackStatistics: 'AS', playerAttackDirectionsByType: 'AT', playerAttackDirections: 'AD', teamAttackDirections: 'TA', playerServeDirections: 'SD', teamReception: 'RE', teamDistribution: 'DI', rallies: 'PV' };

export function DataView({ ctx, onDelete, onClear, onImported }: { ctx: AppCtx; onDelete: (id: string) => Promise<void>; onClear: () => Promise<void>; onImported: (ms: Match[]) => Promise<void> }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState('');

  const download = () => {
    const url = URL.createObjectURL(exportJson(ctx.matches));
    const a = document.createElement('a'); a.href = url; a.download = `clickandscout-${new Date().toISOString().slice(0, 10)}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const upload = async (f: File) => {
    try {
      const incoming = await importJson(f);
      const merged = mergeIntoMatches(ctx.matches, incoming.flatMap(m => m.reports));
      await onImported(merged);
      setMsg(`${incoming.length} match(en) ingeladen uit ${f.name}.`);
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
  };

  return (
    <>
      <section className="card">
        <h2>Data delen en beheren</h2>
        <p className="ink2">Alle data staat enkel in deze browser. Wil je ze delen met trainers of ploeggenoten? Exporteer naar één JSON-bestand en laat hen dat hier inladen.</p>
        <div className="row">
          <button className="primary" onClick={download} disabled={!ctx.matches.length}>Exporteren (JSON)</button>
          <button onClick={() => fileRef.current?.click()}>JSON inladen</button>
          <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={e => e.target.files?.[0] && upload(e.target.files[0])} />
          <button className="danger" disabled={!ctx.matches.length} onClick={() => { if (confirm('Alle ingeladen matchen uit deze browser verwijderen? Dit kan niet ongedaan gemaakt worden.')) onClear(); }}>Alles wissen</button>
        </div>
        {msg && <p className="small">{msg}</p>}
      </section>

      <section className="card">
        <h2>Ingeladen matchen ({ctx.matches.length})</h2>
        <div className="table-wrap"><table>
          <thead><tr><th>Datum</th><th className="l">Match</th><th className="l">Type</th><th className="l">Ploeg</th>{TYPES.map(t => <th key={t} title={TYPE_LABEL[t]}>{SHORT[t]}</th>)}<th>Controles</th><th></th></tr></thead>
          <tbody>
            {ctx.matches.flatMap(m => {
              const teams = [m.header.home, m.header.away];
              return teams.map((t, i) => {
                const reps = m.reports.filter(r => (r.team ? sameTeam(r.team, t) : r.type === 'matchReport' || r.type === 'rallies'));
                const checks = reps.flatMap(r => r.checks);
                const bad = checks.filter(c => !c.ok);
                return (
                  <tr key={m.id + t}>
                    {i === 0 ? <td rowSpan={2}>{dateFmt(m.header.date)} {m.header.time}</td> : null}
                    {i === 0 ? <td rowSpan={2} className="l"><a href={`#match/${encodeURIComponent(m.id)}`}>{m.header.home} – {m.header.away}</a> <span className="muted">{m.header.setsHome}-{m.header.setsAway}</span></td> : null}
                    {i === 0 ? <td rowSpan={2} className="l">{m.header.label}{m.reports.some(r => r.source === 'dvw') && <> <span className="badge" title="Gegevens uit een DataVolley-bestand (.dvw)">.dvw</span></>}</td> : null}
                    <td className="l">{t}</td>
                    {TYPES.map(ty => <td key={ty}>{reps.some(r => r.type === ty) ? '✓' : <span className="muted">·</span>}</td>)}
                    <td title={bad.map(b => b.msg).join('\n')}>{bad.length ? <span className="icon-warn">{bad.length} ⚠</span> : <span className="icon-good">✓ {checks.length}</span>}</td>
                    {i === 0 ? <td rowSpan={2}><button className="danger" onClick={() => { if (confirm('Deze match verwijderen?')) onDelete(m.id); }}>Verwijderen</button></td> : null}
                  </tr>
                );
              });
            })}
          </tbody>
        </table></div>
        <p className="small muted">{TYPES.map(t => `${SHORT[t]} = ${TYPE_LABEL[t]}`).join(' · ')}. Match Report en puntverloop gelden voor beide ploegen. Puntverloop is enkel beschikbaar uit een .dvw-bestand.</p>
      </section>
    </>
  );
}
