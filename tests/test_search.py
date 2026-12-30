"""Whole ads from the sites' search pages (collector/cw_search.py): Autotrader's and Kijiji's own data, read to the last page."""
import datetime as dt
import json
import re

import pytest
from conftest import load

TODAY = "2026-12-24"
UID = "{:08d}-1111-2222-3333-444444444444"


def at_ad(n, model="WRX", make="Subaru", year=2018, price=21000, km=80123, head="", gear="Manual", variant=None, text="Clean car, always serviced on time.", **kw):
    """One ad as Autotrader's search page holds it."""
    slug = re.sub(r"[^a-z0-9]+", "-", f"{make} {model} {head} gasoline blue".lower()).strip("-")
    uid = UID.format(n)
    return {"id": uid, "title": f"{year} {make} {model} 2.0", "url": f"https://www.autotrader.ca/offers/{slug}-cat_ma67gr202628-{uid}", "description": text.replace("\n", "<br />"),
            "images": [f"https://prod.pictures.autoscout24.net/listing-images/{uid}_{UID.format(900 + i)}.jpg/250x188.webp" for i in range(3)],
            "price": {"priceRaw": price, "priceFormatted": f"$ {price:,}", "isConditionalPrice": kw.get("finance", False), "suggestedRetailPrice": kw.get("was")},
            "vehicle": {"make": make, "model": model, "modelYear": year, "transmission": gear, "mileageInKm": f"{km:,} km", "variant": variant, "modelVersionInput": head},
            "location": {"countryCode": "CA", "provinceCode": "ON", "city": kw.get("city", "VAUGHAN")}, "seller": {"type": kw.get("seller", "Dealer")}}


def at_page(ads, pages=1):
    data = {"props": {"pageProps": {"listings": ads, "numberOfPages": pages, "numberOfResults": len(ads)}}}
    return f'<html><script id="__NEXT_DATA__" type="application/json">{json.dumps(data)}</script></html>'


def at_detail(price, body, when, name="2005 BMW M3"):
    """One ad's own page: the day it went up and the body."""
    data = {"props": {"pageProps": {"listingDetails": {"createdTimestampWithOffset": when + "T10:00:00Z", "description": "Six speed manual, all original.",
                                                       "vehicle": {"modelYear": int(name[:4]), "transmissionType": "Manual", "bodyType": body}}}}}
    return (f'<script id="__NEXT_DATA__" type="application/json">{json.dumps(data)}</script><title>{name} | $ 30,000</title><script type="application/ld+json">'
            f'{{"@type": "Car", "offers": {{"@type": "Offer", "price": {price}, "priceCurrency": "CAD"}}}}</script>')


def kj_ad(n, title="2013 Subaru WRX STI 6 speed", year="2013", cents=2500000, km="90500", text="Selling my car. ...", gear="1", when="2026-12-20T10:00:00.000Z", **kw):
    at = {"caryear": year, "carmileageinkms": km, "cartransmission": gear, "carbodytype": kw.get("body", "sedan"), "forsaleby": kw.get("by", "ownr")}
    return {"id": str(n), "title": title, "url": f"https://www.kijiji.ca/v-cars-trucks/ottawa/2013-subaru-wrx-sti/{n}", "description": text, "activationDate": when,
            "price": {"type": "FIXED", "amount": cents} if cents else {"type": "CONTACT"},
            "imageUrls": [f"https://media.kijiji.ca/api/v1/ca-prod-fsbo-ads/images/{n}/{n}-photo{i}?rule=kijijica-200-jpg" for i in range(kw.get("photos", 0))],
            "attributes": {"all": [{"canonicalName": k, "canonicalValues": [v]} for k, v in at.items()]}, "location": {"name": "Ottawa"}}


def kj_page(ads, total=None):
    st = {f"AutosListing:{a['id']}": a for a in ads}
    st["ROOT_QUERY"] = {"searchResultsPageByUrl:/b-cars-trucks/x": {"pagination": {"offset": 0, "limit": 40, "totalCount": total or len(ads)}}}
    return f'<script id="__NEXT_DATA__" type="application/json">{json.dumps({"props": {"pageProps": {"__APOLLO_STATE__": st}}})}</script>'


class Resp:
    def __init__(self, text="", status=200):
        self.text, self.status_code, self.url = text, status, ""


class Web:
    """Answers by the first pattern its address matches; everything else is an empty page."""
    def __init__(self, pages):
        self.pages, self.asked = pages, []

    def get(self, url, **kw):
        self.asked.append(url)
        r = next((v for k, v in self.pages.items() if re.search(k, url)), "<html></html>")
        r = Resp(r) if isinstance(r, str) else r
        r.url = url
        return r


@pytest.fixture
def cc(monkeypatch, tmp_path):
    cc = load("ca")
    monkeypatch.setattr(cc.time, "sleep", lambda s: None)
    monkeypatch.setattr(cc, "DEADLINE", [0.0])
    monkeypatch.setattr(cc, "DATA_DIR", str(tmp_path))
    for name in ("SEARCH_SEEN", "SEARCH_ORDER", "AUTO_FOUND"):
        getattr(cc, name).clear()
    cc.SEARCH_LISTED.clear()
    return cc


WRX = "https://www.autotrader.ca/cars/subaru/wrx/tr_manual"
new_stats = lambda: {"searches": [], "checked": 0, "failed": 0, "price_changes": 0, "gone": 0, "back": 0}


