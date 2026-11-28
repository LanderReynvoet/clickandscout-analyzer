// Debug: schrijf de rasterbeelden van een PDF weg als JSON (positie + RGBA base64).
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import fs from 'node:fs';
import { readPdf } from '../src/parser/pdf.ts';
const c = await readPdf(pdfjs as never, new Uint8Array(fs.readFileSync(process.argv[2])));
const out = c.pages.map(p => p.rasters.map(r => ({ x: r.x, y: r.y, w: r.w, h: r.h, iw: r.iw, ih: r.ih, d: Buffer.from(r.rgba).toString('base64') })));
fs.writeFileSync(process.argv[3], JSON.stringify(out));
for (const [i, p] of c.pages.entries()) for (const r of p.rasters) console.log(i + 1, r.x.toFixed(0), r.y.toFixed(0), r.w.toFixed(0), r.h.toFixed(0), r.iw + 'x' + r.ih);
