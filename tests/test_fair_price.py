"""Fair-price accuracy, leave one out: each car against the median of the other cars of its family."""
from conftest import load


def car(i, fam, price, km=100000, year=2005):
    return {"listing_id": f"x:{i}", "family": fam, "price": str(price), "km": str(km), "year": str(year), "body": "coupe",
            "trans": "m", "red_flags": "", "place": "", "trim": "", "note": "", "name": fam}


def test_med_without():
    cc = load("ca")
    s = [1, 2, 3, 4, 10]
    assert [cc._med_without(s, k) for k in range(5)] == [3.5, 3.5, 3, 2.5, 2.5]


def test_leave_one_out_errors():
    cc = load("ca")
    same = [car(i, "S2K_AP2", 30000) for i in range(6)]                      # identical cars: no miss
    spread = [car(10 + i, "Z350", p) for i, p in enumerate([10000, 12000, 15000, 18000, 20000, 30000])]
    few = [car(20 + i, "RX8", 9000 + 1000 * i) for i in range(2)]             # too few to measure
    cc.fit_fair_price(same + spread + few)
    fam = cc.FIT_ERR["families"]
    assert fam["S2K_AP2"] < 1e-9
    assert 0.1 < fam["Z350"] < 0.5
    assert "RX8" not in fam


def test_exported(tmp_path):
    cc = load("ca")
    cars = [car(i, "S2K_AP2", 30000 + 500 * i) for i in range(8)] + [car(10 + i, "Z350", 15000 + 900 * i) for i in range(8)]
    _, info = cc.score_rows(cars)
    assert set(info["families"]) == {"S2K_AP2", "Z350"}
    assert all(0 <= v["err"] < 1 for v in info["families"].values())
    assert info["err"] is not None and info["err_auto"] is None


def test_sold_text_dropped_after_14_days():
    import datetime as dt
    cc = load("ca")
    today = dt.date(2026, 12, 21)
    rows = [{"status": "gone", "desc": "text", "last_seen": "2026-12-06"},       # 15 days: dropped
            {"status": "gone", "desc": "text", "last_seen": "2026-12-08"},       # 13 days: kept
            {"status": "active", "desc": "text", "last_seen": "2026-11-01"}]
    assert cc.drop_sold_text(rows, today) == 1
    assert [r["desc"] for r in rows] == ["", "text", "text"]
