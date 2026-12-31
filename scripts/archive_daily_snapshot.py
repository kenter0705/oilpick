#!/usr/bin/env python3
"""Read Lovable's stored public prices. No Opinet calls or secrets."""
import calendar
import datetime as dt
import json
import math
import pathlib
import urllib.request

KST = dt.timezone(dt.timedelta(hours=9))
BASE = "https://booklovestudio.lovable.app/api/public/"
DEST = pathlib.Path("data/daily-prices.json")
HISTORY = pathlib.Path("data/booklove-price-history.json")
CODES = {"B027", "D047", "B034", "C004", "K015"}
NAMES = {"B027": "휘발유", "D047": "경유", "B034": "고급휘발유", "C004": "실내등유", "K015": "자동차LPG"}

def fetch(url):
    req = urllib.request.Request(url, headers={"Accept": "application/json, */*", "User-Agent": "Oilpick-ReadOnly/2.0"})
    with urllib.request.urlopen(req, timeout=12) as res:
        return json.load(res)

def load(path, default):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else default

def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    content = json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(",", ":")) + "\n"
    if path.exists() and path.read_text(encoding="utf-8") == content:
        return
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(content, encoding="utf-8")
    tmp.replace(path)

def price(value):
    try:
        p = float(value)
        return p if math.isfinite(p) and 0 < p < 10000 else None
    except (ValueError, TypeError):
        return None

def stamp(value):
    if not isinstance(value, str) or not value:
        return None
    try:
        v = dt.datetime.fromisoformat(value.replace("Z", "+00:00"))
        if v.tzinfo is None:
            v = v.replace(tzinfo=KST)
        return v
    except ValueError:
        return None

def day(value):
    t = stamp(value)
    return t.astimezone(KST).date().isoformat() if t else None

def cutoff(today):
    m = today.year * 12 + today.month - 1 - 3
    y, mo = m // 12, m % 12 + 1
    return dt.date(y, mo, min(today.day, calendar.monthrange(y, mo)[1]))

def snapshot_values(raw):
    payload = raw["payload"]
    out = {}
    for row in payload.get("national", []):
        code = row.get("code")
        p = price(row.get("price"))
        if code in CODES and p is not None and row.get("date") == raw["snapshot_date"]:
            out["national:" + code] = p
    for row in payload.get("sidos", []):
        region = str(row.get("sidoCode", ""))
        if not region.isdigit() or len(region) != 2:
            continue
        for code, val in (row.get("prices") or {}).items():
            p = price(val)
            if code in CODES and p is not None:
                out["region:" + region + ":" + code] = p
    return out

def validate(raw, now):
    if raw.get("ok") is not True or raw.get("source") != "opinet":
        raise ValueError("Invalid saved source")
    date = dt.date.fromisoformat(raw["snapshot_date"])
    t = stamp(raw.get("synced_at"))
    if date > now.date() or not t or t > now + dt.timedelta(minutes=5) or day(raw["synced_at"]) != date.isoformat():
        raise ValueError("Invalid actual observation date")
    if not isinstance(raw.get("payload"), dict) or not snapshot_values(raw):
        raise ValueError("No valid stored prices")
    return date

def periods(date):
    d = dt.date.fromisoformat(date)
    return {"weekly": (d - dt.timedelta(days=d.weekday())).isoformat(), "monthly": date[:7], "yearly": date[:4]}

def adjust(history, date, values, sign):
    for kind, period in periods(date).items():
        bucket = history[kind].setdefault(period, {})
        for key, val in values.items():
            item = bucket.setdefault(key, {"sum": 0.0, "count": 0})
            item["sum"] = round(item["sum"] + sign * val, 8)
            item["count"] += sign
            if item["count"] <= 0:
                del bucket[key]
            else:
                item["average"] = round(item["sum"] / item["count"], 4)
        if not bucket:
            history[kind].pop(period, None)

