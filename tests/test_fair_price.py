"""The fair price and the score (collector/cw_price.py)."""
import datetime as dt
import math
import random

from conftest import load


def car(i, fam, price, km=100000, year=2005, **kw):
    return {"listing_id": f"x:{i}", "family": fam, "price": str(int(price)), "km": str(km), "year": str(year), "body": "coupe", "trans": "m", "red_flags": "",
            "green_flags": "", "place": "", "trim": "", "note": "", "name": fam, "status": "active", "first_seen": "2026-12-01", "last_seen": "2026-12-23",
            "desc": "", "facts": "", "listed": "", **kw}


def market(fam, n, level, seed=1, noise=0.05, start=0, **kw):
    """n cars of one model: 2% off per 10,000 km, 5% up per year, a little noise."""
    rnd, out = random.Random(seed), []
    for i in range(n):
        km, year = rnd.randrange(40, 200) * 1000 + rnd.randrange(1, 999), rnd.randrange(2003, 2009)
        out.append(car(start + i, fam, level * math.exp(-0.02 * km / 1e4 + 0.05 * (year - 2005) + rnd.gauss(0, noise)), km, year, **kw))
    return out


def fair_of(cc, model, r):
    return math.exp(cc.log_fair(model, 0.0, r))


def test_leave_one_out_errors():
    cc = load("ca")
    same = [car(i, "S2K_AP2", 30000) for i in range(6)]                      # identical cars: no miss
    spread = [car(10 + i, "Z350", p) for i, p in enumerate([10000, 12000, 15000, 18000, 20000, 30000])]
    few = [car(20 + i, "RX8", 9000 + 1000 * i) for i in range(2)]             # too few to measure
    cc.fit_prices(same + spread + few)
    fam = cc.FIT_ERR["families"]
    assert fam["S2K_AP2"] < 1e-3 and 0.1 < fam["Z350"] < 0.6 and "RX8" not in fam


def test_the_model_finds_the_market_it_was_given():
    cc = load("ca")
    model = cc.fit_prices(market("Z350", 60, 20000))
    m = model["Z350"]
    assert abs(m[1] + 0.02) < 0.008 and abs(m[2] - 0.05) < 0.02
    for km, year in ((50000, 2004), (180000, 2007)):
        want = 20000 * math.exp(-0.02 * km / 1e4 + 0.05 * (year - 2005))
        assert abs(fair_of(cc, model, car(99, "Z350", 1, km, year)) / want - 1) < 0.06


def test_versions_are_priced_apart():
    """A Hellcat asks about 65% more than an R/T: neither sets the other's price."""
    cc = load("ca")
    cars = market("LC_CHAL", 20, 30000, trim="R/T") + market("LC_CHAL", 8, 50000, seed=2, start=50, trim="Hellcat")
    model = cc.fit_prices(cars)
    rt, hell = (fair_of(cc, model, car(99, "LC_CHAL", 1, 100000, 2005, trim=t)) for t in ("R/T", "Hellcat"))
    assert abs(rt / (30000 * math.exp(-0.2)) - 1) < 0.08 and hell / rt > 1.5


def test_an_as_is_car_is_compared_with_as_is_cars():
    cc = load("br")
    cars = market("FA5", 80, 50000) + market("FA5", 25, 42500, seed=3, start=100, red_flags="Sold as-is")       # sold for 15% less
    model = cc.fit_prices(cars)
    normal, asis = car(900, "FA5", 40000, 100000, 2006), car(901, "FA5", 40000, 100000, 2006, red_flags="Sold as-is")
    assert 0.80 < fair_of(cc, model, asis) / fair_of(cc, model, normal) < 0.92
    scores, info = cc.score_rows([normal, asis], model)
    assert scores["x:901"]["vs_fair"] < scores["x:900"]["vs_fair"] - 0.08 and scores["x:901"]["cond"] < -0.08
    assert info["cond"]["Sold as-is"] == scores["x:901"]["cond"]


def test_a_collector_plate_is_compared_with_collector_plates():
    """"Placa preta": a certified original asks a quarter more, and an ordinary Opala isn't cheap because of it."""
    cc = load("br")
    assert "Collector plate" in cc.flags_of("Opala Diplomata 1990, placa preta, todo original")[1]
    assert "Collector plate" not in cc.flags_of("Opala Diplomata 1990, não possui placa preta")[1]
    cars = market("OPALA", 60, 60000, noise=0.1) + market("OPALA", 20, 78000, seed=3, start=100, noise=0.1, green_flags="Collector plate")
    model = cc.fit_prices(cars)
    plain, plate = car(900, "OPALA", 60000, 100000, 2006), car(901, "OPALA", 60000, 100000, 2006, green_flags="Collector plate")
    assert 1.15 < fair_of(cc, model, plate) / fair_of(cc, model, plain) < 1.35
    scores, info = cc.score_rows([plain, plate], model)
    assert scores["x:901"]["cond"] > 0.15 and info["cond"]["Collector plate"] == scores["x:901"]["cond"]


