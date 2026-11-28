import {extract} from './extract.mjs';
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
const root=process.argv[2];
const files=[]; (function walk(d){for(const f of fs.readdirSync(d)){const p=path.join(d,f); if(fs.statSync(p).isDirectory()) walk(p); else if(f.endsWith('.pdf')&&f.startsWith('Click')) files.push(p);}})(root);
const uniq=new Map(); const sizes={};
for(const f of files){ const {numPages}=await extract(f,1); for(let p=1;p<=numPages;p++){ const r=await extract(f,p); for(const im of r.images){ if(im.kind!==3) continue; const h=crypto.createHash('md5').update(im.data).digest('hex'); if(!uniq.has(h)) uniq.set(h,{iw:im.iw,ih:im.ih,data:im.data, scale:(im.iw/im.w).toFixed(2)}); }}}
for(const v of uniq.values()){ const k=`${v.ih} s${v.scale}`; sizes[k]=(sizes[k]||0)+1; }
console.log(files.length,'files', uniq.size,'unique images'); console.log(sizes);
// color check
const cols={}; for(const v of uniq.values()){ if(v.ih>60) continue; for(let p=0;p<v.data.length;p+=4){ if(v.data[p+3]>0){ const c=`${v.data[p]},${v.data[p+1]},${v.data[p+2]}`; cols[c]=(cols[c]||0)+1; } } }
console.log(Object.entries(cols).sort((a,b)=>b[1]-a[1]).slice(0,15));
