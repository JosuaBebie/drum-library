#!/usr/bin/env python3
"""Zieht die benötigten Symbole als SVG-Pfade aus der Musikschrift Bravura (SIL OFL) → src/lib/glyphen.ts.

Nur nötig, wenn ein neues Symbol dazukommt:
  pip install fonttools brotli
  python3 scripts/glyphen.py <bravura.woff2>
Einheit: 10 pro Zwischenraum im Notensystem.
"""
import json
import re
import sys
from pathlib import Path

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

GLYPHEN = {
    "schluessel": 0xE069, **{f"zahl{i}": 0xE080 + i for i in range(10)},
    "normal": 0xE0A4, "normalHalb": 0xE0A3, "normalGanz": 0xE0A2,
    "kreuz": 0xE0A9, "kreuzHalb": 0xE0A8, "kreuzGanz": 0xE0A7,
    "kreis": 0xE114,
    "kreuzKreis": 0xE0B3, "kreuzKreisHalb": 0xE0B2, "kreuzKreisGanz": 0xE0B1,
    "dreieck": 0xE0BE, "dreieckHalb": 0xE0BC, "dreieckGanz": 0xE0BB, "dreieckLeer": 0xE0BD,
    "raute": 0xE0DB, "rauteHalb": 0xE0D9, "rauteGanz": 0xE0D8, "rauteLeer": 0xE0DD,
    "schraeg": 0xE0CF, "schraegHalb": 0xE0D1, "schraegGanz": 0xE0D3,
    "pause192": 0xE4E3, "pause96": 0xE4E4, "pause48": 0xE4E5, "pause24": 0xE4E6,
    "pause12": 0xE4E7, "pause6": 0xE4E8, "pause3": 0xE4E9,
    "fahne1oben": 0xE240, "fahne1unten": 0xE241, "fahne2oben": 0xE242, "fahne2unten": 0xE243,
    "fahne3oben": 0xE244, "fahne3unten": 0xE245,
    "triole": 0xE883, "zwei": 0xE882, "punkt": 0xE1E7,
    "wiederholung1": 0xE500, "wiederholung2": 0xE501,
    "knopf192": 0xE1D2, "knopf96": 0xE1D3, "knopf48": 0xE1D5, "knopf24": 0xE1D7,
    "knopf12": 0xE1D9, "knopf6": 0xE1DB,
}

# Der Strich durch schräge Köpfe (Cross Stick) ist in Bravura kurz und in kleinen Noten schlecht zu sehen.
# Pro Zeichen: Was links und rechts dieser x-Werte liegt, gehört zum Strichende und rückt um (dx, dy) nach aussen.
LAENGER = {
    "schraeg": (-2.2, 13.9, 3.3, 2.35),
    "schraegHalb": (-1.8, 14.5, 3.3, 2.15),
    "schraegGanz": (0.01, 16.3, 3.0, 1.95),
}


def verlaengere(pfad, links, rechts, dx, dy):
    def punkt(t):
        x, y = float(t[1]), float(t[2])
        if x <= links and y > 2:
            x, y = x - dx, y + dy
        elif x >= rechts and y < -2:
            x, y = x + dx, y - dy
        else:
            return t[0]
        return f"{round(x, 2):g} {round(y, 2):g}"
    return re.sub(r"(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)", punkt, pfad)


font = TTFont(sys.argv[1])
cmap, glyphs = font.getBestCmap(), font.getGlyphSet()
k = 40 / font["head"].unitsPerEm
zeilen = []
for name, code in GLYPHEN.items():
    glyph = glyphs[cmap[code]]
    pfad = SVGPathPen(glyphs, ntos=lambda v: f"{v:.2f}".rstrip("0").rstrip("."))
    glyph.draw(TransformPen(pfad, (k, 0, 0, -k, 0, 0)))
    grenzen = BoundsPen(glyphs)
    glyph.draw(grenzen)
    breite, d = grenzen.bounds[2] * k / 10, pfad.getCommands()
    if name in LAENGER:
        breite, d = breite + LAENGER[name][2] / 10, verlaengere(d, *LAENGER[name])
    zeilen.append(f"  {name}: {{ breite: {breite:.2f}, pfad: {json.dumps(d)} }},")

ziel = Path(__file__).parent.parent / "src/lib/glyphen.ts"
ziel.write_text(
    "// Erzeugt von scripts/glyphen.py aus der Musikschrift Bravura (SIL Open Font License, siehe\n"
    "// public/BRAVURA-LIZENZ.txt). Nicht von Hand ändern. Pfade: 10 Einheiten = 1 Zwischenraum.\n"
    "export const GLYPHEN = {\n" + "\n".join(zeilen) + "\n} as const;\n\nexport type Glyph = keyof typeof GLYPHEN;\n"
)
print(f"{len(zeilen)} Symbole → {ziel}")
