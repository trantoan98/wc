#!/usr/bin/env python3
"""Filter public toilets (amenity=toilets) from OpenStreetMap data and export regional JSON files.

Usage:
  # Fetch all 8 Japan regional extracts from Geofabrik and build data/
  python3 scripts/build_toilets.py --fetch-regions

  # Fetch specific regions only (for quick testing)
  python3 scripts/build_toilets.py --fetch-regions shikoku kanto

  # Process a local GeoJSONSeq / GeoJSON / Overpass JSON file for one region
  python3 scripts/build_toilets.py --input toilets.geojsonseq --region kanto --out data
"""

import argparse
import datetime
import json
import pathlib
import subprocess
import sys
import tempfile
import urllib.request

GEOFABRIK_BASE = "https://download.geofabrik.de/asia/japan"
USER_AGENT = "wc-gan-day-builder/1.0 (https://trantoan98.github.io/wc/)"

REGIONS = [
    ("hokkaido", "北海道 (Hokkaido)"),
    ("tohoku", "東北 (Tohoku)"),
    ("kanto", "関東 (Kanto)"),
    ("chubu", "中部 (Chubu)"),
    ("kansai", "関西 (Kansai)"),
    ("chugoku", "中国 (Chugoku)"),
    ("shikoku", "四国 (Shikoku)"),
    ("kyushu", "九州・沖縄 (Kyushu & Okinawa)"),
]
REGION_LABELS = dict(REGIONS)
EXCLUDED_ACCESS = {"private", "no"}


def extract_point(geom):
    """Return (lat, lon) centroid for GeoJSON Point, Polygon, or MultiPolygon."""
    if not geom:
        return None
    gtype = geom.get("type")
    coords = geom.get("coordinates")
    if not coords:
        return None
    if gtype == "Point" and len(coords) >= 2:
        return float(coords[1]), float(coords[0])
    pts = []
    if gtype == "Polygon" and coords[0]:
        pts = coords[0]
    elif gtype == "MultiPolygon" and coords[0] and coords[0][0]:
        pts = coords[0][0]
    elif gtype == "LineString":
        pts = coords
    if not pts:
        return None
    # Drop closing duplicate vertex if present
    if len(pts) > 1 and pts[0] == pts[-1]:
        pts = pts[:-1]
    lon = sum(float(p[0]) for p in pts) / len(pts)
    lat = sum(float(p[1]) for p in pts) / len(pts)
    return lat, lon


def clean_str(val, max_len):
    if val is None:
        return ""
    s = " ".join(str(val).replace(";", " · ").split())
    return s[:max_len]


CUSTOMER_SHOPS = {
    "convenience", "supermarket", "department_store", "mall",
    "chemist", "drugstore", "doityourself", "hardware",
}
CUSTOMER_AMENITIES = {
    "restaurant", "cafe", "fast_food", "bar", "pub",
    "food_court", "fuel", "bank", "pharmacy",
}


def build_flags(tags):
    flags = []
    is_standalone = tags.get("amenity") == "toilets"
    if not is_standalone:
        flags.append("i")
    wc_val = tags.get("toilets:wheelchair") or tags.get("wheelchair")
    if wc_val == "yes":
        flags.append("w")
    fee_val = tags.get("toilets:fee") or tags.get("fee")
    if fee_val == "no":
        flags.append("f")
    elif fee_val == "yes":
        flags.append("x")
    if tags.get("male") == "yes" or tags.get("toilets:male") == "yes":
        flags.append("m")
    if tags.get("female") == "yes" or tags.get("toilets:female") == "yes":
        flags.append("e")
    access = str(tags.get("access") or "").strip().lower()
    t_access = str(tags.get("toilets:access") or "").strip().lower()
    shop = str(tags.get("shop") or "").strip().lower()
    amenity = str(tags.get("amenity") or "").strip().lower()
    is_commercial = (shop in CUSTOMER_SHOPS or amenity in CUSTOMER_AMENITIES) and not is_standalone
    if t_access == "customers":
        flags.append("c")
    elif t_access in {"yes", "public", "permissive"}:
        flags.append("p")
    elif is_commercial:
        # Store-level access=yes means shop entry is public, not confirmed public toilet access.
        flags.append("c")
    elif access == "customers":
        flags.append("c")
    elif access in {"yes", "public", "permissive"}:
        flags.append("p")
    if (
        tags.get("changing_table") == "yes"
        or tags.get("diaper") == "yes"
        or tags.get("toilets:changing_table") == "yes"
    ):
        flags.append("b")
    name_txt = str(tags.get("name") or "") + " " + str(tags.get("description") or "") + " " + str(tags.get("name:en") or "")
    if (
        tags.get("unisex") == "yes"
        or tags.get("toilets:unisex") == "yes"
        or tags.get("multipurpose") == "yes"
        or any(k in name_txt for k in ("多目的", "だれでも", "みんなの", "ユニバーサル"))
        or "multipurpose" in name_txt.lower()
    ):
        flags.append("u")
    if (
        tags.get("toilets:ostomate") == "yes"
        or tags.get("ostomate") == "yes"
        or tags.get("ostomy") == "yes"
        or tags.get("toilets:disposal") == "ostomy"
        or "オストメイト" in name_txt
        or "ostomate" in name_txt.lower()
    ):
        flags.append("o")
    return "".join(flags)


