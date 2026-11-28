// Debug: herkende woorden in rasterbeelden. Gebruik: node scripts/rtext.ts out.json <pagina> <idx,...>
import fs from 'node:fs';
import { rasterWords } from '../src/parser/rastertext.ts';
const d = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const idx = process.argv[4] ? process.argv[4].split(',').map(Number) : d[Number(process.argv[3])].map((_: unknown, i: number) => i);
for (const i of idx) {
  const r = d[Number(process.argv[3])][i];
  const words = rasterWords(new Uint8ClampedArray(Buffer.from(r.d, 'base64')), r.iw, r.ih);
  console.log(i, r.iw + 'x' + r.ih, words.map(w => `${w.text}${w.red ? '*' : ''}@${w.x},${w.y}(${w.conf.toFixed(2)})`).join('  '));
}
