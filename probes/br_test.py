"""One-off: can Cars & Bids past auctions be read from its sitemap and plain auction pages?"""
import json, os, re, sys, time, requests
here = os.path.dirname(__file__)
s = requests.Session(); s.headers.update({"User-Agent": "Mozilla/5.0 (compatible; CarWatch/1.0; personal price tracker)"})
out = {}
r = s.get("https://carsandbids.com/cab-sitemap/xml_sitemap.xml", timeout=30)
out["index"] = [r.status_code, r.headers.get("content-type"), r.text[:1500]]
subs = re.findall(r"<loc>([^<]+)</loc>", r.text)
out["subs"] = subs[:40]
auc = [u for u in subs if "auction" in u.lower()][:2] or subs[:2]
for u in auc:
    time.sleep(2)
    x = s.get(u, timeout=30)
    locs = re.findall(r"<loc>([^<]+)</loc>", x.text)
    out.setdefault("sub", {})[u] = [x.status_code, len(locs), locs[:5], [l for l in locs if re.search(r"s2000|miata|m3|350z|gti", l)][:8]]
page = next((l for v in out.get("sub", {}).values() for l in v[3]), None)
if page:
    time.sleep(2)
    p = s.get(page, timeout=30)
    t = p.text
    out["page"] = {"url": page, "status": p.status_code, "len": len(t), "title": re.findall(r"<title>([^<]*)</title>", t)[:1],
                   "og": re.findall(r'<meta[^>]+(?:og:title|og:description|description)[^>]+>', t)[:4],
                   "sold": re.findall(r".{80}(?:Sold for|sold for|Bid to).{80}", t)[:4], "ld": re.findall(r'application/ld\+json">(.{0,800})', t)[:2]}
json.dump(out, open(os.path.join(here, "br_results.json"), "w"), indent=1, ensure_ascii=False, default=str)