def parse_item(lat, lon, tags):
    is_standalone = tags.get("amenity") == "toilets"
    t_val = str(tags.get("toilets") or "").strip().lower()
    t_access = str(tags.get("toilets:access") or "").strip().lower()
    has_indoor = (t_val == "yes") or (t_access in {"yes", "public", "permissive", "customers"})
    if not is_standalone and not has_indoor:
        return None
    if not is_standalone and t_val == "no":
        return None
    if t_access in EXCLUDED_ACCESS:
        return None
    access = str(tags.get("access") or "").strip().lower()
    if not t_access and access in EXCLUDED_ACCESS:
        return None
    lat_r = round(lat, 5)
    lon_r = round(lon, 5)
    name = clean_str(tags.get("name") or tags.get("name:ja") or tags.get("name:en") or tags.get("brand"), 60)
    hours = clean_str(tags.get("opening_hours"), 32)
    flags = build_flags(tags)
    return [lat_r, lon_r, name, hours, flags]


def parse_source(path):
    """Read GeoJSONSeq (from osmium export), GeoJSON FeatureCollection, or Overpass JSON."""
    items = []
    seen = set()
    p = pathlib.Path(path)

    def add_candidate(item):
        if not item:
            return
        # Deduplicate points within ~1.1m grid (or ~11m if unnamed)
        key = (round(item[0], 4), round(item[1], 4), item[2])
        if key in seen:
            return
        seen.add(key)
        items.append(item)

    if p.suffix.lower() in {".geojsonseq", ".ndjson"}:
        with p.open("r", encoding="utf-8") as f:
            for raw in f:
                line = raw.strip().lstrip("\x1e")
                if not line:
                    continue
                feat = json.loads(line)
                pt = extract_point(feat.get("geometry"))
                if pt:
                    add_candidate(parse_item(pt[0], pt[1], feat.get("properties") or {}))
    else:
        data = json.loads(p.read_text(encoding="utf-8"))
        if isinstance(data, dict) and "features" in data:
            for feat in data["features"]:
                pt = extract_point(feat.get("geometry"))
                if pt:
                    add_candidate(parse_item(pt[0], pt[1], feat.get("properties") or {}))
        elif isinstance(data, dict) and "elements" in data:
            for el in data["elements"]:
                lat = el.get("lat") if el.get("lat") is not None else (el.get("center") or {}).get("lat")
                lon = el.get("lon") if el.get("lon") is not None else (el.get("center") or {}).get("lon")
                if lat is not None and lon is not None:
                    add_candidate(parse_item(float(lat), float(lon), el.get("tags") or {}))
        else:
            raise ValueError(f"Unsupported input format: {p}")

    items.sort(key=lambda x: (x[0], x[1]))
    return items


def compute_bounds(items):
    if not items:
        return None
    lats = [i[0] for i in items]
    lons = [i[1] for i in items]
    return [round(min(lats), 4), round(min(lons), 4), round(max(lats), 4), round(max(lons), 4)]


def write_region_file(out_dir, region_id, items, today):
    toilets_dir = out_dir / "toilets"
    toilets_dir.mkdir(parents=True, exist_ok=True)
    bounds = compute_bounds(items)
    label = REGION_LABELS.get(region_id, region_id)
    payload = {
        "region": region_id,
        "label": label,
        "updated": today,
        "source": "OpenStreetMap contributors (ODbL)",
        "count": len(items),
        "bounds": bounds,
        "items": items,
    }
    target = toilets_dir / f"{region_id}.json"
    target.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    return {
        "id": region_id,
        "label": label,
        "file": f"data/toilets/{region_id}.json",
        "count": len(items),
        "bounds": bounds,
        "updated": today,
    }


