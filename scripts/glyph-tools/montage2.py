import json,sys
from PIL import Image, ImageDraw
d=json.load(open(sys.argv[1])); out=sys.argv[2]; start=int(sys.argv[3]); n=int(sys.argv[4])
cs=[c for c in d['clusters'] if not c['label']][start:start+n]
cols=10; cw=110; ch=100
rows=(len(cs)+cols-1)//cols
im=Image.new('L',(cols*cw,rows*ch),255); dr=ImageDraw.Draw(im)
for i,c in enumerate(cs):
    ox=(i%cols)*cw; oy=(i//cols)*ch
    g=Image.new('L',(c['w'],c['h']),255)
    for y in range(c['h']):
        for x in range(c['w']): g.putpixel((x,y),255-c['bm'][y*c['w']+x])
    s=min(1.0, 80/max(c['w'],c['h'])) if max(c['w'],c['h'])>80 else 1.0
    if s<1: g=g.resize((max(1,int(c['w']*s)),max(1,int(c['h']*s))))
    im.paste(g,(ox+2,oy+16))
    dr.text((ox+2,oy+2),f"#{c['id']}",fill=0)
im.save(out); print(len(cs))
