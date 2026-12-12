"""Rasterise the app's own site-plan glyphs to PNG, for the KMZ.

The SVG is built exactly as FleetMap's siteIcon() builds it, from paths and
colours read out of the source (glyphs.json), so the KMZ and the dashboard
cannot drift apart. Qt does the rasterising; nothing is retyped by hand.

Run through Cad2earth's qgis-python.sh, which supplies QGIS's Python.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
QGIS = r"C:/Program Files/QGIS 3.44.15"

# qgis-python.sh puts QGIS/bin on PATH, but the Qt5 DLLs live elsewhere and
# QtSvg fails to load without them.
for d in (QGIS + "/apps/Qt5/bin", QGIS + "/bin"):
    if os.path.isdir(d):
        os.add_dll_directory(d)
        os.environ["PATH"] = d + os.pathsep + os.environ["PATH"]
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
plugins = QGIS + "/apps/Qt5/plugins"
if os.path.isdir(plugins):
    os.environ["QT_PLUGIN_PATH"] = plugins

from PyQt5.QtCore import QByteArray, Qt
from PyQt5.QtGui import QGuiApplication, QImage, QPainter
from PyQt5.QtSvg import QSvgRenderer

SIZE = 64

def svg_for(glyph, color):
    """The markup FleetMap's siteIcon() produces, at SIZE instead of 26."""
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{SIZE}" height="{SIZE}" viewBox="0 0 24 24">'
        f'<circle cx="12" cy="12" r="11" fill="{color}" stroke="#0b1220" stroke-width="1.6"/>'
        '<g fill="none" stroke="#0b1220" stroke-width="1.8" stroke-linecap="round" '
        'stroke-linejoin="round" transform="translate(12 12) scale(0.62) translate(-12 -12)">'
        f'{glyph}</g></svg>'
    )

def main():
    app = QGuiApplication(sys.argv)          # noqa: F841 - needed for QImage/QPainter
    cats = json.load(open(os.path.join(HERE, "glyphs.json"), encoding="utf-8"))
    out = os.path.join(HERE, "icons")
    os.makedirs(out, exist_ok=True)

    for name, v in cats.items():
        markup = svg_for(v["glyph"], v["color"])
        renderer = QSvgRenderer(QByteArray(markup.encode("utf-8")))
        if not renderer.isValid():
            raise SystemExit(f"{name}: Qt rejected the SVG")
        img = QImage(SIZE, SIZE, QImage.Format_ARGB32)
        img.fill(Qt.transparent)
        p = QPainter(img)
        p.setRenderHint(QPainter.Antialiasing, True)
        renderer.render(p)
        p.end()
        path = os.path.join(out, f"{name}.png")
        if not img.save(path, "PNG"):
            raise SystemExit(f"{name}: could not write {path}")
        print(f"  {name:9} {os.path.getsize(path):5d} B  {v['color']}  {v['label']}")

if __name__ == "__main__":
    main()
