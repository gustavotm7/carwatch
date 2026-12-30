"""Ad titles against the generation they should land in: hand-picked cases, then up to four real ads per
generation from each country's latest snapshot (what the collector decided then must still hold)."""
import csv
import glob
import os
import re

import pytest

from conftest import COUNTRIES, load


def ident(cc, title, slug, year, body_raw, trim=None, text=""):
    """-> (family, chassis, body) after the split step, or None when the ad is not one of the cars. The split
    step reads the trim too, which a saved ad may have from its description, and both read the seller's text."""
    _, res, _ = cc.identify(title, slug, year, body_raw, text)
    if not res:
        return None
    fam, gen, name, body = res
    row = {"family": fam, "gen": gen, "name": name, "body": body, "note": title, "trim": cc.trim_of(fam, title) or "" if trim is None else trim,
           "source": "", "url": slug, "year": year, "desc": text}
    cc.apply_split(row)
    return row["family"], row["gen"], row["body"]


HAND = {
    "ca": [
        ("2004 BMW M3 Coupe 6-Speed Manual", 2004, "Coupe", ("E46M3", "E46", "coupe")),
        ("BMW M3 E30 replica", 1990, "", None),
        ("2011 BMW M3 Sedan", 2011, "Sedan", ("E9XM3", "E90", "sedan")),
        ("2008 Honda Civic Si Coupe", 2008, "Coupe", ("FG2_SI", "FG2", "coupe")),
        ("2009 Honda Civic Si Sedan", 2009, "Sedan", ("FA5_SI", "FA5", "sedan")),
        ("2019 Honda Civic Si Coupe", 2019, "Coupe", ("FC3_SI", "FC3", "coupe")),
        ("2002 Honda S2000", 2002, "Convertible", ("S2K_AP1", "AP1", "conv")),
        ("2006 Honda S2000", 2006, "Convertible", ("S2K_AP2", "AP2", "conv")),
        ("1994 Mazda RX-7 FD", 1994, "", ("RX7_FD", "FD", "coupe")),
        ("1988 Nissan Silvia S13 JDM", 1988, "", ("S13", "S13", "coupe")),        # chassis code a year early
        ("2005 MINI Cooper S", 2005, "Hatchback", ("R53", "R53", "hatch")),
        ("2005 MINI Cooper S Convertible", 2005, "Convertible", ("R52", "R52", "conv")),
        ("2012 BMW 335i Sedan", 2012, "Sedan", None),                              # an F30, not an E90
        ("2012 BMW 335i Coupe", 2012, "Coupe", ("E9X_335", "E9X", "coupe")),
        ("2000 BMW Z3 M Coupe", 2000, "Coupe", ("Z3M_C", "E36/8", "coupe")),
        ("2000 BMW Z3 M Roadster", 2000, "Convertible", ("Z3M_R", "E36/7", "conv")),
        ("2015 Subaru WRX STI", 2015, "Sedan", ("STI_VA", "VA", "sedan")),
        ("2015 Ford Mustang GT", 2015, "Coupe", ("S550", "S550", "coupe")),
        ("2012 Ford Mustang V6", 2012, "Coupe", None),
    ],
    "br": [
        ("MINI COOPER 1.6 16V 2P", 2012, "Hatch", ("R56_COOPER", "R56", "hatch")),
        ("Mini Cooper Cabrio 1.6", 2013, "Conversível", ("R56_COOPER", "R57", "conv")),
        ("Mini Cooper Countryman", 2012, "", None),
        ("MINI JOHN COOPER WORKS", 2013, "", ("R56_JCW", "R56", "hatch")),
        ("Mini Cooper 1.6", 2014, "", None),
        ("Mini Cooper SD", 2012, "", None),                                       # diesel: not the N16 Cooper
        ("MINI COOPER S 1.6 TURBO", 2012, "Hatch", ("R56_S", "R56", "hatch")),
        ("Mini Cooper S Cabrio 1.6 Aut.", 2013, "Conversível", ("R56_S", "R57", "conv")),
        ("Mini Cooper S 1.6", 2009, "Hatch", None),                               # N14: not tracked
        ("Mini Cooper Cabrio S 1.6 Aut.", 2011, "Conversível", ("R56_S", "R57", "conv")),       # NaPista, December 2026: read as the 1.6
        ("MINI Cooper Cabrio Cooper  S 1.6 (Aut) Conversível", 2013, "Conversível", ("R56_S", "R57", "conv")),
        ("MINI Cooper Cabrio Cooper  1.6 (Aut)", 2012, "Conversível", ("R56_COOPER", "R57", "conv")),
        ("Mini Cooper SE Sport Elétrico 2P", 2011, "", None),                      # Chaves na Mao: a dealer's wrong version, no way to tell which car
        ("Mini Cooper 1.6 R56", 2010, "Hatch", None),                             # the older N12 engine, whatever chassis it names
        ("Mini Cooper S Countryman ALL4", 2012, "", None),
        ("Mini Cooper S Coupe", 2012, "Cupê", None),
        ("MINI COOPER John Works 1.6 Aut.", 2013, "", ("R56_JCW", "R56", "hatch")),   # FIPE's naming
        ("Mini John Cooper Works 1.6 Turbo", 2012, "Hatch", ("R56_JCW", "R56", "hatch")),
        ("Mini Cooper JCW Cabrio", 2012, "Conversível", ("R56_JCW", "R57", "conv")),
        ("Mini Cooper 1.6 S", 2013, "", ("R56_S", "R56", "hatch")),                         # Chaves na Mao, UsadosBR
        ("mini cooper 1 6 s cabrio", 2012, "", ("R56_S", "R57", "conv")),                   # UsadosBR's address
        ("mini cooper 1.6 cabrio 16v 211cv", 2012, "", ("R56_JCW", "R57", "conv")),         # Webmotors: only the JCW has 211 cv
        ("Mini Cooper S JCW GP", 2013, "", None),                                 # the GP is a collector car apart
        ("Honda Civic Si 2.0 16V", 2008, "Sedã", ("FA5_SI", "FA5", "sedan")),
        ("Honda Civic LXS 1.8", 2009, "Sedã", ("FA5", "FA5", "sedan")),
        ("Honda Civic EXR 2.0", 2015, "Sedã", ("FB", "FB", "sedan")),
        ("Honda Civic Si 2.4 Coupe", 2014, "Cupê", ("FG4_SI", "FG4", "coupe")),
        ("Honda Civic Si 1.5 Turbo", 2018, "Cupê", ("FC3_SI", "FC3", "coupe")),
        ("Toyota Yaris Sedan XLS 1.5", 2020, "Sedã", ("YARIS_S", "Yaris", "sedan")),
        ("Toyota Yaris Hatch XS", 2020, "Hatch", None),
        ("Volkswagen Gol GTI 2.0", 1995, "Hatch", ("GOL_GTI2", "G2", "hatch")),
        ("Volkswagen Gol 1.0", 1995, "Hatch", None),
        ("Fiat Bravo T-Jet 1.4", 2013, "Hatch", ("BRAVO_TJET", "Bravo", "hatch")),
        ("Fiat Bravo Essence 1.8", 2013, "Hatch", None),
        ("Chevrolet Opala SS 4.1", 1978, "Cupê", ("OPALA_SS", "Opala", "coupe")),
        ("Chevrolet Opala Comodoro", 1985, "Sedã", ("OPALA", "Opala", "sedan")),
        ("Chevrolet Corsa GSi 1.6 16V", 1995, "Hatch", ("CORSA_GSI", "Corsa", "hatch")),
        ("Chevrolet Corsa Wind 1.0", 1995, "Hatch", None),
    ],
}


