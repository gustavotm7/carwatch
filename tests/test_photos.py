"""Every photo of an ad: read from the page or the search data, stored packed, exported for the card gallery."""
import json

from conftest import load

AT = "0c6eb378-89f4-4ff4-81c4-91e3c7bad91d"
MOBI = "https://image1.mobiauto.com.br/images/api/images/v1.0/{}/transform/fl_progressive,f_webp,q_70,w_1080"


def test_pack_round_trip():
    cc = load("br")
    for photos in ([f"{AT}_{u}" for u in ("059e7bc9-67f5-43a9-81fb-d7bb7e7b3f19", "159e7bc9-67f5-43a9-81fb-d7bb7e7b3f10",
                                          "a1b2c3d4-0000-1111-2222-333344445555.webp")],
                   [MOBI.format(i) for i in (667451069, 667451070, 667451100, 667452000)],
                   ["https://media.kijiji.ca/api/v1/ca-prod-dealer-ads/images/f7/f70f?rule=kijijica-960-jpg",
                    "https://media.kijiji.ca/api/v1/ca-prod-dealer-ads/images/a1/a10f?rule=kijijica-960-jpg"]):
        packed = cc.pack_photos(photos)
        assert cc.unpack_photos(packed) == photos[1:]
        assert len(packed) < sum(map(len, photos[1:])) + len(photos[0])
    assert cc.pack_photos(["only-one"]) == "" and cc.unpack_photos("") == []
    assert len(cc.unpack_photos(cc.pack_photos([MOBI.format(i) for i in range(100, 140)]))) == cc.MAX_PHOTOS - 1


def test_autotrader_page_photos():
    cc = load("ca")
    other = "11111111-2222-3333-4444-555555555555"
    html = "".join(f'<img src="https://prod.pictures.autoscout24.net/listing-images/{lid}_{img}.jpg/1280x960.webp">'
                   for lid, img in ((AT, "059e7bc9-67f5-43a9-81fb-d7bb7e7b3f19"), (other, "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"),
                                    (AT, "159e7bc9-67f5-43a9-81fb-d7bb7e7b3f10"), (AT, "059e7bc9-67f5-43a9-81fb-d7bb7e7b3f19")))
    row = {"source": "autotrader", "listing_id": AT, "url": "x", "photo_id": "", "photo_alt": "", "photo_more": ""}
    ph = cc.page_photos(row, html, {})
    assert ph == [f"{AT}_059e7bc9-67f5-43a9-81fb-d7bb7e7b3f19", f"{AT}_159e7bc9-67f5-43a9-81fb-d7bb7e7b3f10"]   # this ad's, once each


def test_page_and_search_photos_reach_the_row():
    cc = load("br")
    ld = {"@type": "Car", "name": "x", "image": [MOBI.format(1), MOBI.format(2), MOBI.format(3)]}
    info = cc.parse_listing(f'<script type="application/ld+json">{json.dumps(ld)}</script>')
    assert info["images"] == ld["image"]
    row = {**{c: "" for c in cc.COLS}, "source": "mobiauto", "listing_id": "mobiauto:1", "url": "u", "family": "R56_S"}
    cc.apply_page_details(row, {**info, "_html": ""}, "2026-12-21")
    assert row["photo_id"] == MOBI.format(1) and cc.unpack_photos(row["photo_more"]) == [MOBI.format(2), MOBI.format(3)]
    # search data fills an ad that has none yet, and the export packs large addresses for the app
    row2 = {**{c: "" for c in cc.COLS}, "photo_id": MOBI.format(5).replace("w_1080", "w_600")}
    cc.set_photos(row2, [MOBI.format(5), MOBI.format(6)])
    assert cc.unpack_photos(cc.more_photos_big(row2)) == [MOBI.format(6)]      # the first photo is not repeated


def test_old_sold_ads_lose_their_photos():
    import datetime as dt
    cc = load("ca")
    rows = [{"status": "gone", "desc": "", "photo_more": "a{} b c", "last_seen": "2026-12-01"}]
    assert cc.drop_sold_text(rows, dt.date(2026, 12, 21)) == 1 and rows[0]["photo_more"] == ""


