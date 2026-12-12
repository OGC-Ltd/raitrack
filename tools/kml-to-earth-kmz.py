"""Make a Google Earth KMZ of a site survey, wearing the dashboard's own icons.

    python tools/kml-to-earth-kmz.py tools/kabras-site.kml public/kabras-site.geojson \
           "../maps/Kabras site plan.kmz" --name "Kabras"

The surveys arrive from Google My Maps / Earth Pro, where every pin carries a
"managed style" - at Nzoia all of them a base64 CCTV camera. Opened in Google
Earth a gate, a weighbridge and a fuel pump therefore look identical, while the
dashboard has drawn them apart since the site layer was built. This puts
FleetMap's own glyphs in the KMZ so the two read the same.

A pin's category is NOT re-derived here. It is read from the site geojson that
tools/kml-to-site.mjs made from this very KML, matched on COORDINATES - the
converter renames the fence (--name) and cleans some pin names, so a name key
misses exactly those. Anything the converter did not keep (duplicates) falls
back to the `other` glyph rather than being dropped.

What goes out: every gx:CascadingStyle, StyleMap and anonymous Style, any
GroundOverlay, and any Placemark with no geometry. At Nzoia that was 23.7 KB of
dead styling including two embedded cameras; Kabras' overlay is a remote
Google-hosted image, hidden by default, which a self-contained KMZ cannot rely
on. The SOURCE KML is never modified.

Icons come from tools/render-site-icons.py; run that first if icons/ is absent.
"""
import argparse
import json
import os
import re
import sys
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))

# Site perimeter, from src/lib/zoneLegend.js (the satellite colour).
PERIMETER = "#f1f5f9"


def kml_color(hex_rgb, alpha="ff"):
    """#rrggbb -> aabbggrr, the order KML wants."""
    h = hex_rgb.lstrip("#")
    return f"{alpha}{h[4:6]}{h[2:4]}{h[0:2]}".lower()


def read_kml(path):
    if zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as z:
            name = next(n for n in z.namelist() if n.endswith(".kml"))
            return z.read(name).decode("utf-8")
    with open(path, encoding="utf-8") as fh:
        return fh.read()


def lookups(geojson_path):
    """Two ways into the site plan: by position, and by the name it was given.

    Neither alone is enough. kml-to-site.mjs renames the fence (--name) and
    cleans pin names, so a name key misses exactly those - but it records the
    original in `aliases`, which is what makes the name route work at all.
    Position misses too: build-kabras-site.mjs nudged Civil Office 2 m, and
    rounding a tie at 6 dp sent Junior Houses to a neighbouring key though the
    coordinate is identical. Position is tried first, name second.
    """
    fc = json.load(open(geojson_path, encoding="utf-8"))
    by_pt, by_name = {}, {}
    for f in fc["features"]:
        g, p = f["geometry"], f["properties"]
        pts = g["coordinates"][0] if g["type"] == "Polygon" else [g["coordinates"]]
        by_pt[(round(float(pts[0][0]), 6), round(float(pts[0][1]), 6))] = p["category"]
        for n in [p["name"], *(p.get("aliases") or [])]:
            by_name[n.strip().casefold()] = p["category"]
    return by_pt, by_name


