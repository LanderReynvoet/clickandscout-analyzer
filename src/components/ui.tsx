// Kleine gedeelde UI-bouwstenen.
import type { ReactNode } from 'react';
import { SYMBOLS, type SkillLine, type Sym } from '../model/types.ts';
import type { Insight } from '../lib/insights.ts';

export const SYM_VAR: Record<Sym, string> = { '=': '--sym-eq', '/': '--sym-slash', '-': '--sym-minus', '!': '--sym-excl', '+': '--sym-plus', '#': '--sym-hash' };
export const SYM_LABEL: Record<Sym, string> = { '=': 'fout', '/': '/', '-': '-', '!': '!', '+': '+', '#': '#' };

export function Tile({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) {
  return <div className="tile"><div className="label">{label}</div><div className="value">{value}</div>{sub != null && <div className="sub">{sub}</div>}</div>;
}

export function SymBar({ line, width = 160 }: { line?: SkillLine | null; width?: number }) {
  if (!line || !line.tot) return <span className="muted">–</span>;
  const tip = SYMBOLS.map(s => `${s} ${line.c[s]}`).join('  ');
  return (
    <div className="symbar" style={{ width }} title={`${tip}  (tot ${line.tot})`} aria-label={tip}>
      {SYMBOLS.filter(s => line.c[s] > 0).map(s => <div key={s} style={{ flex: line.c[s], background: `var(${SYM_VAR[s]})` }} />)}
    </div>
  );
}

export function SymLegend() {
  return (
    <div className="legend">
      {SYMBOLS.map(s => <span key={s}><span className="swatch" style={{ background: `var(${SYM_VAR[s]})` }} />{s}</span>)}
      <span className="muted">= slechtst … # best (zie legende Click&Scout)</span>
    </div>
  );
}

export function Insights({ items }: { items: Insight[] }) {
  if (!items.length) return <p className="muted">Nog te weinig data voor inzichten.</p>;
  const icon = { good: '▲', warn: '●', info: '◆' } as const;
  const lab = { good: 'sterk punt', warn: 'aandachtspunt', info: 'info' } as const;
  return (
    <ul className="insights">
      {items.map((it, i) => (
        <li key={i}><span className={`icon-${it.level}`} aria-label={lab[it.level]} title={lab[it.level]}>{icon[it.level]}</span><span className="topic">{it.topic}</span><span>{it.text}</span></li>
      ))}
    </ul>
  );
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: { v: T; l: string }[]; onChange: (v: T) => void }) {
  return <div className="seg" role="group">{options.map(o => <button key={o.v} className={o.v === value ? 'active' : ''} onClick={() => onChange(o.v)}>{o.l}</button>)}</div>;
}

export function Empty({ children }: { children: ReactNode }) { return <div className="card empty">{children}</div>; }
