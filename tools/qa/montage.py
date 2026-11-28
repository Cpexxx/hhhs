# python3 tools/qa/montage.py out.png a.png b.png ... [--cols N]  – sklejka zrzutów
import sys
from PIL import Image
a=sys.argv[1:];cols=None
if '--cols' in a:i=a.index('--cols');cols=int(a[i+1]);del a[i:i+2]
out,files=a[0],a[1:];ims=[Image.open(f).convert('RGB') for f in files]
cols=cols or len(ims);rows=(len(ims)+cols-1)//cols;w,h=ims[0].size
o=Image.new('RGB',(w*cols,h*rows))
for k,im in enumerate(ims):o.paste(im,((k%cols)*w,(k//cols)*h))
o.save(out)
