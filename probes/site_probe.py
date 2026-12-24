"""What do these addresses answer from GitHub's servers? For sites the development workspace can't reach.

Run the "probe" workflow by hand on the branch (or push to carwatch-test). Each question is asked once, with the
collector's own User-Agent; a site is left at its first refusal. The answers are in the run's log."""
import collections
import gzip
import json
import re
import time
from concurrent.futures import ThreadPoolExecutor

import requests

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) personal-car-watch/2.0"
S = requests.Session()
S.headers.update({"User-Agent": UA, "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.7"})
gone = set()


def get(url, **kw):
    host = url.split("/")[2]
    if host in gone:
        return None
    try:
        r = S.get(url, timeout=60, **kw)
    except requests.RequestException as e:
        print("=====", url, type(e).__name__, str(e)[:160])
        return None
    raw = gzip.decompress(r.content) if r.content[:2] == b"\x1f\x8b" else r.content
    print("=====", r.status_code, len(raw), r.headers.get("content-type"), url, r.url if r.url != url else "")
    if r.status_code in (401, 403, 429, 503):
        gone.add(host)
        return None
    time.sleep(1.5)
    return raw.decode("utf-8", "replace")


def locs(t):
    return [x.replace("&amp;", "&") for x in re.findall(r"<loc>\s*(.*?)\s*</loc>", t or "")]


# 1. Chaves na Mao: its official MCP endpoint (robots.txt: Allow: /api/mcp)
def cnm(**filters):
    body = {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": "search_vehicle_listings",
            "arguments": {"filters": filters, "page": 1, "pageSize": 15}}}
    r = S.post("https://www.chavesnamao.com.br/api/mcp", json=body, timeout=60,
               headers={"Accept": "application/json, text/event-stream", "MCP-Protocol-Version": "2025-06-18"})
    d = r.json().get("result", {})
    c = d.get("structuredContent") or json.loads((d.get("content") or [{}])[0].get("text") or "{}")
    return r.status_code, c


for i, f in enumerate([dict(brand="Nissan", model="350Z"), dict(brand="Honda", model="Civic", transmission="manual", minYear=2006, maxYear=2015),
                       dict(brand="Volkswagen", model="Gol", maxYear=1996, transmission="manual"), dict(brand="BMW", model="M3"),
                       dict(brand="Chevrolet", model="Opala"), dict(brand="Mazda", model="MX-5")]):
    st, c = cnm(**f)
    print("=====CNM", st, f, c.get("pagination"), c.get("appliedFilters"), c.get("code"), c.get("message"))
    for x in c.get("results", [])[:3 if i else 15]:
        print("  ", json.dumps(x, ensure_ascii=False)[:700])
    time.sleep(1.5)

# 2. Webmotors: the sitemaps its robots.txt lists
idx = locs(get("https://www.webmotors.com.br/sitemap/v2/sitemaps-DA-index.xml"))
print(len(idx), idx[:5], idx[-3:])
if idx:
    t = get(idx[0])
    print((t or "")[:1500])
    with ThreadPoolExecutor(4) as ex:
        texts = list(ex.map(lambda u: get(u), idx[:60]))
    ads = [u for t in texts for u in locs(t)]
    print("ads", len(ads), "unique", len(set(ads)))
    want = {"350z": r"/350-?z/", "370z": r"/370-?z/", "m3": r"/bmw/m3/", "s2000": r"s-?2000", "civic si": r"/civic/[^/]*\bsi\b", "mx-5": r"mx-?5",
            "gol gti": r"/gol/[^/]*gti", "golf gti": r"/golf/[^/]*gti", "opala": r"/opala/", "punto t-jet": r"/punto/[^/]*t-?jet", "sandero rs": r"/sandero/[^/]*rs",
            "manual": r"manual", "carro": r"/comprar/"}
    for k, rx in want.items():
        hit = [u for u in ads if re.search(rx, u)]
        print("  ", k, len(hit), hit[:3])
    print(collections.Counter(u.split("/")[3] for u in ads).most_common(6))

# 3. UsadosBR, SoCarrao, Seminovos: ads in their sitemaps, and what one page holds
for name, urls in {"usadosbr": [f"https://images.usadosbr.com/media/xml/sitemap-anuncios-{i}.xml" for i in (1, 2, 3)],
                   "socarrao": ["https://www.socarrao.com.br/sc-sitemap-prod/sitemap-carros.xml"],
                   "seminovos": ["https://seminovos.com.br/sitemap/carro", "https://seminovos.com.br/sitemap/carromodelo"]}.items():
    ads = [u for x in urls for u in locs(get(x))]
    if ads and ads[0].endswith((".xml", ".gz")):
        print(name, "index of", len(ads), ads[:3])
        ads = [u for x in ads[:12] for u in locs(get(x))]
    print(name, len(ads), ads[:3], ads[-2:])
    for k, rx in {"350z": r"350-?z", "civic si": r"civic[/-].*\bsi\b", "m3": r"\bm3\b", "opala": r"opala", "gti": r"\bgti\b", "manual": r"manual"}.items():
        hit = [u for u in ads if re.search(rx, u)]
        print("  ", k, len(hit), hit[:2])

# 4. Craigslist: are results in the page?
t = get("https://toronto.craigslist.org/search/cta?query=miata") or ""
m = re.search(r'id="ld_searchpage_results"\s*>(.*?)</script>', t, re.S)
print((m[1].strip() if m else "")[:1800])
i = t.find("cl-static-search-result")
print(t.count("cl-static-search-result"), t[i - 100:i + 900] if i > 0 else "")
