#!/usr/bin/env python3
"""
Build compact 100% offline multi-floor station toilet index (data/station-floors.json)
from data/stations.json and data/toilets/*.json.

Design goals:
- Zero network & zero GPS required at runtime: precached by sw.js (~100 KB raw, ~26 KB gzipped).
- Honest floor data only: uses explicit OSM `level` tags, or explicit Japanese/English floor markers
  present in the toilet name (e.g. B1F, 2F, 地下1階, 2階, 地下街) ONLY when `level` is absent.
  Never fabricates or guesses missing floor tags.
"""

from __future__ import annotations

import argparse
import datetime as dt
import glob
import json
import math
import os
import re
import sys

DEFAULT_RADIUS_M = 400
DEFAULT_MAX_PER_STATION = 25
DEDUPE_DIST_M = 12.0

# Explicit floor patterns inside toilet/facility names (used ONLY when OSM `level` tag is empty)
RE_BASEMENT_F = re.compile(r"(?<![A-Za-z0-9])B([1-9])F?(?![A-Za-z0-9])", re.IGNORECASE)
RE_BASEMENT_JA = re.compile(r"地下([1-9])[階F]")
RE_ABOVE_F = re.compile(r"(?<![A-Za-z0-9B])([1-9]\d?)F(?![A-Za-z0-9])")
RE_ABOVE_JA = re.compile(r"(?<!地下)(?<![0-9])([1-9]\d?)階")


def to_ascii_digits(text: str) -> str:
    return text.translate(str.maketrans("０１２３４５６７８９", "0123456789"))


def extract_explicit_floor_from_name(name: str) -> str:
    """Return an explicit Japanese floor string (e.g. 'B1F', '2F') ONLY if literally present in name."""
    if not name:
        return ""
    s = to_ascii_digits(name)
    m = RE_BASEMENT_JA.search(s)
    if m:
        return f"B{int(m.group(1))}F"
    m = RE_BASEMENT_F.search(s)
    if m:
        return f"B{int(m.group(1))}F"
    m = RE_ABOVE_JA.search(s)
    if m:
        return f"{int(m.group(1))}F"
    m = RE_ABOVE_F.search(s)
    if m:
        return f"{int(m.group(1))}F"
    if "地下街" in s or "地下通路" in s or "地下コンコース" in s:
        return "B1F"
    return ""


def approx_dist_m(lat1: float, lon1: float, lat2: float, lon2: float, cos_lat: float) -> float:
    dy = (lat2 - lat1) * 111320.0
    dx = (lon2 - lon1) * 111320.0 * cos_lat
    return math.hypot(dx, dy)


def load_all_toilets(toilets_dir: str) -> list[list]:
    rows: list[list] = []
    for path in sorted(glob.glob(os.path.join(toilets_dir, "*.json"))):
        with open(path, "r", encoding="utf-8") as fh:
            doc = json.load(fh)
        for item in doc.get("items") or []:
            if not isinstance(item, list) or len(item) < 5:
                continue
            lat = round(float(item[0]), 5)
            lon = round(float(item[1]), 5)
            name = str(item[2] or "").strip()
            hours = str(item[3] or "").strip()
            flags = str(item[4] or "").strip()
            level = str(item[5] or "").strip() if len(item) >= 6 else ""
            if not level and name:
                level = extract_explicit_floor_from_name(name)
            rows.append([lat, lon, name, hours, flags, level])
    return rows


