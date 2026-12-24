"""Sites that hand over their ads as data: Chaves na Mao, SoCarrao and UsadosBR (Brazil), Craigslist (Canada).

Each has a reader here that turns the site's own answer into plain ads, like the ones br_search_items makes for NaPista
and Mobiauto. They are read while the older sites are: one thread, one session and one pace per site, so they add almost
nothing to the run's time. A refusal (401, 403, 429, 503) ends that site for the day; it is reported, never worked around.

  Chaves na Mao  its official endpoint for assistants and other software (robots.txt: "Allow: /api/mcp")
  SoCarrao       the data block of its model pages
  UsadosBR       the list of ads it publishes for search engines, then each tracked car's own page
  Craigslist     the search data its own page loads, one request per city

Part of car_collector.py (see cw_alerts.py on how the files share state)."""
from __future__ import annotations

import datetime as dt
import json
import re
import time
from concurrent.futures import ThreadPoolExecutor
from html import unescape
from urllib.parse import parse_qsl, urlsplit

import car_collector as cc

PACE = {"chavesnamao": 1.0, "socarrao": 2.0, "usadosbr": 2.0, "craigslist": 2.0, "webmotors": 1.0}   # seconds between requests
MAX_PAGES = 20                                     # result pages read per search


class Refused(Exception):
    """The site said no: leave it alone until tomorrow."""


class Site:
    """One site's requests: its own session and its own pace."""

    def __init__(self, source):
        self.source, self.last, self.sess = source, 0.0, cc.requests.Session()
        self.sess.headers.update({"User-Agent": cc.UA, "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.7"
                                  if cc.COUNTRY["country"] == "BR" else "en-CA,en;q=0.9"})

    def ask(self, url, **kw):
        wait = PACE[self.source] - (time.time() - self.last)
        if wait > 0:
            time.sleep(wait)
        r = (self.sess.post if "json" in kw else self.sess.get)(url, timeout=60, **kw)
        self.last = time.time()
        cc.count_refusal(url, r)
        if r.status_code in (401, 403, 429, 503):
            raise Refused(f"HTTP {r.status_code}")
        if r.status_code != 200:
            raise ValueError(f"HTTP {r.status_code}")
        return r


def nice(text):
    """'CHEVROLET OPALA 2.5 COMODORO SL/E 8V' -> 'Chevrolet Opala 2.5 Comodoro SL/E 8V'."""
    return " ".join(w if len(w) <= 3 or re.search(r"[\d/.]", w) or not w.isupper() else w.capitalize() for w in str(text).split())


def gear(text):
    """These sites write 'Mec\u00e2nico' for manual; the collector's gearbox rule reads 'Manual'."""
    return "Manual" if re.search(r"mec[a\u00e2]nic|manual", str(text or ""), re.I) else str(text or "")


def locs(text):
    """The addresses in a sitemap."""
    return [unescape(u) for u in re.findall(r"<loc>\s*(?:<!\[CDATA\[)?\s*(.*?)\s*(?:\]\]>)?\s*</loc>", text or "", re.S)]


def ad(key, url, year, title, **kw):
    """One ad as the collector's search step takes it."""
    photos = [p for p in kw.pop("photos", []) if isinstance(p, str) and p.startswith("https://")]
    return {"key": str(key), "url": url, "year": cc.to_int(year), "title": re.sub(r"\s+", " ", title).strip(), "gear": "", "price": None,
            "km": None, "place": "", "body_raw": "", "listed": "", "photos": photos, "photo": photos[0] if photos else "", **kw}


# --------------------------------------------------------------------------------------------
# Chaves na Mao
# --------------------------------------------------------------------------------------------
CNM = "https://www.chavesnamao.com.br"
CNM_PHOTO = CNM + "/imn/0640x0480/A/100/veiculos/"