@pytest.mark.parametrize("country,title,year,body,want",
                         [(c, *case) for c in sorted(HAND) for case in HAND[c]],
                         ids=[f"{c}:{case[0]}" for c in sorted(HAND) for case in HAND[c]])
def test_hand_picked(country, title, year, body, want):
    cc = load(country)
    assert ident(cc, title, "", year, body) == (want and want)


# Saved ads that the current car list now places elsewhere on purpose, by family: checked by hand, see BACKLOG.
KNOWN_MOVED = {}
# Single ads a new rule moves on purpose, until the next run saves them where they belong: (family, title or address, new
# family, None when it leaves the list)
STI = re.compile(r"va2673(?!\d)|sti2-5")
MOVING = {
    "br": [("R56_COOPER", re.compile(r"Cooper 1\.6 S\b"), "R56_S"),      # 24 Dec 2026: Mobiauto's "Cooper 1.6 S Exclusive"
           ("EVOX", re.compile(r"\bL200\b"), None),                    # a pickup, the "L200 3.2 Evolution"
           ("FB_SI", re.compile(r"\bSi\b"), "FG4_SI")],                  # 30 Dec 2026: one 9th-generation Si coupe, not two
    "ca": [("WRX_VA", STI, "STI_VA"), ("WRX_GR", STI, "STI_GR"), ("STI_GD", re.compile(r"\bwagon\b", re.I), "STI_GD")],
}


def real_cases():
    out = []
    for c, paths in sorted(COUNTRIES.items()):
        snaps = sorted(glob.glob(os.path.join(paths["data"], "car_listings_*.csv")))
        if not snaps:
            continue
        with open(snaps[-1], newline="", encoding="utf-8") as f:
            rows = [r for r in csv.DictReader(f) if r["status"] == "active" and r["year"].isdigit() and r["family"]
                    and len((r["note"] or "").split("; ")[0].split()) >= 2]        # the note still holds the ad's title
        per = {}
        for r in sorted(rows, key=lambda r: r["listing_id"]):
            if r["family"] in KNOWN_MOVED.get(c, ()) or len(per.setdefault(r["family"], [])) >= 4:
                continue
            per[r["family"]].append(r)
        out += [(c, r) for fam in sorted(per) for r in per[fam]]
    return out


