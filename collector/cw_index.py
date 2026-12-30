"""Cars known only by their address: Webmotors' index for search engines.

Webmotors' own pages refuse automated readers (403), but its robots.txt lists an index of every ad, one file per make,
written again each morning about 09:00 UTC. An address names the make, model, version, gearbox and years:

    /comprar/chevrolet/opala/41-diplomata-se-12v-gasolina-4p-manual/4-portas/1990/46587433

but not the price, km, town or photos. So these cars get no score and stay out of the list and the market figures: the
app shows them apart, each one tap from its ad. Commuters (the config's "daily" cars) are left out: hundreds of FB Civics
without a price help nobody.

Kept in <data-dir>/webmotors.json, so a run can tell a new ad from yesterday's. A second list, webmotors_up.json, has the
number of every ad of a tracked car, commuters, automatics and old ones too, with the day it was posted (the index calls it
lastmod, but it follows the ad number and never moves when a price does): an ad pasted in the app is looked up there each
day, to say when it is gone. Part of car_collector.py (see cw_alerts.py
on how the files share state)."""
from __future__ import annotations

import datetime as dt
import gzip
import json
import os
import re
from urllib.parse import unquote

import car_collector as cc

INDEX_FILE = "webmotors.json"
UP_FILE = "webmotors_up.json"
UP = {}                                            # ad number -> day it was posted, from this run's reading
FILES = {}                                         # make -> how many ads its file had, of any car
INDEX_BASE = "https://www.webmotors.com.br/comprar/"
INDEX_DAYS = 180                                   # an ad posted longer ago is probably forgotten: left out
AUTO_WORDS = re.compile(r"\b(automatico|automatizad\w*|steptronic|tiptronic|selectshift|powershift|multitronic|\w*tronic|dkg|dct|dsg|pdk|cvt|"
                        r"dualogic|easytronic|i ?motion|smg)\b")
FUEL = {"gasolina", "alcool", "flex", "etanol", "diesel", "hibrido", "manual", "eletrico"}


def version_words(slug):
    """'20-mpfi-gls-8v-gasolina-4p-manual' -> '2.0 mpfi gls 8v gasolina 4p manual': the address drops the engine size's
    dot, which the car rules look for (a 2.0 Omega is not the six-cylinder)."""
    return re.sub(r"^(\d)(\d)(?=[a-z]?-)", r"\1.\2", slug).replace("-", " ")


def version_text(slug):
    """'41-diplomata-se-12v-gasolina-4p-manual' -> '4.1 Diplomata SE 12V'."""
    out = [w.upper() if len(w) <= 3 or w == "mpfi" or re.search(r"\d", w) else w.capitalize()
           for w in version_words(slug).split() if w not in FUEL and not re.fullmatch(r"[2-5]p", w)]
    return " ".join(out).replace("T JET", "T-Jet")


def read_address(path):
    """-> (make, model, version, year, ad number) or None. path: what follows /comprar/."""
    p = unquote(path).strip("/").split("/")
    m = re.fullmatch(r"(?:\d{1,4}-)?(\d{4})", p[-2]) if len(p) >= 5 and p[-1].isdigit() else None
    return (p[0], p[1], p[2], int(m[1]), p[-1]) if m else None


def makes():
    """The makes on the car list, as Webmotors' files spell them."""
    return {cc._slug(m.get("make") or m["brand"]) for m in cc.MODELS} | {cc._slug(m["brand"]) for m in cc.MODELS}


def webmotors(site, base):
    """Reader for take_sites: the tracked cars in the index. Any make's file failing fails the whole reading, so that
    a gap in it can't look like cars that were sold."""
    ours = makes()
    files = [f for f in cc.locs(site.ask(base).text) if cc._slug(unquote(f.rsplit("DA-index-", 1)[-1].split(".xml")[0])) in ours]
    if not files:
        raise ValueError("no lists of ads in the index")
    oldest = (dt.date.today() - dt.timedelta(days=INDEX_DAYS)).isoformat()
    out, up, cars, sizes = [], {}, {}, {}              # cars: what each kind of address is, worked out once

    def car_of(make, model, version, year):
        words = version_words(version)
        ident = cc.identify(f"{year} {make} {model} {words}".replace("-", " "), "", year, words)[1]
        if not ident:
            return None
        fam, name = ident[0], ident[2]
        for rx, sub in cc.SPLITS.get(fam, []):             # a trim with its own chip (FA5 Civic Si)
            if re.search(rx, words):
                fam, name = sub["family"], sub["name"]
        return ident[0], fam, name, "manual" not in words.split() and bool(AUTO_WORDS.search(words))
    for f in files:
        raw = site.ask(f).content
        text = (gzip.decompress(raw) if raw[:2] == b"\x1f\x8b" else raw).decode("utf-8", "replace")
        sizes[cc._slug(unquote(f.rsplit("DA-index-", 1)[-1].split(".xml")[0]))] = text.count("<loc>")
        for url, day in re.findall(r"<loc>\s*(.*?)\s*</loc>\s*<lastmod>\s*(\d{4}-\d\d-\d\d)", text):
            ad = read_address(url.split("/comprar/")[-1])
            if not ad:
                continue
            make, model, version, year, number = ad
            if ad[:4] not in cars:
                cars[ad[:4]] = car_of(*ad[:4])
            if not cars[ad[:4]]:
                continue
            up[number] = day
            whole, fam, name, auto = cars[ad[:4]]
            if day < oldest or whole in cc.DAILY or auto and fam not in cc.ALLOW_AUTO:
                continue
            out.append({"id": number, "family": fam, "name": name, "year": year, "version": version_text(version),
                        "trans": "a" if auto else "m", "path": url.split("/comprar/")[-1], "updated": day})
    for kept, new in ((UP, up), (FILES, sizes)):
        kept.clear()
        kept.update(new)
    return out


