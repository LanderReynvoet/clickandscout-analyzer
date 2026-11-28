import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import fs from 'node:fs';
import { readPdf, toLines } from '../src/parser/pdf.ts';
const t0 = Date.now();
const c = await readPdf(pdfjs as never, new Uint8Array(fs.readFileSync(process.argv[2])));
for (const [i, p] of c.pages.entries()) { console.log(`--- page ${i + 1} rasters=${p.rasters.length}`); for (const l of toLines(p)) console.log(l); }
console.error('ms', Date.now() - t0);
