// Debug: toon per teken welke glyph gekozen werd voor tekst-items die een patroon matchen.
import fs from 'node:fs';
import { extract } from './extract.mjs';
import { segment, getLibrary } from '../src/parser/ocr.ts';
import { recognize } from '../src/parser/ocr.ts';
const [file, page, pattern] = process.argv.slice(2);
const lib = getLibrary();
const r = await extract(file, Number(page));
for (const im of r.images) {
  if (im.kind !== 3 || im.ih > 100) continue;
  const t = recognize(im.data, im.iw, im.ih, 4, 3);
  if (!new RegExp(pattern).test(t.text)) continue;
  console.log(JSON.stringify(t.text), im.iw + 'x' + im.ih, 'y', im.y.toFixed(0));
  for (const s of segment(im.data, im.iw, im.ih, 4, 3)) {
    const c = lib.map((g, i) => ({ i, g })).filter(o => o.g.ih === im.ih && Math.abs(o.g.w - s.w) <= 2 && Math.abs(o.g.h - s.h) <= 2 && Math.abs(o.g.t - s.t) <= 2);
    console.log('   seg', s.w, s.h, s.t, 'cands', c.map(o => `${o.g.l}#${o.i}(${o.g.w}x${o.g.h}t${o.g.t})`).join(' '));
  }
}
