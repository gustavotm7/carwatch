"""The sold-ad safety check: a site that answers 404 for every ad must not mark them all sold, while the few
ads a normal day finds gone are still marked."""
from conftest import load
from test_identify import ld_page


def make_rows(cc, source, n):
    rows = []
    for i in range(n):
        lid = f"{source}:{i}"
        url = (f"https://www.autotrader.ca/a/honda/s2000/x/{lid}" if source == "autotrader"
               else f"https://www.kijiji.ca/v-cars/city/2006-honda-s2000/{i}")
        rows.append({**{c: "" for c in cc.COLS}, "listing_id": lid, "source": source, "url": url, "family": "S2K_AP2",
                     "name": "AP2 S2000", "year": "2006", "price": "30000", "km": "120000", "status": "active",
                     "first_seen": "2026-12-01", "last_seen": "2026-12-20", "verified": "2026-12-19"})
    return rows


class Resp:
    def __init__(self, url, code, text=""):
        self.url, self.status_code, self.text = url, code, text


def run_refresh(cc, monkeypatch, rows, gone_ids):
    page = ld_page("2006 Honda S2000", 2006, 120000, 30000, "Manual", "Convertible")

    class S:
        def get(self, url, **kw):
            lid = next(r["listing_id"] for r in rows if r["url"] == url)
            return Resp(url, 404) if lid in gone_ids else Resp(url, 200, page)

    monkeypatch.setattr(cc.time, "sleep", lambda s: None)
    monkeypatch.setattr(cc, "DEADLINE", [0.0])
    cc.SEARCH_SEEN.clear()
    cc.SEARCH_LISTED.clear()
    stats = dict(checked=0, failed=0, gone=0, back=0, price_changes=0)
    cc.refresh_existing(S(), rows, "2026-12-21", stats)
    return stats


def test_every_ad_404_marks_none_sold(monkeypatch):
    cc = load("ca")
    rows = make_rows(cc, "autotrader", 40)
    stats = run_refresh(cc, monkeypatch, rows, {r["listing_id"] for r in rows})
    assert all(r["status"] == "active" for r in rows)
    assert stats["gone"] == 0 and stats["safety"] == [["autotrader", 40, 40]]


def test_one_site_404_does_not_hide_behind_another(monkeypatch):
    """Kijiji answering 404 for all its ads is judged against Kijiji's own ads, not Autotrader's."""
    cc = load("ca")
    at, kj = make_rows(cc, "autotrader", 60), make_rows(cc, "kijiji", 20)
    stats = run_refresh(cc, monkeypatch, at + kj, {r["listing_id"] for r in kj})
    assert all(r["status"] == "active" for r in at + kj)
    assert [s[0] for s in stats["safety"]] == ["kijiji"]


def test_normal_day_marks_the_sold_ones(monkeypatch):
    cc = load("ca")
    rows = make_rows(cc, "autotrader", 40)
    gone = {r["listing_id"] for r in rows[:4]}
    stats = run_refresh(cc, monkeypatch, rows, gone)
    assert {r["listing_id"] for r in rows if r["status"] == "gone"} == gone
    assert stats["gone"] == 4 and "safety" not in stats


def test_catch_up_pass_counts_the_whole_day(monkeypatch):
    """A second, catch-up pass of a few held-back ads is judged against every ad of the site confirmed that day,
    not only its own: 21 Dec 2026, 108 sold NaPista ads out of 188 in the catch-up pass were held back wrongly."""
    cc = load("ca")
    rows = make_rows(cc, "autotrader", 60)
    gone = {r["listing_id"] for r in rows[50:]}
    page = ld_page("2006 Honda S2000", 2006, 120000, 30000, "Manual", "Convertible")

    class S:
        def get(self, url, **kw):
            lid = next(r["listing_id"] for r in rows if r["url"] == url)
            return Resp(url, 404) if lid in gone else Resp(url, 200, page)

    monkeypatch.setattr(cc.time, "sleep", lambda s: None)
    monkeypatch.setattr(cc, "DEADLINE", [0.0])
    cc.SEARCH_SEEN.clear()
    cc.SEARCH_LISTED.clear()
    stats = dict(checked=0, failed=0, gone=0, back=0, price_changes=0)
    cc.refresh_existing(S(), rows[:50], "2026-12-21", stats)          # first pass: 50 confirmed
    cc.refresh_existing(S(), rows[50:], "2026-12-21", stats)          # catch-up pass: 10 ads, all sold
    assert {r["listing_id"] for r in rows if r["status"] == "gone"} == gone
    assert "safety" not in stats
