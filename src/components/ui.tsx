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

export function Insights({ items, max = 4 }: { items: Insight[]; max?: number }) {
  if (!items.length) return <p className="muted">Nog te weinig data voor inzichten.</p>;
  const icon = { good: '▲', warn: '●', info: '◆' } as const;
  const lab = { good: 'sterk punt', warn: 'aandachtspunt', info: 'info' } as const;
  const li = (it: Insight, i: number) => (
    <li key={i}><span className={`icon-${it.level}`} aria-label={lab[it.level]} title={lab[it.level]}>{icon[it.level]}</span><span className="topic">{it.topic}</span><span>{it.text}</span></li>
  );
  const groups: [string, Insight[]][] = [['Aandachtspunten', items.filter(i => i.level === 'warn')], ['Sterke punten', items.filter(i => i.level === 'good')], ['Ter info', items.filter(i => i.level === 'info')]];
  return (
    <div>
      {groups.filter(([, xs]) => xs.length).map(([title, xs]) => (
        <div key={title} className="insight-group">
          <h4>{title} ({xs.length})</h4>
          <ul className="insights">{xs.slice(0, max).map(li)}</ul>
          {xs.length > max && <details className="more"><summary>Toon nog {xs.length - max}</summary><ul className="insights" style={{ marginTop: 8 }}>{xs.slice(max).map(li)}</ul></details>}
        </div>
      ))}
    </div>
  );
}

/** Klasse voor goed/slecht t.o.v. drempels (voor tabelcellen). */
export function tone(v: number | null | undefined, good: number, bad: number, higherIsBetter = true): string {
  if (v == null || !Number.isFinite(v)) return '';
  if (higherIsBetter) return v >= good ? 'good' : v <= bad ? 'bad' : '';
  return v <= good ? 'good' : v >= bad ? 'bad' : '';
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: { v: T; l: string }[]; onChange: (v: T) => void }) {
  return <div className="seg" role="group">{options.map(o => <button key={o.v} className={o.v === value ? 'active' : ''} onClick={() => onChange(o.v)}>{o.l}</button>)}</div>;
}

export function Empty({ children }: { children: ReactNode }) { return <div className="card empty">{children}</div>; }
