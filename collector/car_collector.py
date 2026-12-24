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
PAGES_PER_SEARCH = 3                               # result pages read per search
PAGES_JSON = 20                                    # NaPista / Mobiauto: their search data is read directly (stops early)
SEARCH_SEEN = {}                                   # today's search data per ad id (NaPista / Mobiauto)
AUTO_FOUND = {}                                    # automatics found today for families that allow them
SEARCH_LISTED = set()                              # ad ids on today's Autotrader / Kijiji search pages
REFRESH_SHARE = 0.6                                # re-checks may use this share of the time left while new ads wait
ALLOW_AUTO = set()                                 # families kept with automatics too (Brazil: FB Civic, Yaris sedan)
SPLITS = {}                                        # family -> [(title regex, sub-generation)]: e.g. FA5 Civic Si apart
GEN_BODY = {}                                      # family -> the only body it came in ('body' in the config)
GONE_RECHECK_DAYS = 7                              # keep re-checking 'gone' ads this long (they sometimes return)

# Searches come from cars_config.json (per car, per site). Extra searches can be added here as (source, url).
EXTRA_SEARCHES = []
SEARCHES = []                                       # filled by load_config()
SIDE = {"chavesnamao", "socarrao", "usadosbr", "craigslist", "webmotors"}   # sites read by cw_sites.py, alongside the others
SIDE_SEARCHES = []                                  # their searches, also from the config
DAILY = set()                                       # families the config calls daily drivers

# Score settings: written to the Summary tab every day. Change them HERE to make a change stick.
SCORE = {
    "base": 5.0,                       # score of a car priced exactly at its fair price
    "gearbox": {"\u2714 Manual": 0.0, "? Unconfirmed": -0.5, "\u26A0 Conflict": -1.0, "Automatic": 0.0},
    "red": {"Rebuilt title": -3.0, "Salvage title": -4.0, "Accident mentioned": -1.0, "Sold as-is": -1.0,
            "Needs work": -1.5, "Modified": -0.5, "Price hidden": -1.0, "Gearbox problem": -1.0,
            "Clutch slipping": -0.5, "Mileage looks wrong": -0.5},
    "green": {"Rod bearings done": 1.0, "Subframe reinforced": 0.5, "VANOS/timing done": 0.5,
              "Clutch done": 0.5, "Gearbox serviced": 0.5, "Service records": 0.5, "No accidents stated": 0.5,
              "One owner": 0.5, "Winter stored": 0.5},
    "green_cap": 2.0,
}

MIN_PRICE = 1500                     # below this the ad is not showing a real price ($1 = "call us" / sale pending)
MAX_PRICE = {"CA": 1_000_000, "BR": 8_000_000}   # above this it's a typo ($1,699,000 for a 2004 STI)
COLS = ["listing_id", "source", "family", "gen", "name", "year", "body", "price", "km", "trans",
        "place", "url", "photo_id", "note", "first_seen", "last_seen", "prev_price", "status", "verified",
        "trim", "red_flags", "green_flags", "flags_read", "photo_alt", "desc", "listed", "price_hist", "page_read", "photo_more"]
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
TRIMS = {}             # family -> ([(regex, label)], multi)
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
    searches, side = [], []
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
                TRIMS.setdefault(g["family"], ([(rx, lab) for rx, lab in g["trims"]], bool(g.get("trim_multi"))))
            if g.get("smg_risk"):
                NEEDS_TEXT_CONFIRM.add(g["family"])
            if g.get("allow_auto"):
                ALLOW_AUTO.add(g["family"])
            if g.get("daily"):
                DAILY.add(g["family"])
            if g.get("body"):
                GEN_BODY[g["family"]] = g["body"]
            if g.get("comps"):
                c = COMPS.setdefault(g["family"], {**g["comps"], "years": list(g["years"])})
                c["years"] = [min(c["years"][0], g["years"][0]), max(c["years"][1], g["years"][1])]
        for src, urls in (m.get("searches") or {}).items():
            for u in urls:
                if (src, u) not in searches + side:
                    (side if src in SIDE else searches).append((src, u))
    SEARCHES = searches + [s for s in EXTRA_SEARCHES if s not in searches]
    SIDE_SEARCHES = side + [(src, u) for src, urls in (cfg.get("sites") or {}).items() for u in urls]   # whole-site lists, not per car
    return cfg_path


def _norm(text):
    return (text or "").lower().replace("-", " ").replace("_", " ")


def detect_key(title: str, slug: str, year, ignore_make=False):
    """-> the matching model (dict) from cars_config.json, or None."""
    if year is None:
        return None
    t = _norm(title + " " + slug)
    for m in MODELS:
        if m.get("make") and not ignore_make and m["make"].lower() not in t:
            continue
        if not all(re.search(rx, t) for rx in m.get("match", [])):
            continue
        if any(re.search(rx, t) for rx in m.get("none", [])):
            continue
        if gen_for(m, year, t):
            return m
    return None


