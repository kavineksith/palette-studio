"""Regenerates PNG icons (needs Pillow: pip install pillow)."""
from PIL import Image, ImageDraw
import os
os.makedirs('icons', exist_ok=True)

def make(size, pad=0.0):
    S = size * 4
    img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    bg = Image.new('RGBA', (S, S))
    px = bg.load()
    for y in range(S):
        for x in range(S):
            t = (x + y) / (2 * S)
            px[x, y] = (int(99 + (236 - 99) * t), int(102 + (72 - 102) * t), int(241 + (153 - 241) * t), 255)
    mask = Image.new('L', (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, S, S], radius=int(S * .1875) if pad == 0 else 0, fill=255)
    img.paste(bg, (0, 0), mask)
    d = ImageDraw.Draw(img)
    k = S / 512
    inner = 1 - pad * 2
    def c(cx, cy, r):
        cx = S / 2 + (cx * k - S / 2) * inner; cy = S / 2 + (cy * k - S / 2) * inner; r = r * k * inner
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(255, 255, 255, 235))
    for cx, cy in [(160, 180), (256, 140), (352, 180), (352, 290)]: c(cx, cy, 42)
    c(256, 310, 92)
    return img.resize((size, size), Image.LANCZOS)

make(192).save('icons/icon-192.png')
make(512).save('icons/icon-512.png')
make(512, 0.18).save('icons/maskable-512.png')
print('icons written')
