"""Bangun paket lokasi dari ekstrak Nusa Tenggara OSM. Tidak mengakses API PDAM."""

import argparse
import gzip
import json
import math
import tempfile
import osmium
from pathlib import Path
from shapely.geometry import Polygon, LineString, box
from shapely.ops import linemerge
from shapely import make_valid

root = Path(__file__).resolve().parent
WIDTH = {
    "trunk": 11,
    "primary": 10,
    "secondary": 8,
    "tertiary": 7,
    "primary_link": 6,
    "secondary_link": 6,
    "trunk_link": 6,
    "residential": 4.5,
    "service": 3.6,
    "unclassified": 4,
    "living_street": 4,
    "track": 3,
    "path": 1.6,
    "pedestrian": 3,
    "footway": 1.5,
}
regions = {
    "barat": (116.251, -8.7407, 2100, 1880),
    "pujut": (116.277, -8.781, 3100, 4410),
    "kuta": (116.294, -8.896, 3400, 2580),
}


def parts(g):
    if g.is_empty:
        return
    if hasattr(g, "geoms"):
        for item in g.geoms:
            yield from parts(item)
    else:
        yield g


def flat(pts):
    return [round(v, 1) for p in pts for v in p]


def export(key, params, tmp):
    x, y, w, h = params
    bounds = box(-w, -h, w, h)

    def local(p):
        return [((a - x) * 110000, (y - b) * 110574) for a, b in p]

    def nearby(a, b):
        return abs((a - x) * 110000) < w + 1250 and abs((y - b) * 110574) < h + 1250

    roads = []
    houses = []
    rivers = []
    water = []
    grass = []
    wood = []
    coast = []
    sand = []
    airfield = []
    features = {}
    for fname in ["lombok", "air"]:
        for line in open(tmp / (fname + ".jsonl")):
            if not any(
                c in line
                for c in [
                    '"highway"',
                    '"waterway"',
                    '"building"',
                    '"natural"',
                    '"aeroway"',
                    '"landuse"',
                    '"leisure"',
                ]
            ):
                continue
            i, t, p = json.loads(line)
            if len(p) < 2:
                continue
            if not nearby(*p[0]) and not (len(p) > 12 and any(nearby(*a) for a in p)):
                continue
            points = local(p)
            if t.get("natural") == "coastline" and p[0] != p[-1]:
                coast.append(LineString(points))
                continue
            if not LineString(points).intersects(bounds) and not (
                len(p) > 3 and Polygon(points).intersects(bounds)
            ):
                continue
            if key == "kuta" and i in (942267289, 278760894):
                features["lintasan" if i == 942267289 else "pit"] = list(
                    zip(*[iter(flat([((a - 116.3025) * 110000, (-8.8985 - b) * 110574) for a, b in p]))] * 2)
                )
            if (
                t.get("highway") in WIDTH
                or t.get("waterway") in ["river", "stream", "canal"]
                or t.get("aeroway") in ["runway", "taxiway"]
            ):
                if t.get("tunnel") or "area" in t:
                    continue
                for g in parts(LineString(points).intersection(bounds)):
                    if g.length < 2:
                        continue
                    k = t.get("highway")
                    s = g.simplify(0.38)
                    d = flat(s.coords)
                    if k:
                        roads.append(dict(k=k, w=WIDTH[k], n=t.get("name", ""), p=d))
                    elif "aeroway" in t:
                        airfield.append(dict(w=45 if t["aeroway"] == "runway" else 23, p=d))
                    else:
                        rivers.append(dict(w=13 if t["waterway"] == "river" else 4, p=d))
                continue
            if len(points) < 4 or p[0] != p[-1]:
                continue
            if t.get("building") and i not in {702125112, 1041715055, 1154505243, 1154505244, 1154505248}:
                poly = Polygon(points)
                if not poly.is_valid or poly.area < 14 or poly.area > 14000:
                    continue
                u, v = poly.centroid.coords[0]
                if not bounds.contains(poly.centroid):
                    continue
                corners = list(poly.minimum_rotated_rectangle.exterior.coords)
                a, b, c = corners[:3]
                L, B = math.dist(a, b), math.dist(b, c)
                if L < B:
                    a, b = b, c
                    L, B = B, L
                angle = math.atan2(b[1] - a[1], b[0] - a[0])
                s = (i * 17371 % 10000) / 10000
                floors = (
                    int(t["building:levels"])
                    if t.get("building:levels", "").isdigit()
                    else (2 if poly.area > 450 or s > 0.943 else 1)
                )
                item = dict(
                    o=[round(u, 1), round(v, 1), round(L, 1), round(B, 1), round(angle, 4)],
                    s=s,
                    a="l",
                    h=round(3.35 * floors + 0.5 * s, 1),
                    l=floors,
                )
                if poly.area > 400 or poly.area < L * B * 0.68:
                    item.update(a="d", p=flat(poly.simplify(0.35).exterior.coords[:-1]))
                houses.append(item)
            elif (
                fname == "air"
                or t.get("natural") in ["beach", "wood"]
                or t.get("landuse") in ("forest", "farmland", "orchard")
                or t.get("leisure") == "park"
            ):
                dest = (
                    water
                    if fname == "air"
                    else (
                        sand
                        if t.get("natural") == "beach"
                        else grass if t.get("landuse") == "farmland" else wood
                    )
                )
                for g in parts(make_valid(Polygon(points)).intersection(bounds)):
                    if isinstance(g, Polygon) and g.area > 40:
                        dest.append(flat(g.simplify(1).exterior.coords[:-1]))
    if coast:
        for line in parts(linemerge(coast)):
            if line.length < 7000:
                continue
            ring = list(line.coords)

            shape = make_valid(Polygon(ring + [(ring[-1][0], h + 50), (ring[0][0], h + 50)]))
            for g in parts(shape.intersection(bounds)):
                if g.area > 5000:
                    water.append(flat(g.simplify(0.8).exterior.coords[:-1]))
    if features:
        (root / "src/sirkuit.json").write_text(json.dumps(features, separators=(",", ":")) + "\n")
    # Paket gzip terpisah agar klien hanya mengunduh wilayah aktif.
    data = dict(
        asal=[x, y, 110000, 110574],
        batas=[-w, -h, w, h],
        jalan=roads,
        bangunan=houses,
        air=water,
        sungai=rivers,
        pohon=[],
        sawah=grass,
        hutan=wood,
        pasir=sand,
        landas=airfield,
    )
    path = root / ("public/data/" + key + ".bin")
    path.write_bytes(gzip.compress(json.dumps(data, separators=(",", ":")).encode(), mtime=0))
    print(key, path.stat().st_size, len(roads), len(houses), len(water), len(sand), flush=True)