def identify(title, slug, year, body_raw=""):
    """What an ad is, from its title, address slug, year and the site's body text, the one step the collector
    and the tests share. -> (model, (family, gen, name, body), "") for a car on the list; (model, None, reason)
    when the model is on the list but the body is not (for that year); (None, None, reason) otherwise."""
    title, slug = title or "", slug or ""
    key = detect_key(title, slug, year)
    if not key:
        return None, None, "not one of the cars on the list"
    if any(re.search(rx, _norm(body_raw)) for rx in key.get("none_body", [])):
        return key, None, f"body not on the list ({body_raw})"          # a hatchback Yaris, a coupe Civic
    text = slug + " " + title
    body = fix_body(key, body_of(body_raw or "", text), text)
    try:
        fam, gen, name = classify(key, year, body, f"{title} {slug}")
    except ValueError:                                   # a 2012 335i sedan is an F30, not an E90
        return key, None, f"body not on the list for that year ({body})"
    return key, (fam, gen, name, body), ""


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
    fits = lambda g: ((body is None or not g.get("bodies") or body in g["bodies"])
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
    name = (g.get("name_by_body") or {}).get(body, g["name"])
    return g["family"], name.split(" ")[0], name


def classify_trans(family: str, field: str, desc: str) -> str:
    """m = manual confirmed, c = field and text disagree, u = unconfirmed, a = automatic/unknown (skipped)."""
    f, d = (field or "").lower(), (desc or "").lower()
    d = re.sub(r"manual (e|do|da|de) (chave|propriet\w*|dono|instru\w*|revis\w*)|manuais|piloto autom\u00e1tico|"
               r"ar(-| )condicionado autom\u00e1tico|climatizador autom\u00e1tico|far(o|\u00f3)is autom\u00e1ticos", " ", d)
    pt_auto = bool(re.search(r"c[a\u00e2]mbio:?\s*(autom|cvt)|autom[a\u00e1]tic[oa] de \d marchas|transmiss[a\u00e3]o autom", d))
    pt_man = bool(re.search(r"c[a\u00e2]mbio:?\s*(manual|mec)|manual de [456] marchas|transmiss[a\u00e3]o manual", d))
    if pt_auto and not pt_man:
        return "a"                                      # Brazil: the seller says automatic, the data field is often wrong
    auto_w = r"auto|smg|dct|dkg|steptronic|sequential|dual|cvt|tiptronic|\bpdk\b|\bsst\b"   # 'Autom\u00e1tico/Automatizado' too
    field_a = bool(re.search(auto_w, f))
    field_m = bool(re.search(r"manual|manuel|stick|6[- ]?spd|6mt", f)) and not field_a
    text_m = bool(re.search(r"6[- ]?speed manual|\b6[- ]?spd\b|\b6mt\b|\bmanual\b|\bmanuel+e?\b|\bstick\b|three[- ]pedal", d)) or pt_man
    text_a = bool(re.search(r"\bsmg\b|steptronic|\bautomatic\b|\bautomatique\b|\bdct\b|\bdkg\b|tiptronic|paddle"
                            r"|\bpdk\b|\btc[ -]?sst\b|\bsst\b|twin[ -]clutch"     # Porsche PDK, Evo X MR's TC-SST
                            r"|c\u00e2mbio autom|cambio autom|\bautom\u00e1tic[oa]\b|\bautomatizad[oa]\b|\bcvt\b", d))
    if field_m and text_a:
        return "c"
    if field_m:
        return "m" if (family not in NEEDS_TEXT_CONFIRM or text_m) else "u"
    if field_a and text_m:
        return "c"
    if text_m and not text_a and not field_a:
        return "u"
    return "a"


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


def trim_of(family, text):
    t = _norm(text)
    rules, multi = TRIMS.get(family, ([], False))
    found = []
    for rx, label in rules:
        if re.search(rx, t) and label not in found:
            found.append(label)
            if not multi:
                break
    return " ".join(found[:2])


FLAG_RULES = {
    "Rebuilt title": r"rebuilt (title|status|vehicle)|(title|status|brand(ed)?)\s*[:\-]?\s*rebuilt|reconstruit",
    "Salvage title": r"\bsalvage\b|irr[e\u00e9]cup[e\u00e9]rable",
    "Accident mentioned": r"(minor|small|light|previous|prior|front|rear|side)[- ](end )?(accident|collision|damage)"
                          r"|accident (history|reported|claim|repaired)|carfax shows|claims? (of|totall?ing) \$?\d"
                          r"|passagem (por|em) leil[a\u00e3]o|sinistrad|recuperad[oa] de sinistro|chassi remarcado"
                          r"|indenizad[oa] (pela|por) seguradora",
    "Sold as-is": r"\bas[- ]is\b|tel quel|not (safety )?certified|without (a )?safety|unsafetied|vendo no estado|no estado em que se encontra",
    "Needs work": r"needs (some )?(work|tlc|repair|a clutch|clutch|engine|transmission)|check engine light"
                  r"|engine (knock|noise)|does not run|not running|project car|mechanic.?s special"
                  r"|precisa de (reparo|reforma|manuten)|para reforma|n[a\u00e3]o liga|motor (batendo|fundido)|para ret[i\u00ed]fica",
    "Modified": r"\btuned\b|\bmodified\b|\bmods\b|coilovers?|\bheaders\b|supercharg|turbo kit|\bstage ?[123]\b"
                r"|aftermarket (exhaust|intake|suspension)|\bcat[- ]?back\b"
                r"|rebaixad|\bremap|turbinad|preparad[oa] |escape esportivo|suspens[a\u00e3]o (de )?rosca",
    "Rod bearings done": r"rod bearings? (were |have been |was )?(done|replaced|serviced|upgraded)"
                         r"|(new|replaced|fresh|upgraded) rod bearings|rod bearing (service|job|replacement)"
                         r"|coussinets (de bielle )?(remplac|fait)",
    "Subframe reinforced": r"subframe (reinforc|repair|plates?|kit|fixed|done)|reinforced (rear )?subframe|reinforcement plates",
    "VANOS/timing done": r"vanos (rebuilt|done|replaced|serviced|seals)|new (timing chain|chain guides|vanos)"
                         r"|(timing chain|chain guides?) (were |was |have been )?(done|replaced|serviced)",
    "Clutch done": r"new clutch|clutch (was |has been )?(replaced|done|installed)|recent(ly replaced)? clutch"
                   r"|nouvel embrayage|embrayage (neuf|remplac)|embreagem (nova|trocada|rec[e\u00e9]m trocada)",
    "Service records": r"service (records|history)|maintenance (records|history)|records available|full history"
                       r"|dealer (maintained|serviced)|carnet d.entretien|historique d.entretien"
                       r"|revis(?:[o\u00f5]es|ado) (?:\w+ ){0,3}concession[a\u00e1]ria|todas as revis[o\u00f5]es|manual e chave reserva",
    "No accidents stated": r"no accidents?|accident[- ]free|never been in an accident|sans accident|jamais accident"
                           r"|aucun accident|clean carfax|nunca batid|sem batida|sem sinistro|sem passagem por leil",
    "One owner": r"\bone owner\b|\b1 owner\b|single owner|1 propri[e\u00e9]taire|un (seul )?propri[e\u00e9]taire"
                 r"|[u\u00fa]nico dono|1 dono\b",
    "Winter stored": r"never seen (a )?winter|no winters?|winter stored|stored (for the |in )?winters?"
                     r"|summer (car|only|driven)|jamais (roul[e\u00e9]e? l.)?hiver|remis[e\u00e9]e? l.hiver",
    # gearbox: service and faults (any gearbox), clutch (manuals only, see GEAR_ONLY)
    "Gearbox serviced": r"(troca|trocad[oa]|substitu\w*) (do |de )?([o\u00f3]leo|fluido) (do |de |da )?(c[a\u00e2]mbio|cvt|transmiss)"
                        r"|([o\u00f3]leo|fluido) (do |de |da )?(c[a\u00e2]mbio|cvt|transmiss\w*)( cvt| autom\w*)? (trocad|novo|substitu)"
                        r"|c[a\u00e2]mbio (revisado|retificado|reformado|refeito|novo)"
                        r"|transmission (fluid|oil|service) (was |has been )?(done|changed|replaced|flushed)"
                        r"|(new|rebuilt) (transmission|gearbox)|(transmission|gearbox) (was |has been )?(rebuilt|replaced)",
    "Gearbox problem": r"c[a\u00e2]mbio (dando |com |d[a\u00e1] )?(trancos?|solavancos?)"
                       r"|c[a\u00e2]mbio (patinando|arranhando|com (defeito|problema|barulho|ru[i\u00ed]do))"
                       r"|marchas? (escapando|arranhando)|(?<!sem )(?<!nenhum )(defeito|problema) no c[a\u00e2]mbio"
                       r"|transmission (slipping|slips|problem|issue|needs)|(slipping|harsh) (shifts?|shifting)"
                       r"|grinds? (into|in) (\w+ )?gear",
    "Clutch slipping": r"embreagem (patinando|alta|no fim|ruim|batendo)|clutch (is )?slipping|slipping clutch",
}
GEAR_ONLY = {"Clutch done": "manual", "Clutch slipping": "manual"}      # no clutch pedal on an automatic
GEAR_FLAGS = ("Gearbox serviced", "Gearbox problem", "Clutch slipping")  # added later: also read from stored ad text


BAD_FOR_FIT = r"Rebuilt|Salvage|Mileage looks wrong"      # left out of the fair-price model
KM_PLACEHOLDER = re.compile(r"^(\d)\1{4,}$|^1234567?8?9?$|^12345$")


def km_flags(rows):
    """'Mileage looks wrong': over 600,000 km, a placeholder (123456, 999999), or over 60,000 km a year past
    150,000 km. The ad stays listed, but its km would bend the fair price of every similar car."""
    yr = dt.date.today().year
    for r in rows:
        if r["status"] != "active":
            continue
        red = [f for f in (r.get("red_flags") or "").split("; ") if f and f != "Mileage looks wrong"]
        km = int(r["km"]) if str(r["km"]).isdigit() else 0
        age = max(1, yr - int(float(r["year"])) + 1) if r["year"] else 1
        if km and (km > 600000 or KM_PLACEHOLDER.match(str(km)) or (km > 150000 and km / age > 60000)):
            red.append("Mileage looks wrong")
        r["red_flags"] = "; ".join(red)


def gear_flags(rows):
    """Gearbox-aware flags: adds the gearbox flags to ads read before they existed, and drops clutch flags
    from automatics."""
    for r in rows:
        red = [f for f in (r.get("red_flags") or "").split("; ") if f]
        green = [f for f in (r.get("green_flags") or "").split("; ") if f]
        if r.get("flags_read") and r.get("desc"):
            nr, ng = flags_of((r.get("note") or "") + "\n" + r["desc"])
            red += [f for f in nr.split("; ") if f in GEAR_FLAGS and f not in red]
            green += [f for f in ng.split("; ") if f in GEAR_FLAGS and f not in green]
        if r.get("trans") == "a":
            red = [f for f in red if GEAR_ONLY.get(f) != "manual"]
            green = [f for f in green if GEAR_ONLY.get(f) != "manual"]
        r["red_flags"], r["green_flags"] = "; ".join(red), "; ".join(green)


def flags_of(text):
    t = (text or "").lower()
    red = [k for k in SCORE["red"] if k in FLAG_RULES and re.search(FLAG_RULES[k], t)]       # 'Price hidden' has no
    green = [k for k in SCORE["green"] if k in FLAG_RULES and re.search(FLAG_RULES[k], t)]   # text rule: set elsewhere
    return "; ".join(red), "; ".join(green)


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
                                    and not re.search(r"\[v[345]\]$", r["note"]))]


