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


DATE_PATTERN = re.compile(r"(?<!\\d)(?:(20\\d{2})[-./](\\d{1,2})[-./](\\d{1,2})|(\\d{2})[-./](\\d{1,2})[-./](\\d{1,2}))(?!\\d)")
TIME_PATTERN = re.compile(r"(?<!\\d)([01]?\\d|2[0-3]):([0-5]\\d)(?!\\d)")


def bulletin_date(message):
    """Only explicit bulletin update dates qualify as today's information.

    Pages contain old notices alongside current entries, so capture time alone
    must never turn old messages into today's traffic news.
    """
    hits = []
    for match in DATE_PATTERN.finditer(message):
        if match.group(1):
            y, m, d = map(int, match.group(1, 2, 3))
        else:
            y, m, d = 2000 + int(match.group(4)), int(match.group(5)), int(match.group(6))
        try:
            hits.append(dt.date(y, m, d))
        except ValueError:
            continue
    return max(hits) if hits else None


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
                if not re.search(r"사고|공사|정체|차단|통제|주의|작업|고장|분기점|나들목|휴게소|터널|교량|[0-9]+(?:\.[0-9]+)?[Kk]", message):
                    continue
                day = bulletin_date(message)
                # Only entries explicitly timestamped today may reach the driver UI.
                if day != dt.datetime.now(KST).date():
                    continue
                key = (route, direction or "", message)
                if key in seen:
                    continue
                seen.add(key)
                records.append({"route": route, "direction": direction, "text": message, "eventDate": day.isoformat()})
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
                  (c.innerText||'').replace(/\s+/g,' ').trim())))""")
            print("Roadplus tables:", len(tables), "rows:", sum(map(len, tables)))
            return extract_records(tables)
        finally:
            await browser.close()


def main():
    now = dt.datetime.now(dt.timezone.utc)
    today = now.astimezone(KST).date().isoformat()
    old = {}
    if DEST.exists():
        try:
            old = json.loads(DEST.read_text(encoding="utf-8"))
        except (ValueError, OSError):
            pass

    # Day rollover clears all past records, even if upstream is unavailable.
    previous = old.get("current", []) if old.get("date") == today else []
    prior_by_key = {
        (r.get("route"), r.get("direction"), r.get("text")): r
        for r in previous if r.get("eventDate") == today
    }
    try:
        collected = asyncio.run(capture())
    except Exception as exc:
        print("Roadplus capture unavailable:", type(exc).__name__, str(exc)[:160])
        collected = None

    if collected:
        observed_at = now.isoformat()
        current = []
        for item in collected:
            key = (item["route"], item["direction"], item["text"])
            first_seen = prior_by_key.get(key, {}).get("firstSeenAt", observed_at)
            current.append({**item, "firstSeenAt": first_seen, "observedAt": observed_at})
        doc = {"schema": 2, "source": "한국도로공사 로드플러스",
               "sourceUrl": TARGET, "date": today, "capturedAt": observed_at,
               "captureStatus": "ok", "current": current, "history": []}
    else:
        # A failed/empty capture is not proof that accidents have cleared.
        # Only preserve entries whose source explicitly states today's date.
        current = list(prior_by_key.values())
        doc = {"schema": 2, "source": "한국도로공사 로드플러스",
               "sourceUrl": TARGET, "date": today,
               "capturedAt": old.get("capturedAt") if old.get("date") == today else None,
               "captureStatus": "unverified", "current": current, "history": []}

    DEST.parent.mkdir(parents=True, exist_ok=True)
    DEST.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\\n", encoding="utf-8")
    print("KST date:", today, "today's confirmed bulletins:", len(doc["current"]),
          "capture:", doc["captureStatus"])


if __name__ == "__main__":
    main()
