"""The public version (tools/build_public.py): only sites that gave permission, no sellers' contacts."""
import json
import os
import re
import sys

import pytest

from conftest import ROOT

sys.path.insert(0, os.path.join(ROOT, "tools"))
import build_public as bp  # noqa: E402


@pytest.fixture(scope="module")
def app(tmp_path_factory):
    """As if two sites had said yes."""
    out, was = tmp_path_factory.mktemp("public") / "app", dict(bp.PERMITTED)
    bp.PERMITTED = {"napista": "test", "autotrader": "test"}
    try:
        bp.build(str(out))
    finally:
        bp.PERMITTED = was
    return out


def test_nothing_is_published_without_permission(tmp_path):
    if bp.PERMITTED:
        assert all(len(v) > 10 for v in bp.PERMITTED.values()), "say when and how each site said yes"
        return
    bp.build(str(tmp_path / "app"))
    assert not (tmp_path / "app").exists()


def read(app, name):
    return json.loads((app / "data" / name).read_text(encoding="utf-8"))


def test_only_permitted_sites(app):
    for f in (app / "data").glob("*.json"):
        text = f.read_text(encoding="utf-8").lower()
        assert not any(h in text for h in ("kijiji.ca", "mobiauto.com.br", "craigslist.org", "chavesnamao.com.br", "socarrao.com.br", "usadosbr.com")), f.name
    ca, br = read(app, "cars.json"), read(app, "cars_br.json")
    assert len(ca["cars"]) > 300 and len(br["cars"]) > 300
    assert {c["source"] for c in ca["cars"]} == {"autotrader"} and not ca["comps"]
    assert {c["source"] for c in br["cars"]} == {"napista"}
    assert not br.get("index_file") and not list((app / "data").glob("*_index.json"))              # Webmotors' ads
    for d in (ca, br, read(app, ca["auto_file"]), read(app, br["auto_file"])):
        for k in ("desc_file", "photos_file"):
            assert (app / "data" / d[k]).exists()


def test_pages_are_marked_and_the_owners_are_not(app):
    for page in ("index.html", "privacy.html"):
        html = (app / page).read_text(encoding="utf-8")
        assert 'data-app="public"' in html and "noindex" in html
        with open(os.path.join(ROOT, "site", page), encoding="utf-8") as f:
            assert "data-app" not in f.read()
    assert not list((app / "data").glob("health_*")) and not (app / "app").exists()


def test_no_contacts_left(app):
    for f in (app / "data").glob("*_desc.json"):
        cc = "br" if "cars_br" in f.name else "ca"
        assert not [t for t in json.loads(f.read_text(encoding="utf-8")).values() if bp.PHONE[cc].search(t)], f.name


@pytest.mark.parametrize("cc,text,left", [
    ("br", "WhatsApp (45)98830-1234, ligue", "WhatsApp [contato no anúncio], ligue"),
    ("br", "Tel 11 4513-1234 ou 11 9 8765 4321", "Tel [contato no anúncio] ou [contato no anúncio]"),
    ("br", "R$ 54.900, 82.330 km, 2014/2015, motor 1.8 16v", None),
    ("br", "revisado aos 100000 km em 10/05/2024", None),
    ("ca", "Call 416.407.1234 or joe@example.com", "Call [contact in the ad] or [contact in the ad]"),
    ("ca", "2015 2016 models, 145,700 km, $13,995, VIN 1HGBH41JXMN109186", None),
])
def test_contacts(cc, text, left):
    assert bp.no_contacts(text, cc) == (left or text)


def test_the_publish_step_builds_it():
    with open(os.path.join(ROOT, ".github", "workflows", "update.yml"), encoding="utf-8") as f:
        yml = f.read()
    assert re.search(r"id: public\n\s+continue-on-error: true\n\s+run: .*tools/build_public.py site/app", yml)


def test_privacy_page_says_what_each_version_does(app):
    with open(os.path.join(ROOT, "site", "privacy.html"), encoding="utf-8") as f:
        own = f.read()
    pub = (app / "privacy.html").read_text(encoding="utf-8")
    for was, now in bp.CONTACTS_OUT:
        assert was in own and now not in own
        assert now in pub and was not in pub