SKIP_TAG = "[v5]"                                    # bumped when the car list grows: older rejections get a second look


def recheck_old_skips(rows):
    """Ads rejected before the current SKIP_TAG get one second look when the rules changed in their favour:
    'not one of the cars on the list' whose address names a car tracked now (a Kijiji address with a year must fit a
    generation: a 1987 Supra is an A70 now; one without a year, as on Autotrader, must name a model marked "recheck"),
    and Kijiji ads rejected as automatic whose title says manual (the title counts for the gearbox now)."""
    keep, n = [], 0
    for r in rows:
        if (r["status"] == "skip" and r["note"].startswith("automatic") and not r["note"].endswith(SKIP_TAG)
                and r["source"] == "kijiji"
                and re.search(r"\bmanu[ae]l|\b[56] ?(mt|spd|speed)\b|\bstick\b", _norm(r["url"].rsplit("/", 2)[-2]))):
            n += 1                                       # '2013 Mazda Miata GS manual': the title says manual now counts
            continue
        if r["status"] == "skip" and r["note"].startswith("not one of the cars") and not r["note"].endswith(SKIP_TAG):
            slug = r["url"].rsplit("/", 2)[-2] if r["source"] == "kijiji" else r["url"].rsplit("/", 1)[-1]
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


MOBI_IMG = "https://image1.mobiauto.com.br/images/api/images/v1.0/{}/transform/fl_progressive,f_webp,q_70,w_1080"


def br_search_items(source, html):
    """Ads in a NaPista / Mobiauto search page (main results only), with what a card needs."""
    m = re.search(r'(?is)<script[^>]+id=["\']__NEXT_DATA__["\'][^>]*>(.*?)</script>', html)
    if not m:
        return []
    try:
        pp = json.loads(m.group(1))["props"]["pageProps"]
    except (ValueError, KeyError):
        return []
    out = []
    if source == "napista":
        for o in (pp.get("searchResult") or {}).get("offers") or []:
            loc = o.get("location") or {}
            ph = sorted(o.get("photos") or [], key=lambda x: x.get("order", 0))
            out.append({"key": str(o.get("id")), "title": f'{o.get("modelYear", "")} {o.get("versionName", "")}',
                        "year": to_int(o.get("modelYear")), "gear": str(o.get("versionName") or ""),
                        "price": to_int(o.get("price")), "km": to_int(o.get("mileage")),
                        "place": _place(loc.get("city"), loc.get("uf")), "body_raw": str(o.get("versionName") or ""),
                        "photo": ph[0].get("url", "") if ph else "", "photos": [x.get("url", "") for x in ph],
                        "listed": str(o.get("createdDate") or "")[:10] if re.match(r"\d{4}-", str(o.get("createdDate") or "")) else ""})
    else:
        for o in (pp.get("deals") or {}).get("results") or []:
            tr = o.get("trim") or {}
            body = (tr.get("bodystyle") or {}).get("name") or ""
            title = " ".join(str(x) for x in ((tr.get("model") or {}).get("year"), (tr.get("make") or {}).get("name"),
                                                (tr.get("model") or {}).get("name"), tr.get("name"), body) if x)
            loc = (o.get("dealer") or {}).get("location") or o.get("location") or {}
            img = (o.get("images") or [{}])[0].get("imageId")
            ids = [x.get("imageId") for x in o.get("images") or [] if isinstance(x, dict) and x.get("imageId")]
            out.append({"key": str(o.get("id")), "title": title,
                        "year": to_int((tr.get("model") or {}).get("year") or tr.get("productionYear")),
                        "gear": str((tr.get("transmission") or {}).get("name") or ""),
                        "price": to_int(o.get("price")), "km": to_int(o.get("km")),
                        "place": _place(loc.get("city"), loc.get("state") or loc.get("uf")), "body_raw": body,
                        "photo": MOBI_IMG.format(img) if img else "", "photos": [MOBI_IMG.format(i) for i in ids],
                        "listed": ""})
    return out


