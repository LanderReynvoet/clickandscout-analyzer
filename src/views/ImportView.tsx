import { useRef, useState } from 'react';
import type { Match } from '../model/types.ts';
import type { ImportResult } from '../lib/importer.ts';
import { mergeIntoMatches } from '../lib/merge.ts';
import type { Tab } from '../App.tsx';

const TYPE_LABEL: Record<string, string> = {
  matchReport: 'Match Report', generalStatistics: 'General Statistics', attackStatistics: 'Attack Statistics', teamReception: 'Team Reception',
  teamDistribution: 'Team Distribution', teamAttackDirections: 'Team Attack Directions', playerAttackDirections: 'Player Attack Directions',
  playerAttackDirectionsByType: 'Player Attack Directions by type', playerServeDirections: 'Player Serve Directions',
};
export { TYPE_LABEL };

export function ImportView({ existing, onImported, go }: { existing: Match[]; onImported: (ms: Match[]) => Promise<void>; go: (t: Tab, id?: string) => void }) {
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState<{ done: number; total: number; name: string } | null>(null);
  const [results, setResults] = useState<ImportResult[]>([]);
  const [saved, setSaved] = useState<Match[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null), dirRef = useRef<HTMLInputElement>(null);

  async function handle(files: File[]) {
    setResults([]); setSaved(null);
    setBusy({ done: 0, total: 0, name: 'PDF-lezer laden…' });
    const { expandFiles, parseItems } = await import('../lib/importer.ts'); // pdf.js pas laden wanneer nodig
    const items = await expandFiles(files);
    if (!items.length) { setBusy(null); setResults([{ name: '—', error: 'Geen PDF-bestanden gevonden (verwacht: Click&Scout-PDF\'s, een map of een zip).' }]); return; }
    setBusy({ done: 0, total: items.length, name: '' });
    const res = await parseItems(items, (done, total, name) => setBusy({ done, total, name }));
    setBusy(null);
    setResults(res);
    const reports = res.map(r => r.report).filter(Boolean) as NonNullable<ImportResult['report']>[];
    if (reports.length) {
      const merged = mergeIntoMatches(existing, reports);
      const ids = new Set(reports.map(r => merged.find(m => m.reports.includes(r))?.id));
      const touched = merged.filter(m => ids.has(m.id));
      await onImported(touched);
      setSaved(touched);
    }
  }

  async function entriesToFiles(dt: DataTransfer): Promise<File[]> {
    const out: File[] = [];
    const walk = async (e: FileSystemEntry): Promise<void> => {
      if (e.isFile) out.push(await new Promise<File>((res, rej) => (e as FileSystemFileEntry).file(res, rej)));
      else if (e.isDirectory) {
        const reader = (e as FileSystemDirectoryEntry).createReader();
        let batch: FileSystemEntry[];
        do { batch = await new Promise((res, rej) => reader.readEntries(res, rej)); for (const c of batch) await walk(c); } while (batch.length);
      }
    };
    const entries = [...dt.items].map(i => i.webkitGetAsEntry?.()).filter(Boolean) as FileSystemEntry[];
    if (!entries.length) return [...dt.files];
    for (const e of entries) await walk(e);
    return out;
  }

  const okCount = results.filter(r => r.report).length;
  return (
    <>
      <section className="card">
        <h2>Click&amp;Scout-rapporten importeren</h2>
        <p className="ink2">Sleep PDF's, een volledige matchmap (met submappen) of een zip-bestand hierheen. Alles wordt <strong>lokaal in je browser</strong> verwerkt — er wordt niets geüpload. Rapporten van dezelfde match worden automatisch samengevoegd.</p>
        <div className={`dropzone${over ? ' over' : ''}`}
          onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={async e => { e.preventDefault(); setOver(false); handle(await entriesToFiles(e.dataTransfer)); }}>
          <p><strong>Sleep bestanden of mappen hierheen</strong></p>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button className="primary" onClick={() => fileRef.current?.click()} disabled={!!busy}>PDF's of zip kiezen</button>
            <button onClick={() => dirRef.current?.click()} disabled={!!busy}>Map kiezen</button>
          </div>
          <input ref={fileRef} type="file" multiple accept=".pdf,.zip" hidden onChange={e => e.target.files && handle([...e.target.files])} />
          <input ref={dirRef} type="file" multiple hidden {...{ webkitdirectory: '' }} onChange={e => e.target.files && handle([...e.target.files])} />
        </div>
        {busy && (
          <div style={{ marginTop: 12 }}>
            <div className="progress"><div style={{ width: `${(100 * busy.done) / Math.max(1, busy.total)}%` }} /></div>
            <p className="small muted">Verwerken {busy.done}/{busy.total} {busy.name.split('/').pop()}</p>
          </div>
        )}
        <details style={{ marginTop: 12 }} className="small ink2">
          <summary>Welke rapporten worden ondersteund?</summary>
          <p>Match Report, General Statistics en Attack Statistics worden volledig uitgelezen (met controles op de sommen). Aanvals- en opslagrichtingen (pijlen) worden via beeldanalyse herkend; ~97% van de pijlen wordt gevonden. Team Reception en Team Distribution worden herkend maar hun cijfers (in de veldafbeeldingen) worden nog niet uitgelezen.</p>
        </details>
      </section>

      {results.length > 0 && (
        <section className="card">
          <div className="row spread"><h2>Resultaat: {okCount}/{results.length} bestanden verwerkt</h2>
            {saved && saved.length > 0 && <div className="row">{saved.map(m => <button key={m.id} onClick={() => go('match', m.id)}>Bekijk {m.header.home} – {m.header.away} ({m.header.label})</button>)}</div>}
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Bestand</th><th className="l">Rapport</th><th className="l">Ploeg</th><th className="l">Match</th><th>Controles</th></tr></thead>
              <tbody>
                {results.map((r, i) => {
                  const bad = r.report?.checks.filter(c => !c.ok) ?? [];
                  return (
                    <tr key={i}>
                      <td className="l">{r.name.split('/').slice(-2).join('/')}</td>
                      <td className="l">{r.report ? TYPE_LABEL[r.report.type] : <span className="icon-warn">{r.error}</span>}</td>
                      <td className="l">{r.report?.team ?? (r.report ? 'beide' : '')}</td>
                      <td className="l">{r.report && `${r.report.header.home} – ${r.report.header.away}, ${r.report.header.date} ${r.report.header.time}`}</td>
                      <td title={bad.map(b => b.msg).join('\n')}>{r.report && (bad.length ? <span className="icon-warn">{bad.length} ⚠</span> : <span className="icon-good">✓ {r.report.checks.length}</span>)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