@pytest.mark.saved_ads
def test_real_ads(country):
    """What the collector decided for the saved ads still holds. It runs before every update, on the data of the last one, so
    a few odd ads must not hold back the day's data; a change to the car list moves many more."""
    cc, bad = load(country), []
    cases = [row for c, row in real_cases() if c == country]
    for row in cases:
        slug = row["url"].rsplit("/", 2)[-2] if row["source"] == "kijiji" else row["url"].rsplit("/", 1)[-1]
        title = row["note"].split("; ")[0]
        got = ident(cc, title, slug, int(row["year"]), row["body"], row.get("trim") or "", cc.seller_text(row["desc"]))
        moved = [new for fam, rx, new in MOVING.get(country, ()) if fam == row["family"] and rx.search(f"{title} {slug}")]
        if (got and got[0]) != moved[0] if moved else got is None or got[:2] != (row["family"], row["gen"]):
            bad.append((row["family"], row["gen"], got, title, slug[:70]))
    print(f"{len(bad)} of {len(cases)} differ: {bad}")
    assert len(cases) > 60 and len(bad) <= max(2, len(cases) // 100), bad


def test_a_saved_ad_follows_a_changed_rule():
    """Only when its model now rules it out and another claims it: a Cooper S filed as a Cooper 1.6."""
    cc = load("br")
    ad = lambda note, fam: {"family": fam, "gen": "R56", "name": {"R56_S": "R56 Cooper S", "R56_COOPER": "R56 Cooper 1.6"}[fam], "year": "2013", "body": "hatch", "source": "mobiauto", "url": "https://x/a/1", "note": note}
    rows = [ad("2013 MINI Cooper 1.6 S Exclusive (Aut) 2p Hatch", "R56_COOPER"), ad("2013 MINI Cooper 1.6 (Aut) 2p Hatch", "R56_COOPER"), ad("2013 MINI Cooper S 1.6", "R56_S")]
    assert cc.resync_families(rows) == 1 and [r["family"] for r in rows] == ["R56_S", "R56_COOPER", "R56_S"] and rows[0]["name"] == "R56 Cooper S"


def ld_page(name, year, km, price, trans, body):
    car = {"@type": "Car", "name": name, "vehicleModelDate": str(year), "bodyType": body, "vehicleTransmission": trans,
           "mileageFromOdometer": {"value": km, "unitCode": "KMT"},
           "offers": {"@type": "Offer", "price": price, "priceCurrency": "CAD"},
           "description": "Well kept, winter stored, service records, no accidents, new tires last year."}
    import json
    return f'<html><script type="application/ld+json">{json.dumps(car)}</script></html>'


def test_discover_new_uses_identify(monkeypatch):
    """The collector's own path for a new ad: one on the list is added, an automatic and another car are not."""
    cc = load("ca")
    pages = {
        "https://www.autotrader.ca/a/honda/s2000/x/1": ld_page("2006 Honda S2000", 2006, 120000, 32000, "Manual", "Convertible"),
        "https://www.autotrader.ca/a/bmw/m3/x/2": ld_page("2004 BMW M3 Coupe", 2004, 150000, 28000, "Automatic SMG", "Coupe"),
        "https://www.autotrader.ca/a/bmw/x5/x/3": ld_page("2012 BMW X5", 2012, 150000, 18000, "Automatic", "SUV"),
    }

    class R:
        def __init__(self, url):
            self.url, self.status_code, self.text = url, 200, pages[url]

    class S:
        def get(self, url, **kw):
            return R(url)

    monkeypatch.setattr(cc.time, "sleep", lambda s: None)
    monkeypatch.setattr(cc, "DEADLINE", [0.0])
    cc.AUTO_FOUND.clear()
    found = {f"autotrader:{i}": ("autotrader", u, 0) for i, u in enumerate(pages)}
    stats = dict(checked=0, failed=0, searches=[])
    out = cc.discover_new(S(), [], "2026-12-21", stats, 10, found)
    by = {r["url"].rsplit("/", 1)[-1]: r for r in out}
    assert (by["1"]["status"], by["1"]["family"], by["1"]["gen"], by["1"]["trans"]) == ("active", "S2K_AP2", "AP2", "m")
    assert by["2"]["status"] == "skip" and by["2"]["note"].startswith("automatic")
    assert by["3"]["status"] == "skip" and by["3"]["note"].startswith("not one of the cars")