def chavesnamao(site, base):
    """base: the endpoint with the search as its query (?brand=Chevrolet&model=Opala&maxYear=1992)."""
    want = {k: int(v) if v.isdigit() and k != "model" else v for k, v in parse_qsl(urlsplit(base).query)}
    out, page, pages = [], 1, 1
    while page <= min(pages, MAX_PAGES) and not cc.time_up():
        r = site.ask(CNM + "/api/mcp", headers={"Accept": "application/json, text/event-stream", "MCP-Protocol-Version": "2025-06-18"},
                     json={"jsonrpc": "2.0", "id": page, "method": "tools/call",
                           "params": {"name": "search_vehicle_listings", "arguments": {"filters": want, "page": page, "pageSize": 15}}})
        res = r.json()["result"]
        data = res.get("structuredContent") or json.loads(res["content"][0]["text"])
        if "results" not in data:                          # {"isError": true, "message": ...}
            raise ValueError(str(data.get("message") or "no results in the answer")[:80])
        for x in data["results"]:
            loc = x.get("location") or {}
            out.append(ad(x["id"], x["url"], x.get("year"), nice(f'{x.get("year") or ""} {x.get("brand") or ""} {x.get("model") or ""} {x.get("version") or ""}'),
                          gear=gear(x.get("transmission")), price=cc.to_int(x.get("priceBRL")), km=cc.to_int(x.get("kmDriven")),
                          place=cc._place(loc.get("city"), loc.get("state")), photos=[CNM_PHOTO + x["imageUrl"]] if x.get("imageUrl") else [],
                          one_photo=True))
        pages = (data.get("pagination") or {}).get("totalPages") or 0
        page += 1
    return out


def chavesnamao_ad(html):
    m = re.search(r'id="vehicle-description-(\d+)"[^>]*>.*?</h2>\s*<div[^>]*>\s*<div[^>]*>(.*?)</div>', html, re.S)
    lid = m[1] if m else (re.search(r'/id-(\d+)/', html) or [None, "0"])[1]
    photos = list(dict.fromkeys(re.findall(rf'/veiculos/(\d+/{lid}/[^"\\ )]+?\.jpe?g)', html)))
    first = re.search(rf'"image":\s*"[^"]*/veiculos/(\d+/{lid}/[^"]+)"', html)
    photos.sort(key=lambda p: not (first and p == first[1]))    # the ad's main photo first, the others as the page has them
    info = {"desc": _text(m[2]) if m else "", "images": [CNM_PHOTO + p for p in photos]}
    when = re.search(r'"datePublished":\s*"(\d{4}-\d\d-\d\d)', html)
    body = re.search(r"Carroceria\s*\n\s*([^\n]{3,20})", cc.html_text(html))
    box = re.search(r'"vehicleTransmission":\s*"([^"]+)"', html)
    return {**info, **({"image": info["images"][0]} if photos else {}), **({"listed": when[1]} if when else {}),
            **({"body_raw": body[1]} if body else {}), **({"trans_field": gear(box[1])} if box else {})}


# --------------------------------------------------------------------------------------------
# SoCarrao
# --------------------------------------------------------------------------------------------
SOC = "https://www.socarrao.com.br"


def nuxt_data(html):
    """The page's data block: one flat list whose items point at each other by position."""
    m = re.search(r'(?is)<script[^>]+id="__NUXT_DATA__"[^>]*>(.*?)</script>', html)
    if not m:
        raise ValueError("no data in the page")
    flat, done = json.loads(m[1]), {}

    def item(i):
        if not isinstance(i, int) or i < 0:                # negative: undefined, NaN...
            return None
        if i not in done:
            v = flat[i]
            if isinstance(v, dict):
                done[i] = {}
                done[i].update({k: item(x) for k, x in v.items()})
            elif isinstance(v, list) and v and isinstance(v[0], str):   # ["Reactive", 1]: a wrapper around another item
                done[i] = item(v[1]) if len(v) == 2 and isinstance(v[1], int) else None
            elif isinstance(v, list):
                done[i] = []
                done[i].extend(item(x) for x in v)
            else:
                done[i] = v
        return done[i]
    return [v for v in ((item(0) or {}).get("data") or {}).values() if isinstance(v, dict)]


