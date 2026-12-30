"""Questions to sites, answered from GitHub's servers (the "probe" workflow, run by hand on any branch), since a site can
answer them differently from a workspace, and some hosts are out of a workspace's reach. Now: ads of Chaves na Mao that left
its search and whose page answers without a price: what does the page of a sold car say there? Read as the daily run reads
them, next to two ads still for sale; nothing is saved."""
import os
import re
import sys

import requests

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "collector"))
import car_collector as cc  # noqa: E402

cc.load_config(os.path.join(ROOT, "cars_config_br.json"))
cc.DATA_DIR = os.path.join(ROOT, "data_br")
rows = [r for r in cc.load_rows(cc.latest_snapshot()) if r["source"] == "chavesnamao" and r["status"] == "active"]
last = max(r["verified"] for r in rows)
sess = requests.Session()
sess.headers.update({"User-Agent": cc.UA, "Accept-Language": "pt-BR,pt;q=0.9"})
WORDS = re.compile(r"indispon|vendid|expirad|n[aã]o est[aá] mais|encontrad|removid|encerrad|desativad|inativ|pausad", re.I)
for r in [x for x in rows if x["verified"] < last][:10] + [x for x in rows if x["verified"] == last][:2]:
    a = cc.fetch(sess, r["url"])
    text = cc.html_text(a.text) if a is not None else ""
    info = cc.parse_listing(a.text) if a is not None else {}
    print("=====", r["listing_id"], r["name"], r["year"], "| confirmed", r["verified"], "| HTTP", getattr(a, "status_code", None), "| same address:", a is not None and a.url.split("?")[0] == r["url"].split("?")[0])
    print("  title:", (re.search(r"(?is)<title[^>]*>(.*?)</title>", a.text) or [0, ""])[1][:140].strip(), "| price read:", info.get("price"), "| status:", info.get("status"))
    print("  availability:", sorted(set(re.findall(r'"availability":\s*"([^"]+)"', a.text)))[:4], "| offers price:", re.findall(r'"price":\s*"?([\d.]+)', a.text)[:4], "| length", len(a.text))
    print("  words:", [re.sub(r"\s+", " ", text[max(0, m.start() - 60):m.end() + 60]) for m in WORDS.finditer(text)][:5])
    print("  start:", re.sub(r"\s+", " ", text)[:420], flush=True)
