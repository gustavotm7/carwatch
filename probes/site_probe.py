"""How many of the tracked Brazilian cars would each new source add? Run by hand with the "probe" workflow.

Every ad goes through the collector's own rules (identify, the gearbox rule), then is looked up among the cars already
collected: same family and year, same km. Nothing is stored; the numbers are in the run's log."""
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
from email.utils import parsedate_to_datetime

import requests

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "collector"))
import car_collector as cc  # noqa: E402

cc.load_config(os.path.join(ROOT, "cars_config_br.json"))
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) personal-car-watch/2.0"
HEAD = {"User-Agent": UA, "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.7"}
have = [r for r in csv.DictReader(open(sorted(glob.glob(os.path.join(ROOT, "data_br", "car_listings_*.csv")))[-1], encoding="utf-8-sig"))
        if r["status"] == "active"]
LOG, LOCK = collections.defaultdict(list), threading.Lock()


def say(src, *a):
    LOG[src].append(" ".join(str(x) for x in a))


def dump(src, name, data):
    b = base64.b64encode(gzip.compress(json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode())).decode()
    for i in range(0, len(b), 6000):
        say(src, f"B64 {name} {b[i:i + 6000]}")


def get(src, s, url, pause=1.2):
    r = s.get(url, headers=HEAD, timeout=60)
    time.sleep(pause)
    raw = gzip.decompress(r.content) if r.content[:2] == b"\x1f\x8b" else r.content
    if r.status_code != 200:
        say(src, "HTTP", r.status_code, url)
        if r.status_code in (401, 403, 429, 503):
            raise RuntimeError("refused")
    return r, raw.decode("utf-8", "replace")


def tracked(title, year, body=""):
    key, ident, _ = cc.identify(title, "", year, body)
    return ident[0] if ident else None


def known(fam, year, km, price=None):
    return [r for r in have if r["family"] == fam and abs(int(r["year"]) - year) <= 1 and km and abs(int(r["km"]) - km) <= max(1, km * .002)]


def report(src, ads):
    """ads: dicts with fam, year, km, price, auto"""
    man = [a for a in ads if not a["auto"] or a["fam"] in cc.ALLOW_AUTO]
    new = [a for a in man if not known(a["fam"], a["year"], a["km"])]
    n, k = collections.Counter(a["fam"] for a in man), collections.Counter(a["fam"] for a in new)
    own = collections.Counter(r["family"] for r in have)
    say(src, f"TRACKED {len(man)} (automatics left out: {len(ads) - len(man)}), NOT YET IN CARWATCH {len(new)}")
    say(src, "family: found / new / CarWatch has", {f: (n[f], k[f], own[f]) for f in sorted(n, key=lambda f: -k[f])})


