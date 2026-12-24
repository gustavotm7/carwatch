"""Questions to sites, answered from GitHub's servers (the "probe" workflow, run by hand on any branch), since a site can
answer them differently from a workspace, and some hosts are out of a workspace's reach. Now: does Mobiauto give GitHub its
photos, and how big are the small copies? The whole step runs on a copy of the site; nothing is saved."""
import os
import shutil
import sys
import tempfile
import time

import requests

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
import copy_photos as cp  # noqa: E402

site = os.path.join(tempfile.mkdtemp(), "site")
shutil.copytree(os.path.join(ROOT, "site"), site)
lists = cp.wanted(site)
for name, (_, _, cars) in lists.items():
    print(name, len(cars), "cards with a Mobiauto photo,", sum(len(n) for n in cars.values()), "photos wanted")
some = [n[0] for _, _, c in lists.values() for n in list(c.values())[:6]]
for size in ("q_60,w_480", "q_60,w_640", "q_60,w_800", "q_70,w_1080"):
    got = []
    for n in some:
        r = requests.get(cp.SMALL.format(n).replace("q_60,w_640", size), headers={"User-Agent": cp.UA}, timeout=20)
        got.append((r.status_code, r.headers.get("content-type"), len(r.content) // 1000))
    print(size, got)
t = time.time()
cp.build(site)
print(f"{time.time() - t:.0f} s")
files = [os.path.join(site, "photos", f) for f in os.listdir(os.path.join(site, "photos"))]
print(len(files), "files,", sum(map(os.path.getsize, files)) // max(1, len(files)) // 1000, "KB each on average")