def run(cc, monkeypatch, pages, rows=(), searches=(("autotrader", WRX),), max_new=50):
    monkeypatch.setattr(cc, "SEARCHES", list(searches))
    web, stats = Web(pages), new_stats()
    known = {r["listing_id"] for r in rows}
    found = cc.search_ids(web, known, stats)
    cc.refresh_existing(web, list(rows), TODAY, stats, new_waiting=bool(found))
    added = cc.discover_new(web, list(rows), TODAY, stats, max_new, found)
    return web, stats, {r["listing_id"]: r for r in added}


def test_addresses(cc):
    """The model years on the car list, newest first. Not 'fregfrom', the first registration: Canadian ads leave it out."""
    u = cc.page_url("autotrader", WRX, 0)
    assert u == WRX + "?modelyearfrom=2002&modelyearto=2021&sort=age&desc=1"
    assert cc.page_url("autotrader", WRX, 2) == u + "&page=3"
    auto = cc.page_url("autotrader", "https://www.autotrader.ca/cars/honda/civic/tr_automatic", 0)
    assert "modelyearfrom=2006&modelyearto=2015" in auto                      # only the Civics whose automatics are wanted
    assert cc.SEARCH_BODIES["https://www.autotrader.ca/cars/toyota/yaris/tr_automatic"] == ["hatch"]
    assert cc.SEARCH_BODIES["https://www.autotrader.ca/cars/porsche/911/tr_manual"] == ["conv"]
    assert not cc.SEARCH_BODIES["https://www.autotrader.ca/cars/honda/s2000"]


def test_every_page_and_no_ad_page(cc, monkeypatch):
    """Three pages of ads: all taken in with price, km, version, text, photos and town, and none opened but for its date."""
    pages = {r"/wrx/.*body=": at_page([]), r"/wrx/.*page=2": at_page([at_ad(i, km=60000 + i * 11) for i in range(20, 40)], 3), r"/wrx/.*page=3": at_page([at_ad(40, year=2008)], 3),
             r"/wrx/": at_page([at_ad(i, km=50000 + i * 13) for i in range(20)], 3)}
    web, stats, new = run(cc, monkeypatch, pages, max_new=0)
    assert len(new) == 41 and stats["searches"][0][2] == 41
    assert not [u for u in web.asked if "/offers/" in u]
    r = new[UID.format(7)]
    assert (r["name"], r["price"], r["km"], r["trans"], r["place"], r["seller"]) == ("VA WRX", "21000", str(50000 + 7 * 13), "m", "Vaughan, ON", "d")
    assert r["desc"] == "Clean car, always serviced on time." and r["photo_id"].startswith(UID.format(7) + "_") and len(cc.unpack_photos(r["photo_more"])) == 2


def test_the_whole_text_is_read_every_day(cc, monkeypatch):
    """A known ad is confirmed from the search page: price, history, and the flags of today's text."""
    first = at_page([at_ad(1, price=21000)])
    _, _, new = run(cc, monkeypatch, {"/wrx/": first}, max_new=0)
    row = {**new[UID.format(1)], "first_seen": "2026-12-01", "listed": "2026-11-30", "price_hist": "2026-12-01:21000", "page_read": "2026-12-01"}
    web, stats, _ = run(cc, monkeypatch, {"/wrx/": at_page([at_ad(1, price=19500, text="Rebuilt title. Sold as is, no safety.")])}, [row])
    assert (row["price"], row["prev_price"], row["verified"]) == ("19500", "21000", TODAY) and stats["price_changes"] == 1 and stats["checked"] == 0
    assert "Rebuilt title" in row["red_flags"] and "Sold as-is" in row["red_flags"]
    assert not [u for u in web.asked if "/offers/" in u]


def test_what_does_not_belong_is_not_kept(cc, monkeypatch):
    """Other cars, automatics, wrong years and unreal odometers are judged again tomorrow: nothing is remembered."""
    ads = [at_ad(1), at_ad(2, model="Outback"), at_ad(3, gear="Automatic", text="CVT, very smooth."), at_ad(4, km=12), at_ad(5, year=2024), at_ad(6, price=1)]
    _, stats, new = run(cc, monkeypatch, {"/wrx/": at_page(ads)}, max_new=0)
    assert list(new) == [UID.format(1)] and stats["skipped"] == 0


def test_bodies_are_asked_apart(cc, monkeypatch):
    p911 = "https://www.autotrader.ca/cars/porsche/911/tr_manual"
    a, b = (at_ad(n, model="911", make="Porsche", year=2003, price=45000) for n in (1, 2))
    _, _, new = run(cc, monkeypatch, {"body=2": at_page([b]), "/911/": at_page([a, b])}, searches=[("autotrader", p911)], max_new=0)
    assert (new[UID.format(1)]["body"], new[UID.format(2)]["body"]) == ("coupe", "conv")
    yaris = "https://www.autotrader.ca/cars/toyota/yaris/tr_manual"
    a, b = (at_ad(n, model="Yaris", make="Toyota", year=2008, price=5500, km=150123) for n in (1, 2))
    _, _, new = run(cc, monkeypatch, {"body=1": at_page([b]), "/yaris/": at_page([a, b])}, searches=[("autotrader", yaris)], max_new=0)
    assert list(new) == [UID.format(1)]                                       # the hatchback stays out


