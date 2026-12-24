"""What do these addresses answer from GitHub's servers? For sites the development workspace can't reach.

Put questions in ASK and run the "probe" workflow by hand on the branch (or push to carwatch-test). Each is asked once,
with the collector's own User-Agent; a site is left at its first refusal. The answers are in the run's log.
A question is (site, address, how much of the answer to print) or (site, address, how much, JSON to post)."""
import gzip
import json
import re
import time

import requests

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) personal-car-watch/2.0"


def rpc(method, n=1, **params):
    return {"jsonrpc": "2.0", "id": n, "method": method, "params": params}


HELLO = rpc("initialize", protocolVersion="2025-06-18", capabilities={}, clientInfo={"name": "mcp-client", "version": "1.0"})
CNM = "https://www.chavesnamao.com.br"
ASK = [
    ("chavesnamao", CNM + "/.well-known/mcp.json", 3000),
    ("chavesnamao", CNM + "/.well-known/mcp/server-card.json", 3000),
    ("chavesnamao", CNM + "/.well-known/api-catalog", 3000),
    ("chavesnamao", CNM + "/api/mcp", 3000, HELLO),
    ("chavesnamao", CNM + "/api/mcp", 30000, rpc("tools/list", 2)),
    ("chavesnamao", CNM + "/sitemap-2026-vehicle-ads-index.xml", 1500),
    ("webmotors", "https://www.webmotors.com.br/robots.txt", -900),
    ("webmotors", "https://www.webmotors.com.br/.well-known/mcp.json", 1500),
    ("usadosbr", "https://images.usadosbr.com/media/xml/sitemap-busca.xml", 2500),
    ("usadosbr", "https://images.usadosbr.com/media/xml/sitemap-anuncios.xml", 2500),
    ("usadosbr", "https://www.usadosbr.com/.well-known/mcp.json", 800),
    ("socarrao", "https://www.socarrao.com.br/sitemap.xml", 2500),
    ("socarrao", "https://www.socarrao.com.br/.well-known/mcp.json", 800),
    ("seminovos", "https://seminovos.com.br/sitemap", 2500),
    ("craigslist", "https://toronto.craigslist.org/search/cta?query=350z", 8300),
    ("craigslist", "https://toronto.craigslist.org/robots.txt", 400),
]

gone, session = set(), {}
for site, url, n, *body in ASK:
    if site in gone:
        continue
    h = {"User-Agent": UA, "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.7"}
    try:
        if body:
            h |= {"Accept": "application/json, text/event-stream", "MCP-Protocol-Version": "2025-06-18"}
            h |= {"Mcp-Session-Id": session[site]} if site in session else {}
            r = requests.post(url, json=body[0], headers=h, timeout=40)
            session |= {site: r.headers["Mcp-Session-Id"]} if r.headers.get("Mcp-Session-Id") else {}
        else:
            r = requests.get(url, headers=h, timeout=40)
    except requests.RequestException as e:
        print("=====", url, type(e).__name__, str(e)[:200])
        continue
    raw = gzip.decompress(r.content) if r.content[:2] == b"\x1f\x8b" else r.content
    t = raw.decode("utf-8", "replace")
    print("=====", url, body[0]["method"] if body else "", "|", r.status_code, r.headers.get("content-type"), len(raw), r.url if r.url != url else "")
    print(t[n:] if n < 0 else t[:n])
    if url.endswith((".xml", "sitemap")):
        print("   ...", len(re.findall("<loc>", t)), "addresses; last:", re.findall("<loc>(.*?)</loc>", t)[-3:])
    if r.status_code in (401, 403, 429, 503):
        gone.add(site)
    time.sleep(2)