def update_history(history, raw, today):
    date = dt.date.fromisoformat(raw["snapshot_date"])
    if date < cutoff(today):
        return False
    key = date.isoformat()
    old = history["daily"].get(key)
    if old and stamp(old["synced_at"]) >= stamp(raw["synced_at"]):
        return False
    new_values = snapshot_values(raw)
    if old:
        old_values = snapshot_values(old)
        # Do not replace a complete saved day with a partial response.
        if not old_values.keys() <= new_values.keys():
            return False
        adjust(history, key, old_values, -1)
    history["daily"][key] = raw
    adjust(history, key, new_values, 1)
    return True

def prune(history, today):
    boundary = cutoff(today)
    for key in list(history["daily"]):
        if dt.date.fromisoformat(key) < boundary:
            del history["daily"][key]
    for key in list(history["weekly"]):
        if dt.date.fromisoformat(key) + dt.timedelta(days=6) < boundary:
            del history["weekly"][key]

def station_records(rows, today):
    records = {}
    for row in rows:
        sid = str(row.get("id") or row.get("uniId") or row.get("UNI_ID") or "")
        if not sid:
            continue
        for p in [row, *(row.get("prices") or [])]:
            code = p.get("prodcd") or p.get("PRODCD") or p.get("fuelCode")
            val = price(p.get("price", p.get("PRICE")))
            observed = p.get("collectedAt") or row.get("collectedAt") or p.get("fetchedAt") or row.get("fetchedAt")
            date = day(observed)
            if not date or code not in CODES or val is None:
                continue
            d = dt.date.fromisoformat(date)
            if not cutoff(today) <= d <= today:
                continue
            key = sid + ":" + code
            when = stamp(observed)
            bucket = records.setdefault(date, {})
            old = bucket.get(key)
            if not old or when > stamp(old["collectedAt"]):
                bucket[key] = {"price": val, "collectedAt": observed, "tradeDt": p.get("tradeDt") or p.get("TRADE_DT"), "tradeTm": p.get("tradeTm") or p.get("TRADE_TM")}
    return records

def update_station_history(history, records, today):
    # Same date/station/fuel gets the newest real observation. Old station
    # rows with no observed date are retained as last-known data, not counted.
    ledger = history.setdefault("stations", {"daily": {}, "weekly": {}, "monthly": {}, "yearly": {}})
    for date, rows in records.items():
        bucket = ledger["daily"].setdefault(date, {})
        for key, row in rows.items():
            prior = bucket.get(key)
            if prior and stamp(prior["collectedAt"]) >= stamp(row["collectedAt"]):
                continue
            if prior:
                adjust(ledger, date, {key: prior["price"]}, -1)
            bucket[key] = row
            adjust(ledger, date, {key: row["price"]}, 1)
    prune(ledger, today)

