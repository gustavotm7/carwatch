"""The sites read alongside the older ones (cw_sites.py) and Webmotors' index (cw_index.py), on answers built the way
each site builds them (24 Dec 2026)."""
import datetime as dt
import gzip
import json

import pytest

from conftest import load

TODAY = dt.date.today().isoformat()


class Resp:
    def __init__(self, text="", js=None, content=b"", status=200, url=""):
        self.text, self._js, self.content, self.status_code, self.url = text, js, content, status, url

    def json(self):
        if self._js is None:
            raise ValueError("not JSON")
        return self._js


class Web:
    """A session answering by address: {part of the address: Resp, or a function of (address, posted JSON)}."""

    def __init__(self, pages):
        self.pages, self.headers, self.asked = pages, {}, []

    def get(self, url, json=None, **kw):
        self.asked.append((url, json))
        for part, r in self.pages.items():
            if part in url:
                r = r(url, json) if callable(r) else r
                r.url = r.url or url
                return r
        return Resp(status=404, url=url)

    post = get


@pytest.fixture
def net(monkeypatch):
    """Points the collector at a Web and skips its pauses. -> a function: net(country, pages) -> (cc, web)"""
    def start(country, pages):
        cc = load(country)
        web = Web(pages)
        monkeypatch.setattr(cc.requests, "Session", lambda: web)
        monkeypatch.setattr(cc.time, "sleep", lambda s: None)
        monkeypatch.setattr(cc, "DEADLINE", [0.0])
        for d in (cc.SEARCH_SEEN, cc.AUTO_FOUND, cc.SEARCH_LISTED, cc.REFUSED):
            d.clear()
        return cc, web
    return start


def nuxt(obj):
    """A page of SoCarrao: its data as one flat list whose items point at each other."""
    flat = []

    def put(v):
        i = len(flat)
        flat.append(None)
        flat[i] = {k: put(x) for k, x in v.items()} if isinstance(v, dict) else [put(x) for x in v] if isinstance(v, list) else v
        return i
    put({"data": obj, "state": {}})
    flat = [["Reactive", 1]] + [_shift(v) for v in flat]
    return f'<script type="application/json" id="__NUXT_DATA__">{json.dumps(flat)}</script>'


def _shift(v):
    return {k: x + 1 for k, x in v.items()} if isinstance(v, dict) else [x + 1 for x in v] if isinstance(v, list) else v


def soc_ad(i, model, version, year, km, price, gear="Mecânico", brand="Chevrolet", city="Curitiba"):
    return {"id": i, "brand": {"name": brand}, "model": {"name": model}, "version": {"name": version}, "modelYear": year, "km": km,
            "priceInfo": {"price": price, "priceType": "NORMAL"}, "transmission": {"name": gear}, "bodywork": {"name": "Sedã"},
            "location": {"city": {"name": city}, "state": {"uf": "PR"}},
            "vehicleImages": [f"https://www.socarrao.com.br/sc-vehicle-images-prod/{i}/{n}.jpeg" for n in (1, 2)]}


def test_socarrao_search(net):
    ads = [soc_ad(4729299 + n, "Opala", "Diplomata SE 4.1/2.5", 1990, 60123 + n, 80000) for n in range(3)]
    link = lambda a: f'<a href="/pr/curitiba/opala/azul/{a["id"]}">x</a>'

    def page(url, js):
        part = ads[2:] if "pagina=2" in url else ads[:2]
        return Resp("".join(map(link, part)) + nuxt({"a": {"fairs": []}, "b": {"total": 3, "results": part}}))
    cc, web = net("br", {"socarrao": page})
    got = cc.READERS["socarrao"](cc.Site("socarrao"), "https://www.socarrao.com.br/chevrolet/opala")
    assert [g["key"] for g in got] == ["4729299", "4729300", "4729301"] and len(web.asked) == 2
    a = got[0]
    assert a["url"] == "https://www.socarrao.com.br/pr/curitiba/opala/azul/4729299"
    assert (a["title"], a["year"], a["km"], a["price"], a["place"]) == ("1990 Chevrolet Opala Diplomata SE 4.1/2.5", 1990, 60123, 80000, "Curitiba, PR")
    assert len(a["photos"]) == 2 and a["photo"] == a["photos"][0]


