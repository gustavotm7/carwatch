"""FIPE reference prices (Brazil), from the public FIPE API.

Part of car_collector.py, split out to keep that file readable. It shares the collector's state as
cc.<name>, and car_collector.py star-imports it at its end, so import car_collector, not this file."""
from __future__ import annotations

import json
import os
import re
import time

import car_collector as cc

# --------------------------------------------------------------------------------------------
# FIPE (Brazil): the national reference price of each version and model year, from the public FIPE API
# (fipe.parallelum.com.br, its own copy of the FIPE table; free: 500 requests a day, 3 months of history).
# Cached in data_br/fipe_cache.json, so a month costs only the new prices.
# --------------------------------------------------------------------------------------------
FIPE_BASES = ["https://fipe.parallelum.com.br/api/v2", "https://fipe.api.br/api/v2"]


def fipe_get(sess, path, st):
    # Not tied to the run's time budget: a run that used its time on the ad sites (most Brazilian runs) still
    # updates FIPE, within its own request budget (a few minutes at most).
    if st["left"] <= 0:
        return None
    st["left"] -= 1
    time.sleep(0.2)
    for b in FIPE_BASES:
        try:
            r = sess.get(b + path, timeout=30, headers={"User-Agent": "CarWatch/1.0 (personal used-car price tracker)"})
        except Exception:
            continue
        cc.count_refusal(b + path, r)
        if r.status_code == 200:
            cc.FIPE_RUN["answered"] = cc.FIPE_RUN.get("answered", 0) + 1
            return r.json()
        if r.status_code in (402, 404):
            return None
    return None


def fipe_price(s):
    """'R$ 71.094,00' -> 71094"""
    s = re.sub(r"[^\d,]", "", s or "")
    return int(float(s.replace(",", "."))) if s else None


def fipe_key(family, version, auto, year, body=""):
    return f"{family}|{version or ''}|{'a' if auto else 'm'}|{year}" + ("|conv" if body == "conv" else "")


def fipe_candidates(cfg, models, version, auto, body=""):
    """FIPE models for a family, version, gearbox and body. Best first: the same body, then the shortest name
    (the base version: 'XL Sedan' before 'XL Live Sedan'). A convertible's FIPE entry never prices a closed car."""
    rx = re.compile(cfg["match"], re.I)
    arx = re.compile(cfg["auto"], re.I) if cfg.get("auto") else None     # brands that mark automatics their own way (330iA)
    out = []
    for m in models:
        n = m["name"]
        if not rx.search(n):
            continue
        if cfg.get("versions", True) and not re.search(r"(?<![A-Za-z])" + re.escape(version) + r"(?![A-Za-z])", n, re.I):
            continue
        aut = re.search(r"\bAut\b|\bCVT\b", n, re.I) or (arx and arx.search(n))
        mec = re.search(r"\bMec\b", n, re.I)
        if (auto and mec and not aut) or (not auto and aut and not mec):
            continue
        cab = re.search(r"Cabrio|Conv|Roadster", n, re.I)
        if cab and body != "conv":
            continue
        pen = (0 if cab else 1) if body == "conv" else \
              2 if (body == "sedan" and re.search(r"Coup|\b2p\b", n, re.I)) or (body == "coupe" and re.search(r"Sedan|Sed\.|\b4p\b", n, re.I)) else 0
        out.append((pen, len(n), m))
    return [m for _, _, m in sorted(out, key=lambda x: (x[0], x[1]))]


def load_fipe(path):
    try:
        with open(path, encoding="utf-8") as f:
            cc.FIPE = json.load(f)
    except (OSError, ValueError):
        cc.FIPE = {}