def test_the_ads_page_has_the_last_word(cc, monkeypatch):
    """Its own page is read once for the day it went up and the body, the best price first."""
    ads = [at_ad(n, model="M3", make="BMW", year=2005, price=30000 + n, km=100000 + n) for n in (1, 2)]
    pages = {"/offers/.*" + UID.format(1): at_detail(30001, "Convertible", "2026-08-05"), "/offers/.*" + UID.format(2): at_detail(30002, "Coupe", "2026-12-20"), r"body=": at_page([]), "/m3/": at_page(ads)}
    web, stats, new = run(cc, monkeypatch, pages, searches=[("autotrader", "https://www.autotrader.ca/cars/bmw/m3/")], max_new=10)
    assert stats["pages_read"] == 2
    assert [(r["body"], r["listed"], r["page_read"]) for r in new.values()] == [("conv", "2026-08-05", TODAY), ("coupe", "2026-12-20", TODAY)]


def test_when_the_page_carries_no_data(cc, monkeypatch):
    """The site changes its pages: the links to its ads still work, as before, and earlier rejections still count."""
    link = f'<a href="https://www.autotrader.ca/offers/subaru-wrx-{UID.format(1)}">x</a>'
    monkeypatch.setattr(cc, "SEARCHES", [("autotrader", WRX)])
    web, stats = Web({"/wrx/": link}), new_stats()
    found = cc.search_ids(web, set(), stats)
    assert list(found) == [UID.format(1)] and not cc.SEARCH_SEEN and len(web.asked) <= 6


def test_an_empty_search_suggests_other_cars(cc, monkeypatch):
    """30 Dec 2026: 55 trucks and SUVs opened in a day, from the "you may also like" under searches with no result."""
    links = "".join(f'<a href="https://www.autotrader.ca/offers/gmc-sierra-2500hd-{UID.format(n)}">x</a>' for n in range(20))
    monkeypatch.setattr(cc, "SEARCHES", [("autotrader", "https://www.autotrader.ca/cars/chevrolet/ss")])
    web, stats = Web({"/chevrolet/ss": at_page([], pages=0).replace("</html>", links + "</html>")}), new_stats()
    assert cc.search_ids(web, set(), stats) == {} and stats["searches"][0][2] == 0 and len(web.asked) == 1


def test_kijiji(cc, monkeypatch):
    """Known ads are confirmed from the search page; new ones are opened (it cuts the text); a rewritten text is read again."""
    base = "https://www.kijiji.ca/b-cars-trucks/canada/subaru-wrx-sti/k0c174l0"
    items, pages = cc.kijiji_items(kj_page([kj_ad(1), kj_ad(2, cents=None, by="delr")], total=95))
    assert pages == 3 and (items[0]["price"], items[0]["km"], items[0]["gear"], items[0]["seller"], items[0]["listed"]) == (25000, 90500, "Manual", "p", "2026-12-20")
    assert items[1]["price"] is None and items[1]["seller"] == "d"
    row = {**{c: "" for c in cc.COLS}, "listing_id": "kijiji:1", "source": "kijiji", "family": "STI_GR", "name": "GR WRX STI", "year": "2013", "price": "26000", "km": "90500", "trans": "m", "body": "sedan",
           "status": "active", "url": kj_ad(1)["url"], "desc": "Selling my car. Never raced, stored every winter, second owner.", "first_seen": "2026-12-20", "last_seen": "2026-12-23", "page_read": "2026-12-01", "note": "2013 Subaru WRX STI"}
    web, stats, _ = run(cc, monkeypatch, {"/b-cars": kj_page([kj_ad(1)])}, [row], [("kijiji", base)])
    assert row["price"] == "25000" and row["seller"] == "p" and not [u for u in web.asked if "/v-cars" in u]
    text = "NEW ENGINE PROBLEM. The engine has a rod knock and it needs a rebuild before it can be driven anywhere."
    web, _, _ = run(cc, monkeypatch, {"/b-cars": kj_page([kj_ad(1, text=text)])}, [row], [("kijiji", base)])
    assert [u for u in web.asked if "/v-cars" in u]


def test_dates_from_the_neighbours(cc):
    order = [f"a{i}" for i in range(9)]
    known = {"a1": "2026-12-20", "a2": "2026-12-18", "a5": "2026-11-02", "a6": "2026-10-30", "a8": "2026-06-01"}
    got = cc.guess_listed(order, known, TODAY)
    assert set(got) == {"a0", "a3", "a4", "a7"} and all(v.endswith("~") for v in got.values())
    assert got["a0"] == "2026-12-18~" and "2026-11-01" <= got["a3"] <= "2026-12-20" and got["a7"] < "2026-11-10"
    assert cc.guess_listed(order, {"a1": "2026-12-20"}, TODAY) == {}
    r = {"listing_id": "x", "listed": "2026-10-01~", "first_seen": TODAY}
    assert cc.listing_days(r, dt.date(2026, 12, 24)) == (84, "about")


def test_found_late_is_not_new(cc, monkeypatch):
    """Reading deeper brings in hundreds of ads that were up for months: no alerts, and the weekly counts start again."""
    monkeypatch.setattr(cc.dt, "date", dt.date)
    row = lambda i, first, listed="", **kw: {**{c: "" for c in cc.COLS}, "listing_id": f"n{i}", "source": "autotrader", "family": "WRX_VA", "name": "VA WRX", "year": "2018", "km": str(50000 + 7 * i),
                                             "price": "21000", "trans": "m", "body": "sedan", "status": "active", "first_seen": first, "last_seen": TODAY, "listed": listed, "place": f"T{i}", **kw}
    rows = [row(i, "2026-11-10", "2026-11-01") for i in range(20)] + [row(100 + i, TODAY, "2026-09-10~") for i in range(60)] + [row(200, TODAY, "2026-12-23")]
    assert [r["listing_id"] for _, r, _ in cc.alert_events(rows, TODAY)] == ["n200"]
    assert cc.counted_since(rows, {"autotrader": "2026-11-10"}) == TODAY
    assert cc.counted_since(rows[:20] + rows[-1:], {"autotrader": "2026-11-10"}) == "2026-11-10"


