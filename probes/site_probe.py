"""Questions to sites the development workspace can't reach, answered from GitHub's servers (the "probe" workflow, by
hand on the branch). Now: sample pages to write the readers
from, and what Craigslist has in Canada.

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


def slim(t):
    t = re.sub(r"(?is)<(style|svg|noscript)[^>]*>.*?</\1>", "", t)
    return re.sub(r"(?is)<script(?![^>]*(?:ld\+json|__NUXT_DATA__|__NEXT_DATA__))[^>]*>.*?</script>", lambda m: m[0] if "self.__next_f" in m[0] else "", t)


def page(src, s, name, url, pause=1.5):
    r = s.get(url, headers=HEAD, timeout=60)
    time.sleep(pause)
    t = slim(r.text)
    title = re.search(r"<title[^>]*>(.*?)</title>", r.text, re.S)
    say(src, r.status_code, name, url, "->" if r.url != url else "", r.url if r.url != url else "", len(r.text), len(t), title[1].strip()[:90] if title else "")
    dump(src, name, {"url": url, "final": r.url, "status": r.status_code, "html": t})
    return r.text


def craigslist():
    src, s = "CRAIGSLIST", requests.Session()
    r = s.get("https://reference.craigslist.org/Areas", headers=HEAD, timeout=60)
    say(src, "areas", r.status_code, len(r.content))
    ca = [a for a in (r.json() if r.ok else []) if a.get("Country") == "CA"]
    say(src, len(ca), [(a.get("AreaID"), a.get("Hostname"), a.get("Region")) for a in ca])
    q = "https://sapi.craigslist.org/web/v8/postings/search/full?batch=16-0-360-0-0&cc=CA&lang=en&searchPath=cta&auto_transmission=1"
    d = s.get(q, headers=HEAD, timeout=60).json()["data"]
    it = next(x for x in d["items"] if "S2000" in x[-1] or "Miata" in x[-1] or "Mazda" in x[-1])
    slug = next(x[1] for x in it if isinstance(x, list) and x[0] == 6)
    tok = next(x[1] for x in it if isinstance(x, list) and x[0] == 13)
    pid = d["decode"]["minPostingId"] + it[0]
    say(src, it[-1], pid, slug, tok)
    for name, u in (("cl_ad", f"https://www.craigslist.org/view/d/{slug}/{tok}"), ("cl_ad_old", f"https://vancouver.craigslist.org/van/cto/d/{slug}/{pid}.html"),
                    ("cl_gone", f"https://www.craigslist.org/view/d/{slug}/{tok[:-3]}abc")):
        page(src, s, name, u)
    img = next(x[1] for x in it if isinstance(x, list) and x[0] == 4).split(":")[-1]
    r = s.get(f"https://images.craigslist.org/{img}_600x450.jpg", headers=HEAD, timeout=30)
    say(src, "photo", r.status_code, r.headers.get("content-type"), len(r.content))


def socarrao():
    src, s = "SOCARRAO", requests.Session()
    r, t = get(s, "https://www.socarrao.com.br/sc-sitemap-prod/sitemap-index.xml")
    say(src, re.findall(r"<loc>(.*?)</loc>", t)[:12])
    r, t = get(s, "https://www.socarrao.com.br/sc-sitemap-prod/sitemap-carros/sitemap-modelos.xml")
    say(src, sorted({"/".join(u.split("/")[3:]) for u in re.findall(r"<loc>(.*?)</loc>", t)
                     if re.search(r"/(bmw|mini|puma|dodge|nissan|mazda|subaru|audi|porsche|honda|hyundai|mitsubishi|citroen|volkswagen|fiat|chevrolet|ford|renault|peugeot|toyota)/", u)})[:900])


def guard(fn):
    try:
        fn()
    except Exception as e:  # noqa: BLE001
        say(fn.__name__.upper(), "STOPPED", type(e).__name__, str(e)[:200])


ts = [threading.Thread(target=guard, args=(f,)) for f in (socarrao, craigslist)]
[t.start() for t in ts]
[t.join() for t in ts]
for k, lines in LOG.items():
    print("=====" + k)
    print("\n".join(lines))
print("=====END")
