"""Potong pose maskot dari lembar karakter, lalu buang latar krem (flood fill dari tepi).

Pakai: python tools/potong-maskot.py lembar.png folder-keluaran [ambang]
Lalu ubah PNG hasilnya ke WebP di frontend/public/maskot/ (lihat Maskot di components/ui.tsx)."""
import sys
from PIL import Image, ImageDraw, ImageFilter, ImageChops
import numpy as np
from scipy import ndimage

SRC, OUT, THRESH = sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 22

POSES = {
    'baca': (25, 75, 600, 690),
    'senang': (540, 85, 805, 378),
    'bingung': (808, 95, 1058, 382),
    'tumpuk': (1058, 95, 1302, 398),
    'tidur': (588, 488, 832, 706),
    'kaget': (833, 462, 1062, 698),
    'sorak': (1058, 452, 1302, 728),
    'kucing': (1088, 858, 1292, 1092),
    'berdiri': (58, 758, 278, 1102),
}
MARK = (255, 0, 255)

sheet = Image.open(SRC).convert('RGB')
for name, box in POSES.items():
    im = sheet.crop(box)
    if name == 'baca':  # buang potongan pose tetangga di pojok kanan atas
        ImageDraw.Draw(im).rectangle((535 - box[0], 0, im.width, 400 - box[1]), fill=im.getpixel((2, 2)))
    if name == 'senang':  # sisa rambut pose besar di tepi kiri bawah
        ImageDraw.Draw(im).rectangle((0, 180, 14, im.height), fill=im.getpixel((2, 2)))
    # bingkai 2px warna latar supaya flood fill bisa mengelilingi gambar dari semua sisi
    bg = im.getpixel((2, 2))
    pad = Image.new('RGB', (im.width + 4, im.height + 4), bg)
    pad.paste(im, (2, 2))
    work = pad.copy()
    w, h = work.size
    seeds = [(x, 0) for x in range(0, w, 6)] + [(x, h - 1) for x in range(0, w, 6)] + \
            [(0, y) for y in range(0, h, 6)] + [(w - 1, y) for y in range(0, h, 6)]
    for s in seeds:
        if work.getpixel(s) != MARK:
            ImageDraw.floodfill(work, s, MARK, thresh=THRESH)
    # topeng: 255 = isi, 0 = latar
    diff = ImageChops.difference(work, Image.new('RGB', work.size, MARK)).convert('L')
    mask = diff.point(lambda v: 255 if v > 8 else 0)
    # Celah latar yang terkurung rambut: warnanya mirip latar dan sekelilingnya gelap.
    rgb = np.asarray(pad, dtype=np.int16)
    dist = np.abs(rgb - np.array(bg, dtype=np.int16)).sum(axis=2)
    keep = np.asarray(mask) > 0
    holes, n = ndimage.label((dist < 22) & keep)
    lum = rgb.mean(axis=2)
    m = np.asarray(mask).copy()
    for i in range(1, n + 1):
        comp = holes == i
        ring = ndimage.binary_dilation(comp, iterations=3) & ~comp
        if ring.any() and np.median(lum[ring]) < 140:
            m[ndimage.binary_dilation(comp, iterations=1)] = 0
    # bintik lepas kecil (sisa pose tetangga) dibuang
    parts, k = ndimage.label(m > 0)
    sizes = ndimage.sum(m > 0, parts, range(1, k + 1))
    boxes = ndimage.find_objects(parts)
    for i, sz in enumerate(sizes, 1):
        ys, xs = boxes[i - 1]
        thin = min(ys.stop - ys.start, xs.stop - xs.start) <= 4
        if sz < 60 or thin:
            m[parts == i] = 0
    mask = Image.fromarray(m)
    # tepi lembut: rapatkan 1px lalu blur tipis
    mask = mask.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    out = pad.convert('RGBA')
    out.putalpha(mask)
    out = out.crop(out.getbbox())
    # simpan 2x lebih kecil dari kebutuhan retina: tinggi maks 480px
    if out.height > 480:
        out = out.resize((round(out.width * 480 / out.height), 480), Image.LANCZOS)
    out.save(f'{OUT}/{name}.png', optimize=True)
    print(name, out.size)
