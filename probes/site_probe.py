"""Questions to sites, answered from GitHub's servers (the "probe" workflow, run by hand on any branch), since a site can
answer them differently from a workspace, and some hosts are out of a workspace's reach. Now: do Chaves na Mao and SoCarrao
file cars on the list under model names the searches don't ask for (as NaPista does with the Mini Cooper S)? Each make is
read whole, for the years its cars were made, and what the car list recognises is compared with the ads saved. At the
daily run's pace; nothing is saved."""
import collections
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "collector"))
import car_collector as cc  # noqa: E402

cc.load_config(os.path.join(ROOT, "cars_config_br.json"))
cc.DATA_DIR = os.path.join(ROOT, "data_br")
saved = {r["listing_id"]: r for r in cc.load_rows(cc.latest_snapshot())}
years, autos = collections.defaultdict(list), set()
for m in cc.MODELS:
    for g in m["generations"]:
        if not g.get("daily"):
            years[m["brand"]] += g["years"]
            if g.get("allow_auto"):
                autos.add(m["brand"])
START = time.time()


def judge(site, brand, ads, note=""):
    ours, new = 0, []
    for a in ads:
        key = cc.detect_key(a["title"], "", a["year"])
        fam = cc.family_of(key, a["year"], a["title"]) if key else ""
        if not fam or fam in cc.DAILY or cc.is_auto_gear(a.get("gear")) and fam not in cc.ALLOW_AUTO:
            continue
        ours += 1
        lid = cc.make_id(site, a["key"])
        if lid not in saved:
            new.append(f'{a["title"][:60]} | {a["price"]} | {a["km"]} km | {fam} | {a["url"].split("/", 3)[-1][:80]}')
    print(f"{site} {brand}: {len(ads)} ads{note}, {ours} of ours, {len(new)} not saved", flush=True)
    for x in new[:14]:
        print("     ", x, flush=True)


def chaves():
    site = cc.Site("chavesnamao")
    for brand in sorted(years):
        base = f"https://www.chavesnamao.com.br/api/mcp?brand={brand}&minYear={min(years[brand])}&maxYear={max(years[brand])}" + ("" if brand in autos else "&transmission=manual")
        try:
            judge("chavesnamao", brand, cc.READERS["chavesnamao"](site, base))
        except Exception as e:
            print("chavesnamao", brand, "ERR", str(e)[:120], flush=True)


def socarrao():
    site = cc.Site("socarrao")
    for brand in ("mini", "porsche", "subaru", "dodge", "puma", "mazda", "bmw", "audi", "mitsubishi", "nissan", "citroen"):
        try:
            judge("socarrao", brand, cc.READERS["socarrao"](site, "https://www.socarrao.com.br/" + brand))
        except Exception as e:
            print("socarrao", brand, "ERR", str(e)[:120], flush=True)


with ThreadPoolExecutor(2) as pool:
    for job in [pool.submit(chaves), pool.submit(socarrao)]:
        job.result()
print(f"{time.time() - START:.0f} s")
