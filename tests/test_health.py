"""Each alarm of the health check, on made-up run numbers."""
from conftest import load


def codes(cc, stats, n_active=1000, n_before=1000, hist=None, refused=None, fipe=None):
    cc.REFUSED.clear()
    cc.REFUSED.update(refused or {})
    cc.FIPE_RUN.clear()
    cc.FIPE_RUN.update(fipe or {})
    base = dict(checked=500, failed=0, gone=0, new=5, candidates=10, searches=[])
    return {c for c, _, _ in cc.health_problems({**base, **stats}, n_active, n_before, hist or {})}


def test_quiet_day_is_ok():
    assert codes(load("ca"), {}) == set()


def test_each_alarm():
    cc = load("br")
    assert codes(cc, {"new": 0, "candidates": 25}) == {"no_new"}
    assert codes(cc, {"new": 0, "candidates": 19}) == set()
    assert codes(cc, {"late": 201}) == {"late"}
    assert codes(cc, {}, fipe={"tried": True}) == {"fipe"}
    assert codes(cc, {}, fipe={"tried": True, "answered": 3}) == set()
    assert codes(cc, {"safety": [["mobiauto", 300, 400]], "failed": 300}) == {"safety"}
    assert codes(cc, {"failed": 51}) == {"unreadable"}
    assert codes(cc, {"failed": 50}) == set()
    assert codes(cc, {}, refused={"napista.com.br": 5}) == {"refused"}
    assert codes(cc, {}, refused={"napista.com.br": 4}) == set()
    busy = {"https://x/busca": [30, 28, 31, 29, 30]}
    assert codes(cc, {"searches": [("napista", "https://x/busca", 0)]}, hist=busy) == {"empty_search"}
    assert codes(cc, {"searches": [("mobiauto", "https://x/busca", "ignored by site")]}, hist=busy) == {"empty_search"}
    assert codes(cc, {"searches": [("napista", "https://x/busca", 12)]}, hist=busy) == set()
    assert codes(cc, {"searches": [("napista", "https://x/rare", 0)]}, hist={"https://x/rare": [0, 1, 0, 2]}) == set()
    assert codes(cc, {}, n_active=690, n_before=1000) == {"drop"}
    assert codes(cc, {}, n_active=710, n_before=1000) == set()


def test_search_history_reads_the_log(tmp_path, monkeypatch):
    cc = load("br")
    (tmp_path / "collector_log.txt").write_text(
        "2026-12-19 10:00 active=1 gone=0 {'checked': 1} searches=[('napista', 'https://a', 7), ('napista', 'https://b', 0)]\n"
        "2026-12-20 10:00 active=1 gone=0 {} searches=[]\n"
        "2026-12-20 11:00 active=1 gone=0 {'checked': 1} searches=[('napista', 'https://a', 9)]\n", encoding="utf-8")
    monkeypatch.setattr(cc, "DATA_DIR", str(tmp_path))
    assert cc.search_history() == {"https://a": [7, 9], "https://b": [0]}
