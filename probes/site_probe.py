"""What do these addresses answer from GitHub's servers? For sites the development workspace can't reach.

Put addresses in SITES and run the "probe" workflow by hand on the branch (or push to carwatch-test). It reads each one
once, with the collector's own User-Agent, leaves a site at its first refusal, and writes probes/results.json: the
answer, who refused, and which ad data is in the page. Empty the list when done."""
import json
import os
import re
import time

import requests

SITES: dict[str, list[str]] = {
    "olx": ["https://www.olx.com.br/robots.txt",
            "https://www.olx.com.br/autos-e-pecas/carros-vans-e-utilitarios?q=nissan%20350z"],
    "webmotors": ["https://www.webmotors.com.br/robots.txt",
                  "https://www.webmotors.com.br/carros-usados/estoque/nissan/350z/cambio.manual"],
    "mercadolivre": ["https://lista.mercadolivre.com.br/robots.txt",
                     "https://lista.mercadolivre.com.br/nissan-350z-manual",
                     "https://carros.mercadolivre.com.br/nissan/350z/"],
    "mercadolivre-api": ["https://api.mercadolibre.com/sites/MLB/search?category=MLB1744&q=nissan%20350z"],
    "marketplace": ["https://www.facebook.com/robots.txt",
                    "https://www.facebook.com/marketplace/toronto/search?query=nissan%20350z"],
    "icarros": ["https://www.icarros.com.br/robots.txt", "https://www.icarros.com.br/comprar/nissan/350z"],
    "chavesnamao": ["https://www.chavesnamao.com.br/robots.txt",
                    "https://www.chavesnamao.com.br/carros-usados/brasil/nissan-350z/"],
    "usadosbr": ["https://www.usadosbr.com/robots.txt", "https://www.usadosbr.com/carros/nissan/350z"],
    "socarrao": ["https://www.socarrao.com.br/robots.txt", "https://www.socarrao.com.br/carros/nissan/350z"],
    "meucarronovo": ["https://www.meucarronovo.com.br/robots.txt", "https://www.meucarronovo.com.br/carros/nissan/350z"],
    "seminovosbh": ["https://seminovos.com.br/robots.txt", "https://seminovos.com.br/carro/nissan/350z"],
    "cargurus": ["https://www.cargurus.ca/robots.txt", "https://www.cargurus.ca/Cars/l-Used-Nissan-350Z-d238"],
    "craigslist": ["https://toronto.craigslist.org/robots.txt", "https://toronto.craigslist.org/search/cta?query=350z"],
    "carpages": ["https://www.carpages.ca/robots.txt", "https://www.carpages.ca/used-cars/nissan/350z/"],
}
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) personal-car-watch/2.0"
WALLS = {"cloudflare": r"cf-mitigated|challenge-platform|Just a moment|Attention Required! \| Cloudflare",
         "perimeterx": r"px-captcha|_pxAppId|perimeterx|human\.com", "datadome": r"datadome|captcha-delivery",
         "akamai": r"Access Denied.{0,200}Reference|_abck", "mercadolivre-gate": r"account-verification|suspicious-traffic",
         "login": r"login_form|/login/\?next|You must log in", "captcha": r"g-recaptcha|hcaptcha|turnstile"}


def look(r):
    t = r.text if "text" in (r.headers.get("content-type") or "") or "json" in (r.headers.get("content-type") or "") else ""
    title = re.search(r"<title[^>]*>(.*?)</title>", t, re.S | re.I)
    ld = []
    for m in re.finditer(r'<script[^>]+application/ld\+json[^>]*>(.*?)</script>', t, re.S | re.I):
        ld += re.findall(r'"@type"\s*:\s*"([^"]+)"', m[1])
    big = {k: len(m[0]) for k, rx in {"next_data": r'<script id="__NEXT_DATA__".*?</script>', "next_flight": r"self\.__next_f",
                                      "nuxt": r"__NUXT__", "initial_state": r"__(?:INITIAL|PRELOADED)_STATE__"}.items()
           if (m := re.search(rx, t, re.S))}
    return {"status": r.status_code, "final": r.url if r.url != r.request.url else "", "bytes": len(r.content),
            "server": r.headers.get("server"), "type": r.headers.get("content-type"),
            "title": re.sub(r"\s+", " ", title[1]).strip()[:120] if title else "",
            "wall": [k for k, rx in WALLS.items() if re.search(rx, t + str(dict(r.headers)), re.S | re.I)],
            "prices": len(re.findall(r"R\$\s?\d|\$\s?\d{1,3},\d{3}", t)), "ld": {x: ld.count(x) for x in sorted(set(ld))},
            "data": big}


out = {}
for site, urls in SITES.items():
    out[site] = {}
    for url in urls:
        try:
            r = requests.get(url, headers={"User-Agent": UA, "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.7"}, timeout=30)
        except requests.RequestException as e:
            out[site][url] = {"error": type(e).__name__ + ": " + str(e)[:160]}
            continue
        d = out[site][url] = look(r)
        if url.endswith("robots.txt") and r.ok and "<html" not in r.text[:500].lower():
            print("=====", url, "\n" + r.text[:2500])
        if d["status"] in (401, 403, 429, 503):
            break
        time.sleep(3)
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "results.json"), "w", encoding="utf-8") as f:
    json.dump(out, f, indent=1, ensure_ascii=False)
print("=====RESULTS=====")
print(json.dumps(out, indent=1, ensure_ascii=False))