def test_chavesnamao_search(net):
    def answer(url, js):
        page = js["params"]["arguments"]["page"]
        return Resp(js={"result": {"content": [{"type": "text", "text": json.dumps({"pagination": {"page": page, "totalPages": 2}, "results": [
            {"id": str(9298696 + page), "title": "Raridade!!", "url": f"https://www.chavesnamao.com.br/carro/pr-curitiba/x/id-{9298696 + page}/", "brand": "CHEVROLET",
             "model": "OPALA", "version": "2.5 COMODORO SL/E 8V 4P", "year": 1989, "kmDriven": 61520, "priceBRL": 58900, "transmission": "Mecânico",
             "location": {"city": "Curitiba", "state": "PR"}, "imageUrl": "6609/9298696/chevrolet-opala-c060d956.jpg"}]})}]}})
    cc, web = net("br", {"/api/mcp": answer})
    got = cc.READERS["chavesnamao"](cc.Site("chavesnamao"), "https://www.chavesnamao.com.br/api/mcp?brand=Chevrolet&model=208&maxYear=1992")
    assert web.asked[0][0] == "https://www.chavesnamao.com.br/api/mcp"
    assert web.asked[0][1]["params"]["arguments"]["filters"] == {"brand": "Chevrolet", "model": "208", "maxYear": 1992}     # a 208 is a name, not a number
    assert len(got) == 2 and got[0]["title"] == "1989 Chevrolet Opala 2.5 Comodoro SL/E 8V 4P"
    assert (got[0]["price"], got[0]["km"], got[0]["gear"], got[0]["place"]) == (58900, 61520, "Manual", "Curitiba, PR")      # "Mecânico" is their word for it
    assert got[0]["photo"].startswith("https://www.chavesnamao.com.br/imn/") and got[0]["one_photo"]


def cl_item(n, price, spot, title, slug, km=None):
    return [n, 1000 + n, 145, price, spot, "x", [13, f"code{n}"], [4, "3:00C0C_7H4IlJ91mTb_0os0t2", "3:00G0G_cWqNI5CPDtd_0tN0t2"], [6, slug],
            *([[9, km]] if km else []), [10, f"${price}"], title]


def test_craigslist_search(net):
    data = {"decode": {"locations": [0, [16, "vancouver"], [40, "buffalo"], [471, "abbotsford", "fvl"]], "minPostingId": 8000000000, "minPostedDate": 1797177823,
                       "locationDescriptions": [0, "langley bc", "delta/surrey/langley"]},
            "location": {"city": "vancouver, BC", "region": "BC"}, "totalResultCount": 4,
            "items": [cl_item(1, 32000, "1:1~49.1~-122.6", "2001 Honda S2000 - Rebuilt Title", "langley-2001-honda-s2000", 98000),
                      cl_item(2, 9000, "3:2~49.1~-122.6", "Honda S2000 hardtop + car", "surrey-2004-honda-s2000", 150000),     # the year is only in the address
                      cl_item(3, 9000, "2:1~42.8~-78.8", "2002 Honda S2000", "west-falls-2002-honda-s2000", 90000),            # Buffalo, US
                      cl_item(4, 500, "1~49.1~-122.6", "Honda parts", "langley-honda-parts")]}
    cc, web = net("ca", {"sapi.craigslist.org": Resp(js={"data": data})})
    got = cc.READERS["craigslist"](cc.Site("craigslist"), "https://vancouver.craigslist.org/search/cta?auto_transmission=1#16")
    assert "batch=16-0-360" in web.asked[0][0] and "auto_transmission=1" in web.asked[0][0]
    assert [(g["key"], g["year"], g["place"]) for g in got] == [("8000000001", 2001, "Langley, BC"), ("8000000002", 2004, "Vancouver, BC")]
    assert got[0]["url"] == "https://www.craigslist.org/view/d/langley-2001-honda-s2000/code1" and got[0]["km"] == 98000
    assert got[0]["photo"] == "https://images.craigslist.org/00C0C_7H4IlJ91mTb_0os0t2_600x450.jpg"


