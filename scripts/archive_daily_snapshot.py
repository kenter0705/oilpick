#!/usr/bin/env python3
"""Archive verified daily Opinet and expressway prices into GitHub Pages static data.

Only the scheduled GitHub Action calls upstream services. Clients read this file.
A failed source keeps its last valid payload and original observation timestamp.
"""
import datetime as dt
import csv
import json
import pathlib
import urllib.error
import urllib.request

BASE = "https://oilpick-api.kenter6746060.workers.dev"
DEST = pathlib.Path("data/daily-prices.json")
HISTORY = pathlib.Path("data/daily-prices-history.csv")
CSV_FIELDS = ("date", "kind", "fuel", "station_id", "price")
FUEL_CODES = ("gasoline", "diesel", "premium", "kerosene", "lpg")
MAX_STATIONS = 20
# Daily allocation: 1 national average + 5 nationwide fuel TOP20
# + 17 provinces × 2 common fuels + 1 national urea listing = 41 attempts maximum.
# The gateway's 50/day hard limit leaves nine calls for explicit live requests.
MAX_OPINET_CALLS = 41
PROVINCES = ('01','02','03','04','05','06','07','08','09','10','11','14','15','17','18','19','20')
REGIONAL_FUELS = ('gasoline', 'diesel')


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
        "urea": old.get("urea"),
        "regions": old.get("regions", {}),
    }
    errors = []
    succeeded = 0
    collected = {}
    jobs = [("averages", "/api/prices/average")]
    jobs += [("lowest:" + fuel, "/api/prices/lowest?fuel=" + fuel + "&cnt=20") for fuel in FUEL_CODES]
    # Collect all provinces on the same day, only once per province and fuel.
    # No regional price request is needed when users change the UI filters.
    jobs += [("region:" + code + ":" + fuel,
              "/api/prices/lowest?fuel=" + fuel + "&area=" + code + "&cnt=20")
             for code in PROVINCES for fuel in REGIONAL_FUELS]
    jobs += [("urea", "/api/stations/urea")]  # One national Opinet urea listing per daily snapshot.
    jobs += [("highway", "/api/highway/prices")]  # Expressway API, not Opinet.
    op_calls = 0
    for label, url in jobs:
        if label != "highway":
            if op_calls >= MAX_OPINET_CALLS:
                errors.append(label + ": local collection cap reached")
                continue
            op_calls += 1  # Count failures too, never retry upstream in a loop.
        try:
            payload = fetch(url)
            rows = payload.get("items")
            if not isinstance(rows, list) or not rows:
                raise ValueError("empty/invalid items")
            if label == "averages":
                clean = [p for p in rows if p.get("fuelCode") and valid_price(p.get("price"))]
                if len(clean) < 3:
                    raise ValueError("too few valid average fuel prices")
            elif label.startswith("lowest:") or label.startswith("region:"):
                clean = [p for p in rows[:MAX_STATIONS] if p.get("name") and valid_price(p.get("price"))]
                if not clean:
                    raise ValueError("no valid station prices")
            elif label == "urea":
                clean = [p for p in rows if p.get("id") and p.get("name")]
                if not clean:
                    raise ValueError("no verified urea stations")
            else:
                clean = [p for p in rows if p.get("serviceAreaName") and p.get("routeName")
                         and isinstance(p.get("prices"), dict)
                         and any(valid_price(v) for v in p["prices"].values())]
                if not clean:
                    raise ValueError("no verified expressway prices")
            entry = {"collectedAt": dt.datetime.now(dt.timezone.utc).isoformat(), "items": clean}
            collected[label] = entry
            if label.startswith("lowest:"):
                snap["lowest"][label.partition(":")[2]] = entry
            elif label.startswith("region:"):
                _, code, fuel = label.split(":", 2)
                # Keep collectedAt separately for each province and fuel.
                prior = snap["regions"].get(code)
                region = dict(prior) if isinstance(prior, dict) else {}
                region[fuel] = entry
                snap["regions"][code] = region
            else:
                snap[label] = entry
            succeeded += 1
            print("Saved", label, len(clean))
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, ValueError, KeyError, TypeError) as e:
            errors.append(label + ": " + str(e)[:90])
            print("Preserved previous snapshot for", label, "-", type(e).__name__)
    # Compact price-only history: one row per date/fuel/station, without repeating
    # station names and addresses every day. Never reuse stale snapshots as new data.
    observations = []
    for label, entry in collected.items():
        if label == "averages":
            observations.extend((today, "average", str(row["fuelCode"]), "", str(row["price"]))
                                for row in entry["items"] if valid_price(row.get("price")))
        elif label.startswith("lowest:"):
            fuel = label.partition(":")[2]
            observations.extend((today, "lowest", fuel, str(row.get("id") or ""), str(row["price"]))
                                for row in entry["items"] if row.get("id") and valid_price(row.get("price")))
    if observations:
        saved = {}
        if HISTORY.exists():
            with HISTORY.open(newline="", encoding="utf-8-sig") as handle:
                for row in csv.DictReader(handle):
                    if row.get("date") and row.get("kind") and row.get("fuel"):
                        key = (row["date"], row["kind"], row["fuel"], row.get("station_id", ""))
                        saved[key] = tuple(row.get(field, "") for field in CSV_FIELDS)
        for observation in observations:
            saved[observation[:4]] = observation
        HISTORY.parent.mkdir(parents=True, exist_ok=True)
        with HISTORY.open("w", newline="", encoding="utf-8") as handle:
            writer = csv.writer(handle)
            writer.writerow(CSV_FIELDS)
            writer.writerows(saved[key] for key in sorted(saved))
        print("Saved price CSV rows today", len(observations), "total", len(saved))

    # Never replace valid saved information with blank responses or invented prices.
    if not succeeded:
        print("No usable source today; existing saved data preserved. Errors:", errors)
        return
    snap["lastSuccessfulCollection"] = dt.datetime.now(dt.timezone.utc).isoformat()
    snap["scheduledOpinetCallAttempts"] = op_calls
    snap["scheduledOpinetCallCap"] = MAX_OPINET_CALLS
    snap["workerDailyOpinetCallCap"] = 50
    DEST.parent.mkdir(parents=True, exist_ok=True)
    DEST.write_text(json.dumps(snap, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print("Daily snapshot: successful sources =", succeeded, "failed =", len(errors))

if __name__ == "__main__":
    main()
