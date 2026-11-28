// Volleybalveld (liggend, net in het midden) met pijlen en optionele eindzone-heatmap.
import { useId } from 'react';
import type { Arrow } from '../model/types.ts';
import { endCell } from '../lib/analysis.ts';

const W = 360, H = 180, PAD = 24;
const OUT: Record<Arrow['outcome'], string> = { point: 'var(--good)', error: 'var(--critical)', continue: 'var(--muted)' };
export const OUTCOME_LABEL: Record<Arrow['outcome'], string> = { point: 'Punt', error: 'Fout', continue: 'In spel' };

export function Court({ arrows, heat = false, title, compact = false }: { arrows: Arrow[]; heat?: boolean; title?: string; compact?: boolean }) {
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
        {arrows.map((a, i) => (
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

export function CourtLegend({ heat }: { heat?: boolean }) {
  return (
    <div className="legend">
      {(['point', 'error', 'continue'] as const).map(o => <span key={o}><span className="swatch" style={{ background: OUT[o] }} />{OUTCOME_LABEL[o]}</span>)}
      <span className="muted">Bolletje = startpunt; aanvaller/serveerder links, net in het midden{heat ? ' · % = aandeel eindpunten per zone' : ''}</span>
    </div>
  );
}
