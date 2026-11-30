// Receptie per rotatie/zone en spelverdeling per rotatie (halve velden, net bovenaan).
import type { DistributionData, ReceptionData } from '../model/types.ts';
import { ATTACK_ZONES } from '../model/types.ts';
import { ROTATIONS, receptionByZone, distributionByZone, setterTendencies, type ZoneAgg, type DistAgg } from '../lib/rotations.ts';
import { pctFmt } from '../lib/analysis.ts';

const CW = 180, CH = 180;

function HalfCourt({ rows, children, title }: { rows: number; children: React.ReactNode; title: string }) {
  return (
    <svg viewBox={`-4 -8 ${CW + 8} ${CH + 12}`} role="img" aria-label={title} style={{ width: '100%', maxWidth: 220, display: 'block' }}>
      <rect x={0} y={0} width={CW} height={CH} fill="var(--court)" stroke="var(--court-line)" strokeWidth={1.2} />
      {children}
      {[1, 2].map(i => <line key={'v' + i} x1={(i * CW) / 3} y1={0} x2={(i * CW) / 3} y2={CH} stroke="var(--court-line)" strokeWidth={0.6} strokeDasharray="3 3" />)}
      {Array.from({ length: rows - 1 }, (_, i) => <line key={'h' + i} x1={0} y1={((i + 1) * CH) / rows} x2={CW} y2={((i + 1) * CH) / rows} stroke="var(--court-line)" strokeWidth={0.6} strokeDasharray="3 3" />)}
      <line x1={-4} y1={0} x2={CW + 4} y2={0} stroke="var(--net)" strokeWidth={3} />
    </svg>
  );
}

/** Receptiezones (voor 4-3-2, achter 5-6-1): positiviteit groot, aantal en fouten klein; tint = aandeel van de recepties. */
export function ReceptionGrid({ zones, title }: { zones: Map<string, ZoneAgg>; title: string }) {
  const total = [...zones.values()].reduce((a, z) => a + z.tot, 0);
  const max = Math.max(1, ...[...zones.values()].map(z => z.tot));
  return (
    <HalfCourt rows={2} title={`${title}: ${total} recepties`}>
      {ATTACK_ZONES.flatMap((row, d) => row.map((zone, l) => {
        const z = zones.get(zone);
        const x = (l * CW) / 3, y = (d * CH) / 2, w = CW / 3, h = CH / 2;
        if (!z || !z.tot) return null;
        const pct = Math.round((z.pos / z.tot) * 100);
        return (
          <g key={zone}>
            <rect x={x} y={y} width={w} height={h} fill="var(--accent)" opacity={0.08 + 0.42 * (z.tot / max)} />
            <text x={x + w / 2} y={y + h / 2 + 2} textAnchor="middle" fontSize={17} fontWeight={600} fill={pct < 50 ? 'var(--critical)' : 'var(--ink)'}>{pct}%</text>
            <text x={x + w / 2} y={y + h / 2 + 16} textAnchor="middle" fontSize={11} fill="var(--ink-2)">{z.tot}×</text>
            {z.err > 0 && <text x={x + w / 2} y={y + h / 2 + 28} textAnchor="middle" fontSize={11} fill="var(--critical)">{z.err} fout</text>}
            <title>{`Zone ${zone}: ${z.tot} recepties, ${z.pos} positief (${pct}%), ${z.err} fouten`}</title>
          </g>
        );
      }))}
    </HalfCourt>
  );
}

/** Aanvalszones (voor 4-3-2, achter 5-6-1): aandeel van de aanvallen, aantal en kill%. */
export function DistributionGrid({ zones, title }: { zones: Map<string, DistAgg>; title: string }) {
  const total = [...zones.values()].reduce((a, z) => a + z.tot, 0);
  const max = Math.max(1, ...[...zones.values()].map(z => z.tot));
  return (
    <HalfCourt rows={2} title={`${title}: ${total} aanvallen`}>
      {ATTACK_ZONES.flatMap((row, d) => row.map((zone, l) => {
        const z = zones.get(zone);
        const x = (l * CW) / 3, y = (d * CH) / 2, w = CW / 3, h = CH / 2;
        if (!z || !z.tot) return null;
        return (
          <g key={zone}>
            <rect x={x} y={y} width={w} height={h} fill="var(--s2)" opacity={0.08 + 0.45 * (z.tot / max)} />
            <text x={x + w / 2} y={y + h / 2 - 6} textAnchor="middle" fontSize={17} fontWeight={600} fill="var(--ink)">{Math.round((z.tot / total) * 100)}%</text>
            <text x={x + w / 2} y={y + h / 2 + 10} textAnchor="middle" fontSize={11} fill="var(--ink-2)">{z.tot}×</text>
            <text x={x + w / 2} y={y + h / 2 + 23} textAnchor="middle" fontSize={11} fill="var(--ink-2)">kill {Math.round((z.kills / z.tot) * 100)}%</text>
            <title>{`Zone ${zone}: ${z.tot} aanvallen, ${z.kills} punten, ${z.errs} fouten/geblokt`}</title>
          </g>
        );
      }))}
    </HalfCourt>
  );
}

