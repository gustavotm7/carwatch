"""Lancer Evolution I to X and WRX STI GC8 to VA, in both countries: the number in the title before the year, the STIs that
sites file as plain WRXs, and the cars that only borrow the names."""
import shutil

import pytest
from conftest import load
from test_app_rules import app_says, collector_says

WRX_CODE = "subaru-wrx-sport-tech-gasoline-blue-cat_ma67gr202628{}-68438372-d4ac-4e5a-bd10-dc79b69f4d39"
CASES = {
    "ca": [                                                                    # title, address, year, the site's body, text -> family, name, body, version
        ("1993 Mitsubishi Lancer Evolution GSR", "", 1993, "", "", ("EVO1", "CD9A Evo I", "sedan", "GSR")),
        ("1994 Mitsubishi Lancer Evo II RS", "", 1994, "", "", ("EVO2", "CE9A Evo II", "sedan", "RS")),
        ("Lancer Evo 3 JDM", "", 1994, "", "", ("EVO3", "CE9A Evo III", "sedan", "")),              # a year early: the number counts
        ("1996 Mitsubishi Lancer Evolution", "", 1996, "", "", ("EVO3", "CE9A Evo III", "sedan", "")),
        ("1996 Mitsubishi Lancer Evolution IV GSR", "", 1996, "", "", ("EVO4", "CN9A Evo IV", "sedan", "GSR")),
        ("1998 Mitsubishi Lancer Evo5 GSR", "", 1998, "", "", ("EVO5", "CP9A Evo V", "sedan", "GSR")),
        ("Evo 6.5 Tommi Makinen Edition", "", 2000, "", "", ("EVO6", "CP9A Evo VI", "sedan", "Tommi Makinen")),
        ("2001 Mitsubishi Lancer Evolution VI TME", "", 2001, "", "", ("EVO6", "CP9A Evo VI", "sedan", "Tommi Makinen")),
        ("2001 Mitsubishi Lancer Evolution", "", 2001, "", "", ("EVO7", "CT9A Evo VII", "sedan", "")),
        ("2003 Mitsubishi Lancer Evo VII GSR", "", 2003, "", "", ("EVO7", "CT9A Evo VII", "sedan", "GSR")),
        ("2003 Mitsubishi Lancer Evolution", "", 2003, "", "", ("EVO8", "CT9A Evo VIII", "sedan", "")),
        ("2005 Mitsubishi Lancer", "mitsubishi-lancer-evolution-8-mr-gasoline-grey-cat_ma50gr201023va1562-1", 2005, "Lancer Sedan", "", ("EVO8", "CT9A Evo VIII", "sedan", "MR")),
        ("2005 Mitsubishi Lancer", "mitsubishi-lancer-gasoline-cat_ma50gr201023-1", 2005, "", "Up for sale is my Lancer Evolution VIII, imported in 2020.", ("EVO8", "CT9A Evo VIII", "sedan", "")),
        ("2005 Mitsubishi Lancer Evo 9 Wagon RHD JDM", "", 2005, "Wagon", "", ("EVO9W", "CT9W Evo IX Wagon", "wagon", "")),
        ("2006 Mitsubishi Lancer Evolution IX MR", "", 2006, "", "", ("EVO9", "CT9A Evo IX", "sedan", "MR")),
        ("2014 Mitsubishi Lancer", "mitsubishi-lancer-gsr-gasoline-black-cat_ma50gr201023va2936tr14407-1", 2014, "", "", ("EVOX", "CZ4A Evo X", "sedan", "GSR")),
        ("1993 Mitsubishi Lancer GSR", "", 1993, "", "", None),                                     # the 1.8 turbo Lancer
        ("2009 Mitsubishi Lancer GTS", "", 2009, "", "Lancer Evo X front bumper and wing.", None),
        ("2008 Mitsubishi Lancer", "mitsubishi-lancer-gasoline-cat_ma50gr201023-1", 2008, "", "Mitsubishi Evo X bumper, Evo X style wheels, 5-speed.", None),
        ("1992 Lancia Delta Integrale Evo 2", "", 1992, "", "", None),
        ("Nissan Silvia S14 Skyline R34 TypeR Lancer Evo GC8 Integra", "", 1999, "", "", ("S14", "S14 Silvia", "coupe", "")),     # a dealer's whole stock in one ad: not an Evo
        ("1998 Subaru Impreza WRX STI Type R", "", 1998, "Coupe", "", ("STI_GC", "GC8 WRX STI", "coupe", "Type R")),
        ("1998 Subaru Impreza 22B", "", 1998, "Coupe", "", ("STI_GC", "GC8 WRX STI", "coupe", "22B")),
        ("1999 Subaru Impreza WRX STi Version 5", "", 1999, "Sedan", "", ("STI_GC", "GC8 WRX STI", "sedan", "Ver. V")),
        ("1997 Subaru Impreza WRX STi Type RA Ver 4", "", 1997, "", "", ("STI_GC", "GC8 WRX STI", "sedan", "Type RA Ver. IV")),
        ("1997 Subaru Impreza WRX STi Wagon", "", 1997, "Wagon", "", ("STI_GC", "GF8 WRX STI", "wagon", "")),
        ("2001 Subaru Impreza WRX STI GC8 Ver 6", "", 2001, "", "", ("STI_GC", "GC8 WRX STI", "sedan", "Ver. VI")),
        ("1996 Subaru Impreza", "subaru-impreza-4dr-sdn-l-manual-awd-blue-cat_ma67gr201385-1", 1996, "", "1996 Subaru Impreza wrx sti, currently parked due to a cracked coolant reservoir", ("STI_GC", "GC8 WRX STI", "sedan", "")),
        ("1995 Subaru WRX Type RA", "", 1995, "Sedan", "The Type RA was a lightweight, rally-homologation special.", None),
        ("1994 Subaru Impreza", "", 1994, "", "Subaru impreza wagon 1994 - Swap crossmember et bras de GD, tetes STi V5, transmission STi 2004 avec DCCD", None),
        ("2000 Forester STI", "", 2000, "", "", None),
        ("Rare 2001 JDM Subaru STI Wagon", "", 2001, "Wagon", "", ("STI_GD", "GG WRX STI", "wagon", "")),
        ("2005 Subaru Impreza WRX STI", "", 2005, "Hatchback", "", ("STI_GD", "GD WRX STI", "sedan", "")),
        ("2011 Subaru WRX STI", "", 2011, "Wagon", "", ("STI_GR", "GR WRX STI", "hatch", "")),     # what some sites call the hatchback
        ("2011 Subaru Impreza", "subaru-impreza-wrx-gasoline-grey-cat_ma67gr201385va2945-1", 2011, "", "2011 Subaru WRX STI Hatch, original owner, stock", ("STI_GR", "GV WRX STI", "sedan", "")),
        ("2015 Subaru WRX STI", "", 2015, "Sedan", "", ("STI_VA", "VA WRX STI", "sedan", "")),
        ("subaru sti 2017", "", 2017, "Sedan", "", ("STI_VA", "VA WRX STI", "sedan", "")),
        ("2019 STI S209, # 47/209", "2019-sti-s209-47-209", 2019, "Sedan", "", ("STI_VA", "VA WRX STI", "sedan", "S209")),
        ("2018 Subaru WRX", WRX_CODE.format("va2673mt14733tr478245"), 2018, "", "No accidents on carfax.", ("STI_VA", "VA WRX STI", "sedan", "Sport-tech")),
        ("2018 Subaru WRX", WRX_CODE.format("va3799mt14733tr478245"), 2018, "", "No accidents on carfax.", ("WRX_VA", "VA WRX", "sedan", "Sport-tech")),
        ("2019 Subaru WRX", "subaru-wrx-financing-gasoline-black-cat_ma67gr202628-1", 2019, "", "COMING SOON. Well maintained 2019 Subaru WRX STi Sport. Comes with; Carplay", ("STI_VA", "VA WRX STI", "sedan", "Sport")),
        ("2020 Subaru WRX", "subaru-wrx-gasoline-cat_ma67gr202628-1", 2020, "", "This Subaru WRX boasts an Intercooled Turbo H-4 2.5 L/150 engine. Driver controlled centre differential (DCCD).", ("STI_VA", "VA WRX STI", "sedan", "")),
        ("2017 Subaru WRX", "subaru-wrx-gasoline-grey-cat_ma67gr202628-1", 2017, "", "2017 wrx Superspeed rims, 4pot sti brakes, WRX STI seats, oil done every 5k", ("WRX_VA", "VA WRX", "sedan", "")),
        ("2010 Subaru WRX with STI wheels", "", 2010, "Sedan", "", ("WRX_GR", "GR WRX", "sedan", "")),
        ("2008 Subaru WRX hatchback", "", 2008, "Hatchback", "Owned since 2015, NOT A STI, so no STI problems.", ("WRX_GR", "GR WRX", "hatch", "Hatchback")),
        ("2015 Subaru BRZ Sport Tech with STI bodykit manual", "", 2015, "Coupe", "", ("ZC6", "ZC6 BRZ", "coupe", "Sport-tech")),
    ],
    "br": [                                                                    # titles, and Webmotors' addresses as words
        ("2001 mitsubishi lancer 2.0 evolution vii 4x4 16v turbo gasolina 4p manual", "", 2001, "", "", ("EVO7", "CT9A Evo VII", "sedan", "")),
        ("2002 Mitsubishi Lancer Evolut. VII/ VIII/ IX 2.0 280cv T", "", 2002, "", "", ("EVO7", "CT9A Evo VII", "sedan", "")),     # FIPE's one name for three
        ("2004 Mitsubishi Lancer Evolut. VII/ VIII/ IX 2.0 280cv T", "", 2004, "", "", ("EVO8", "CT9A Evo VIII", "sedan", "")),
        ("2008 Mitsubishi Lancer Evolut. VII/ VIII/ IX 2.0 280cv T", "", 2008, "", "", ("EVO9", "CT9A Evo IX", "sedan", "")),
        ("1999 Mitsubishi Lancer Evol. VI 2.0 Turbo 4p", "", 1999, "", "", ("EVO6", "CP9A Evo VI", "sedan", "")),
        ("1995 Mitsubishi Lancer Evol. 2.0 Turbo", "", 1995, "", "", ("EVO3", "CE9A Evo III", "sedan", "")),                       # not the Evo II
        ("2011 Mitsubishi Lancer Evolution X MR 4WD Sedan", "", 2011, "Sedan", "", ("EVOX", "CZ4A Evo X", "sedan", "MR")),
        ("2012 Mitsubishi L200 3.2 Evolution", "", 2012, "", "", None),
        ("2016 subaru impreza 2.5 wrx sti sedan 4x4 16v turbo intercooler gasolina 4p manual", "", 2016, "", "", ("STI_VA", "VA WRX STI", "sedan", "")),
        ("2008 subaru impreza 2.5 wrx sti hatch 4x4 16v turbo intercooler gasolina 4p manual", "", 2008, "", "", ("STI_GR", "GR WRX STI", "hatch", "")),
        ("2011 Subaru Impreza Sedan WRX 2.5 16V TB 4x4", "", 2011, "", "", ("WRX_GR", "GR WRX", "sedan", "")),
        ("1996 Subaru Impreza 1.8 Gl 4x4", "", 1996, "", "", None),
    ],
}