def _path():
    return os.path.join(cc.DATA_DIR, INDEX_FILE)


def load_index():
    try:
        with open(_path(), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def update_index(ads, today):
    """Today's reading over the last one: an ad keeps the day it was first seen, one no longer listed drops out. first
    is "" for the ads already there on the first reading. A reading with under half the ads is not believed."""
    old = load_index()
    was = {a["id"]: a for a in old.get("ads", [])}
    if len(was) >= 20 and len(ads) < len(was) / 2:
        raise ValueError(f"the index fell from {len(was)} tracked ads to {len(ads)}: last reading kept")
    now = {a["id"]: {**a, "first": was[a["id"]]["first"] if a["id"] in was else (today if old else "")} for a in ads}
    data = {"read": today, "since": old.get("since") or today, "ads": sorted(now.values(), key=lambda a: (a["family"], a["year"], a["id"]))}
    with open(_path(), "w", encoding="utf-8") as f:       # one ad per line: a day's change stays small in the repository
        f.write(json.dumps({k: data[k] for k in ("read", "since")}, ensure_ascii=False)[:-1] + ', "ads": [\n')
        f.write(",\n".join(json.dumps(a, ensure_ascii=False) for a in data["ads"]) + "\n]}\n")
    return data


def check_files(today):
    """One make's file cut short would look like all of its cars sold: such a reading is not believed (for three days at
    most: by then it is how the site is)."""
    try:
        with open(os.path.join(cc.DATA_DIR, UP_FILE), encoding="utf-8") as f:
            old = json.load(f)
    except (OSError, ValueError):
        return
    if (dt.date.fromisoformat(today) - dt.date.fromisoformat(old["read"])).days > 3:
        return
    for make, was in (old.get("files") or {}).items():
        if make in makes() and was >= 20 and FILES.get(make, 0) < was / 2:
            raise ValueError(f"the index of {make} fell from {was} ads to {FILES.get(make, 0)}: last reading kept")


def take_index(ads, stats, today):
    """After the sites were read: stores the reading and counts what is new."""
    check_files(today)
    data = update_index(ads, today)                    # raises when the reading isn't believed: the other list stays too
    save_up(today)
    stats["index"], stats["index_new"] = len(data["ads"]), sum(a["first"] == today for a in data["ads"])


def save_up(today):
    """The ad numbers grouped by the day they were posted, a day per line: most lines stay as they were tomorrow."""
    days = {}
    for number, day in UP.items():
        days.setdefault(day, []).append(number)
    if days:
        with open(os.path.join(cc.DATA_DIR, UP_FILE), "w", encoding="utf-8") as f:
            f.write(f'{{"read": "{today}", "files": {json.dumps(dict(sorted(FILES.items())))}, "days": {{\n' + ",\n".join(f'"{d}": "{" ".join(sorted(n))}"' for d, n in sorted(days.items())) + "\n}}\n")


def index_lines(today):
    """[(model topic, line)] for the ads that appeared in today's reading, for the phone alerts."""
    where, data = cc.topic_of_family(), load_index()
    if data.get("read") != today:
        return []
    return [(where[a["family"]], f'Novo no Webmotors: {a["year"]} {a["name"]}, {a["version"]}' + (" (aut.)" if a["trans"] == "a" else "") + " (pre\u00e7o no an\u00fancio)")
            for a in data["ads"] if a["first"] == today and a["family"] in where]


def export_index(path):
    """The app's file, next to the list (cars_br_index.json): only when there is an index. -> its name or None"""
    data = load_index()
    if not data.get("ads"):
        return None
    out = re.sub(r"\.json$", "", path) + "_index.json"
    with open(out, "w", encoding="utf-8") as f:
        json.dump({"site": "webmotors", "read": data["read"], "since": data["since"], "base": INDEX_BASE, "ads": data["ads"]},
                  f, ensure_ascii=False, separators=(",", ":"))
    return os.path.basename(out)


def export_up(path):
    """The app's copy of that list (cars_br_up.json), fetched only by a phone that keeps a Webmotors ad. -> its name or None"""
    try:
        with open(os.path.join(cc.DATA_DIR, UP_FILE), encoding="utf-8") as f:
            text = f.read()
    except OSError:
        return None
    out = re.sub(r"\.json$", "", path) + "_up.json"
    with open(out, "w", encoding="utf-8") as f:
        f.write(text)
    return os.path.basename(out)


cc.READERS["webmotors"] = webmotors

__all__ = ["AUTO_WORDS", "FILES", "INDEX_DAYS", "UP", "check_files", "export_index", "export_up", "index_lines", "load_index", "read_address", "save_up", "take_index", "update_index", "version_text", "version_words", "webmotors"]