const Cap = ({ r, n, unit }: { r: string; n: number; unit: string }) => <figcaption><b>{r}</b> <span className="muted">spelverdeler op {r.slice(1)}</span><span className="cap-n">{n} {unit}</span></figcaption>;

export function ReceptionPanel({ recs, players = true }: { recs: ReceptionData[]; players?: boolean }) {
  const all = receptionByZone(recs);
  const lanePlayers = recs.length === 1 ? recs[0].players : [];
  return (
    <>
      <div className="rot-grid">
        <figure><figcaption><b>Alle rotaties</b><span className="cap-n">{[...all.values()].reduce((a, x) => a + x.tot, 0)} rec.</span></figcaption><ReceptionGrid zones={all} title="Receptie alle rotaties" /></figure>
        {ROTATIONS.map(r => {
          const z = receptionByZone(recs, r);
          const n = [...z.values()].reduce((a, x) => a + x.tot, 0);
          return <figure key={r}><Cap r={r} n={n} unit="rec." /><ReceptionGrid zones={z} title={`Receptie ${r}`} /></figure>;
        })}
      </div>
      <p className="small muted">Hun helft, net bovenaan, gezien van achter de ontvangers: 4-3-2 vooraan, 5-6-1 achteraan. Groot = % positieve receptie (# of +), klein = aantal en fouten. Donkerder = meer recepties in die zone.</p>
      {players && lanePlayers.length > 0 && (
        <div className="table-wrap"><table>
          <thead><tr><th className="l">Ontvanger</th><th>Links</th><th>Midden</th><th>Rechts</th></tr></thead>
          <tbody>{lanePlayers.map(p => (
            <tr key={p.name + p.number}>
              <td className="l">{p.number != null ? `#${p.number} ` : ''}{p.name}</td>
              {p.lanes.map(l => <td key={l.lane}>{l.pos != null ? `${l.pos}%` : '–'}{l.err ? <span style={{ color: 'var(--critical)' }}> · {l.err} fout</span> : null}</td>)}
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </>
  );
}

export function DistributionPanel({ dists }: { dists: DistributionData[] }) {
  const tend = setterTendencies(dists);
  const ZL: Record<string, string> = { '4': 'pos 4', '3': 'midden', '2': 'pos 2', '5': 'pos 5', '6': 'pos 6 (pipe)', '1': 'pos 1' };
  return (
    <>
      <div className="rot-grid">
        <figure><figcaption><b>Alle rotaties</b><span className="cap-n">{tend.reduce((a, t) => a + t.tot, 0)} aanv.</span></figcaption><DistributionGrid zones={distributionByZone(dists)} title="Distributie alle rotaties" /></figure>
        {ROTATIONS.map(r => {
          const t = tend.find(x => x.rotation === r)!;
          return <figure key={r}><Cap r={r} n={t.tot} unit="aanv." /><DistributionGrid zones={distributionByZone(dists, r)} title={`Distributie ${r}`} /></figure>;
        })}
      </div>
      <div className="table-wrap"><table>
        <thead><tr><th className="l">Rotatie</th><th>Aanvallen</th><th className="l">Voorkeur spelverdeler</th><th className="l">Daarna</th></tr></thead>
        <tbody>{tend.filter(t => t.tot > 0).map(t => (
          <tr key={t.rotation}>
            <td className="l">{t.rotation}</td><td>{t.tot}</td>
            <td className="l">{ZL[t.zones[0].zone]} · {pctFmt(t.zones[0].share)} <span className="muted">(kill {pctFmt(t.zones[0].kills / t.zones[0].tot)})</span></td>
            <td className="l">{t.zones.slice(1, 3).map(z => `${ZL[z.zone]} ${pctFmt(z.share)}`).join(' · ') || '–'}</td>
          </tr>
        ))}</tbody>
      </table></div>
      <p className="small muted">Enkel aanvallen na een positieve receptie (+#). Groot = aandeel van de aanvallen in die rotatie; voorlijn 4-3-2, achterlijn 5-6-1.</p>
    </>
  );
}