@pytest.mark.parametrize("text, price, want", [
    ("Finance only discount *Any other method of payment (cash, certified cheque, etc.) Is subject to an additional $1000 charge.", 32300, {"cash": 33300}),
    ("Finance Price: $23,880 Cash Price: $25,379", 23880, {"cash": 25379}),
    ("If you wish to purchase the vehicle for cash additional $2,000 surcharge will apply.", 33993, {"cash": 35993}),
    ("If you wish to purchase the vehicle with cash, a $1,499 premium will be added to the sale price.", 23880, {"cash": 25379}),
    ("ADVERTISED PRICE IS OUR FINANCE PRICE. CASH PRICE IS $1,000 MORE.", 29871, {"cash": 30871}),
    ("Price listed online reflects an applied finance credit of $1500. Cash price may differ.", 99899, {"cash": 101399}),
    ("A surcharge of $2,000 applies to cash deals", 26950, {"cash": 28950}),
    ("Finance Price Shown. The cash purchase price slightly exceeds the advertised finance price", 42058, {"cash": 0}),
    ("Cash Price And Finance Price Are The Same ! We Don't Charge You Extra For Paying Cash!", 56995, {}),
    ("Cash purchases pay the advertised price plus HST and licensing.", 49888, {}),
    ("Sale Price is for Cash Purchases only.", 34900, {}),
])
def test_what_cash_costs(cc, text, price, want):
    assert cc.price_facts("A fine car. " + text, price) == want


def test_the_site_says_the_price_needs_financing(cc, monkeypatch):
    ads = [at_ad(1, price=27693, finance=True, was=29693), at_ad(2, price=20000, finance=True, was=39995, km=70001), at_ad(3, price=20000, was=39995, km=70002)]
    _, _, new = run(cc, monkeypatch, {"/wrx/": at_page(ads)}, max_new=0)
    assert [new[UID.format(n)]["facts"] for n in (1, 2, 3)] == ['"cash":29693', '"cash":0', ""]


# ---- where a Canadian ad is ----
@pytest.mark.parametrize("city, uf, postal, near", [
    ("Etobicoke", "ON", "M8Z5S8", (43.62, -79.52)),        # its postal area: closer than "Toronto"
    ("Ladysmith, BC", "BC", "V9G1A1", (48.99, -123.82)),   # the table's point for V9G is 160 km off: the town counts
    ("ST CATHARINES", "ON", "", (43.17, -79.24)),
    ("Ste-Anne-des-Lacs", "QC", "J0R1B0", (45.9, -74.2)),  # not a town in the table: its postal area
])
def test_where_an_ad_is(cc, city, uf, postal, near):
    at = cc.geo_ca(city, uf, postal)
    assert at and abs(at[0] - near[0]) < 0.25 and abs(at[1] - near[1]) < 0.35


def test_towns_as_older_ads_name_them(cc):
    cc.load_geo()
    toronto = cc.geo_of("City of Toronto, Toronto (GTA)")
    assert toronto and cc.geo_of("BOLTON") and cc.geo_of("Laval, QC") and cc.geo_of("Oakville / Halton Region, Toronto (GTA)")
    assert cc.geo_row({"geo": "45.42,-75.70", "place": "Toronto, ON"}) == (45.42, -75.70)
    assert cc.geo_row({"geo": "", "place": "Toronto, ON"}) == toronto and cc.geo_of("Nowhere At All, ON") is None


def test_the_country_changes_the_map():
    cc = load("br")
    cc.load_geo()
    assert cc.geo_of("Campinas, SP") and not cc.geo_of("Toronto, ON")
    cc = load("ca")
    cc.load_geo()
    assert cc.geo_of("Toronto, ON") and not cc.geo_of("Campinas, SP")


def test_the_same_vin_is_the_same_car(cc):
    """A dealer lists one car in Etobicoke, Ottawa and Bedford under three addresses and slightly different km."""
    car = lambda i, vin, km, **kw: {"id": f"kijiji:{i}", "source": "kijiji", "family": "ZC6", "year": 2020, "trans": "m", "price": 18590, "km": km, "first_seen": f"2026-12-0{i}",
                                    "place": f"T{i}", "geo": None, "desc": "", "_vin": vin, **kw}
    a = cc.vin_mark("JF1ZCAC11L9600001")
    assert a and a != cc.vin_mark("JF1ZCAC11L9600002") and cc.vin_mark("123") == "" and "JF1" not in a
    got = cc.drop_reposts([car(1, a, 116000), car(2, a, 116000), car(3, a, 116120), car(4, cc.vin_mark("JF1ZCAC11L9600002"), 116000)])
    assert [c["id"] for c in got] == ["kijiji:1", "kijiji:4"]