USA = "https://www.usadosbr.com/carros-e-utilitarios/"


def test_usadosbr_lists(net):
    """Only tracked cars are kept, by their address alone; the commuters are left to the other sites."""
    urls = [USA + "volkswagen/gol/2-0-gti/1994-azul-campinas-sao-paulo", USA + "honda/civic/1-8-lxl/2012-prata-natal-rn-3",
            USA + "fiat/argo/1-0-drive/2022-branco-natal-rn", USA + "audi/tt/1-8-turbo-s-tronic/2003-prata-natal-rn"]
    cc, _ = net("br", {"sitemap-anuncios.xml": Resp("<loc>https://images.usadosbr.com/media/xml/sitemap-anuncios-1.xml</loc>"),
                       "sitemap-anuncios-1": Resp("".join(f"<url> <loc><![CDATA[{u}]]></loc> </url>" for u in urls))})
    got = cc.READERS["usadosbr"](cc.Site("usadosbr"), "https://images.usadosbr.com/media/xml/sitemap-anuncios.xml")
    assert [g["key"] for g in got] == ["volkswagen/gol/2-0-gti/1994-azul-campinas-sao-paulo"] and got[0]["address_only"]


def usa_page(**kw):
    v = {"status": "active", "km": 98000, "value": 145000, "yearMod": 1974, "shifter": {"name": "Manual"}, "style": {"name": "Coupé"}, "comments": "Motor V8 302 original, nunca bateu.",
         "version": {"name": "5.0 GT", "model": {"name": "Maverick", "brand": {"name": "Ford"}}}, "images": [{"name": "/media/gallery/a.webp"}, {"name": "/media/gallery/b.webp"}],
         "advertiser": {"cellphone": "(67) 90000-0000", "city": {"name": "Campo Grande", "state": {"abbrev": "MS"}}}, **kw}
    d = json.dumps({"props": {"pageProps": {"details": {"vehicle": v}}}}, separators=(",", ":"))
    return f'<title>Carro Ford Maverick 5.0 GT 1974 - 2426617 - Campo Grande - MS</title><script id="__NEXT_DATA__">{d}</script>https://images.usadosbr.com'


