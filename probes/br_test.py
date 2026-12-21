"""One-off probe, run on GitHub by test-br.yml (this workspace can't reach the sites): what do NaPista photo addresses
saved weeks ago answer now, and what first photo do those ads show today? Writes probes/br_results.json."""
import json, os, re, time
import requests

here = os.path.dirname(os.path.abspath(__file__))
s = requests.Session(); s.headers.update({"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) personal-car-watch/2.0"})
ads = {  # the two black cards (saved 23 Nov) and one saved yesterday that shows
    "422d7ac8-0aff-4bc4-81ab-18e74ad9cc4c": "https://storage.napista.com.br/static/photos/422d7ac8-0aff-4bc4-81ab-18e74ad9cc4c_43a40f95-ca13-49c5-8480-ea823d5b4721",
    "1eb05f62-4fed-45fa-a677-020f8f9f240f": "https://storage.napista.com.br/static/photos/1eb05f62-4fed-45fa-a677-020f8f9f240f_4c0652c8-2a01-4cbd-af7d-9e8a0ab68413",
    "1ac0ab8c-8723-4fce-bbea-3e705caa07ee": "https://storage.napista.com.br/static/photos/1ac0ab8c-8723-4fce-bbea-3e705caa07ee_ffcec045-dcac-4a5a-8609-b8fb4f1198e5",
}
out = {}
for ad, url in ads.items():
    r = s.get(url, timeout=30); time.sleep(2)
    rec = {"saved_photo": {"status": r.status_code, "type": r.headers.get("content-type"), "bytes": len(r.content),
                           "head": r.content[:12].hex(), "cache": r.headers.get("x-cache") or r.headers.get("cf-cache-status")}}
    if r.status_code == 403:
        out[ad] = rec; out["stopped"] = "403"; break
    p = s.get(f"https://napista.com.br/anuncios/{ad}", timeout=30); time.sleep(2)
    m = re.search(r'(?is)<script[^>]+id=["\']__NEXT_DATA__["\'][^>]*>(.*?)</script>', p.text)
    off = (json.loads(m.group(1))["props"]["pageProps"].get("offer") or {}) if m else {}
    off = off.get("offer", off) if isinstance(off, dict) else {}
    ph = sorted(off.get("photos") or [], key=lambda x: x.get("order", 0))
    rec["ad_page"] = {"status": p.status_code, "photos": len(ph), "first_now": ph[0].get("url") if ph else None,
                      "saved_is_first": bool(ph) and ph[0].get("url") == url, "saved_in_list": url in [x.get("url") for x in ph]}
    if ph:
        f = s.get(ph[0]["url"], timeout=30); time.sleep(2)
        rec["first_now_answer"] = {"status": f.status_code, "type": f.headers.get("content-type"), "bytes": len(f.content)}
    out[ad] = rec
json.dump(out, open(os.path.join(here, "br_results.json"), "w"), indent=1)
print(json.dumps(out, indent=1))
