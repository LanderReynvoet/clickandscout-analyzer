// Verzamel alle tekens uit de veldkaarten (Team Reception/Distribution) en cluster ze,
// zodat ze gelabeld kunnen worden voor src/parser/rasterglyphs.json.
// Gebruik: node scripts/glyph-tools/raster-harvest.ts <map> clusters.json
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { readPdf } from '../../src/parser/pdf.ts';
import { rasterChars, glyphDist, type RasterChar } from '../../src/parser/rastertext.ts';

const files: string[] = [];
(function walk(d: string) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (/Team (Reception|Distribution).*\.pdf$/.test(f)) files.push(p); } })(process.argv[2]);
interface Cl { rep: RasterChar; n: number; red: number; ex: string[] }
const cl: Cl[] = [];
for (const f of files) {
  const c = await readPdf(pdfjs as never, new Uint8Array(fs.readFileSync(f)));
  c.pages.forEach((p, pi) => p.rasters.forEach((r, ri) => {
    for (const ch of rasterChars(r.rgba, r.iw, r.ih)) {
      let best: Cl | null = null, bd = 0.07;
      for (const k of cl) { const d = glyphDist(k.rep, ch); if (d < bd) { bd = d; best = k; } }
      if (!best) { best = { rep: ch, n: 0, red: 0, ex: [] }; cl.push(best); }
      best.n++; if (ch.red) best.red++;
      if (best.ex.length < 3) best.ex.push(`${path.basename(f).slice(14, 40)} p${pi} r${ri} @${ch.x0},${ch.y0}`);
    }
  }));
}
cl.sort((a, b) => b.rep.h - a.rep.h || b.n - a.n);
console.log('clusters', cl.length);
fs.writeFileSync(process.argv[3], JSON.stringify(cl.map((k, i) => ({ id: i, n: k.n, red: k.red, w: k.rep.w, h: k.rep.h, ex: k.ex, d: Buffer.from(k.rep.bm).toString('base64') }))));
