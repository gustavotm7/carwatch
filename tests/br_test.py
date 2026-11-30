"""One-off: is the FIPE API up (and its model names for more brands), what are Autotrader's manual Eclipses,
and can Cars & Bids results be read politely?"""
import json, os, re, sys, time, requests
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "collector"))
import car_collector as cc
here = os.path.dirname(__file__)
out = {}
s = requests.Session(); s.headers.update({"User-Agent": "CarWatch/1.0 (personal used-car price tracker)"})

# 1. FIPE
F = {}
for base in cc.FIPE_BASES:
    try:
        r = s.get(base + "/references", timeout=30)
        F[base] = [r.status_code, r.text[:200]]
    except Exception as e:
        F[base] = ["error", str(e)[:200]]
out["fipe_refs"] = F
base = cc.FIPE_BASES[0]
try:
    brands = s.get(base + "/cars/brands", timeout=30).json()
    out["fipe_brands"] = [b["name"] for b in brands]
    want = ["VW", "GM", "Fiat", "Ford", "Renault", "Citro", "Peugeot", "Audi", "Subaru", "Honda", "Mitsubishi", "Toyota"]
    models = {}
    for b in brands:
        if any(b["name"].upper().startswith(w.upper()) for w in want):
            time.sleep(0.3)
            ms = s.get(f"{base}/cars/brands/{b['code']}/models", timeout=30).json()
            models[b["name"]] = [m["name"] for m in ms]
    out["fipe_models"] = models
    # sample years for one old model to see how far back FIPE goes
    gm = next(b for b in brands if b["name"].upper().startswith("GM"))
    ms = s.get(f"{base}/cars/brands/{gm['code']}/models", timeout=30).json()
    mon = [m for m in ms if m["name"].upper().startswith(("MONZA", "OPALA", "CHEVETTE"))][:4]
    out["fipe_old_years"] = {m["name"]: s.get(f"{base}/cars/brands/{gm['code']}/models/{m['code']}/years", timeout=30).json() for m in mon}
except Exception as e:
    out["fipe_error"] = str(e)[:300]

# 2. Autotrader Eclipse
s2 = requests.Session(); s2.headers.update({"User-Agent": cc.UA, "Accept-Language": "en-CA,en;q=0.8"})
cc.load_config(os.path.join(here, "..", "cars_config.json"))
try:
    r = s2.get("https://www.autotrader.ca/cars/mitsubishi/eclipse/tr_manual", timeout=30)
    ids = [m.group(1) for m in cc.LINK_RE["autotrader"].finditer(r.text)]
    out["eclipse"] = {"status": r.status_code, "n": len(ids), "links": sorted(set(ids))[:25]}
except Exception as e:
    out["eclipse"] = str(e)[:200]

# 3. Cars & Bids
C = {}
for u in ["https://carsandbids.com/robots.txt", "https://carsandbids.com/past-auctions/?q=s2000",
          "https://carsandbids.com/search?q=s2000"]:
    try:
        r = s2.get(u, timeout=30)
        C[u] = [r.status_code, r.headers.get("server"), r.headers.get("cf-mitigated"), r.text[:1500]]
    except Exception as e:
        C[u] = ["error", str(e)[:200]]
    time.sleep(2)
out["carsandbids"] = C
json.dump(out, open(os.path.join(here, "br_results.json"), "w"), indent=1, ensure_ascii=False, default=str)