def socarrao(site, base):
    """base: a model's page (/chevrolet/opala); 55 ads a page."""
    out, page, total = [], 1, 1
    while len(out) < total and page <= MAX_PAGES and not cc.time_up():
        html = site.ask(base + (f"?pagina={page}" if page > 1 else "")).text
        found = next((v for v in nuxt_data(html) if "results" in v), None)
        if found is None:
            raise ValueError("no results in the page")
        urls = {m[2]: SOC + m[1] for m in cc.LINK_RE["socarrao"].finditer(html)}
        res, total = found["results"] or [], found.get("total") or 0
        if not res:
            break
        for x in res:
            name = lambda k: (x.get(k) or {}).get("name") or ""
            loc = x.get("location") or {}
            out.append(ad(x["id"], urls.get(str(x["id"]), ""), x.get("modelYear"),
                          f'{x.get("modelYear") or ""} {name("brand")} {name("model")} {name("version")}', gear=gear(name("transmission")),
                          price=cc.to_int((x.get("priceInfo") or {}).get("price")), km=cc.to_int(x.get("km")), body_raw=name("bodywork"),
                          place=cc._place((loc.get("city") or {}).get("name"), (loc.get("state") or {}).get("uf")), photos=x.get("vehicleImages") or []))
        page += 1
    return out


def socarrao_ad(html):
    d = next((v for v in nuxt_data(html) if "vehicle" in v), {})
    v = d.get("vehicle") or {}
    info = {"status": str(d.get("status") or "")}
    if v:
        info.update(title=f'{v.get("modelYear") or ""} {v.get("brandName") or ""} {v.get("modelName") or ""} {v.get("versionName") or ""}'.strip(),
                    price=cc.to_int((v.get("price") or {}).get("amount")), km=cc.to_int(v.get("mileage")), year=cc.to_int(v.get("modelYear")),
                    trans_field=gear(v.get("gear")), body_raw=v.get("bodyType") or "", place=cc._place(v.get("cityName"), v.get("uf")),
                    desc=v.get("description") or "", listed=str(v.get("createdAt") or "")[:10],
                    images=[p for p in v.get("photos") or [] if isinstance(p, str)])
        if info["images"]:
            info["image"] = info["images"][0]
    return {k: x for k, x in info.items() if x not in (None, "", [])}


# --------------------------------------------------------------------------------------------
# UsadosBR
# --------------------------------------------------------------------------------------------
USA_PHOTO = "https://images.usadosbr.com"
USA_AD = re.compile(r"/carros-e-utilitarios/([a-z0-9-]+)/([a-z0-9-]+)/([^/]+)/((\d{4})-[^/]+)$")


def usadosbr(site, base):
    """base: the site's index of ad lists. An address gives make, model, version and year, enough to know whether to open
    the ad; price and km are on its page. The commuters are left out: the other sites already have them by the hundred."""
    makes = {_slug(m.get("make") or m["brand"]) for m in cc.MODELS} | {_slug(m["brand"]) for m in cc.MODELS}
    out = []
    for f in locs(site.ask(base).text):
        for url in locs(site.ask(f).text):
            m = USA_AD.search(url)
            if not m or m[1] not in makes:
                continue
            title, version = f"{m[5]} {m[1]} {m[2]} {m[3]}".replace("-", " "), m[3].replace("-", " ")
            ident = cc.identify(title, "", int(m[5]), version)[1]
            if ident and ident[0] not in cc.DAILY and (ident[0] in cc.ALLOW_AUTO or not cc.AUTO_WORDS.search(version)):
                out.append({**ad(m[0].split("utilitarios/")[1], url, m[5], title), "address_only": True})
    if not out:
        raise ValueError("no ads in the lists")
    return out


def usadosbr_ad(html):
    m = re.search(r'(?is)<script[^>]+id="__NEXT_DATA__"[^>]*>(.*?)</script>', html)
    v = ((json.loads(m[1])["props"]["pageProps"].get("details") or {}).get("vehicle") or {}) if m else {}
    if not v:
        return {}
    ver, city = v.get("version") or {}, (v.get("advertiser") or {}).get("city") or {}
    mod = ver.get("model") or {}
    info = {"title": f'{v.get("yearMod") or ""} {(mod.get("brand") or {}).get("name") or ""} {mod.get("name") or ""} {ver.get("name") or ""}'.strip(),
            "price": cc.to_int(v.get("value")), "km": cc.to_int(v.get("km")), "year": cc.to_int(v.get("yearMod")),
            "trans_field": gear((v.get("shifter") or {}).get("name")), "body_raw": (v.get("style") or {}).get("name") or "",
            "place": cc._place(city.get("name"), (city.get("state") or {}).get("abbrev")), "status": v.get("status") or "",
            "desc": v.get("comments") or "", "images": [USA_PHOTO + p["name"] for p in v.get("images") or [] if p.get("name")]}
    if info["images"]:
        info["image"] = info["images"][0]
    return {k: x for k, x in info.items() if x not in (None, "", [])}


