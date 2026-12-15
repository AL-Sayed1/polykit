"""Draw the document icons that Explorer, Finder and Linux file managers show for PolyKit files.

Each icon is a white page with a folded corner, the PolyKit logo in the middle and a coloured label
naming the kind of file. Run from the repository root:  python3 scripts/filetype-icons/build.py
Needs Pillow and the Inter Bold font (fonts-inter on Debian and Ubuntu).
"""
import json
import os
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'assets', 'filetypes')
LOGO = Image.open(os.path.join(ROOT, 'assets', 'icon.png')).convert('RGBA')
FONT = next(p for p in ('/usr/share/fonts/opentype/inter/Inter-Bold.otf',
                        '/usr/share/fonts/truetype/inter/Inter-Bold.ttf') if os.path.exists(p))

BADGE_STYLES = {
    'pkaddon': ('ADDON', (232, 140, 30)),
    'polydeck': ('DECK', (52, 120, 246)),
    'polynote': ('NOTEBOOK', (46, 160, 98)),
    'pkwidget': ('WIDGET', (150, 82, 230)),
}

with open(os.path.join(ROOT, 'package.json'), 'r', encoding='utf-8') as f:
    _pkg = json.load(f)
_assocs = _pkg.get('build', {}).get('fileAssociations', [])
TYPES = {}
for _a in _assocs:
    _ext = _a['ext']
    if _ext not in BADGE_STYLES:
        raise RuntimeError(f'Missing badge style for fileAssociations ext: {_ext}')
    TYPES[_ext] = BADGE_STYLES[_ext]

S = 1024  # drawn at 1024 and scaled down for every smaller size


def page(label, colour):
    img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    left, top, right, bottom = 170, 40, 854, 984
    fold = 190
    outline = [(left, top + 0), (right - fold, top), (right, top + fold), (right, bottom), (left, bottom)]

    shadow = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(shadow).polygon([(x, y + 14) for x, y in outline], fill=(0, 0, 0, 90))
    img.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(18)))

    d = ImageDraw.Draw(img)
    d.polygon(outline, fill=(252, 252, 253, 255), outline=(206, 210, 218, 255), width=6)
    d.polygon([(right - fold, top), (right - fold, top + fold), (right, top + fold)],
              fill=(226, 230, 237, 255), outline=(206, 210, 218, 255), width=6)

    logo = LOGO.resize((430, 430), Image.LANCZOS)
    img.alpha_composite(logo, ((left + right) // 2 - 215, 250))

    band_top = 744
    d.rounded_rectangle((left + 46, band_top, right - 46, band_top + 150), radius=40, fill=colour + (255,))
    size = 104
    while True:
        font = ImageFont.truetype(FONT, size)
        w = d.textlength(label, font=font)
        if w <= (right - left) - 160 or size < 40:
            break
        size -= 4
    d.text(((left + right) / 2, band_top + 75), label, font=font, fill=(255, 255, 255, 255), anchor='mm')
    return img


def main():
    os.makedirs(OUT, exist_ok=True)
    for ext, (label, colour) in TYPES.items():
        img = page(label, colour)
        base = os.path.join(OUT, ext)
        img.resize((512, 512), Image.LANCZOS).save(base + '.png')
        img.save(base + '.ico', sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
        img.save(base + '.icns')
        print('wrote', os.path.relpath(base, ROOT) + '.{png,ico,icns}')


if __name__ == '__main__':
    main()