def build_index(
    stations_path: str,
    toilets_dir: str,
    radius_m: int = DEFAULT_RADIUS_M,
    max_per_station: int = DEFAULT_MAX_PER_STATION,
) -> dict:
    with open(stations_path, "r", encoding="utf-8") as fh:
        st_doc = json.load(fh)
    stations = st_doc.get("items") or []
    toilets = load_all_toilets(toilets_dir)

    # Spatial bucket grid (0.02 deg ~ 2.2 km) for fast lookup across 35k+ toilets
    cell = 0.02
    grid: dict[tuple[int, int], list[list]] = {}
    for r in toilets:
        key = (int(math.floor(r[0] / cell)), int(math.floor(r[1] / cell)))
        grid.setdefault(key, []).append(r)

    station_map: dict[str, list[list]] = {}
    stations_with_floors = 0
    total_rows = 0

    for st in stations:
        if not isinstance(st, list) or len(st) < 3:
            continue
        slat = float(st[0])
        slon = float(st[1])
        ja = str(st[2] or "").strip()
        if not ja:
            continue

        cos_lat = max(0.2, math.cos(math.radians(slat)))
        dlat = radius_m / 111320.0 + 0.0005
        dlon = dlat / cos_lat
        c_lat0 = int(math.floor((slat - dlat) / cell))
        c_lat1 = int(math.floor((slat + dlat) / cell))
        c_lon0 = int(math.floor((slon - dlon) / cell))
        c_lon1 = int(math.floor((slon + dlon) / cell))

        near: list[tuple[float, float, list]] = []
        for cla in range(c_lat0, c_lat1 + 1):
            for clo in range(c_lon0, c_lon1 + 1):
                for r in grid.get((cla, clo), ()):
                    if abs(r[0] - slat) > dlat or abs(r[1] - slon) > dlon:
                        continue
                    dist = approx_dist_m(slat, slon, r[0], r[1], cos_lat)
                    if dist <= radius_m:
                        has_level = bool(r[5])
                        has_gate = ("g" in r[4]) or ("k" in r[4])
                        # Keep closest WCs while lightly favoring explicit floor/gate tagged station WCs
                        rank = dist - (70.0 if has_level else 0.0) - (35.0 if has_gate else 0.0)
                        near.append((rank, dist, r))

        near.sort(key=lambda x: (x[0], x[1]))

        picked: list[list] = []
        for _rank, _dist, r in near:
            if len(picked) >= max_per_station:
                break
            dup = False
            for pr in picked:
                plv = pr[5] if len(pr) >= 6 else ""
                if plv == r[5] and (not r[2] or r[2] == pr[2]):
                    if approx_dist_m(r[0], r[1], pr[0], pr[1], cos_lat) < DEDUPE_DIST_M:
                        dup = True
                        break
            if not dup:
                row = [r[0], r[1], r[2], r[3], r[4], r[5]] if r[5] else [r[0], r[1], r[2], r[3], r[4]]
                picked.append(row)

        if picked:
            station_map[ja] = picked
            total_rows += len(picked)
            if any(len(x) >= 6 and x[5] for x in picked):
                stations_with_floors += 1

    return {
        "updated": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d"),
        "source": "OpenStreetMap contributors (ODbL)",
        "radiusM": radius_m,
        "stationCount": len(station_map),
        "stationsWithFloors": stations_with_floors,
        "toiletCount": total_rows,
        "stations": station_map,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build offline station multi-floor toilet index")
    parser.add_argument("--stations", default="data/stations.json", help="Path to data/stations.json")
    parser.add_argument("--toilets-dir", default="data/toilets", help="Directory containing regional toilet JSONs")
    parser.add_argument("--out", default="data/station-floors.json", help="Output JSON file path")
    parser.add_argument("--radius", type=int, default=DEFAULT_RADIUS_M, help="Search radius in meters")
    parser.add_argument("--max-per-station", type=int, default=DEFAULT_MAX_PER_STATION, help="Max toilets per station")
    args = parser.parse_args(argv)

    result = build_index(args.stations, args.toilets_dir, args.radius, args.max_per_station)
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    payload = json.dumps(result, ensure_ascii=False, separators=(",", ":"))
    with open(args.out, "w", encoding="utf-8") as fh:
        fh.write(payload)

    size_kb = len(payload.encode("utf-8")) / 1024.0
    print(
        f"Wrote {args.out}: {result['stationCount']} stations "
        f"({result['stationsWithFloors']} with explicit floors), "
        f"{result['toiletCount']} toilets, {size_kb:.1f} KB"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
