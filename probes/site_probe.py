"""Questions to sites the development workspace can't reach, answered from GitHub's servers (the "probe" workflow, by
hand on the branch). Now: Webmotors' published ad index, and the data in UsadosBR's and SoCarrao's search pages.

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


def webmotors():
    src, s = "WEBMOTORS", requests.Session()
    makes = {plain(m.get("make") or m["brand"]) for m in cc.MODELS} | {plain(m["brand"]) for m in cc.MODELS}
    _, idx = get(s, "https://www.webmotors.com.br/sitemap/v2/sitemaps-DA-index.xml")
    files = [f for f in re.findall(r"<loc>(.*?)</loc>", idx)          # only files the index lists: a missing one answers 403
             if plain(requests.utils.unquote(f.split("DA-index-")[1].split(".xml")[0])) in makes]
    ads, days, n = [], collections.Counter(), 0
    for f in files:
        r, t = get(s, f, .4)
        if "BMW" in f or "HONDA" in f:
            say(src, f.split("/")[-1], "written", r.headers.get("Last-Modified"))
        for u, day in re.findall(r"<loc>(.*?)</loc>\s*<lastmod>(.*?)</lastmod>", t):
            n += 1
            days[day] += 1
            p = requests.utils.unquote(u.split("/comprar/")[1]).split("/")
            m = re.match(r"(?:\d{4}-)?(\d{4})$", p[-2]) if len(p) >= 5 else None
            if not m:
                continue
            year, ver = int(m[1]), " ".join(p[2:-2]).replace("-", " ")
            fam = tracked(f"{year} {p[0]} {p[1]} {ver}".replace("-", " "), year, ver)
            if fam:
                ads.append([fam, year, day, "/".join(p), int(bool(cc.is_auto_gear(ver) or re.search(r"tronic|dkg|powershift", ver)))])
    say(src, "brand files", len(files), "| ads", n, "| newest days", sorted(days.items())[-8:])
    man = [a for a in ads if not a[4] or a[0] in cc.ALLOW_AUTO]
    c = collections.Counter(a[0] for a in man)
    say(src, f"TRACKED {len(man)} (automatics left out: {len(ads) - len(man)}); 'manual' in the address: {sum('manual' in a[3] for a in man)}")
    say(src, "family: (on Webmotors, CarWatch has)", {f: (k, own[f]) for f, k in c.most_common()})
    say(src, "without Civic/Yaris/Mini:", sum(k for f, k in c.items() if f not in cc.ALLOW_AUTO), "vs CarWatch", sum(k for f, k in own.items() if f not in cc.ALLOW_AUTO))
    say(src, "tracked by day", sorted(collections.Counter(a[2] for a in man).items())[-10:])
    dump(src, "webmotors", man)


def usados():
    src, s = "USADOSBR", requests.Session()
    for path in ("carros/chevrolet/opala", "carros/honda/civic", "carros/honda/civic?page=2", "carros-e-utilitarios/chevrolet/opala"):
        r, t = get(s, "https://www.usadosbr.com/" + path)
        m = re.search(r'(?is)<script[^>]+id="__NEXT_DATA__"[^>]*>(.*?)</script>', t)
        d = json.loads(m[1])["props"]["pageProps"] if m else {}
        title = re.search(r"<title[^>]*>(.*?)</title>", t, re.S)
        say(src, r.status_code, path, r.url, title and title[1], {k: (type(v).__name__, len(v) if hasattr(v, "__len__") else v) for k, v in d.items()})
        dump(src, "usados_" + re.sub(r"\W+", "_", path), d)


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


def socarrao():
    src, s = "SOCARRAO", requests.Session()
    for path in ("chevrolet/opala", "honda/civic", "honda/civic?page=2", "honda/civic?pagina=2", "honda/civic/2"):
        r, t = get(s, "https://www.socarrao.com.br/" + path, 2)
        m = re.search(r'(?is)<script[^>]+id="__NUXT_DATA__"[^>]*>(.*?)</script>', t)
        d = devalue(m[1]) if m else {}
        hit = [v for v in ((d or {}).get("data") or {}).values() if isinstance(v, dict) and "results" in v]
        say(src, r.status_code, path, "lists", len(hit))
        for v in hit:
            res = v["results"] or []
            say(src, "  total", v.get("total"), "results", len(res), "ids", [x.get("id") for x in res[:4]], "filters", json.dumps(v.get("filters"), ensure_ascii=False)[:160])
            dump(src, "socarrao_" + re.sub(r"\W+", "_", path), res[:12])


def guard(fn):
    try:
        fn()
    except Exception as e:  # noqa: BLE001
        say(fn.__name__.upper(), "STOPPED", type(e).__name__, str(e)[:200])


ts = [threading.Thread(target=guard, args=(f,)) for f in (webmotors, usados, socarrao)]
[t.start() for t in ts]
[t.join() for t in ts]
for k, lines in LOG.items():
    print("=====" + k)
    print("\n".join(lines))
print("=====END")
