"""Small copies of Mobiauto's photos for the published app (tools/copy_photos.py), without the network."""
import json
import os
import sys

from conftest import ROOT

sys.path.insert(0, os.path.join(ROOT, "tools"))
import copy_photos as cp  # noqa: E402

URL = "https://image1.mobiauto.com.br/images/api/images/v1.0/{}/transform/fl_progressive,f_webp,q_70,w_1080"


def site_with(tmp_path, cars, more):
    os.makedirs(tmp_path / "data")
    names = [{"name": "FB Civic", "family": "FB", "daily": True}, {"name": "GR WRX", "family": "WRX_GR"}]
    (tmp_path / "data" / "cars_br.json").write_text(json.dumps({"names": names, "names_all": names, "cars": cars}), encoding="utf-8")
    (tmp_path / "data" / "cars_br_photos.json").write_text(json.dumps(more), encoding="utf-8")
    return str(tmp_path)


def read(site, name):
    with open(os.path.join(site, "data", name), encoding="utf-8") as f:
        return json.load(f)


CARS = [{"id": "mobiauto:1", "family": "WRX_GR", "photos": [URL.format(11)]}, {"id": "mobiauto:2", "family": "FB", "photos": [URL.format(21)]},
        {"id": "napista:3", "family": "FB", "photos": ["https://img.napista.com.br/x.jpg"]}, {"id": "mobiauto:4", "family": "WRX_GR", "photos": [URL.format(41)]}, {"id": "x:5", "family": "FB", "photos": []}]
MORE = {"mobiauto:1": URL + " 12 13", "mobiauto:2": URL + " 22", "napista:3": "https://img.napista.com.br/{}.jpg y z"}


def test_copies(tmp_path, monkeypatch):
    """Every photo of a rare car, the first of a commuter; other sites' photos and the cars that failed stay as they were."""
    monkeypatch.setattr(cp, "AT_ONCE", 1)                                     # one at a time, so the order shows
    asked = []
    site = site_with(tmp_path, CARS, MORE)
    os.makedirs(tmp_path / "photos")
    (tmp_path / "photos" / "99.webp").write_bytes(b"a sold car's")
    (tmp_path / "photos" / "21.webp").write_bytes(b"kept from yesterday")
    cp.build(site, lambda n: asked.append(n) or (None if n in ("13", "41") else b"photo " + n.encode()))
    assert asked == ["11", "41", "12", "13"]                                  # the cars' first photos first, none twice, 22 not at all
    cars, more = read(site, "cars_br.json")["cars"], read(site, "cars_br_photos.json")
    assert [c["photos"] for c in cars] == [["photos/11.webp"], ["photos/21.webp"], ["https://img.napista.com.br/x.jpg"], [URL.format(41)], []]
    assert more == {"mobiauto:1": "photos/{}.webp 12", "mobiauto:2": URL + " 22", "napista:3": MORE["napista:3"]}
    assert sorted(os.listdir(tmp_path / "photos")) == ["11.webp", "12.webp", "21.webp"]


def test_a_server_mobiauto_refuses(tmp_path):
    """Twenty refusals in a row end it, and the lists are the same as before."""
    asked = []
    cars = [{"id": f"mobiauto:{i}", "family": "FB", "photos": [URL.format(1000 + i)]} for i in range(200)]
    site = site_with(tmp_path, cars, {})
    cp.build(site, lambda n: asked.append(n))
    assert len(asked) <= 60 and read(site, "cars_br.json")["cars"] == cars


def test_the_collector_packs_what_it_unpacks():
    from conftest import load
    cc = load("br")
    photos = [URL.format(n) for n in (667451069, 667451315, 667446818)]
    assert cp.unpack(cc.pack_photos(photos)) == photos[1:] and cp.unpack("1") == [] and cp.unpack(None) == []