def test_ad_pages(net):
    cc, _ = net("br", {})
    i = cc.parse_listing(usa_page())
    assert (i["title"], i["price"], i["km"], i["year"], i["place"]) == ("1974 Ford Maverick 5.0 GT", 145000, 98000, 1974, "Campo Grande, MS")
    assert i["images"] == ["https://images.usadosbr.com/media/gallery/a.webp", "https://images.usadosbr.com/media/gallery/b.webp"] and "90000" not in i["desc"]
    v = {"modelYear": 1990, "brandName": "Chevrolet", "modelName": "Opala", "versionName": "Diplomata", "price": {"amount": 80000}, "mileage": 60123, "gear": "Mecânico",
         "bodyType": "Sedã", "cityName": "Curitiba", "uf": "PR", "description": "Placa preta, segundo dono.", "createdAt": "2026-11-11 10:39:08", "photos": ["https://x/1.jpeg"]}
    i = cc.parse_listing(nuxt({"a": {"status": "ACTIVE", "vehicle": v}}))
    assert (i["status"], i["price"], i["listed"], i["desc"]) == ("ACTIVE", 80000, "2026-11-11", "Placa preta, segundo dono.")
    cnm = '''<script type="application/ld+json">{"@type": ["Product", "Car"], "name": "CHEVROLET OPALA", "description": "Encontre no Chaves na Mão CHEVROLET OPALA ano 1989 por R$ 58.900.",
      "image": "https://www.chavesnamao.com.br/imn/0640x0400/N/veiculos/6609/9298696/opala-c060.jpg", "vehicleModelDate": 1989, "offers": {"@type": "Offer", "price": "58900", "priceCurrency": "BRL"}}</script>
      <script type="application/ld+json">{"datePublished": "2026-11-30T17:16:49.000Z", "url": "https://www.chavesnamao.com.br/carro/pr-curitiba/x/id-9298696/"}</script>
      <img src="/imn/0128x0096/A/40/veiculos/6609/9298696/opala-0fe6.jpg"><img src="/imn/0128x0096/A/40/veiculos/7/1111/outro.jpg">'''
    text = '<h2 id="vehicle-description-9298696">Sobre</h2><div class="a"><div class="b">Carro de leilão,<br/>documento em dia.</div></div>'
    i = cc.parse_listing(cnm + text + '<meta property="og:image" content="https://www.chavesnamao.com.br/imn/1200x0630/A/60/veiculos/6609/9298696/opala-c060.jpg">')
    assert i["image"] == i["images"][0]                                                               # not the cropped preview, which would show twice
    assert (i["desc"], i["listed"], i["price"]) == ("Carro de leilão, documento em dia.", "2026-11-30", 58900)
    assert [p.rsplit("/", 1)[1] for p in i["images"]] == ["opala-c060.jpg", "opala-0fe6.jpg"]             # its own photos, the main one first
    assert cc.parse_listing(cnm)["desc"] == ""                                                       # the site's sentence is not the seller's
    cl = '''<script type="application/ld+json">{"@type": "Product", "name": "2001 Honda S2000", "offers": {"@type": "Offer", "priceCurrency": "CAD", "price": "32000.00",
      "availableAtOrFrom": {"address": {"addressLocality": "Langley Township Southwest", "addressRegion": "BC"}}},
      "image": ["https://images.craigslist.org/a_600x450.jpg"]}</script><div class="attr auto_miles"> <span class="labl">odometer:</span> <span class="valu">98,000</span></div>
      <div class="attr auto_title_status"> <span class="labl">title status:</span> <span class="valu"> <a href="x">rebuilt</a> </span></div>
      <section id="postingbody"><div class="print-information"><div class="q"></div> </div>AP1, new clutch.<br></section> posted: <time class="date" datetime="2026-11-09T15:43:03-0700">'''
    i = cc.parse_listing(cl)
    assert (i["km"], i["price"], i["listed"], i["desc"]) == (98000, 32000, "2026-11-09", "Title status: rebuilt title. AP1, new clutch.")
    assert "Rebuilt title" in cc.flags_of(i["desc"])[0] and i["place"] == "Langley, BC"
    assert cc.parse_listing(cl.replace("Langley Township Southwest", "North Vancouver"))["place"] == "North Vancouver, BC"


def row(cc, **kw):
    return {**{c: "" for c in cc.COLS}, "status": "active", "price": "80000", "km": "60123", "trans": "m", "place": "Curitiba, PR", "first_seen": "2026-12-01", "last_seen": TODAY, **kw}


def test_removed_ads(net):
    """How each site says an ad is gone: another page, a 'not found' page, a status."""
    cc, _ = net("br", {"usadosbr.com/carros-e": Resp("x", url="https://www.usadosbr.com/carros/br/ford/maverick/s/versao-5-0-gt"),
                       "chavesnamao": Resp("<title>Página não encontrada | Chaves na Mão</title><h1>Página não encontrada</h1>"),
                       "socarrao": Resp(nuxt({"a": {"status": "INACTIVE", "vehicle": None}}))})
    s = cc.requests.Session()
    for src, key, url in (("usadosbr", "ford/maverick/5-0-gt/1974-azul-x-3", USA + "ford/maverick/5-0-gt/1974-azul-x-3"),
                          ("chavesnamao", "9298696", "https://www.chavesnamao.com.br/carro/x/id-9298696/"),
                          ("socarrao", "4729299", "https://www.socarrao.com.br/pr/curitiba/opala/azul/4729299")):
        assert cc.check_listing(s, row(cc, listing_id=f"{src}:{key}", source=src, url=url))[0] == "gone", src