# ---- found while reading the first complete list, 24 Dec 2026 ----
def test_an_auction_is_not_a_price(cc):
    for t in ("OFFERS WILL NOT BE ACCEPTED BY EMAIL OR PHONE This vehicle will go to public auction on Thursday December 24.", "This vehicle will go on TIMED ONLINE AUCTION. Lot #: 588"):
        assert "Goes to auction" in cc.flags_of(t)[0]
    for t in ("Selling to the public before they are sent to the auction. Clean car.", "Benificiez du prix d'enchere et achetez en toute confiance", "Japan auction grade 4B, auction sheet available"):
        assert "Goes to auction" not in cc.flags_of(t)[0]


def test_an_odometer_its_own_text_contradicts(cc):
    row = lambda km, desc: {"status": "active", "red_flags": "", "km": str(km), "year": "2017", "desc": desc}
    rows = [row(8900, "Bought from a dealership as the second owner as of 2019 with 49k km Bought it bone stock"), row(78000, "Kilométrage du châssis : ~210 000 km * Moteur : ~78 000 km"),
            row(90000, "Bought in 2019 with 49k km, highway driven since"), row(37000, "Warranty remaining until 2027 or 100,000 km"), row(20000, "Purchased with an extended warranty to 160,000 km")]
    cc.km_flags(rows)
    assert ["Mileage" in r["red_flags"] for r in rows] == [True, True, False, False, False]


def test_one_car_on_two_sites_with_other_words(cc):
    """Chester on Autotrader, Bridgewater on Kijiji, 285 km apart on the odometer, the text retyped."""
    car = lambda s, km, desc, place: {"id": f"{s}:1", "source": s, "url": s, "family": "ZD8", "year": 2022, "trans": "m", "price": 21500, "km": km, "geo": None, "place": place, "listed": None,
                                      "first_seen": "2026-12-01", "days": 1, "days_src": "x", "desc": desc, "photos": []}
    a = car("autotrader", 39500, "Low mileage and in excellent condition. New Michelin Pilot Sort tires with less than 500 KM. Dealer tonneau cover", "Chester, NS")
    b = car("kijiji", 39785, "Low mileage and in excellent condition. New Michelin Pilot tires with about 500 KM.", "Bridgewater, NS")
    assert len(cc.merge_same_car([dict(a), dict(b)])) == 1
    assert len(cc.merge_same_car([dict(a), dict(b, desc="Mint, one owner, never seen snow, all records since new and two sets of wheels.")])) == 2


# ---- price levels by province ----
def test_each_kind_of_car_has_its_own_provincial_level(cc):
    """The same commuter Civic asks 16% less in Quebec; an M3 there asks 4% less. One level for both got both wrong."""
    import math
    import random
    rnd, rows = random.Random(4), []
    for fam, base, off, name in (("FB", 11000, {"QC": -.16, "BC": .15, "ON": 0}, "FB Civic"), ("WRX_VA", 21000, {"QC": -.04, "BC": .04, "ON": 0}, "VA WRX")):
        for i in range(240):
            uf = ("ON", "ON", "QC", "BC")[i % 4]
            km, year = rnd.randrange(60, 180) * 1000 + rnd.randrange(1, 999), rnd.randrange(2013, 2016) if fam == "FB" else rnd.randrange(2016, 2021)
            price = base * math.exp(-.025 * (km / 1e4 - 10) + .06 * (year - 2015) + off[uf] + rnd.gauss(0, .06))
            rows.append({**{c: "" for c in cc.COLS}, "listing_id": f"{fam}{i}", "source": "autotrader", "family": fam, "name": name, "year": str(year), "km": str(km), "price": str(int(price)), "trans": "m", "body": "sedan",
                         "status": "active", "first_seen": "2026-12-01", "last_seen": TODAY, "place": {"ON": "Ottawa, ON", "QC": "Laval, QC", "BC": "Victoria, BC"}[uf]})
    cc.fit_prices(cc.fair_rows(rows, dt.date(2026, 12, 24)))
    lv = lambda kind, uf: cc.AREAS[kind]["uf"][uf][0]
    assert lv("daily", "BC") - lv("daily", "QC") > .24 and .04 < lv("fun", "BC") - lv("fun", "QC") < .12
    assert abs(lv("fun", "ON")) < .03 and cc.AREAS["fun"]["uf"]["ON"][1] == 120
    assert cc.area_of({"place": "City of Toronto, Toronto (GTA)"}) == "ON" and cc.area_of({"place": "LONGUEUIL"}) == "QC" and cc.area_of({"place": "Nowhere"}) is None


def test_mobiauto_stops_at_its_own_count(monkeypatch, tmp_path):
    """Past the real results Mobiauto goes on with similar cars: 54 manual Civics of 2014, and 330 other ads."""
    cc = load("br")
    monkeypatch.setattr(cc.time, "sleep", lambda s: None)
    monkeypatch.setattr(cc, "DEADLINE", [0.0])
    monkeypatch.setattr(cc, "DATA_DIR", str(tmp_path))
    base = "https://www.mobiauto.com.br/comprar/carros-usados/brasil/honda/civic/ano-2014/s/cambio-manual"
    deal = lambda n: {"id": n, "trim": {"model": {"year": 2014, "name": "Civic"}, "make": {"name": "Honda"}, "name": "LXS 1.8", "transmission": {"name": "Manual"}, "bodystyle": {"name": "Sedan"}},
                      "price": 65000, "km": 100000 + n, "dealer": {"location": {"city": "Campinas", "state": "SP"}}, "images": []}
    page = lambda i: '<script id="__NEXT_DATA__" type="application/json">' + json.dumps({"props": {"pageProps": {"deals": {"numResults": 54, "results": [deal(100 * i + k) for k in range(24)]}}}}) + "</script>" \
        + "".join(f'<a href="/comprar/carros/sp-campinas/honda/civic/2014/lxs/detalhes/{100000 + 100 * i + k}">' for k in range(24))
    monkeypatch.setattr(cc, "SEARCHES", [("mobiauto", base)])
    web = Web({rf"pagina-{i}/": page(i) for i in range(2, 30)} | {"/ano-2014/s/": page(1)})
    cc.search_ids(web, set(), new_stats())
    assert len(web.asked) == 4                                               # 54 ads: three pages, and one more
    cc = load("br")
    assert sum("renault/sandero/ano-" in u for s, u in cc.SEARCHES if s == "mobiauto") == 7


