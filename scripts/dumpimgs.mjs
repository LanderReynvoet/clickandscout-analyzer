import {extract} from './extract.mjs';
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
const root=process.argv[2], out=process.argv[3];
const files=[]; (function walk(d){for(const f of fs.readdirSync(d)){const p=path.join(d,f); if(fs.statSync(p).isDirectory()) walk(p); else if(f.endsWith('.pdf')&&f.startsWith('Click')) files.push(p);}})(root);
const uniq={};
for(const f of files){ const {numPages}=await extract(f,1); for(let p=1;p<=numPages;p++){ const r=await extract(f,p); for(const im of r.images){ if(im.kind!==3||im.ih>100) continue; const h=crypto.createHash('md5').update(im.data).digest('hex'); if(!uniq[h]) uniq[h]={iw:im.iw,ih:im.ih,ptH:+im.h.toFixed(2),a:Array.from({length:im.iw*im.ih},(_,i)=>im.data[i*4+3]), red:Array.from({length:im.iw*im.ih},(_,i)=>im.data[i*4]>128?1:0)}; }}}
fs.writeFileSync(out, JSON.stringify(uniq));
console.log(Object.keys(uniq).length);