AUTO_IN_TITLE = re.compile(r"\baut\b|\baut\.|\bauto\b|autom[a\u00e1]tic|automatizad|\bcvt\b|tiptronic|steptronic|\bdct\b|\bsmg\b", re.I)


def is_auto_gear(gear):
    return bool(AUTO_IN_TITLE.search(gear or "")) and not re.search(r"manual|\bmec", gear or "", re.I)


def resync_families(rows):
    """Saved ads follow the car list: a generation renamed or re-cut (NSX 91-01 became NA1 / NA2), or an ad its model
    now rules out by a word and another model claims (a Mini 'Cooper 1.6 S' is a Cooper S, not a Cooper 1.6)."""
    n, model_of = 0, {}
    for m in MODELS:
        for g in m["generations"]:
            for fam in [g["family"]] + [sp["family"] for sp in g.get("split", [])]:
                model_of.setdefault(fam, m)
    for r in rows:
        if not r["family"] or not str(r["year"]).isdigit():
            continue
        slug = r["url"].rsplit("/", 2)[-2] if r["source"] == "kijiji" else r["url"].rsplit("/", 1)[-1]
        if r["family"] in FAMILY_STYLE:
            text = _norm(f'{r["note"]} {slug}')
            if not any(re.search(rx, text) for rx in model_of.get(r["family"], {}).get("none", [])):
                continue
        key = detect_key(r["note"], slug, int(r["year"]))
        if not key or key is model_of.get(r["family"]):
            continue
        try:
            r["family"], r["gen"], r["name"] = classify(key, int(r["year"]), r["body"] or "unk", f'{r["note"]} {slug}')
        except ValueError:
            continue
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


def drop_by_desc(rows):
    """A dealer title can name the wrong version ('Corsa GSi' over a 1.0 Corsa Wind). A model's none_desc
    patterns, found in the ad's own description, take the ad off the list."""
    pats = {}
    for m in MODELS:
        for g in m.get("generations", []) if m.get("none_desc") else []:
            pats[g["family"]] = m["none_desc"]
            for sp in g.get("split", []) or []:
                if isinstance(sp, dict) and sp.get("family"):
                    pats[sp["family"]] = m["none_desc"]
    n = 0
    for r in rows:
        rx = pats.get(r["family"])
        if rx and r["status"] in ("active", "unverified") and r.get("desc") \
                and any(re.search(x, _norm(r["desc"])) for x in rx):
            r["status"] = "skip"
            r["note"] = (r["note"] + "; description names another version").strip("; ")
            n += 1
    return n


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
            out = [u.split("?")[0] + "?rule=kijijica-960-jpg" if "media.kijiji.ca" in u else u for u in out]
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
    if GONE_TEXT.search(info.get("text", "")[:6000]) and info.get("price") is None:
        return "gone", "page says the listing is no longer available"
    if info.get("price") is None:
        return "fail", "could not read the price from the page"
    if info.get("km") and row["km"] and abs(info["km"] - int(row["km"])) > 2000:
        return "gone", f"odometer now {info['km']} km: a different car on the same address"
    info["_html"] = r.text
    return "ok", info


def apply_page_details(row, info, today):
    """Flags, trim and photo from a freshly read page (only overwrite when the page gave something)."""
    desc = info.get("desc") or ""
    if len(desc) >= 40:
        red, green = flags_of((info.get("title") or "") + "\n" + desc)
        row["red_flags"], row["green_flags"], row["flags_read"] = red, green, today
        row["desc"] = re.sub(r"\s+", " ", desc).strip()[:700]
    t = trim_of(row["family"], (info.get("title") or "") + " " + row["url"].rsplit("/", 1)[-1])
    if t:
        row["trim"] = t
    pid = photo_of(row, info.get("_html", ""), info)
    if pid and pid != row["photo_id"]:
        row["photo_id"], row["photo_alt"] = pid, ""
    set_photos(row, page_photos(row, info.get("_html", ""), info))
    ls = info.get("listed")
    if ls and "2000-01-01" <= ls <= today:
        row["listed"] = min(ls, row["listed"]) if row.get("listed") else ls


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
            if not last or (d(today) - last).days > GONE_RECHECK_DAYS:
                continue
        elif st not in ("active", "unverified"):
            continue
        seen = SEARCH_SEEN.get(row["listing_id"])
        if seen and seen.get("price") and not (seen.get("km") and row["km"] and abs(int(seen["km"]) - int(row["km"])) > 2000):
            outcome, res = "ok", {"price": seen["price"], "km": seen["km"] if (seen.get("km") or 0) >= 500 else None,
                                  "_search": True}
            if seen.get("photos") and not row.get("photo_more"):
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
            if res.get("km"):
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


def search_ids(sess, known, stats):
    found = {}
    SEARCH_SEEN.clear()
    AUTO_FOUND.clear()
    SEARCH_LISTED.clear()
    rest, today, emptied = load_rest(), dt.date.today(), []
    for source, base in SEARCHES:
        if resting(rest, base, today):
            stats["searches"].append((source, base, "resting"))
            continue
        rx = LINK_RE[source]
        seen_here, status, read = set(), None, False
        for i in range(PAGES_JSON if source in JSON_SEARCH else PAGES_PER_SEARCH):
            if time_up():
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
            page_ids = {}
            for m in rx.finditer(r.text):
                page_ids[make_id(source, m.group(2))] = HOSTS[source] + m.group(1)
            if source in JSON_SEARCH:
                items = br_search_items(source, r.text)
                fresh = {make_id(source, it["key"]) for it in items} - seen_here
                if not fresh:
                    break                                # last page (or paging not supported)
                seen_here |= fresh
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