def test_read_photos_fills_galleries_once(monkeypatch):
    """Ads confirmed from NaPista / Mobiauto search data, never opened since the gallery came in, are opened once
    for their photos, within the per-run budget; one read on or after the gallery day is not read again."""
    cc = load("br")
    photos = [f"https://storage.napista.com.br/static/photos/a_{i}" for i in range(1, 5)]
    page = json.dumps({"props": {"pageProps": {"offer": {"id": 1, "modelYear": 2012, "versionName": "Cooper S",
                       "price": 70000, "mileage": 90000, "photos": [{"url": u, "order": i} for i, u in enumerate(photos)]}}}})
    html = f'<script id="__NEXT_DATA__" type="application/json">{page}</script>'
    rows = [{**{c: "" for c in cc.COLS}, "listing_id": f"napista:{i}", "source": "napista", "url": f"https://napista.com.br/anuncios/{i}",
             "status": "active", "family": "R56_S", "first_seen": f"2026-12-{10 + i:02d}", "photo_id": photos[0],
             "page_read": "2026-12-21" if i < 3 else "2026-12-22"} for i in range(5)]

    class R:
        def __init__(self, url):
            self.url, self.status_code, self.text = url, 200, html

    class S:
        calls = 0

        def get(self, url, **kw):
            S.calls += 1
            return R(url)

    monkeypatch.setattr(cc.time, "sleep", lambda s: None)
    monkeypatch.setattr(cc, "DEADLINE", [0.0])
    monkeypatch.setattr(cc, "PHOTO_READS", 2)
    assert cc.read_photos(S(), rows, "2026-12-23") == 2 and S.calls == 2
    assert [r["listing_id"] for r in rows if r["photo_more"]] == ["napista:1", "napista:2"]     # newest first, budget 2
    assert cc.unpack_photos(rows[2]["photo_more"]) == photos[1:]
    assert cc.read_photos(S(), rows, "2026-12-24") == 1          # the one left; read ones and new-day reads skipped


def test_kijiji_photos_from_image_objects():
    """Kijiji pages list each photo as a JSON-LD ImageObject: 'contentUrl' is the photo, 'url' the ad itself."""
    cc = load("ca")
    ad = "https://www.kijiji.ca/v-cars-trucks/calgary/2007-bmw-328xi-touring/1745475232"
    imgs = [f"https://media.kijiji.ca/api/v1/ca-prod-fsbo-ads/images/{h}/{h}0f054b-8e8a-49af-8156-ced542cf2c5e" for h in ("f7", "a1", "b2")]
    ld = {"@type": "Car", "name": "2007 BMW 328xi Touring", "image": [{"@type": "ImageObject", "url": ad, "contentUrl": u} for u in imgs]}
    info = cc.parse_listing(f'<script type="application/ld+json">{json.dumps(ld)}</script>')
    row = {"source": "kijiji", "listing_id": "kijiji:1745475232", "url": ad}
    assert cc.page_photos(row, "", info) == [u + "?rule=kijijica-960-jpg" for u in imgs]


def test_one_photo_known_or_not():
    """An ad whose whole set was read and has one photo is marked, so the app shows 1/1; NaPista's search data
    (first photo only) says nothing about the rest, so it leaves the ad unknown (no counter)."""
    cc = load("br")
    page_row = {**{c: "" for c in cc.COLS}, "source": "napista", "photo_id": "https://x/p/a_1"}
    cc.set_photos(page_row, ["https://x/p/a_1"])                               # the ad's page: one photo
    assert page_row["photo_more"] == cc.ONE_PHOTO and cc.more_photos_big(page_row) == cc.ONE_PHOTO
    assert cc.unpack_photos(page_row["photo_more"]) == []
    search_row = {**{c: "" for c in cc.COLS}, "source": "napista", "photo_id": "https://x/p/a_1"}
    cc.set_photos(search_row, ["https://x/p/a_1"], complete=False)            # NaPista search data
    assert search_row["photo_more"] == "" and cc.more_photos_big(search_row) == ""
    # a known single-photo ad is not opened again for its photos
    search_row.update(status="active", page_read="2026-12-23")
    page_row.update(status="active", page_read="2026-12-01")
    assert [r for r in [page_row] if r["source"] in cc.JSON_SEARCH and not r.get("photo_more")] == []
