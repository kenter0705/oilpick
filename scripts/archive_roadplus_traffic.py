#!/usr/bin/env python3
"""Capture official Roadplus traffic bulletins using a headless browser.

Only literal bulletin text from roadplus.co.kr is saved. Never fabricate alerts.
The web dashboard reads one shared JSON file; it never scrapes or calls a provider.
"""
import asyncio
import datetime as dt
import hashlib
import json
import pathlib
import re
from zoneinfo import ZoneInfo

from playwright.async_api import async_playwright

TARGET = "https://www.roadplus.co.kr/sokbo"
DEST = pathlib.Path("data/highway-traffic-48h.json")
KST = ZoneInfo("Asia/Seoul")
RETENTION = dt.timedelta(hours=48)
ROUTES = ("경부", "서해안", "영동", "중부내륙", "중부", "호남", "남해", "중앙", "서울양양",
          "평택제천", "당진영덕", "대전통영", "서울외곽", "수도권제1순환", "순천완주",
          "중부내륙지선", "광주대구", "무안광주", "동해", "대구포항", "함양울산",
          "부산외곽순환", "세종포천", "서천공주", "호남지선", "남해제2지선")
IGNORE = ("노선", "교통정보", "총 ", "게시물 노출수", "최종업데이트")
DIRECTIONS = ("상행", "하행", "서울방향", "부산방향", "인천방향", "강릉방향", "목포방향",
              "대전방향", "동해방향", "양양방향", "시흥방향", "순천방향", "울산방향",
              "상주방향", "통영방향", "하남방향", "포항방향", "판교방향", "퇴계원방향",
              "문산방향", "양주방향", "양방향", "서울", "부산", "강릉", "인천")


def norm(text):
    return re.sub(r"\s+", " ", str(text or "")).strip()


def detect_route(text):
    name = norm(text).replace("고속도로", "").replace("ㆍ", "")
    if name.endswith("선"):
        name = name[:-1]
    matches = [r for r in ROUTES if name == r]
    return matches[0] if len(matches) == 1 else None


def detect_direction(text):
    label = norm(text)
    # Only precise standalone direction cells are accepted.
    if label in ("상행", "서울방향", "서울", "인천방향", "인천", "강릉방향", "강릉"):
        return "상행"
    if label in ("하행", "부산방향", "부산", "목포방향", "목포"):
        return "하행"
    if label in DIRECTIONS:
        return label
    return None


def extract_records(tables):
    """Read route/direction rowspans conservatively; reject ambiguous rows."""
    records = []
    seen = set()
    for table in tables:
        route = None
        direction = None
        for row in table:
            cells = [norm(c) for c in row if norm(c)]
            if not cells:
                continue
            identified = [(i, detect_route(c)) for i, c in enumerate(cells) if detect_route(c)]
            if identified:
                # A route header resets the prior direction.
                route = identified[0][1]
                direction = None
            for cell in cells:
                d = detect_direction(cell)
                if d:
                    direction = d
                    break
            if not route:
                continue
            # Avoid treating headers and navigation widgets as incidents.
            info = [c for c in cells if not detect_route(c) and not detect_direction(c)
                    and len(c) >= 18 and not any(c.startswith(word) for word in IGNORE)]
            for message in info:
                if len(message) > 1200:
                    continue
                # Strict: traffic bulletin must include geographic / incident context.
                if not re.search(r"사고|공사|정체|차단|통제|주의|작업|고장|분기점|나들목|휴게소|터널|교량|[0-9]+(?:\\.[0-9]+)?[Kk]", message):
                    continue
                key = (route, direction or "", message)
                if key in seen:
                    continue
                seen.add(key)
                records.append({"route": route, "direction": direction, "text": message})
    return records


async def capture():
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True, args=["--no-sandbox"])
        try:
            page = await browser.new_page(locale="ko-KR", timezone_id="Asia/Seoul", viewport={"width": 1600, "height": 1000})
            await page.goto(TARGET, wait_until="domcontentloaded", timeout=35000)
            await page.wait_for_timeout(8000)
            # Read rendered table cells, not page-wide arbitrary text.
            tables = await page.locator("table").evaluate_all("""tables =>
              tables.map(t => [...t.querySelectorAll('tr')].map(tr =>
                [...tr.children].filter(c=>c.matches('th,td')).map(c=>
                  (c.innerText||'').replace(/\\s+/g,' ').trim())))""")
            print("Roadplus tables:", len(tables), "rows:", sum(map(len, tables)))
            return extract_records(tables)
        finally:
            await browser.close()


def main():
    now = dt.datetime.now(dt.timezone.utc)
    old = {}
    if DEST.exists():
        try:
            old = json.loads(DEST.read_text(encoding="utf-8"))
        except (ValueError, OSError):
            pass
    history = []
    for entry in old.get("history", []):
        try:
            observed = dt.datetime.fromisoformat(entry["observedAt"].replace("Z", "+00:00"))
            if observed.tzinfo and now - RETENTION <= observed <= now:
                history.append(entry)
        except (KeyError, TypeError, ValueError):
            pass

    try:
        current = asyncio.run(capture())
    except Exception as exc:
        print("Capture failed; previous verified data retained:", type(exc).__name__, str(exc)[:160])
        current = None

    if current is not None and current:
        timestamp = now.isoformat()
        active = []
        existing = {(x.get("route"), x.get("direction"), x.get("text")) for x in history}
        for record in current:
            data = {**record, "observedAt": timestamp}
            active.append(data)
            key = (record["route"], record["direction"], record["text"])
            if key not in existing:
                history.append(data)
                existing.add(key)
        doc = {"schema": 1, "source": "한국도로공사 로드플러스", "sourceUrl": TARGET,
               "capturedAt": timestamp, "captureStatus": "ok", "current": active,
               "history": history[-1200:]}
    else:
        # Blank or failed page is not proof of 'no incidents'. Keep last verified
        # bulletin and label it as saved, not current/live.
        print("No independently verified bulletin rows; keeping last successful capture.")
        doc = {"schema": 1, "source": "한국도로공사 로드플러스", "sourceUrl": TARGET,
               "capturedAt": old.get("capturedAt"), "captureStatus": "unverified",
               "current": old.get("current", []), "history": history[-1200:]}
    # Remove old 'current' bulletin snapshots after two days.
    if doc["capturedAt"]:
        try:
            t = dt.datetime.fromisoformat(doc["capturedAt"].replace("Z", "+00:00"))
            if now - t > RETENTION:
                doc["current"] = []
                doc["capturedAt"] = None
        except (ValueError, TypeError):
            doc["current"] = []
            doc["capturedAt"] = None
    DEST.parent.mkdir(parents=True, exist_ok=True)
    DEST.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print("Latest confirmed:", len(doc["current"]), "48-hour history:", len(doc["history"]), "status:", doc["captureStatus"])


if __name__ == "__main__":
    main()