def rebuild_index(out_dir, today):
    """Rebuild data/index.json from all existing regional JSON files under data/toilets/."""
    toilets_dir = out_dir / "toilets"
    regions_meta = []
    total = 0
    order = {rid: idx for idx, (rid, _) in enumerate(REGIONS)}
    for jf in sorted(toilets_dir.glob("*.json"), key=lambda x: (order.get(x.stem, 999), x.stem)):
        d = json.loads(jf.read_text(encoding="utf-8"))
        count = int(d.get("count", len(d.get("items", []))))
        total += count
        regions_meta.append({
            "id": d["region"],
            "label": d.get("label", d["region"]),
            "file": f"data/toilets/{jf.name}",
            "count": count,
            "bounds": d.get("bounds"),
            "updated": d.get("updated", today),
        })
    index_payload = {
        "updated": today,
        "source": "OpenStreetMap contributors (ODbL)",
        "licenseUrl": "https://www.openstreetmap.org/copyright",
        "total": total,
        "regions": regions_meta,
    }
    index_path = out_dir / "index.json"
    index_path.write_text(json.dumps(index_payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Wrote {index_path}: {len(regions_meta)} regions, {total} toilets total.")


def fetch_and_extract_region(region_id, tmp_dir):
    url = f"{GEOFABRIK_BASE}/{region_id}-latest.osm.pbf"
    pbf = tmp_dir / f"{region_id}.osm.pbf"
    filtered = tmp_dir / f"{region_id}-toilets.osm.pbf"
    geojsonseq = tmp_dir / f"{region_id}-toilets.geojsonseq"

    print(f"[{region_id}] Downloading {url} ...")
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=180) as resp, pbf.open("wb") as out:
        while True:
            chunk = resp.read(1024 * 1024)
            if not chunk:
                break
            out.write(chunk)

    print(f"[{region_id}] Filtering amenity=toilets, toilets=yes, toilets:access with osmium ...")
    subprocess.run(
        [
            "osmium", "tags-filter", "--overwrite", str(pbf),
            "nwr/amenity=toilets",
            "nwr/toilets=yes",
            "nwr/toilets:access=yes,public,permissive,customers",
            "-o", str(filtered),
        ],
        check=True,
    )
    pbf.unlink(missing_ok=True)

    subprocess.run(
        [
            "osmium", "export", "--overwrite",
            "--geometry-types=point,polygon",
            "--output-format=geojsonseq",
            str(filtered), "-o", str(geojsonseq),
        ],
        check=True,
    )
    filtered.unlink(missing_ok=True)

    items = parse_source(geojsonseq)
    geojsonseq.unlink(missing_ok=True)
    return items


def main():
    parser = argparse.ArgumentParser(description="Filter OSM toilets and export regional JSON files.")
    parser.add_argument("--out", default="data", help="Output directory (default: data)")
    parser.add_argument("--input", help="Local .geojsonseq, .geojson, or Overpass .json input file")
    parser.add_argument("--region", help="Region ID when using --input")
    parser.add_argument(
        "--fetch-regions",
        nargs="*",
        metavar="REGION",
        help="Download Japan regional extracts from Geofabrik (omit args for all 8 regions).",
    )
    args = parser.parse_args()

    out_dir = pathlib.Path(args.out)
    today = datetime.date.today().isoformat()

    if args.input:
        if not args.region:
            sys.exit("--region is required when using --input")
        items = parse_source(args.input)
        meta = write_region_file(out_dir, args.region, items, today)
        print(f"[{args.region}] Exported {meta['count']} toilets.")
        rebuild_index(out_dir, today)
        return

    if args.fetch_regions is not None:
        targets = args.fetch_regions if len(args.fetch_regions) > 0 else [r[0] for r in REGIONS]
        valid = set(REGION_LABELS)
        bad = [r for r in targets if r not in valid]
        if bad:
            sys.exit(f"Unknown region(s): {bad}. Valid: {sorted(valid)}")
        with tempfile.TemporaryDirectory(prefix="wc-osm-") as td:
            tmp_dir = pathlib.Path(td)
            for rid in targets:
                items = fetch_and_extract_region(rid, tmp_dir)
                meta = write_region_file(out_dir, rid, items, today)
                sz_kb = (out_dir / "toilets" / f"{rid}.json").stat().st_size / 1024
                print(f"[{rid}] Exported {meta['count']} toilets ({sz_kb:.1f} KB).")
        rebuild_index(out_dir, today)
        return

    parser.print_help()
    sys.exit(1)


if __name__ == "__main__":
    main()
