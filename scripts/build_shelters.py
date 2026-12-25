#!/usr/bin/env python3
"""Build a 0.25° × 0.25° offline tile grid of Japanese evacuation shelters (避難所・避難場所)
from Geospatial Information Authority of Japan (GSI / 国土地理院) open data.

Data source & attribution:
  出典：国土地理院（指定緊急避難場所・指定避難所データ）
  https://www.gsi.go.jp/bousaichiri/hinanbasho.html

Usage:
  # From a downloaded GSI GeoJSON file (e.g. skhb01.geojson or merged GeoJSON):
  python3 scripts/build_shelters.py --input skhb.geojson --out data/shelters

  # From a downloaded GSI CSV file (UTF-8 or Shift-JIS):
  python3 scripts/build_shelters.py --input hinanbasho.csv --out data/shelters
"""
from __future__ import annotations

import argparse
import concurrent.futures
import csv
import datetime as dt
import json
import math
import pathlib
import sys
import urllib.error
import urllib.request
from collections import defaultdict

TILE_STEP = 0.25
GSI_TILE_URL = "https://cyberjapandata.gsi.go.jp/xyz/skhb04/10/{x}/{y}.geojson"

# Major populated Japan regions for fast initial offline seed (--scope metro)
METRO_BOXES = [
    (35.30, 139.20, 36.10, 140.20),  # Kanto / Tokyo / Yokohama / Chiba / Saitama
    (34.40, 135.10, 35.20, 135.95),  # Kansai / Osaka / Kyoto / Kobe
    (34.95, 136.65, 35.40, 137.25),  # Nagoya / Aichi
    (33.35, 130.15, 33.95, 130.95),  # Fukuoka / Kitakyushu
    (42.85, 141.10, 43.25, 141.60),  # Sapporo
    (38.10, 140.70, 38.45, 141.10),  # Sendai
    (34.25, 132.25, 34.55, 132.65),  # Hiroshima
    (26.10, 127.60, 26.45, 127.95),  # Naha / Okinawa
]


def latlon_to_tile(lat: float, lon: float, z: int) -> tuple[int, int]:
    n = 1 << z
    x = int((lon + 180.0) / 360.0 * n)
    lat_rad = math.radians(max(-85.0511, min(85.0511, lat)))
    y = int((1.0 - math.asinh(math.tan(lat_rad)) / math.pi) / 2.0 * n)
    return x, y


def tile_key(lat: float, lon: float) -> str:
    tlat = math.floor(lat / TILE_STEP) * TILE_STEP
    tlon = math.floor(lon / TILE_STEP) * TILE_STEP
    return f"{tlat:.2f}_{tlon:.2f}"


def hazard_flags(props: dict) -> str:
    """Compact hazard code string from GSI shelter properties (CSV/GeoJSON or tile disaster1..8)."""
    mapping = [
        ("地震", "q"), ("disaster4", "q"),                      # earthquake
        ("津波", "t"), ("disaster5", "t"),                      # tsunami
        ("洪水", "f"), ("disaster1", "f"),                      # flood
        ("崖崩れ、土石流及び地滑り", "l"), ("disaster2", "l"),  # landslide
        ("高潮", "s"), ("disaster3", "s"),                      # storm surge
        ("大規模な火事", "r"), ("disaster6", "r"),              # large fire
        ("内水氾濫", "i"), ("disaster7", "i"),                  # inland flood
        ("火山現象", "v"), ("disaster8", "v"),                  # volcano
    ]
    seen: list[str] = []
    for key, code in mapping:
        val = str(props.get(key, "")).strip()
        if val in ("1", "true", "True", "○", "yes") and code not in seen:
            seen.append(code)
    return "".join(seen)


def parse_geojson_obj(data: dict) -> list[dict]:
    out = []
    for feat in data.get("features", []):
        geom = feat.get("geometry") or {}
        if geom.get("type") != "Point":
            continue
        coords = geom.get("coordinates") or []
        if len(coords) < 2:
            continue
        lon, lat = float(coords[0]), float(coords[1])
        if not (20.0 <= lat <= 46.5 and 122.0 <= lon <= 154.5):
            continue
        props = feat.get("properties") or {}
        name = str(props.get("施設・場所名") or props.get("name") or "").strip()
        addr = str(props.get("住所") or props.get("address") or "").strip()
        if not name:
            continue
        row = {
            "lat": round(lat, 5),
            "lon": round(lon, 5),
            "n": name,
        }
        if addr:
            row["a"] = addr
        h = hazard_flags(props)
        if h:
            row["h"] = h
        out.append(row)
    return out


def parse_geojson(path: pathlib.Path) -> list[dict]:
    data = json.loads(path.read_text(encoding="utf-8"))
    return parse_geojson_obj(data)


