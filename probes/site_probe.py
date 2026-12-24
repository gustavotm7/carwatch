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


def chaves():
    src, s = "CNM", requests.Session()
    page(src, s, "cnm_ad", "https://www.chavesnamao.com.br/carro/pr-curitiba/chevrolet-opala-2.5-comodoro-sl-e-8v-4p-1989-mecanico-azul-RS58900/id-9298696/")
    page(src, s, "cnm_gone", "https://www.chavesnamao.com.br/carro/pr-curitiba/chevrolet-opala-2.5-comodoro-sl-e-8v-4p-1989-mecanico-azul-RS58900/id-5298696/")


def socarrao():
    src, s = "SOCARRAO", requests.Session()
    t = page(src, s, "soc_search", "https://www.socarrao.com.br/chevrolet/chevette")
    ads = sorted(set(re.findall(r"https://www\.socarrao\.com\.br(/[a-z]{2}/[a-z0-9-]+/[a-z0-9-]+/[a-z0-9-]+/\d+)", t)))
    say(src, len(ads), ads[:3])
    page(src, s, "soc_ad", "https://www.socarrao.com.br" + ads[0])
    page(src, s, "soc_gone", "https://www.socarrao.com.br" + re.sub(r"\d+$", "2729299", ads[0]))


def usados():
    src, s = "USADOSBR", requests.Session()
    base = "https://www.usadosbr.com/carros-e-utilitarios/"
    page(src, s, "usa_ad", base + "ford/maverick/5-0-gt/1974-azul-campo-grande-mato-grosso-do-sul-3")
    page(src, s, "usa_gone", base + "ford/maverick/5-0-gt/1974-azul-campo-grande-mato-grosso-do-sul-999")


def craigslist():
    src, s = "CRAIGSLIST", requests.Session()
    cc.load_config(os.path.join(ROOT, "cars_config.json"))
    rows = [r for r in csv.DictReader(open(sorted(glob.glob(os.path.join(ROOT, "data", "car_listings_*.csv")))[-1], encoding="utf-8-sig")) if r["status"] == "active"]
    n = collections.Counter()
    for area, city in ((16, "vancouver"), (25, "toronto"), (77, "calgary"), (49, "montreal"), (78, "edmonton"), (76, "ottawa"), (174, "victoria")):
        r = s.get(f"https://sapi.craigslist.org/web/v8/postings/search/full?batch={area}-0-360-0-0&cc=CA&lang=en&searchPath=cta&auto_transmission=1", headers=HEAD, timeout=60)
        time.sleep(2)
        if r.status_code != 200:
            say(src, city, "HTTP", r.status_code, r.text[:200])
            break
        d = r.json()["data"]
        say(src, city, "total", d.get("totalResultCount"), "items", len(d.get("items", [])), "keys", sorted(d), "areaId", d.get("location"))
        if city == "vancouver":
            dump(src, "cl_vancouver", {k: (v[:40] if k == "items" else v) for k, v in d.items() if k not in ("filterButtons", "filters", "humanReadableParams")})
        for it in d.get("items", []):
            texts = [x for x in it if isinstance(x, str) and len(x) > 8 and "~" not in x]
            title = texts[-1] if texts else ""
            m = re.search(r"\b(19[6-9]\d|20[0-2]\d)\b", title)
            fam = tracked(title, int(m[1])) if m else None
            if fam:
                n[(city, fam)] += 1
                if n.total() <= 25:
                    say(src, "  ", city, fam, title[:90])
    say(src, "tracked", n.total(), dict(n), "| CarWatch Canada has", len(rows))


def guard(fn):
    try:
        fn()
    except Exception as e:  # noqa: BLE001
        say(fn.__name__.upper(), "STOPPED", type(e).__name__, str(e)[:200])


ts = [threading.Thread(target=guard, args=(f,)) for f in (chaves, usados, socarrao, craigslist)]
[t.start() for t in ts]
[t.join() for t in ts]
for k, lines in LOG.items():
    print("=====" + k)
    print("\n".join(lines))
print("=====END")