@pytest.mark.parametrize("text, flag", [
    ("Original senior owner, never winter driven (engine needs work) low mileage", "Engine trouble"),
    ("Runs and drives but it cannot build boost, the turbo seals have failed.", "Engine trouble"),
    ("Not inspected needs body work. 5 speed manual.", "Needs work"),
    ("The A/C doesn't work but otherwise no major issues", "Needs work"),
    ("L'air climatisé ne fonctionne pas.", "Needs work"),
    ("Belle occasion, petit travaux mécanique à effectuer.", "Needs work"),
    ("IMPORTANT : l'embrayage (clutch) est à changer.", "Clutch slipping"),
])
def test_faults_that_slipped_through(cc, text, flag):
    assert flag in cc.flags_of(text)[0].split("; ")


@pytest.mark.parametrize("text", ["No engine trouble, everything works.", "New clutch, does not need any work.", "A/C works well, no leaks.", "Embrayage neuf 2025, rien à faire."])
def test_faults_that_are_not_there(cc, text):
    assert cc.flags_of(text)[0] == ""


def test_a_saved_ad_filed_under_the_wrong_car_moves(cc):
    row = {**{c: "" for c in cc.COLS}, "listing_id": "kijiji:9", "source": "kijiji", "family": "S2K_AP1", "gen": "AP1", "name": "AP1 S2000", "body": "conv", "year": "2000", "status": "active",
           "note": "2000 PORSCHE BOXSTER * S * CONVERTIBLE * S", "url": "https://www.kijiji.ca/v-cars-trucks/ottawa/2000-porsche-boxster-s-convertible-s/9"}
    mine = {**row, "listing_id": "kijiji:10", "note": "Red, garage kept", "url": "https://www.kijiji.ca/v-cars-trucks/ottawa/red-garage-kept/10"}       # an old note that names no car stays where it was
    assert cc.resync_families([row, mine]) == 1
    cc.apply_split(row)
    assert row["name"] == "986 Boxster S" and mine["family"] == "S2K_AP1"


def test_a_gt3_is_not_a_carrera(cc, monkeypatch):
    """Autotrader calls every one of them "2007 Porsche 911": a GT3 RS at $899,800 set the Carreras' price."""
    p911 = "https://www.autotrader.ca/cars/porsche/911/tr_manual"
    ad = lambda n, year, text, code="va4559mt15310": {**at_ad(n, model="911", make="Porsche", year=year, price=60000 + n, km=60000 + n, text=text), "url": f"https://www.autotrader.ca/offers/porsche-911-gasoline-cat_ma57gr100070{code}-{UID.format(n)}"}
    ads = [ad(1, 2007, "Clean Carrera, all serviced."), ad(2, 2011, "One of the greatest analog cars.", "va2965mt15311tr482106"), ad(3, 2007, "Very rare.", "va274mt15310"),
           ad(4, 2003, "2003 Porsche 911 GT3 Clubsport (996). Collector quality."), ad(5, 2001, "Porsche 911 Carrera 4 décapotable 2001 (996). Habillée comme une 911 Turbo.")]
    _, _, new = run(cc, monkeypatch, {"body=2": at_page([]), "/911/": at_page(ads)}, searches=[("autotrader", p911)], max_new=0)
    rows = list(new.values())
    cc.drop_by_text(rows)
    assert [int(r["listing_id"][:8]) for r in rows if r["status"] == "active"] == [1, 5]
    saved = {**new[UID.format(1)], "url": ads[2]["url"], "status": "active"}                       # taken in before the rule was there
    assert [w for _, w in cc.drop_by_text([saved])] == ["not one of the cars on the list"]


def test_sold_cars_and_second_posts(cc):
    row = lambda i, note, **kw: {**{c: "" for c in cc.COLS}, "listing_id": f"craigslist:{i}", "source": "craigslist", "family": "ZD8", "name": "ZD8 BRZ", "year": "2024", "status": "active", "note": note, **kw}
    rows = [row(1, "*SOLD* 2024 Subaru BRZ tS Manual"), row(2, "2024 Subaru BRZ sold as is"), row(3, "2024 Subaru BRZ - sale pending"), row(4, "2024 Subaru BRZ")]
    assert [(r["listing_id"][-1], w) for r, w in cc.drop_by_text(rows)] == [("1", "already sold"), ("3", "already sold")]
    car = lambda i, price, km=139700, place="New Westminster, BC": {"id": f"craigslist:{i}", "source": "craigslist", "family": "MS3_BL", "year": 2013, "trans": "m", "price": price, "km": km, "first_seen": "2026-12-24",
                                                                  "place": place, "geo": None, "desc": ""}
    assert [c["id"][-1] for c in cc.drop_reposts([car(1, 11960), car(2, 10990)])] == ["2"]                                  # one car, two prices: the cheaper post
    assert len(cc.drop_reposts([car(1, 11960), car(2, 9000)])) == 2 and len(cc.drop_reposts([car(1, 11960, 140000), car(2, 10990, 140000)])) == 2
    assert len(cc.drop_reposts([car(1, 11960), car(2, 10990, place="Ottawa, ON")])) == 2