# --------------------------------------------------------------------------------------------
# Craigslist
# --------------------------------------------------------------------------------------------
CL_DATA = "https://sapi.craigslist.org/web/v8/postings/search/full"


def craigslist(site, base):
    """base: a city's search page, its area number after '#'. When a city has few results Craigslist adds ones from
    nearby, US cities included: only the cities on the list are kept."""
    u = urlsplit(base)
    cities = {int(urlsplit(b).fragment) for s, b in cc.SIDE_SEARCHES if s == "craigslist"}
    d = site.ask(f"{CL_DATA}?batch={u.fragment}-0-360-0-0&cc=CA&lang=en&searchPath=cta&{u.query}").json()["data"]
    dec, here, out = d["decode"], d.get("location") or {}, []
    for x in d.get("items") or []:
        tag = {p[0]: p[1:] for p in x if isinstance(p, list) and p and isinstance(p[0], int)}     # 4 photos, 6 slug, 9 km, 13 ad code
        spot = re.match(r"(\d+)(?::(\d+))?~", str(x[4]))
        area = dec["locations"][int(spot[1])] if spot else None
        title = x[-1] if isinstance(x[-1], str) else ""
        year = re.search(r"\b(19[5-9]\d|20[0-3]\d)\b", title) or re.search(r"\b(19[5-9]\d|20[0-3]\d)\b", str((tag.get(6) or [""])[0]).replace("-", " "))
        if not (isinstance(area, list) and area[0] in cities and year and tag.get(6) and tag.get(13)):
            continue
        said = str(dec["locationDescriptions"][int(spot[2])]) if spot[2] else ""                  # free text: "delta/surrey/langley"
        said = re.sub(rf"(?i)^city of |[\s,]+{here.get('region') or 'BC'}$", "", said.strip())
        town = said if re.fullmatch(r"[A-Za-z][A-Za-z .'-]{2,24}", said) else str(here.get("city") or "").split(",")[0]
        out.append(ad(dec["minPostingId"] + x[0], f"https://www.craigslist.org/view/d/{tag[6][0]}/{tag[13][0]}", year[1], title, gear="manual",
                      price=cc.to_int(x[3]), km=cc.to_int((tag.get(9) or [None])[0]),       # its date is the last renewal: not kept
                      place=", ".join(p for p in (town.title() if town.islower() else town, here.get("region")) if p),
                      photos=[f"https://images.craigslist.org/{p.split(':')[-1]}_600x450.jpg" for p in tag.get(4, [])]))
    return out


def craigslist_ad(html):
    attr = {k: unescape(re.sub(r"<[^>]+>", " ", v)).strip() for k, v in
            re.findall(r'<div class="attr (auto_\w+)">\s*<span class="labl">[^<]*</span>\s*<span class="valu">(.*?)</span>', html, re.S)}
    body = re.search(r'(?s)<section id="postingbody">(.*?)</section>', html)
    desc = _text(re.sub(r'(?s)<div class="print-information.*?</div>\s*</div>', "", body[1])) if body else ""
    if attr.get("auto_title_status") in ("salvage", "rebuilt", "parts only", "lien", "missing"):
        desc = f'Title status: {attr["auto_title_status"]} title. ' + desc             # the flags are read from the text
    info = {"desc": desc, "km": cc.to_int(attr.get("auto_miles")), "trans_field": attr.get("auto_transmission", ""),
            "body_raw": attr.get("auto_bodytype", "")}
    posted = re.search(r'posted:\s*<time[^>]+datetime="(\d{4}-\d\d-\d\d)', html)
    town, prov = (re.search(rf'"address{k}":\s*"([^"]+)"', html) for k in ("Locality", "Region"))
    if town and prov:                                      # "Chilliwack Central": the town alone, as the other sites write it
        info["place"] = re.sub(r"( (Central|Inner|Outer|Township|(North|South)(east|west)?|East|West))+$", "", town[1]) + ", " + prov[1]
    return {**{k: v for k, v in info.items() if v not in (None, "")}, **({"listed": posted[1]} if posted else {})}   # its photos: parse_listing


