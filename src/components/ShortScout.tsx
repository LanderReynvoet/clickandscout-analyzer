// Korte, afdrukbare scouting met blokken per rol.
import { Fragment, useMemo } from 'react';
import type { TeamMatch } from '../lib/analysis.ts';
import { dateFmt } from '../lib/analysis.ts';
import { shortScout } from '../lib/shortScout.ts';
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
            <div className="card sblock" key={b.title}>
              <h3>{b.title}</h3>
              <div className="muted small">{b.who}</div>
              <ul>{b.points.map((p, i) => <li key={i}><Rich text={p} /></li>)}</ul>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
