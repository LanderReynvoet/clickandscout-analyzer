// Volleybalveld (liggend, net in het midden) met pijlen en optionele eindzone-heatmap.
import { useId } from 'react';
import type { Arrow } from '../model/types.ts';
import { endCell } from '../lib/analysis.ts';

const W = 360, H = 180, PAD = 24;
const OUT: Record<Arrow['outcome'], string> = { point: 'var(--good)', error: 'var(--critical)', continue: 'var(--muted)' };
export const OUTCOME_LABEL: Record<Arrow['outcome'], string> = { point: 'Punt', error: 'Fout', continue: 'In spel' };

export function Court({ arrows, heat = false, title, compact = false, dots = false }: { arrows: Arrow[]; heat?: boolean; title?: string; compact?: boolean; dots?: boolean }) {
  const id = useId().replace(/:/g, '');
  const X = (x: number) => x * W, Y = (y: number) => y * H;
  const cells = Array.from({ length: 9 }, () => 0);
  let inCourt = 0;
  if (heat) for (const a of arrows) { const c = endCell(a); if (c) { cells[c.depth * 3 + c.lane]++; inCourt++; } }
  const max = Math.max(1, ...cells);
  return (
    <div className="court-wrap">
      <svg viewBox={`${-PAD} ${-PAD} ${W + 2 * PAD} ${H + 2 * PAD}`} role="img" aria-label={title ?? `Veld met ${arrows.length} pijlen`}>
        <defs>
          {(['point', 'error', 'continue'] as const).map(o => (
            <marker key={o} id={`${id}-${o}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth={compact ? 5 : 6} markerHeight={compact ? 5 : 6} orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" fill={OUT[o]} />
            </marker>
          ))}
        </defs>
        <rect x={0} y={0} width={W} height={H} fill="var(--court)" stroke="var(--court-line)" strokeWidth={1.2} />
        {heat && cells.map((n, i) => {
          const depth = Math.floor(i / 3), lane = i % 3;
          const x = W / 2 + (depth * W) / 6, y = (lane * H) / 3;
          return (
            <g key={i}>
              <rect x={x} y={y} width={W / 6} height={H / 3} fill="var(--accent)" opacity={n ? 0.08 + 0.5 * (n / max) : 0} />
              {n > 0 && <text x={x + W / 12} y={y + H / 6 + 4} textAnchor="middle" fontSize={11} fill="var(--ink-2)">{Math.round((100 * n) / Math.max(1, inCourt))}%</text>}
            </g>
          );
        })}
        <line x1={W / 3} y1={0} x2={W / 3} y2={H} stroke="var(--court-line)" strokeWidth={0.8} />
        <line x1={(2 * W) / 3} y1={0} x2={(2 * W) / 3} y2={H} stroke="var(--court-line)" strokeWidth={0.8} />
        <line x1={W / 2} y1={-8} x2={W / 2} y2={H + 8} stroke="var(--net)" strokeWidth={2.5} />
        {dots && (() => {
          // fijnmazige heatmap (6 x 6 vakken op de helft van de tegenstander) met elk eindpunt als bolletje
          const g = Array.from({ length: 36 }, () => 0);
          for (const a of arrows) if (a.x2 >= 0.5 && a.x2 <= 1 && a.y2 >= 0 && a.y2 <= 1) g[Math.min(5, Math.floor((a.x2 - 0.5) * 12)) * 6 + Math.min(5, Math.floor(a.y2 * 6))]++;
          const mx = Math.max(1, ...g);
          return <>
            {g.map((n, i) => n ? <rect key={i} x={W / 2 + Math.floor(i / 6) * W / 12} y={(i % 6) * H / 6} width={W / 12} height={H / 6} fill="var(--accent)" opacity={0.08 + 0.45 * n / mx} /> : null)}
            {arrows.map((a, i) => a.x1 !== a.x2 || a.y1 !== a.y2 ? <line key={'l' + i} x1={X(a.x1)} y1={Y(a.y1)} x2={X(a.x2)} y2={Y(a.y2)} stroke={OUT[a.outcome]} strokeWidth={1} opacity={arrows.length > 60 ? 0.25 : 0.5} /> : null)}
            {arrows.map((a, i) => <circle key={'d' + i} cx={X(a.x2)} cy={Y(a.y2)} r={2.6} fill={OUT[a.outcome]} opacity={0.85} stroke="var(--surface)" strokeWidth={0.6}><title>{OUTCOME_LABEL[a.outcome]}</title></circle>)}
          </>;
        })()}
        {!dots && arrows.map((a, i) => (
          <g key={i} opacity={heat ? 0.3 : 0.9}>
            <line x1={X(a.x1)} y1={Y(a.y1)} x2={X(a.x2)} y2={Y(a.y2)} stroke={OUT[a.outcome]} strokeWidth={compact ? 1.2 : 1.6} markerEnd={`url(#${id}-${a.outcome})`}>
              <title>{OUTCOME_LABEL[a.outcome]}</title>
            </line>
            <circle cx={X(a.x1)} cy={Y(a.y1)} r={compact ? 2 : 2.5} fill={OUT[a.outcome]} />
          </g>
        ))}
      </svg>
    </div>
  );
}

export function CourtLegend({ heat, dots }: { heat?: boolean; dots?: boolean }) {
  return (
    <div className="legend">
      {(['point', 'error', 'continue'] as const).map(o => <span key={o}><span className="swatch" style={{ background: OUT[o] }} />{OUTCOME_LABEL[o]}</span>)}
      {!dots && <span className="muted">Bolletje = startpunt; aanvaller/serveerder links, net in het midden{heat ? ' · % = aandeel eindpunten per zone' : ''}</span>}
    </div>
  );
}