def test_a_run_with_the_new_sites(net, monkeypatch, tmp_path):
    """Search data confirms known ads and leads for new ones, whose page adds the text; a commuter is left out, an
    automatic is only kept where the car allows it, and a site that refuses is left alone without stopping the others."""
    ads = [soc_ad(1111, "Opala", "Diplomata 4.1", 1990, 60123, 80000), soc_ad(2222, "Opala", "Comodoro 4.1", 1988, 90321, 70000),
           soc_ad(3333, "Civic", "LXS 1.8", 2012, 90321, 60000, brand="Honda"), soc_ad(4444, "Opala", "Diplomata 4.1", 1991, 50321, 75000, gear="Automático"),
           soc_ad(5555, "Cooper", "S 1.6", 2012, 80321, 90000, gear="Automático", brand="MINI")]
    v = {"modelYear": 1988, "brandName": "Chevrolet", "modelName": "Opala", "description": "Carro com passagem por leilão, documento em dia.", "price": {"amount": 1}, "mileage": 5}
    cc, web = net("br", {"/opala/azul/": lambda u, j: Resp(nuxt({"a": {"status": "ACTIVE", "vehicle": v}})), "/api/mcp": Resp(status=403),
                         "socarrao.com.br/chevrolet": Resp("".join(f'<a href="/pr/curitiba/opala/azul/{a["id"]}">' for a in ads) + nuxt({"b": {"total": 5, "results": ads}}))})
    monkeypatch.setattr(cc, "DATA_DIR", str(tmp_path))
    monkeypatch.setattr(cc, "SIDE_SEARCHES", [("chavesnamao", "https://www.chavesnamao.com.br/api/mcp?brand=A"), ("chavesnamao", "https://www.chavesnamao.com.br/api/mcp?brand=B"),
                                              ("socarrao", "https://www.socarrao.com.br/chevrolet/opala"), ("socarrao", "https://www.socarrao.com.br/bmw/m3")])
    old = row(cc, listing_id="socarrao:1111", source="socarrao", family="OPALA", year="1990", price="85000", url="https://www.socarrao.com.br/pr/curitiba/opala/azul/1111")
    stats, found = {"searches": [], "checked": 0, "failed": 0, "price_changes": 0, "gone": 0, "back": 0}, {}
    cc.take_sites(cc.read_sites(), {"socarrao:1111"}, found, stats)
    assert dict((b.rsplit("/", 1)[1], n) for _, b, n in stats["searches"]) == {"mcp?brand=A": "HTTP 403", "opala": 5, "m3": "not read (HTTP 404)"}   # one refusal, one request
    assert cc.REFUSED == {"chavesnamao.com.br": 1}
    assert list(found) == ["socarrao:2222"] and list(cc.AUTO_FOUND) == ["socarrao:5555"]
    cc.refresh_existing(cc.requests.Session(), [old], TODAY, stats)
    assert (old["price"], old["prev_price"], old["verified"]) == ("80000", "85000", TODAY) and stats["checked"] == 0             # not opened
    new = {r["listing_id"]: r for r in cc.discover_new(cc.requests.Session(), [old], TODAY, stats, 10, found)}
    r = new["socarrao:2222"]
    assert (r["family"], r["price"], r["km"], r["trans"], r["place"]) == ("OPALA", "70000", "90321", "m", "Curitiba, PR")        # from the search data, not the page
    assert "leilão" in r["desc"] and r["red_flags"] and new["socarrao:5555"]["trans"] == "a"