def test_kijiji_says_the_gearbox_in_its_results(cc, monkeypatch):
    """A car marked doubtful by an older reading is settled by the site's own field, without opening the ad; one whose words say
    automatic is one, whatever the form says."""
    base = "https://www.kijiji.ca/b-cars-trucks/canada/subaru-wrx-sti/k0c174l0"
    row = lambda i, desc: {**{c: "" for c in cc.COLS}, "listing_id": f"kijiji:{i}", "source": "kijiji", "family": "GC_BK2", "name": "BK2 Genesis Coupe", "year": "2013", "price": "25000", "km": "90500", "trans": "c", "body": "coupe",
                           "status": "active", "url": kj_ad(i)["url"], "desc": desc, "first_seen": "2026-12-20", "last_seen": "2026-12-23", "page_read": "2026-12-20", "note": "2013 Hyundai Genesis Coupe"}
    rows = [row(1, "Selling my car. Never raced, stored every winter."), row(2, "Selling my car. 8-speed automatic transmission, stored every winter.")]
    ads = [kj_ad(i, title="2013 Hyundai Genesis Coupe", text="Selling my car. ...") for i in (1, 2)]
    web, _, _ = run(cc, monkeypatch, {"/b-cars": kj_page(ads)}, rows, [("kijiji", base)])
    assert [(r["trans"], r["gear"]) for r in rows] == [("m", "Manual"), ("a", "Manual")] and not [u for u in web.asked if "/v-cars" in u]


def test_kijijis_whole_gallery(cc, monkeypatch):
    """The ad's structured data names four photos; the search page and the ad's own data have them all."""
    base, row = "https://www.kijiji.ca/b-cars-trucks/canada/subaru-wrx-sti/k0c174l0", {**{c: "" for c in cc.COLS}, "listing_id": "kijiji:1", "source": "kijiji", "family": "STI_GR", "name": "GV WRX STI", "year": "2013", "price": "25000",
        "km": "90500", "trans": "m", "body": "sedan", "status": "active", "url": kj_ad(1)["url"], "desc": "Selling my car. ...", "first_seen": "2026-12-20", "last_seen": "2026-12-23", "page_read": "2026-12-20", "note": "2013 Subaru WRX STI",
        "photo_id": "https://media.kijiji.ca/old/1?rule=kijijica-960-jpg", "photo_more": "https://media.kijiji.ca/old/{}?rule=kijijica-960-jpg 2 3 4"}
    web, _, _ = run(cc, monkeypatch, {"/b-cars": kj_page([kj_ad(1, photos=20)])}, [row], [("kijiji", base)])
    more = cc.unpack_photos(row["photo_more"])
    assert row["photo_id"].endswith("/1-photo0?rule=kijijica-960-jpg") and len(more) == cc.MAX_PHOTOS - 1 and more[0].endswith("/1-photo1?rule=kijijica-960-jpg")
    assert not [u for u in web.asked if "/v-cars" in u]
    four = [f"https://media.kijiji.ca/api/v1/ca-prod-fsbo-ads/images/1/1-photo{i}?rule=kijijica-640-webp" for i in range(4)]       # opened again: not back to four
    assert len(cc.page_photos(row, kj_page([kj_ad(1, photos=7)]), {"images": four})) == 7 and len(cc.page_photos(row, "<html></html>", {"images": four})) == 4


def test_ads_that_only_look_for_sale(cc, monkeypatch):
    """30 Dec 2026: ten Chaves na Mao ads whose page said "vendido" far below its menus, two on Kijiji whose seller took the price
    away (a Civic at $2,000 for four weeks), one on CarPages nobody could confirm since November: all still on the list."""
    row = lambda lid, src, url, **kw: {**{c: "" for c in cc.COLS}, "listing_id": lid, "source": src, "family": "STI_GR", "name": "GV WRX STI", "year": "2013", "price": "25000", "km": "90500", "trans": "m", "body": "sedan",
                                       "status": "active", "url": url, "first_seen": "2026-11-10", "last_seen": "2026-12-23", "verified": "2026-12-23", "note": "2013 Subaru WRX STI", **kw}
    sold = row("chavesnamao:9245988", "chavesnamao", "https://www.chavesnamao.com.br/carro/pr-curitiba/porsche-boxster-2008/id-9245988/")
    asks = row("kijiji:1", "kijiji", kj_ad(1)["url"])
    pages = {"id-9245988": "<title>Porsche Boxster 2008 | Chaves na Mão</title><p>" + "Imóveis Aluguel " * 900 + "</p><p>O veículo desta página foi vendido ou está indisponível.</p>", "/v-cars": kj_page([kj_ad(1, cents=None)])}
    web, stats, _ = run(cc, monkeypatch, pages, [sold, asks], [])
    assert sold["status"] == "gone" and stats["gone"] == 1
    assert (asks["status"], asks["price"], asks["red_flags"], asks["verified"]) == ("active", "25000", "Price hidden", TODAY)
    ago = lambda n: (dt.date.fromisoformat(TODAY) - dt.timedelta(days=n)).isoformat()
    rows = [row("carpages:1", "carpages", "https://x/1", verified=ago(42)), row("kijiji:2", "kijiji", "https://x/2", verified=ago(14)), row("kijiji:3", "kijiji", "https://x/3", verified=""), row("kijiji:4", "kijiji", "https://x/4", verified=ago(42), status="gone")]
    assert cc.set_aside(rows, TODAY) == 1 and [r["status"] for r in rows] == ["unverified", "active", "active", "gone"]


