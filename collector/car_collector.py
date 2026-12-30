#!/usr/bin/env python3
"""
car_collector.py  -  daily used-car watcher + Excel builder  (v2)

What one run does
  1. Starts today's snapshot file  car_listings_YYYYMMDD.csv  (header written first, same file used for
     the whole run) and loads the most recent finished snapshot as yesterday's state.
  2. Re-opens every listing's own page: price change -> prev_price, page gone / replaced by a different
     car -> status 'gone', otherwise last_seen / verified = today. Re-reads the ad text for flags and
     trim, and replaces the photo if the ad now shows a different first photo.
  3. Reads the search pages in SEARCHES (Autotrader, Kijiji, CarPages), opens each listing it has not
     seen before and adds it when it matches one of the cars below with a manual (or conflicting)
     gearbox. Rejected ads are remembered (status 'skip') so they are not opened again every day.
  4. Downloads a small thumbnail per car into .\\photos and embeds it in the workbook (works in any Excel,
     phone previews included). If a download fails, that row falls back to Excel's IMAGE() function.
  5. Fits a fair-price model per car family, then rebuilds used_cars_canada.xlsx (sorted by price).

Usage (normally started by the 'Update now' button in CarWatch.xlsm)
  python car_collector.py                 full run
  python car_collector.py --no-network    only rebuild the workbook from the latest snapshot
  python car_collector.py --selftest      read 3 stored listings + every search page, print what it found

STATUS: the Excel part, the scoring and the bookkeeping are tested offline with mock pages. The page
parsing has NOT been tested against the live sites (they could not be reached from where this was
written). Run --selftest first. A page it cannot read is left as it was; the script only marks a listing
'gone' on a clear signal. Check the sites' terms of use before automating; it waits 2 s between page
requests and makes roughly 250-400 requests a day.
"""
from __future__ import annotations

import argparse
import csv
import unicodedata
import datetime as dt
import glob
import hashlib
import io
import json
import math
import os
import re
import shutil
import sys
import time
from html import unescape

if __name__ == "__main__":
    # Run as a script: run the module copy instead, so this file and cw_fipe / cw_comps / cw_alerts / cw_excel
    # (which reach its state as cc.<name>) share one copy of every setting and table.
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import car_collector
    sys.exit(car_collector.main())

print("CarWatch collector started", dt.datetime.now().strftime("%Y-%m-%d %H:%M"), flush=True)


def _ensure_packages():
    """Install requests / openpyxl / pillow on first use, so no manual pip step is needed."""
    import importlib
    import importlib.util
    import subprocess
    need = [pip for mod, pip in (("requests", "requests"), ("openpyxl", "openpyxl"), ("PIL", "pillow"))
            if importlib.util.find_spec(mod) is None]
    if need:
        print("installing", " ".join(need), "...", flush=True)
        subprocess.call([sys.executable, "-m", "pip", "install", "--disable-pip-version-check", *need])
        importlib.invalidate_caches()


_ensure_packages()

try:
    import requests
except ImportError:  # --no-network still works without it
    requests = None
try:
    from PIL import Image as PILImage
except ImportError:  # without Pillow: no embedded photos, IMAGE() formulas only
    PILImage = None


# --------------------------------------------------------------------------------------------
# Settings
# --------------------------------------------------------------------------------------------
HERE = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = HERE                                    # snapshots, workbook, log (set with --data-dir)
SNAPSHOT_FMT = "car_listings_{:%Y%m%d}.csv"      # one snapshot per day, written from the start of the run
XLSX_NAME = "cars_data.xlsx"                      # CarWatch.xlsm loads this file (Update now button / on open)
PHOTO_DIR = os.path.join(HERE, "photos")         # moved under --data-dir when given
DELAY_S = 2.0                                      # pause between page requests
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) personal-car-watch/2.0"
MAX_NEW_PER_RUN = 80                               # unseen ads opened per run
PAGES_PER_SEARCH = 3                               # result pages read per search, on a site whose pages carry no data we can read
PAGES_JSON = 20                                    # NaPista / Mobiauto: their search data is read directly (stops early)
SEARCH_SEEN = {}                                   # today's search data per ad id
SEARCH_ORDER = {}                                  # Autotrader search -> its ads' ids, newest first
SEARCH_YEARS = {}                                  # Autotrader search -> (first, last) model year of the cars it is there for
SEARCH_BODIES = {}                                 # Autotrader search -> the bodies to ask apart (convertibles among coupes, hatchback Yarises)
AUTO_FOUND = {}                                    # automatics found today for families that allow them
SEARCH_LISTED = set()                              # ad ids on today's Autotrader / Kijiji search pages
REFRESH_SHARE = 0.6                                # re-checks may use this share of the time left while new ads wait
ALLOW_AUTO = set()                                 # families kept with automatics too (Brazil: FB Civic, Yaris sedan)
SPLITS = {}                                        # family -> [(title regex, sub-generation)]: e.g. FA5 Civic Si apart
GEN_BODY = {}                                      # family -> the only body it came in ('body' in the config)
GONE_RECHECK_DAYS = 2                              # keep opening 'gone' ads this long: on 24 Dec 2026 all 24 that returned did so within two days; later, only one that a search lists

# Searches come from cars_config.json (per car, per site). Extra searches can be added here as (source, url).
EXTRA_SEARCHES = []
SEARCHES = []                                       # filled by load_config()
SIDE = {"chavesnamao", "socarrao", "usadosbr", "craigslist", "webmotors"}   # sites read by cw_sites.py, alongside the others
SIDE_SEARCHES = []                                  # their searches, also from the config
DAILY = set()                                       # families the config calls daily drivers
CONFIRM = {}                                        # family -> what its text says when it really is that version ('confirm' in the config)
DOUBT_UNDER = {}                                    # family -> the share of FIPE's price under which an unconfirmed one is probably another version
AREAS = {}                                          # price levels by state or province and town, set by fit_prices (cw_price.py)

# Score settings: written to the Summary tab every day. Change them HERE to make a change stick.
SCORE = {
    "base": 5.0,                       # score of a car priced exactly at its fair price
    "gearbox": {"\u2714 Manual": 0.0, "? Unconfirmed": -0.5, "\u26A0 Conflict": -1.0, "Automatic": 0.0},
    "red": {"Rebuilt title": -3.0, "Salvage title": -4.0, "Accident mentioned": -1.0, "Failed inspection": -2.0, "Theft record": -1.5,
            "Engine trouble": -3.0, "Sold as-is": -1.0, "Needs work": -1.5, "Rust": -0.5, "Gas conversion": -0.5, "Modified": -0.5, "Price hidden": -1.0,
            "Down payment not in price": -2.0, "Goes to auction": -2.0, "Needs a trade-in": -1.0, "Gearbox problem": -1.0, "Clutch slipping": -0.5, "Mileage looks wrong": -0.5,
            "Old ad": -0.5, "Safety extra": -0.25, "Version unconfirmed": -1.0},
    "green": {"Rod bearings done": 1.0, "Subframe reinforced": 0.5, "VANOS/timing done": 0.5,
              "Clutch done": 0.5, "Gearbox serviced": 0.5, "Service records": 0.5, "No accidents stated": 0.5,
              "One owner": 0.5, "Winter stored": 0.5, "No rust stated": 0.25, "Inspection approved": 0.25, "Safety included": 0.25, "Collector plate": 0.25},
    "green_cap": 2.0,
}

MIN_PRICE = 1500                     # below this the ad is not showing a real price ($1 = "call us" / sale pending)
MAX_PRICE = {"CA": 1_000_000, "BR": 8_000_000}   # above this it's a typo ($1,699,000 for a 2004 STI)
COLS = ["listing_id", "source", "family", "gen", "name", "year", "body", "price", "km", "trans",
        "place", "url", "photo_id", "note", "first_seen", "last_seen", "prev_price", "status", "verified",
        "trim", "red_flags", "green_flags", "flags_read", "photo_alt", "desc", "listed", "price_hist", "page_read", "photo_more",
        "gear", "facts", "seller", "geo", "vin"]
# gear: the gearbox as the site's own field states it. facts: what the text adds to the price (price_facts), JSON without its braces.
# geo: "lat,lon" where the site places the ad (Canada). vin: a mark made from the car's VIN, the same for the same car (never the VIN).
# seller: p private, d dealer, where the site says. listed ends in "~" when it was worked out from the ads around it (guess_listed).
# photo_more: the ad's other photos, packed (pack_photos). listed: date the ad went up, as the site states it (Autotrader / Kijiji). price_hist: "date:price;date:price"
# with one entry per price change, starting with the first price CarWatch saw.

UUID = r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
PHOTO_RE = re.compile(r"listing-images/(" + UUID + r")_(" + UUID + r")\.(jpg|jpeg|png|webp)", re.I)
PROV = r"(?:AB|BC|MB|NB|NL|NS|NT|NU|ON|PE|QC|SK|YT)"
PHOTO_BASE = "https://prod.pictures.autoscout24.net/listing-images/"

LINK_RE = {
    "autotrader": re.compile(r"(?:https?://www\.autotrader\.ca)?(/offers/[A-Za-z0-9_\-.%+]+-(" + UUID + r"))"),
    "kijiji": re.compile(r"(?:https?://www\.kijiji\.ca)?(/v-cars-trucks/[A-Za-z0-9_\-.%/]+?/(m?\d{6,12}))(?=[\"'?#\s])"),
    "carpages": re.compile(r"(?:https?://www\.carpages\.ca)?(/used-cars/[a-z\-]+/[a-z\-]+/(\d{4}-[a-z0-9\-]+-\d{5,10}))"),
    "napista": re.compile(r"(?:https?://napista\.com\.br)?(/anuncios/(" + UUID + r"))"),
    "mobiauto": re.compile(r"(?:https?://www\.mobiauto\.com\.br)?(/comprar/carros/[a-z0-9\-]+/[a-z0-9\-]+/[a-z0-9\-]+/"
                           r"\d{4}/[a-z0-9\-]+/detalhes/(\d{5,10}))"),
    "socarrao": re.compile(r"(?:https?://www\.socarrao\.com\.br)?(/[a-z]{2}/[a-z0-9\-]+/[a-z0-9\-]+/[a-z0-9\-]+/(\d{2,10}))\b"),
}
HOSTS = {"autotrader": "https://www.autotrader.ca", "kijiji": "https://www.kijiji.ca",
         "carpages": "https://www.carpages.ca", "napista": "https://napista.com.br",
         "mobiauto": "https://www.mobiauto.com.br"}
JSON_SEARCH = {"napista", "mobiauto"}     # search pages carry the ads as data: unwanted ones are skipped unopened
COUNTRY = {"country": "CA", "currency": "CAD", "links": []}   # from the config file (Brazil: BR / BRL / OLX links)


BODY_CODES = {"hatch": (1, "Hatchback compact"), "conv": (2, "Convertible"), "coupe": (3, "Coupe"), "wagon": (5, "Wagon"), "sedan": (6, "Sedan")}   # Autotrader's


def make_id(source, key):
    return key if source == "autotrader" else f"{source}:{key}"


def id_key(row):
    """The part of the listing id that must still appear in the ad's address after redirects."""
    lid = row["listing_id"]
    if row["source"] == "carpages":
        return lid.rsplit("-", 1)[-1]
    if row["source"] == "chavesnamao":
        return "id-" + lid.split(":")[-1]
    return lid.split(":")[-1]


# --------------------------------------------------------------------------------------------
# Car rules
# --------------------------------------------------------------------------------------------
MODELS = []            # enabled models from cars_config.json
FAMILY_STYLE = {}      # family -> (fill, text, short name, description)
TRIMS = {}             # family -> [version rules, second rules]: [(regex, label)], the first match of each ("RF" + "GT")
NEEDS_TEXT_CONFIRM = set()   # families that also came with SMG/DCT: the data field alone is not enough
COMPS = {}             # family -> sold-price settings (Bring a Trailer page ids, title regex, years, default body)


def load_config(path=None):
    """Read cars_config.json (next to the script, or one folder up) and fill the car rules."""
    global MODELS, SEARCHES, SIDE_SEARCHES
    cands = [path] if path else [os.path.join(HERE, "cars_config.json"), os.path.join(HERE, "..", "cars_config.json")]
    cfg_path = next((c for c in cands if c and os.path.exists(c)), None)
    if not cfg_path:
        raise FileNotFoundError("cars_config.json not found (put it next to car_collector.py)")
    with open(cfg_path, encoding="utf-8") as f:
        cfg = json.load(f)
    MODELS = [m for m in cfg["models"] if m.get("enabled", True)]
    COUNTRY.update(country=cfg.get("country", "CA"), currency=cfg.get("currency", "CAD"),
                   links=[{"model": m["model"], "families": [g["family"] for g in m["generations"]] +
                                                        [sp["family"] for g in m["generations"] for sp in g.get("split", [])],
                           "links": [{"site": s, "url": u} for s, u in m.get("links", [])],
                           "links_auto": [{"site": s, "url": u} for s, u in m.get("links_auto", [])]}
                          for m in MODELS if m.get("links") or m.get("links_auto")])
    FAMILY_STYLE.clear(); TRIMS.clear(); NEEDS_TEXT_CONFIRM.clear(); COMPS.clear(); ALLOW_AUTO.clear(); SPLITS.clear(); GEN_BODY.clear(); DAILY.clear()
    SEARCH_YEARS.clear(); SEARCH_BODIES.clear(); CONFIRM.clear(); DOUBT_UNDER.clear(); MANUAL_ONLY.clear(); AUTO_TRIMS.clear(); MANUAL_TRIMS.clear()
    searches, side, wrong = [], [], {}
    for m in MODELS:
        gens = []
        for g in m["generations"]:
            gens.append(g)
            if g.get("fipe"):                            # FIPE matching rule; split families use their parent's
                FIPE_CFG[g["family"]] = g["fipe"]
                for sp in g.get("split", []):
                    FIPE_CFG[sp["family"]] = g["fipe"]
            for sp in g.get("split", []):               # a trim priced on its own (own chip, own fair price)
                sg = {k: v for k, v in g.items() if k != "split"}
                sg.update(sp)
                SPLITS.setdefault(g["family"], []).append((sp["match"], sg))
                gens.append(sg)
        for g in gens:
            FAMILY_STYLE.setdefault(g["family"], (g.get("color", "#888888").lstrip("#").upper(), "10151C",
                                                  g.get("short", g["name"]), g.get("desc", g["name"])))
            if g.get("trims"):
                TRIMS.setdefault(g["family"], [g["trims"], g.get("trims2", [])])
            if g.get("smg_risk"):
                NEEDS_TEXT_CONFIRM.add(g["family"])
            if g.get("allow_auto"):
                ALLOW_AUTO.add(g["family"])
            if g.get("daily"):
                DAILY.add(g["family"])
            if g.get("confirm"):
                CONFIRM[g["family"]] = g["confirm"]
            if g.get("doubt_under"):
                DOUBT_UNDER[g["family"]] = g["doubt_under"]
            if g.get("manual_only"):
                MANUAL_ONLY.add(g["family"])
            if g.get("auto_trims"):
                AUTO_TRIMS[g["family"]] = tuple(g["auto_trims"])
            if g.get("manual_trims"):
                MANUAL_TRIMS[g["family"]] = tuple(g["manual_trims"])
            if g.get("body"):
                GEN_BODY[g["family"]] = g["body"]
            if g.get("comps"):
                c = COMPS.setdefault(g["family"], {**g["comps"], "years": list(g["years"])})
                c["years"] = [min(c["years"][0], g["years"][0]), max(c["years"][1], g["years"][1])]
        for u in (m.get("searches") or {}).get("autotrader", []):
            mine = [g for g in m["generations"] if g.get("allow_auto")] if "tr_automatic" in u else m["generations"]
            own = [int(y) for y in re.findall(r"modelyear(?:from|to)=(\d{4})", u)]      # a search for the older ones only
            if own:
                mine = [g for g in mine if g["years"][0] <= own[-1] and own[0] <= g["years"][1]]
            elif mine:
                a, b = SEARCH_YEARS.get(u, (9999, 0))
                SEARCH_YEARS[u] = (min([a] + [g["years"][0] for g in mine]), max([b] + [g["years"][1] for g in mine]))
            kinds = SEARCH_BODIES.setdefault(u, [])
            kinds += [b for g in mine for b in ([g["body"]] if g.get("body") else g.get("bodies") or m.get("bodies") or [])]
            wrong[u] = wrong.get(u, set()) | {b for b, (_, label) in BODY_CODES.items() if any(re.search(rx, label.lower()) for rx in m.get("none_body", []))}
        for src, urls in (m.get("searches") or {}).items():
            for u in urls:
                if (src, u) not in searches + side:
                    (side if src in SIDE else searches).append((src, u))
    for u, kinds in SEARCH_BODIES.items():               # every body but the usual one, and those that are not on the list
        uniq = list(dict.fromkeys(kinds))
        SEARCH_BODIES[u] = [b for b in dict.fromkeys(uniq[1:] + sorted(wrong[u] - set(uniq))) if b in BODY_CODES]
    SEARCHES = searches + [s for s in EXTRA_SEARCHES if s not in searches]
    SIDE_SEARCHES = side + [(src, u) for src, urls in (cfg.get("sites") or {}).items() for u in urls]   # whole-site lists, not per car
    return cfg_path


