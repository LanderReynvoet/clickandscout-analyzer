import fs from 'node:fs';
import { detectArrows } from '../src/parser/arrows.ts';
const d = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const out: unknown[] = [];
for (const page of d) for (const r of page) {
  if (r.iw > 1000) continue;
  const rgba = new Uint8ClampedArray(Buffer.from(r.d, 'base64'));
  const t0 = performance.now();
  const res = detectArrows(rgba, r.iw, r.ih);
  out.push({ ...r, arrows: res.arrows, court: res.court, ms: performance.now() - t0 });
}
fs.writeFileSync(process.argv[3], JSON.stringify(out));
console.log(out.map((o: any) => `${o.arrows.length} (${o.ms.toFixed(0)}ms)`).join(' '));
