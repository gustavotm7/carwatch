"""Questions to sites, answered from GitHub's servers (the "probe" workflow, run by hand on any branch), since a site can
answer them differently from a workspace. Now: do Autotrader's, Kijiji's and Mobiauto's search pages carry the ads'
data there too? A few searches go through the collector's own steps, no more than a dozen ad pages are opened, and
nothing is saved."""
import collections
import datetime as dt
import os
import sys
import tempfile
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "collector"))
import car_collector as cc  # noqa: E402

today = dt.date.today().isoformat()
ASK = {"ca": ("bmw/m3/", "porsche/911/", "toyota/yaris/tr_manual", "volkswagen/gti/", "honda/civic/tr_automatic", "subaru-brz-manual", "honda-civic-si"),
       "br": ("renault/sandero/ano-2018", "honda/civic/ano-2014/s/cambio-manual")}
for country, config, data in (("ca", "cars_config.json", "data"), ("br", "cars_config_br.json", "data_br")):
    cc.load_config(os.path.join(ROOT, config))
    cc.DATA_DIR = os.path.join(ROOT, data)
    rows = [r for r in cc.load_rows(cc.latest_snapshot()) if not (r["status"] == "skip" and r["source"] in cc.WHOLE)]
    cc.DATA_DIR = tempfile.mkdtemp()                       # nothing goes into the repository
    cc.SEARCHES = [(s, u) for s, u in cc.SEARCHES if any(a in u for a in ASK[country])]
    sess = cc.requests.Session()
    sess.headers.update({"User-Agent": cc.UA, "Accept-Language": "en-CA,en;q=0.8,fr-CA;q=0.5"})
    stats, known, t = {"searches": []}, {r["listing_id"] for r in rows}, time.time()
    found = cc.search_ids(sess, known, stats)
    print(f"\n=== {country}: {len(cc.SEARCHES)} searches in {time.time() - t:.0f} s, {len(found)} unseen ads, refused {cc.REFUSED or 'none'}")
    for s, u, n in stats["searches"]:
        print(f"  {n!s:>6}  {u}")
    seen = collections.defaultdict(list)
    for lid, it in cc.SEARCH_SEEN.items():
        seen[it.get("source", "?")].append(it)
    for s, its in seen.items():
        share = lambda k: f"{k} {sum(bool(i.get(k)) for i in its) / len(its):.0%}"
        print(f"  {s}: {len(its)} of the cars on the list, with", ", ".join(share(k) for k in ("price", "km", "year", "gear", "place", "geo", "photos", "desc", "listed", "seller", "vin")))
    added = cc.discover_new(sess, rows, today, stats, 12, found)
    new = [r for r in added if r["status"] == "active"]
    print("  taken:", len(new), "| pages opened for their date:", stats.get("pages_read"), "| dates", collections.Counter("about" if r["listed"].endswith("~") else "exact" if r["listed"] else "none" for r in new))
    for r in new[:14]:
        print(f'    {r["name"]} {r["year"]} {r["price"]} {r["km"]} km {r["body"]} {r["trans"]} {r["place"]} {r["geo"]} {r["listed"]} | {(r["desc"] or "-")[:60]}')
