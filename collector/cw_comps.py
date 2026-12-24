"""Sold prices: Bring a Trailer auction results, in CAD at the Bank of Canada rate of the sale day.

Part of car_collector.py, split out to keep that file readable. It shares the collector's state as
cc.<name>, and car_collector.py star-imports it at its end, so import car_collector, not this file."""
from __future__ import annotations

import csv
import datetime as dt
import json
import math
import os
import re
import time

from html import unescape

import car_collector as cc

# --------------------------------------------------------------------------------------------
# Sold prices: Bring a Trailer auction results (US), in CAD at the Bank of Canada rate of the sale day
# --------------------------------------------------------------------------------------------
BAT_API = ("https://bringatrailer.com/wp-json/bringatrailer/1.0/data/listings-filter"
           "?page={page}&per_page=60&get_items=1&get_stats=0&sort=td&state=sold&base_filter[keyword_pages][]={pid}")
FX_API = "https://www.bankofcanada.ca/valet/observations/FXUSDCAD/json?start_date={start}"
BROWSER_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"
COMPS_FILE = "comps_bat.csv"          # in --data-dir; kept between runs, newest results added every day
COMPS_STATE = "comps_state.json"      # newest result already read, per results page
FX_FILE = "fx_usdcad.csv"
COMPS_KEEP_YEARS = 3                  # results older than this are dropped
COMPS_MAX_PAGES = 25                  # per results page and run (60 results each)
COMP_COLS = ["id", "family", "title", "year", "body", "km", "trans", "price", "cur", "cad", "sold", "url"]
COMP_SKIP = re.compile(r"\b(race|track|rally|drift|project|parts|shell|widebody|wide-body|replica|tribute|"
                       r"conversion|supercharged|turbocharged|twin-turbo|rebuilt|salvage|engine|wheels|seats)\b|"
                       r"-(powered|swapped)\b|\bswap", re.I)
COMP_AUTO = re.compile(r"\bSMG\b|dual-clutch|\bDCT\b|\b(?:four|five|six|seven|4|5|6|7)-speed (?:automatic|auto\b|steptronic)|"
                       r"automatic (?:transmission|transaxle|gearbox)|steptronic|sequential manual|paddle-shift", re.I)
COMPS_VERSION = 2                     # bump when the reading rules change: the stored results are read again
COMP_MANUAL = re.compile(r"\b(four|five|six|4|5|6)-speed manual|manual (transmission|gearbox)", re.I)


def load_csv_rows(path, cols):
    if not os.path.exists(path):
        return []
    with open(path, newline="", encoding="utf-8") as f:
        return [{c: r.get(c, "") or "" for c in cols} for r in csv.DictReader(f)]


def save_csv_rows(path, cols, rows):
    tmp = path + ".tmp"
    with open(tmp, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=cols, extrasaction="ignore")
        w.writeheader()
        w.writerows(rows)
    os.replace(tmp, path)


def update_fx(sess, start):
    """USD->CAD daily rates since `start` (Bank of Canada), cached in fx_usdcad.csv. Returns [(date, rate)]."""
    path = os.path.join(cc.DATA_DIR, FX_FILE)
    have = {r["date"]: float(r["rate"]) for r in load_csv_rows(path, ["date", "rate"]) if r["rate"]}
    since = max(have) if have else start
    if sess is not None and since < (dt.date.today() - dt.timedelta(days=1)).isoformat():
        r = cc.fetch(sess, FX_API.format(start=since), delay=0.5)
        try:
            for o in r.json()["observations"]:
                if o.get("FXUSDCAD", {}).get("v"):
                    have[o["d"]] = float(o["FXUSDCAD"]["v"])
        except Exception as e:
            print("   exchange rate not updated:", getattr(r, "status_code", "no response"), str(e)[:80])
        save_csv_rows(path, ["date", "rate"], [{"date": k, "rate": v} for k, v in sorted(have.items())])
    return sorted(have.items())