def test_the_town_comes_from_the_search_data(net):
    """A Chaves na Mao page also states the site's own address (Curitiba)."""
    page = '<script type="application/ld+json">{"address": {"addressLocality": "Curitiba", "addressRegion": "PR"}}</script><a href="https://www.chavesnamao.com.br/carro/x/id-1/">'
    cc, _ = net("br", {"chavesnamao.com.br/carro": Resp(page)})
    url = "https://www.chavesnamao.com.br/carro/mg-juiz-de-fora/chevette/id-1/"
    cc.SEARCH_SEEN["chavesnamao:1"] = {**cc.ad("1", url, 1980, "1980 Chevrolet Chevette 1.4 8V 2P", gear="Manual", price=44900, km=81000, place="Juiz de Fora, MG"), "source": "chavesnamao"}
    r = cc.discover_new(cc.requests.Session(), [], TODAY, {}, 5, {"chavesnamao:1": ("chavesnamao", url, 0)})[0]
    assert (r["family"], r["place"], r["trans"], r["status"]) == ("CHEVETTE", "Juiz de Fora, MG", "m", "active")


def test_same_car_on_three_sites():
    """One entry with every ad under it; Mobiauto's photos (blank in Canada) give way to another site's."""
    cc = load("br")
    base = {"family": "OPALA", "year": 1990, "trans": "m", "km": 60123, "geo": None, "place": "Curitiba, PR", "listed": None, "first_seen": "2026-12-01", "days": 1, "days_src": "x", "desc": ""}
    car = lambda s, price, **kw: {**base, "id": f"{s}:1", "source": s, "url": s, "price": price, "photos": [f"https://{s}/1.jpg"], "_more": f"{s}-more", **kw}
    got = cc.merge_same_car([car("napista", 81000), car("mobiauto", 80000), car("socarrao", 82000), car("socarrao", 82000, id="socarrao:2", km=99999), car("usadosbr", 81500, place="Recife, PE")])
    assert [c["id"] for c in got] == ["mobiauto:1", "socarrao:2", "usadosbr:1"]
    assert [a["id"] for a in got[0]["also"]] == ["napista:1", "socarrao:1"]
    assert got[0]["photos"] == ["https://napista/1.jpg"] and got[0]["_more"] == "napista-more"
    # the same price and the same exact km are the same car, whatever each site calls the town; a round km is not enough
    assert len(cc.merge_same_car([car("napista", 80000), car("usadosbr", 80000, place="Pinhais, PR")])) == 1
    assert len(cc.merge_same_car([car("napista", 80000, km=60000), car("usadosbr", 80000, km=60000, place="Recife, PE")])) == 2
    text = "Opala Diplomata 1990 com placa preta e direcao hidraulica, segundo dono"
    assert len(cc.merge_same_car([car("napista", 80000, km=60000, desc=text), car("usadosbr", 80000, km=60000, place="Recife, PE", desc=text)])) == 1
    # one site, one car, posted twice in the same town
    twice = [{**car("napista", 38500, km=104000), "id": f"napista:{n}"} for n in range(3)] + [{**car("napista", 38500, km=104000, place="Recife, PE"), "id": "napista:9"}]
    assert [c["id"] for c in cc.drop_reposts(twice)] == ["napista:0", "napista:9"]
    assert len(cc.merge_same_car([car("napista", 64900, km=60000, desc=text), car("usadosbr", 54900, km=60000, desc=text)])) == 1      # one car, two prices
    assert len(cc.merge_same_car([car("napista", 64900, km=60000, desc=text), car("usadosbr", 54900, km=60000, desc="Outro carro, de outro dono, com teto solar e bancos de couro")])) == 2
    alone = cc.merge_same_car([car("mobiauto", 80000)])[0]
    assert alone["photos"] == ["https://mobiauto/1.jpg"] and "also" not in alone


def test_first_day_of_a_site_is_not_news():
    cc = load("br")
    ads = [row(cc, listing_id="napista:1", source="napista", family="OPALA", name="Opala", year="1990"),
           row(cc, listing_id="napista:2", source="napista", family="OPALA", name="Opala", year="1988", km="70123", first_seen=TODAY),
           *[row(cc, listing_id=f"socarrao:{n}", source="socarrao", family="OPALA", name="Opala", year="1985", km=str(80123 + n), first_seen=TODAY) for n in range(12)]]
    assert [r["listing_id"] for _, r, _ in cc.alert_events(ads, TODAY)] == ["napista:2"]