def test_what_is_not_a_price_like_the_others_stays_out():
    cc = load("br")
    clean = market("FA5", 40, 50000)
    bad = [car(500 + i, "FA5", 9000, 100000 + i, 2006, red_flags=f) for i, f in enumerate(["Engine trouble", "Salvage title", "Down payment not in price"] * 8)]
    a, b = (fair_of(cc, cc.fit_prices(cars), car(1, "FA5", 1, 100000, 2006)) for cars in (clean, clean + bad))
    assert abs(a / b - 1) < 0.02
    scores, _ = cc.score_rows([car(700, "FA5", 20000, 100000, 2006, red_flags="Down payment not in price")], cc.fit_prices(clean))
    assert scores["x:700"]["score"] <= cc.SCORE["base"]                      # no reward for a price that leaves money out


def test_labels_follow_how_alike_the_prices_are():
    cc = load("ca")
    tight, loose = cc.deal_cuts(0.05), cc.deal_cuts(0.30)
    assert tight == {"good": 0.03, "great": 0.08, "sus": 0.15} and loose["great"] == 0.2 and loose["sus"] == 0.35
    cars = market("ZD8", 40, 30000, noise=0.03) + market("RX8", 40, 9000, noise=0.30, seed=5, start=100)
    model = cc.fit_prices(cars)
    ten_under = [car(900 + i, f, 0.9 * fair_of(cc, model, car(0, f, 1, 100000, 2006)), 100000, 2006) for i, f in enumerate(("ZD8", "RX8"))]
    s, _ = cc.score_rows(ten_under, model)
    assert s["x:900"]["score"] > s["x:901"]["score"] + 1                    # 10% under says more about a BRZ than an RX-8


def test_each_car_counts_once():
    cc = load("ca")
    today = dt.date(2026, 12, 23)
    rows = [car(1, "Z350", 15000, 100500), car(2, "Z350", 15400, 100500), car(3, "Z350", 15000, 90000, status="gone", last_seen="2026-12-01"),
            car(4, "Z350", 15000, 80000, status="gone", last_seen="2026-08-01"), car(5, "Z350", 1, 70000), car(6, "Z350", 15000, 60000, status="skip")]
    assert sorted(r["listing_id"] for r in cc.fair_rows(rows, today)) == ["x:1", "x:3"] or sorted(r["listing_id"] for r in cc.fair_rows(rows, today)) == ["x:2", "x:3"]


def test_the_cash_price_counts():
    cc = load("ca")
    model = cc.fit_prices(market("ZD8", 40, 30000, noise=0.03))
    a, b = car(1, "ZD8", 20000, 100000, 2006), car(2, "ZD8", 20000, 100000, 2006, facts='"cash":21500')
    s, _ = cc.score_rows([a, b], model)
    assert s["x:2"]["vs_fair"] < s["x:1"]["vs_fair"]


def test_a_bargain_that_needs_proof():
    """A cheap "T-Jet" whose text never says so, and one nobody took in half a year, are worth less than they look."""
    cc = load("br")
    model = cc.fit_prices(market("PUNTO_TJET", 40, 58000, noise=0.05))
    f = fair_of(cc, model, car(0, "PUNTO_TJET", 1, 100000, 2006))
    ad = lambda i, **kw: car(i, "PUNTO_TJET", f * 0.86, 100000, 2006, **{"desc": "Punto T-Jet impecavel", "first_seen": dt.date.today().isoformat(), **kw})
    s, _ = cc.score_rows([ad(1), ad(2, desc="carro impecavel"), ad(3, first_seen="2024-01-01")], model)
    assert s["x:2"].get("doubt") and not s["x:1"].get("doubt")
    assert s["x:1"]["score"] > s["x:3"]["score"] > s["x:2"]["score"]