def test_which_one_it_is(country):
    cc = load(country)
    bad = [(c[0], c[4][:40], got, c[5]) for c in CASES[country] if (got := cc.read_ad(*c[:5])) != c[5]]
    assert not bad, bad


@pytest.mark.skipif(not shutil.which("node"), reason="node is not installed")
def test_the_app_agrees(country, tmp_path):
    cc, ads = load(country), [list(c[:5]) for c in CASES[country]]
    assert app_says(cc, ads, tmp_path) == [collector_says(cc, *a) for a in ads]


@pytest.mark.parametrize("fam, field, text, title, trim, want", [
    ("EVO6", "", "Original Japanese car.", "1999 Mitsubishi Lancer Evolution VI", "", "m"),            # they only came with a manual
    ("EVO7", "Automatic", "", "2002 Mitsubishi Lancer Evolution VII GT-A", "GT-A", "a"),               # but for this one
    ("EVO7", "Automatic", "", "2002 Mitsubishi Lancer Evolution VII GSR", "GSR", "m"),                 # the seller picked the wrong box
    ("EVO9W", "Automatic", "", "2005 Mitsubishi Lancer Evo 9 Wagon RHD JDM", "", "a"),
    ("EVO9W", "Manual", "", "2006 Mitsubishi Lancer Evolution Wagon GT", "GT", "m"),
    ("STI_VA", "", "", "2017 Subaru WRX STI", "", "m"),
])
def test_gearbox(fam, field, text, title, trim, want):
    assert load("ca").classify_trans(fam, field, text, title, trim) == want