def test_a_search_added_today_is_not_news():
    """30 Dec 2026: Kijiji's first search for the WRX brought 65 at once. Only the ads dated these days are news, and a rare car's first."""
    cc = load("ca")
    ad = lambda n, fam, name, src="kijiji", first=TODAY, listed="": row(cc, listing_id=f"{src}:{n}", source=src, family=fam, name=name, year="2018", km=str(60000 + 7 * n), price="21000", first_seen=first, listed=listed, status="active", trans="m", place=f"T{n}")
    ago = lambda n: (dt.date.fromisoformat(TODAY) - dt.timedelta(days=n)).isoformat()
    ads = [ad(1, "WRX_VA", "VA WRX", first=ago(9)), *[ad(n, "WRX_VA", "VA WRX") for n in range(10, 30)], ad(40, "WRX_VA", "VA WRX", listed=ago(1)), ad(41, "WRX_VA", "VA WRX", listed=ago(6)), ad(42, "WRX_VA", "VA WRX", listed=ago(1) + "~"),
           ad(50, "E30M3", "E30 M3"),                                                                       # one, with no date: a find
           *[ad(n, "S550", "S550 Mustang GT", first=ago(9)) for n in range(60, 70)], *[ad(n, "S550", "S550 Mustang GT") for n in range(70, 74)]]      # an ordinary day
    assert sorted(r["listing_id"] for _, r, _ in cc.alert_events(ads, TODAY)) == ["kijiji:40", "kijiji:50", "kijiji:70", "kijiji:71", "kijiji:72", "kijiji:73"]


# ---- Webmotors' index ----
WM = "https://www.webmotors.com.br/comprar/"


def wm_web(ads, extra=""):
    day = (dt.date.today() - dt.timedelta(days=2)).isoformat()
    xml = "".join(f"<url>\n<loc>{WM}{a}</loc>\n<lastmod>{day}</lastmod>\n</url>" for a in ads) + extra
    index = "".join(f"<loc>https://www.webmotors.com.br/sitemap/v2/DA-index-{m}.xml.gz</loc>" for m in ("CHEVROLET", "BYD"))
    return {"sitemaps-DA-index.xml": Resp(index), "DA-index-CHEVROLET": Resp(content=gzip.compress(xml.encode()))}


def opala(n, version="41-diplomata-se-12v-gasolina-4p-manual"):
    return f"chevrolet/opala/{version}/4-portas/1989-1990/{n}"


def test_webmotors_index(net):
    old = f"<url><loc>{WM}{opala(9)}</loc><lastmod>2019-04-20</lastmod></url>"
    cc, web = net("br", wm_web([opala(1), opala(2, "41-diplomata-se-12v-gasolina-4p-automatico"), "chevrolet/omega/20-mpfi-gls-8v-gasolina-4p-manual/4-portas/1994/3",
                                "chevrolet/omega/41-sfi-cd-12v-gasolina-4p-manual/4-portas/1995/4", "chevrolet/onix/10-lt-manual/4-portas/2020/5"], old))
    got = cc.READERS["webmotors"](cc.Site("webmotors"), "https://www.webmotors.com.br/sitemap/v2/sitemaps-DA-index.xml")
    assert [(a["id"], a["family"], a["year"], a["version"], a["trans"]) for a in got] == [
        ("1", "OPALA", 1990, "4.1 Diplomata SE 12V", "m"), ("4", "OMEGA_A", 1995, "4.1 SFI CD 12V", "m")]       # not the automatic, the 2.0, the Onix or the old one
    assert not any("BYD" in u for u, _ in web.asked)                                                       # only the makes on the list are read
    recent = (dt.date.today() - dt.timedelta(days=2)).isoformat()
    assert cc.FILES == {"chevrolet": 6}
    assert cc.UP == {"1": recent, "2": recent, "4": recent, "9": "2019-04-20"}            # to look up a pasted ad: the automatic and the old one count, too
    assert cc.read_address("honda/civic/24-si-16v-gasolina-2p-manual/2-portas/2013-2014/77") == ("honda", "civic", "24-si-16v-gasolina-2p-manual", 2014, "77")
    assert cc.read_address("honda/civic") is None and cc.version_text("14-16v-t-jet-gasolina-4p-manual") == "1.4 16V T-Jet"