def discover_new(sess, rows, today, stats, max_new, found=None):
    known = {r["listing_id"] for r in rows}
    if found is None:
        found = search_ids(sess, known, stats)
    stats["candidates"] = len(found)
    added, skipped = [], []
    queues = {}
    for lid, (source, url, n) in found.items():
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
        info = parse_listing(r.text)
        slug = url.rsplit("/", 1)[-1] if source != "kijiji" else url.rsplit("/", 2)[-2]
        if source in SIDE:                               # the search data leads; the page adds the text and the photos
            it, slug = SEARCH_SEEN.get(lid) or {}, ""
            info.update({k: it[k] for k in ("title", "year", "price", "km") if it.get(k)},
                        **{k: info.get(k) or it.get(k, "") for k in ("body_raw", "listed")},
                        # a Chaves na Mao page also states the site's own town; Craigslist's page is the more exact
                        place=info.get("place") if source == "craigslist" and info.get("place") else it.get("place") or info.get("place", ""),
                        trans_field=it.get("gear") or info.get("trans_field", ""))
        key, ident, why = identify(info.get("title", ""), slug, info.get("year"), info.get("body_raw", ""))
        reason = ""
        if not key:
            reason = why
        elif info.get("price") is None or info.get("km") is None or info["price"] < MIN_PRICE:
            reason = "price or km not readable"
        elif info["km"] < 500 or (dt.date.today().year - (info.get("year") or 0) >= 5 and info["km"] < 5000):
            reason = f"km not real ({info['km']} km on a {info.get('year')})"
        elif info["price"] > MAX_PRICE.get(COUNTRY["country"], 10 ** 7):
            reason = f"price not real ({info['price']})"
        if not reason and why:
            reason = why
        if not reason:
            fam, gen, name, body = ident
            trans = classify_trans(fam, info.get("trans_field", ""),     # the title counts too: '... 6-SPEED MANUAL'
                                   f'{info.get("title", "")} {slug.replace("-", " ")}. {info.get("desc", "")}')
            if trans == "a" and fam not in ALLOW_AUTO:
                reason = "automatic / gearbox not stated"
        if reason:
            if reason != "price or km not readable":      # remember, so it is not opened again tomorrow
                skipped.append({**{c: "" for c in COLS}, "listing_id": lid, "source": source, "url": url,
                                "note": reason + " " + SKIP_TAG, "first_seen": today, "last_seen": today, "status": "skip"})
            continue
        row = {**{c: "" for c in COLS},
               "listing_id": lid, "source": source, "family": fam, "gen": gen, "name": name,
               "year": str(info["year"]), "body": body, "price": str(info["price"]), "km": str(info["km"]),
               "trans": trans, "place": info.get("place", ""), "url": url,
               "note": (info.get("title") or "")[:120], "first_seen": today, "last_seen": today,
               "status": "active", "verified": today}
        info["_html"] = r.text
        apply_page_details(row, info, today)
        row["page_read"] = today
        hist_add(row, today, row["price"])
        added.append(row)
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
        row["trim"] = trim_of(fam, it["title"]) or ""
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
        t2 = classify_trans(row["family"], info.get("trans_field", ""), f'{row["note"]}. {info.get("desc", "")}')
        if row["trans"] == "a" and t2 != "a":
            row["trans"] = t2                               # the page says manual after all
        n_read += 1
    stats["details_read"] = n_read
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


# --------------------------------------------------------------------------------------------
# Fair-price model  (log price = family level + km slope + year slope + convertible effect)
# --------------------------------------------------------------------------------------------
def _solve(A, b):
    n = len(A)
    M = [row[:] + [b[i]] for i, row in enumerate(A)]
    for c in range(n):
        p = max(range(c, n), key=lambda r: abs(M[r][c]))
        if abs(M[p][c]) < 1e-12:
            continue
        M[c], M[p] = M[p], M[c]
        for r in range(n):
            if r != c and M[r][c]:
                f = M[r][c] / M[c][c]
                for k in range(c, n + 1):
                    M[r][k] -= f * M[c][k]
    return [M[i][n] / M[i][i] if abs(M[i][i]) > 1e-12 else 0.0 for i in range(n)]


def _ols(X, y, ridge=1e-6):
    k = len(X[0])
    A = [[sum(x[i] * x[j] for x in X) + (ridge if i == j else 0) for j in range(k)] for i in range(k)]
    b = [sum(x[i] * yy for x, yy in zip(X, y)) for i in range(k)]
    return _solve(A, b)


FIT_ERR = {}           # the last fit's leave-one-out accuracy: {"families": {model key: median miss}}


