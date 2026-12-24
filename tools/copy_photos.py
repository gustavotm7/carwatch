"""Small copies of Mobiauto's photos for the published app: python tools/copy_photos.py site

Mobiauto's servers refuse visitors from some countries, Canada among them, so its photos never loaded on Gustavo's phone
while GitHub's servers get them. For the cars whose photo no other site has, the publish step makes small copies in
<site>/photos and points the published lists at them: every photo of an enthusiast car, the first one of a commuter (there
are hundreds). Nothing is saved in the repository; the publish job keeps the copies from one run to the next, and the ones
no car uses any more are deleted. When Mobiauto doesn't answer from here, the lists stay as they were."""
import json
import os
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor

import requests

LISTS = ("cars_br", "cars_br_auto")
MOBI = re.compile(r"mobiauto\.com\.br/images/api/images/v1\.0/(\d+)/")
SMALL = "https://image1.mobiauto.com.br/images/api/images/v1.0/{}/transform/fl_progressive,f_webp,q_60,w_640"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) personal-car-watch"
AT_ONCE, MINUTES, GIVE_UP = 6, 6, 20               # downloads side by side; time allowed; refusals in a row that end it


def fetch(number):
    """One small photo, or None."""
    try:
        r = requests.get(SMALL.format(number), headers={"User-Agent": UA}, timeout=20)
    except requests.RequestException:
        return None
    return r.content if r.status_code == 200 and r.headers.get("content-type", "").startswith("image/") and len(r.content) > 500 else None


def unpack(packed):
    """The gallery's addresses from '<prefix>{}<suffix> tok tok' (the collector's pack_photos)."""
    tpl, *toks = (packed or "").split(" ")
    pre, _, suf = tpl.partition("{}")
    return [pre + t + suf for t in toks if t]


def wanted(site):
    """{list: (its data, its gallery file's data, {car id: [photo numbers]})} for the cars shown with a Mobiauto photo."""
    out = {}
    for name in LISTS:
        path = os.path.join(site, "data", name)
        if not os.path.exists(path + ".json"):
            continue
        with open(path + ".json", encoding="utf-8") as f:
            data = json.load(f)
        more = {}
        if os.path.exists(path + "_photos.json"):
            with open(path + "_photos.json", encoding="utf-8") as f:
                more = json.load(f)
        daily = {n["family"] for n in data.get("names_all") or data.get("names") or [] if n.get("daily")}
        cars = {}
        for c in data["cars"]:
            first = MOBI.search((c.get("photos") or [""])[0])
            if first:
                rest = [] if c["family"] in daily else [m[1] for m in map(MOBI.search, unpack(more.get(c["id"]))) if m]
                cars[c["id"]] = list(dict.fromkeys([first[1]] + rest))
        out[name] = (data, more, cars)
    return out


def copy(numbers, folder, get=fetch):
    """Downloads the missing ones, the cars' first photos first. -> the numbers there is a copy of"""
    os.makedirs(folder, exist_ok=True)
    file = lambda n: os.path.join(folder, n + ".webp")
    have, stop, failed = {n for n in numbers if os.path.exists(file(n))}, time.time() + MINUTES * 60, 0
    todo = [n for n in numbers if n not in have]
    with ThreadPoolExecutor(AT_ONCE) as pool:
        for i in range(0, len(todo), AT_ONCE * 5):
            if time.time() > stop or failed >= GIVE_UP:
                break
            part = todo[i:i + AT_ONCE * 5]
            for n, body in zip(part, pool.map(get, part)):
                failed = 0 if body else failed + 1
                if body:
                    with open(file(n), "wb") as f:
                        f.write(body)
                    have.add(n)
    for f in os.listdir(folder):                         # sold cars' photos go
        if f.endswith(".webp") and f[:-5] not in set(numbers):
            os.remove(os.path.join(folder, f))
    return have


def build(site, get=fetch):
    lists = wanted(site)
    cars = [numbers for _, _, c in lists.values() for numbers in c.values()]
    numbers = list(dict.fromkeys([n[0] for n in cars] + [x for n in cars for x in n[1:]]))
    folder = os.path.join(site, "photos")
    have = copy(numbers, folder, get)
    shown = 0
    for name, (data, more, chosen) in lists.items():
        for c in data["cars"]:
            ids = [n for n in chosen.get(c["id"], []) if n in have]
            if not ids or ids[0] != chosen[c["id"]][0]:
                continue                                 # not its first photo: this card stays as it was
            c["photos"] = [f"photos/{ids[0]}.webp"]
            shown += 1
            if len(ids) > 1:
                more[c["id"]] = "photos/{}.webp " + " ".join(ids[1:])
        for suffix, d in ((".json", data), ("_photos.json", more)):
            if d:
                with open(os.path.join(site, "data", name + suffix), "w", encoding="utf-8") as f:
                    json.dump(d, f, ensure_ascii=False, separators=(",", ":"))
    size = sum(os.path.getsize(os.path.join(folder, f)) for f in os.listdir(folder)) / 1e6
    print(f"Mobiauto photos: {len(have)} of {len(numbers)} copied ({size:.0f} MB), {shown} of {len(cars)} cards show one")


if __name__ == "__main__":
    build(sys.argv[1])