def _norm(text):
    return (text or "").lower().replace("-", " ").replace("_", " ")


def named(m, t):
    """The title or the address says it is this model. t: both, through _norm."""
    return all(re.search(rx, t) for rx in m.get("match", []))


def told(m, t, text):
    """The title stops at the car it is based on ("2019 Subaru WRX", "2005 Mitsubishi Lancer") and the seller's text names
    this one. 'base': what the title must say; 'in_text': how the text begins; 'in_desc': words anywhere in it that only
    this car's ads have (an STI's DCCD)."""
    if not text or not m.get("base") or not re.search(m["base"], t):
        return False
    return bool(re.search(m["in_text"], plain(opening(text))) or m.get("in_desc") and re.search(m["in_desc"], plain(seller_text(text))))


def detect_key(title: str, slug: str, year, ignore_make=False, text=""):
    """-> the matching model (dict) from cars_config.json, or None. text: the seller's own words, where they are known."""
    if year is None:
        return None
    t = _norm(title + " ; " + slug)
    for m in MODELS:
        if m.get("make") and not ignore_make and m["make"].lower() not in t:
            continue
        if not named(m, t) and not told(m, t, text):
            continue
        if any(re.search(rx, t) for rx in m.get("none", [])):
            continue
        if gen_for(m, year, gen_words(m, title, slug, text)):
            return m
    return None


def gen_words(m, title, slug, text=""):
    """The words that tell the generation: the title's and the address's, and how the text begins when only the text names the car."""
    t = _norm(f"{title} ; {slug}")
    return t if named(m, t) or not told(m, t, text) else f"{t} ; {_norm(plain(opening(text)))}"


def identify(title, slug, year, body_raw="", text=""):
    """What an ad is, from its title, address slug, year, the site's body text and the seller's words, the one step the
    collector and the tests share. -> (model, (family, gen, name, body), "") for a car on the list; (model, None, reason)
    when the model is on the list but the body is not (for that year); (None, None, reason) otherwise."""
    title, slug = title or "", slug or ""
    key = detect_key(title, slug, year, text=text)
    if not key:
        return None, None, "not one of the cars on the list"
    if any(re.search(rx, _norm(body_raw)) for rx in key.get("none_body", [])):
        return key, None, f"body not on the list ({body_raw})"          # a hatchback Yaris, a coupe Civic
    words = slug + " " + title
    body = fix_body(key, body_of(body_raw or "", words), words)
    said = gen_words(key, title, slug, text)
    try:
        fam, gen, name = classify(key, year, body, said)
    except ValueError:                                   # a 2012 335i sedan is an F30, not an E90
        return key, None, f"body not on the list for that year ({body})"
    return key, (fam, gen, name, gen_body(gen_for(key, year, said, body), body)), ""


def gen_body(g, body):
    """The body as this generation came ('body_as'): sites call the GR STI hatchback a wagon, or the GD wagon a hatchback."""
    return (g.get("body_as") or {}).get(body, body)


def fix_body(model, body, text=""):
    """Bodies the car never came in (a 'Sedan' 370Z) fall back to the model's own list."""
    allowed = model.get("bodies") or []
    if not allowed or body in allowed:
        return body
    if "conv" in allowed and re.search(r"roadster|convertible|cabrio|spyder|spider", _norm(text)):
        return "conv"
    return allowed[0] if len(allowed) == 1 or body in ("unk", "sedan", "wagon", "hatch") else body


def gen_for(model, year, text="", body=None):
    """The generation an ad belongs to: by year, unless the ad names a generation's chassis code ('code' in the
    config) within a year of its range: a JDM 'S13 Silvia' first registered in 1988, an FD RX-7 sold as a 1992.
    A generation with its own 'bodies' takes only those bodies once the body is known (Z3 M Coupe vs Roadster)."""
    t = _norm(text) if text else ""
    fits = lambda g: ((body is None or not g.get("bodies") or gen_body(g, body) in g["bodies"])
                      and (not g.get("need") or bool(t and re.search(g["need"], t))))   # 'need': a word the ad must have (Si coupe)
    if t:
        for g in model["generations"]:
            if (g.get("code") and g["years"][0] - 1 <= year <= g["years"][1] + 1 and re.search(g["code"], t)
                    and fits(g)):
                return g
    for g in model["generations"]:
        if g["years"][0] <= year <= g["years"][1] and fits(g):
            return g
    return None


def classify(model, year, body, text=""):
    """-> (family, generation/chassis, display name). ValueError: no generation for that year and body."""
    g = gen_for(model, year, text, body)
    if g is None:
        raise ValueError(f"{model['model']} {year} {body}")
    name = (g.get("name_by_body") or {}).get(gen_body(g, body), g["name"])
    return g["family"], name.split(" ")[0], name


def body_of(raw: str, slug: str = "") -> str:
    first = _body_words(slug)                           # title / address words are more reliable than the field
    return first if first != "unk" else _body_words(raw)


def _body_words(t: str) -> str:
    t = (t or "").lower()
    if re.search(r"convertible|cabrio|roadster|cabriolet|convers[i\u00ed]vel", t):
        return "conv"
    if re.search(r"wagon|touring wgn|estate|wgn|sports? wagon|perua", t) or (re.search(r"touring", t) and "bmw" in t):
        return "wagon"
    if re.search(r"coupe|coup\u00e9|\bcpe\b|cup\u00ea", t):
        return "coupe"
    if "sedan" in t or "berline" in t or re.search(r"\bsed[a\u00e3]\b|\bsed\.", t):
        return "sedan"
    if re.search(r"hatch|liftback|fastback|\bhb\b|\b[35] ?(dr|door|portes|portas)\b|\b[35]p\b", t):
        return "hatch"                                  # FK8 Civic Type R, GR STI; a car that never came so falls back
    return "unk"


def ad_slug(source, url):
    """The part of an ad's address that describes the car: Autotrader's titles stop at "2023 Acura Integra", its
    addresses carry the seller's own headline and the site's code for the version ("...-type-s-...-tr17504-...")."""
    return url.rsplit("/", 2)[-2] if source == "kijiji" and url.count("/") > 1 else url.rsplit("/", 1)[-1]


# "Hellcat wheels", "Z06 spoiler", "not a Scat Pack": a part, not the version
PART_OF = re.compile(r"\b(?:not|pas) (?:an?|une?) [\w/.]+(?:[ -]pack)?|\b(?:(?:scat|type|carrera|club|grand) )?[\w/.]+[ -]"
                     r"(?:style[ds]?|look|replica|clone|tribute|conversion|wheels?|rims?|mags|jantes?|rodas|bumpers?|spoiler|aerofolio|wing|"
                     r"kit|badges?|emblems?|seats?|bancos|brakes?|calipers?|exhaust|intake|hood|capot|shifter|springs|fenders?|grille?|"
                     r"diffuser|skirts?)\b", re.I)


def opening(text):
    """How the seller's text begins, where the version is named when the title leaves it out ("2015 Porsche Boxster S...").
    Without the parts named after another version."""
    return PART_OF.sub(" ", re.sub(r"\s+", " ", seller_text(text))[:200])


def trim_of(family, text):
    t = _norm(text)
    found = [next((label for rx, label in rules if re.search(rx, t)), "") for rules in TRIMS.get(family, [])]
    return " ".join(x for x in found if x)


def version_in(family, title, slug, year, text=""):
    """The version an ad names in its title or address, else in the opening of the seller's text. The rules see the year
    as "y2015": every 2015 Genesis Coupe sold in Canada is a 3.8."""
    y = f"y{year} " if year else ""
    return trim_of(family, y + PART_OF.sub(" ", _norm(f"{title} {slug}"))) or (trim_of(family, y + opening(text)) if text else "")


GEAR_ONLY = {"Clutch done": "manual", "Clutch slipping": "manual"}      # no clutch pedal on an automatic


KM_PLACEHOLDER = re.compile(r"^(\d)\1{4,}$|^1234567?8?9?$|^12345$")


# "second owner as of 2019 with 49k km" on a car listed at 8,900; "chassis: ~210,000 km", listed with its new engine's 78,000
KM_TOLD = re.compile(r"\b(?:bought|purchased|acquired|second owner|achete)\b[^.;|]{0,60}?\b(?:with|at|a|avec)\b[^.;|\d]{0,12}(\d{2,3})(?:[ ,.]?(\d{3})|k) ?k(?:m|ilo)"
                     r"|\b(?:chassis|body|carrosserie|caisse)\b[^.;|\d]{0,14}(\d{2,3})(?:[ ,.]?(\d{3})|k) ?k(?:m|ilo)")


def km_told(r):
    """The largest odometer reading the text gives for the car's own past (0: none)."""
    out = 0
    for m in KM_TOLD.finditer(plain(r.get("desc"))):
        a, b = (m.group(1), m.group(2)) if m.group(1) else (m.group(3), m.group(4))
        out = max(out, int(a) * 1000 + int(b or 0))
    return out


def km_flags(rows):
    """'Mileage looks wrong': over 600,000 km, a placeholder (123456, 999999), over 60,000 km a year past 150,000 km, or
    less than the text says it had when bought. The ad stays listed, but its km would bend the fair price of every
    similar car."""
    yr = dt.date.today().year
    for r in rows:
        if r["status"] != "active":
            continue
        red = [f for f in (r.get("red_flags") or "").split("; ") if f and f != "Mileage looks wrong"]
        km = int(r["km"]) if str(r["km"]).isdigit() else 0
        age = max(1, yr - int(float(r["year"])) + 1) if r["year"] else 1
        if km and (km > 600000 or KM_PLACEHOLDER.match(str(km)) or (km > 150000 and km / age > 60000) or km_told(r) > km * 1.3):
            red.append("Mileage looks wrong")
        r["red_flags"] = "; ".join(red)


def gear_flags(rows):
    """Drops the clutch flags from automatics."""
    for r in rows:
        if r.get("trans") == "a":
            for k in ("red_flags", "green_flags"):
                r[k] = "; ".join(f for f in (r.get(k) or "").split("; ") if f and GEAR_ONLY.get(f) != "manual")


# --------------------------------------------------------------------------------------------
# Snapshot files (CSV)
# --------------------------------------------------------------------------------------------
def marker_of(path):
    return os.path.splitext(path)[0] + ".ok"


def latest_snapshot():
    files = sorted(glob.glob(os.path.join(DATA_DIR, "car_listings_*.csv")))
    if not files:
        return None
    done = [f for f in files if os.path.exists(marker_of(f))]
    if done:
        return done[-1]

    def n_rows(f):
        with open(f, newline="", encoding="utf-8") as fh:
            return sum(1 for _ in fh)
    return max(files, key=lambda f: (n_rows(f), f))   # no finished marker anywhere: take the fullest file


def load_rows(path):
    if not path:
        return []
    with open(path, newline="", encoding="utf-8") as f:
        rows = [{c: r.get(c, "") or "" for c in COLS} for r in csv.DictReader(f)]
    # v2 could not read the year on Autotrader ad pages and wrongly rejected their ads: give those a second look
    return [r for r in rows if not (r["status"] == "skip" and r["source"] == "autotrader"
                                    and not re.search(r"\[v[3-6]\]$", r["note"]))]


SKIP_TAG = "[v6]"                                    # bumped when the car list grows: older rejections get a second look


def only_manual(slug):
    """A Kijiji address naming a car that only came with a manual; without a year, every generation of its model must have."""
    y = re.search(r"\b(19[5-9]\d|20[0-3]\d)\b", _norm(slug))
    if y:
        res = identify("", slug, int(y.group(1)))[1]
        sg = split_of(res[0], "", slug) if res else None
        return bool(res) and (sg["family"] if sg else res[0]) in MANUAL_ONLY
    t = _norm(slug)
    m = next((m for m in MODELS if named(m, t) and not any(re.search(rx, t) for rx in m.get("none", []))), None)
    return bool(m) and all(x["family"] in MANUAL_ONLY for g in m["generations"] for x in [g] + g.get("split", []))


def recheck_old_skips(rows):
    """Ads rejected before the current SKIP_TAG get one second look when the rules changed in their favour:
    'not one of the cars on the list' whose address names a car tracked now (a Kijiji address with a year must fit a
    generation: a 1987 Supra is an A70 now; one without a year, as on Autotrader, must name a model marked "recheck"),
    and Kijiji ads rejected for the gearbox whose title says manual, or whose car only came with one (a Civic Si)."""
    keep, n = [], 0
    for r in rows:
        if (r["status"] == "skip" and r["note"].startswith("automatic") and not r["note"].endswith(SKIP_TAG)
                and r["source"] == "kijiji"
                and (re.search(r"\bmanu[ae]l|\b[56] ?(mt|spd|speed)\b|\bstick\b", _norm(ad_slug("kijiji", r["url"]))) or only_manual(ad_slug("kijiji", r["url"])))):
            n += 1                                       # '2013 Mazda Miata GS manual': the title says manual now counts
            continue
        if r["status"] == "skip" and r["note"].startswith("not one of the cars") and not r["note"].endswith(SKIP_TAG):
            slug = ad_slug(r["source"], r["url"])
            t = _norm(slug)
            y = re.search(r"\b(19[5-9]\d|20[0-3]\d)\b", t)
            if y:
                again = detect_key(slug, "", int(y.group(1)), ignore_make=True) is not None
            else:
                again = any(m.get("recheck") and all(re.search(rx, t) for rx in m.get("match", []))
                            and not any(re.search(rx, t) for rx in m.get("none", [])) for m in MODELS)
            if again:
                n += 1
                continue
        keep.append(r)
    return keep, n


class Snapshot:
    """Today's CSV: created (header only) when the run starts, then written row by row."""

    def __init__(self, path):
        self.path = path
        if os.path.exists(path):
            shutil.copy2(path, path + ".bak")           # same-day rerun: keep a copy of what was there
        if os.path.exists(marker_of(path)):
            os.remove(marker_of(path))                  # not "finished" until the run completes
        self.fh = open(path, "w", newline="", encoding="utf-8")
        self.w = csv.DictWriter(self.fh, fieldnames=COLS, extrasaction="ignore")
        self.w.writeheader()
        self.fh.flush()

    def add(self, row):
        self.w.writerow(row)
        self.fh.flush()

    def finish(self):
        self.fh.close()
        with open(marker_of(self.path), "w") as f:
            f.write(dt.datetime.now().isoformat(timespec="seconds") + "\n")


# --------------------------------------------------------------------------------------------
# Web access and page parsing
# --------------------------------------------------------------------------------------------
_last_request = [0.0]


DEADLINE = [0.0]                                   # --max-minutes: past this time, no more pages are opened


def time_up():
    return bool(DEADLINE[0]) and time.time() > DEADLINE[0]


REFUSED = {}                                       # site -> requests refused today (403 / 429 / 503): health check


def count_refusal(url, r):
    if getattr(r, "status_code", None) in (403, 429, 503):
        host = re.sub(r"^www\.", "", url.split("/")[2]) if url.count("/") >= 2 else url
        REFUSED[host] = REFUSED.get(host, 0) + 1


def fetch(sess, url, delay=None):
    """GET with a pause between requests; returns a Response or None."""
    wait = (DELAY_S if delay is None else delay) - (time.time() - _last_request[0])
    if wait > 0:
        time.sleep(wait)
    err = None
    for attempt in range(2):
        try:
            r = sess.get(url, timeout=30, allow_redirects=True)
            _last_request[0] = time.time()
            count_refusal(url, r)
            return r
        except Exception as e:  # network error
            _last_request[0] = time.time()
            err = e
            time.sleep(3)
    print("   request failed:", url[:90], "-", err)
    return None


def to_int(v):
    if v is None:
        return None
    if isinstance(v, (int, float)):
        return int(round(v))
    s = str(v).strip().replace(",", "")
    m = re.fullmatch(r"\$?\s*(\d+)\.\d+", s)
    if m:
        return int(m.group(1))
    d = re.sub(r"[^\d]", "", s)
    return int(d) if d else None


def _walk(o):
    if isinstance(o, dict):
        yield o
        for v in o.values():
            yield from _walk(v)
    elif isinstance(o, list):
        for v in o:
            yield from _walk(v)


def html_text(html):
    h = re.sub(r"(?is)<(script|style|noscript)[^>]*>.*?</\1>", " ", html)
    h = re.sub(r"(?s)<[^>]+>", "\n", h)
    h = unescape(h)
    h = re.sub(r"[ \t\r\f\v\u00a0]+", " ", h)
    return re.sub(r"\n\s*", "\n", h).strip()


