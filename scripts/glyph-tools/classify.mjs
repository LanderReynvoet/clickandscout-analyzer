import fs from 'node:fs';
const TH=40;
export function segment(v){ const {iw,ih,a}=v; const on=[]; for(let x=0;x<iw;x++){let s=0; for(let y=0;y<ih;y++) if(a[y*iw+x]>TH) s++; on.push(s>0);} const segs=[]; let x=0; while(x<iw){ if(!on[x]){x++;continue;} let x2=x; while(x2<iw&&on[x2]) x2++; let y0=ih,y1=-1; for(let yy=0;yy<ih;yy++) for(let xx=x;xx<x2;xx++) if(a[yy*iw+xx]>TH){y0=Math.min(y0,yy);y1=Math.max(y1,yy);} const bm=[]; for(let yy=y0;yy<=y1;yy++) for(let xx=x;xx<x2;xx++) bm.push(a[yy*iw+xx]); segs.push({x,w:x2-x,top:y0,h:y1-y0+1,bm,gap:0}); x=x2;} for(let i=1;i<segs.length;i++) segs[i].gap=segs[i].x-(segs[i-1].x+segs[i-1].w); return segs; }
export function dist(a,b){ if(Math.abs(a.w-b.w)>2||Math.abs(a.h-b.h)>2||Math.abs(a.top-b.top)>2) return 9; let best=9; for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){ let d=0; const W=Math.max(a.w,b.w),H=Math.max(a.h,b.h); for(let y=0;y<H;y++)for(let x=0;x<W;x++){ const va=(x<a.w&&y<a.h)?a.bm[y*a.w+x]:0; const xb=x+dx,yb=y+dy; const vb=(xb>=0&&yb>=0&&xb<b.w&&yb<b.h)?b.bm[yb*b.w+xb]:0; d+=Math.abs(va-vb);} d/=255*W*H; if(d<best) best=d;} return best; }
export function classify(seg, ih, templates){ let best=null,bd=9; for(const t of templates){ if(t.ih!==ih) continue; const d=dist(seg,t); if(d<bd){bd=d;best=t;} } return {ch:best?best.ch:'?', d:bd}; }
if(import.meta.main){
const imgs=JSON.parse(fs.readFileSync(process.argv[2])); const {labeled}=JSON.parse(fs.readFileSync(process.argv[3])); const ocr=JSON.parse(fs.readFileSync(process.argv[4]));
// dedupe templates
const tpl=[]; for(const l of labeled){ if(!tpl.some(t=>t.ih===l.ih&&t.ch===l.ch&&dist(t,l)<0.02)) tpl.push(l); }
console.log('templates',tpl.length);
const res={}; let mism=[];
for(const [h,v] of Object.entries(imgs)){ const segs=segment(v); let s=''; let maxd=0; for(const g of segs){ const c=classify(g,v.ih,tpl); if(g.gap>v.ih*0.18) s+=' '; s+=c.d<0.25?c.ch:'?'; maxd=Math.max(maxd,c.d);} res[h]={s,maxd:+maxd.toFixed(3),ocr:ocr[h]}; if(s.replace(/ /g,'')!==(ocr[h]||'').replace(/\s/g,'')) mism.push(res[h]); }
fs.writeFileSync(process.argv[5], JSON.stringify(res,null,1)); fs.writeFileSync(process.argv[6], JSON.stringify(tpl));
console.log('mismatch',mism.length); for(const m of mism) console.log(JSON.stringify(m));
}
