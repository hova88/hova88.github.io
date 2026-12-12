"""Build small, local Chinese variable fonts for the captions and headings."""

import hashlib
import re
import subprocess
import tempfile
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "fonts"
REV = "97b86ff6f36da243cc5de16185f9e82eebec2970"
DIGESTS = {
    "Sans": "a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da",
    "Serif": "050080d9255a86808f2945bffac582b31ef32bc36411ce29563b4961670c66f9",
}
SOURCES = (
    "vis/*.js",
    "vis/lessons/*.js",
    "vis/engine/*.js",
    "vis/audio/timing.js",
    "scripts/*.mjs",
    "scripts/film/*.js",
    "studio/*.js",
    "studio/index.html",
)


def text(kind):
    if kind == "Serif":
        # The editorial face appears only on static headings. Article copy and
        # future user titles are typeset with the reader's native Chinese fonts.
        captions = (ROOT / "vis/index.html").read_text(encoding="utf8")
        titles = re.findall(r"<h[12]\b[^>]*>(.*?)</h[12]>", captions, re.DOTALL)
        return "".join(titles) + "视线，留在路上。作者登录已发布"
    return "".join(
        f.read_text(encoding="utf8") for glob in SOURCES for f in sorted(ROOT.glob(glob))
    )


def build(kind, temp):
    slug = f"noto{kind.lower()}sc"
    base = f"https://raw.githubusercontent.com/google/fonts/{REV}/ofl/{slug}/"
    source = temp / f"{kind}.ttf"
    subprocess.run(
        ["curl", "-fsSL", "--retry", "2", "-o", str(source), base + f"Noto{kind}SC%5Bwght%5D.ttf"],
        check=True,
    )
    if hashlib.sha256(source.read_bytes()).hexdigest() != DIGESTS[kind]:
        raise ValueError("Unexpected font data for " + kind)
    glyphs = "".join(sorted({c for c in text(kind) if ord(c) >= 0x3000}))
    name = f"noto-{kind.lower()}-sc.woff2"
    dest = temp / name
    subset.main(
        [
            str(source),
            "--text=" + glyphs,
            "--flavor=woff2",
            "--no-hinting",
            "--layout-features=*",
            "--name-IDs=*",
            "--output-file=" + str(dest),
        ]
    )
    with TTFont(dest) as font:
        missing = set(glyphs).difference(map(chr, font.getBestCmap()))
        if missing:
            raise ValueError("Missing glyphs: " + "".join(sorted(missing)))
    (OUT / name).write_bytes(dest.read_bytes())
    print(name, len(glyphs), "characters,", dest.stat().st_size, "bytes")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        for family in DIGESTS:
            build(family, Path(tmp))