def test_webmotors_ads_still_up(net, monkeypatch, tmp_path):
    cc, _ = net("br", {})
    monkeypatch.setattr(cc, "DATA_DIR", str(tmp_path))
    ad = lambda n: {"id": str(n), "family": "OPALA", "name": "Opala", "year": 1990, "version": "4.1 SS", "trans": "m", "path": opala(n), "updated": "2026-12-20"}
    assert cc.export_up(str(tmp_path / "cars_br.json")) is None                                                # nothing read yet
    cc.UP.clear(); cc.UP.update({"31": "2026-12-20", "7": "2026-12-25", "30": "2026-12-20"}); cc.FILES.clear(); cc.FILES.update({"mini": 900, "chevrolet": 40000, "agrale": 50})      # a make since taken off the list doesn't count
    cc.take_index([ad(n) for n in range(30)], {}, "2026-12-26")
    assert (tmp_path / "webmotors_up.json").read_text().splitlines() == ['{"read": "2026-12-26", "files": {"agrale": 50, "chevrolet": 40000, "mini": 900}, "days": {', '"2026-12-20": "30 31",', '"2026-12-25": "7"', "}}"]
    with pytest.raises(ValueError):                                                                        # a reading with half the ads missing isn't believed
        cc.take_index([ad(1)], {}, "2026-12-27")
    for files in ({"mini": 0, "chevrolet": 40000}, {"chevrolet": 40000}):                                    # nor one with a make's file empty or absent: its cars would look sold
        cc.FILES.clear(); cc.FILES.update(files)
        with pytest.raises(ValueError, match="mini fell from 900 ads to 0"):
            cc.take_index([ad(n) for n in range(30)], {}, "2026-12-27")
    assert json.loads((tmp_path / "webmotors_up.json").read_text())["read"] == "2026-12-26"
    cc.check_files("2026-12-30")                                                                             # still so four days later: it is how the site is now
    assert cc.export_up(str(tmp_path / "cars_br.json")) == "cars_br_up.json"
    assert json.loads((tmp_path / "cars_br_up.json").read_text())["read"] == "2026-12-26"


def test_webmotors_day_by_day(net, monkeypatch, tmp_path):
    cc, _ = net("br", {})
    monkeypatch.setattr(cc, "DATA_DIR", str(tmp_path))
    ad = lambda n: {"id": str(n), "family": "OPALA", "name": "Opala", "year": 1990, "version": "4.1 SS", "trans": "m", "path": opala(n), "updated": "2026-12-20"}
    cc.update_index([ad(n) for n in range(30)], "2026-12-24")
    assert {a["first"] for a in cc.load_index()["ads"]} == {""} and cc.index_lines("2026-12-24") == []             # the first reading is not news
    d = cc.update_index([ad(n) for n in range(5, 31)], "2026-12-25")
    assert len(d["ads"]) == 26 and [a["id"] for a in d["ads"] if a["first"]] == ["30"]                          # five sold, one new
    assert cc.index_lines("2026-12-25") == [("carwatch-br-chevrolet-opala", "Novo no Webmotors: 1990 Opala, 4.1 SS (preço no anúncio)")]
    assert cc.index_lines("2026-12-26") == []
    with pytest.raises(ValueError):
        cc.update_index([ad(1)], "2026-12-26")                                                             # most of it missing: the last reading stays
    assert cc.load_index()["read"] == "2026-12-25"
    assert cc.export_index(str(tmp_path / "cars_br.json")) == "cars_br_index.json"
    out = json.loads((tmp_path / "cars_br_index.json").read_text(encoding="utf-8"))
    assert out["base"] == WM and len(out["ads"]) == 26
