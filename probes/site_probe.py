"""Questions to sites the development workspace can't reach, answered from GitHub's servers (the "probe" workflow, run by
hand on any branch). Now: a dry run of the sites in collector/cw_sites.py and Webmotors' index through the collector's
own steps: what each lists, what a sample of new ads gives, and whether their photos load. Nothing is saved."""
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
took = {}


def timed(name, fn):                                       # how long each site takes, side by side
    def run(site, base):
        t = time.time()
        try:
            return fn(site, base)
        finally:
            took[name] = took.get(name, 0) + time.time() - t
    return run


cc.READERS.update({k: timed(k, f) for k, f in cc.READERS.items()})
OPEN = int(os.environ.get("PROBE_OPEN", "42"))            # new ads opened per country
for country, config, data in (("br", "cars_config_br.json", "data_br"), ("ca", "cars_config.json", "data")):
    cc.load_config(os.path.join(ROOT, config))
    cc.DATA_DIR = os.path.join(ROOT, data)
    rows = cc.load_rows(cc.latest_snapshot())
    cc.DATA_DIR = tempfile.mkdtemp()                       # the index file goes here, not into the repository
    known = {r["listing_id"] for r in rows}
    sess = cc.requests.Session()
    sess.headers.update({"User-Agent": cc.UA, "Accept-Language": "en-CA,en;q=0.8,fr-CA;q=0.5"})
    stats, found = {"searches": []}, {}
    cc.SEARCH_SEEN.clear(), cc.AUTO_FOUND.clear(), cc.SEARCH_LISTED.clear(), cc.REFUSED.clear()
    t = time.time()
    cc.take_sites(cc.read_sites(), known, found, stats)
    print(f"===== {country}: read in {time.time() - t:.0f} s; refused: {cc.REFUSED}; index: {stats.get('index')}")
    print("  seconds per site", {k: round(v) for k, v in took.items()}, flush=True)
    took.clear()
    by = collections.defaultdict(list)
    for s, b, n in stats["searches"]:
        by[s].append((b.split("//")[1].split("/", 1)[1][-46:], n))
    for s, v in by.items():
        print(" ", s, len(v), "searches,", sum(n for _, n in v if isinstance(n, int)), "ads; not read:", [x for x in v if not isinstance(x[1], int)])
        print("    ", v if len(v) < 45 else v[:45])
    n_new = collections.Counter(v[0] for v in found.values())
    print("  tracked in the search data", len(cc.SEARCH_SEEN), "| on UsadosBR's lists", len(cc.SEARCH_LISTED), "| new", dict(n_new), "| automatics", len(cc.AUTO_FOUND), "| other cars", stats.get("prefiltered"))
    pick, left = {}, collections.Counter()
    for lid, v in found.items():                           # a fair share of each site
        if left[v[0]] < OPEN // len(n_new):
            left[v[0]] += 1
            pick[lid] = v
    t = time.time()
    got = cc.discover_new(sess, rows, today, stats, OPEN, pick)
    ok = [r for r in got if r["status"] == "active"]
    print(f"  opened {len(pick)} in {time.time() - t:.0f} s: {len(ok)} kept, rejected:",
          collections.Counter(r["note"].split(" (")[0].split(" #")[0][:60] for r in got if r["status"] == "skip").most_common(8))
    for f in ("km", "price", "place", "photo_id", "photo_more", "desc", "listed", "trim", "red_flags"):
        print("   ", f, {s: f'{sum(bool(r[f]) for r in ok if r["source"] == s)}/{sum(r["source"] == s for r in ok)}' for s in sorted({r["source"] for r in ok})})
    for s in sorted({r["source"] for r in ok}):
        for r in [r for r in ok if r["source"] == s][:9]:
            print("   ", {k: (v if len(v) < 90 else v[:90] + "...") for k, v in r.items() if v and k not in ("verified", "first_seen", "last_seen", "price_hist", "page_read", "status", "gen", "photo_more", "flags_read")})
    photos = collections.defaultdict(list)                 # as the app asks for them: no Referer, a browser's name
    for r in ok:
        if len(photos[r["source"]]) < 6:
            photos[r["source"]] += [p for p in [r["photo_id"], *cc.unpack_photos(r["photo_more"])[:1]] if p]
    for src, urls in photos.items():
        for u in urls[:4]:
            q = cc.requests.get(u, headers={"User-Agent": "Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile"}, timeout=30)
            print("  photo", src, q.status_code, q.headers.get("content-type"), len(q.content), u[-70:])
            time.sleep(.5)
    st, res = collections.Counter(), []
    for r in [r for r in ok][::7][:12]:                    # reading the same ads again must find them for sale
        o, info = cc.check_listing(sess, r)
        st[(r["source"], o, "" if o == "ok" else info)] += 1
    print("  read again:", dict(st))
    if country == "br":
        idx = cc.load_index()
        print("  index sample", idx["ads"][::max(1, len(idx.get("ads", [1])) // 12)][:12] if idx.get("ads") else idx)
print("=====END")