def chaves():
    src, s, out = "CNM", requests.Session(), {}
    M, A = "manual", "automático"
    Q = [("BMW", None, M, 0, 0), ("Audi", "TT", None, 0, 2010), ("Nissan", "350Z", None, 0, 0), ("Nissan", "370Z", None, 0, 0), ("Nissan", "300ZX", None, 0, 0),
         ("Nissan", "Skyline", None, 0, 0), ("Honda", "Civic", M, 1988, 2021), ("Honda", "Prelude", None, 0, 0), ("Honda", "S2000", None, 0, 0), ("Honda", "Integra", None, 0, 0),
         ("Toyota", "Yaris", M, 0, 0), ("Toyota", "Supra", None, 0, 2010), ("Toyota", "MR2", None, 0, 0), ("Toyota", "GT86", None, 0, 0), ("Hyundai", "Genesis", None, 0, 0),
         ("Mazda", None, None, 0, 0), ("Porsche", "Boxster", None, 0, 0), ("Mitsubishi", "Lancer", M, 0, 0), ("Mitsubishi", "3000GT", None, 0, 0), ("Subaru", None, M, 0, 0),
         ("Ford", "Mustang", None, 0, 0), ("Ford", "Escort", M, 1983, 1996), ("Ford", "Maverick", None, 0, 1980), ("Chevrolet", "Camaro", None, 0, 0),
         ("Chevrolet", "Corvette", None, 0, 0), ("Chevrolet", "Kadett", None, 0, 0), ("Chevrolet", "Vectra", None, 1993, 1997), ("Chevrolet", "Omega", None, 0, 1998),
         ("Chevrolet", "Opala", None, 0, 0), ("Chevrolet", "Chevette", None, 0, 0), ("Chevrolet", "Monza", None, 0, 0), ("Chevrolet", "Corsa", M, 1994, 1997),
         ("Volkswagen", "Gol", M, 1987, 2001), ("Volkswagen", "Golf", M, 1999, 2008), ("Volkswagen", "SP2", None, 0, 0), ("Fiat", "Uno", M, 1994, 1996), ("Fiat", "Tempra", None, 0, 0),
         ("Fiat", "Marea", None, 0, 0), ("Fiat", "Punto", M, 2009, 2017), ("Fiat", "500", M, 0, 0), ("Fiat", "Bravo", M, 0, 0), ("Renault", "Sandero", M, 2015, 2021),
         ("Citroën", "DS3", None, 0, 0), ("Peugeot", "208", M, 2015, 2019), ("Puma", None, None, 0, 0), ("Dodge", "Dart", None, 0, 0), ("Dodge", "Charger", None, 0, 0),
         ("Mini", "Cooper", None, 2011, 2013), ("Honda", "Civic", A, 2007, 2016), ("Toyota", "Yaris", A, 2018, 2024)]
    calls = 0
    for brand, model, gear, y0, y1 in Q:
        f = {"brand": brand} | ({"model": model} if model else {}) | ({"transmission": gear} if gear else {}) | ({"minYear": y0} if y0 else {}) | ({"maxYear": y1} if y1 else {})
        page, total = 1, 0
        while page <= (2 if gear == A else 20):
            r = s.post("https://www.chavesnamao.com.br/api/mcp", timeout=60, headers={**HEAD, "Accept": "application/json, text/event-stream", "MCP-Protocol-Version": "2025-06-18"},
                       json={"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "search_vehicle_listings", "arguments": {"filters": f, "page": page, "pageSize": 15}}})
            calls += 1
            if r.status_code != 200:
                say(src, "HTTP", r.status_code, f)
                return
            d = r.json().get("result", {})
            c = d.get("structuredContent") or json.loads((d.get("content") or [{}])[0].get("text") or "{}")
            for x in c.get("results", []):
                out[x["id"]] = x
            p = c.get("pagination") or {}
            total = p.get("totalResults")
            time.sleep(.8)
            if page >= (p.get("totalPages") or 0):
                break
            page += 1
        say(src, brand, model, gear, y0, y1, "->", total)
    ads = []
    for x in out.values():
        fam = tracked(f'{x.get("year")} {x.get("brand")} {x.get("model")} {x.get("version")} {x.get("title")}', x.get("year"), x.get("version") or "")
        if fam:
            ads.append({"fam": fam, "year": x["year"], "km": int(x.get("kmDriven") or 0), "price": int(x["priceBRL"]), "auto": "auto" in (x.get("transmission") or "").lower(), "id": x["id"]})
    say(src, "calls", calls, "ads read", len(out))
    report(src, ads)
    dump(src, "cnm", list(out.values()))


def webmotors():
    src, s = "WEBMOTORS", requests.Session()
    ads, days, newest = [], collections.Counter(), []
    for b in "ACURA AUDI BMW CHEVROLET CITROËN DATSUN DODGE FIAT FORD HONDA HYUNDAI INFINITI MAZDA MINI MITSUBISHI NISSAN PEUGEOT PONTIAC PORSCHE PUMA RENAULT SUBARU TOYOTA VOLKSWAGEN".split():
        r, t = get(src, s, f"https://www.webmotors.com.br/sitemap/v2/DA-index-{requests.utils.quote(b)}.xml.gz", .5)
        if r.status_code != 200:
            continue
        rows = re.findall(r"<loc>(.*?)</loc>\s*<lastmod>(.*?)</lastmod>", t)
        if b in ("BMW", "VOLKSWAGEN"):
            say(src, b, len(rows), "ads; file written", r.headers.get("Last-Modified"))
        for u, day in rows:
            days[day] += 1
            p = u.split("/comprar/")[1].split("/")
            if len(p) < 5 or not (m := re.match(r"(?:(\d{4})-)?(\d{4})$", p[-2])):
                continue
            year, ver = int(m[2]), requests.utils.unquote(" ".join(p[2:-2])).replace("-", " ")
            fam = tracked(f"{year} {p[0]} {p[1]} {ver}".replace("-", " "), year, ver)
            if fam:
                ads.append({"fam": fam, "year": year, "km": 0, "price": 0, "auto": bool(cc.is_auto_gear(ver)) or bool(re.search(r"automat|tronic|dkg|powershift", ver)),
                            "manual": "manual" in ver, "url": u, "day": day})
    say(src, "ads in these brands", sum(days.values()), "| newest days", sorted(days.items())[-6:])
    man = [a for a in ads if not a["auto"] or a["fam"] in cc.ALLOW_AUTO]
    own = collections.Counter(r["family"] for r in have)
    n = collections.Counter(a["fam"] for a in man)
    say(src, f"TRACKED {len(man)} (automatics left out: {len(ads) - len(man)}); manual written in the address: {sum(a['manual'] for a in man)}")
    say(src, "family: on Webmotors / CarWatch has", {f: (c, own[f]) for f, c in n.most_common()})
    say(src, "not Civic/Yaris/Mini:", sum(c for f, c in n.items() if f not in cc.ALLOW_AUTO), "vs", sum(c for f, c in own.items() if f not in cc.ALLOW_AUTO))
    dump(src, "webmotors", [[a["fam"], a["year"], a["day"], a["url"].split("/comprar/")[1], int(a["auto"])] for a in man])


def usados():
    src, s = "USADOSBR", requests.Session()
    ads, n = [], 0
    for i in (1, 2, 3):
        r, t = get(src, s, f"https://images.usadosbr.com/media/xml/sitemap-anuncios-{i}.xml")
        if i == 1:
            say(src, "file written", r.headers.get("Last-Modified"), "| sample", re.sub(r"\s+", " ", t[200:900]))
        for u in re.findall(r"<loc>\s*(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?\s*</loc>", t):
            n += 1
            p = u.split(".com/")[1].split("/")
            if p[0] != "carros-e-utilitarios" or len(p) < 5 or not (m := re.match(r"(\d{4})-", p[4])):
                continue
            ver = p[3].replace("-", " ")
            fam = tracked(f"{m[1]} {p[1]} {p[2]} {ver}".replace("-", " "), int(m[1]), ver)
            if fam:
                ads.append({"fam": fam, "year": int(m[1]), "auto": cc.is_auto_gear(ver), "url": u})
    own = collections.Counter(r["family"] for r in have)
    man = [a for a in ads if not a["auto"] or a["fam"] in cc.ALLOW_AUTO]
    c = collections.Counter(a["fam"] for a in man)
    say(src, "ads", n, "| TRACKED", len(man), {f: (k, own[f]) for f, k in c.most_common()})
    rare = [a for a in man if a["fam"] not in cc.ALLOW_AUTO][:3]
    for a in rare:
        r, t = get(src, s, a["url"])
        m = re.search(r'(?is)<script[^>]+id="__NEXT_DATA__"[^>]*>(.*?)</script>', t)
        d = json.loads(m[1])["props"]["pageProps"] if m else {}
        say(src, r.status_code, a["url"], list(d), json.dumps(d, ensure_ascii=False)[:2600])
    dump(src, "usadosbr", [[a["fam"], a["year"], a["url"].split("utilitarios/")[1], int(a["auto"])] for a in man])


def socarrao():
    src, s = "SOCARRAO", requests.Session()
    for path in ("chevrolet/opala", "honda/civic"):
        r, t = get(src, s, "https://www.socarrao.com.br/" + path, 2)
        title = re.search(r"<title[^>]*>(.*?)</title>", t, re.S)
        say(src, r.status_code, path, len(t), title and title[1].strip(), "| prices", len(re.findall(r"R\$\s?\d", t)), "| ld", collections.Counter(re.findall(r'"@type":\s*"(\w+)"', t)).most_common(8))
        m = re.search(r'(?is)<script[^>]+id="__NUXT_DATA__"[^>]*>(.*?)</script>', t)
        i = t.find("Opala") if "opala" in path else -1
        say(src, "NUXT", len(m[1]) if m else None, (m[1] if m else "")[:1500])
        links = sorted(set(re.findall(r'href="(/[^"]*\d{5,}[^"]*)"', t)))
        say(src, "ad links", len(links), links[:4])
        ld = re.findall(r'(?is)<script[^>]+ld\+json[^>]*>(.*?)</script>', t)
        say(src, "LD", max(ld, key=len)[:1500] if ld else None)


def craigslist():
    src, s = "CRAIGSLIST", requests.Session()
    r, t = get(src, s, "https://toronto.craigslist.org/search/cta?query=miata&purveyor=owner")
    say(src, r.url, len(t), sorted(set(re.findall(r'https://[a-z0-9.-]+/[^"\s<>]{0,60}', t)))[:25])
    r = s.get("https://sapi.craigslist.org/robots.txt", headers=HEAD, timeout=30)
    say(src, "sapi robots", r.status_code, r.text[:300])


def guard(fn):
    try:
        fn()
    except Exception as e:  # noqa: BLE001
        say(fn.__name__.upper(), "STOPPED", type(e).__name__, str(e)[:200])


ts = [threading.Thread(target=guard, args=(f,)) for f in (chaves, webmotors, usados, socarrao, craigslist)]
[t.start() for t in ts]
[t.join() for t in ts]
for k, lines in LOG.items():
    print("=====" + k)
    print("\n".join(lines))
print("=====END")