def test_a_plain_automatic_on_kijiji_is_not_opened(cc, monkeypatch):
    """The wider searches list every WRX: an automatic is told from the search page; one whose own words say manual is opened."""
    ad = lambda n, title, year="2018", gear="2", text="Selling my car.": {**kj_ad(n, title=title, year=year, gear=gear, text=text), "url": f"https://www.kijiji.ca/v-cars-trucks/ottawa/2018-subaru-wrx/{n}"}
    ads = [ad(1, "2018 Subaru WRX Sport"), ad(2, "2018 Subaru WRX 6-speed manual"), ad(3, "2018 Subaru WRX Sport", text="Manual transmission, one owner."),
           ad(4, "2018 Subaru WRX", gear="1"), ad(5, "2018 Subaru WRX", gear=""), ad(6, "2014 Honda Civic LX sedan", year="2014")]
    web, stats, _ = run(cc, monkeypatch, {"/b-cars": kj_page(ads)}, [], [("kijiji", "https://www.kijiji.ca/b-cars-trucks/canada/subaru-wrx/k0c174l0")])
    assert sorted(u.rsplit("/", 1)[1] for u in web.asked if "/v-cars" in u) == ["2", "3", "4", "5", "6"]              # not 1; the Civic is wanted as an automatic, too
    assert stats["prefiltered"] == 1


def test_the_opening_of_a_kijiji_text(cc):
    long = "One owner, never winter driven, all records since new, two sets of wheels."
    same = lambda kept, shown: cc.same_opening({"desc": kept}, {"opening": shown})
    assert same(long + " Call me.", long[:60] + "...") and not same("Rebuilt engine, new clutch and brakes, sold with a fresh safety certificate.", long)
    assert same("Nice car", "Nice car. ...") and same("", "Nice car") and not same("", long)      # a text that was never kept is read


def test_a_sold_ad_that_comes_back(cc, monkeypatch):
    """Two days of re-checks; after them the search results can bring it back, but only its own page settles it: on 24 Dec
    2026 NaPista's search listed 80 cars whose pages had answered "gone" since November."""
    _, _, new = run(cc, monkeypatch, {"/wrx/": at_page([at_ad(i, km=70000 + i) for i in (1, 2, 3, 4)])}, max_new=0)
    gone = lambda n, last: {**new[UID.format(n)], "status": "gone", "last_seen": last, "note": "2018 Subaru WRX; gone 2026-12-01: HTTP 404"}
    rows = [gone(1, "2026-12-01"), gone(2, "2026-12-01"), gone(3, "2026-12-23"), gone(4, "2026-12-01")]
    pages = {"/wrx/": at_page([at_ad(1, km=70001), at_ad(4, km=70004)]), "/offers/.*" + UID.format(1): at_detail(21000, "Sedan", "2026-10-01", "2018 Subaru WRX"), "/offers/": Resp("", 410)}
    web, stats, _ = run(cc, monkeypatch, pages, rows, max_new=0)
    assert [r["status"] for r in rows] == ["active", "gone", "gone", "gone"] and stats["back"] == 1 and stats["gone"] == 0
    assert sorted(u for u in web.asked if "/offers/" in u) == sorted(rows[i]["url"] for i in (0, 2, 3))      # the second one isn't listed anywhere


def test_kijijis_areas_become_towns():
    """An ad without an address names Kijiji's own area: 122 of the 2,945 Canadian cars of 24 Dec had no province."""
    cc = load("ca")
    for said, want in (("Calgary, Calgary", "Calgary, AB"), ("Mississauga / Peel Region, Toronto (GTA)", "Mississauga, ON"), ("City of Montréal, Greater Montréal", "Montréal, QC"),
                       ("Windsor Region, Windsor Region", "Windsor, ON"), ("NORTH BAY", "North Bay, ON"), ("Strathcona County", "Strathcona County, AB"), ("Dartmouth, Halifax", "Dartmouth, NS"),
                       ("Laval, QC", "Laval, QC"), ("Nowhere At All", "Nowhere At All"), ("", "")):
        assert cc.tidy_place(said) == want
    ad = lambda i, source, price, place, fam="STI_GD": {"id": i, "family": fam, "year": 2005, "trans": "m", "source": source, "price": price, "km": 94000, "place": cc.tidy_place(place), "geo": None,
                                                        "url": i, "photos": [], "first_seen": "2026-12-01", "listed": "", "desc": f"{i} words of its own"}
    pair = lambda *kw: [c["id"] for c in cc.merge_same_car([ad("a", "kijiji", 30900, "Winnipeg, Winnipeg", *kw), ad("b", "autotrader", 30870, "Winnipeg, MB", *kw)])]
    assert pair() == ["b"] and pair("FB") == ["a", "b"]                         # an STI at the same round km is one car; two Civics can be two
    assert load("br").tidy_place("Campinas") == "Campinas"
