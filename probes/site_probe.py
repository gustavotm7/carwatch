"""Questions to sites the development workspace can't reach, answered from GitHub's servers (the "probe" workflow, by
hand on the branch). Now: how many cars SoCarrao and UsadosBR
would add, and which Canadian sites answer.

Ads go through the collector's own rules (identify, the gearbox rule). Nothing is stored; the answers are in the log."""
import base64
import collections
import csv
import glob
import gzip
import json
import os
import re
import sys
import threading
import time
import unicodedata

import requests

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "collector"))
import car_collector as cc  # noqa: E402

cc.load_config(os.path.join(ROOT, "cars_config_br.json"))
HEAD = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) personal-car-watch/2.0", "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.7"}
have = [r for r in csv.DictReader(open(sorted(glob.glob(os.path.join(ROOT, "data_br", "car_listings_*.csv")))[-1], encoding="utf-8-sig"))
        if r["status"] == "active"]
own = collections.Counter(r["family"] for r in have)
LOG = collections.defaultdict(list)


def say(src, *a):
    LOG[src].append(" ".join(str(x) for x in a))


def dump(src, name, data):
    b = base64.b64encode(gzip.compress(json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode())).decode()
    for i in range(0, len(b), 6000):
        say(src, f"B64 {name} {b[i:i + 6000]}")


def get(s, url, pause=1.5):
    r = s.get(url, headers=HEAD, timeout=60)
    time.sleep(pause)
    if r.status_code in (401, 403, 429, 503):
        raise RuntimeError(f"HTTP {r.status_code} {url}")
    raw = gzip.decompress(r.content) if r.content[:2] == b"\x1f\x8b" else r.content
    return r, raw.decode("utf-8", "replace")


def tracked(title, year, body=""):
    ident = cc.identify(title, "", year, body)[1]
    return ident[0] if ident else None


def plain(x):
    return re.sub(r"[^a-z]", "", unicodedata.normalize("NFD", x.lower()))


def devalue(raw):
    """Nuxt's payload: a flat list whose items point at each other by position."""
    a, memo = json.loads(raw), {}

    def h(i):
        if not isinstance(i, int) or i < 0:
            return None
        if i in memo:
            return memo[i]
        v = a[i]
        if isinstance(v, dict):
            memo[i] = o = {}
            o.update({k: h(x) for k, x in v.items()})
        elif isinstance(v, list):
            if v and isinstance(v[0], str):
                return h(v[1]) if len(v) == 2 and isinstance(v[1], int) else None
            memo[i] = o = []
            o.extend(h(x) for x in v)
        else:
            memo[i] = v
        return memo[i]
    return h(0)


def is_known(fam, year, km):
    return any(r["family"] == fam and abs(int(r["year"]) - year) <= 1 and km and abs(int(r["km"]) - km) <= max(1, km * .002) for r in have)


FOUND = collections.defaultdict(list)          # site -> [family, year, km, price, town, address]


def report(src):
    ads = FOUND[src]
    new = [a for a in ads if not is_known(*a[:3])]
    n, k = collections.Counter(a[0] for a in ads), collections.Counter(a[0] for a in new)
    say(src, f"TRACKED {len(ads)}, NOT YET IN CARWATCH {len(new)}; without Civic/Yaris/Mini: {sum(a[0] not in cc.ALLOW_AUTO for a in ads)} and {sum(a[0] not in cc.ALLOW_AUTO for a in new)}")
    say(src, "family: (found, new, CarWatch has)", {f: (n[f], k[f], own[f]) for f in sorted(n, key=lambda f: -k[f])})


def socarrao():
    src, s = "SOCARRAO", requests.Session()
    paths = """bmw/m3 bmw/m5 bmw/330i bmw/325i bmw/328i bmw/135i bmw/m2 bmw/z3 bmw/z4 audi/tt nissan/350z nissan/370z honda/prelude honda/s2000 hyundai/genesis mazda/mx-5 mazda/rx-8
        porsche/boxster mitsubishi/lancer mitsubishi/3000gt subaru/impreza subaru/wrx toyota/supra ford/mustang ford/escort ford/maverick chevrolet/camaro chevrolet/corvette chevrolet/kadett
        chevrolet/omega chevrolet/opala chevrolet/chevette chevrolet/monza volkswagen/sp2 fiat/tempra fiat/marea fiat/500 fiat/bravo citroen/ds3 puma/gt dodge/dart dodge/charger mini/cooper
        volkswagen/golf fiat/punto""".split()
    for path in paths:
        got, total, page = 0, 1, 1
        while got < total and page <= (8 if path.split("/")[1] in ("golf", "punto") else 3):
            r, t = get(s, f"https://www.socarrao.com.br/{path}" + (f"?pagina={page}" if page > 1 else ""), 1)
            m = re.search(r'(?is)<script[^>]+id="__NUXT_DATA__"[^>]*>(.*?)</script>', t)
            hit = [v for v in ((devalue(m[1]) or {}).get("data") or {}).values() if isinstance(v, dict) and "results" in v] if m and r.status_code == 200 else []
            res = (hit[0].get("results") or []) if hit else []
            total = (hit[0].get("total") or 0) if hit else 0
            if page == 1:
                say(src, path, r.status_code, total)
            if not res:
                break
            got += len(res)
            page += 1
            for x in res:
                gear, ver = (x.get("transmission") or {}).get("name") or "", (x.get("version") or {}).get("name") or ""
                title = f'{x["modelYear"]} {x["brand"]["name"]} {x["model"]["name"]} {ver}'
                fam = tracked(title, x["modelYear"], (x.get("bodywork") or {}).get("name") or "")
                if fam and (not cc.is_auto_gear(gear) or fam in cc.ALLOW_AUTO):
                    FOUND[src].append([fam, x["modelYear"], x.get("km") or 0, (x.get("priceInfo") or {}).get("price"), x["location"]["city"]["name"], f'{x["id"]} {title} {gear}'])
    report(src)