def fx_on(series, day):
    """Rate of the last business day on or before `day` (or the nearest one)."""
    if not series:
        return None
    lo, hi = 0, len(series) - 1
    if day < series[0][0]:
        return series[0][1]
    while lo < hi:
        mid = (lo + hi + 1) // 2
        if series[mid][0] <= day:
            lo = mid
        else:
            hi = mid - 1
    return series[lo][1]


def comp_km(title, text):
    """Odometer in km from a Bring a Trailer title ('40k-Mile ...') or summary ('... now shows 62k miles')."""
    if re.search(r"\bTMU\b|true mileage (is )?unknown", title + " " + text, re.I):
        return None
    m = re.search(r"\b(\d{1,3}(?:,\d{3})*|\d+(?:\.\d)?)(k)?-(Mile|Kilometer|km)\b", title, re.I)
    if not m:
        m = re.search(r"\b(?:shows|showing|indicates|reads|displays|registers|reflects|has|with)\s+(?:just\s+|only\s+|"
                      r"approximately\s+|roughly\s+|about\s+|under\s+|fewer than\s+|less than\s+|over\s+|nearly\s+)?"
                      r"(\d{1,3}(?:,\d{3})+|\d+(?:\.\d)?)(k)?\s*(miles|kilometers|km)\b", text, re.I)
    if not m:
        return None
    v = float(m.group(1).replace(",", "")) * (1000 if m.group(2) else 1)
    if m.group(3).lower().startswith("mile"):
        v *= 1.609
    return int(round(v, -2)) if 100 <= v <= 900000 else None


def comp_from_item(it, family, cfg, fx):
    """One auction result -> comps row, or None when it is not a comparable car."""
    title = unescape(re.sub(r"<[^>]+>", " ", str(it.get("title") or ""))).strip()
    text = unescape(re.sub(r"<[^>]+>", " ", str(it.get("excerpt") or "")))
    ym = re.search(r"\b(19[5-9]\d|20[0-3]\d)\b", title)
    if not ym or not re.search(cfg["match"], title, re.I):
        return None
    year = int(ym.group(1))
    y0, y1 = cfg["years"]
    if not (y0 <= year <= y1) or COMP_SKIP.search(title):
        return None
    sold_text = str(it.get("sold_text") or "")
    if not sold_text.lower().startswith("sold for"):
        return None                                     # "Bid to": reserve not met, no sale
    price = cc.to_int(it.get("current_bid"))
    cur = str(it.get("currency") or "").upper() or \
        (re.search(r"\b(USD|CAD|EUR|GBP|AUD|CHF|JPY)\b", sold_text) or [None, "USD"])[1]
    ts = it.get("sold_text_timestamp") or it.get("timestamp_end")
    if not price or not ts or cur not in ("USD", "CAD"):
        return None
    sold = dt.datetime.fromtimestamp(int(ts), dt.timezone.utc).date().isoformat()
    rate = 1.0 if cur == "CAD" else fx_on(fx, sold)
    if rate is None:
        return None
    if re.search(r"\b[456]-Speed\b", title) or cfg.get("all_manual"):
        trans = "m"
    elif COMP_AUTO.search(title + " " + text[:400]):
        trans = "a"
    elif COMP_MANUAL.search(text[:400]) or cfg.get("all_manual"):
        trans = "m"
    else:
        trans = "u"
    tl = title.lower()
    body = ("conv" if re.search(r"convertible|cabrio|roadster", tl) else "wagon" if re.search(r"wagon|touring", tl)
            else "sedan" if "sedan" in tl else "coupe" if "coupe" in tl else "")
    if not body:
        body = next((b for rx, b in cfg.get("body_by_title", []) if re.search(rx, title, re.I)), cfg.get("body", ""))
    return {"id": str(it.get("id") or it.get("url")), "family": family, "title": title[:110], "year": year, "body": body,
            "km": comp_km(title, text) or "", "trans": trans, "price": price, "cur": cur,
            "cad": int(round(price * rate, -2)), "sold": sold, "url": str(it.get("url") or "")}


