#!/usr/bin/env python3
"""Save real Opinet nationwide daily averages from the existing public Oilpick gateway.
Historical dates are never fabricated or backfilled; only observed dated API responses are stored.
"""
import datetime as dt
import json
import pathlib
import urllib.request

URL = "https://oilpick-api.kenter6746060.workers.dev/api/prices/average"
DEST = pathlib.Path("data/oil-price-api-history.json")
CODES = ("B027", "D047", "B034", "C004", "K015")

def valid_date(raw):
    text = str(raw or "").strip().replace("-", "")
    if len(text) != 8 or not text.isdigit():
        return None
    try:
        return dt.datetime.strptime(text, "%Y%m%d").date().isoformat()
    except ValueError:
        return None

def main():
    request = urllib.request.Request(URL, headers={"Accept": "application/json", "User-Agent": "Oilpick-Daily-Archive/1.0"})
    with urllib.request.urlopen(request, timeout=25) as response:
        payload = json.load(response)
    items = payload.get("items")
    if not isinstance(items, list) or not items:
        raise RuntimeError("No official Opinet average-price items; refusing to create an entry.")
    day = valid_date(next((x.get("tradeDate") for x in items if valid_date(x.get("tradeDate"))), None))
    if not day:
        raise RuntimeError("No verified tradeDate in Opinet response; refusing an undated price history entry.")
    by_fuel = {str(x.get("fuelCode", "")).strip().upper(): x for x in items}
    prices = []
    for fuel in CODES:
        entry = by_fuel.get(fuel)
        if not entry or entry.get("price") is None:
            raise RuntimeError(f"Missing {fuel} official fuel price; no partial entry saved.")
        value = float(entry["price"])
        if value <= 0 or value > 10000:
            raise RuntimeError(f"Invalid {fuel} fuel price.")
        prices.append(value)
    existing = {"source": "Opinet avgAllPrice.do via Oilpick Worker", "fields": ["date", "B027", "D047", "B034", "C004", "K015"], "rows": []}
    if DEST.exists():
        existing = json.loads(DEST.read_text(encoding="utf-8"))
    # The original CSV consumer prices include the date 2026-12-06.
    if day <= "2026-12-06":
        print(f"Skipping official date {day} already covered by CSV")
        return
    rows = [r for r in existing.get("rows", []) if r[0] != day]
    rows.append([day, *prices])
    existing["rows"] = sorted(rows, key=lambda r: r[0])[-730:]
    existing["source"] = "Opinet avgAllPrice.do via Oilpick Worker (real observed API snapshots)"
    existing["fields"] = ["date", "B027", "D047", "B034", "C004", "K015"]
    DEST.parent.mkdir(parents=True, exist_ok=True)
    DEST.write_text(json.dumps(existing, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"Stored official Opinet average prices for {day}; {len(existing['rows'])} days archived")

if __name__ == "__main__":
    main()
