// Debug: toon positie en grootte van tekst-items op pagina 1 (optioneel binnen x-bereik).
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import fs from 'node:fs';
import { readPdf } from '../src/parser/pdf.ts';
const c = await readPdf(pdfjs as never, new Uint8Array(fs.readFileSync(process.argv[2])));
const [x0, x1] = [Number(process.argv[3] ?? 0), Number(process.argv[4] ?? 9999)];
for (const t of c.pages[0].texts) if (t.x >= x0 && t.x <= x1) console.log(t.text, t.x.toFixed(0), t.y.toFixed(1), t.h.toFixed(1), t.iw + 'x' + t.ih);