def test_wrong_rejections_get_a_second_look():
    """Kijiji ads of cars that only came with a manual were once turned away for a gearbox the seller hadn't stated."""
    cc = load("ca")
    ad = lambda slug, note, tag: {**{c: "" for c in cc.COLS}, "source": "kijiji", "status": "skip", "listing_id": slug + tag, "note": f"{note} {tag}",
                                  "url": f"https://www.kijiji.ca/v-cars-trucks/ottawa/{slug}/1700000000"}
    gear, other = "automatic / gearbox not stated", "not one of the cars on the list"
    rows = [ad("2013-honda-civic-si", gear, "[v5]"), ad("subaru-wrx-sti", gear, "[v5]"), ad("2005-mitsubishi-lancer-evo-9-wagon-rhd-jdm", gear, "[v4]"),
            ad("2012-honda-civic-ex", gear, "[v5]"), ad("honda-civic", gear, "[v5]"), ad("2019-subaru-wrx-sti-sport", other, "[v5]"), ad("2013-honda-civic-si", gear, cc.SKIP_TAG)]
    kept, n = cc.recheck_old_skips(rows)
    assert n == 3 and [r["listing_id"] for r in rows if r not in kept] == ["2013-honda-civic-si[v5]", "subaru-wrx-sti[v5]", "2019-subaru-wrx-sti-sport[v5]"]


