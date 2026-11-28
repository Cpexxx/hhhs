# python3 tools/qa/sheet.py dir prefix out.png  – arkusz: wiersz = kontrolka (min | 0 | max) z podpisem
import sys, glob, os
from PIL import Image, ImageDraw
d, pre, out = sys.argv[1:4]
ids = sorted({os.path.basename(f)[:-6] for f in glob.glob(os.path.join(d, pre + '*-a.png'))})
w = h = 360; scale = float(sys.argv[4]) if len(sys.argv) > 4 else 0.5
W, H = int(w * scale), int(h * scale)
cols = 2
rows = (len(ids) + cols - 1) // cols
o = Image.new('RGB', (cols * 3 * W, rows * H), (0, 0, 0)); g = ImageDraw.Draw(o)
for k, n in enumerate(ids):
    x0, y0 = (k % cols) * 3 * W, (k // cols) * H
    for j, s in enumerate('abc'):
        im = Image.open(os.path.join(d, f'{n}-{s}.png')).resize((W, H)); o.paste(im, (x0 + j * W, y0))
    g.text((x0 + 4, y0 + 4), n, fill=(255, 255, 0))
o.save(out)
print(len(ids))
