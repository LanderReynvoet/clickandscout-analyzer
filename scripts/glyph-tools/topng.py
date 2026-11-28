import json,sys,os
from PIL import Image
d=json.load(open(sys.argv[1])); out=sys.argv[2]; os.makedirs(out,exist_ok=True)
for h,v in d.items():
    w,ih=v['iw'],v['ih']; im=Image.new('L',(w+40,ih+40),255)
    for i,a in enumerate(v['a']): im.putpixel((20+i%w,20+i//w),255-a)
    im=im.resize(((w+40)*2,(ih+40)*2),Image.LANCZOS); im.save(f"{out}/{h}.png")
