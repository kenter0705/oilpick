#!/usr/bin/env python3
"""Archive verified daily Opinet and expressway prices into GitHub Pages static data.

Only the scheduled GitHub Action calls upstream services. Clients read this file.
A failed source keeps its last valid payload and original observation timestamp.
"""
import datetime as dt
import json
import pathlib
import urllib.error
import urllib.request

BASE = "https://oilpick-api.kenter6746060.workers.dev"
DEST = pathlib.Path("data/daily-prices.json")
FUEL_CODES = ("gasoline", "diesel", "premium", "kerosene", "lpg")
MAX_STATIONS = 20

def fetch(path):
    req = urllib.request.Request(BASE + path, headers={
        "Accept": "application/json", "User-Agent": "Oilpick-Daily-Snapshot/1.0"
    })
    with urllib.request.urlopen(req, timeout=30) as res:
        return json.load(res)

def valid_price(value):
    try:
        return 0 < float(value) < 10000
    except (TypeError, ValueError):
        return False

def main():
    today = dt.datetime.now(dt.timezone(dt.timedelta(hours=9))).date().isoformat()
    old = {}
    if DEST.exists():
        try:
            old = json.loads(DEST.read_text(encoding="utf-8"))
        except (ValueError, OSError):
            old = {}
    snap = {
        "schema": 1,
        "updatedFor": today,
        "source": "Official Opinet and Korea Expressway Corporation APIs via Oilpick gateway",
        "averages": old.get("averages"),
        "lowest": old.get("lowest", {}),
        "highway": old.get("highway"),
    }
    errors = []
    succeeded = 0
    jobs = [("averages", "/api/prices/average")]
    jobs += [("lowest:" + fuel, "/api/prices/lowest?fuel=" + fuel + "&cnt=20") for fuel in FUEL_CODES]
    jobs += [("highway", "/api/highway/prices")]
    for label, url in jobs:
        try:
            payload = fetch(url)
            rows = payload.get("items")
            if not isinstance(rows, list) or not rows:
                raise ValueError("empty/invalid items")
            if label == "averages":
                clean = [p for p in rows if p.get("fuelCode") and valid_price(p.get("price"))]
                if len(clean) < 3:
                    raise ValueError("too few valid average fuel prices")
            elif label.startswith("lowest:"):
                clean = [p for p in rows[:MAX_STATIONS] if p.get("name") and valid_price(p.get("price"))]
                if not clean:
                    raise ValueError("no valid station prices")
            else:
                clean = [p for p in rows if p.get("serviceAreaName") and p.get("routeName")
                         and isinstance(p.get("prices"), dict)
                         and any(valid_price(v) for v in p["prices"].values())]
                if not clean:
                    raise ValueError("no verified expressway prices")
            entry = {"collectedAt": dt.datetime.now(dt.timezone.utc).isoformat(), "items": clean}
            if label.startswith("lowest:"):
                snap["lowest"][label.partition(":")[2]] = entry
            else:
                snap[label] = entry
            succeeded += 1
            print("Saved", label, len(clean))
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, ValueError, KeyError, TypeError) as e:
            errors.append(label + ": " + str(e)[:90])
            print("Preserved previous snapshot for", label, "-", type(e).__name__)
    # Never replace valid saved information with blank responses or invented prices.
    if not succeeded:
        print("No usable source today; existing saved data preserved. Errors:", errors)
        return
    snap["lastSuccessfulCollection"] = dt.datetime.now(dt.timezone.utc).isoformat()
    DEST.parent.mkdir(parents=True, exist_ok=True)
    DEST.write_text(json.dumps(snap, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print("Daily snapshot: successful sources =", succeeded, "failed =", len(errors))

if __name__ == "__main__":
    main()