def update_fipe(sess, rows, path, budget=300):
    """Fetch what's missing for the versions and years on sale; at most `budget` requests a run."""
    load_fipe(path)
    cc.FIPE_RUN["tried"] = True
    st = {"left": budget}
    refs = fipe_get(sess, "/references", st)
    if not refs:
        print("FIPE: no answer")
        return
    cur, month = str(refs[0]["code"]), refs[0]["month"]
    if cc.FIPE.get("ref") != cur:                          # a new month: refresh the lists too
        cc.FIPE.update(ref=cur, month=month, models={}, years={})
    for k in ("prices", "map", "models", "years"):
        cc.FIPE.setdefault(k, {})
    targets = set()
    for r in rows:
        cfg = cc.FIPE_CFG.get(r["family"])
        if not cfg or r["status"] != "active" or not r["year"]:
            continue
        v = cc.version_of(r) if cfg.get("versions", True) else None
        if cfg.get("versions", True) and not v:
            continue
        targets.add((r["family"], v, r.get("trans") == "a", int(float(r["year"])), r.get("body") or ""))
    if not cc.FIPE.get("brands"):                          # an empty answer is asked again next run
        cc.FIPE["brands"] = {b["name"].split()[0].upper(): b["code"] for b in (fipe_get(sess, "/cars/brands", st) or [])}
    done = 0
    for fam, v, auto, year, body in sorted(targets, key=lambda x: (x[0], x[1] or "", x[2], x[3], x[4])):
        cfg = cc.FIPE_CFG[fam]
        bcode = cc.FIPE["brands"].get(cfg["brand"].upper())
        if not bcode:
            continue
        if cfg["brand"] not in cc.FIPE["models"]:
            ms = fipe_get(sess, f"/cars/brands/{bcode}/models", st)
            if ms is None:
                break
            cc.FIPE["models"][cfg["brand"]] = ms
        key = fipe_key(fam, v, auto, year, body)
        for m in fipe_candidates(cfg, cc.FIPE["models"][cfg["brand"]], v or "", auto, body):
            if m["code"] not in cc.FIPE["years"]:
                ys = fipe_get(sess, f"/cars/brands/{bcode}/models/{m['code']}/years", st)
                if ys is None:
                    break
                cc.FIPE["years"][m["code"]] = ys
            yc = next((y["code"] for y in cc.FIPE["years"][m["code"]] if str(y["code"]).startswith(f"{year}-")), None)
            if not yc:
                continue
            pk = f"{m['code']}|{yc}"
            pr = cc.FIPE["prices"].setdefault(pk, {"name": m["name"], "hist": {}})
            if pr.get("ref") != cur:
                if not pr.get("codeFipe"):
                    one = fipe_get(sess, f"/cars/brands/{bcode}/models/{m['code']}/years/{yc}", st)
                    if not one:
                        break
                    pr["codeFipe"] = one.get("codeFipe")
                    pr["hist"][cur] = [month, fipe_price(one.get("price"))]
                h = fipe_get(sess, f"/cars/{pr['codeFipe']}/years/{yc}/history", st) if pr.get("codeFipe") else None
                for x in (h or {}).get("priceHistory", []):
                    if fipe_price(x.get("price")):
                        pr["hist"][str(x["reference"])] = [x["month"], fipe_price(x["price"])]
                if pr["hist"].get(cur):
                    pr["ref"] = cur
                    done += 1
            if pr["hist"]:
                cc.FIPE["map"][key] = pk
            break
        if st["left"] <= 0:
            break
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(cc.FIPE, f, ensure_ascii=False, separators=(",", ":"))
    print(f"FIPE {month}: {done} prices updated, {len(cc.FIPE['map'])} versions matched, {budget - st['left']} requests")


def fipe_export(active):
    """For the app: the month, and each version/year on sale with its FIPE history [[month, price], ...] (oldest first)."""
    series = {}
    for r in active:
        _, key = fipe_of(r)
        if key and key not in series:
            pr = cc.FIPE["prices"][cc.FIPE["map"][key]]
            series[key] = {"name": pr["name"], "hist": [pr["hist"][k] for k in sorted(pr["hist"], key=int)]}
    return {"month": cc.FIPE.get("month"), "series": series}


def fipe_of(r):
    """(latest FIPE price, map key) for a listing, or (None, None)."""
    cfg = cc.FIPE_CFG.get(r.get("family"))
    if not cfg or not cc.FIPE.get("map") or not r.get("year"):
        return None, None
    v = cc.version_of(r) if cfg.get("versions", True) else None
    key = fipe_key(r["family"], v, r.get("trans") == "a", int(float(r["year"])), r.get("body") or "")
    pk = cc.FIPE["map"].get(key)
    pr = cc.FIPE.get("prices", {}).get(pk) if pk else None
    if not pr or not pr.get("hist"):
        return None, None
    last = pr["hist"][max(pr["hist"], key=int)]
    return last[1], key


__all__ = ["FIPE_BASES", "fipe_candidates", "fipe_export", "fipe_get", "fipe_key", "fipe_of", "fipe_price", "load_fipe", "update_fipe"]
