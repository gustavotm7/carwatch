"""One-off probe, run on GitHub by test-br.yml (this workspace can't reach the sites): where do Kijiji ad pages
keep their photo list, and do NaPista search results list every photo of an ad? Reads 2 Kijiji ads and 1 NaPista
search page, with the collector's own User-Agent; stops at the first 403. Writes probes/br_results.json."""
import csv, glob, json, os, re, time
import requests

here = os.path.dirname(os.path.abspath(__file__))
root = os.path.dirname(here)
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) personal-car-watch/2.0"
s = requests.Session(); s.headers.update({"User-Agent": UA, "Accept-Language": "en-CA,en;q=0.8"})
out = {"kijiji": [], "napista": {}}
snap = sorted(glob.glob(os.path.join(root, "data", "car_listings_*.csv")))[-1]
ads = [r["url"] for r in csv.DictReader(open(snap, encoding="utf-8")) if r["source"] == "kijiji" and r["status"] == "active"][:2]
IMG = re.compile(r"https://media\.kijiji\.ca/api/v1/[A-Za-z0-9_/-]+/images/[0-9a-f]{2}/[0-9a-f-]{36}")
for url in ads:
    r = s.get(url, timeout=30); time.sleep(2)
    t = r.text
    rec = {"url": url, "status": r.status_code, "len": len(t)}
    if r.status_code == 403:
        out["kijiji"].append(rec); out["stopped"] = "Kijiji answered 403"; break
    imgs = IMG.findall(t)
    rec["image_mentions"], rec["distinct_images"] = len(imgs), len(dict.fromkeys(imgs))
    rec["has_next_data"] = "__NEXT_DATA__" in t
    rec["json_ld_image"] = [m[:300] for m in re.findall(r'"image"\s*:\s*(\[[^\]]{0,600}\]|"[^"]{0,200}")', t)[:3]]
    seen, ctx = set(), []
    for m in IMG.finditer(t):                     # the JSON keys around the first mentions of each image
        if m.group(0) in seen:
            continue
        seen.add(m.group(0))
        ctx.append(t[max(0, m.start() - 160):m.start()].replace("\n", " ")[-160:])
        if len(ctx) >= 6:
            break
    rec["context_before_images"] = ctx
    rec["keys_with_images"] = sorted(set(re.findall(r'"([A-Za-z]{3,30})"\s*:\s*\[\s*\{?\s*"?(?:href|url|src)?"?\s*:?\s*"https://media\.kijiji', t)))[:20]
    out["kijiji"].append(rec)
if "stopped" not in out:
    r = s.get("https://napista.com.br/busca/honda/civic/2012/manual", timeout=30)
    m = re.search(r'(?is)<script[^>]+id=["\']__NEXT_DATA__["\'][^>]*>(.*?)</script>', r.text)
    offers = ((json.loads(m.group(1))["props"]["pageProps"].get("searchResult") or {}).get("offers") or []) if m else []
    out["napista"] = {"status": r.status_code, "offers": len(offers),
                      "photos_per_offer": [len(o.get("photos") or []) for o in offers[:20]]}
json.dump(out, open(os.path.join(here, "br_results.json"), "w"), indent=1, ensure_ascii=False)
print(json.dumps(out, indent=1)[:3000])
