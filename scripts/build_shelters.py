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
import csv
import datetime as dt
import json
import math
import pathlib
import sys
from collections import defaultdict

TILE_STEP = 0.25


def tile_key(lat: float, lon: float) -> str:
    tlat = math.floor(lat / TILE_STEP) * TILE_STEP
    tlon = math.floor(lon / TILE_STEP) * TILE_STEP
    return f"{tlat:.2f}_{tlon:.2f}"


def hazard_flags(props: dict) -> str:
    """Compact hazard code string from GSI shelter properties."""
    mapping = [
        ("地震", "q"),       # earthquake
        ("津波", "t"),       # tsunami
        ("洪水", "f"),       # flood
        ("崖崩れ、土石流及び地滑り", "l"),  # landslide
        ("高潮", "s"),       # storm surge
        ("大規模な火事", "r"),  # large fire
        ("内水氾濫", "i"),    # inland flood
        ("火山現象", "v"),    # volcano
    ]
    flags = []
    for jp_key, code in mapping:
        val = str(props.get(jp_key, "")).strip()
        if val in ("1", "true", "True", "○", "yes"):
            flags.append(code)
    return "".join(flags)


def parse_geojson(path: pathlib.Path) -> list[dict]:
    data = json.loads(path.read_text(encoding="utf-8"))
    out = []
    for feat in data.get("features", []):
        geom = feat.get("geometry") or {}
        if geom.get("type") != "Point":
            continue
        coords = geom.get("coordinates") or []
        if len(coords) < 2:
            continue
        lon, lat = float(coords[0]), float(coords[1])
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


def write_grid(rows: list[dict], out_dir: pathlib.Path) -> None:
    tiles_dir = out_dir / "tiles"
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
    ap.add_argument("--input", required=True, help="Path to GSI GeoJSON or CSV file")
    ap.add_argument("--out", default="data/shelters", help="Output directory (default: data/shelters)")
    args = ap.parse_args()

    inp = pathlib.Path(args.input)
    if not inp.exists():
        print(f"Input file not found: {inp}", file=sys.stderr)
        return 1

    if inp.suffix.lower() in (".geojson", ".json"):
        rows = parse_geojson(inp)
    else:
        rows = parse_csv(inp)

    if not rows:
        print("No shelter records parsed.", file=sys.stderr)
        return 2

    write_grid(rows, pathlib.Path(args.out))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
