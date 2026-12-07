#!/usr/bin/env python3
"""Weekly verified highway/station metadata snapshot. Never invent unknown fields."""
import datetime as dt
import json
import pathlib
import urllib.error
import urllib.request

ROOT = pathlib.Path("data")
URL = "https://oilpick-api.kenter6746060.workers.dev/api/highway/prices"
OUT = ROOT / "weekly-highway-info.json"

def main():
    try:
        request = urllib.request.Request(URL, headers={"Accept":"application/json", "User-Agent":"Oilpick-Weekly-Metadata/1.0"})
        with urllib.request.urlopen(request, timeout=30) as response:
            payload = json.load(response)
        rows = payload.get("items")
        if not isinstance(rows, list) or not rows:
            raise ValueError("Official highway station list unavailable")
        stations=[]
        seen=set()
        for row in rows:
            route=str(row.get("routeName") or "").strip()
            name=str(row.get("serviceAreaName") or "").strip()
            direction=str(row.get("direction") or "").strip()
            if not route or not name: continue
            key=(route,name,direction)
            if key in seen: continue
            seen.add(key)
            stations.append({"route":route,"name":name,"direction":direction,
              "company":str(row.get("oilCompany") or ""),
              "phone":str(row.get("phone") or ""),
              "lpgAvailable":str(row.get("lpgAvailable") or "")})
        if not stations:
            raise ValueError("No validated highway metadata")
        result={"source":"Korea Expressway Corporation via Oilpick gateway",
                "verifiedAt":dt.datetime.now(dt.timezone.utc).isoformat(),
                "stations":stations}
        OUT.write_text(json.dumps(result,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
        print("Saved weekly metadata",len(stations))
    except (urllib.error.HTTPError,urllib.error.URLError,TimeoutError,ValueError,KeyError) as exc:
        # Keep last successful metadata instead of replacing with empty items.
        print("Weekly metadata unavailable, keeping last validated file:",type(exc).__name__)

if __name__=="__main__":main()
