// Segment all unique text images into glyph segments and cluster them.
import {extract} from './extract.mjs';
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
const root=process.argv[2], outJson=process.argv[3];
const files=[]; (function walk(d){for(const f of fs.readdirSync(d)){const p=path.join(d,f); if(fs.statSync(p).isDirectory()) walk(p); else if(f.endsWith('.pdf')&&f.startsWith('Click')) files.push(p);}})(root);
const uniq=new Map();
for(const f of files){ const {numPages}=await extract(f,1); for(let p=1;p<=numPages;p++){ const r=await extract(f,p); for(const im of r.images){ if(im.kind!==3||im.ih>100) continue; const h=crypto.createHash('md5').update(im.data).digest('hex'); if(!uniq.has(h)) uniq.set(h,{iw:im.iw,ih:im.ih,data:im.data,ptH:im.h,src:path.basename(f)}); }}}
const segs=[];
for(const [h,v] of uniq){
  const {iw,ih,data}=v; const A=(x,y)=>data[(y*iw+x)*4+3];
  const colOn=[]; for(let x=0;x<iw;x++){let s=0; for(let y=0;y<ih;y++) s+=A(x,y)>40?1:0; colOn.push(s>0);}
  let x=0;
  while(x<iw){ if(!colOn[x]){x++;continue;} let x2=x; while(x2<iw&&colOn[x2]) x2++;
    let y0=ih,y1=-1; for(let yy=0;yy<ih;yy++) for(let xx=x;xx<x2;xx++) if(A(xx,yy)>40){y0=Math.min(y0,yy);y1=Math.max(y1,yy);}
    const w=x2-x, hh=y1-y0+1; const bm=[]; let red=0;
    for(let yy=y0;yy<=y1;yy++) for(let xx=x;xx<x2;xx++){ bm.push(A(xx,yy)); if(A(xx,yy)>40 && data[(yy*iw+xx)*4]>128) red++; }
    segs.push({img:h, ih, x, w, h:hh, top:y0, bm, red:red>0});
    x=x2; }
}
// cluster: same ih, same w,h (+-1), top +-1, L1 dist small
const clusters=[];
function dist(a,b){ if(Math.abs(a.w-b.w)>1||Math.abs(a.h-b.h)>1||Math.abs(a.top-b.top)>1) return 1e9; const W=Math.min(a.w,b.w),H=Math.min(a.h,b.h); let d=0; for(let y=0;y<H;y++)for(let x=0;x<W;x++) d+=Math.abs(a.bm[y*a.w+x]-b.bm[y*b.w+x]); return d/(255*Math.max(a.w*a.h,b.w*b.h)); }
for(const s of segs){ let best=null,bd=0.12; for(const c of clusters){ if(c.ih!==s.ih) continue; const d=dist(c.rep,s); if(d<bd){bd=d;best=c;} } if(best){best.n++; s.c=best.id;} else { const c={id:clusters.length, ih:s.ih, rep:s, n:1}; clusters.push(c); s.c=c.id; } }
console.log(uniq.size,'images', segs.length,'segments', clusters.length,'clusters');
const byIh={}; for(const c of clusters) byIh[c.ih]=(byIh[c.ih]||0)+1; console.log(byIh);
fs.writeFileSync(outJson, JSON.stringify({clusters:clusters.map(c=>({id:c.id,ih:c.ih,n:c.n,w:c.rep.w,h:c.rep.h,top:c.rep.top,bm:c.rep.bm}))}));