def usados():
    src, s, urls = "USADOSBR", requests.Session(), []
    for i in (1, 2, 3):
        r, t = get(s, f"https://images.usadosbr.com/media/xml/sitemap-anuncios-{i}.xml")
        for u in re.findall(r"<loc>\s*(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?\s*</loc>", t):
            p = u.split(".com/")[1].split("/")
            m = re.match(r"(\d{4})-", p[4]) if p[0] == "carros-e-utilitarios" and len(p) >= 5 else None
            fam = tracked(f"{m[1]} {p[1]} {p[2]} {p[3]}".replace("-", " "), int(m[1]), p[3].replace("-", " ")) if m else None
            if fam and fam not in ("FB", "FA5", "YARIS_S") and not cc.is_auto_gear(p[3].replace("-", " ")):
                urls.append(u)
    say(src, "rare ads to open", len(urls))
    gone = kept = 0
    for u in urls[:230]:
        r, t = get(s, u, .7)
        m = re.search(r'(?is)<script[^>]+id="__NEXT_DATA__"[^>]*>(.*?)</script>', t)
        v = ((json.loads(m[1])["props"]["pageProps"].get("details") or {}).get("vehicle") or {}) if m and r.status_code == 200 else {}
        if not v or v.get("status") != "active":
            gone += 1
            continue
        kept += 1
        title = f'{v["yearMod"]} {v["version"]["model"]["brand"]["name"]} {v["version"]["model"]["name"]} {v["version"]["name"]}'
        fam = tracked(title, v["yearMod"], (v.get("style") or {}).get("name") or "")
        gear = (v.get("shifter") or {}).get("name") or ""
        if fam and (not cc.is_auto_gear(gear) or fam in cc.ALLOW_AUTO):
            FOUND[src].append([fam, v["yearMod"], v.get("km") or 0, v.get("value"), v["advertiser"]["city"]["name"], u.split("utilitarios/")[1] + " " + gear])
    say(src, "still for sale", kept, "gone", gone)
    report(src)


def canada():
    src, s = "CANADA", requests.Session()
    for urls in (["https://sapi.craigslist.org/web/v8/postings/search/full?batch=25-0-360-0-0&cc=CA&lang=en&searchPath=cta&query=miata"],
                 ["https://www.usedvictoria.com/robots.txt", "https://www.usedvictoria.com/cars"], ["https://classifieds.castanet.net/robots.txt", "https://classifieds.castanet.net/cat/vehicles/cars/"],
                 ["https://www.lespac.com/robots.txt", "https://www.lespac.com/quebec/vehicules-autos_b111g27325k1R2.jsa"], ["https://www.carfax.ca/robots.txt", "https://www.carfax.ca/used-cars"],
                 ["https://www.clutch.ca/robots.txt", "https://www.clutch.ca/cars"], ["https://www.ebay.ca/robots.txt", "https://www.ebay.ca/b/Cars-Trucks/6001"],
                 ["https://classiccars.com/robots.txt", "https://classiccars.com/listings/find/all-years/mazda/miata?country=canada"], ["https://www.hemmings.com/robots.txt"],
                 ["https://carsandbids.com/robots.txt", "https://carsandbids.com/sitemap.xml"], ["https://www.autohebdo.net/robots.txt"]):
        for u in urls:
            try:
                r = s.get(u, headers={**HEAD, "Accept-Language": "en-CA,en;q=0.9"}, timeout=30)
            except requests.RequestException as e:
                say(src, u, type(e).__name__)
                break
            title = re.search(r"<title[^>]*>(.*?)</title>", r.text, re.S)
            body = re.sub(r"\s+", " ", r.text[:1200 if "sapi" in u else 160]) if "robots" not in u else " | ".join(x.strip() for x in r.text.splitlines() if re.match(r"(?i)sitemap|allow: /[.a]", x))[:500]
            say(src, r.status_code, len(r.content), u, r.headers.get("server"), title[1].strip()[:80] if title else "", "| prices", len(re.findall(r"\$\s?\d{1,3},\d{3}", r.text)), "|", body)
            if r.status_code in (401, 403, 406, 429, 503):
                break
            time.sleep(1.5)


def guard(fn):
    try:
        fn()
    except Exception as e:  # noqa: BLE001
        say(fn.__name__.upper(), "STOPPED", type(e).__name__, str(e)[:200])


ts = [threading.Thread(target=guard, args=(f,)) for f in (usados, socarrao, canada)]
[t.start() for t in ts]
[t.join() for t in ts]
cnm_new = [a for src in FOUND for a in FOUND[src] if not is_known(*a[:3])]
seen, both = set(), 0
for a in cnm_new:
    k = (a[0], a[1], a[2])
    both += k in seen
    seen.add(k)
say("TOGETHER", "cars CarWatch doesn't have:", len(seen), "| on both sites:", both, "| without Civic/Yaris/Mini:", sum(k[0] not in cc.ALLOW_AUTO for k in seen))
dump("TOGETHER", "found", dict(FOUND))
for k, lines in LOG.items():
    print("=====" + k)
    print("\n".join(lines))
print("=====END")
