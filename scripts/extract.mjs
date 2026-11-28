import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import fs from 'node:fs';
import crypto from 'node:crypto';
export async function extract(file, pageNo=1){
  const doc = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync(file)), isEvalSupported:false }).promise;
  const page = await doc.getPage(pageNo);
  const vp = page.getViewport({scale:1});
  const ops = await page.getOperatorList();
  const O = pdfjs.OPS;
  let ctm=[1,0,0,1,0,0]; const stack=[];
  const mul=(m,n)=>[m[0]*n[0]+m[2]*n[1], m[1]*n[0]+m[3]*n[1], m[0]*n[2]+m[2]*n[3], m[1]*n[2]+m[3]*n[3], m[0]*n[4]+m[2]*n[5]+m[4], m[1]*n[4]+m[3]*n[5]+m[5]];
  const out=[];
  for (let i=0;i<ops.fnArray.length;i++){
    const fn=ops.fnArray[i], a=ops.argsArray[i];
    if(fn===O.save) stack.push(ctm);
    else if(fn===O.restore) ctm=stack.pop();
    else if(fn===O.transform) ctm=mul(ctm,a);
    else if(fn===O.paintImageXObject){
      const img = await new Promise(r=>page.objs.get(a[0], r));
      // unit square -> page coords (pdf y up) -> top-left origin
      const x0=ctm[4], y0=ctm[5], x1=ctm[0]+ctm[4], y1=ctm[3]+ctm[5];
      out.push({id:a[0], x:Math.min(x0,x1), y:vp.height-Math.max(y0,y1), w:Math.abs(ctm[0]), h:Math.abs(ctm[3]), iw:img.width, ih:img.height, kind:img.kind, data:img.data});
    }
  }
  return {width:vp.width,height:vp.height,images:out, numPages:doc.numPages};
}
if (import.meta.main && process.argv[2]) {
  const r = await extract(process.argv[2], +(process.argv[3]||1));
  for (const im of r.images.slice(0, +(process.argv[4]||40))) {
    // stats: alpha & color
    let a0=0, dark=0, colors=new Set();
    for(let p=0;p<im.data.length;p+=4){ if(im.data[p+3]>0){a0++; if(im.data[p]<128) dark++; colors.add(im.data[p]>>5<<6|im.data[p+1]>>5<<3|im.data[p+2]>>5);} }
    console.log(im.id, im.x.toFixed(1), im.y.toFixed(1), im.w.toFixed(1), im.h.toFixed(1), `${im.iw}x${im.ih}`, im.kind, 'opaque', a0, 'dark', dark, 'ncol', colors.size, crypto.createHash('md5').update(im.data).digest('hex').slice(0,8));
  }
}
