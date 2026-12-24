"""The car lists themselves: patterns compile, families are unique, every generation is complete and every
search points at a site the collector knows how to read."""
import json
import os
import re
from urllib.parse import urlparse

from conftest import COUNTRIES, ROOT, load

GUIDES = os.path.join(ROOT, "site", "data", "guides.json")
SEARCH_HOSTS = {"autotrader": "www.autotrader.ca", "kijiji": "www.kijiji.ca", "carpages": "www.carpages.ca",
                "napista": "napista.com.br", "mobiauto": "www.mobiauto.com.br", "chavesnamao": "www.chavesnamao.com.br",
                "socarrao": "www.socarrao.com.br"}
SITE_LISTS = {"usadosbr": r"https://images\.usadosbr\.com/\S+\.xml", "webmotors": r"https://www\.webmotors\.com\.br/sitemap/\S+\.xml",
              "craigslist": r"https://[a-z]+\.craigslist\.org/search/cta\?auto_transmission=1#\d+"}
LINK_HOSTS = re.compile(r"(^|\.)(autotrader\.ca|kijiji\.ca|carpages\.ca|facebook\.com|olx\.com\.br|webmotors\.com\.br|"
                        r"mercadolivre\.com\.br|napista\.com\.br|mobiauto\.com\.br|icarros\.com\.br)$")


def config(country):
    with open(COUNTRIES[country]["config"], encoding="utf-8") as f:
        return json.load(f)


def generations(cfg):
    """(model, generation) for every generation and every split-off trim, enabled models only."""
    for m in cfg["models"]:
        if not m.get("enabled", True):
            continue
        for g in m["generations"]:
            yield m, g
            for sp in g.get("split", []):
                yield m, {**{k: v for k, v in g.items() if k != "split"}, **sp}


def patterns(cfg):
    for m in cfg["models"]:
        for k in ("match", "none", "none_body", "none_desc"):
            for rx in m.get(k, []):
                yield f'{m["model"]}.{k}', rx
        for g in m["generations"]:
            for k in ("code", "need"):
                if g.get(k):
                    yield f'{g["family"]}.{k}', g[k]
            for rx, _ in g.get("trims", []):
                yield f'{g["family"]}.trims', rx
            if g.get("fipe"):
                for k in ("match", "auto"):
                    if g["fipe"].get(k):
                        yield f'{g["family"]}.fipe.{k}', g["fipe"][k]
            for sp in g.get("split", []):
                yield f'{sp["family"]}.split', sp["match"]
                for rx, _ in sp.get("trims", []):
                    yield f'{sp["family"]}.trims', rx


def test_patterns_compile(country):
    bad = []
    for where, rx in patterns(config(country)):
        try:
            re.compile(rx)
        except re.error as e:
            bad.append(f"{where}: {rx!r} ({e})")
    assert not bad, bad


def test_families_unique(country):
    """A family is one car. It may span two year ranges (E9X 335i before and after 2011), with one colour."""
    seen = {}
    for m, g in generations(config(country)):
        seen.setdefault(g["family"], []).append((m["model"], g))
    bad = []
    for fam, uses in seen.items():
        if len(uses) == 1:
            continue
        if len({g.get("color") for _, g in uses}) > 1:
            bad.append(f"{fam}: different colours {[g.get('color') for _, g in uses]}")
        ranges = sorted(tuple(g["years"]) for _, g in uses)
        if len(set(ranges)) == 1 and len({m for m, _ in uses}) == 1:
            bad.append(f"{fam}: listed twice for the same years {ranges[0]}")
    assert not bad, bad


def test_generations_complete(country):
    with open(GUIDES, encoding="utf-8") as f:
        guides = json.load(f)["models"]
    bad = []
    for m, g in generations(config(country)):
        fam = g["family"]
        if not re.fullmatch(r"#[0-9A-Fa-f]{6}", g.get("color", "")):
            bad.append(f"{fam}: no colour")
        y = g.get("years")
        if not (isinstance(y, list) and len(y) == 2 and 1950 <= y[0] <= y[1] <= 2030):
            bad.append(f"{fam}: bad years {y}")
        if not (guides.get(fam) or {}).get("items"):
            bad.append(f"{fam}: no buying checklist in guides.json")
    assert not bad, bad


def test_searches_known_sites(country):
    cfg = config(country)
    bad = []
    for m in cfg["models"]:
        for src, urls in (m.get("searches") or {}).items():
            for u in urls:
                if SEARCH_HOSTS.get(src) != urlparse(u).hostname or urlparse(u).scheme != "https":
                    bad.append(f'{m["model"]}: {src} {u}')
        for key in ("links", "links_auto"):
            for site, u in m.get(key, []):
                if not LINK_HOSTS.search(urlparse(u).hostname or "") or urlparse(u).scheme != "https":
                    bad.append(f'{m["model"]}: link {site} {u}')
    assert not bad, bad


def test_config_loads(country):
    cc = load(country)
    assert cc.MODELS and cc.SEARCHES
    assert {s for s, _ in cc.SEARCHES} <= set(cc.LINK_RE)
    assert {s for s, _ in cc.SIDE_SEARCHES} <= set(cc.READERS) & set(cc.SIDE) and len(set(cc.SIDE_SEARCHES)) == len(cc.SIDE_SEARCHES)
    for site, urls in config(country)["sites"].items():
        assert urls and all(re.fullmatch(SITE_LISTS[site], u) for u in urls), site