def test_saved_wrxs_that_are_stis():
    """An ad saved as a WRX moves once its words or the site's code say STI, and takes the STI's own version."""
    cc = load("ca")
    row = lambda slug, text, trim="Sport-tech", **kw: {**{c: "" for c in cc.COLS}, "source": "autotrader", "status": "active", "family": "WRX_VA", "gen": "VA", "name": "VA WRX", "year": "2019", "body": "sedan",
                                                      "trim": trim, "note": "2019 Subaru WRX", "url": "https://www.autotrader.ca/offers/" + slug, "desc": text, **kw}
    rows = [row(WRX_CODE.format("va2673mt14733tr478245"), ""), row("subaru-wrx-gasoline-cat_ma67gr202628-1", "2019 Subaru WRX STI, stock.", "Base"), row(WRX_CODE.format("va3799tr478245"), "Not an STI.")]
    assert cc.resync_families(rows) == 2
    assert [(r["family"], r["name"], r["trim"]) for r in rows] == [("STI_VA", "VA WRX STI", "Sport-tech"), ("STI_VA", "VA WRX STI", ""), ("WRX_VA", "VA WRX", "Sport-tech")]
    assert cc.resync_families(rows) == 0                                       # and stays there


def test_searches_with_years_of_their_own():
    cc = load("ca")
    old = "https://www.autotrader.ca/cars/mitsubishi/lancer?modelyearfrom=1992&modelyearto=2007"
    assert ("autotrader", old) in cc.SEARCHES and cc.page_url("autotrader", old, 1) == old + "&sort=age&desc=1&page=2"
    assert "modelyearfrom=1992&modelyearto=2015" in cc.page_url("autotrader", "https://www.autotrader.ca/cars/mitsubishi/lancer/va_lancer-evolution", 0)
    assert cc.SEARCH_BODIES["https://www.autotrader.ca/cars/subaru/impreza/tr_manual?modelyearfrom=2002&modelyearto=2014"] == ["wagon", "hatch"]


def test_a_saved_wagon():
    """The GD STI was a sedan and nothing else on the list; the Japanese wagon saved as one gets its body and name."""
    cc = load("ca")
    r = {**{c: "" for c in cc.COLS}, "source": "kijiji", "status": "active", "family": "STI_GD", "gen": "GD", "name": "GD WRX STI", "year": "2001", "body": "sedan",
         "note": "Rare 2001 JDM Subaru STI Wagon", "url": "https://www.kijiji.ca/v-cars-trucks/calgary/rare-2001-jdm-subaru-sti-wagon/1740000000"}
    assert cc.resync_families([r]) == 1 and (r["family"], r["gen"], r["name"], r["body"]) == ("STI_GD", "GG", "GG WRX STI", "wagon")
    assert cc.resync_families([r]) == 0