def extract(pbf, tmp):
    # Pertahankan multipolygon seperti Waduk Batujai sebagai satu perairan.
    with (tmp / "air.jsonl").open("w") as out:
        for o in (
            osmium.FileProcessor(pbf).with_areas().with_filter(osmium.filter.EntityFilter(osmium.osm.AREA))
        ):
            if o.tags.get("natural") != "water" and o.tags.get("landuse") != "reservoir":
                continue
            for ring in o.outer_rings():
                q = ring[0].location
                if q.valid() and 116.2 < q.lon < 116.35 and -8.94 < q.lat < -8.68:
                    points = [[n.lon, n.lat] for n in ring if n.location.valid()]
                    out.write(json.dumps([o.orig_id(), dict(o.tags), points]) + "\n")
    with (tmp / "lombok.jsonl").open("w") as out:
        ways = (
            osmium.FileProcessor(pbf, osmium.osm.NODE | osmium.osm.WAY)
            .with_locations()
            .with_filter(osmium.filter.EntityFilter(osmium.osm.WAY))
            .with_filter(
                osmium.filter.KeyFilter(
                    "building", "highway", "aeroway", "natural", "waterway", "leisure", "landuse"
                )
            )
        )
        for o in ways:
            if not o.nodes:
                continue
            q = o.nodes[0].location
            if not q.valid() or not (116.09 < q.lon < 116.405 and -8.965 < q.lat < -8.655):
                continue
            points = [[n.lon, n.lat] for n in o.nodes if n.location.valid()]
            out.write(json.dumps([o.id, dict(o.tags), points], separators=(",", ":")) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("pbf", help="Lokasi nusa-tenggara-261231.osm.pbf")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as directory:
        tmp = Path(directory)
        extract(args.pbf, tmp)
        for key, params in regions.items():
            export(key, params, tmp)
