#!/usr/bin/env python3
"""Build compact offline Japanese train station index (data/stations.json) from Wikidata (CC0).

Fetches the top major railway & subway stations across Japan (ordered by Wikidata sitelink prominence)
with Kanji, English, Hiragana/Katakana reading, and exact coordinates so station lookup works 100% offline.
"""

import argparse
import datetime
import json
import pathlib
import re
import urllib.parse
import urllib.request

SPARQL_URL = "https://query.wikidata.org/sparql"
USER_AGENT = "wc-gan-day-builder/1.0 (https://trantoan98.github.io/wc/)"

QUERY = """
SELECT ?s ?ja ?en ?kana ?coord ?links WHERE {
  ?s wdt:P31/wdt:P279* wd:Q55488;
     wdt:P17 wd:Q17;
     wdt:P625 ?coord;
     wikibase:sitelinks ?links.
  ?s rdfs:label ?ja FILTER(LANG(?ja) = "ja").
  ?s rdfs:label ?en FILTER(LANG(?en) = "en").
  OPTIONAL { ?s wdt:P1814 ?kana. }
  FILTER(?links >= 3)
}
ORDER BY DESC(?links)
LIMIT 2200
""".strip()

POINT_RE = re.compile(r"Point\(\s*(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s*\)")


def kata_to_hira(s):
    out = []
    for ch in s:
        code = ord(ch)
        if 0x30A1 <= code <= 0x30F6:
            out.append(chr(code - 0x60))
        else:
            out.append(ch)
    return "".join(out)


def clean_en(s):
    s = " ".join(str(s or "").split())
    s = re.sub(r"\s*\([^)]*\)\s*$", "", s).strip()
    return s[:64]


def fetch_stations():
    url = SPARQL_URL + "?" + urllib.parse.urlencode({"query": QUERY})
    req = urllib.request.Request(
        url,
        headers={"Accept": "application/sparql-results+json", "User-Agent": USER_AGENT},
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        data = json.loads(resp.read().decode("utf-8"))

    rows = []
    seen_ja = set()
    seen_grid = set()
    for b in data.get("results", {}).get("bindings", []):
        m = POINT_RE.match(b.get("coord", {}).get("value", ""))
        if not m:
            continue
        lon = round(float(m.group(1)), 5)
        lat = round(float(m.group(2)), 5)
        if not (20.0 <= lat <= 46.0 and 122.0 <= lon <= 154.0):
            continue
        ja = " ".join(str(b.get("ja", {}).get("value", "")).split())[:48]
        en = clean_en(b.get("en", {}).get("value", ""))
        kana = kata_to_hira(" ".join(str(b.get("kana", {}).get("value", "")).split()))[:48]
        if not ja or not en:
            continue
        if ja in seen_ja:
            continue
        gkey = (round(lat, 3), round(lon, 3), ja)
        if gkey in seen_grid:
            continue
        seen_ja.add(ja)
        seen_grid.add(gkey)
        rows.append([lat, lon, ja, en, kana])
        if len(rows) >= 1200:
            break
    return rows


def main(argv=None):
    parser = argparse.ArgumentParser(description="Build offline Japan train station index from Wikidata (CC0).")
    parser.add_argument("--out", default="data/stations.json", help="Output JSON path (default: data/stations.json)")
    args = parser.parse_args(argv)
    rows = fetch_stations()
    out_path = pathlib.Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "updated": datetime.date.today().isoformat(),
        "source": "Wikidata (CC0)",
        "count": len(rows),
        "items": rows,
    }
    out_path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    sz_kb = out_path.stat().st_size / 1024
    print(f"Wrote {out_path}: {len(rows)} stations ({sz_kb:.1f} KB).")


if __name__ == "__main__":
    main()