def fetch_station_export():
    """Read every saved page of all five fuels using the provided page contract."""
    from urllib.parse import urlencode
    from urllib.error import HTTPError
    all_rows, coverage = [], {}
    for code in sorted(CODES):
        seen, expected = set(), None
        complete, error, pages = False, None, 0
        for page in range(1, 101):
            url = BASE + "fuel-stations?" + urlencode({"prodcd": code, "page": page, "limit": 100})
            try:
                raw = fetch(url)
            except HTTPError as exc:
                if exc.code in (404, 406) and not all_rows:
                    raise
                error = "HTTP " + str(exc.code); break
            except (OSError, ValueError) as exc:
                error = type(exc).__name__; break
            if raw.get("ok") is not True or raw.get("source") not in (None, "opinet"):
                error = "invalid response"; break
            payload = raw.get("payload") or {}
            meta = raw.get("pagination") or payload.get("pagination") or {}
            items = payload.get("stations", payload.get("items", raw.get("stations", raw.get("items"))))
            if not isinstance(items, list) or raw.get("prodcd") not in (None, code):
                error = "invalid items or fuel"; break
            reported = meta.get("total", raw.get("total", payload.get("total")))
            if isinstance(reported, int) and reported >= 0:
                if expected is not None and expected != reported:
                    error = "source changed during pagination"; break
                expected = reported
            if meta.get("page") not in (None, page):
                error = "unexpected page"; break
            # synced_at is the HTTP response time, not a stable snapshot ID.
            # Actual collectedAt belongs to each row; validate identity/count instead.
            pages += 1
            added = 0
            for r in items:
                if not isinstance(r, dict):
                    continue
                sid = str(r.get("id") or r.get("station_id") or r.get("uniId") or r.get("UNI_ID") or "")
                fuel = r.get("prodcd") or r.get("PRODCD") or r.get("fuelCode") or raw.get("prodcd")
                if not sid or fuel != code or sid in seen:
                    continue
                seen.add(sid)
                all_rows.append({**r, "prodcd": fuel})
                added += 1
            if meta.get("hasNext") is False:
                complete = expected is not None and len(seen) == expected
                if not complete: error = "incomplete result count"
                break
            if expected is not None and len(seen) == expected and meta.get("hasNext") is not True:
                complete = True; break
            if not added:
                error = "empty or repeated page"; break
            if meta.get("hasNext") is not True:
                error = "missing pagination metadata"; break
            if isinstance(meta.get("totalPages"), int) and page >= meta["totalPages"]:
                error = "inconsistent pagination metadata"; break
        else:
            error = "page safety limit reached"
        coverage[code] = {"received": len(seen), "reportedTotal": expected, "pages": pages, "complete": complete, "error": error}
        print("Station export", code, coverage[code])
        if not complete:
            # Do not publish a partial page sequence as a complete export.
            all_rows = [r for r in all_rows if r.get("prodcd") != code]
    return all_rows, coverage

def fetch_worker_station_export():
    data = fetch("https://oilpick-api.kenter6746060.workers.dev/api/stations/snapshot")
    if data.get("ok") is not True or data.get("source") != "opinet" or not isinstance(data.get("items"), list):
        raise ValueError("Invalid Worker saved station export")
    return data["items"]

