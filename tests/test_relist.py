"""A car taken down and posted again is the same car: its first date, price history and 'sold' count follow it."""
import datetime as dt
import json

import pytest

from conftest import load

TODAY = dt.date.today()


def day(n):
    return (TODAY - dt.timedelta(days=n)).isoformat()


@pytest.fixture
def cc():
    return load("br")


def ad(cc, lid, first, last=0, status="active", price=60974, km=47658, listed=None, hist=None, **kw):
    r = {c: "" for c in cc.COLS}
    r.update(listing_id=lid, source="napista", family="YARIS_S", name="Yaris Sedan", year="2019", body="sedan", trans="a",
             trim="XL", place="Nova Iguaçu, RJ", url="https://napista.com.br/" + lid, status=status, price=str(price), km=str(km),
             first_seen=day(first), last_seen=day(last), verified=day(last), listed=day(listed) if listed is not None else "",
             price_hist=hist or f"{day(first)}:{price}")
    r.update(kw)
    return r


def export(cc, rows, tmp_path):
    out = tmp_path / "cars.json"
    cc.export_json(rows, str(out))
    cars = json.loads(out.read_text(encoding="utf-8"))
    auto = json.loads((tmp_path / "cars_auto.json").read_text(encoding="utf-8"))
    return cars, {c["id"]: c for c in auto["cars"]}


def test_first_date_and_price_history_carry_over(cc, tmp_path):
    rows = [ad(cc, "old", 28, 2, "gone", price=63974, listed=73), ad(cc, "new", 1, listed=1)]
    data, cars = export(cc, rows, tmp_path)
    c = cars["new"]
    assert (c["days"], c["days_src"], c["first_seen"]) == (73, "site", day(28))
    assert (c["since"], c["since_on"], c["listed"]) == (day(73), "napista", day(1))
    assert c["hist"] == [[day(28), 63974], [day(1), 60974]]
    assert c["was"] == ["old"] and c["again"] == day(1)
    assert data["gone"] == []                            # it did not sell
    m = data["market"]["YARIS_S|auto"]
    assert m["gone"]["n"] == 0 and sum(w[4] for w in m["weeks"]) == 0 and sum(w[3] for w in m["weeks"]) == 0


def test_posted_again_twice(cc, tmp_path):
    rows = [ad(cc, "a", 60, 40, "gone", price=70000), ad(cc, "b", 38, 20, "gone", price=65000), ad(cc, "c", 18)]
    _, cars = export(cc, rows, tmp_path)
    assert [p for _, p in cars["c"]["hist"]] == [70000, 65000, 60974]
    assert cars["c"]["days"] == 60


def test_a_chain_of_ads_that_ended_counts_as_one_sale(cc, tmp_path):
    data, _ = export(cc, [ad(cc, "a", 60, 40, "gone"), ad(cc, "b", 38, 20, "gone"), ad(cc, "x", 10, km=90001)], tmp_path)
    assert [g["id"] for g in data["gone"]] == ["b"]
    assert data["gone"][0]["days"] == 40                 # from the first ad's first day to the last ad's last day
    assert data["market"]["YARIS_S|auto"]["gone"]["n"] == 1


@pytest.mark.parametrize("other", [
    dict(km=47659), dict(year="2020"), dict(place="Niterói, RJ"), dict(trim="XS"), dict(trans="m"), dict(family="FA5"),
    dict(price=80000),                                   # more than 20% away
    dict(km=0),
])
def test_a_different_car_stays_new(cc, other):
    old = ad(cc, "old", 28, 2, "gone")
    old.update({k: str(v) for k, v in other.items()})
    assert cc.same_cars([old, ad(cc, "new", 1)]) == {}


def test_gone_too_long_or_round_km_with_another_price(cc):
    assert cc.same_cars([ad(cc, "old", 90, 47, "gone"), ad(cc, "new", 1)]) == {}
    old = dict(status="gone", km=110000, price=60000)
    assert cc.same_cars([ad(cc, "old", 28, 2, **old), ad(cc, "new", 1, km=110000, price=57000)]) == {}
    assert "new" in cc.same_cars([ad(cc, "old", 28, 2, **old), ad(cc, "new", 1, km=110000, price=59500)])


def test_another_sites_ad_gives_the_date_but_not_its_price(cc, tmp_path):
    """Dealers ask different prices on different sites: that is not a price cut."""
    rows = [ad(cc, "old", 28, 2, "gone", price=63974, listed=73), ad(cc, "new", 1, source="mobiauto")]
    _, cars = export(cc, rows, tmp_path)
    assert (cars["new"]["days"], cars["new"]["since_on"], cars["new"]["hist"]) == (73, "napista", [[day(1), 60974]])


def test_alerts_call_it_a_price_cut_not_a_new_car(cc):
    today = day(0)
    lines = lambda rows: [line for _, _, line in cc.alert_events(rows, today)]
    new = ad(cc, "new", 0)
    assert lines([new])[0].startswith("Novo")
    assert lines([ad(cc, "old", 28, 1, "gone"), new]) == []                    # same price: nothing to say
    cut = lines([ad(cc, "old", 28, 1, "gone", price=63974), new])
    assert len(cut) == 1 and cut[0].startswith("▼ R$ 3.000")


def test_two_sites_one_reposted(cc, tmp_path):
    """The merged card's lead takes the other site's older start, unless the lead is the older one."""
    rows = [ad(cc, "old", 28, 2, "gone", listed=73), ad(cc, "lead", 30, source="mobiauto", km=47900), ad(cc, "again", 1, listed=1)]
    _, cars = export(cc, rows, tmp_path)
    c = cars["lead"]
    assert list(cars) == ["lead"] and c["also"][0]["id"] == "again" and c["was"] == ["old"]
    assert (c["days"], c["days_src"], c["since"], c["since_on"]) == (73, "site", day(73), "napista")
    assert c["first_seen"] == day(30) and "again" not in c       # the lead itself was never taken down
    rows[0]["listed"] = day(29)
    _, cars = export(cc, rows, tmp_path)
    assert "since" not in cars["lead"] and cars["lead"]["days"] == 30 and cars["lead"]["was"] == ["old"]


def test_two_ads_from_the_same_day_are_not_a_repost(cc, tmp_path):
    _, cars = export(cc, [ad(cc, "a", 28, 2, "gone", listed=40), ad(cc, "b", 20, listed=40)], tmp_path)
    assert "since" not in cars["b"] and cars["b"]["days"] == 40 and cars["b"]["was"] == ["a"]


def test_posted_again_is_said_only_when_known(cc, tmp_path):
    """Up on two sites at once, or already up on the first day of tracking: older elsewhere, not posted again."""
    first_day = ad(cc, "x", 28, km=90001)
    for new in (ad(cc, "new", 28, source="mobiauto"), ad(cc, "new", 20, source="mobiauto")):
        _, cars = export(cc, [first_day, ad(cc, "old", 28, 2, "gone", listed=73), new], tmp_path)
        assert cars["new"]["days"] == 73 and "again" not in cars["new"]
