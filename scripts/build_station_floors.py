#!/usr/bin/env python3
"""
Build compact 100% offline multi-floor station directory (data/station-floors.json)
from data/stations.json, data/toilets/*.json, and (optionally with --fetch-access)
OpenStreetMap station elevators (highway=elevator) and exits
(railway=subway_entrance, railway=train_station_entrance) via QLever OSM Planet.

Design goals:
- Zero network & zero GPS required at runtime: precached by sw.js.
- Honest floor data only: uses explicit OSM `level` tags, or explicit Japanese/English floor markers
  present in the facility name (e.g. B1F, 2F, 地下1階, 2階, 地下街) ONLY when `level` is absent.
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
import time
import urllib.error
import urllib.parse
import urllib.request

DEFAULT_RADIUS_M = 400
DEFAULT_MAX_PER_STATION = 25
DEFAULT_ELEVATOR_RADIUS_M = 320
DEFAULT_MAX_ELEVATORS = 10
DEFAULT_EXIT_RADIUS_M = 350
DEFAULT_MAX_EXITS = 14
DEDUPE_DIST_M = 12.0

QLEVER_URL = "https://qlever.dev/api/osm-planet"
USER_AGENT = "wc-gan-day-builder/1.0 (https://trantoan98.github.io/wc/)"
JAPAN_POLY = "POLYGON((122 24, 154 24, 154 46, 122 46, 122 24))"

# Explicit floor patterns inside toilet/facility names (used ONLY when OSM `level` tag is empty)
RE_BASEMENT_F = re.compile(r"(?<![A-Za-z0-9])B([1-9])F?(?![A-Za-z0-9])", re.IGNORECASE)
RE_BASEMENT_JA = re.compile(r"地下([1-9])[階F]")
RE_ABOVE_F = re.compile(r"(?<![A-Za-z0-9B])([1-9]\d?)F(?![A-Za-z0-9])")
RE_ABOVE_JA = re.compile(r"(?<!地下)(?<![0-9])([1-9]\d?)階")
RE_WKT_POINT = re.compile(r"POINT\s*\(\s*([-+]?\d+(?:\.\d+)?)\s+([-+]?\d+(?:\.\d+)?)\s*\)", re.IGNORECASE)


def to_ascii_digits(text: str) -> str:
    return text.translate(str.maketrans("０１２３４５６７８９", "0123456789"))


def clean_text(text: str, max_len: int = 44) -> str:
    if not text:
        return ""
    s = " ".join(str(text).replace(";", " · ").split()).strip()
    return s[:max_len]


def clean_level(text: str, max_len: int = 16) -> str:
    if not text:
        return ""
    s = to_ascii_digits(" ".join(str(text).split())).strip()
    return s[:max_len]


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


def run_qlever_query(sparql: str, retries: int = 3) -> list[dict]:
    url = QLEVER_URL + "?query=" + urllib.parse.quote(sparql)
    for attempt in range(retries):
        req = urllib.request.Request(
            url,
            headers={"Accept": "application/sparql-results+json", "User-Agent": USER_AGENT},
        )
        try:
            with urllib.request.urlopen(req, timeout=35) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            return (data.get("results") or {}).get("bindings") or []
        except urllib.error.HTTPError as exc:
            if exc.code in (429, 502, 503, 504) and attempt < retries - 1:
                wait_s = 6 * (attempt + 1)
                print(f"QLever HTTP {exc.code}, retrying in {wait_s}s...", file=sys.stderr)
                time.sleep(wait_s)
                continue
            raise
        except Exception:
            if attempt < retries - 1:
                time.sleep(5 * (attempt + 1))
                continue
            raise
    return []


def parse_wkt_point(wkt: str) -> tuple[float, float] | None:
    m = RE_WKT_POINT.search(wkt or "")
    if not m:
        return None
    lon, lat = float(m.group(1)), float(m.group(2))
    if not (20.0 <= lat <= 46.5 and 122.0 <= lon <= 154.5):
        return None
    return round(lat, 5), round(lon, 5)


def format_exit_label(ref: str, name: str) -> str:
    r = clean_text(to_ascii_digits(ref), 16)
    n = clean_text(name, 42)
    if r and n:
        if r.lower() in to_ascii_digits(n).lower():
            return n[:44]
        return f"{r} · {n}"[:44]
    if n:
        return n[:44]
    if r:
        return f"出口 {r}"[:44]
    return ""


def detect_gate_flag(text: str) -> str:
    if not text:
        return ""
    low = text.lower()
    if "改札外" in text or "outside gate" in low or "outside ticket gate" in low:
        return "k"
    if "改札内" in text or "inside gate" in low or "inside ticket gate" in low or "paid area" in low:
        return "g"
    return ""


def fetch_osm_access_features() -> tuple[list[list], list[list]]:
    """Fetch Japan-wide OSM station elevators and exits in 2 polite QLever queries."""
    q_elev = f"""PREFIX osmkey: <https://www.openstreetmap.org/wiki/Key:>
