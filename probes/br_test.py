"""One-off probe, run on GitHub by test-br.yml: do NaPista search results still list sold ads (pages answering 410),
and what in the search data tells them apart? Writes probes/br_results.json."""
import json, os, re, time
import requests

here = os.path.dirname(os.path.abspath(__file__))
s = requests.Session(); s.headers.update({"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) personal-car-watch/2.0"})
sold = {"422d7ac8-0aff-4bc4-81ab-18e74ad9cc4c", "1eb05f62-4fed-45fa-a677-020f8f9f240f"}   # pages answer 410
out = {}
for y in (2019, 2021):
    url = f"https://napista.com.br/busca/toyota/yaris/{y}"
    hits, keys, statuses = [], set(), {}
    for i in range(6):
        r = s.get(url + (f"?pn={i + 1}" if i else ""), timeout=30); time.sleep(2)
        if r.status_code == 403:
            out["stopped"] = "403"; break
        m = re.search(r'(?is)<script[^>]+id=["\']__NEXT_DATA__["\'][^>]*>(.*?)</script>', r.text)
        offers = ((json.loads(m.group(1))["props"]["pageProps"].get("searchResult") or {}).get("offers") or []) if m else []
        if not offers:
            break
        for o in offers:
            keys |= set(o)
            for k in ("status", "sold", "active", "state", "situation"):
                if k in o:
                    statuses.setdefault(k, {}); statuses[k][str(o[k])] = statuses[k].get(str(o[k]), 0) + 1
            if str(o.get("id")) in sold:
                hits.append({k: v for k, v in o.items() if k not in ("photos", "description")})
    out[url] = {"sold_ads_listed": hits, "offer_keys": sorted(keys), "status_like_fields": statuses}
    if "stopped" in out:
        break
json.dump(out, open(os.path.join(here, "br_results.json"), "w"), indent=1, ensure_ascii=False, default=str)
print(json.dumps(out, indent=1, ensure_ascii=False, default=str)[:4000])
