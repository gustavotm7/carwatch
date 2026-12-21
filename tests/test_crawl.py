"""Less wasted crawling: Autotrader searches bounded to their cars' years, and searches that stay empty rest."""
import datetime as dt
import json

from conftest import load


def test_autotrader_years():
    cc = load("ca")
    url = dict((u, cc.page_url(s, u, 0)) for s, u in cc.SEARCHES if s == "autotrader")
    assert url["https://www.autotrader.ca/cars/honda/s2000"].endswith("?fregfrom=1999&fregto=2010")
    # shared by the 1M (2011-2012) and the 135i (2008-2013): one span
    assert url["https://www.autotrader.ca/cars/bmw/1-series/tr_manual"].endswith("?fregfrom=2007&fregto=2014")
    # a search that sets its own years keeps them
    y = "https://www.autotrader.ca/cars/toyota/yaris/tr_automatic?fregfrom=2007&fregto=2019"
    assert url[y] == y
    assert cc.page_url("autotrader", "https://www.autotrader.ca/cars/honda/s2000", 2).endswith("&page=3")
    kj = next(u for s, u in cc.SEARCHES if s == "kijiji")
    assert "fregfrom" not in cc.page_url("kijiji", kj, 0)


class Resp:
    def __init__(self, url, text):
        self.url, self.status_code, self.text = url, 200, text


def run_searches(cc, monkeypatch, tmp_path, day, busy):
    """One search run where only the `busy` addresses list an ad."""
    ad = '<a href="https://www.autotrader.ca/offers/honda-s2000-12345678-1234-1234-1234-123456789abc">x</a>'

    class S:
        def get(self, url, **kw):
            return Resp(url, ad if any(url.startswith(b) for b in busy) else "<html></html>")

    class D(dt.date):
        @classmethod
        def today(cls):
            return day

    monkeypatch.setattr(cc.time, "sleep", lambda s: None)
    monkeypatch.setattr(cc, "DEADLINE", [0.0])
    monkeypatch.setattr(cc, "DATA_DIR", str(tmp_path))
    monkeypatch.setattr(cc.dt, "date", D)
    stats = {"searches": []}
    cc.search_ids(S(), set(), stats)
    return {b: n for _, b, n in stats["searches"]}


def test_search_rest(monkeypatch, tmp_path):
    cc = load("ca")
    at = [(s, u) for s, u in cc.SEARCHES if s == "autotrader"][:3]
    monkeypatch.setattr(cc, "SEARCHES", at)
    busy, quiet = at[0][1], at[1][1]
    day = dt.date(2026, 12, 1)
    for i in range(7):                                    # seven empty runs in a row
        res = run_searches(cc, monkeypatch, tmp_path, day + dt.timedelta(days=i), [busy])
        assert res[quiet] == 0 and res[busy] == 1
    rest = json.loads((tmp_path / "search_rest.json").read_text())
    assert rest[quiet] == {"empty": 7, "read": "2026-12-07"} and busy not in rest
    res = run_searches(cc, monkeypatch, tmp_path, dt.date(2026, 12, 8), [busy])
    assert res[quiet] == "resting"
    res = run_searches(cc, monkeypatch, tmp_path, dt.date(2026, 12, 14), [busy, quiet])     # a week on: read, ads back
    assert res[quiet] == 1
    assert quiet not in json.loads((tmp_path / "search_rest.json").read_text())


def test_broken_site_does_not_rest(monkeypatch, tmp_path):
    """Every search of a site empty (blocked, changed): none of them start resting."""
    cc = load("ca")
    at = [(s, u) for s, u in cc.SEARCHES if s == "autotrader"][:3]
    monkeypatch.setattr(cc, "SEARCHES", at)
    for i in range(8):
        run_searches(cc, monkeypatch, tmp_path, dt.date(2026, 12, 1) + dt.timedelta(days=i), [])
    assert json.loads((tmp_path / "search_rest.json").read_text()) == {}