def parse_csv(path: pathlib.Path) -> list[dict]:
    raw = path.read_bytes()
    for enc in ("utf-8-sig", "utf-8", "cp932"):
        try:
            text = raw.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    else:
        raise ValueError(f"Could not decode CSV file: {path}")

    reader = csv.DictReader(text.splitlines())
    out = []
    for row in reader:
        try:
            lat = float(row.get("緯度") or row.get("lat") or "")
            lon = float(row.get("経度") or row.get("lon") or "")
        except ValueError:
            continue
        name = str(row.get("施設・場所名") or row.get("name") or "").strip()
        addr = str(row.get("住所") or row.get("address") or "").strip()
        if not name:
            continue
        item = {"lat": round(lat, 5), "lon": round(lon, 5), "n": name}
        if addr:
            item["a"] = addr
        h = hazard_flags(row)
        if h:
            item["h"] = h
        out.append(item)
    return out


def fetch_single_gsi_tile(xy: tuple[int, int]) -> list[dict]:
    x, y = xy
    url = GSI_TILE_URL.format(x=x, y=y)
    req = urllib.request.Request(url, headers={"User-Agent": "wc-gan-day/1.0 (+https://trantoan98.github.io/wc/)"})
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            if resp.status != 200:
                return []
            data = json.loads(resp.read().decode("utf-8"))
            return parse_geojson_obj(data)
    except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, json.JSONDecodeError):
        return []


def fetch_gsi_tiles(scope: str = "metro") -> list[dict]:
    z = 10
    tile_coords: set[tuple[int, int]] = set()
    boxes = METRO_BOXES if scope == "metro" else [(24.0, 122.8, 45.6, 145.9)]
    for min_la, min_lo, max_la, max_lo in boxes:
        x0, y1 = latlon_to_tile(min_la, min_lo, z)
        x1, y0 = latlon_to_tile(max_la, max_lo, z)
        for x in range(min(x0, x1), max(x0, x1) + 1):
            for y in range(min(y0, y1), max(y0, y1) + 1):
                tile_coords.add((x, y))

    print(f"Fetching {len(tile_coords)} GSI skhb04 (earthquake) GeoJSON tiles (scope={scope})...")
    raw_rows: list[dict] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
        for chunk in ex.map(fetch_single_gsi_tile, sorted(tile_coords)):
            raw_rows.extend(chunk)

    # Deduplicate by rounded coords + name
    deduped: list[dict] = []
    seen: set[tuple[float, float, str]] = set()
    for r in raw_rows:
        key = (round(r["lat"], 4), round(r["lon"], 4), r["n"])
        if key in seen:
            continue
        seen.add(key)
        # Guarantee earthquake flag for skhb04
        if "q" not in r.get("h", ""):
            r["h"] = "q" + r.get("h", "")
        deduped.append(r)
    return deduped


def write_grid(rows: list[dict], out_dir: pathlib.Path, scope: str = "custom") -> None:
    tiles_dir = out_dir / "tiles"
    if tiles_dir.exists():
        for old in tiles_dir.glob("*.json"):
            old.unlink()
    tiles_dir.mkdir(parents=True, exist_ok=True)
    buckets: dict[str, list[dict]] = defaultdict(list)
    for r in rows:
        buckets[tile_key(r["lat"], r["lon"])].append(r)

    tile_index = {}
    for key, items in sorted(buckets.items()):
        dest = tiles_dir / f"{key}.json"
        dest.write_text(json.dumps(items, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        tile_index[key] = len(items)

    index = {
        "updated": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d"),
        "source": "出典：国土地理院（指定緊急避難場所・指定避難所データ）",
        "licenseUrl": "https://www.gsi.go.jp/bousaichiri/hinanbasho.html",
        "scope": scope,
        "total": len(rows),
        "tileStep": TILE_STEP,
        "tileDecimals": 2,
        "tilesDir": "data/shelters/tiles",
        "tileCount": len(tile_index),
        "tiles": tile_index,
    }
    (out_dir / "index.json").write_text(json.dumps(index, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Wrote {len(rows)} shelters across {len(tile_index)} tiles to {out_dir}")


def main() -> int:
    ap = argparse.ArgumentParser(description="Build 0.25° offline evacuation shelter grid from GSI open data.")
    ap.add_argument("--input", help="Path to GSI GeoJSON or CSV file")
    ap.add_argument("--fetch-gsi", action="store_true", help="Fetch GSI skhb04 (earthquake) GeoJSON tiles directly")
    ap.add_argument("--scope", choices=("metro", "japan"), default="metro", help="Tile fetch scope for --fetch-gsi")
    ap.add_argument("--out", default="data/shelters", help="Output directory (default: data/shelters)")
    args = ap.parse_args()

    if args.fetch_gsi:
        rows = fetch_gsi_tiles(args.scope)
        scope = args.scope
    elif args.input:
        inp = pathlib.Path(args.input)
        if not inp.exists():
            print(f"Input file not found: {inp}", file=sys.stderr)
            return 1
        rows = parse_geojson(inp) if inp.suffix.lower() in (".geojson", ".json") else parse_csv(inp)
        scope = "custom"
    else:
        ap.error("Specify either --fetch-gsi or --input <file>")
        return 1

    if not rows:
        print("No shelter records parsed.", file=sys.stderr)
        return 2

    write_grid(rows, pathlib.Path(args.out), scope=scope)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
