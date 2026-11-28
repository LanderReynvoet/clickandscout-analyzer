// Verkenner voor aanvals- en opslagrichtingen: veldjes per speler of rotatie, met filters.
import { useMemo, useState } from 'react';
import { arrowsOf, summarize, pctFmt, PHASE_LABEL, type TaggedArrow, type TeamMatch } from '../lib/analysis.ts';
import { Court, CourtLegend } from './Court.tsx';
import { Seg } from './ui.tsx';

type Mode = 'type' | 'phase' | 'rotation' | 'serve';
const MODE_LABEL: Record<Mode, string> = { type: 'Aanval per type', phase: 'Aanval per fase', rotation: 'Aanval per rotatie', serve: 'Opslag' };
const CAT_LABEL: Record<string, string> = { afterPosRec: PHASE_LABEL.afterPosRec, transNeg: PHASE_LABEL.transNeg };

export function Directions({ tms, player, modes = ['type', 'phase', 'rotation', 'serve'] }: { tms: TeamMatch[]; player?: number; modes?: Mode[] }) {
  const available = modes.filter(m => arrowsOf(tms, m).length > 0);
  const [mode, setMode] = useState<Mode>(available[0] ?? 'type');
  const [cat, setCat] = useState('');
  const [heat, setHeat] = useState(false);
  const all = useMemo(() => arrowsOf(tms, mode).filter(a => player == null || mode === 'rotation' || a.player === player), [tms, mode, player]);
  const cats = [...new Set(all.map(a => a.category))];
  const shown = cat && cats.includes(cat) ? all.filter(a => a.category === cat) : all;

  const groups = useMemo(() => {
    const g = new Map<string, { title: string; arrows: TaggedArrow[]; order: number }>();
    if (mode === 'rotation') {
      for (const r of ['S1', 'S2', 'S3', 'S4', 'S5', 'S6']) g.set(r, { title: `Rotatie ${r}`, arrows: [], order: Number(r[1]) });
      for (const a of shown) g.get(a.rotation ?? '')?.arrows.push(a);
    } else if (player != null) {
      for (const c of cats) g.set(c, { title: CAT_LABEL[c] ?? c, arrows: shown.filter(a => a.category === c), order: cats.indexOf(c) });
      if (cats.length > 1 && !cat) g.set('*', { title: 'Alles samen', arrows: shown, order: -1 });
    } else {
      for (const a of shown) {
        const k = String(a.player);
        if (!g.has(k)) g.set(k, { title: `#${a.player} ${a.playerName ?? ''}`, arrows: [], order: 0 });
        g.get(k)!.arrows.push(a);
      }
      for (const v of g.values()) v.order = -v.arrows.length;
    }
    return [...g.values()].filter(v => v.arrows.length).sort((a, b) => a.order - b.order);
  }, [shown, mode, player, cats, cat]);

  if (!available.length) return <p className="muted">Geen richtingsrapporten beschikbaar.</p>;
  const tot = summarize(shown);
  return (
    <div className="grid" style={{ gap: 12 }}>
      <div className="row spread no-print">
        <Seg value={mode} options={available.map(m => ({ v: m, l: MODE_LABEL[m] }))} onChange={m => { setMode(m); setCat(''); }} />
        <div className="row">
          {mode !== 'rotation' && cats.length > 1 && (
            <select value={cat} onChange={e => setCat(e.target.value)} aria-label="Categorie">
              <option value="">Alle {mode === 'serve' ? 'opslagtypes' : mode === 'type' ? 'aanvalstypes' : 'fases'}</option>
              {cats.map(c => <option key={c} value={c}>{CAT_LABEL[c] ?? c}</option>)}
            </select>
          )}
          <label className="small"><input type="checkbox" checked={heat} onChange={e => setHeat(e.target.checked)} /> eindzones tonen</label>
        </div>
      </div>
      <div className="row spread"><CourtLegend heat={heat} /><span className="small ink2">{tot.n} pijlen · punt {pctFmt(tot.kill)} · fout {pctFmt(tot.err)}</span></div>
      <div className="court-grid">
        {groups.map(g => {
          const s = summarize(g.arrows);
          return (
            <div key={g.title} className="court-cell">
              <h4><span>{g.title}</span><span className="muted small">{s.n} · {pctFmt(s.kill)} / {pctFmt(s.err)}</span></h4>
              <Court arrows={g.arrows} heat={heat} compact title={`${g.title}: ${s.n} pijlen`} />
            </div>
          );
        })}
      </div>
      <p className="small muted">Pijlen worden via beeldanalyse uit de PDF's gehaald (~97% herkend). Groen = punt, rood = fout, grijs = bal blijft in spel. Cijfers rechts: aantal · punt% / fout%.</p>
    </div>
  );
}
