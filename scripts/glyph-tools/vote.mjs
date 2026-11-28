import fs from 'node:fs';
import {segment, dist} from './classify.mjs';
const imgs=JSON.parse(fs.readFileSync(process.argv[2])); const ocr=JSON.parse(fs.readFileSync(process.argv[3]));
const clusters=[]; // {id, ih, rep, votes:{}, members}
for(const [h,v] of Object.entries(imgs)){
  const segs=segment(v); const t=(ocr[h]||'').replace(/\s/g,''); const aligned=t.length===segs.length;
  segs.forEach((s,i)=>{ let best=null,bd=0.06; for(const c of clusters){ if(c.ih!==v.ih) continue; const d=dist(c.rep,s); if(d<bd){bd=d;best=c;} }
    if(!best){ best={id:clusters.length, ih:v.ih, rep:s, votes:{}, n:0, ex:[]}; clusters.push(best); }
    best.n++; if(best.ex.length<3) best.ex.push(h+':'+i); if(aligned) best.votes[t[i]]=(best.votes[t[i]]||0)+1; });
}
let conflicts=0, novote=0;
for(const c of clusters){ const e=Object.entries(c.votes).sort((a,b)=>b[1]-a[1]); c.label=e.length?e[0][0]:null; c.conflict=e.length>1; if(c.conflict) conflicts++; if(!e.length) novote++; }
console.log('clusters',clusters.length,'conflicts',conflicts,'novote',novote);
for(const c of clusters) if(c.conflict) console.log(c.id, c.ih, JSON.stringify(c.votes));
fs.writeFileSync(process.argv[4], JSON.stringify({clusters:clusters.map(c=>({id:c.id,ih:c.ih,n:c.n,w:c.rep.w,h:c.rep.h,top:c.rep.top,bm:c.rep.bm,label:c.label,votes:c.votes,conflict:c.conflict}))}));
