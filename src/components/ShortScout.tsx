// Korte, afdrukbare scouting met blokken per rol.
import { Fragment, useMemo } from 'react';
import type { TeamMatch } from '../lib/analysis.ts';
import { dateFmt } from '../lib/analysis.ts';
import { shortScout, type Visual, type Zones } from '../lib/shortScout.ts';
import { GROUPS } from './Patterns.tsx';
import { Court } from './Court.tsx';
import { hasActs } from '../lib/patterns.ts';

/** tekst met **bold** */
export function Rich({ text }: { text: string }) {
  return <>{text.split('**').map((t, i) => (i % 2 ? <strong key={i}>{t}</strong> : <Fragment key={i}>{t}</Fragment>))}</>;
}

export function ShortScout({ tms, team, label, onBack }: { tms: TeamMatch[]; team: string; label: string; onBack: () => void }) {
  const blocks = useMemo(() => shortScout(tms), [tms]);
  return (
    <div className="short-scout">
      <section className="card">
        <div className="row spread">
          <div>
            <h2 style={{ margin: 0 }}>Scouting · {team}{label ? ` · ${label}` : ''}</h2>
            <span className="muted small">{tms.length} match(en): {tms.map(t => `${dateFmt(t.date)} vs ${t.opp}`).join(', ')}</span>
            <div className="small legend-line"><span className="lg good" />kans voor ons <span className="lg bad" />opletten · S1–S6 = positie van hun spelverdeler · tussen haakjes = aantal keer · bleek = weinig data</div>
          </div>
          <div className="row no-print">
            <button onClick={onBack}>Volledig rapport</button>
            <button onClick={() => window.print()}>Afdrukken / PDF</button>
          </div>
        </div>
      </section>
      {!hasActs(tms) ? <section className="card"><p className="small muted">Deze korte scouting vraagt .dvw-bestanden van de matchen van deze tegenstander (eventueel opnieuw importeren).</p></section> : (
        <section className="sgrid">
          {blocks.map(b => (
            <div className={`card sblock${b.visual && ['attackerCourts', 'servers', 'court'].includes(b.visual.kind) ? ' span-all' : ''}`} key={b.title}>
              <div className="sblock-head"><h3>{b.title}</h3><span className="who">{b.who}</span></div>
              {b.visual?.kind === 'court' ? (
                <div className="split">
                  <div className="split-vis"><Vis v={b.visual} /></div>
                  <ul className="concl">{b.points.map((p, i) => <li key={i}><Rich text={p} /></li>)}</ul>
                </div>
              ) : <>
                {b.points.length > 0 && <ul className="concl">{b.points.map((p, i) => <li key={i}><Rich text={p} /></li>)}</ul>}
                {b.visual && <Vis v={b.visual} />}
              </>}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

const LAYOUT = [4, 3, 2, 5, 6, 1];
const pct = (v: number) => `${Math.round(v * 100)}%`;
const mix = (c: string, a: number) => `color-mix(in srgb, ${c} ${Math.round(a)}%, transparent)`;

/** klein veld (net boven): 4-3-2 / 5-6-1 */
function MiniCourt({ cells, small = false }: { cells: Record<number, { bg?: string; main?: string; sub?: string }>; small?: boolean }) {
  const front = [4, 3, 2].some(z => cells[z]?.main);
  return (
    <div className={`mcourt${small ? ' small' : ''}`}>
      <div className="net" />
      {!front && <div className="front-gap">voorzone</div>}
      {(front ? LAYOUT : [5, 6, 1]).map(z => { const c = cells[z] ?? {}; return <div key={z} style={{ background: c.bg }}><span className="zn">{z}</span>{c.main && <strong>{c.main}</strong>}{c.sub && <span className="zs">{c.sub}</span>}</div>; })}
    </div>
  );
}
function shareCells(z: Zones) {
  const tot = Object.values(z).reduce((a, b) => a + b, 0), mx = Math.max(1, ...Object.values(z));
  return Object.fromEntries(LAYOUT.map(k => [k, z[k] ? { bg: mix('var(--accent)', 15 + 70 * z[k] / mx), main: pct(z[k] / tot) } : {}]));
}
const DIRS = [{ k: 'lijn', c: 'var(--s1)' }, { k: 'diagonaal', c: 'var(--s2)' }, { k: 'midden', c: 'var(--s3)' }];

function Vis({ v }: { v: Visual }) {
  switch (v.kind) {
    case 'servers': return (
      <div className="vgrid">{v.items.map(s => (
        <div key={s.label} className={`vitem${s.n < 8 ? ' low' : ''}`}>
          <div className="vhead"><strong>{s.label}</strong><span className={`badge t-${s.type.replace(/\W/g, '')}`}>{s.type}</span></div>
          {s.arrows.length >= 3 ? <Court compact arrows={s.arrows.map(a => ({ ...a, outcome: 'continue' as const }))} title={`Opslagen van ${s.label}`} /> : <MiniCourt small cells={shareCells(s.ends)} />}
          <div className="small muted">{s.ace} {s.ace === 1 ? 'ace' : 'aces'} · {s.err} {s.err === 1 ? 'fout' : 'fouten'} · {s.n} opslagen</div>
        </div>
      ))}</div>
    );
    case 'attackerCourts': return (
      <div className="vgrid wide">{v.items.map(a => (
        <div key={a.label} className={`vitem${a.n < 6 ? ' low' : ''}`}>
          <div className="vhead"><strong>{a.label}</strong><span className="small muted">{a.role}</span><span className="small">kill <strong>{pct(a.kill)}</strong></span></div>
          <DirCourt dirs={a.dirs} />
          <div className="small">{a.n < 6 && <span className="muted">weinig data · </span>}{a.dirs[0] && <>1e: <strong>{a.dirs[0].cat} {pct(a.dirs[0].share)}</strong></>}{a.dirs[1] && <> · 2e: {a.dirs[1].cat} {pct(a.dirs[1].share)}</>} <span className="muted">({a.n})</span></div>
        </div>
      ))}<div className="small muted" style={{ gridColumn: '1 / -1' }}>Aanvaller links, net in het midden. Dikke pijl = dominante richting, stippellijn = backup (gemiddelde van die aanvallen).</div></div>
    );
    case 'blockRot': return (
      <div>{v.items.map(r => (
        <div key={r.rot} className="brot">
          <strong>S{r.rot}</strong>
          {r.front.map((f, i) => <span key={i} className={f.tag ?? ''}>{f.label}</span>)}
        </div>
      ))}<div className="small muted">Rood = sterkste blokker (vermijden), groen = zwakste (daar aanvallen). Meest voorkomende voorlijn per rotatie.</div></div>
    );
    case 'recRot': return (
      <div className="vgrid">{v.items.map(r => (
        <div key={r.rot} className="vitem">
          <div className="vhead"><strong>S{r.rot}</strong></div>
          <RecCourt players={r.players} />
        </div>
      ))}<div className="small muted" style={{ gridColumn: '1 / -1' }}>Hun veld, net bovenaan. Elke ontvanger staat in de zone waar hij/zij meestal ontvangt, met % positieve receptie. Rood = zwakste ontvanger: daar op serveren.</div></div>
    );
    case 'attackers': return (
      <div>{v.items.map(a => { const tot = DIRS.reduce((x, d) => x + (a.dirs[d.k] ?? 0), 0) || 1; return (
        <div key={a.label} className="stack-row">
          <span><strong>{a.label}</strong> <span className="muted small">({a.n})</span></span>
          <div className="stack">{DIRS.filter(d => a.dirs[d.k]).map(d => <span key={d.k} style={{ width: `${100 * a.dirs[d.k] / tot}%`, background: d.c }}>{a.dirs[d.k] / tot >= 0.2 ? pct(a.dirs[d.k] / tot) : ''}</span>)}</div>
          <span className="small">kill <strong>{pct(a.kill)}</strong></span>
        </div>
      ); })}
      <div className="legend">{DIRS.map(d => <span key={d.k}><span className="swatch" style={{ background: d.c }} />{d.k}</span>)}</div></div>
    );
    case 'court': {
      const ok = (z: number) => (v.counts[z] ?? 0) >= 4;
      const vals = LAYOUT.filter(ok).map(z => v.values[z]), avg = vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length);
      const cells = Object.fromEntries(LAYOUT.map(z => { const x = v.values[z]; if (x == null) return [z, {}]; if (!ok(z)) return [z, { sub: `${v.counts[z]}×` }];
        const target = v.lowGood ? x < avg - 0.05 : x > avg + 0.05, strong = v.lowGood ? x > avg + 0.05 : x < avg - 0.05;
        return [z, { bg: target ? mix('var(--good)', 45) : strong ? mix('var(--critical)', 30) : 'var(--surface-2)', main: pct(x), sub: `${v.counts[z]}×` }]; }));
      return <div><div className="small muted" style={{ marginBottom: 4 }}>{v.title}</div><MiniCourt cells={cells} /><div className="small muted">Groen = hier zijn wij in het voordeel.</div></div>;
    }
    case 'rotations': return (
      <div className="rbars">{[1, 6, 5, 4, 3, 2].map(r => { const o = v.items.find(x => x.rot === r); if (!o) return null;
        const best = Math.max(...v.items.map(x => x.v)), worst = Math.min(...v.items.map(x => x.v));
        return <div key={r}><span className="rl">S{r}</span><div className="bar"><i style={{ width: `${o.v * 100}%`, background: o.v === best ? 'var(--critical)' : o.v === worst ? 'var(--good)' : 'var(--accent)' }} /></div><span className="small">{o.v === best || o.v === worst ? <strong>{pct(o.v)}</strong> : pct(o.v)}</span></div>; })}
        <p className="small muted rnote">Punten gewonnen per rotatie. Rood = hun sterkste (opletten), groen = hun zwakste (kans voor ons).</p></div>
    );
    case 'rotZones': case 'passZones': return (
      <div>{(v.items as { n: number; zones: Record<string, number>; player: string; rot?: number; q?: string }[]).map(r => { const tot = GROUPS.reduce((s, g) => s + g.zones.reduce((a, z) => a + (r.zones[z] ?? 0), 0), 0) || 1; return (
        <div key={r.rot ?? r.q} className="stack-row">
          <span><strong>{r.rot != null ? `S${r.rot}` : r.q}</strong> <span className="muted small">({r.n})</span></span>
          <div className="stack">{GROUPS.map(g => ({ g, n: g.zones.reduce((a, z) => a + (r.zones[z] ?? 0), 0) })).filter(x => x.n).map(({ g, n }) => <span key={g.g} style={{ width: `${100 * n / tot}%`, background: g.c }}>{n / tot >= 0.2 ? pct(n / tot) : ''}</span>)}</div>
          <span className="small">{r.player}</span>
        </div>
      ); })}
      <div className="legend">{GROUPS.map(g => <span key={g.g}><span className="swatch" style={{ background: g.c }} />{g.g}</span>)}<span>· rechts: wie de bal het vaakst krijgt</span></div></div>
    );
    case 'block': {
      const slots = ['pos 4', 'pos 3', 'pos 2'];
      return <div className="frontrow">{slots.map(sl => (
        <div key={sl} style={{ background: v.best?.slot === sl ? mix('var(--critical)', 30) : v.weak?.slot === sl ? mix('var(--good)', 40) : 'var(--surface-2)' }}>
          <span className="zs">{sl}</span>
          {v.best?.slot === sl && <><strong>{v.best.label}</strong><span className="zs">sterkste blok: vermijden</span></>}
          {v.weak?.slot === sl && <><strong>{v.weak.label}</strong><span className="zs">zwakste blok: hier aanvallen</span></>}
        </div>
      ))}<div className="netline">net · hun voorlijn</div></div>;
    }
  }
}

const CW = 200, CH = 100;
function DirCourt({ dirs }: { dirs: { cat: string; share: number; x1: number; y1: number; x2: number; y2: number }[] }) {
  const X = (x: number) => Math.max(0, Math.min(1, x)) * CW, Y = (y: number) => Math.max(0, Math.min(1, y)) * CH;
  return (
    <svg viewBox={`-8 -8 ${CW + 16} ${CH + 16}`} className="dircourt" role="img" aria-label={dirs.map(d => `${d.cat} ${pct(d.share)}`).join(', ')}>
      <defs>{['a', 'b'].map((k, i) => <marker key={k} id={`dm-${k}`} viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill={i ? 'var(--s2)' : 'var(--s1)'} /></marker>)}</defs>
      <rect x={0} y={0} width={CW} height={CH} fill="var(--court)" stroke="var(--court-line)" strokeWidth={1} />
      <line x1={CW / 3} y1={0} x2={CW / 3} y2={CH} stroke="var(--court-line)" strokeWidth={0.6} />
      <line x1={(2 * CW) / 3} y1={0} x2={(2 * CW) / 3} y2={CH} stroke="var(--court-line)" strokeWidth={0.6} />
      <line x1={CW / 2} y1={-5} x2={CW / 2} y2={CH + 5} stroke="var(--net)" strokeWidth={2} />
      {[...dirs].reverse().map((d, ri) => { const i = dirs.length - 1 - ri; return (
        <g key={d.cat}>
          <line x1={X(d.x1)} y1={Y(d.y1)} x2={X(d.x2)} y2={Y(d.y2)} stroke={i ? 'var(--s2)' : 'var(--s1)'} strokeWidth={i ? 3 : 5} strokeDasharray={i ? '6 4' : undefined} markerEnd={`url(#dm-${i ? 'b' : 'a'})`} strokeLinecap="round" />
        </g>
      ); })}
    </svg>
  );
}
function RecCourt({ players }: { players: { label: string; n: number; pos: number; weak: boolean; zone: number | null }[] }) {
  const byZone = new Map<number, typeof players>();
  const free = [5, 6, 1, 4, 3, 2];
  for (const p of players) { let z = p.zone ?? free.find(f => !byZone.has(f)) ?? 6; if (byZone.has(z)) z = free.find(f => !byZone.has(f)) ?? z; byZone.set(z, [...(byZone.get(z) ?? []), p]); }
  return (
    <div className="mcourt">
      <div className="net" />
      {![4, 3, 2].some(z => byZone.has(z)) && <div className="front-gap">voorzone</div>}
      {([4, 3, 2].some(z => byZone.has(z)) ? LAYOUT : [5, 6, 1]).map(z => { const ps = byZone.get(z) ?? []; const weak = ps.some(p => p.weak);
        return <div key={z} style={{ background: weak ? mix('var(--critical)', 35) : ps.length ? 'var(--surface-2)' : undefined }}><span className="zn">{z}</span>
          {ps.map(p => <span key={p.label} className="rc"><strong>{p.label.split(' ')[0]}</strong> {pct(p.pos)} <span className="zs">({p.n})</span></span>)}</div>; })}
    </div>
  );
}