PREFIX geo: <http://www.opengis.net/ont/geosparql#>
PREFIX geof: <http://www.opengis.net/def/function/geosparql/>
SELECT ?osm (geof:centroid(?g) AS ?loc) ?name ?lvl ?wc WHERE {{
  ?osm osmkey:highway "elevator" .
  ?osm geo:hasGeometry/geo:asWKT ?g .
  FILTER(geof:sfWithin(?g, "{JAPAN_POLY}"^^geo:wktLiteral))
  OPTIONAL {{ ?osm osmkey:name ?name }}
  OPTIONAL {{ ?osm osmkey:level ?lvl }}
  OPTIONAL {{ ?osm osmkey:wheelchair ?wc }}
}}"""

    q_exits = f"""PREFIX osmkey: <https://www.openstreetmap.org/wiki/Key:>
PREFIX geo: <http://www.opengis.net/ont/geosparql#>
PREFIX geof: <http://www.opengis.net/def/function/geosparql/>
SELECT ?osm (geof:centroid(?g) AS ?loc) ?rw ?name ?ref ?lvl ?wc WHERE {{
  {{ ?osm osmkey:railway "subway_entrance" }} UNION {{ ?osm osmkey:railway "train_station_entrance" }}
  ?osm geo:hasGeometry/geo:asWKT ?g .
  FILTER(geof:sfWithin(?g, "{JAPAN_POLY}"^^geo:wktLiteral))
  OPTIONAL {{ ?osm osmkey:railway ?rw }}
  OPTIONAL {{ ?osm osmkey:name ?name }}
  OPTIONAL {{ ?osm osmkey:ref ?ref }}
  OPTIONAL {{ ?osm osmkey:level ?lvl }}
  OPTIONAL {{ ?osm osmkey:wheelchair ?wc }}
}}"""

    elev_bindings = run_qlever_query(q_elev)
    time.sleep(5)
    exit_bindings = run_qlever_query(q_exits)

    seen_e: set[str] = set()
    elevs: list[list] = []
    for b in elev_bindings:
        uri = (b.get("osm") or {}).get("value", "")
        if uri and uri in seen_e:
            continue
        if uri:
            seen_e.add(uri)
        pt = parse_wkt_point((b.get("loc") or {}).get("value", ""))
        if not pt:
            continue
        name = clean_text((b.get("name") or {}).get("value", ""), 40)
        lvl = clean_level((b.get("lvl") or {}).get("value", ""), 16)
        if not lvl and name:
            lvl = extract_explicit_floor_from_name(name)
        wc = str((b.get("wc") or {}).get("value", "")).strip().lower()
        flags = ("w" if wc == "yes" else "") + detect_gate_flag(name)
        elevs.append([pt[0], pt[1], name, lvl, flags])

    seen_x: set[str] = set()
    exits: list[list] = []
    for b in exit_bindings:
        uri = (b.get("osm") or {}).get("value", "")
        if uri and uri in seen_x:
            continue
        if uri:
            seen_x.add(uri)
        pt = parse_wkt_point((b.get("loc") or {}).get("value", ""))
        if not pt:
            continue
        ref = (b.get("ref") or {}).get("value", "")
        name = (b.get("name") or {}).get("value", "")
        label = format_exit_label(ref, name)
        if not label:
            continue
        lvl = clean_level((b.get("lvl") or {}).get("value", ""), 12)
        if not lvl and label:
            lvl = extract_explicit_floor_from_name(label)
        rw = str((b.get("rw") or {}).get("value", "")).strip().lower()
        wc = str((b.get("wc") or {}).get("value", "")).strip().lower()
        flags = ("s" if rw == "subway_entrance" else ("t" if rw == "train_station_entrance" else ""))
        if wc == "yes":
            flags += "w"
        flags += detect_gate_flag(label)
        exits.append([pt[0], pt[1], label, lvl, flags])

    return elevs, exits


def build_spatial_grid(rows: list[list], cell: float = 0.02) -> dict[tuple[int, int], list[list]]:
    grid: dict[tuple[int, int], list[list]] = {}
    for r in rows:
        key = (int(math.floor(r[0] / cell)), int(math.floor(r[1] / cell)))
        grid.setdefault(key, []).append(r)
    return grid


def compact_access_row(r: list) -> list:
    # [lat, lon, label, level, flags] — trim trailing empty strings to stay compact
    row = [r[0], r[1], r[2], r[3], r[4]]
    while len(row) > 3 and row[-1] == "":
        row.pop()
    return row


def normalize_level_key(lvl: str) -> str:
    if not lvl:
        return ""
    parts = [p.strip().upper() for p in re.split(r"[;,]+", to_ascii_digits(lvl)) if p.strip()]
    if len(parts) > 1 and all(re.match(r"^-?\d+(?:\.\d+)?$", p) for p in parts):
        parts.sort(key=lambda x: float(x))
        return ";".join(parts)
    return ";".join(sorted(set(parts)))


def match_access_for_stations(
    stations: list[list],
    elevs: list[list],
    exits: list[list],
    elev_radius_m: int = DEFAULT_ELEVATOR_RADIUS_M,
    max_elev: int = DEFAULT_MAX_ELEVATORS,
    exit_radius_m: int = DEFAULT_EXIT_RADIUS_M,
    max_exits: int = DEFAULT_MAX_EXITS,
) -> tuple[dict[str, list[list]], dict[str, list[list]]]:
    cell = 0.02
    g_elev = build_spatial_grid(elevs, cell)
    g_exit = build_spatial_grid(exits, cell)
    elev_map: dict[str, list[list]] = {}
    exit_map: dict[str, list[list]] = {}

    for st in stations:
        if not isinstance(st, list) or len(st) < 3:
            continue
        slat, slon, ja = float(st[0]), float(st[1]), str(st[2] or "").strip()
        if not ja:
            continue
        cos_lat = max(0.2, math.cos(math.radians(slat)))

        # Elevators around station
        dlat_e = elev_radius_m / 111320.0 + 0.0005
        dlon_e = dlat_e / cos_lat
        near_e: list[tuple[float, float, list]] = []
        for cla in range(int(math.floor((slat - dlat_e) / cell)), int(math.floor((slat + dlat_e) / cell)) + 1):
            for clo in range(int(math.floor((slon - dlon_e) / cell)), int(math.floor((slon + dlon_e) / cell)) + 1):
                for r in g_elev.get((cla, clo), ()):
                    if abs(r[0] - slat) > dlat_e or abs(r[1] - slon) > dlon_e:
                        continue
                    dist = approx_dist_m(slat, slon, r[0], r[1], cos_lat)
                    if dist <= elev_radius_m:
                        rank = dist - (85.0 if r[3] else 0.0) - (40.0 if r[2] else 0.0) - (25.0 if "w" in r[4] else 0.0)
                        near_e.append((rank, dist, r))
        near_e.sort(key=lambda x: (x[0], x[1]))
        picked_e: list[list] = []
        for _rk, _d, r in near_e:
            if len(picked_e) >= max_elev:
                break
            r_norm = normalize_level_key(r[3])
            dup = False
            for pr in picked_e:
                pr_lvl = pr[3] if len(pr) >= 4 else ""
                d_pair = approx_dist_m(r[0], r[1], pr[0], pr[1], cos_lat)
                if d_pair < 10.0 or (normalize_level_key(pr_lvl) == r_norm and (not r[2] or r[2] == pr[2]) and d_pair < 20.0):
                    dup = True
                    break
            if not dup:
                norm_row = [r[0], r[1], r[2], r_norm or r[3], r[4]]
                picked_e.append(compact_access_row(norm_row))
        if picked_e:
            elev_map[ja] = picked_e

        # Exits around station
        dlat_x = exit_radius_m / 111320.0 + 0.0005
        dlon_x = dlat_x / cos_lat
        near_x: list[tuple[float, float, list]] = []
        for cla in range(int(math.floor((slat - dlat_x) / cell)), int(math.floor((slat + dlat_x) / cell)) + 1):
            for clo in range(int(math.floor((slon - dlon_x) / cell)), int(math.floor((slon + dlon_x) / cell)) + 1):
                for r in g_exit.get((cla, clo), ()):
                    if abs(r[0] - slat) > dlat_x or abs(r[1] - slon) > dlon_x:
                        continue
                    dist = approx_dist_m(slat, slon, r[0], r[1], cos_lat)
                    if dist <= exit_radius_m:
                        rank = dist - (45.0 if r[3] else 0.0) - (35.0 if "w" in r[4] else 0.0) - (20.0 if "t" in r[4] else 0.0)
                        near_x.append((rank, dist, r))
        near_x.sort(key=lambda x: (x[0], x[1]))
        picked_x: list[list] = []
        for _rk, _d, r in near_x:
            if len(picked_x) >= max_exits:
                break
            dup = False
            for pr in picked_x:
                d_pair = approx_dist_m(r[0], r[1], pr[0], pr[1], cos_lat)
                if (r[2] == pr[2] and d_pair < 45.0) or d_pair < 8.0:
                    dup = True
                    break
            if not dup:
                picked_x.append(compact_access_row(r))
        if picked_x:
            exit_map[ja] = picked_x

    return elev_map, exit_map


def build_index(
    stations_path: str,
    toilets_dir: str,
    radius_m: int = DEFAULT_RADIUS_M,
    max_per_station: int = DEFAULT_MAX_PER_STATION,
    fetch_access: bool = False,
    existing_path: str | None = None,
    max_elevators: int = DEFAULT_MAX_ELEVATORS,
    max_exits: int = DEFAULT_MAX_EXITS,
) -> dict:
    with open(stations_path, "r", encoding="utf-8") as fh:
        st_doc = json.load(fh)
    stations = st_doc.get("items") or []
    toilets = load_all_toilets(toilets_dir)

    # Spatial bucket grid (0.02 deg ~ 2.2 km) for fast lookup across 35k+ toilets
    cell = 0.02
    grid = build_spatial_grid(toilets, cell)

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

    elev_map: dict[str, list[list]] = {}
    exit_map: dict[str, list[list]] = {}
    if fetch_access:
        try:
            elevs, exits = fetch_osm_access_features()
            elev_map, exit_map = match_access_for_stations(
                stations, elevs, exits, max_elev=max_elevators, max_exits=max_exits
            )
        except Exception as exc:
            print(f"Warning: could not fetch live elevators/exits ({exc}); keeping existing data if available.", file=sys.stderr)

    if (not elev_map or not exit_map) and existing_path and os.path.exists(existing_path):
        try:
            with open(existing_path, "r", encoding="utf-8") as efh:
                prev = json.load(efh)
            if not elev_map and isinstance(prev.get("elevators"), dict):
                elev_map = prev["elevators"]
            if not exit_map and isinstance(prev.get("exits"), dict):
                exit_map = prev["exits"]
        except Exception:
            pass

    elevator_count = sum(len(v) for v in elev_map.values())
    exit_count = sum(len(v) for v in exit_map.values())

    return {
        "updated": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d"),
        "source": "OpenStreetMap contributors (ODbL)",
        "radiusM": radius_m,
        "stationCount": len(station_map),
        "stationsWithFloors": stations_with_floors,
        "toiletCount": total_rows,
        "stationsWithElevators": len(elev_map),
        "elevatorCount": elevator_count,
        "stationsWithExits": len(exit_map),
        "exitCount": exit_count,
        "stations": station_map,
        "elevators": elev_map,
        "exits": exit_map,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build offline station multi-floor toilet, elevator & exit index")
    parser.add_argument("--stations", default="data/stations.json", help="Path to data/stations.json")
    parser.add_argument("--toilets-dir", default="data/toilets", help="Directory containing regional toilet JSONs")
    parser.add_argument("--out", default="data/station-floors.json", help="Output JSON file path")
    parser.add_argument("--radius", type=int, default=DEFAULT_RADIUS_M, help="Toilet search radius in meters")
    parser.add_argument("--max-per-station", type=int, default=DEFAULT_MAX_PER_STATION, help="Max toilets per station")
    parser.add_argument("--max-elevators", type=int, default=DEFAULT_MAX_ELEVATORS, help="Max elevators per station")
    parser.add_argument("--max-exits", type=int, default=DEFAULT_MAX_EXITS, help="Max exits per station")
    parser.add_argument("--fetch-access", action="store_true", help="Fetch OSM station elevators & exits via QLever")
    args = parser.parse_args(argv)

    result = build_index(
        args.stations,
        args.toilets_dir,
        args.radius,
        args.max_per_station,
        fetch_access=args.fetch_access,
        existing_path=args.out,
        max_elevators=args.max_elevators,
        max_exits=args.max_exits,
    )
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    payload = json.dumps(result, ensure_ascii=False, separators=(",", ":"))
    with open(args.out, "w", encoding="utf-8") as fh:
        fh.write(payload)

    size_kb = len(payload.encode("utf-8")) / 1024.0
    print(
        f"Wrote {args.out}: {result['stationCount']} stations "
        f"({result['stationsWithFloors']} with explicit floors, {result['toiletCount']} WCs, "
        f"{result['stationsWithElevators']} w/ {result['elevatorCount']} elevators, "
        f"{result['stationsWithExits']} w/ {result['exitCount']} exits), {size_kb:.1f} KB"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