def test_a_sedan_sold_as_a_civic_si(monkeypatch):
    """Brazil's list has "1.5 Turbo Si" ads at what the EXL sedans ask. Far under FIPE's price for the Si and with a silent
    text, they are marked, and stay out of the Si's fair price: the real one looked 70% too dear on 24 Dec 2026."""
    cc = load("br")
    monkeypatch.setattr(cc, "fipe_of", lambda r: (150000, "k"))
    ad = lambda i, price, text="": car(i, "FC3_SI", price, km=80000 + i * 1000, year=2020, desc=text)
    rows = [ad(1, 118000), ad(2, 121000, "Loja aberta de segunda a sabado."), ad(3, 119000, "Honda Civic Si 2020, manual, segundo dono."), ad(4, 149000), ad(5, 152000), ad(6, 146000)]
    assert [cc.misnamed(r) for r in rows] == [True, True, False, False, False, False]
    assert len(cc.fair_rows(rows)) == 4
    s, _ = cc.score_rows(rows)
    assert [bool(s[r["listing_id"]].get("doubt")) for r in rows[:3]] == [True, True, False]
    assert not cc.misnamed({**ad(7, 60000), "family": "FA5_SI"})                 # an ordinary Civic of those years costs half


def test_how_fast_a_price_goes():
    cc = load("ca")
    today, day = dt.date(2026, 12, 23), lambda n: (dt.date(2026, 12, 23) - dt.timedelta(days=n)).isoformat()
    model = cc.fit_prices(market("Z350", 60, 20000))
    f = fair_of(cc, model, car(0, "Z350", 1, 100000, 2005))
    ads = lambda k, share, n0: [car(n0 + i, "Z350", f * k, 100000, 2005, first_seen=day(30), last_seen=day(25) if i < 30 * share else day(0),
                                    status="gone" if i < 30 * share else "active", place=f"T{n0 + i}, ON", source="kijiji") for i in range(30)]
    rows = ads(1.0, 0.2, 1000) + ads(0.85, 0.5, 2000) + [car(1, "Z350", f, first_seen=day(60), source="kijiji")]
    p = cc.pace(rows, model, {}, today)
    assert p["fair"] == 0.2 and p["great"] == 0.5


def test_exported():
    cc = load("ca")
    cars = [car(i, "S2K_AP2", 30000 + 500 * i) for i in range(8)] + [car(10 + i, "Z350", 15000 + 900 * i) for i in range(8)]
    _, info = cc.score_rows(cars)
    assert set(info["families"]) == {"S2K_AP2", "Z350"}
    assert all(0 <= v["err"] < 1 and len(v["deal"]) == 3 and v["pp"] >= 0.03 for v in info["families"].values())
    assert info["err"] is not None and info["err_auto"] is None


def test_sold_text_dropped_after_14_days():
    cc = load("ca")
    today = dt.date(2026, 12, 21)
    rows = [{"status": "gone", "desc": "text", "last_seen": "2026-12-06"},       # 15 days: dropped
            {"status": "gone", "desc": "text", "last_seen": "2026-12-08"},       # 13 days: kept
            {"status": "active", "desc": "text", "last_seen": "2026-11-01"}]
    assert cc.drop_sold_text(rows, today) == 1
    assert [r["desc"] for r in rows] == ["", "text", "text"]


def test_alerts_say_how_good_the_price_is(monkeypatch):
    """The best prices first: a phone message shows six cars, and a great one is often gone in two weeks."""
    cc = load("ca")
    today = "2026-12-24"
    model = cc.fit_prices(market("Z350", 60, 20000))
    f = fair_of(cc, model, car(0, "Z350", 1, 100500, 2006))
    ad = lambda i, k, **kw: car(i, "Z350", f * k, 100500 + i, 2006, first_seen=today, last_seen=today, place=f"T{i}, ON", source="kijiji", name="Z33 350Z", listing_id=f"kijiji:{i}", **kw)
    rows = [ad(1, 1.3), ad(2, 1.0), ad(3, 0.86), ad(4, 0.93), ad(5, 0.4), ad(6, 0.5, red_flags="Goes to auction")] + [car(50 + i, "Z350", 1, first_seen="2026-11-01", status="gone", source="kijiji") for i in range(9)]
    lines = [line for _, _, line in cc.alert_events(rows, today)]
    assert len(lines) == 6 and not any("fair" in x for x in lines)                      # no fit yet: as before
    monkeypatch.setattr(cc, "ALERT_MODEL", cc.ALERT_MODEL)
    cc.ALERT_MODEL.update(model)
    try:
        ev = cc.alert_events(rows, today)
    finally:
        cc.ALERT_MODEL.clear()
    assert [r["listing_id"] for _, r, _ in ev][:2] == ["kijiji:3", "kijiji:4"] and ev[-1][1]["listing_id"] == "kijiji:1"
    assert "(great price, 1" in ev[0][2] and "% under fair)" in ev[0][2] and "(good price, " in ev[1][2]
    assert "be careful" in next(x for _, r, x in ev if r["listing_id"] == "kijiji:5") and "fair" not in next(x for _, r, x in ev if r["listing_id"] == "kijiji:6")
