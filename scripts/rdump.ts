// Debug: toon het resultaat van de receptie-/distributieparser voor alle samples.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { readPdf } from '../src/parser/pdf.ts';
import { parseReport } from '../src/parser/reports.ts';
const files: string[] = [];
(function walk(d: string) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (/Team (Reception|Distribution).*\.pdf$/.test(f)) files.push(p); } })(process.argv[2] ?? 'samples');
for (const f of files) {
  const r = parseReport(await readPdf(pdfjs as never, new Uint8Array(fs.readFileSync(f))), path.basename(f));
  console.log('==', path.relative(process.argv[2] ?? 'samples', f).replace(/Click&Scout - /, ''));
  for (const ck of r.checks) console.log(ck.ok ? '  ok ' : '  !! ', ck.msg);
  if (r.type === 'teamReception') {
    for (const rot of r.rotations) console.log('  ', rot.rotation, rot.zones.map(z => `${z.zone}:${z.pos}%/${z.err}/${z.tot}`).join('  '));
    for (const p of r.players) console.log('   #' + p.number, p.lanes.map(l => `${l.lane}:${l.pos}%/${l.err}`).join(' '));
  } else if (r.type === 'teamDistribution') {
    for (const p of r.panels) if (p.zones.length) console.log('  ', p.scope, p.rotation, p.zones.map(z => `${z.zone}:${z.tot}/${z.eff}/${z.kill}`).join('  '));
  }
}
