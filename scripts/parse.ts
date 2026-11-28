import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import fs from 'node:fs'; import path from 'node:path';
import { readPdf } from '../src/parser/pdf.ts';
import { parseReport } from '../src/parser/reports.ts';
const files: string[] = [];
(function walk(d: string) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (f.startsWith('Click') && f.endsWith('.pdf')) files.push(p); } })(process.argv[2]);
const out: unknown[] = [];
for (const f of files) {
  const r = parseReport(await readPdf(pdfjs as never, new Uint8Array(fs.readFileSync(f))), path.basename(f));
  const bad = r.checks.filter(c => !c.ok);
  console.log(`${r.type.padEnd(28)} team=${r.team} ${r.header.home} vs ${r.header.away} ${r.header.date} ${r.header.time} [${r.header.label}|${r.header.city}] sets=${r.header.sets.map(s=>s.home+'-'+s.away).join(',')} checks ${r.checks.length - bad.length}/${r.checks.length}`);
  for (const b of bad) console.log('   ✗', b.msg);
  out.push(r);
}
if (process.argv[3]) fs.writeFileSync(process.argv[3], JSON.stringify(out, null, 1));
