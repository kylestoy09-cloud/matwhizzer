# Tall versions of the square social templates (Kyle 2026-12-18: "stretch some of those into the full phone frame for
# posting stories"): 1080x1920 (story) and 1080x1350 (portrait) copies of public/social/*.png, written to
# public/social/story/ and public/social/portrait/. Nothing is squashed: the extra height goes only into bands where
# the picture doesn't change from one row to the next (flat color, straight border lines, the soft mat), half above the
# middle and half below, so logos, badges, bars and the hat keep their shape. The brick walls have no such band: the
# bricks above the bar are mirrored down and back instead.
# Run from the repo root: python3 scripts/make_tall_templates.py   (needs Pillow + numpy)
import glob, os
import numpy as np
from PIL import Image, ImageFilter

SIZES = {'story': 1920, 'portrait': 1350}
SKIP = ('daily-challenge-badge',)

def bands(a, strict=True):
    # strict: no pixel of the row differs from the row under it (flat color, straight vertical lines) — a logo, badge
    # or hat anywhere in the row rules it out. Loose (the soft mat photos only): the row as a whole barely changes.
    diff = np.abs(a[1:].astype(int) - a[:-1].astype(int))
    ok_rows = diff.max(axis=(1, 2)) <= 6 if strict else diff.mean(axis=(1, 2)) < 0.6
    out, s = [], None
    for y, ok in enumerate(list(ok_rows) + [False]):
        if ok and s is None: s = y
        if not ok and s is not None:
            if y - s >= 60: out.append((s + 4, y - 4))   # keep clear of the band's edges
            s = None
    return out

def stretch(im, a, extra):
    bs = bands(a) or bands(a, strict=False)
    if not bs: return None
    top = [b for b in bs if (b[0] + b[1]) / 2 < 540]; bot = [b for b in bs if b not in top]
    add = {}
    for group, share in ((top, extra / 2 if bot else extra), (bot, extra / 2 if top else extra)):
        total = sum(b[1] - b[0] for b in group)
        for b in group: add[b] = share * (b[1] - b[0]) / total
    parts, y, used = [], 0, 0
    for i, b in enumerate(bs):
        parts.append(im.crop((0, y, 1080, b[0])))
        h = b[1] - b[0]; grow = round(add[b]) if i < len(bs) - 1 else extra - used; used += grow
        parts.append(im.crop((0, b[0], 1080, b[1])).resize((1080, h + grow), Image.BICUBIC))
        y = b[1]
    parts.append(im.crop((0, y, 1080, 1080)))
    return parts

def mirror(im, extra, seam=850):
    half = extra // 2
    strip = im.crop((0, seam - half, 1080, seam))
    return [im.crop((0, 0, 1080, seam)), strip.transpose(Image.FLIP_TOP_BOTTOM), strip, im.crop((0, seam, 1080, 1080))] if extra == half * 2 else None

for f in sorted(glob.glob('public/social/*.png')):
    name = os.path.basename(f)
    if name.startswith(SKIP): continue
    im = Image.open(f).convert('RGB'); a = np.asarray(im)
    if im.size != (1080, 1080): print('skipped (not 1080 square)', name); continue
    for folder, H in SIZES.items():
        # a story: Instagram's own buttons sit over the top (Kyle 2026-12-18: "make our graphic work with their format so
        # nothing's blocked"), so the design starts 250px down and that strip only carries the design's first row on (a
        # corner badge hangs from the edge). The bottom gets a small buffer only — Kyle, same day: "too much at the
        # bottom … if you want to add a buffer, make it no taller than the height of the mat whizzer text" (about 70px).
        # The top was cut the same way after ("the graphics start way too low, they need to be stretched to the top").
        top, bottom = (90, 70) if folder == 'story' else (0, 0)
        extra = H - 1080 - top - bottom
        parts = stretch(im, a, extra) or mirror(im, extra)
        if top:
            first = im.crop((0, 0, 1080, 1)).resize((1080, top), Image.NEAREST)
            if 'brick' in name or 'mat' in name:
                # a photo can't carry one row up (it streaks): it is mirrored up instead — the mats softened as they
                # go, so the circle isn't seen twice — and only the corner badge's columns carry straight up
                up = im.crop((0, 0, 1080, top)).transpose(Image.FLIP_TOP_BOTTOM)
                if 'mat' in name:
                    soft = up.filter(ImageFilter.GaussianBlur(45)); fade = Image.linear_gradient('L').resize((1080, top)).transpose(Image.FLIP_TOP_BOTTOM)
                    fade = fade.point(lambda v: min(255, int(v * 2.2)))   # sharp at the seam, soft within the first third
                    up = Image.composite(soft, up, fade)
                navy = np.where(np.abs(a[0].astype(int) - np.array([11, 31, 63])).sum(axis=1) < 90)[0]
                if len(navy) > 40:
                    # the mirrored copy of the badge is painted out with the photo beside it (flipped), whichever side it is on
                    isnavy = np.abs(a[:top].astype(int) - np.array([11, 31, 63])).sum(axis=2) < 90
                    cols = np.where(isnavy.any(axis=0))[0]; b0, b1 = max(0, int(cols.min()) - 24), min(1080, int(cols.max()) + 25)
                    if b1 >= 1079: up.paste(up.crop((2 * b0 - 1080, 0, b0, top)).transpose(Image.FLIP_LEFT_RIGHT), (b0, 0))
                    elif b0 <= 0: up.paste(up.crop((b1, 0, 2 * b1, top)).transpose(Image.FLIP_LEFT_RIGHT), (0, 0))
                    x0, x1 = max(0, int(navy.min()) - 14), min(1080, int(navy.max()) + 15)
                    up.paste(first.crop((x0, 0, x1, top)), (x0, 0))
                first = up
            parts = [first] + parts + [im.crop((0, 1079, 1080, 1080)).resize((1080, bottom), Image.NEAREST)]
        out = Image.new('RGB', (1080, H)); y = 0
        for p in parts: out.paste(p, (0, y)); y += p.size[1]
        assert y == H, (name, y)
        os.makedirs(f'public/social/{folder}', exist_ok=True)
        out.save(f'public/social/{folder}/{name}', optimize=True)
    print('made', name, 'flat-bands' if bands(a) else 'soft-bands' if bands(a, strict=False) else 'mirrored')