def update_comps(sess, stats):
    """Read new Bring a Trailer results for every car with 'comps' in the config. Returns all stored comps."""
    path = os.path.join(cc.DATA_DIR, COMPS_FILE)
    comps = {r["id"]: r for r in load_csv_rows(path, COMP_COLS)}
    state_path = os.path.join(cc.DATA_DIR, COMPS_STATE)
    try:
        with open(state_path, encoding="utf-8") as f:
            state = json.load(f)
    except (OSError, ValueError):
        state = {}
    if state.get("_version") != COMPS_VERSION:          # new reading rules: read every result again
        state, comps = {"_version": COMPS_VERSION}, {}
    km_samples = []
    cutoff = dt.datetime.now(dt.timezone.utc) - dt.timedelta(days=365 * COMPS_KEEP_YEARS)
    fx = update_fx(sess, (cutoff.date() - dt.timedelta(days=10)).isoformat())
    stats.setdefault("comps_new", 0)
    stats.setdefault("comps_pages", 0)
    if sess is not None and cc.COMPS:
        hdr = {"User-Agent": BROWSER_UA, "Accept": "application/json"}
        for family, cfg in cc.COMPS.items():
            for pid in cfg.get("bat", []):
                key = f"{family}:{pid}"
                newest = float(state.get(key, 0))
                stop_ts = max(cutoff.timestamp(), newest - 3 * 86400)   # small overlap: late results get updated
                top = newest
                for page in range(1, COMPS_MAX_PAGES + 1):
                    url = BAT_API.format(page=page, pid=pid)
                    wait = 1.5 - (time.time() - cc._last_request[0])
                    if wait > 0:
                        time.sleep(wait)
                    try:
                        r = sess.get(url, headers=hdr, timeout=30)
                        cc._last_request[0] = time.time()
                        items = r.json().get("items") or []
                    except Exception as e:
                        print(f"   sold prices: {family} page {page} not read ({str(e)[:60]})")
                        break
                    stats["comps_pages"] += 1
                    if not items:
                        break
                    oldest = None
                    for it in items:
                        ts = float(it.get("timestamp_end") or 0)
                        oldest = ts if oldest is None else min(oldest, ts)
                        top = max(top, ts)
                        if ts < stop_ts:
                            continue
                        row = comp_from_item(it, family, cfg, fx)
                        if row and not row["km"] and len(km_samples) < 15:
                            km_samples.append(f'{row["title"][:60]} | {unescape(str(it.get("excerpt") or ""))[:260]}')
                        if row:
                            if row["id"] not in comps:
                                stats["comps_new"] += 1
                            comps[row["id"]] = row
                    if oldest is not None and oldest < stop_ts:
                        break
                state[key] = top
        with open(state_path, "w", encoding="utf-8") as f:
            json.dump(state, f, indent=1)
        for s in km_samples:
            print("   km not found:", s)
    keep_from = cutoff.date().isoformat()
    rows = sorted((r for r in comps.values() if r["sold"] >= keep_from and r["family"] in cc.COMPS),
                  key=lambda r: (r["family"], r["sold"]), reverse=True)
    save_csv_rows(path, COMP_COLS, rows)
    stats["comps_total"] = len(rows)
    return rows


def _i(v):
    return int(float(v))