# --------------------------------------------------------------------------------------------
# Together
# --------------------------------------------------------------------------------------------
READERS = {"chavesnamao": chavesnamao, "socarrao": socarrao, "usadosbr": usadosbr, "craigslist": craigslist}


def _text(html):
    return re.sub(r"\s+", " ", unescape(re.sub(r"<[^>]+>", " ", re.sub(r"(?i)<br\s*/?>|</p>|</li>", "\n", html or "")))).strip()


def _slug(name):
    return re.sub(r"[^a-z0-9]+", "-", cc.unicodedata.normalize("NFKD", name.lower()).encode("ascii", "ignore").decode()).strip("-")


def side_ad(html):
    """What parse_listing can't read by itself on these sites' ad pages."""
    if 'id="__NUXT_DATA__"' in html:
        return socarrao_ad(html)
    if 'id="postingbody"' in html:
        return craigslist_ad(html)
    if CNM + "/carro/" in html or CNM + "/moto/" in html:
        return chavesnamao_ad(html)
    if '"details":{' in html and "usadosbr.com" in html:
        return usadosbr_ad(html)
    return {}


def read_sites():
    """Starts reading this country's sites, side by side. -> {source: a future with [(search, ads it lists or what went
    wrong, the ads)]}, for take_sites once the older sites are done."""
    todo = {}
    for source, base in cc.SIDE_SEARCHES:
        todo.setdefault(source, []).append(base)

    def one(source):
        site, out = Site(source), []
        for base in todo[source]:
            if cc.time_up():
                break
            try:
                ads = READERS[source](site, base)
                out.append((base, len(ads), ads))
            except Refused as e:
                out.append((base, str(e), []))
                break
            except Exception as e:                       # one odd page must not stop the site, nor one site the run
                out.append((base, f"not read ({str(e)[:60] or type(e).__name__})", []))
        return out
    pool = ThreadPoolExecutor(max(1, len(todo)))
    side = {source: pool.submit(one, source) for source in todo}
    pool.shutdown(wait=False)
    return side


def take_sites(side, known, found, stats):
    """The ads those sites listed join today's search results, as in search_ids: known ones are confirmed without being
    opened, new ones of a tracked car wait to be opened, automatics are added from the data where the car allows them."""
    for source, job in side.items():
        for base, n, ads in job.result():
            if source == "webmotors":                    # addresses only: kept apart (cw_index.py)
                try:
                    if isinstance(n, int):
                        cc.take_index(ads, stats, dt.date.today().isoformat())
                except ValueError as e:
                    n = str(e)
                stats["searches"].append((source, base, n))
                continue
            for it in ads:
                lid = cc.make_id(source, it["key"])
                if it.get("address_only"):
                    cc.SEARCH_LISTED.add(lid)
                    if lid not in known:
                        found.setdefault(lid, (source, it["url"], len(stats["searches"])))
                    continue
                key = cc.detect_key(it["title"], "", it["year"]) if it["url"] else None
                fam = cc.family_of(key, it["year"], it["title"]) if key else ""
                auto = cc.is_auto_gear(it["gear"])
                if not key or fam in cc.DAILY or (auto and fam not in cc.ALLOW_AUTO):    # commuters: enough of them already
                    stats["prefiltered"] = stats.get("prefiltered", 0) + 1
                    continue
                it.update(source=source, family=fam)
                cc.SEARCH_SEEN[lid] = it
                if lid in known or lid in found or lid in cc.AUTO_FOUND:
                    continue
                if auto:
                    cc.AUTO_FOUND[lid] = (it, key)
                else:
                    found[lid] = (source, it["url"], len(stats["searches"]))
            stats["searches"].append((source, base, n))


__all__ = ["READERS", "Refused", "Site", "_slug", "ad", "locs", "nuxt_data", "read_sites", "side_ad", "take_sites"]