def style_blocks(cats):
    out = []
    for cat in cats:
        out.append(
            f'\t<Style id="site_{cat}">\n'
            f'\t\t<IconStyle>\n'
            f'\t\t\t<scale>1.0</scale>\n'
            f'\t\t\t<Icon><href>files/icons/{cat}.png</href></Icon>\n'
            f'\t\t\t<hotSpot x="0.5" y="0.5" xunits="fraction" yunits="fraction"/>\n'
            f'\t\t</IconStyle>\n'
            f'\t\t<LabelStyle><scale>0.8</scale></LabelStyle>\n'
            f'\t</Style>'
        )
    out.append(
        f'\t<Style id="site_perimeter">\n'
        f'\t\t<LineStyle><color>{kml_color(PERIMETER)}</color><width>2.6</width></LineStyle>\n'
        f'\t\t<PolyStyle><color>{kml_color(PERIMETER, "2e")}</color></PolyStyle>\n'
        f'\t</Style>'
    )
    return "\n".join(out)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("source", help="the survey, .kml or .kmz (never modified)")
    ap.add_argument("geojson", help="the site plan tools/kml-to-site.mjs built from it")
    ap.add_argument("out", help="the .kmz to write")
    ap.add_argument("--name", help="rename the Document, as the site is known")
    ap.add_argument("--icons", default=os.path.join(HERE, "icons"),
                    help="where render-site-icons.py put the PNGs")
    a = ap.parse_args(argv)

    glyphs = json.load(open(os.path.join(a.icons, "..", "glyphs.json"), encoding="utf-8")) \
        if os.path.exists(os.path.join(a.icons, "..", "glyphs.json")) else None
    kml = read_kml(a.source)
    by_pt, by_name = lookups(a.geojson)

    # ---- drop what cannot draw ------------------------------------------
    # My Maps writes its slides out as Placemarks carrying a name and a style
    # and no geometry at all - at Nzoia, "Untitled slide", the caption that
    # went with the GroundOverlay stripped below. Google Earth shows them as
    # empty rows in Places that fly the camera nowhere. No <coordinates>
    # anywhere in the Placemark means nothing to draw: a MultiGeometry still
    # has them, so this only takes the genuinely empty ones.
    empty = []

    def drop_empty(m):
        pm = m.group(0)
        if "<coordinates>" in pm:
            return pm                      # whitespace included: a no-op
        n = re.search(r"<name>(.*?)</name>", pm, re.S)
        empty.append(n.group(1).strip() if n else "(unnamed)")
        return ""

    kml = re.sub(r"[ \t]*<Placemark\b.*?</Placemark>\s*", drop_empty, kml, flags=re.S)

    # ---- repoint every placemark ----------------------------------------
    used, matched, fell_back = set(), {}, []

    def key(xy):
        return (round(float(xy[0]), 6), round(float(xy[1]), 6))

    def fix(m):
        pm = m.group(0)
        name = re.search(r"<name>(.*?)</name>", pm, re.S)
        coords = re.search(r"<coordinates>(.*?)</coordinates>", pm, re.S)
        if not name or not coords:
            return pm                      # nothing to draw; leave it alone
        n = name.group(1).strip()
        first = coords.group(1).strip().split()[0].split(",")[:2]
        cat = by_pt.get(key(first)) or by_name.get(n.casefold())
        if cat is None:
            cat = "other"                  # not in the site plan at all
            fell_back.append(n)
        used.add(cat)
        matched[n] = cat
        url = f"#site_{cat}"
        if re.search(r"<styleUrl>.*?</styleUrl>", pm, re.S):
            return re.sub(r"<styleUrl>.*?</styleUrl>", f"<styleUrl>{url}</styleUrl>",
                          pm, count=1, flags=re.S)
        return pm.replace("</name>", f"</name>\n\t\t<styleUrl>{url}</styleUrl>", 1)

    kml = re.sub(r"<Placemark.*?</Placemark>", fix, kml, flags=re.S)

    icon_cats = sorted(c for c in used if c != "perimeter")
    i = kml.index("<Placemark")
    i = kml.rfind("\n", 0, i) + 1
    kml = kml[:i] + style_blocks(icon_cats) + "\n" + kml[i:]

    # ---- strip what the export brought with it --------------------------
    # Wholesale, not by reference-counting: a selective prune left StyleMaps
    # pointing at styles it had just deleted.
    dropped = []

    def drop(m):
        dropped.append(m.group(0))
        return ""

    kml = re.sub(r"[ \t]*<gx:CascadingStyle\b.*?</gx:CascadingStyle>\s*", drop, kml, flags=re.S)
    kml = re.sub(r'[ \t]*<StyleMap id="__managed[^"]*">.*?</StyleMap>\s*', drop, kml, flags=re.S)
    kml = re.sub(r"[ \t]*<Style>.*?</Style>\s*", drop, kml, flags=re.S)
    overlays = re.findall(r"<GroundOverlay\b", kml)
    kml = re.sub(r"[ \t]*<GroundOverlay\b.*?</GroundOverlay>\s*", "", kml, flags=re.S)
    kml = re.sub(r"[ \t]*<styleUrl>#__managed[^<]*</styleUrl>\s*", "\n\t\t", kml)

    if a.name:
        kml = re.sub(r"(<Document[^>]*>\s*<name>)(.*?)(</name>)",
                     lambda m: m.group(1) + a.name + m.group(3), kml, count=1, flags=re.S)

    assert "__managed" not in kml, "a My Maps style reference survived"
    assert "data:image" not in kml, "an embedded image survived"

    # ---- write -----------------------------------------------------------
    os.makedirs(os.path.dirname(os.path.abspath(a.out)) or ".", exist_ok=True)
    with zipfile.ZipFile(a.out, "w", zipfile.ZIP_DEFLATED) as w:
        w.writestr("doc.kml", kml.encode("utf-8"))
        for cat in icon_cats:
            png = os.path.join(a.icons, cat + ".png")
            if not os.path.exists(png):
                raise SystemExit(f"no icon for {cat}: run tools/render-site-icons.py")
            w.write(png, f"files/icons/{cat}.png")

    from collections import Counter
    tally = Counter(matched.values())
    print(f"  {len(matched)} placemarks -> {a.out}")
    print("  " + ", ".join(f"{k} {v}" for k, v in sorted(tally.items())))
    print(f"  dropped {len(dropped)} style blocks ({sum(len(d) for d in dropped)} bytes)"
          f"{f', {len(overlays)} ground overlay(s)' if overlays else ''}")
    if empty:
        print(f"  dropped {len(empty)} placemark(s) with no geometry: {empty}")
    if fell_back:
        print(f"  not in the site plan, drawn as 'other': {fell_back}")


if __name__ == "__main__":
    main()