def main():
    now = dt.datetime.now(KST)
    history = load(HISTORY, {"schema": 1, "source": BASE + "fuel-snapshot", "daily": {}, "weekly": {}, "monthly": {}, "yearly": {}})
    snap = load(DEST, {"schema": 1, "lowest": {}, "regions": {}})
    try:
        raw = fetch(BASE + "fuel-snapshot")
        date = validate(raw, now)
        changed = update_history(history, raw, now.date())
        prune(history, now.date())
        write(HISTORY, history)
        # Preserve station, highway and urea archives. Replace only complete,
        # newer national average data, with actual source time.
        vals = snapshot_values(raw)
        national = {k: vals.get("national:" + k) for k in CODES}
        old_time = stamp((snap.get("averages") or {}).get("collectedAt"))
        new_time = stamp(raw["synced_at"])
        if date >= cutoff(now.date()) and all(v is not None for v in national.values()) and (not old_time or new_time > old_time):
            snap["averages"] = {"source": "Lovable stored Opinet snapshot", "collectedAt": raw["synced_at"], "items": [
                {"tradeDate": date.isoformat().replace("-", ""), "fuelCode": c, "fuelName": NAMES[c], "price": national[c],
                 "difference": next((p.get("diff") for p in raw["payload"]["national"] if p.get("code") == c), None)}
                for c in sorted(CODES)]}
            snap["bookloveAverageSnapshot"] = raw
            snap["updatedFor"] = max(str(snap.get("updatedFor", "")), date.isoformat())
            snap["scheduledOpinetCallAttempts"] = 0
            snap["scheduledOpinetCallCap"] = 0
            snap.pop("workerDailyOpinetCallCap", None)
            snap["lastSuccessfulCollection"] = raw["synced_at"]
            snap["source"] = "Lovable stored Opinet averages; retained original historical station/other data"
            write(DEST, snap)
        print("Lovable average snapshot", date, len(vals), "price fields; history updated:", changed, "Opinet requests: 0")
    except Exception as exc:
        print("Preserved previous prices:", type(exc).__name__, str(exc)[:150])
    # This is a published saved-price export, never the protected live search.
    # When absent, leave the previous station archive intact.
    try:
        try:
            rows, coverage = fetch_station_export()
        except Exception as exc:
            print("Lovable station export unavailable:", type(exc).__name__)
            rows, coverage = [], {}
        if not any(day(r.get("collectedAt") or r.get("collected_at")) == now.date().isoformat() for r in rows):
            rows = fetch_worker_station_export()
            coverage = {"opinetWorker": {"received": len(rows), "complete": False, "source": "scheduled Opinet"}}
            target = "opinetStations"
        else:
            target = "bookloveStations"
        if not rows:
            raise ValueError("No saved station export")
        keys = {"id","uniId","UNI_ID","station_id","brand_code","collected_at","prodName","name","OS_NM","brand","brandCode","POLL_DIV_CD","POLL_DIV_CO","address","NEW_ADR","VAN_ADR","phone","tel","TEL","lat","lng","x","y","GIS_X_COOR","GIS_Y_COOR","coordinateSystem","areaCode","area","prodcd","PRODCD","fuelCode","fuel","price","PRICE","collectedAt","fetchedAt","basisDate","tradeDt","tradeTm","TRADE_DT","TRADE_TM","carWash","maint","cvs","CAR_WASH_YN","MAINT_YN","CVS_YN"}
        clean = []
        for row in rows:
            if not isinstance(row, dict) or not (row.get("id") or row.get("uniId") or row.get("UNI_ID") or row.get("station_id")):
                continue
            item = {k: row[k] for k in keys if k in row and isinstance(row[k], (str, int, float, bool, type(None)))}
            item["id"] = str(row.get("id") or row.get("uniId") or row.get("UNI_ID") or row.get("station_id"))
            if row.get("brand_code") and not item.get("brandCode"):
                item["brandCode"] = row["brand_code"]
            if row.get("collected_at") and not item.get("collectedAt"):
                item["collectedAt"] = row["collected_at"]
            nested = row.get("prices", row.get("OIL_PRICE", []))
            if isinstance(nested, dict):
                nested = [nested]
            if isinstance(nested, list):
                item["prices"] = [{k: p[k] for k in keys if k in p and isinstance(p[k], (str, int, float, bool, type(None)))} for p in nested if isinstance(p, dict)]
            clean.append(item)
        if not clean:
            raise ValueError("No verified station rows")
        snap["bookloveStationExportCoverage"] = coverage
        old_rows = (snap.get(target) or {}).get("payload", {}).get("stations", [])
        # Keep the most recent observed value for each station/fuel. Preserve
        # other stored locations rather than clearing the archive on a partial export.
        merged = {}
        for row in [*old_rows, *clean]:
            sid = str(row.get("id") or row.get("uniId") or row.get("UNI_ID") or "")
            code = row.get("prodcd") or row.get("PRODCD") or row.get("fuelCode") or ""
            key = (sid, code, str(row.get("collectedAt") or row.get("fetchedAt") or row.get("basisDate") or ""))
            if sid:
                merged[key] = row
        # Retain all current three-month rows and a last-known row per station/fuel.
        latest = {}
        recent = []
        for key, row in merged.items():
            date = day(row.get("collectedAt") or row.get("fetchedAt") or row.get("basisDate"))
            if date and cutoff(now.date()).isoformat() <= date <= now.date().isoformat():
                recent.append(row)
            else:
                k = key[:2]
                if k not in latest or key[2] > latest[k][0]:
                    latest[k] = (key[2], row)
        snap[target] = {"ok": True, "payload": {"stations": recent + [v[1] for v in latest.values()]}}
        update_station_history(history, station_records(clean, now.date()), now.date())
        write(HISTORY, history)
        write(DEST, snap)
        print("Saved public station rows:", len(clean))
    except Exception as exc:
        print("Station export not updated; previous archive retained:", type(exc).__name__, str(exc)[:150])

if __name__ == "__main__":
    main()