def fit_fair_price(active, adj=None):
    """Returns ({family: (a, b_km, b_year, n)}, b_conv, resid_sd). km in units of 10,000 km, year-2000.
    adj: {state: log price level}; prices are divided by their state's level before fitting (Brazil)."""
    adj = adj or {}
    FIT_ERR.clear()
    FIT_ERR.update(families={})

    def ly(r):
        return math.log(float(r["price"])) - adj.get(area_of(r), 0.0) - VADJ.get((mkey(r), version_of(r)), 0.0)
    data = [r for r in active if r["price"] and r["km"] and r["year"]
            and not re.search(BAD_FOR_FIT, r.get("red_flags", ""))]
    if len(data) < 8:
        return {}, 0.0, 0.2
    fams = sorted({mkey(r) for r in data})
    # the convertible effect can only be measured when some model is listed both as convertible and fixed roof
    # (Brazil: one convertible, so it would just copy that model's level)
    conv_ok = any(len({r["body"] == "conv" for r in data if mkey(r) == f}) == 2 for f in fams)

    def feats(r):
        return float(r["km"]) / 1e4, float(r["year"]) - 2000, 1.0 if r["body"] == "conv" and conv_ok else 0.0

    use = data
    for _ in range(2):                                 # fit, drop strong outliers, refit
        X = [[1.0 if mkey(r) == f else 0.0 for f in fams] + list(feats(r)) for r in use]
        y = [ly(r) for r in use]
        beta = _ols(X, y)
        res = [yy - sum(a * b for a, b in zip(x, beta)) for x, yy in zip(X, y)]
        sd = (sum(e * e for e in res) / max(1, len(res) - len(beta))) ** 0.5
        keep = [r for r, e in zip(use, res) if abs(e) <= 2.5 * sd]
        if len(keep) == len(use):
            break
        use = keep
    b_km, b_yr, b_conv = beta[len(fams):]
    model = {}
    K = 15.0                                            # shrink family slopes toward the pooled slopes
    for f in fams:
        fr_fit = [r for r in use if mkey(r) == f]
        bk, by = b_km, b_yr
        n_fit = len(fr_fit)
        if n_fit >= 12:
            Xf = [[1.0, feats(r)[0], feats(r)[1]] for r in fr_fit]
            yf = [ly(r) - b_conv * feats(r)[2] for r in fr_fit]
            _, bk_f, by_f = _ols(Xf, yf, ridge=1e-3)
            bk = (n_fit * bk_f + K * b_km) / (n_fit + K)
            by = (n_fit * by_f + K * b_yr) / (n_fit + K)
        fr = [r for r in data if mkey(r) == f]       # level = MEDIAN over every car of the family (robust)
        lv = sorted(ly(r) - bk * feats(r)[0] - by * feats(r)[1] - b_conv * feats(r)[2]
                    for r in fr)
        m = len(lv)
        a = lv[m // 2] if m % 2 else (lv[m // 2 - 1] + lv[m // 2]) / 2
        model[f] = (a, bk, by, m)
        # accuracy, leave one out: each car's price against the median of the OTHER cars of its family (same
        # slopes), as the relative miss |price / fair - 1|. A family needs 3 cars for this.
        if m >= 3:
            miss = [abs(math.exp(v - _med_without(lv, i)) - 1) for i, v in enumerate(lv)]
            FIT_ERR["families"][f] = _med(miss)
    return model, b_conv, sd


def _r3(x):
    return None if x is None else round(x, 3)


def _med_without(s, k):
    """Median of the sorted list s without its k-th value."""
    n = len(s) - 1
    at = lambda p: s[p] if p < k else s[p + 1]
    return at(n // 2) if n % 2 else (at(n // 2 - 1) + at(n // 2)) / 2


GEARBOX_LABEL = {"m": "\u2714 Manual", "c": "\u26A0 Conflict", "u": "? Unconfirmed", "a": "Automatic"}


def apply_split(r):
    """Move a car to its sub-generation (e.g. FA5 Civic -> FA5 Civic Si) when its title or trim matches, and give
    a generation that only came one way its body (Brazil's FB Civic Si: coupe; MR2 Spyder: roadster)."""
    for rx, sg in SPLITS.get(r["family"], []):
        if re.search(rx, f'{r.get("note", "")} {r.get("trim", "")}', re.I):
            r["family"], r["gen"], r["name"] = sg["family"], sg["name"].split(" ")[0], sg["name"]
            break
    if r["family"] in GEN_BODY:
        r["body"] = GEN_BODY[r["family"]]


def mkey(r):
    """Fair-price group: automatics are priced against automatics only."""
    return r["family"] + ("|auto" if r.get("trans") == "a" else "")


# --------------------------------------------------------------------------------------------
# Regional price levels (Brazil): how far each state's asking prices sit from the national fair price,
# for the same model, km and year. The app uses them for a local fair price around a chosen town.
# --------------------------------------------------------------------------------------------
REGION_OF = {uf: g for g, s in {"N": "AC AM AP PA RO RR TO", "NE": "AL BA CE MA PB PE PI RN SE",
                                "CO": "DF GO MS MT", "SE": "ES MG RJ SP", "S": "PR RS SC"}.items() for uf in s.split()}
K_AREA = 10.0          # a place with few cars leans on the wider area as if it had this many cars at its level
AREA_CLIP = 0.25       # one car moves a price level by at most 25% (typos, odd ads)
AREAS = {}             # filled by fit_with_areas(): state and region levels, towns table


def area_of(r):
    if COUNTRY["country"] != "BR":
        return None
    uf = (r.get("place") or "").rpartition(",")[2].strip().upper()
    return uf if uf in REGION_OF else None


K_VER = 6.0           # a version with few cars leans on the model's average as if it had this many at 0
VADJ = {}             # (model key, version) -> log price level against the model's average version
VERSIONS = {}         # export: {model key: {version: [level, cars]}}


def version_of(r):
    v = (r.get("trim") or "").strip().upper()
    return v or None


def version_levels(gaps):
    """gaps: [(row, log gap against the model without versions)]. Per model, each version's level, shrunk toward
    the model's average; the car-weighted mean over known versions is 0, so an ad without a version gets 0."""
    by = {}
    for r, e in gaps:
        v = version_of(r)
        if v:
            s = by.setdefault(mkey(r), {}).setdefault(v, [0.0, 0])
            s[0] += e
            s[1] += 1
    adj, exp_ = {}, {}
    for k, vs in by.items():
        raw = {v: s / (n + K_VER) for v, (s, n) in vs.items() if n >= 2}
        if len(raw) < 2:
            continue
        tot = sum(vs[v][1] for v in raw)
        mean = sum(raw[v] * vs[v][1] for v in raw) / tot
        for v in raw:
            adj[(k, v)] = raw[v] - mean
            exp_.setdefault(k, {})[v] = [round(raw[v] - mean, 4), vs[v][1]]
    return adj, exp_


def log_fair_base(model, b_conv, r):
    """Log of the model's fair price for this year, km and body, before version and region; or None."""
    m = model.get(mkey(r))
    try:
        km, year = float(r["km"]), float(r["year"])
    except (TypeError, ValueError):
        return None
    if not m or not km:
        return None
    a, bk, by, _ = m
    return a + bk * km / 1e4 + by * (year - 2000) + b_conv * (r["body"] == "conv")


def log_fair(model, b_conv, r):
    """Log of the national fair price (with the version's level), or None."""
    b = log_fair_base(model, b_conv, r)
    return None if b is None else b + VADJ.get((mkey(r), version_of(r)), 0.0)


def area_levels(gaps, normalize=True):
    """gaps: [(state, log gap)]. Region level = sum / (n + K): few cars -> near 0 (national).
    State level shrinks the same way toward its region. normalize: the median well-measured state = 0."""
    st, rg = {}, {}
    for uf, e in gaps:
        for d, k in ((st, uf), (rg, REGION_OF[uf])):
            s = d.setdefault(k, [0.0, 0])
            s[0] += e
            s[1] += 1
    reg = {g: rg.get(g, [0.0, 0])[0] / (rg.get(g, [0.0, 0])[1] + K_AREA) for g in sorted(set(REGION_OF.values()))}
    lv = {uf: (st.get(uf, [0.0, 0])[0] + K_AREA * reg[REGION_OF[uf]]) / (st.get(uf, [0.0, 0])[1] + K_AREA)
          for uf in REGION_OF}
    off = 0.0
    well = sorted(lv[uf] for uf in lv if st.get(uf, [0, 0])[1] >= 10)
    if normalize and well:
        m = len(well)
        off = well[m // 2] if m % 2 else (well[m // 2 - 1] + well[m // 2]) / 2
    return ({uf: v - off for uf, v in lv.items()}, {g: v - off for g, v in reg.items()},
            {uf: st.get(uf, [0, 0])[1] for uf in lv}, {g: rg.get(g, [0, 0])[1] for g in reg})


def fit_with_areas(active):
    """Fair-price model. Prices are first corrected for their version (LXR, EXR...: each version's level against the
    model's average) and, in Brazil, for their state's price level, so the national fair price is the typical
    state's, not pulled up by Rio or set by Sao Paulo's many ads. A few rounds of fitting settle the three together."""
    global AREAS, VADJ, VERSIONS
    VADJ, VERSIONS, AREAS = {}, {}, {}
    model, b_conv, sd = fit_fair_price(active)
    br = COUNTRY["country"] == "BR"
    if br:
        load_geo()
    usable = [r for r in active if r["price"] and r["year"] and not re.search(BAD_FOR_FIT, r.get("red_flags", ""))]

    def clip(x):
        return max(-AREA_CLIP, min(AREA_CLIP, x))
    lv = {}
    for _ in range(3):
        base = []
        for r in usable:
            lb = log_fair_base(model, b_conv, r)
            if lb is not None:
                base.append((r, math.log(float(r["price"])) - lb))
        if br:
            lv = area_levels([(area_of(r), clip(e - VADJ.get((mkey(r), version_of(r)), 0.0))) for r, e in base if area_of(r)])[0]
        VADJ, VERSIONS = version_levels([(r, clip(e - lv.get(area_of(r), 0.0))) for r, e in base])
        model, b_conv, sd = fit_fair_price(active, lv)
    if not br:
        return model, b_conv, sd
    usable = [r for r in usable if area_of(r)]

    def gaps():
        out = []
        for r in usable:
            lf = log_fair(model, b_conv, r)
            if lf is not None:
                out.append((r, clip(math.log(float(r["price"])) - lf)))
        return out
    g = gaps()
    lv, reg, n_st, n_rg = area_levels([(area_of(r), e) for r, e in g], normalize=False)
    towns = {}
    for r, e in g:
        geo = geo_of(r["place"])
        if geo:
            s = towns.setdefault(geo, [0, 0.0])
            s[0] += 1
            s[1] += e
    AREAS = {"k": K_AREA, "uf": {uf: [round(v, 4), n_st[uf]] for uf, v in lv.items()},
             "reg": {k: [round(v, 4), n_rg[k]] for k, v in reg.items()}, "region_of": REGION_OF,
             "towns": [[la, lo, n, round(s, 3)] for (la, lo), (n, s) in sorted(towns.items())]}
    return model, b_conv, sd


def score_rows(active):
    """Same maths as the workbook: fair price, % under fair, confidence and the 0-10 score, per listing id."""
    model, b_conv, sd = fit_with_areas(active)
    ppp = max(0.03, round(2 * sd / 5, 2))

    def clamp(x, lo, hi):
        return max(lo, min(hi, x))
    good, great = clamp(0.5 * sd, 0.03, 0.07), clamp(1.25 * sd, 0.08, 0.15)
    deal = {"good": round(good, 3), "great": round(great, 3),          # % under (or over) the fair price for each label
            "sus": round(max(great + 0.07, clamp(2.2 * sd, 0.15, 0.30)), 3)}

    def price_part(vs):                                  # a price far under the market earns nothing: too good to be true
        s = deal["sus"]
        return vs if vs < s else max(0.0, s - (vs - s) * 3)
    out = {}
    for r in active:
        o = {"fair": None, "vs_fair": None, "conf": None, "score": None}
        m = model.get(mkey(r))
        try:
            price, km, year = float(r["price"]), float(r["km"] or 0), float(r["year"])
        except ValueError:
            out[r["listing_id"]] = o
            continue
        value_pts = 0.0
        if m:
            a, bk, by, n = m
            fair = round(math.exp(a + bk * km / 1e4 + by * (year - 2000) + b_conv * (r["body"] == "conv")
                                  + VADJ.get((mkey(r), version_of(r)), 0.0)), -2)
            conf = n / (n + 5)
            vs = 1 - price / fair if fair else None
            o.update(fair=int(fair), vs_fair=round(vs, 4) if vs is not None else None, conf=round(conf, 2))
            if vs is not None:
                value_pts = price_part(vs) / ppp * conf
        red = [f for f in (r.get("red_flags") or "").split("; ") if f]
        green = [f for f in (r.get("green_flags") or "").split("; ") if f]
        pts = (SCORE["base"] + value_pts + SCORE["gearbox"].get(GEARBOX_LABEL.get(r["trans"], ""), 0.0)
               + sum(SCORE["red"].get(f, 0.0) for f in red)
               + min(SCORE["green_cap"], sum(SCORE["green"].get(f, 0.0) for f in green)))
        o["score"] = round(max(0.0, min(10.0, pts)), 1)
        o["sr"] = round(pts, 3)                          # before the 0-10 limits: the app moves it for a local price
        out[r["listing_id"]] = o
    return out, {"sd": round(sd, 3), "pct_per_point": ppp, "deal": deal, "versions": VERSIONS,
                 "families": {f: {"n": v[3], **({"err": round(FIT_ERR["families"][f], 3)} if f in FIT_ERR["families"] else {})}
                              for f, v in model.items()},
                 # the typical model's miss: median over manual models (automatics apart, as the app shows them)
                 "err": _r3(_med([e for f, e in FIT_ERR["families"].items() if not f.endswith("|auto")])),
                 "err_auto": _r3(_med([e for f, e in FIT_ERR["families"].items() if f.endswith("|auto")]))}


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


GEO = {}                                           # "city|UF" (no accents, lower case) -> (lat, lon); Brazil only


def geo_key(city, uf=""):
    s = unicodedata.normalize("NFKD", city or "").encode("ascii", "ignore").decode().lower()
    s = re.sub(r"[^a-z0-9]+", " ", s).strip()
    return f"{s}|{(uf or '').strip().upper()}"


def load_geo():
    """Town coordinates for the location filter (collector/geo_br.csv, IBGE municipalities)."""
    if GEO or COUNTRY["country"] != "BR":
        return
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "geo_br.csv")
    if os.path.exists(path):
        with open(path, newline="", encoding="utf-8") as f:
            for r in csv.DictReader(f):
                GEO[geo_key(r["city"], r["uf"])] = (float(r["lat"]), float(r["lon"]))


def geo_of(place):
    """'Sao Jose dos Campos, SP' -> (lat, lon) or None."""
    if not place or not GEO:
        return None
    city, _, uf = place.rpartition(",")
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
    return max(0, (until - start).days), ("site" if r.get("listed") else "tracked")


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


def market_stats(rows, model, b_conv, today, same):
    """Per fair-price group (model, + '|auto' for automatics), for the app's Prices tab:
    model: [level, km slope, year slope, cars] of the national fair-price fit (log price);
    weeks: [day, ads on sale, median price / fair price, new that week, gone that week] from the first tracked day;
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
    area = (AREAS or {}).get("uf", {})

    def idx(r, price):                                   # asking price / fair price (national, state-corrected)
        lf = log_fair(model, b_conv, r)
        if lf is None:
            return None
        return price / math.exp(lf + (area.get(area_of(r), [0.0])[0] if area else 0.0))

    def price_on(r, day):
        pts = [(d(x), p) for x, p in hist_points(r.get("price_hist"))]
        before = [p for x, p in pts if x and x <= day]
        return before[-1] if before else (pts[0][1] if pts else int(r["price"]))

    out = {}
    for key in sorted({mkey(r) for r in live}):
        rs = [r for r in live if mkey(r) == key]
        left_all = [r for r in rs if r["status"] == "gone" and d(r["last_seen"]) and not still_for_sale(r, same)]
        weeks, prev = [], None
        for day in days:
            on = [r for r in rs if d(r["first_seen"]) <= day and (r["status"] == "active" or d(r["last_seen"]) >= day)]
            ix = [idx(r, price_on(r, day)) for r in on]
            new = sum(1 for r in rs if prev and prev < d(r["first_seen"]) <= day and not older_ads(r, same))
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
        out[key] = {"model": [round(m[0], 5), round(m[1], 5), round(m[2], 5), m[3]] if m else None, "weeks": weeks,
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


def drop_reposts(cars):
    """A dealer group posts one car in several cities on the same site (Kijiji Toronto, Ottawa and Bedford):
    same site, generation, year, gearbox, price and exact non-round km. The earliest post stays."""
    seen, keep = set(), set()
    for c in sorted(cars, key=lambda c: (c.get("first_seen") or "", str(c["id"]))):
        k = (c["source"], c["family"], c["year"], c["trans"], c["price"], c["km"])
        if c["km"] and c["km"] % 1000 != 0 and k in seen:
            continue
        seen.add(k)
        keep.add(id(c))
    return [c for c in cars if id(c) in keep]            # original order


def merge_same_car(cars):
    """One car listed on several sites (a dealer on Autotrader and Kijiji) becomes one entry: the cheapest ad leads and
    the others are kept under 'also'. Same generation, year, gearbox and town, and either the same price with km
    within 1.5 % (300 km), or a price within 5 % with the exact same, non-round km. Closest pairs are matched first,
    and a car takes one ad per site: two on the same site are two cars, or a repost (drop_reposts)."""
    by = {}
    for i, c in enumerate(cars):
        by.setdefault((c["family"], c["year"], c["trans"]), []).append(i)
    pairs = []
    for ix in by.values():
        for a in ix:
            for b in ix:
                x, y = cars[a], cars[b]
                if a >= b or x["source"] == y["source"] or not _near(x, y):
                    continue
                if x["km"] and y["km"]:
                    dk = abs(x["km"] - y["km"])
                    if x["price"] == y["price"]:
                        ok = dk <= max(300, 0.015 * max(x["km"], y["km"]))
                    else:
                        ok = dk == 0 and x["km"] % 1000 != 0 and abs(x["price"] - y["price"]) <= 0.05 * max(x["price"], y["price"])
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
    scores, model_info = score_rows(active)
    model, b_conv, _ = fit_with_areas(active)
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
        est, near = match_comps(r, comps, model, b_conv, today) if comps else (None, [])
        sold = {"est": est, "vs": round(1 - int(r["price"]) / est, 4) if est else None,
                "refs": [[comp_ref(c), adj] for c, adj in near[:5]]} if near else None
        cars.append({
            "id": r["listing_id"], "url": r["url"], "source": r["source"], "name": r["name"], "family": r["family"],
            "year": int(r["year"]) if r["year"] else None, "body": r["body"], "trans": r["trans"],
            "price": int(r["price"]), "prev_price": int(r["prev_price"]) if r["prev_price"] else None,
            "km": int(r["km"]) if r["km"] else None, "place": r["place"], "trim": r.get("trim", ""),
            "red": [f for f in (r.get("red_flags") or "").split("; ") if f],
            "green": [f for f in (r.get("green_flags") or "").split("; ") if f],
            "flags_read": bool(r.get("flags_read")), "note": r["note"], "desc": r.get("desc", ""),
            "photos": photo_big(r), "_more": more_photos_big(r),
            "first_seen": r["first_seen"], "last_seen": r["last_seen"], "verified": r["verified"],
            "listed": r.get("listed") or None, "days": days, "days_src": days_src,
            **(lambda fp: {"fipe": fp[0], "fipe_k": fp[1]} if fp[0] else {})(fipe_of(r)),
            "geo": geo_of(r["place"]),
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
        "score": {**SCORE, **model_info}, "run": run_info or [],
        "areas": AREAS or None,
        "market": market_stats(rows, model, b_conv, today, same), "b_conv": round(b_conv, 5),
        "fipe": fipe_export(active) if FIPE.get("map") else None,
        "searches": [{"source": s, "url": u, "ads": n} for s, u, n in (stats or {}).get("searches", [])],
        "cars": cars,
        "auto_file": os.path.basename(auto_path) if autos else None, "auto_count": len(autos),
        "desc_file": os.path.basename(desc_path),       # ad texts: loaded when a car's details open
        "photos_file": os.path.basename(more_path),     # every ad's other photos: loaded after the list shows
        "index_file": export_index(path),               # cars known only by their address (Webmotors), or None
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


def app_rules():
    """The car list's rules for telling which car an ad is, for the app's ad reader (site/js/identify.js)."""
    keep = lambda **kw: {k: v for k, v in kw.items() if v}
    one = lambda g, **kw: keep(family=g["family"], name=g["name"], body=g.get("body"), **kw)
    return [keep(make=(m.get("make") or "").lower(), match=m.get("match"), none=m.get("none"), none_body=m.get("none_body"), bodies=m.get("bodies"),
                 gens=[one(g, years=g["years"], by_body=g.get("name_by_body"), code=g.get("code"), need=g.get("need"), bodies=g.get("bodies"),
                           split=[one({**{k: v for k, v in g.items() if k == "body"}, **sp}, match=sp["match"]) for sp in g.get("split", [])])
                       for g in m["generations"]]) for m in MODELS]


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
        known = {r["listing_id"] for r in rows}
        found = search_ids(sess, known, stats)           # searches first: their data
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
        for r in rows + new_rows:
            apply_split(r)
        if not args.no_photos:
            download_photos(sess, rows + new_rows, stats)
    gear_flags(rows + new_rows)
    km_flags(rows + new_rows)
    for r in rows + new_rows:                            # a split can land an automatic in a manual-only
        if r["status"] == "active" and r["trans"] == "a" and r["family"] not in ALLOW_AUTO:   # generation (FB Si)
            r["status"], r["note"] = "skip", (r["note"] + "; automatic in a manual-only generation").strip("; ")
    n_desc = drop_by_desc(rows + new_rows)
    if n_desc:
        print(f"{n_desc} ads taken off: their description names another version of the car")
    if COUNTRY["country"] == "BR" and FIPE_CFG:
        fpath = os.path.join(DATA_DIR, "fipe_cache.json")
        if sess is not None and not args.no_fipe:
            try:
                update_fipe(sess, rows + new_rows, fpath)
            except Exception as e:                       # never let the reference prices break the run
                print(f"FIPE update failed: {e}")
                FIPE_RUN["tried"] = True
        load_fipe(fpath)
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
        if stats.get("new_auto") or stats.get("details_read") or stats.get("seen_in_search"):
            run_info.append(f"Brazil: {stats.get('seen_in_search', 0)} ads confirmed from search pages (not opened), "
                            f"{stats.get('new_auto', 0)} automatics added from search data, "
                            f"{stats.get('details_read', 0)} ads read for their description, "
                            f"{stats.get('photos_read', 0)} for their photos")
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
        export_json(all_rows, args.export_json, run_info, stats if sess is not None else None, comps)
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
from cw_sites import *     # noqa: E402,F401,F403  Chaves na Mao, SoCarrao, UsadosBR, Craigslist
from cw_index import *     # noqa: E402,F401,F403  Webmotors' index of ad addresses
from cw_alerts import *    # noqa: E402,F401,F403  phone alerts, watch lists, health check, owner alarm
from cw_excel import *     # noqa: E402,F401,F403  the Excel workbook

try:
    load_config()
except FileNotFoundError:
    pass
