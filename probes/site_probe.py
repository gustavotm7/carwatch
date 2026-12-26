"""Questions to sites, answered from GitHub's servers (the "probe" workflow, run by hand on any branch), since a site can
answer them differently from a workspace, and some hosts are out of a workspace's reach. Now: how many Webmotors ads are of
cars on the list, whatever their age and gearbox, and how big is the list a phone needs to check a pasted one? Read as the
daily run reads it, a file per make at its pace; nothing is saved."""
import collections
import gzip
import os
import sys
import tempfile
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "collector"))
import car_collector as cc  # noqa: E402

cc.load_config(os.path.join(ROOT, "cars_config_br.json"))
cc.DATA_DIR = tempfile.mkdtemp()
t = time.time()
ads = cc.READERS["webmotors"](cc.Site("webmotors"), "https://www.webmotors.com.br/sitemap/v2/sitemaps-DA-index.xml")
print(f"{time.time() - t:.0f} s;", len(ads), "for the app's list,", len(cc.UP), "ads of cars on the list in all")
cc.save_up("2026-12-26")
raw = open(os.path.join(cc.DATA_DIR, "webmotors_up.json"), "rb").read()
print(len(raw) // 1000, "KB,", len(gzip.compress(raw)) // 1000, "KB on the wire,", raw.count(b"\n"), "lines")
years = collections.Counter(d[:4] for d in cc.UP.values())
print("last edited in", sorted(years.items()), "in the last 7 days:", sum(d >= "2026-12-19" for d in cc.UP.values()))
print("all of the app's list in it:", all(a["id"] in cc.UP for a in ads), "| an MX-5 seen by a search engine:", cc.UP.get("82103726"))
