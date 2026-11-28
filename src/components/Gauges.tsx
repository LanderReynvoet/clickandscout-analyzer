// Kleine vaste visuals: waarde t.o.v. doel, vlinderdiagram, fase-vergelijking per speler, setfases.
import { pctFmt } from '../lib/analysis.ts';
import type { PhaseGap } from '../lib/focus.ts';

/** Horizontale balk 0..100% met doelmarkering. */
export function TargetBar({ value, target, higherIsBetter = true, max = 1 }: { value: number; target: number; higherIsBetter?: boolean; max?: number }) {
  const ok = higherIsBetter ? value >= target : value <= target;
  const w = (v: number) => `${Math.max(0, Math.min(100, (100 * v) / max))}%`;
  return (
    <div className="targetbar" role="img" aria-label={`waarde ${pctFmt(value)}, doel ${pctFmt(target)}`}>
      <div className="track"><div className="fill" style={{ width: w(value), background: ok ? 'var(--good)' : 'var(--critical)' }} /><div className="mark" style={{ left: w(target) }} title={`doel ${pctFmt(target)}`} /></div>
      <div className="small ink2">{pctFmt(value)} <span className="muted">· doel {higherIsBetter ? '≥' : '≤'} {pctFmt(target)}</span></div>
    </div>
  );
}

export interface ButterflyRow { label: string; a: number | null; b: number | null; fmt?: (v: number) => string; higherIsBetter?: boolean }
/** Twee ploegen naast elkaar: balken lopen vanuit het midden naar buiten; beste waarde vet. */
export function Butterfly({ rows, left, right }: { rows: ButterflyRow[]; left: string; right: string }) {
  return (
    <div className="butterfly">
      <div className="bf-head"><span className="bf-l">{left}</span><span /><span className="bf-r">{right}</span></div>
      {rows.map(r => {
        const max = Math.max(Math.abs(r.a ?? 0), Math.abs(r.b ?? 0), 1e-9);
        const fmt = r.fmt ?? ((v: number) => String(v));
        const better = r.a == null || r.b == null || r.a === r.b ? 0 : (r.a > r.b) === (r.higherIsBetter ?? true) ? -1 : 1;
        return (
          <div className="bf-row" key={r.label}>
            <div className="bf-side bf-l"><span className={better === -1 ? 'bf-val best' : 'bf-val'}>{r.a == null ? '–' : fmt(r.a)}</span><div className="bf-bar" style={{ width: `${(100 * Math.abs(r.a ?? 0)) / max}%`, background: 'var(--s2)' }} /></div>
            <div className="bf-label">{r.label}</div>
            <div className="bf-side bf-r"><div className="bf-bar" style={{ width: `${(100 * Math.abs(r.b ?? 0)) / max}%`, background: 'var(--s1)' }} /><span className={better === 1 ? 'bf-val best' : 'bf-val'}>{r.b == null ? '–' : fmt(r.b)}</span></div>
          </div>
        );
      })}
    </div>
  );
}

/** Per speler: efficiëntie na positieve receptie (●) vs. transitie/negatieve receptie (○), verbonden door een lijn. */
export function PhaseGapChart({ gaps }: { gaps: PhaseGap[] }) {
  const lo = -0.4, hi = 1, W = 520, rowH = 30, L = 150, R = 16, H = gaps.length * rowH + 34;
  const X = (v: number) => L + ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * (W - L - R);
  return (
    <div className="court-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Aanvalsefficiëntie per fase per speler">
        {[-0.2, 0, 0.2, 0.4, 0.6, 0.8, 1].map(t => (
          <g key={t}><line x1={X(t)} x2={X(t)} y1={18} y2={H - 6} stroke={t === 0 ? 'var(--axis)' : 'var(--grid)'} /><text x={X(t)} y={12} fontSize={10} textAnchor="middle" fill="var(--muted)">{Math.round(t * 100)}%</text></g>
        ))}
        {gaps.map((g, i) => {
          const y = 34 + i * rowH;
          return (
            <g key={g.number}>
              <text x={0} y={y + 4} fontSize={12} fill="var(--ink)">#{g.number} {g.name.length > 16 ? g.name.slice(0, 15) + '…' : g.name}</text>
              {g.pos.n > 0 && g.neg.n > 0 && <line x1={X(g.pos.eff)} x2={X(g.neg.eff)} y1={y} y2={y} stroke="var(--axis)" strokeWidth={2} />}
              {g.pos.n > 0 && <circle cx={X(g.pos.eff)} cy={y} r={6} fill="var(--s1)" stroke="var(--surface)" strokeWidth={2}><title>{`Na pos. receptie: ${pctFmt(g.pos.eff)} eff., ${pctFmt(g.pos.kill)} kill (${g.pos.n})`}</title></circle>}
              {g.neg.n > 0 && <circle cx={X(g.neg.eff)} cy={y} r={6} fill="var(--surface)" stroke="var(--s2)" strokeWidth={2.5}><title>{`Transitie/neg. receptie: ${pctFmt(g.neg.eff)} eff., ${pctFmt(g.neg.kill)} kill (${g.neg.n})`}</title></circle>}
            </g>
          );
        })}
      </svg>
      <div className="legend"><span><span className="dot" style={{ background: 'var(--s1)' }} />Na positieve receptie</span><span><span className="dot" style={{ border: '2px solid var(--s2)' }} />Transitie / negatieve receptie</span><span className="muted">efficiëntie = (punt − fout − geblokt) / aanvallen</span></div>
    </div>
  );
}

/** Setfases: punten voor/tegen per stuk van de set, als gespiegelde balken met saldo. */
export function SegmentBars({ segs }: { segs: { label: string; for: number; against: number }[] }) {
  const max = Math.max(1, ...segs.flatMap(s => [s.for, s.against]));
  return (
    <div className="segbars">
      {segs.map(s => {
        const d = s.for - s.against;
        return (
          <div key={s.label} className="segrow">
            <span className="seglabel">{s.label}</span>
            <div className="segside l"><span className="small">{s.against}</span><div style={{ width: `${(100 * s.against) / max}%`, background: 'var(--s2)' }} /></div>
            <div className="segside r"><div style={{ width: `${(100 * s.for) / max}%`, background: 'var(--s1)' }} /><span className="small">{s.for}</span></div>
            <span className={`segdiff ${d > 0 ? 'icon-good' : d < 0 ? 'icon-warn' : 'muted'}`}>{d > 0 ? '+' : ''}{d}</span>
          </div>
        );
      })}
      <div className="legend"><span><span className="swatch" style={{ background: 'var(--s2)' }} />tegen</span><span><span className="swatch" style={{ background: 'var(--s1)' }} />voor</span><span className="muted">fases tussen de technische time-outs (8, 16, 21 punten)</span></div>
    </div>
  );
}
