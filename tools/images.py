#!/usr/bin/env python3
"""Make the web images from the originals in src/img/  ->  assets/img/<name>-<width>.webp

    python3 tools/images.py        (run after adding or replacing a photo, then python3 tools/build.py)

Each photo gets widths 480, 960 and 1400 px (capped at the original's width), so phones download the small one.
Pages keep referring to assets/img/<name>.jpg in src/pages; tools/build.py swaps in the WebP set.
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC, OUT = ROOT / 'src' / 'img', ROOT / 'assets' / 'img'
WIDTHS = (480, 960, 1400)


def main():
    made = 0
    for src in sorted(SRC.glob('*.jpg')):
        im = Image.open(src).convert('RGB')
        for w in sorted({min(w, im.width) for w in WIDTHS}):
            out = OUT / f'{src.stem}-{w}.webp'
            if out.exists() and out.stat().st_mtime >= src.stat().st_mtime:
                continue
            im.resize((w, round(im.height * w / im.width)), Image.LANCZOS).save(out, 'WEBP', quality=72, method=6)
            made += 1
    print(f'{made} image(s) written to assets/img/')


if __name__ == '__main__':
    main()