def parse_listing(html):
    """Best-effort read of one listing page. Returns a dict (maybe with few keys); never raises."""
    info, ld_imgs = {}, []
    try:
        for m in re.finditer(r'(?is)<script[^>]+type=["\']application/ld\+json["\'][^>]*>(.*?)</script>', html):
            try:
                data = json.loads(m.group(1))
            except ValueError:
                continue
            for o in _walk(data):
                cu = o.get("contentUrl")                  # Kijiji: one ImageObject per photo ('url' is the ad's own)
                if isinstance(cu, str) and cu.startswith("https://") and cu not in ld_imgs:
                    ld_imgs.append(cu)
                if "price" in o and ("priceCurrency" in o or "Offer" in str(o.get("@type"))):
                    info.setdefault("price", to_int(o["price"]))
                if "mileageFromOdometer" in o:
                    mo = o["mileageFromOdometer"]
                    val = to_int(mo.get("value") if isinstance(mo, dict) else mo)
                    if val is not None and isinstance(mo, dict) and str(mo.get("unitCode", "")).upper() == "SMI":
                        val = int(val * 1.609)
                    info.setdefault("km", val)
                if "vehicleTransmission" in o:
                    info.setdefault("trans_field", str(o["vehicleTransmission"]))
                if "bodyType" in o:
                    info.setdefault("body_raw", str(o["bodyType"]))
                for k in ("vehicleModelDate", "modelDate", "productionDate"):
                    if k in o and to_int(str(o[k])[:4]):
                        info.setdefault("year", to_int(str(o[k])[:4]))
                if o.get("addressLocality"):
                    info.setdefault("place", f"{o['addressLocality']}, {o.get('addressRegion', '')}".strip(", "))
                if o.get("name") and any(t in str(o.get("@type")) for t in ("Car", "Vehicle", "Product")):
                    info.setdefault("title", str(o["name"]))
                    if isinstance(o.get("description"), str) and len(o["description"]) > 40:
                        info.setdefault("desc", o["description"])
                    img = o.get("image")
                    if isinstance(img, list) and img:
                        info.setdefault("images", [x.get("contentUrl") or x.get("url") if isinstance(x, dict) else x
                                                   for x in img])
                        img = img[0]
                    if isinstance(img, dict):
                        img = img.get("url") or img.get("contentUrl")
                    if isinstance(img, str) and img.startswith("http"):
                        info.setdefault("image", img)
    except Exception:
        pass
    if ld_imgs and not info.get("images"):
        info["images"] = ld_imgs

    try:                                                # Autotrader: full ad data in the Next.js data block
        m = re.search(r'(?is)<script[^>]+id=["\']__NEXT_DATA__["\'][^>]*>(.*?)</script>', html)
        ld = json.loads(m.group(1))["props"]["pageProps"].get("listingDetails") if m else None
        if isinstance(ld, dict):
            veh = ld.get("vehicle") or {}
            raw = veh.get("rawData") or {}
            if ld.get("description"):
                d0 = re.sub(r"(?i)<br\s*/?>|</li>|</p>", "\n", str(ld["description"]))
                info["desc"] = unescape(re.sub(r"<[^>]+>", " ", d0)).strip()
            if veh.get("modelYear"):
                info["year"] = to_int(veh["modelYear"])
            if veh.get("transmissionType"):
                info["trans_field"] = str(veh["transmissionType"])
            bt = ((raw.get("bodyType") or {}).get("raw") if isinstance(raw.get("bodyType"), dict) else None) or veh.get("bodyType")
            if bt:
                info["body_raw"] = str(bt)
            imgs = ld.get("images") or []
            if imgs and isinstance(imgs[0], str):
                info["image"] = imgs[0]
                info["images"] = imgs
            if re.match(r"\d{4}-\d{2}-\d{2}", str(ld.get("createdTimestampWithOffset") or "")):
                info["listed"] = str(ld["createdTimestampWithOffset"])[:10]
    except Exception:
        pass
    try:                                                # NaPista ('offer') / Mobiauto ('deal'): ad data in the page
        m = re.search(r'(?is)<script[^>]+id=["\']__NEXT_DATA__["\'][^>]*>(.*?)</script>', html)
        pp = json.loads(m.group(1))["props"]["pageProps"] if m else {}
        info.update(br_ad(pp))
    except Exception:
        pass
    side = {}
    try:                                                # Chaves na Mao, SoCarrao, UsadosBR, Craigslist
        side = side_ad(html)
        info.update(side)
    except Exception:
        pass
    if "listed" not in info:                            # Kijiji: date the ad was posted (sortingDate moves on bumps)
        m = re.search(r'"activationDate"\s*:\s*"(\d{4}-\d{2}-\d{2})', html)
        if m:
            info["listed"] = m.group(1)
    page_title = re.search(r"(?is)<title[^>]*>(.*?)</title>", html)
    page_title = unescape(re.sub(r"\s+", " ", page_title.group(1))).strip() if page_title else ""
    if page_title and not re.search(r"\b(19[89]\d|20[0-3]\d)\b", info.get("title") or ""):
        info["title"] = side.get("title") or page_title.split("|")[0].strip() or info.get("title")   # Autotrader: "2008 BMW M3 | $ ..."
    og = re.search(r'<meta[^>]+property=["\']og:image["\'][^>]+content=["\']([^"\']+)', html, re.I) or \
        re.search(r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+property=["\']og:image', html, re.I)
    if og and not side.get("image") and re.search(r"\.(jpe?g|png|webp)|/images/", og.group(1), re.I):
        info["image"] = unescape(og.group(1))         # Kijiji: JSON-LD 'image' can be the ad's own address

    text = html_text(html)
    info["text"] = text
    if info.get("price") is None:
        m = re.search(r'(?:product:price:amount|og:price:amount)["\'][^>]*content=["\']([\d.,]+)', html, re.I)
        if m:
            info["price"] = to_int(m.group(1))
    if info.get("price") is None:
        m = re.search(r"\$\s?(\d{1,3}(?:,\d{3})+|\d{4,6})\b", text)
        if m:
            info["price"] = to_int(m.group(1))
    if info.get("km") is None:
        m = re.search(r"(?:Mileage|Kilom[e\u00e8]trage|Odometer)\s*:?\s*([\d][\d,\s.]{2,9}?)\s*km", text, re.I)
        if m:
            info["km"] = to_int(m.group(1))
    if info.get("trans_field") is None:
        m = re.search(r"Transmission\s*:?\s*([A-Za-z][A-Za-z0-9\- /()]{2,30})", text)
        if m:
            info["trans_field"] = m.group(1).strip()
    if info.get("body_raw") is None:
        m = re.search(r"Body (?:type|style)\s*:?\s*([A-Za-z][A-Za-z\- ]{2,25})", text, re.I)
        if m:
            info["body_raw"] = m.group(1).strip()
    if info.get("title") is None:
        m = re.search(r"(?is)<h1[^>]*>(.*?)</h1>", html) or re.search(r"(?is)<title[^>]*>(.*?)</title>", html)
        if m:
            info["title"] = re.sub(r"\s+", " ", unescape(re.sub(r"<[^>]+>", " ", m.group(1)))).strip()
    if info.get("year") is None and info.get("title"):
        m = re.search(r"\b(19[89]\d|20[0-3]\d)\b", info["title"])
        if m:
            info["year"] = int(m.group(1))
    if info.get("place") is None:
        m = re.search(r"([A-Z][\w.'\- ]{2,30}),\s?(" + PROV + r")\b", text[:1500])
        if m:
            info["place"] = f"{m.group(1).strip()}, {m.group(2)}"
    if not info.get("desc"):
        dm = re.search(r"(?:Vehicle Description|Description)\s*\n(.{40,3000})", text, re.S)
        if dm:
            info["desc"] = dm.group(1)
    if not info.get("desc"):                            # description stored as JSON in the page (Kijiji, CarPages)
        cands = [m.group(1) for m in re.finditer(r'"description"\s*:\s*"((?:[^"\\]|\\.){40,5000})"', html)]
        if cands:
            try:
                info["desc"] = json.loads('"' + max(cands, key=len) + '"')
            except ValueError:
                info["desc"] = max(cands, key=len)
    if re.match(r"(Encontre n|N)o Chaves na M\u00e3o", info.get("desc") or ""):
        info["desc"] = ""                               # the site's own sentence, not the seller's text
    if not info.get("image"):
        m = re.search(r'<meta[^>]+property=["\']og:image["\'][^>]+content=["\']([^"\']+)', html, re.I) or \
            re.search(r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+property=["\']og:image', html, re.I)
        if m:
            info["image"] = unescape(m.group(1))
    return info


def _place(city, uf):
    city = (city or "").strip()
    if city.isupper():
        city = " ".join(w if i == 0 or w not in ("de", "da", "do", "das", "dos", "e") else w
                        for i, w in enumerate(city.title().split()))
        city = re.sub(r"(?<=\s)(De|Da|Do|Das|Dos|E)(?=\s)", lambda m: m.group(1).lower(), city)
    return ", ".join(x for x in (city, (uf or "").strip()) if x)


def br_ad(pp):
    """Ad fields from a NaPista ('offer') or Mobiauto ('deal') page. Prices/km are numbers in the data."""
    info = {}
    off, deal = pp.get("offer"), pp.get("deal")
    if isinstance(off, dict) and isinstance(off.get("offer"), dict):
        off = off["offer"]                              # some pages nest the ad one level down
    if isinstance(off, dict) and off.get("id"):
        loc = off.get("location") or {}
        info.update(title=f'{off.get("modelYear", "")} {off.get("versionName", "")}'.strip(),
                    price=to_int(off.get("price")), km=to_int(off.get("mileage")), year=to_int(off.get("modelYear")),
                    trans_field=str((off.get("transmissionType") or {}).get("name") or ""),
                    place=_place(loc.get("city"), loc.get("uf")), status=str(off.get("status") or ""))
        if off.get("description"):
            info["desc"] = str(off["description"]).replace("\\n", "\n")
        if re.match(r"\d{4}-\d{2}-\d{2}", str(off.get("createdDate") or "")):
            info["listed"] = str(off["createdDate"])[:10]
        ph = sorted(off.get("photos") or [], key=lambda x: x.get("order", 0))
        if ph and str(ph[0].get("url", "")).startswith("https://"):
            info["image"] = ph[0]["url"]
            info["images"] = [x.get("url") for x in ph]
        info["body_raw"] = str(off.get("versionName") or "")
    elif isinstance(deal, dict) and deal.get("id"):
        info.update(title=" ".join(str(x) for x in (deal.get("modelYear"), deal.get("makeName"), deal.get("modelName"),
                                                     deal.get("trimName"), deal.get("bodystyleName")) if x),
                    price=to_int(deal.get("price")), km=to_int(deal.get("km")), year=to_int(deal.get("modelYear")),
                    trans_field=str(deal.get("transmissionName") or ""), body_raw=str(deal.get("bodystyleName") or ""),
                    place=_place(deal.get("dealerCity"), deal.get("dealerState")))
        if deal.get("comments"):
            info["desc"] = str(deal["comments"])
        imgs = pp.get("images") or []
        if imgs and str(imgs[0].get("imageSrc", "")).startswith("https://"):
            info["image"] = imgs[0]["imageSrc"]
            info["images"] = [x.get("imageSrc") for x in imgs if isinstance(x, dict)]
    return {k: v for k, v in info.items() if v not in (None, "")}


AUTO_IN_TITLE = re.compile(r"\baut\b|\baut\.|\bauto\b|autom[a\u00e1]tic|automatizad|\bcvt\b|tiptronic|steptronic|\bdct\b|\bsmg\b", re.I)


def is_auto_gear(gear):
    return bool(AUTO_IN_TITLE.search(gear or "")) and not re.search(r"manual|\bmec", gear or "", re.I)


def resync_families(rows):
    """Saved ads follow the car list, as new ones do: a generation renamed or re-cut (NSX 91-01 became NA1 / NA2), a model its
    ad no longer fits (a Mini 'Cooper 1.6 S' is a Cooper S, not a Cooper 1.6), a car added later (the STIs among the WRXs), a
    body the generation didn't have before (an STI wagon was a sedan)."""
    n, model_of = 0, {}
    for m in MODELS:
        for g in m["generations"]:
            for fam in [g["family"]] + [sp["family"] for sp in g.get("split", [])]:
                model_of.setdefault(fam, m)
    for r in rows:
        if not r["family"] or not str(r["year"]).isdigit():
            continue
        slug, title = ad_slug(r["source"], r["url"]), r["note"].split("; gone ")[0]
        key, ident, _ = identify(title, slug, int(r["year"]), (BODY_CODES.get(r["body"]) or ("", ""))[1], r.get("desc") or "")
        if not ident:
            continue
        new = {**r, **dict(zip(("family", "gen", "name", "body"), ident))}
        if key is not model_of.get(r["family"]):
            new["trim"] = version_in(new["family"], title, slug, r["year"], r.get("desc") or "")
        else:                                            # the same model: only the body, of the same car
            apply_split(new)
            if new["family"] != r["family"] or (new["name"], new["body"]) == (r["name"], r["body"]):
                continue
        r.update(new)
        n += 1
    return n


def regear(rows):
    """Brazil's ads are mostly confirmed without opening their pages: the gearbox is worked out again from what is kept
    ("Lxr 2.0 Aut." with the site's field on manual). Ads whose page was read since carry that field ('gear')."""
    n = 0
    for r in rows:
        if r["status"] != "active" or r.get("gear") or r["source"] not in JSON_SEARCH | SIDE or r["trans"] not in ("m", "c", "u"):
            continue
        t = classify_trans(r["family"], "manual", r.get("desc"), r["note"].split("; gone ")[0], r["trim"])
        n += t != r["trans"]
        r["trans"] = t
    return n


def resync_versions(rows):
    """Saved ads get the version today's rules read in them. -> how many changed."""
    n = 0
    for r in rows:
        if r["family"] in TRIMS and r["status"] in ("active", "gone", "unverified"):
            t = version_in(r["family"], r["note"].split("; gone ")[0], ad_slug(r["source"], r["url"]), r["year"], r.get("desc"))
            if t and t != r["trim"]:
                r["trim"] = t
                n += 1
    return n


SOLD_TEXT_DAYS = 14                                # an ad gone this long loses its text and extra photos (its flags stay)


def drop_sold_text(rows, today):
    n = 0
    for r in rows:
        if (r["status"] == "gone" and (r.get("desc") or r.get("photo_more")) and d(r["last_seen"])
                and (today - d(r["last_seen"])).days > SOLD_TEXT_DAYS):
            r["desc"] = r["photo_more"] = ""
            n += 1
    return n


def drop_by_text(rows):
    """Ads whose own words say they are something else come off the list: a wanted ad, a hardtop sold alone, a "Punto
    T-Jet" whose text describes a Punto Attractive (dealers pick the wrong version from the site's list). 'none_desc' looks
    in the whole text, 'none_text' where the seller names the car, at its start. A version that belongs to a tracked
    model goes back to it ('back_to' when it isn't that car's split): a "Civic Si" described as an LXS is an LXS. 'other_models': the maker's other cars, which count
    only when the text doesn't name this one (a Chevette with Monza pistons is a Chevette). -> [(row, why)]."""
    pats, owners = {}, {}
    for m in MODELS:
        for g in m["generations"]:
            for x in [g] + g.get("split", []):
                back = g if x is not g else next((o for o in m["generations"] if o["family"] == x.get("back_to")), None)
                pats[x["family"]] = (m, m.get("none_desc") or [], x.get("none_text"), back)
                owners.setdefault(x["family"], []).append(m)
    out = []
    for r in rows:
        if r["status"] not in ("active", "unverified") or r["family"] not in pats:
            continue
        model, whole, start, parent = pats[r["family"]]
        title, why = r["note"].split("; gone ")[0], ""
        slug = ad_slug(r["source"], r["url"]) if r.get("url") else ""
        name = _norm(f"{title} ; {slug}")                # a rule that came later: a 911 whose address says GT3
        if all(any(re.search(rx, name) for rx in m.get("none", [])) for m in owners[r["family"]]) and str(r["year"]).isdigit() \
                and not detect_key(title, slug, int(r["year"]), text=r.get("desc") or ""):
            why = "not one of the cars on the list"
        if not why and r["source"] in ("kijiji", "craigslist"):
            why = not_a_car(title, r.get("desc"))
        if not why and ALREADY_SOLD.search(plain(f"{title} | {slug.replace('-', ' ')}")):
            why = "already sold"
        text = plain(seller_text(r.get("desc")))
        if not why and text and any(re.search(x, _norm(text)) for x in whole):
            why = "description names another version"
        head = PART_OF.sub(" ", text[:260])
        if not why and head and model.get("other_models") and re.search(model["other_models"], head) \
                and not all(re.search(rx, head) for rx in model["match"]):         # a Monza ad describing a Chevette
            why = "its text names another car"
        if not why and head and start and re.search(start, head):
            if parent:
                r["family"], r["trim"] = parent["family"], trim_of(parent["family"], head)
                nm = (parent.get("name_by_body") or {}).get(r["body"], parent["name"])
                r["gen"], r["name"] = nm.split(" ")[0], nm
                out.append((r, "back to " + nm))
                continue
            why = "its text names another version"
        if why:
            r["status"], r["note"] = "skip", (r["note"] + "; " + why).strip("; ")
            out.append((r, why))
    return out


def family_of(key, year, title):
    try:
        return classify(key, year, fix_body(key, body_of("", title), title), title)[0]
    except Exception:
        return ""


def photo_of(row, html, info):
    """Autotrader: '<listing>_<image>[.ext]' (first photo of THIS listing). Others: full image URL."""
    if row["source"] == "autotrader":
        for m in PHOTO_RE.finditer(html):
            if m.group(1) == row["listing_id"]:
                ext = m.group(3).lower()
                return f"{m.group(1)}_{m.group(2)}" + ("" if ext in ("jpg", "jpeg") else "." + ext)
        return ""
    img = info.get("image") or ""
    return img if img.startswith("https://") else ""


MAX_PHOTOS = 12                                    # photos kept per ad (the first one included)
IMG_URL = re.compile(r"\.(jpe?g|png|webp)\b|/images?/|/photos?/|rule=", re.I)


def page_photos(row, html, info):
    """Every photo of the ad on its page, in the site's order: Autotrader ids, other sites' image addresses."""
    out = []
    if row["source"] == "autotrader":
        for m in PHOTO_RE.finditer(html):
            if m.group(1) == row["listing_id"]:
                ext = m.group(3).lower()
                out.append(f"{m.group(1)}_{m.group(2)}" + ("" if ext in ("jpg", "jpeg") else "." + ext))
    else:
        out = [u for u in info.get("images") or [] if isinstance(u, str) and u.startswith("https://")
               and IMG_URL.search(u) and u != row["url"]]
        if row["source"] == "kijiji":                   # one size for all, as the first photo is stored
            out = kijiji_gallery(html, id_key(row)) or [u.split("?")[0] + "?rule=kijijica-960-jpg" if "media.kijiji.ca" in u else u for u in out]
    return list(dict.fromkeys(out))


def pack_photos(photos):
    """'<prefix>{}<suffix> tok tok ...': the extra photos (all but the first) as the part of their address that
    differs, so a dozen addresses cost little more than one. '' when there is only one photo."""
    photos = [p for p in dict.fromkeys(photos) if p and " " not in p and "{}" not in p][:MAX_PHOTOS]
    if len(photos) < 2:
        return ""
    pre = os.path.commonprefix(photos)
    suf = os.path.commonprefix([p[len(pre):][::-1] for p in photos])[::-1]
    while pre and pre[-1].isalnum():                    # cut at a separator, so tokens are whole ids
        pre = pre[:-1]
    while suf and suf[0].isalnum():
        suf = suf[1:]
    toks = [p[len(pre):len(p) - len(suf)] for p in photos[1:]]
    if not all(toks):
        return ""
    return f"{pre}{{}}{suf} " + " ".join(toks)


def unpack_photos(packed):
    """-> the extra photos' ids / addresses."""
    if not packed or " " not in packed:
        return []
    tpl, *toks = packed.split(" ")
    pre, _, suf = tpl.partition("{}")
    return [pre + t + suf for t in toks if t]


ONE_PHOTO = "1"                                    # photo_more of an ad known to have a single photo


def set_photos(row, photos, complete=True):
    """The ad's other photos, after its first (photo_id). Keeps what it had when the page shows none. complete:
    the list is the ad's whole set (its page, Mobiauto's search data), so one photo means the ad has only one;
    NaPista's search data shows only the first, which says nothing."""
    first = row.get("photo_id") or ""
    rest = [p for p in photos if p != first]
    if rest:
        row["photo_more"] = pack_photos([first or rest[0]] + rest)
    elif photos and complete:
        row["photo_more"] = ONE_PHOTO


GONE_TEXT = re.compile(r"no longer available|has been sold|listing (?:has )?(?:expired|been removed)|"
                       r"ad (?:is no longer|has been deleted)|n.est plus disponible|annonce (?:a expir|est expir)|"
                       r"P\u00e1gina n\u00e3o encontrada|posting has (?:been deleted|expired)", re.I)
SOLD_PAGE = re.compile(r"ve\u00edculo desta p\u00e1gina foi vendido", re.I)      # Chaves na Mao, far below its menus
STALE_DAYS = 14                                    # an ad nobody could confirm for this long isn't shown as for sale


def same_odometer(row, km):
    """The ad still shows this car's km (or its miles, for an ad that gives miles as km)."""
    own = int(row["km"])
    return abs(km - own) <= 2000 or "Odometer in miles" in row.get("red_flags", "") and abs(km * 1.609 - own) <= 2000


def check_listing(sess, row):
    """-> ('ok', info) | ('gone', reason) | ('fail', reason)"""
    r = fetch(sess, row["url"])
    if r is None:
        return "fail", "no response"
    if r.status_code in (404, 410):
        return "gone", f"HTTP {r.status_code}"
    if r.status_code != 200:
        return "fail", f"HTTP {r.status_code}"
    final = r.url.split("?")[0]
    if row["source"] == "autotrader":
        if row["listing_id"] not in final:
            return "gone", "redirected to a search page (ad removed)"
    elif row["source"] in ("kijiji", "carpages", "napista", "chavesnamao", "socarrao", "usadosbr") and id_key(row) not in final:
        return "gone", "redirected away from the ad"
    elif row["source"] == "mobiauto" and f"/detalhes/{id_key(row)}" not in final:
        return "gone", "redirected away from the ad"
    info = parse_listing(r.text)
    if info.get("status") and info["status"].upper() not in ("PUBLISHED", "ACTIVE", "ONLINE"):
        return "gone", f"ad status {info['status']}"
    if info.get("price") is None and (GONE_TEXT.search(info.get("text", "")[:6000]) or SOLD_PAGE.search(info.get("text", ""))):
        return "gone", "page says the listing is no longer available"
    if info.get("price") is None and row["source"] == "kijiji" and kijiji_no_price(r.text, id_key(row)):
        info["price"] = 0                                # still for sale, "please contact": the last price stays, with a warning
    if info.get("price") is None:
        return "fail", "could not read the price from the page"
    if info.get("km") and row["km"] and not same_odometer(row, info["km"]):
        return "gone", f"odometer now {info['km']} km: a different car on the same address"
    info["_html"] = r.text
    return "ok", info


def read_gear(row, title, desc):
    """The gearbox, from the site's own field and the ad's words. A car becomes an automatic only when the words say so."""
    if row.get("gear") and row["trans"]:
        t = classify_trans(row["family"], row["gear"], desc, f'{title} {ad_slug(row["source"], row["url"])}', row.get("trim", ""))
        if t != "a" or row["trans"] == "a" or gear_words(seller_text(desc))[1] == 2:
            row["trans"] = t


def apply_page_details(row, info, today):
    """Flags, trim and photo from a freshly read page (only overwrite when the page gave something)."""
    desc = seller_text(info.get("desc"))
    title = info.get("title") or (row.get("note") or "").split("; gone ")[0]
    row["flags_read"] = today
    if len(desc) >= 15:
        kept = [f for f in (row.get("red_flags") or "").split("; ") if f == "Odometer in miles"]
        red, green = flags_of(title + "\n" + desc)
        row["red_flags"], row["green_flags"] = "; ".join([red] * bool(red) + kept), green
        row["desc"] = re.sub(r"\s+", " ", desc).strip()[:700]
        facts = price_facts(title + ". " + desc, row["price"]) if row.get("price") else {}
        if info.get("finance") and not facts.get("cash"):   # the site marks the price as only with the dealer's financing
            facts["cash"] = info["was"] if row.get("price") and int(row["price"]) * 1.004 < (info.get("was") or 0) <= int(row["price"]) * 1.1 else 0
        row["facts"] = json.dumps(facts, separators=(",", ":")).strip("{}")
        km = km_from_miles(title + ". " + desc, info.get("km"))
        if km:                                            # the ad gives its miles as km
            row["km"], row["red_flags"] = str(km), "; ".join(x for x in (red, "Odometer in miles") if x)
    elif NO_TEXT.match(plain(row.get("desc"))):
        row["desc"] = ""                                  # the site's own sentence, saved before it was told apart
    if info.get("trans_field"):
        row["gear"] = str(info["trans_field"])[:40]
    read_gear(row, title, info.get("desc", ""))
    t = version_in(row["family"], info.get("title") or "", ad_slug(row["source"], row["url"]), row["year"], row.get("desc"))
    if t:
        row["trim"] = t
    pid = photo_of(row, info.get("_html", ""), info)
    if pid and pid != row["photo_id"]:
        row["photo_id"], row["photo_alt"] = pid, ""
    set_photos(row, page_photos(row, info.get("_html", ""), info))
    ls = info.get("listed")
    if ls and "2000-01-01" <= ls <= today:
        row["listed"] = min(ls, row["listed"]) if row.get("listed") and not row["listed"].endswith(GUESS) else ls


def hist_points(text):
    pts = []
    for part in (text or "").split(";"):
        dd, _, pp = part.partition(":")
        if dd and pp.strip().isdigit():
            pts.append((dd.strip(), int(pp)))
    return pts


def hist_add(row, day, price):
    """Add a price to the row's history when it differs from the last one (keeps the latest 40 changes)."""
    if price in (None, "") or int(price) < MIN_PRICE:
        return
    pts = hist_points(row.get("price_hist"))
    if not pts or pts[-1][1] != int(price):
        pts.append((day, int(price)))
    row["price_hist"] = ";".join(f"{dd}:{pp}" for dd, pp in pts[-40:])


def backfill_hist(rows):
    """One-off: rebuild price histories from the saved daily snapshots for rows that have none yet."""
    todo = {r["listing_id"]: r for r in rows if not r.get("price_hist") and r["price"] and r["status"] != "skip"}
    if not todo:
        return 0
    seen = {}
    for f in sorted(glob.glob(os.path.join(DATA_DIR, "car_listings_*.csv"))):
        m = re.search(r"(\d{4})(\d{2})(\d{2})\.csv$", f)
        if not m:
            continue
        day = "-".join(m.groups())
        with open(f, newline="", encoding="utf-8") as fh:
            for r in csv.DictReader(fh):
                lid, pr = r.get("listing_id"), (r.get("price") or "").strip()
                if lid in todo and pr.isdigit() and int(pr) >= MIN_PRICE and r.get("status") in ("active", "unverified", "gone", ""):
                    seen.setdefault(lid, []).append((day, int(pr)))
    for lid, row in todo.items():
        pts = []
        for day, pr in sorted(seen.get(lid, [])):
            if not pts or pts[-1][1] != pr:
                pts.append((day, pr))
        if not pts:
            if int(row["price"]) < MIN_PRICE:
                continue
            pts = [(row["first_seen"] or "", int(row["price"]))]
        elif row["first_seen"] and row["first_seen"] < pts[0][0]:
            pts[0] = (row["first_seen"], pts[0][1])
        if pts[-1][1] != int(row["price"]) and int(row["price"]) >= MIN_PRICE:
            pts.append((row["last_seen"] or pts[-1][0], int(row["price"])))
        row["price_hist"] = ";".join(f"{dd}:{pp}" for dd, pp in pts if dd)
    return len(todo)


# --------------------------------------------------------------------------------------------
# Daily steps
# --------------------------------------------------------------------------------------------
SKIP_SOURCES = set()


def _days_ago(today, n):
    return (d(today) - dt.timedelta(days=n)).isoformat()


def set_aside(rows, today):
    """Ads no site confirmed for two weeks (a site that stopped answering, a page nobody can read) leave the list until one
    does: they would pass for cars still for sale at that price. -> how many."""
    old = [r for r in rows if r["status"] == "active" and d(r.get("verified")) and (d(today) - d(r["verified"])).days > STALE_DAYS]
    for r in old:
        r["status"] = "unverified"
    return len(old)


def refresh_existing(sess, rows, today, stats, new_waiting=False):
    """Re-read saved ads. An ad still on today's search pages is opened every other day (its price is read
    then); one missing from them is opened every run, oldest check first. While new ads wait to be opened,
    re-checks stop at REFRESH_SHARE of the time left, and the rest carry over to the next run."""
    cand_gone = []
    seen_by = stats.setdefault("seen_by", {})            # per site, all day: ads opened, seen on search pages or listed
    stop_at = 0.0
    if DEADLINE[0] and new_waiting:
        stop_at = time.time() + REFRESH_SHARE * max(0.0, DEADLINE[0] - time.time())
    order = sorted(rows, key=lambda r: (r["listing_id"] in SEARCH_LISTED, r.get("verified") or ""))
    for row in order:
        if row["source"] in SKIP_SOURCES:
            continue
        st = row["status"]
        if st == "gone":
            last = d(row["last_seen"])
            if (not last or (d(today) - last).days > GONE_RECHECK_DAYS) and row["listing_id"] not in SEARCH_SEEN:
                continue
        elif st not in ("active", "unverified"):
            continue
        seen = SEARCH_SEEN.get(row["listing_id"]) if st != "gone" else None      # NaPista's search lists sold cars for weeks: ask the ad itself
        if seen and seen.get("price") and (not seen.get("km") or not row["km"] or same_odometer(row, int(seen["km"]))):
            if row["source"] == "kijiji" and st == "active" and not same_opening(row, seen) and (row.get("page_read") or "") < _days_ago(today, 7) \
                    and not time_up():                   # the seller rewrote the text: read it again
                outcome, res = check_listing(sess, row)
                stats["checked"] += 1
                if outcome == "ok":
                    row["page_read"] = today
            else:
                outcome, res = "ok", {**(info_of(seen) if row["source"] in WHOLE else {}), "price": seen["price"],
                                      "km": seen["km"] if (seen.get("km") or 0) >= 500 else None, "_search": row["source"] not in WHOLE}
            if seen.get("seller"):
                row["seller"] = seen["seller"]
            if seen.get("gear") and row["source"] == "kijiji" and st == "active":
                row["gear"] = seen["gear"]
                read_gear(row, row["note"].split("; gone ")[0], row.get("desc", ""))
            for k in ("place", "geo", "vin"):
                if seen.get(k) and row["source"] in ITEMS:
                    row[k] = seen[k]
            if seen.get("photos") and row["source"] == "kijiji":
                row["photo_id"] = seen["photos"][0]      # the whole gallery, as it is today
            if seen.get("photos") and (not row.get("photo_more") or row["source"] == "kijiji"):
                set_photos(row, seen["photos"], complete=row["source"] != "napista" and not seen.get("one_photo"))
            stats["seen_in_search"] = stats.get("seen_in_search", 0) + 1
            seen_by[row["source"]] = seen_by.get(row["source"], 0) + 1
        elif (st == "active" and row["listing_id"] in SEARCH_LISTED and row.get("verified")
              and (d(today) - d(row["verified"])).days < 2):
            row["last_seen"] = today                     # still listed; its page is read again tomorrow
            stats["listed"] = stats.get("listed", 0) + 1
            seen_by[row["source"]] = seen_by.get(row["source"], 0) + 1
            continue
        else:
            if time_up() or (stop_at and time.time() > stop_at):   # this ad keeps its status until the next run
                stats["late"] = stats.get("late", 0) + 1
                stats.setdefault("late_ids", set()).add(row["listing_id"])
                continue
            outcome, res = check_listing(sess, row)
            stats["checked"] += 1
            seen_by[row["source"]] = seen_by.get(row["source"], 0) + 1
        if outcome == "ok":
            hidden = res["price"] < MIN_PRICE
            if hidden:                                  # keep the last real price; flag it below
                real = [p for _, p in hist_points(row.get("price_hist")) if p >= MIN_PRICE]
                res["price"] = next((int(v) for v in (row["price"], row["prev_price"]) if v and int(v) >= MIN_PRICE),
                                    real[-1] if real else res["price"])
            if row["price"] and str(res["price"]) != str(row["price"]) and st == "active":
                row["prev_price"] = row["price"]
                stats["price_changes"] += 1
            if not row.get("price_hist") and row["price"]:
                hist_add(row, row["first_seen"] or today, row["price"])
            row["price"] = str(res["price"])
            hist_add(row, today, row["price"])
            if res.get("km") and "Odometer in miles" not in row.get("red_flags", ""):
                row["km"] = str(res["km"])
            row["status"] = "active"
            row["last_seen"] = row["verified"] = today
            if not res.get("_search"):
                apply_page_details(row, res, today)
            if hidden:
                red = [f for f in (row.get("red_flags") or "").split("; ") if f and f != "Price hidden"]
                row["red_flags"] = "; ".join(red + ["Price hidden"])
            if st == "gone":
                stats["back"] += 1
        elif outcome == "gone":
            if st != "gone":
                cand_gone.append((row, res))
        else:
            stats["failed"] += 1
            print("   not read:", row["listing_id"][:20], row["name"], "-", res)
    # Safety valve: a block page, a site redesign or a site answering 404 for every address must not wipe the
    # list. Each site's ads that look gone, 404s included, are judged against every ad of that site confirmed
    # today: opened, seen on its search pages without opening them (those are all still for sale, so the ads
    # left to open are mostly the sold ones) or still listed. Past the limit, none of that site's are marked.
    by_src = {}
    for row, reason in cand_gone:
        by_src.setdefault(row["source"], []).append((row, reason))
    for src, cands in sorted(by_src.items()):
        base = seen_by.get(src, 0)
        limit = max(5, int(0.35 * max(1, base)))
        if len(cands) > limit:
            print(f"!! {src}: {len(cands)} listings look gone out of {base} confirmed or checked today - more than "
                  f"expected, so none were marked gone. The site may be blocking or has changed.")
            why = {}
            for row, reason in cands:
                k = f'{src}: {re.sub(r"[0-9]+", "N", str(reason))}'
                why[k] = why.get(k, 0) + 1
            for k, n in sorted(why.items(), key=lambda x: -x[1])[:6]:
                print(f"     {n:4d}  {k}")
            stats["failed"] += len(cands)
            stats.setdefault("safety", []).append([src, len(cands), base])
            continue
        for row, reason in cands:
            row["status"] = "gone"
            row["note"] = (row["note"] + f"; gone {today}: {reason}").strip("; ")
            stats["gone"] += 1


def page_url(source, base, i):
    if source == "autotrader":                           # newest first, only the years on the car list, unless the search has its own
        y = SEARCH_YEARS.get(base)                       # (its 'fregfrom' is the first registration, which emptied the searches once)
        q = ([f"modelyearfrom={y[0]}", f"modelyearto={y[1]}"] if y else []) + ["sort=age", "desc=1"] + [f"page={i + 1}"] * (i > 0)
        return base + ("&" if "?" in base else "?") + "&".join(q)
    if i == 0:
        return base
    if source == "kijiji":
        return re.sub(r"/(k0c\d+l\d+)", rf"/page-{i + 1}/\1", base)
    if source == "napista":
        return f"{base}{'&' if '?' in base else '?'}pn={i + 1}"
    if source == "mobiauto":                             # .../civic/pagina-2  or  .../civic/pagina-2/s/cambio-manual
        head, sep_s, tail = base.partition("/s/")
        return f"{head}/pagina-{i + 1}" + (f"/s/{tail}" if sep_s else "")
    sep = "&" if "?" in base else "?"
    return f"{base}{sep}page={i + 1}"


def kijiji_slug_may_match(url):
    """Kijiji addresses carry the ad's title ('.../2023-bmw-x1-xdrive28i-gr-sup.../1744574968'). Keyword searches
    return many other cars, so an address with a year that names none of the tracked cars is not opened."""
    slug = url.rsplit("/", 2)[-2]
    m = re.search(r"\b(19[5-9]\d|20[0-3]\d)\b", _norm(slug))
    return not m or detect_key(slug, "", int(m.group(1)), ignore_make=True) is not None


REST_AFTER = 7                                     # runs in a row with no ads before a search rests
REST_DAYS = 7                                      # a resting search is read once in this many days
REST_FILE = "search_rest.json"                     # in --data-dir: {search address: {"empty": runs, "read": day}}


def load_rest():
    try:
        with open(os.path.join(DATA_DIR, REST_FILE), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def save_rest(rest):
    with open(os.path.join(DATA_DIR, REST_FILE), "w", encoding="utf-8") as f:
        json.dump(dict(sorted(rest.items())), f, ensure_ascii=False, indent=1)


def resting(rest, base, today):
    """A search with no ads for REST_AFTER runs in a row is read again only REST_DAYS after its last read."""
    st = rest.get(base) or {}
    return st.get("empty", 0) >= REST_AFTER and bool(st.get("read")) and (today - d(st["read"])).days < REST_DAYS


def bodies_apart(sess, base):
    """{ad id: body} for the bodies this search must tell apart, by the site's own filter: its results don't say."""
    out = {}
    for kind in SEARCH_BODIES.get(base, []):
        code, label = BODY_CODES[kind]
        i, pages = 0, 1
        while i < min(pages, PAGES["autotrader"]) and not time_up():
            r = fetch(sess, page_url("autotrader", base, i) + f"&body={code}")
            items, n = autotrader_items(r.text) if r is not None and r.status_code == 200 else ([], None)
            out.update({make_id("autotrader", it["key"]): label for it in items})
            i, pages = i + 1, n or 0
    return out


def plain_auto(key, it):
    """Kijiji's field says automatic, on a car wanted as a manual, and neither the title nor the first words say otherwise
    (30 Dec 2026: one manual in 306 had the field wrong, and said "6-Speed Manual" there)."""
    slug, fam = ad_slug(it["source"], it["url"]), family_of(key, it["year"], it["title"])
    return it.get("gear") == "Automatic" and fam not in ALLOW_AUTO and classify_trans(
        fam, it["gear"], it.get("opening") or "", f'{it["title"]} {slug}', version_in(fam, it["title"], slug, it["year"])) == "a"


def search_ids(sess, known, stats):
    found = {}
    SEARCH_ORDER.clear()
    SEARCH_SEEN.clear()
    AUTO_FOUND.clear()
    SEARCH_LISTED.clear()
    rest, today, emptied = load_rest(), dt.date.today(), []
    for source, base in SEARCHES:
        if resting(rest, base, today):
            stats["searches"].append((source, base, "resting"))
            continue
        rx = LINK_RE[source]
        seen_here, status, read, pages, body = set(), None, False, None, bodies_apart(sess, base)
        for i in range(PAGES_JSON if source in JSON_SEARCH else PAGES.get(source, PAGES_PER_SEARCH)):
            if time_up() or i >= (pages or (PAGES_JSON if source in JSON_SEARCH else PAGES_PER_SEARCH)):
                break
            r = fetch(sess, page_url(source, base, i))
            if (i == 0 and r is not None and source in JSON_SEARCH
                    and len(r.url.split("?")[0].rstrip("/")) < len(base.split("?")[0].rstrip("/"))):
                status = "ignored by site"               # Mobiauto sends an unknown model to its all-cars page
                break
            if r is None or r.status_code != 200:
                if i == 0:
                    status = f"HTTP {getattr(r, 'status_code', 'none')}"
                break
            read = True
            if source in ITEMS:
                items, n_pages = ITEMS[source](r.text)
                if items or pages or n_pages:            # with its data, an empty search is empty: the links on it are other cars, suggested
                    pages = max(pages or 1, n_pages or 1)
                    for it in items:
                        lid = make_id(source, it["key"])
                        it.update(source=source, body_raw=body.get(lid) or it["body_raw"])
                        if lid not in seen_here:
                            seen_here.add(lid)
                            SEARCH_ORDER.setdefault(base, []).append(lid)
                        SEARCH_LISTED.add(lid)
                        key = detect_key(it["title"], ad_slug(source, it["url"]), it["year"], text=it.get("desc") or it.get("opening") or "")
                        if not key or source == "kijiji" and lid not in known and plain_auto(key, it):
                            stats["prefiltered"] = stats.get("prefiltered", 0) + (lid not in known)       # another car, or an automatic: not opened
                            continue
                        SEARCH_SEEN[lid] = it
                        if lid not in known:
                            found.setdefault(lid, (source, it["url"], len(stats["searches"])))
                    continue
            page_ids = {}                                # no data in the page: the links to its ads
            for m in rx.finditer(r.text):
                page_ids[make_id(source, m.group(2))] = HOSTS[source] + m.group(1)
            if source in JSON_SEARCH:
                items = br_search_items(source, r.text)
                fresh = {make_id(source, it["key"]) for it in items} - seen_here
                if not fresh:
                    break                                # last page (or paging not supported)
                seen_here |= fresh
                pages = pages or br_pages(source, r.text)
                for it in items:
                    lid = make_id(source, it["key"])
                    url = page_ids.get(lid) or (f"{HOSTS[source]}/anuncios/{it['key']}" if source == "napista" else None)
                    key = detect_key(it["title"], "", it["year"]) if url else None
                    fam = family_of(key, it["year"], it["title"]) if key else ""
                    auto = is_auto_gear(it["gear"])
                    if not key or (auto and fam not in ALLOW_AUTO):
                        stats["prefiltered"] = stats.get("prefiltered", 0) + 1     # not opened
                        continue
                    it.update(url=url, source=source, family=fam)
                    SEARCH_SEEN[lid] = it
                    if lid in known or lid in found or lid in AUTO_FOUND:
                        continue
                    if auto:
                        AUTO_FOUND[lid] = (it, key)       # added from the search data, page read later
                    else:
                        found[lid] = (source, url, len(stats["searches"]))
                continue
            SEARCH_LISTED.update(page_ids)
            fresh = set(page_ids) - seen_here
            if not fresh:
                break                                    # paging not supported this way / last page
            seen_here |= fresh
            for lid in fresh:
                if lid in known:
                    continue
                if source == "kijiji" and not kijiji_slug_may_match(page_ids[lid]):
                    stats["prefiltered"] = stats.get("prefiltered", 0) + 1     # 2023 X1 under 'bmw-1m': not opened
                    continue
                found.setdefault(lid, (source, page_ids[lid], len(stats["searches"])))
        n = status or len(seen_here)
        stats["searches"].append((source, base, n))
        if isinstance(n, int) and n:
            rest.pop(base, None)
        elif n == 0 and read:                            # read, and nothing for sale (an error proves nothing)
            emptied.append((source, base))
    # an empty search counts toward rest only when its site gave ads elsewhere today: a broken or blocking site
    # must not send all its searches to rest
    working = {src for src, _, n in stats["searches"] if isinstance(n, int) and n > 0}
    for source, base in emptied:
        if source in working:
            st = rest.setdefault(base, {"empty": 0})
            st["empty"], st["read"] = st.get("empty", 0) + 1, today.isoformat()
    listed = {b for _, b in SEARCHES}
    rest = {b: v for b, v in rest.items() if b in listed}                          # searches taken off the list
    save_rest(rest)
    return found


PHOTO_READS = 200                                  # ad pages opened per run only for their photos (NaPista, Mobiauto)
GALLERY_DAY = "2026-12-22"                         # pages read before this kept only the first photo (the gallery
                                                   # came in during 21 Dec: that day's earlier reads are redone)


def read_photos(sess, rows, today):
    """Galleries for ads confirmed from search data and not opened since the gallery came in: their pages, a few
    hundred a run, newest first, with the time left once re-checks and new ads are done. A page read once is not
    read again for this."""
    todo = [r for r in rows if r["status"] == "active" and r["source"] in JSON_SEARCH | SIDE and not r.get("photo_more")
            and (r.get("page_read") or "") < GALLERY_DAY]
    todo.sort(key=lambda r: r["first_seen"], reverse=True)
    n = 0
    for row in todo[:PHOTO_READS]:
        if time_up():
            break
        r = fetch(sess, row["url"])
        if r is None or r.status_code != 200:
            continue                                     # a sold ad: the re-checks deal with it
        info = parse_listing(r.text)
        info["_html"] = r.text
        apply_page_details(row, info, today)             # photos, and a fresh read of the text and flags
        row["page_read"] = today
        n += 1
    return n


def take_ad(lid, source, url, info, today, slug=None):
    """A new ad's row, from its page or from a search page that carries it whole. -> (row, "") or (None, why not)"""
    slug = ad_slug(source, url) if slug is None else slug
    title, year = info.get("title", ""), info.get("year")
    key, ident, why = identify(title, slug, year, info.get("body_raw", ""), info.get("desc", ""))
    if not key:
        return None, why
    if info.get("price") is None or info.get("km") is None or info["price"] < MIN_PRICE:
        return None, "price or km not readable"
    if info["km"] < 500 or (dt.date.today().year - (year or 0) >= 5 and info["km"] < 5000):
        return None, f"km not real ({info['km']} km on a {year})"
    if info["price"] > MAX_PRICE.get(COUNTRY["country"], 10 ** 7):
        return None, f"price not real ({info['price']})"
    if why:
        return None, why
    fam, gen, name, body = ident
    trans = classify_trans(fam, info.get("trans_field", ""), info.get("desc", ""), f"{title} {slug}",       # the title counts too: '... 6-SPEED MANUAL'
                           version_in(fam, title, slug, year))
    if trans == "a" and fam not in ALLOW_AUTO:
        return None, "automatic / gearbox not stated"
    row = {**{c: "" for c in COLS}, "listing_id": lid, "source": source, "family": fam, "gen": gen, "name": name, "year": str(year), "body": body,
           "price": str(info["price"]), "km": str(info["km"]), "trans": trans, "place": info.get("place", ""), "url": url, "note": title[:120],
           "first_seen": today, "last_seen": today, "status": "active", "verified": today, **{k: info.get(k) or "" for k in ("seller", "geo", "vin")}}
    apply_page_details(row, info, today)
    hist_add(row, today, row["price"])
    return row, ""


def settle_body(row, info):
    """An ad's own page names the body its search data can leave out (an M3 convertible, a hatchback Yaris): the car is told again."""
    if not info.get("body_raw"):
        return
    title, slug = row["note"].split("; gone ")[0], ad_slug(row["source"], row["url"])
    key, ident, why = identify(title, slug, int(row["year"]), info["body_raw"], row["desc"])
    if key and not ident:
        row["status"], row["note"] = "skip", f"{title}; {why}"
    elif ident and ident[3] != row["body"]:
        row["family"], row["gen"], row["name"], row["body"] = ident
        apply_split(row)


def read_pages(sess, rows, today, limit):
    """Ads taken from Autotrader's search data get their own page read once, for the day they went up and the body: the
    best prices first, as many a run as the page budget allows. -> pages read"""
    todo = [r for r in rows if r["status"] == "active" and r["source"] in WHOLE and not r.get("page_read") and (not r["listed"] or r["listed"].endswith(GUESS))]
    if not todo or limit <= 0 or time_up():
        return 0
    model = fit_prices(fair_rows(rows, d(today)))
    todo.sort(key=lambda r: int(r["price"]) / math.exp(lf) if (lf := log_fair(model, 0.0, r)) is not None else 9.0)
    n = 0
    for row in todo[:limit]:
        if time_up():
            break
        outcome, info = check_listing(sess, row)
        if outcome == "ok":                              # (a sold one is left to the next re-check)
            apply_page_details(row, info, today)
            settle_body(row, info)
            row["page_read"] = today
        n += 1
    return n


def discover_new(sess, rows, today, stats, max_new, found=None):
    known = {r["listing_id"] for r in rows}
    if found is None:
        found = search_ids(sess, known, stats)
    stats["candidates"] = len(found)
    added, skipped = [], []
    whole = {lid: 1 for lid, (source, _, _) in found.items() if source in WHOLE and lid in SEARCH_SEEN}      # in the order found
    for lid in whole:                                    # everything is in the search data; what it rejects is judged again tomorrow
        row, why = take_ad(lid, found[lid][0], found[lid][1], info_of(SEARCH_SEEN[lid]), today)
        if row:
            added.append(row)
    stats["whole"] = len(added)
    if SEARCH_ORDER:
        dates = {r["listing_id"]: r["listed"] for r in rows if r.get("listed") and not r["listed"].endswith(GUESS)}
        guess = {}
        for order in SEARCH_ORDER.values():
            guess.update(guess_listed(order, dates, today))
        for r in rows + added:
            if r["source"] in WHOLE and not r["listed"] and r["listing_id"] in guess:
                r["listed"] = guess[r["listing_id"]]
    queues = {}
    for lid, (source, url, n) in found.items():
        if lid not in whole:
            queues.setdefault(n, []).append((lid, source, url))
    order = []
    while any(queues.values()):                          # one ad from each search in turn: the cap is shared fairly
        for n in sorted(queues):
            if queues[n]:
                order.append(queues[n].pop(0))
    for lid, source, url in order[:max_new]:
        if time_up():
            break
        r = fetch(sess, url)
        if r is None or r.status_code != 200:
            continue
        info, slug = parse_listing(r.text), None
        it = SEARCH_SEEN.get(lid) or {}
        if source in SIDE:                               # the search data leads; the page adds the text and the photos
            slug = ""
            info.update({k: it[k] for k in ("title", "year", "price", "km") if it.get(k)},
                        **{k: info.get(k) or it.get(k, "") for k in ("body_raw", "listed")},
                        # a Chaves na Mao page also states the site's own town; Craigslist's page is the more exact
                        place=info.get("place") if source == "craigslist" and info.get("place") else it.get("place") or info.get("place", ""),
                        trans_field=it.get("gear") or info.get("trans_field", ""))
        elif source in ITEMS:
            info.update({k: it[k] for k in ("place", "geo", "vin", "seller") if it.get(k)})
        info["_html"] = r.text
        row, reason = take_ad(lid, source, url, info, today, slug)
        if row:
            row["page_read"] = today
            added.append(row)
        elif reason != "price or km not readable":       # remember, so it is not opened again tomorrow
            skipped.append({**{c: "" for c in COLS}, "listing_id": lid, "source": source, "url": url,
                            "note": reason + " " + SKIP_TAG, "first_seen": today, "last_seen": today, "status": "skip"})
    opened = min(len(order), max_new)
    # automatics (FB Civic, Yaris sedan) straight from the search data: no page opened today
    n_auto = 0
    for lid, (it, key) in AUTO_FOUND.items():
        if lid in known or not it.get("price") or not it.get("km") or it["price"] < MIN_PRICE:
            continue
        if it["km"] < 500 or (dt.date.today().year - (it.get("year") or 0) >= 5 and it["km"] < 5000):
            continue
        body = fix_body(key, body_of(it.get("body_raw", ""), it["title"]), it["title"])
        try:
            fam, gen, name = classify(key, it["year"], body, it["title"])
        except ValueError:
            continue
        row = {**{c: "" for c in COLS},
               "listing_id": lid, "source": it["source"], "family": fam, "gen": gen, "name": name,
               "year": str(it["year"]), "body": body, "price": str(it["price"]), "km": str(it["km"]), "trans": "a",
               "place": it.get("place", ""), "url": it["url"], "note": it["title"][:120], "photo_id": it.get("photo", ""),
               "first_seen": today, "last_seen": today, "status": "active", "verified": today}
        if it.get("listed") and "2000-01-01" <= it["listed"] <= today:
            row["listed"] = it["listed"]
        row["trim"] = version_in(fam, it["title"], "", it["year"])
        set_photos(row, it.get("photos") or [], complete=it["source"] != "napista" and not it.get("one_photo"))
        hist_add(row, today, row["price"])
        added.append(row)
        n_auto += 1
    stats["new_auto"] = n_auto
    # what is left of today's page budget: read ads added from search data (description, flags, true gearbox)
    budget = max(0, max_new - opened)
    todo = [r for r in rows + added if r["status"] == "active" and r["source"] in JSON_SEARCH | SIDE
            and not r.get("page_read") and not r.get("desc")]
    todo.sort(key=lambda r: r["first_seen"], reverse=True)
    n_read = 0
    for row in todo[:budget]:
        if time_up():
            break
        r = fetch(sess, row["url"])
        if r is None or r.status_code != 200:
            continue
        info = parse_listing(r.text)
        info["_html"] = r.text
        apply_page_details(row, info, today)
        row["page_read"] = today
        n_read += 1
    stats["details_read"] = n_read
    stats["pages_read"] = read_pages(sess, rows + added, today, budget - n_read)
    stats["new"] = len(added)
    stats["skipped"] = len(skipped)
    return added + skipped


# --------------------------------------------------------------------------------------------
# Photos
# --------------------------------------------------------------------------------------------
def photo_urls(row):
    """Candidate image addresses, small JPEG rendition first (JPEG works in every Excel)."""
    pid = row["photo_id"]
    out = []
    for p in (pid, row.get("photo_alt", "")):
        if not p:
            continue
        if p.startswith("http"):
            out.append(p)
            continue
        stem, ext = (p.rsplit(".", 1) + ["jpg"])[:2] if "." in p else (p, "jpg")
        out.append(f"{PHOTO_BASE}{stem}.{ext}/250x188.jpg")
        out.append(f"{PHOTO_BASE}{stem}.{ext}/250x188.webp")
    return out


def photo_file(url):
    return os.path.join(PHOTO_DIR, hashlib.sha1(url.encode()).hexdigest()[:16] + ".jpg")


def download_photos(sess, rows, stats):
    """Save a 240x180 JPEG thumbnail per active car into .\\photos (cached by address)."""
    if PILImage is None:
        print("   Pillow not installed: photos stay as IMAGE() formulas (pip install pillow)")
        return
    os.makedirs(PHOTO_DIR, exist_ok=True)
    for row in rows:
        if row["status"] != "active":
            continue
        for url in photo_urls(row):
            path = photo_file(url)
            if os.path.exists(path):
                break
            r = fetch(sess, url, delay=0.3)
            if r is None or r.status_code != 200 or len(r.content) < 500:
                continue
            try:
                im = PILImage.open(io.BytesIO(r.content)).convert("RGB")
                im.thumbnail((240, 180))
                im.save(path, "JPEG", quality=82)
                stats["photos_new"] += 1
                break
            except Exception:
                continue


def local_photo(row):
    for url in photo_urls(row):
        p = photo_file(url)
        if os.path.exists(p):
            return p
    return None


def photo_formula(row):
    urls = [u for u in photo_urls(row) if u.endswith(".jpg") or not u.startswith(PHOTO_BASE)][:2]
    if not urls:
        return None
    f = f'_xlfn.IMAGE("{urls[-1]}","photo",0)'
    for u in reversed(urls[:-1]):
        f = f'IFERROR(_xlfn.IMAGE("{u}","photo",0),{f})'
    return "=" + f


def split_of(family, title, slug="", text=""):
    """The version priced on its own that an ad is (an Integra Type S, a Corvette Z06), or None: by its title and
    address, else by the opening of the seller's text ('in_text': the pattern for it, "" when the words are too common)."""
    rules = SPLITS.get(family, [])
    named = PART_OF.sub(" ", f"{title} " + slug.replace("-", " ").replace("_", " "))
    start = opening(text) if rules and text else ""
    rules = [(rx, sg) for rx, sg in rules if not (start and sg.get("none_text") and re.search(sg["none_text"], plain(start)))]
    for rx, sg in rules:
        if re.search(rx, named, re.I):
            return sg
    for rx, sg in rules if start else []:
        rx = sg.get("in_text", rx)
        if rx and re.search(rx, start, re.I):
            return sg
    return None


def apply_split(r):
    """Move a car to its sub-generation (e.g. FA5 Civic -> FA5 Civic Si) when the ad names it, and give a generation
    that only came one way its body (Brazil's FB Civic Si: coupe; MR2 Spyder: roadster)."""
    sg = split_of(r["family"], f'{(r.get("note") or "").split("; gone ")[0]} {r.get("trim", "")}',
                  ad_slug(r["source"], r["url"]) if r.get("url") else "", r.get("desc"))
    if sg:
        r["family"], r["gen"], r["name"] = sg["family"], sg["name"].split(" ")[0], sg["name"]
        r["trim"] = version_in(r["family"], r.get("note") or "", ad_slug(r["source"], r["url"]) if r.get("url") else "", r.get("year"), r.get("desc")) or ""
    if r["family"] in GEN_BODY:
        r["body"] = GEN_BODY[r["family"]]


def big_photo(p):
    """A photo id or address -> the large address the web app shows."""
    if p.startswith("http"):
        return re.sub(r",w_\d+$", ",w_1080", p) if "mobiauto.com.br" in p else p     # Mobiauto: sharper size
    stem, ext = (p.rsplit(".", 1) if "." in p else (p, "jpg"))
    return f"{PHOTO_BASE}{stem}.{ext}/1280x960.webp"


def photo_big(row):
    """Large photo address for the web app (first = main, second = fallback)."""
    return [big_photo(p) for p in (row.get("photo_id"), row.get("photo_alt")) if p]


def more_photos_big(row):
    """The app's gallery after the first photo: packed large addresses; ONE_PHOTO when the ad is known to have a
    single photo (the app shows 1/1); '' when that is not known yet."""
    main = photo_big(row)
    if row.get("photo_more") == ONE_PHOTO:
        return ONE_PHOTO if main else ""
    more = [b for b in (big_photo(p) for p in unpack_photos(row.get("photo_more"))) if b not in main]
    return pack_photos(main[:1] + more) if main and more else ""


GEO = {}                                           # "city|UF" (no accents, lower case) -> (lat, lon), of the country loaded
FSA = {}                                           # Canada: the first half of a postal code -> (lat, lon)
TOWN_UF = {}                                       # Canada: town alone -> its province (the biggest town of that name)
GEO_OF = [""]                                      # the country GEO holds


def geo_key(city, uf=""):
    s = unicodedata.normalize("NFKD", city or "").encode("ascii", "ignore").decode().lower()
    s = re.sub(r"[^a-z0-9]+", " ", s).strip()
    if COUNTRY["country"] == "CA":                       # St. Catharines, Ste-Anne-des-Lacs, "City of Toronto"
        s = re.sub(r"\bst\b", "saint", re.sub(r"\bste\b", "sainte", re.sub(r"^(?:city|town|ville) (?:of|de) ", "", s)))
    return f"{s}|{(uf or '').strip().upper()}"


def load_geo():
    """Town coordinates for the location filter: Brazil's from IBGE (geo_br.csv), Canada's from GeoNames (geo_ca.csv, biggest
    town first) with the middle of each postal area (fsa_ca.csv)."""
    cc = COUNTRY["country"]
    if GEO_OF[0] == cc:
        return
    GEO.clear(); FSA.clear(); TOWN_UF.clear()
    GEO_OF[0], here = cc, os.path.dirname(os.path.abspath(__file__))
    path = os.path.join(here, f"geo_{cc.lower()}.csv")
    if os.path.exists(path):
        with open(path, newline="", encoding="utf-8") as f:
            for r in csv.DictReader(f):
                at = (float(r["lat"]), float(r["lon"]))
                for name in [r["city"]] + [x for x in (r.get("also") or "").split(";") if x]:
                    GEO.setdefault(geo_key(name, r["uf"]), at)
                    if cc == "CA":                       # older ads name the town alone ("CALGARY")
                        GEO.setdefault(geo_key(name), at)
                        TOWN_UF.setdefault(geo_key(name), r["uf"])
    path = os.path.join(here, "fsa_ca.csv")
    if cc == "CA" and os.path.exists(path):
        with open(path, newline="", encoding="utf-8") as f:
            FSA.update({r["fsa"]: (float(r["lat"]), float(r["lon"])) for r in csv.DictReader(f)})


def geo_ca(city, uf, postal=""):
    """Where a Canadian ad is: its postal area, unless that is far from the town it names (a rural one covers a county)."""
    load_geo()
    town = GEO.get(geo_key(re.sub(r",\s*[A-Z]{2}$", "", (city or "").strip()), uf))
    area = FSA.get((postal or "").strip().upper()[:3])
    if town and area and (math.dist(town, area) > 0.25 or postal[1:2] == "0"):
        area = None
    return area or town


def province_of(place):
    """The province of an ad that names only the town, the way older ones do."""
    load_geo()
    return TOWN_UF.get(geo_key(re.split(r" / |,", place or "")[0]))


AREA_UF = {"strathcona county": "AB", "cape breton": "NS", "annapolis valley": "NS", "delta/surrey/langley": "BC"}   # Kijiji areas that are no town


def tidy_place(place):
    """Canada: "Calgary, Calgary", "Mississauga / Peel Region, Toronto (GTA)" and "City of Montréal" are Kijiji's own areas, for
    ads without an address -> "Calgary, AB", "Mississauga, ON", "Montréal, QC". A town it doesn't know keeps its words."""
    if COUNTRY["country"] != "CA" or not place or re.search(rf",\s*{PROV}$", place):
        return place
    load_geo()
    town = re.sub(r"^(?:City|Town|Ville) (?:of|de) ", "", re.split(r" / |,", place)[0].strip())
    for name in (town, re.sub(r" (?:Region|Area)$", "", town)):
        uf = AREA_UF.get(name.lower()) or TOWN_UF.get(geo_key(name))
        if uf:
            return _place(name, uf)
    return place


def geo_row(r):
    """(lat, lon) of an ad: the site's own point, else its town's."""
    try:
        la, lo = (r.get("geo") or "").split(",")
        return float(la), float(lo)
    except ValueError:
        return geo_of(r["place"])


def geo_of(place):
    """'Sao Jose dos Campos, SP' -> (lat, lon) or None."""
    if not place or not GEO:
        return None
    city, _, uf = place.rpartition(",")
    if COUNTRY["country"] == "CA":                       # "Oakville / Halton Region, Toronto (GTA)", "BOLTON", "Laval, QC"
        return GEO.get(geo_key(city, uf)) or GEO.get(geo_key((city or uf).split(" / ")[0].split(",")[0]))
    if not city:
        return None
    return GEO.get(geo_key(city, uf)) or GEO.get(geo_key(re.sub(r"\s+(de|do|da|dos|das)\s+\S+$", "", city.strip()), uf))


def listing_days(r, until, same=None):
    """(days on the market, 'site' or 'tracked'): from the site's own listing date when known, and from the
    car's first ad when it was posted again (same: from same_cars)."""
    if same and r["listing_id"] in same:
        r = car_start(r, same)
    start = d(r.get("listed")) or d(r["first_seen"])
    if not start or not until:
        return None, None
    return max(0, (until - start).days), ("about" if (r.get("listed") or "").endswith(GUESS) else "site" if r.get("listed") else "tracked")


# FIPE (Brazil) state, shared with cw_fipe.py: the matching rules from the config, the price cache, this run's answers
FIPE_CFG = {}          # family -> {"brand": "Honda", "match": regex on the FIPE model name, "versions": bool}
FIPE = {}              # the cache
FIPE_RUN = {}          # this run: {"tried": True, "answered": n answers} (health check: FIPE silent)
def _med(v):
    v = sorted(x for x in v if x is not None)
    if not v:
        return None
    m = len(v)
    return v[m // 2] if m % 2 else (v[m // 2 - 1] + v[m // 2]) / 2


def market_stats(rows, model, today, same):
    """Per fair-price group (model, + '|auto' for automatics), for the app's Prices tab:
    model: the national fair-price fit (model_export);
    weeks: [day, ads on sale, median price / fair price, new that week, gone that week] from the first day the count
          compares (counted_since: a search read deeper brings in ads that were already up);
    gone: ads that left in the last 90 days (often sold): count, median days listed, median last price / fair,
          share that had cut their price, median total cut.
    A car taken down and posted again (same: from same_cars) is neither new nor gone."""
    live = [r for r in rows if r["status"] in ("active", "gone") and r["price"] and d(r["first_seen"])]
    if not live:
        return {}
    start = min(d(r["first_seen"]) for r in live)
    days = [start + dt.timedelta(days=7 * k) for k in range((today - start).days // 7 + 1)]
    if days[-1] < today:
        days.append(today)
    def idx(r, price):                                   # asking price / fair price (national, state-corrected)
        lf = log_fair(model, 0.0, r)
        if lf is None:
            return None
        return price / math.exp(lf + state_level(r))

    def price_on(r, day):
        pts = [(d(x), p) for x, p in hist_points(r.get("price_hist"))]
        before = [p for x, p in pts if x and x <= day]
        return before[-1] if before else (pts[0][1] if pts else int(r["price"]))

    out, first_day = {}, {}
    for r in live:
        first_day[r["source"]] = min(first_day.get(r["source"], "9999"), r["first_seen"])
    for key in sorted({mkey(r) for r in live}):
        rs = [r for r in live if mkey(r) == key]
        since = d(counted_since(rs, first_day))
        left_all = [r for r in rs if r["status"] == "gone" and d(r["last_seen"]) and not still_for_sale(r, same)]
        weeks, prev = [], None
        for day in [x for x in days if x >= since]:
            on = [r for r in rs if d(r["first_seen"]) <= day and (r["status"] == "active" or d(r["last_seen"]) >= day)]
            ix = [idx(r, price_on(r, day)) for r in on]
            new = sum(1 for r in rs if prev and prev < d(r["first_seen"]) <= day and went_up(r) and not older_ads(r, same))
            gone = sum(1 for r in left_all if prev and prev < d(r["last_seen"]) <= day)
            m = _med(ix)
            weeks.append([day.isoformat(), len(on), round(m, 4) if m else None, new, gone])
            prev = day
        left = [r for r in left_all if (today - d(r["last_seen"])).days <= 90]
        cuts = []
        for r in left:
            pts = [p for _, p in car_hist(r, same)]
            cuts.append(pts[-1] / pts[0] - 1 if len(pts) > 1 and min(pts[1:]) < pts[0] else None)
        m = model.get(key)
        gi, gd = _med([idx(r, int(r["price"])) for r in left]), _med([listing_days(r, d(r["last_seen"]), same)[0] for r in left])
        gc = _med([c for c in cuts if c is not None])
        out[key] = {"model": model_export(m) if m else None, "weeks": weeks,
                    "gone": {"n": len(left), "days": gd, "idx": round(gi, 4) if gi else None,
                             "cut_share": round(sum(c is not None for c in cuts) / len(left), 3) if left else None,
                             "cut": round(gc, 4) if gc is not None else None}}
    return out


def _near(a, b):
    """Same town: the geo points are within 40 km, or (no points) the place text is the same."""
    if a["geo"] and b["geo"]:
        (la1, lo1), (la2, lo2) = a["geo"], b["geo"]
        x = math.radians(lo2 - lo1) * math.cos(math.radians((la1 + la2) / 2))
        return 6371 * math.hypot(x, math.radians(la2 - la1)) < 40
    return bool(a["place"]) and _norm(a["place"]).split(",")[0].strip() == _norm(b["place"]).split(",")[0].strip()


def _same_words(a, b):
    """Both ads carry the same text at their start, give or take a few words."""
    x, y = (set(re.findall(r"[a-z0-9]{2,}", plain(c.get("desc")))[:30]) for c in (a, b))
    return min(len(x), len(y)) >= 8 and len(x & y) >= 0.75 * min(len(x), len(y))


def drop_reposts(cars):
    """A dealer group posts one car in several cities on the same site (Kijiji Toronto, Ottawa and Bedford), or twice in
    one: same site, generation, year, gearbox, price and km. A round km (104,000), which other cars share, also needs the
    same town or the same text. The earliest post stays. The same exact km in the same town at another price (within 10%)
    is one car too: the cheaper post stays."""
    seen, keep = {}, set()
    for c in sorted(cars, key=lambda c: (c["price"], c.get("first_seen") or "", str(c["id"]))):
        k = (c["source"], c["family"], c["year"], c["trans"], c["km"])
        if c.get("_vin") and (c["source"], c["_vin"]) in seen:
            continue
        seen.setdefault((c["source"], c.get("_vin")), []).append(c)
        if c["km"] and any((c["km"] % 1000 != 0 or _near(c, o) or _same_words(c, o)) if c["price"] == o["price"]
                           else (c["km"] % 1000 != 0 or _same_words(c, o)) and c["price"] <= 1.1 * o["price"] and _near(c, o) for o in seen.get(k, [])):
            continue
        seen.setdefault(k, []).append(c)
        keep.add(id(c))
    return [c for c in cars if id(c) in keep]            # original order


def merge_same_car(cars):
    """One car listed on several sites (a dealer on Autotrader and Kijiji) becomes one entry: the cheapest ad leads and
    the others are kept under 'also'. Same generation, year, gearbox and town, and either the same price with km
    within 1.5 % (300 km), or a price within 5 % with the exact same, non-round km (a round one: within 1 %, for a rare car);
    with the same km and the same text, any price (sellers forget to change one site). The same price and km need no town: the
    sites name it differently ("City of Toronto, Toronto (GTA)", "VAUGHAN"); a round km then has to be a rare car's
    (Canada) or come with the same text. Closest pairs are matched first, and a car takes one ad per site: two on the same
    site are two cars, or a repost (drop_reposts)."""
    by = {}
    for i, c in enumerate(cars):
        by.setdefault((c["family"], c["year"], c["trans"]), []).append(i)
    pairs = []
    for ix in by.values():
        for a in ix:
            for b in ix:
                x, y = cars[a], cars[b]
                if a >= b or x["source"] == y["source"]:
                    continue
                if not _near(x, y) and not (x["price"] == y["price"] and (
                        x["km"] and x["km"] == y["km"] and (x["km"] % 1000 != 0 or COUNTRY["country"] == "CA") or _same_words(x, y))):
                    continue
                if x["km"] and y["km"]:
                    dk = abs(x["km"] - y["km"])
                    if x["price"] == y["price"]:
                        ok = dk <= max(300, 0.015 * max(x["km"], y["km"]))
                    else:
                        gap = abs(x["price"] - y["price"]) / max(x["price"], y["price"])
                        ok = dk == 0 and (x["km"] % 1000 != 0 and gap <= 0.05 or gap <= 0.01 and x["family"] not in DAILY and _near(x, y)
                                          or _same_words(x, y))      # a T-Jet at R$ 64,900 on one site and 54,900 on another
                else:
                    ok = not x["km"] and not y["km"] and x["price"] == y["price"]
                if ok:
                    pairs.append((abs(x["price"] - y["price"]) / max(x["price"], 1), abs((x["km"] or 0) - (y["km"] or 0)), a, b))
    group = {}                                           # ad -> the ads of its car
    for _, _, a, b in sorted(pairs):
        ga, gb = group.get(a, {a}), group.get(b, {b})
        if ga is gb or {cars[i]["source"] for i in ga} & {cars[i]["source"] for i in gb}:
            continue
        both = ga | gb
        group.update((i, both) for i in both)
    out = []
    for i, c in enumerate(cars):
        ads = sorted(group.get(i, {i}), key=lambda j: (cars[j]["price"], cars[j]["first_seen"], j))
        if ads[0] != i:
            continue
        others = [cars[j] for j in ads[1:]]
        if others:
            c["also"] = [{"id": o["id"], "source": o["source"], "url": o["url"], "price": o["price"]} for o in others]
        for o in others:
            if o.get("since") and o["since"] < min(c.get("since") or "9999", c["listed"] or "9999", c["first_seen"]):
                c.update({k: o[k] for k in ("since", "since_on", "days", "days_src")},
                         first_seen=min(c["first_seen"], o["first_seen"]))
            if c.get("was") or o.get("was"):
                c["was"] = list(dict.fromkeys(c.get("was", []) + o.get("was", [])))
            if not c.get("desc") and o.get("desc"):
                c["desc"] = o["desc"]
        if not c["photos"] or c["source"] == "mobiauto":     # Mobiauto's photos don't load from some countries (Canada)
            o = next((o for o in others if o["photos"] and o["source"] != "mobiauto"), None) or \
                next((o for o in others if o["photos"] and not c["photos"]), None)
            if o:
                c["photos"] = o["photos"]
                if o.get("_more") or c["source"] == "mobiauto":
                    c["_more"] = o.get("_more", "")
        out.append(c)
    return out


def export_json(rows, path, run_info=None, stats=None, comps=None):
    """cars.json for the web app: every active car with its cues, score, flags, price history and sold comps."""
    today = dt.date.today()
    load_geo()
    cap = MAX_PRICE.get(COUNTRY["country"], 10 ** 7)
    active = [r for r in rows if r["status"] == "active" and r["price"] and int(r["price"]) <= cap]
    model = fit_prices(fair_rows(rows, today))
    scores, model_info = score_rows(active, model)
    same = same_cars(rows)                              # cars taken down and posted again
    comps = comps or []
    comp_idx, comp_list = {}, []

    def comp_ref(c):
        if c["id"] not in comp_idx:
            comp_idx[c["id"]] = len(comp_list)
            comp_list.append({"t": c["title"], "sold": c["sold"], "km": _i(c["km"]) if c["km"] else None,
                              "cad": _i(c["cad"]), "usd": _i(c["price"]) if c["cur"] == "USD" else None,
                              "url": c["url"], "year": _i(c["year"]), "body": c["body"]})
        return comp_idx[c["id"]]
    names, fams = {}, {}
    for m in MODELS:
        brand = m.get("brand") or m["model"]                # the app groups its model chips by brand
        for g in m["generations"]:
            fams.setdefault(g["family"], {"family": g["family"], "label": g.get("short", g["name"]),
                                          "color": g.get("color", "#888888"), "desc": g.get("desc", ""),
                                          "model": m["model"], "brand": brand})
            nb = g.get("name_by_body") or {}              # bodies it leaves out keep the generation's own name
            bodies = [g["body"]] if g.get("body") else g.get("bodies") or m.get("bodies") or []
            pairs = [(v, k) for k, v in nb.items() if k in bodies] + [(g["name"], b) for b in bodies if b not in nb]
            for nm, b in pairs or [(g["name"], None)]:
                n = names.setdefault(nm, {"name": nm, "family": g["family"], "color": g.get("color", "#888888"),
                                          "years": list(g["years"]), "bodies": [], "brand": brand, "model": m["model"],
                                          **({"daily": True} if g.get("daily") else {})})   # daily drivers: their own group in the app
                n["years"] = [min(n["years"][0], g["years"][0]), max(n["years"][1], g["years"][1])]
                if b and b not in n["bodies"]:
                    n["bodies"].append(b)                   # the ad reader's default body
            for _, sg in SPLITS.get(g["family"], []):
                fams.setdefault(sg["family"], {"family": sg["family"], "label": sg.get("short", sg["name"]),
                                               "color": sg.get("color", "#888888"), "desc": sg.get("desc", ""),
                                               "model": m["model"], "brand": brand})
                names.setdefault(sg["name"], {"name": sg["name"], "family": sg["family"],
                                              "color": sg.get("color", "#888888"), "years": list(sg["years"]),
                                              "bodies": [sg["body"]] if sg.get("body") else list(bodies), "brand": brand,
                                              "model": m["model"], **({"daily": True} if sg.get("daily") else {})})
    day_one = min((r["first_seen"] for r in rows if r["first_seen"] and r["status"] != "skip"), default="")
    cars = []
    for r in active:
        sc = scores.get(r["listing_id"], {})
        days, days_src = listing_days(r, today, same)
        hist = car_hist(r, same)
        older = older_ads(r, same)
        relist = {}
        if older:
            first = car_start(r, same)                     # the car's first ad: its day, and the site it was on
            relist = {"first_seen": min(o["first_seen"] for o in older + [r]),
                      "was": [o["listing_id"] for o in older if o["status"] == "gone"][-3:]}   # saved and shared ads find it
            if ad_start(first) < ad_start(r):
                relist.update(since=ad_start(first), since_on=first["source"])
                up = ad_start(r)                           # known, unless tracking simply began with the ad already up
                if (r.get("listed") or up > day_one) and any(o["status"] == "gone" and (d(o["last_seen"]) - d(up)).days <= 3 for o in older):
                    relist["again"] = up
        est, near = match_comps(r, comps, model, today) if comps else (None, [])
        sold = {"est": est, "vs": round(1 - int(r["price"]) / est, 4) if est else None,
                "refs": [[comp_ref(c), adj] for c, adj in near[:5]]} if near else None
        cars.append({
            "id": r["listing_id"], "url": r["url"], "source": r["source"], "name": r["name"], "family": r["family"],
            "year": int(r["year"]) if r["year"] else None, "body": r["body"], "trans": r["trans"],
            "price": int(r["price"]), "prev_price": int(r["prev_price"]) if r["prev_price"] else None,
            "km": int(r["km"]) if r["km"] else None, "place": r["place"], "trim": r.get("trim", ""),
            "red": [f for f in (r.get("red_flags") or "").split("; ") if f] + ["Version unconfirmed"] * bool(sc.get("doubt")),
            "green": [f for f in (r.get("green_flags") or "").split("; ") if f],
            "flags_read": bool(r.get("flags_read")), "note": r["note"], "desc": r.get("desc", ""),
            "photos": photo_big(r), "_more": more_photos_big(r),
            "first_seen": r["first_seen"], "last_seen": r["last_seen"], "verified": r["verified"],
            "listed": (r.get("listed") or "").rstrip(GUESS) or None, "days": days, **({"seller": r["seller"]} if r.get("seller") else {}), "days_src": days_src,
            **(lambda fp: {"fipe": fp[0], "fipe_k": fp[1]} if fp[0] else {})(fipe_of(r)),
            **({"facts": json.loads("{" + r["facts"] + "}")} if r.get("facts") else {}),      # the price behind the price
            **({"mute": True} if r.get("flags_read") and not r.get("desc") else {}),           # page read: the seller wrote nothing
            "geo": geo_row(r), **({"_vin": r["vin"]} if r.get("vin") else {}),
            "hist": [[dd, pp] for dd, pp in hist] if len(hist) > 1 or older else None, "sold": sold, **sc, **relist})
    firsts = sorted(r["first_seen"] for r in rows if r["first_seen"] and r["status"] != "skip")
    n_rep = len(cars)
    cars = drop_reposts(cars)
    if n_rep - len(cars):
        print(f"Same car posted in several cities on one site: {n_rep - len(cars)} extra posts hidden")
    n_before = len(cars)
    cars = merge_same_car(cars)
    if stats is not None:
        stats["merged"] = n_before - len(cars)
    print(f"Same car on two sites: {n_before - len(cars)} ads folded into another site's listing")
    for c in cars:
        c.pop("_vin", None)
    autos = [c for c in cars if c["trans"] == "a"]
    cars = [c for c in cars if c["trans"] != "a"]
    auto_path = re.sub(r"\.json$", "", path) + "_auto.json"
    for c in autos:
        c["desc"] = c.get("desc", "")[:400]                # keeps the automatics' text light on a phone
    descs = split_desc(cars)
    desc_path = re.sub(r"\.json$", "", path) + "_desc.json"
    more = split_more(cars)
    more_path = re.sub(r"\.json$", "", path) + "_photos.json"
    data = {
        "updated": dt.datetime.now(dt.timezone.utc).isoformat(timespec="minutes"),
        "country": COUNTRY["country"], "currency": COUNTRY["currency"], "links": COUNTRY["links"],
        "baseline": firsts[0] if firsts else "",
        "repo": os.environ.get("GITHUB_REPOSITORY", ""),
        "families": [fams[f] for f in fams if any(c["family"] == f for c in cars)],
        "names": [n for n in names.values() if any(c["name"] == n["name"] for c in cars)],
        "names_all": list(names.values()),            # every tracked model, with or without ads: the ad reader needs them
        "score": {**SCORE, **model_info, "pace": pace(rows, model, same, today)}, "run": run_info or [],
        "areas": AREAS or None,
        "market": market_stats(rows, model, today, same),
        "fipe": fipe_export(active) if FIPE.get("map") else None,
        "searches": [{"source": s, "url": u, "ads": n} for s, u, n in (stats or {}).get("searches", [])],
        "cars": cars,
        "auto_file": os.path.basename(auto_path) if autos else None, "auto_count": len(autos),
        "desc_file": os.path.basename(desc_path),       # ad texts: loaded when a car's details open
        "photos_file": os.path.basename(more_path),     # every ad's other photos: loaded after the list shows
        "index_file": export_index(path),               # cars known only by their address (Webmotors), or None
        "up_file": export_up(path),                     # every Webmotors ad of a tracked car, to tell when a pasted one is gone
        "comps": comp_list,
        "sold_bands": sold_bands(comps, today) if comps else {},
        "sold_hist": sold_history(comps) if comps else {},
        "gone": [{"id": r["listing_id"], "name": r["name"], "family": r["family"], "year": r["year"], "km": r["km"],
                  "body": r["body"], "trans": r["trans"], "price": r["price"], "url": r["url"],
                  "last_seen": r["last_seen"], "days": listing_days(r, d(r["last_seen"]), same)[0]}
                 for r in sorted((r for r in rows if r["status"] == "gone" and d(r["last_seen"])
                                  and (today - d(r["last_seen"])).days <= 90 and not still_for_sale(r, same)),
                                 key=lambda r: r["last_seen"], reverse=True)[:150]],
    }
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    with open(desc_path, "w", encoding="utf-8") as f:
        json.dump(descs, f, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(os.path.dirname(os.path.abspath(path)), f'rules_{COUNTRY["country"].lower()}.json'), "w", encoding="utf-8") as f:
        json.dump(app_rules(), f, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(os.path.dirname(os.path.abspath(path)), f'words_{COUNTRY["country"].lower()}.json'), "w", encoding="utf-8") as f:
        json.dump(app_words(), f, ensure_ascii=False, separators=(",", ":"))
    with open(more_path, "w", encoding="utf-8") as f:
        json.dump(more, f, ensure_ascii=False, separators=(",", ":"))
    if autos or os.path.exists(auto_path):
        adescs = split_desc(autos)
        adesc_path = re.sub(r"\.json$", "", auto_path) + "_desc.json"
        amore = split_more(autos)
        amore_path = re.sub(r"\.json$", "", auto_path) + "_photos.json"
        adata = {**data, "cars": autos, "auto_file": None, "auto_count": len(autos), "gone": [],
                 "desc_file": os.path.basename(adesc_path), "photos_file": os.path.basename(amore_path),
                 "families": [fams[f] for f in fams if any(c["family"] == f for c in autos)],
                 "names": [n for n in names.values() if any(c["name"] == n["name"] for c in autos)]}
        with open(auto_path, "w", encoding="utf-8") as f:
            json.dump(adata, f, ensure_ascii=False, separators=(",", ":"))
        with open(adesc_path, "w", encoding="utf-8") as f:
            json.dump(adescs, f, ensure_ascii=False, separators=(",", ":"))
        with open(amore_path, "w", encoding="utf-8") as f:
            json.dump(amore, f, ensure_ascii=False, separators=(",", ":"))
    return model


def app_rules():
    """The car list's rules for telling which car and version an ad is, for the app's ad reader (site/js/identify.js)."""
    keep = lambda **kw: {k: v for k, v in kw.items() if v}
    one = lambda g, **kw: keep(family=g["family"], name=g["name"], body=g.get("body"), trims=g.get("trims"), trims2=g.get("trims2"), none_text=g.get("none_text"),
                               body_as=g.get("body_as"), **kw)
    split = lambda g, sp: {**one({**g, **sp}, match=sp["match"]), **({"in_text": sp["in_text"]} if "in_text" in sp else {})}      # a split has all of its parent's rules
    return [keep(make=(m.get("make") or "").lower(), match=m.get("match"), none=m.get("none"), none_body=m.get("none_body"), bodies=m.get("bodies"),
                 base=m.get("base"), in_text=m.get("in_text"), in_desc=m.get("in_desc"),
                 gens=[one(g, years=g["years"], by_body=g.get("name_by_body"), code=g.get("code"), need=g.get("need"), bodies=g.get("bodies"),
                           split=[split(g, sp) for sp in g.get("split", [])]) for g in m["generations"]]) for m in MODELS]


def read_ad(title, slug, year, body_raw="", text=""):
    """Everything an ad's words say about which car it is: (family, name, body, version) or None. The collector takes the
    same steps one by one; the app's ad reader takes them at once, and a test compares the two."""
    _, res, _ = identify(title, slug, year, body_raw, text)
    if not res:
        return None
    r = {"family": res[0], "gen": res[1], "name": res[2], "body": res[3], "note": title, "trim": "", "source": "", "url": slug, "year": year, "desc": text}
    apply_split(r)
    return r["family"], r["name"], r["body"], version_in(r["family"], title, slug, year, text)


def split_more(cars):
    """Takes the gallery out of the cars: {car id: packed photo addresses}, the app's photos file."""
    out = {}
    for c in cars:
        t = c.pop("_more", "")
        if t:
            out[c["id"]] = t
    return out


def split_desc(cars):
    """Takes the ad texts out of the cars: {car id: text}, the app's separate file."""
    out = {}
    for c in cars:
        t = c.pop("desc", "")
        if t:
            out[c["id"]] = t
    return out


def prune_snapshots(keep):
    files = sorted(glob.glob(os.path.join(DATA_DIR, "car_listings_*.csv")))
    for f in files[:-keep]:
        for p in (f, marker_of(f), f + ".bak"):
            if os.path.exists(p):
                os.remove(p)


def d(s):
    try:
        return dt.date.fromisoformat(str(s)[:10])
    except (TypeError, ValueError):
        return None
# --------------------------------------------------------------------------------------------
# Main
# --------------------------------------------------------------------------------------------
def selftest(sess, rows):
    by_src = {}
    for r in rows:
        if r["status"] == "active":
            by_src.setdefault(r["source"], []).append(r)
    sample = by_src.get("autotrader", [])[:2] + [v[0] for k, v in by_src.items() if k != "autotrader"][:2]
    for row in sample:
        print("\n", row["source"], row["name"], row["year"], row["place"],
              "\n  stored :", row["price"], "$", row["km"], "km", row["trans"])
        outcome, res = check_listing(sess, row)
        if outcome == "ok":
            print("  read   :", res.get("price"), "$", res.get("km"), "km | gearbox field:", res.get("trans_field"),
                  "| body:", res.get("body_raw"), "| place:", res.get("place"))
            print("  text   :", len(res.get("desc") or ""), "chars of description | flags:", flags_of(res.get("desc")))
            print("  photo  :", photo_of(row, res["_html"], res) or "not found")
        else:
            print("  ->", outcome, res)
    print("\nSearch pages (ads found on page 1):")
    for source, base in SEARCHES:
        r = fetch(sess, base)
        n = len({m.group(2) for m in LINK_RE[source].finditer(r.text)}) if r is not None and r.status_code == 200 else None
        print(f"  {n if n is not None else 'ERR':>4}  {base}")


def main(argv=None):
    ap = argparse.ArgumentParser(description="Daily used-car watcher and Excel builder")
    ap.add_argument("--no-network", action="store_true", help="rebuild the workbook from the latest snapshot only")
    ap.add_argument("--selftest", action="store_true", help="read stored listings + search pages and print what was parsed")
    ap.add_argument("--max-new", type=int, default=MAX_NEW_PER_RUN)
    ap.add_argument("--max-minutes", type=float, default=0,
                    help="stop opening pages after this many minutes (the run still saves and exports; the rest waits)")
    ap.add_argument("--config", help="path of cars_config.json (default: next to the script, or one folder up)")
    ap.add_argument("--data-dir", help="folder for snapshots, workbook and log (default: the script's folder)")
    ap.add_argument("--export-json", help="also write the web app's data file here (e.g. site/data/cars.json)")
    ap.add_argument("--no-xlsx", action="store_true", help="do not build the Excel workbook")
    ap.add_argument("--no-photos", action="store_true", help="do not download photo thumbnails")
    ap.add_argument("--skip-sources", default="", help="comma list of sites not to visit, e.g. carpages")
    ap.add_argument("--keep-snapshots", type=int, default=0, help="delete snapshots older than the newest N (0 = keep all)")
    ap.add_argument("--no-comps", action="store_true", help="do not read sold prices (Bring a Trailer)")
    ap.add_argument("--no-fipe", action="store_true", help="do not fetch FIPE reference prices (Brazil)")
    ap.add_argument("--done-file", help="write 'ok ...' or 'error: ...' here when the run ends (used by CarWatch.xlsm)")
    args = ap.parse_args(argv)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    status = "error: stopped before finishing"
    if args.done_file:
        with open(os.path.join(HERE, args.done_file), "w", encoding="utf-8") as f:
            f.write("running\n")
    try:
        status = run(args) or "ok"
    except SystemExit as e:
        status = f"error: {e}"
        raise
    except Exception as e:
        import traceback
        traceback.print_exc()
        status = f"error: {type(e).__name__}: {e}"
    finally:
        if args.done_file:
            with open(os.path.join(HERE, args.done_file), "w", encoding="utf-8") as f:
                f.write(status + "\n")
        print(status, flush=True)
    if status.startswith("error"):
        sys.exit(1)


def run(args):
    global DATA_DIR, PHOTO_DIR
    if args.data_dir:
        DATA_DIR = os.path.abspath(args.data_dir)
        PHOTO_DIR = os.path.join(DATA_DIR, "photos")
        os.makedirs(DATA_DIR, exist_ok=True)
    print("config:", load_config(args.config), flush=True)
    if getattr(args, "max_minutes", 0):
        DEADLINE[0] = time.time() + args.max_minutes * 60
    skip = {x.strip() for x in (args.skip_sources or "").split(",") if x.strip()}
    if skip:
        SEARCHES[:] = [x for x in SEARCHES if x[0] not in skip]
        SIDE_SEARCHES[:] = [x for x in SIDE_SEARCHES if x[0] not in skip]
        SKIP_SOURCES.update(skip)
    today = dt.date.today()
    prev_path = latest_snapshot()
    rows = load_rows(prev_path)
    n_before = sum(1 for r in rows if r["status"] == "active")
    hist = search_history()
    REFUSED.clear()
    FIPE_RUN.clear()
    print(f"previous snapshot: {os.path.basename(prev_path) if prev_path else 'none'} ({len(rows)} rows)")
    for r in rows:
        if r["status"] == "active" and r["price"].isdigit() and int(r["price"]) < MIN_PRICE:
            if r["prev_price"].isdigit() and int(r["prev_price"]) >= MIN_PRICE:
                r["price"], r["prev_price"] = r["prev_price"], ""
                red = [f for f in (r.get("red_flags") or "").split("; ") if f and f != "Price hidden"]
                r["red_flags"] = "; ".join(red + ["Price hidden"])
            else:
                r["status"] = "unverified"            # no real price known: keep it out of the list until read again
    # automatics are now kept for some families: forget earlier 'automatic' rejections on those sites
    rows = [r for r in rows if not (r["status"] == "skip" and r["source"] in JSON_SEARCH and r["note"].startswith("automatic"))]
    rows, n_again = recheck_old_skips(rows)
    if n_again:
        print(f"{n_again} earlier rejected ads get a second look (they may be one of the newly added cars)", flush=True)
    n_moved = resync_families(rows)
    if n_moved:
        print(f"{n_moved} saved ads moved to a renamed or re-cut generation", flush=True)
    for r in rows:
        apply_split(r)
    n_ver = resync_versions(rows)
    if n_ver:
        print(f"{n_ver} saved ads got another version", flush=True)
    n_hist = backfill_hist(rows)
    if n_hist:
        print(f"price history rebuilt from saved snapshots for {n_hist} listings")

    sess = None
    if not args.no_network:
        if requests is None:
            sys.exit("The 'requests' package is missing: pip install requests")
        sess = requests.Session()
        sess.headers.update({"User-Agent": UA, "Accept-Language": "en-CA,en;q=0.8,fr-CA;q=0.5"})
    if args.selftest:
        selftest(sess, rows)
        return "ok selftest"

    snap = Snapshot(os.path.join(DATA_DIR, SNAPSHOT_FMT.format(today)))       # created before any network call
    stats = dict(checked=0, failed=0, gone=0, back=0, price_changes=0, candidates=0, new=0, skipped=0,
                 photos_new=0, searches=[])
    new_rows = []
    if sess is not None:
        t0 = time.time()
        side = read_sites()                              # in the background, while the older sites are read
        passed = {r["listing_id"] for r in rows if r["status"] == "skip" and r["source"] in WHOLE}       # rejected earlier
        known = {r["listing_id"] for r in rows} - passed
        found = search_ids(sess, known, stats)           # searches first: their data
        if any(it.get("source") in WHOLE for it in SEARCH_SEEN.values()):
            rows = [r for r in rows if r["listing_id"] not in passed]      # the search data judges them again every day
        else:                                            # no data in the pages today: links only, as they were
            found = {lid: f for lid, f in found.items() if lid not in passed}
        take_sites(side, known, found, stats)
        t1 = time.time()
        refresh_existing(sess, rows, today.isoformat(), stats, new_waiting=bool(found))
        t2 = time.time()
        new_rows = discover_new(sess, rows, today.isoformat(), stats, args.max_new, found)
        late = stats.pop("late_ids", set())
        if late and not time_up():                       # new ads done early: re-check what was held back
            stats["late"] = 0
            refresh_existing(sess, [r for r in rows if r["listing_id"] in late], today.isoformat(), stats)
            stats.pop("late_ids", None)
        # photos last: a gallery waits a day, a re-check or a new ad should not
        stats["photos_read"] = read_photos(sess, rows + new_rows, today.isoformat())
        stats["minutes"] = (round((t1 - t0) / 60), round((t2 - t1) / 60), round((time.time() - t2) / 60))
        n_old = set_aside(rows, today.isoformat())
        if n_old:
            print(f"{n_old} ads not confirmed for {STALE_DAYS} days: off the list until they are", flush=True)
        for r in rows + new_rows:
            apply_split(r)
        resync_versions(rows + new_rows)
        if not args.no_photos:
            download_photos(sess, rows + new_rows, stats)
    n_flags = reread_flags(rows, today.isoformat() if sess is not None else "")
    if n_flags:
        print(f"{n_flags} saved ads got other flags from the text kept with them")
    regear(rows)
    gear_flags(rows + new_rows)
    km_flags(rows + new_rows)
    for r in rows + new_rows:                            # a split can land an automatic in a manual-only
        if r["status"] == "active" and r["trans"] == "a" and r["family"] not in ALLOW_AUTO:   # generation (FB Si)
            r["status"], r["note"] = "skip", (r["note"] + "; automatic in a manual-only generation").strip("; ")
    for r, why in drop_by_text(rows + new_rows):
        print(f"   {why}: {r['note'][:70]} | {(r.get('desc') or '')[:90]}")
    if COUNTRY["country"] == "BR" and FIPE_CFG:
        fpath = os.path.join(DATA_DIR, "fipe_cache.json")
        if sess is not None and not args.no_fipe:
            try:
                update_fipe(sess, rows + new_rows, fpath)
            except Exception as e:                       # never let the reference prices break the run
                print(f"FIPE update failed: {e}")
                FIPE_RUN["tried"] = True
        load_fipe(fpath)
    for r in rows + new_rows:
        r["place"] = tidy_place(r["place"])
    n_drop = drop_sold_text(rows + new_rows, today)
    if n_drop:
        print(f"ad text dropped from {n_drop} ads sold or removed more than {SOLD_TEXT_DAYS} days ago")
    for r in rows + new_rows:
        snap.add(r)
    snap.finish()
    all_rows = rows + new_rows
    comps = []
    if args.export_json and not args.no_comps:
        try:
            comps = update_comps(sess, stats)
        except Exception as e:                           # sold prices are extra: never stop the run for them
            print("!! sold prices not updated:", type(e).__name__, e)

    run_info = []
    if sess is not None:
        run_info.append(f"Checked {stats['checked']} ads ({stats['failed']} unreadable), {stats['price_changes']} price "
                        f"changes, {stats['gone']} newly gone, {stats['back']} back")
        run_info.append(f"Search: {stats['candidates']} unseen ads, {stats['new']} added, {stats['skipped']} rejected "
                        f"(remembered), {stats['photos_new']} new photos"
                        + (f", {stats['prefiltered']} other cars in the results not opened" if stats.get("prefiltered") else ""))
        if stats.get("listed"):
            run_info.append(f"{stats['listed']} ads still on the search pages and read yesterday: not opened today")
        if "minutes" in stats:
            run_info.append("Minutes: searches {}, re-checks {}, new ads {}".format(*stats["minutes"]))
        if stats.get("late") or time_up():
            run_info.append(f"Out of time: {stats.get('late', 0)} ads not re-checked; the next run carries on")
        if "index" in stats:
            run_info.append(f"Webmotors index: {stats['index']} tracked cars, {stats['index_new']} of them new today")
        if stats.get("seen_in_search"):
            run_info.append(f"{stats['seen_in_search']} ads confirmed from the search pages, without opening them")
        extra = [f"{stats[k]} {what}" for k, what in (("whole", "ads added whole from Autotrader's search pages"), ("pages_read", "of their own pages read, for the date and the body"),
                                                      ("new_auto", "automatics added from search data"), ("details_read", "ads read for their description"),
                                                      ("photos_read", "for their photos")) if stats.get(k)]
        if extra:
            run_info.append("Also: " + ", ".join(extra))
        if "comps_total" in stats:
            run_info.append(f"Sold prices: {stats['comps_new']} new Bring a Trailer results "
                            f"({stats['comps_pages']} pages read), {stats['comps_total']} stored")
        n_rest = sum(1 for _, _, n in stats["searches"] if n == "resting")
        if n_rest:
            run_info.append(f"{n_rest} searches resting: no ads for {REST_AFTER} runs in a row, read once a week")
        for source, base, n in stats["searches"]:
            if n == "resting":
                continue
            if n == 0 and source in JSON_SEARCH | SIDE:   # pages that exist: simply none for sale today
                run_info.append(f"   {n!s:>8} ads  {base}  (none for sale today)")
                continue
            flag = "  <-- check this search" if (n == 0 or isinstance(n, str)) else ""
            run_info.append(f"   {n!s:>8} ads  {base}{flag}")
    else:
        run_info.append("Rebuilt from the saved snapshot (no web access this run)")
    n_active = sum(1 for r in all_rows if r["status"] == "active")
    n_gone = sum(1 for r in all_rows if r["status"] == "gone")
    if not args.no_xlsx:
        path, (n_active, n_gone, n_emb, n_form) = write_workbook(all_rows, today, run_info)
        print(f"workbook: {os.path.basename(path)} | photos embedded {n_emb} / formula {n_form}")
    if args.export_json:
        ALERT_MODEL.clear()
        ALERT_MODEL.update(export_json(all_rows, args.export_json, run_info, stats if sess is not None else None, comps))
        print("web data:", args.export_json)
    if sess is not None and os.environ.get("CARWATCH_ALERTS") == "1":
        sent, topics = phone_alerts(sess, all_rows, today.isoformat())
        run_info.append(f"Phone alerts: {sent} of {topics} model topics sent")
        watches = load_watches(os.path.join(os.path.dirname(os.path.abspath(args.config)), "watches"))
        if watches:
            n = watch_alerts(sess, all_rows, today.isoformat(), watches)
            msg = f"Personal alerts: {len(watches)} watch lists, {n} messages sent"
            if today.weekday() == 6 and os.environ.get("GITHUB_EVENT_NAME", "schedule") == "schedule":   # Sunday run
                msg += f", {weekly_summary(sess, all_rows, today.isoformat(), watches)} weekly summaries"
            run_info.append(msg)
    problems = health_problems(stats, n_active, n_before, hist) if sess is not None else []
    if args.export_json:
        hp = os.path.join(os.path.dirname(os.path.abspath(args.export_json)), f"health_{COUNTRY['country'].lower()}.json")
        write_health(hp, sess is not None, stats, n_active, n_before, problems)
        print("health:", hp, "ok" if not problems else f"{len(problems)} problems")
    for _, en, _ in problems:
        run_info.append(f"!! {en}")
    if problems:
        run_info.append("Owner alarm: " + ("sent" if owner_alarm(sess, problems) else "not sent"))
    if args.keep_snapshots:
        prune_snapshots(args.keep_snapshots)
    print(f"snapshot: {os.path.basename(snap.path)} | active {n_active}, gone {n_gone}")
    for line in run_info:
        print(line)
    with open(os.path.join(DATA_DIR, "collector_log.txt"), "a", encoding="utf-8") as f:
        f.write(f"{dt.datetime.now():%Y-%m-%d %H:%M} active={n_active} gone={n_gone} "
                f"{ {k: v for k, v in stats.items() if k != 'searches'} } searches={stats['searches']}\n")
    if sess is None:
        return f"ok {n_active} cars (rebuilt from saved data)"
    return (f"ok {n_active} cars: {stats['new']} new, {stats['gone']} sold/removed, "
            f"{stats['price_changes']} price changes")


# The rest of the collector, in files of its own. They reach this module's state as cc.<name>; their names
# (update_fipe, update_comps, phone_alerts, write_workbook...) are available here as if defined in this file.
from cw_fipe import *      # noqa: E402,F401,F403  FIPE reference prices (Brazil)
from cw_comps import *     # noqa: E402,F401,F403  Bring a Trailer sold prices
from cw_relist import *    # noqa: E402,F401,F403  cars taken down and posted again
from cw_price import *     # noqa: E402,F401,F403  the fair price and the score
from cw_read import *      # noqa: E402,F401,F403  what an ad's words say: gearbox, flags, wanted ads, the real price
from cw_search import *    # noqa: E402,F401,F403  the sites' search pages: whole ads from Autotrader, most of one from Kijiji
from cw_sites import *     # noqa: E402,F401,F403  Chaves na Mao, SoCarrao, UsadosBR, Craigslist
from cw_index import *     # noqa: E402,F401,F403  Webmotors' index of ad addresses
from cw_alerts import *    # noqa: E402,F401,F403  phone alerts, watch lists, health check, owner alarm
from cw_excel import *     # noqa: E402,F401,F403  the Excel workbook

try:
    load_config()
except FileNotFoundError:
    pass