def _median(v):
    v = sorted(v)
    n = len(v)
    return None if not n else v[n // 2] if n % 2 else (v[n // 2 - 1] + v[n // 2]) / 2


def _quantile(v, q):
    v = sorted(v)
    if not v:
        return None
    i = (len(v) - 1) * q
    lo = int(i)
    return v[lo] + (v[min(lo + 1, len(v) - 1)] - v[lo]) * (i - lo)


def match_comps(car, comps, model, today):
    """Closest manual sales of the same car; each one moved to this car's km and year with the fair-price slopes.
    -> (estimate or None, [(comp, adjusted CAD)])"""
    fam_m = model.get(car["family"])
    bk, by, b_conv = (fam_m[1], fam_m[2], fam_m[4]) if fam_m else (0.0, 0.0, 0.0)
    try:
        year, km = int(car["year"]), int(car["km"] or 0)
    except ValueError:
        return None, []
    conv = car["body"] == "conv"
    pool = [c for c in comps if c["family"] == car["family"] and c["trans"] == "m" and (c["body"] == "conv") == conv
            and abs(_i(c["year"]) - year) <= 3]
    if not conv and sum(1 for c in pool if c["body"] == car["body"]) >= 3:
        pool = [c for c in pool if c["body"] == car["body"]]
    recent = [c for c in pool if (today - cc.d(c["sold"])).days <= 730]
    if len(recent) >= 4:
        pool = recent

    def dist(c):
        months = (today - cc.d(c["sold"])).days / 30.4
        dk = abs(_i(c["km"]) - km) / 40000 if c["km"] and km else 1.5
        return abs(_i(c["year"]) - year) + dk + months / 24

    best = sorted(pool, key=dist)[:6]
    out = []
    for c in best:
        shift = (by * (year - _i(c["year"])) + (bk * (km - _i(c["km"])) / 1e4 if c["km"] and km else 0.0)
                 + b_conv * (conv - (c["body"] == "conv")))
        adj = _i(c["cad"]) * math.exp(max(-0.4, min(0.4, shift)))      # at most -33% / +50%: no wild extrapolation
        out.append((c, int(round(adj, -2))))
    est = _median([a for _, a in out]) if len(out) >= 3 else None
    return (int(round(est, -2)) if est else None), out


def sold_bands(comps, today):
    """Middle half of manual sales in the last 2 years, per family and convertible / not."""
    groups = {}
    for c in comps:
        if c["trans"] == "m" and (today - cc.d(c["sold"])).days <= 730:
            groups.setdefault(f'{c["family"]}|{"conv" if c["body"] == "conv" else "fixed"}', []).append(_i(c["cad"]))
    return {k: {"n": len(v), "p25": int(round(_quantile(v, .25), -2)), "med": int(round(_median(v), -2)),
                "p75": int(round(_quantile(v, .75), -2))} for k, v in groups.items() if len(v) >= 3}


def sold_history(comps):
    """Sold prices over time per generation (Bring a Trailer, in CAD): [half-year, median, p25, p75, sales, manual share]
    for halves with at least 3 sales, oldest first."""
    groups = {}
    for c in comps:
        sd = cc.d(c["sold"])
        if not sd or not _i(c["cad"]):
            continue
        groups.setdefault(c["family"], {}).setdefault(f"{sd.year}-H{1 if sd.month <= 6 else 2}", []).append(c)
    out = {}
    for fam, halves in groups.items():
        rows = []
        for h in sorted(halves):
            v = [_i(c["cad"]) for c in halves[h]]
            if len(v) >= 3:
                rows.append([h, int(round(_median(v), -2)), int(round(_quantile(v, .25), -2)), int(round(_quantile(v, .75), -2)),
                             len(v), round(sum(c["trans"] == "m" for c in halves[h]) / len(v), 2)])
        if len(rows) >= 2:
            out[fam] = rows
    return out


__all__ = ["BAT_API", "BROWSER_UA", "COMPS_FILE", "COMPS_KEEP_YEARS", "COMPS_MAX_PAGES", "COMPS_STATE", "COMPS_VERSION", "COMP_AUTO", "COMP_COLS", "COMP_MANUAL", "COMP_SKIP", "FX_API", "FX_FILE", "_i", "_median", "_quantile", "comp_from_item", "comp_km", "fx_on", "load_csv_rows", "match_comps", "save_csv_rows", "sold_bands", "sold_history", "update_comps", "update_fx"]
