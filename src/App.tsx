import logo from './assets/vckalken-logo.png';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Match } from './model/types.ts';
import { loadMatches, saveMatches, getOwnTeam, setOwnTeam, deleteMatch, clearAll } from './lib/db.ts';
import { allTeams, guessOwnTeam, matchLabels } from './lib/analysis.ts';
import { ImportView } from './views/ImportView.tsx';
import { SeasonView } from './views/SeasonView.tsx';
import { MatchView } from './views/MatchView.tsx';
import { PlayersView } from './views/PlayersView.tsx';
import { ScoutingView } from './views/ScoutingView.tsx';
import { DataView } from './views/DataView.tsx';
import { FocusView } from './views/FocusView.tsx';

export type Tab = 'season' | 'focus' | 'match' | 'players' | 'scouting' | 'import' | 'data';
const TABS: { id: Tab; label: string }[] = [
  { id: 'season', label: 'Seizoen' },
  { id: 'focus', label: 'Focuspunten' },
  { id: 'match', label: 'Match' },
  { id: 'players', label: 'Spelers' },
  { id: 'scouting', label: 'Tegenstander' },
  { id: 'import', label: 'Importeren' },
  { id: 'data', label: 'Data' },
];

export interface AppCtx {
  matches: Match[];
  own: string | null;
  label: string; // '' = alle
  go: (t: Tab, matchId?: string) => void;
}

function readHash(): { tab: Tab; id?: string } {
  const [t, id] = decodeURIComponent(location.hash.slice(1)).split('/');
  return { tab: (TABS.some(x => x.id === t) ? t : 'season') as Tab, id: id || undefined };
}

export default function App() {
  const [matches, setMatches] = useState<Match[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [{ tab, id }, setRoute] = useState(readHash);
  const [ownSel, setOwnSel] = useState<string | null>(getOwnTeam());
  const [label, setLabel] = useState('');
  const [theme, setTheme] = useState<'auto' | 'light' | 'dark'>(() => { try { return (localStorage.getItem('theme') as 'light' | 'dark') || 'auto'; } catch { return 'auto'; } });
  useEffect(() => {
    if (theme === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = theme;
    try { if (theme === 'auto') localStorage.removeItem('theme'); else localStorage.setItem('theme', theme); } catch { /* geen opslag */ }
  }, [theme]);
  const nextTheme = () => setTheme(t => (t === 'auto' ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'light' : 'dark') : t === 'dark' ? 'light' : 'dark'));
  const isDark = theme === 'dark' || (theme === 'auto' && typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches);

  useEffect(() => { loadMatches().then(m => { setMatches(m); setLoaded(true); if (!m.length) setRoute({ tab: 'import' }); }); }, []);
  useEffect(() => { const f = () => setRoute(readHash()); window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); }, []);

  const go = useCallback((t: Tab, mid?: string) => {
    const h = '#' + t + (mid ? '/' + encodeURIComponent(mid) : '');
    if (location.hash !== h) location.hash = h; else setRoute({ tab: t, id: mid });
    window.scrollTo(0, 0);
  }, []);

  const teams = useMemo(() => allTeams(matches), [matches]);
  const own = ownSel && teams.some(t => t.key === ownSel) ? ownSel : guessOwnTeam(matches);
  const labels = useMemo(() => matchLabels(matches), [matches]);

  const onImported = async (ms: Match[]) => { await saveMatches(ms); setMatches(await loadMatches()); };
  const onDelete = async (mid: string) => { await deleteMatch(mid); setMatches(await loadMatches()); };
  const onClear = async () => { await clearAll(); setMatches([]); };
  const ctx: AppCtx = { matches, own, label, go };

  return (
    <>
      <header className="app-header">
        <div className="brand">
          <img className="brand-logo" src={logo} alt="VC Kalken" />
          <h1>Scouting<span className="brand-sub">Matchanalyse uit Click&amp;Scout</span></h1>
        </div>
        <nav className="tabs" aria-label="Hoofdmenu">
          {TABS.map(t => <button key={t.id} className={tab === t.id ? 'active' : ''} onClick={() => go(t.id)}>{t.label}</button>)}
        </nav>
        <div className="header-filters">
        {teams.length > 0 && (<>
            <label>Eigen ploeg{' '}
              <select value={own ?? ''} onChange={e => { setOwnSel(e.target.value); setOwnTeam(e.target.value); }}>
                {teams.map(t => <option key={t.key} value={t.key}>{t.name}</option>)}
              </select>
            </label>
            {labels.length > 1 && (
              <label>Matchen{' '}
                <select value={label} onChange={e => setLabel(e.target.value)}>
                  <option value="">Alle</option>
                  {labels.map(l => <option key={l} value={l}>{l}</option>)}
                </select>
              </label>
            )}
        </>)}
          <button className="theme-toggle no-print" onClick={nextTheme} aria-label={isDark ? 'Lichte modus' : 'Donkere modus'} title={isDark ? 'Lichte modus' : 'Donkere modus'}>{isDark ? '☀︎ Licht' : '☾ Donker'}</button>
        </div>
      </header>
      <main>
        {!loaded ? <p className="muted">Laden…</p> :
          tab === 'import' ? <ImportView existing={matches} onImported={onImported} go={go} /> :
          tab === 'data' ? <DataView ctx={ctx} onDelete={onDelete} onClear={onClear} onImported={onImported} /> :
          !matches.length ? <div className="card empty"><h2>Nog geen matchen</h2><p>Importeer eerst Click&amp;Scout-PDF's of DataVolley-bestanden (.dvw).</p><button className="primary" onClick={() => go('import')}>Naar importeren</button></div> :
          tab === 'season' ? <SeasonView ctx={ctx} /> :
          tab === 'focus' ? <FocusView ctx={ctx} /> :
          tab === 'match' ? <MatchView ctx={ctx} matchId={id} /> :
          tab === 'players' ? <PlayersView ctx={ctx} playerId={id} /> :
          <ScoutingView ctx={ctx} teamId={id} />}
      </main>
    </>
  );
}
