"""Questions to sites, answered from GitHub's servers (the "probe" workflow, run by hand on any branch), since a site can
answer them differently from a workspace, and some hosts are out of a workspace's reach. Now: how do the smaller sites
write the Lancer Evolutions and the Impreza / WRX STIs, of any year? Only lists are read, no ad is opened, nothing is
saved."""
import gzip
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "collector"))
import car_collector as cc  # noqa: E402

CAR = re.compile(r"evo(lution)?\b|\bevo ?(i|v|x|\d)|impreza|\bwrx\b|\bsti\b|\bgc8\b|\blancer\b.*\b(gsr|gt|mr|4x4|4wd|awd)\b|lancer-evo", re.I)


def show(source, what, lines):
    print(f"\n=== {source} {what}: {len(lines)}")
    for t in sorted(set(lines))[:90]:
        print("  ", t[:170])


def ask(source, what, job):
    try:
        show(source, what, job())
    except Exception as e:                                 # a refusal is an answer too
        print(f"\n=== {source} {what}: {type(e).__name__} {str(e)[:120]}")


def ads(source, base):
    return [f'{a["year"]} | {a["title"]} | {a["gear"]} | {a["price"]} | {a["km"]} | {a["place"]}' for a in cc.READERS[source](sites[source], base)
            if CAR.search(a["title"])]


def index():
    out = []
    for f in cc.locs(sites["webmotors"].ask("https://www.webmotors.com.br/sitemap/v2/sitemaps-DA-index.xml").text):
        if re.search(r"DA-index-(subaru|mitsubishi)\b", f, re.I):
            raw = sites["webmotors"].ask(f).content
            text = (gzip.decompress(raw) if raw[:2] == b"\x1f\x8b" else raw).decode("utf-8", "replace")
            out += [u.split("/comprar/")[-1] + " " + day for u, day in re.findall(r"<loc>\s*(.*?)\s*</loc>\s*<lastmod>\s*(\d{4}-\d\d-\d\d)", text) if CAR.search(u)]
    return out


def addresses():
    out = []
    for f in cc.locs(sites["usadosbr"].ask("https://images.usadosbr.com/media/xml/sitemap-anuncios.xml").text):
        out += [u.split("utilitarios/")[-1] for u in cc.locs(sites["usadosbr"].ask(f).text) if re.search(r"/(subaru|mitsubishi)/", u) and CAR.search(u)]
    return out


cc.load_config(os.path.join(ROOT, "cars_config_br.json"))
sites = {s: cc.Site(s) for s in ("chavesnamao", "socarrao", "usadosbr", "webmotors")}
ask("webmotors", "index", index)
ask("usadosbr", "lists", addresses)
for q in ("brand=Subaru", "brand=Mitsubishi&model=Lancer", "brand=Mitsubishi&model=Lancer Evolution"):
    ask("chavesnamao", q, lambda: ads("chavesnamao", f"https://www.chavesnamao.com.br/api/mcp?{q}"))
for m in ("subaru/impreza", "subaru/wrx", "subaru/impreza-wrx", "mitsubishi/lancer", "mitsubishi/lancer-evolution"):
    ask("socarrao", m, lambda: ads("socarrao", f"https://www.socarrao.com.br/{m}"))
cc.load_config(os.path.join(ROOT, "cars_config.json"))
sites["craigslist"] = cc.Site("craigslist")
for _, base in [x for x in cc.SIDE_SEARCHES if x[0] == "craigslist"]:
    ask("craigslist", base.split("//")[1].split(".")[0], lambda: ads("craigslist", base))
print("\nrefused:", cc.REFUSED or "none")
