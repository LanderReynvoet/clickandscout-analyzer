// Zet gelabelde clusters (uit raster-harvest.ts) om naar src/parser/rasterglyphs.json.
// Gebruik: node scripts/glyph-tools/raster-label.mjs clusters.json '4:S,5:6,...'  (bestaande glyphs blijven behouden)
import fs from 'node:fs';
const cl = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const map = Object.fromEntries(process.argv[3].split(',').map(s => { const i = s.indexOf(':'); return [Number(s.slice(0, i)), s.slice(i + 1)]; }));
const out = 'src/parser/rasterglyphs.json';
const cur = JSON.parse(fs.readFileSync(out, 'utf8'));
for (const c of cl) if (map[c.id] !== undefined) cur.glyphs.push({ l: map[c.id], w: c.w, h: c.h, d: c.d });
fs.writeFileSync(out, JSON.stringify(cur));
console.log(cur.glyphs.length, 'glyphs');
