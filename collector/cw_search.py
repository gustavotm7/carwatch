"""What the sites' search pages say about each ad, so that most ads need no page of their own.

Autotrader's carry the whole ad, 20 to a page: price, km, year, gearbox, town, the seller's headline and full text, every
photo. Kijiji's, 40 to a page, lack the end of the text and most photos. Both are read to the last page, Autotrader's newest
first and only for the model years on the car list. Until 24 Dec 2026 only the first three pages were read (60 ads), and
Autotrader's own order puts its "top price" ads first: 45 of 722 manual GTIs, and the cheap end of them, which also pulled
the fair prices down. NaPista and Mobiauto have been read this way from the start (br_search_items)."""
import hashlib
import json
import re
from html import unescape

import car_collector as cc

WHOLE = {"autotrader"}                             # the search data is the whole ad: added and re-read without opening it
PAGES = {"autotrader": 60, "kijiji": 8}            # pages read per search at most (they end earlier)
GUESS = "~"                                        # after a listing date worked out from the ads around it


def next_data(html):
    m = re.search(r'(?is)<script[^>]+id=["\']__NEXT_DATA__["\'][^>]*>(.*?)</script>', html or "")
    try:
        return json.loads(m.group(1))["props"]["pageProps"] if m else {}
    except (ValueError, KeyError, TypeError):
        return {}


def ad_text(html):
    """A description's HTML as plain lines."""
    t = re.sub(r"(?i)<br\s*/?>|</li>|</p>|</div>", "\n", str(html or ""))
    return unescape(re.sub(r"<[^>]+>", " ", t)).strip()


def autotrader_items(html):
    """-> (ads, pages the search has) from an Autotrader search page; ([], None) when it carries no data."""
    pp = next_data(html)
    if "listings" not in pp:
        return [], None
    out = []
    for a in pp["listings"] or []:
        v, p, loc = a.get("vehicle") or {}, a.get("price") or {}, a.get("location") or {}
        if not a.get("id") or not str(a.get("url", "")).startswith("https://www.autotrader.ca/offers/"):
            continue
        year = cc.to_int(v.get("modelYear"))
        out.append({"key": str(a["id"]), "url": a["url"].split("?")[0], "year": year,
                    "title": f'{year or ""} {v.get("make") or ""} {v.get("model") or ""}'.strip(),       # as on the ad's own page
                    "body_raw": str(v.get("variant") or ""), "gear": str(v.get("transmission") or ""),
                    "price": cc.to_int(p.get("priceRaw")), "km": cc.to_int(v.get("mileageInKm")),
                    "place": cc._place(re.sub(r",\s*[A-Z]{2}$", "", (loc.get("city") or "").strip()), loc.get("provinceCode")),
                    "geo": point(cc.geo_ca(loc.get("city"), loc.get("provinceCode"), loc.get("zip"))),
                    "photos": [u for u in a.get("images") or [] if isinstance(u, str)], "listed": "",
                    "desc": ad_text(a.get("description")), "finance": bool(p.get("isConditionalPrice")),   # the price needs the dealer's financing
                    "was": cc.to_int(p.get("suggestedRetailPrice")),
                    "seller": "p" if "private" in str((a.get("seller") or {}).get("type")).lower() else "d"})
    return out, cc.to_int(pp.get("numberOfPages")) or 1


def point(at):
    return f"{at[0]:.2f},{at[1]:.2f}" if at else ""


def vin_mark(vin):
    """The same few letters for the same car, from which the VIN can't be read back."""
    vin = re.sub(r"\W", "", str(vin or "")).upper()
    return hashlib.sha256(("carwatch " + vin).encode()).hexdigest()[:10] if len(vin) == 17 else ""


KIJIJI_BODY = {"coup": "Coupe", "conv": "Convertible", "sedan": "Sedan", "hatch": "Hatchback", "htchbk": "Hatchback", "wagon": "Wagon"}


def kijiji_gallery(html, number):
    """Every photo of an ad on its own page: the page's structured data names only the first four."""
    a = (next_data(html).get("__APOLLO_STATE__") or {}).get(f"AutosListing:{number}") or {}
    return kijiji_photos(a)


def kijiji_no_price(html, number):
    """The ad is up, and its seller asks to be contacted instead of naming a price."""
    a = (next_data(html).get("__APOLLO_STATE__") or {}).get(f"AutosListing:{number}") or {}
    return str(a.get("status") or "ACTIVE").upper() == "ACTIVE" and (a.get("price") or {}).get("type") in ("CONTACT", "SWAP_TRADE")


def kijiji_photos(a):
    return [u.split("?")[0] + "?rule=kijijica-960-jpg" for u in a.get("imageUrls") or [] if str(u).startswith("https://media.kijiji.ca/")]      # one size for all


def kijiji_items(html):
    """-> (ads, pages the search has) from a Kijiji search page."""
    st = next_data(html).get("__APOLLO_STATE__") or {}
    if not st:
        return [], None
    out = []
    for k, a in st.items():
        if not k.startswith("AutosListing:") or not str(a.get("url", "")).startswith("https://www.kijiji.ca/v-"):
            continue
        at = {x.get("canonicalName"): (x.get("canonicalValues") or [""])[0] for x in (a.get("attributes") or {}).get("all") or []}
        cents, loc = (a.get("price") or {}).get("amount"), a.get("location") or {}
        town = re.search(rf"([^,\n]+),\s*({cc.PROV})\b", loc.get("address") or "")      # "192 Essa Road, Barrie, ON, L4N 3L1"
        at_ = loc.get("coordinates") or {}
        when = str(a.get("activationDate") or "")[:10]
        out.append({"key": str(a.get("id")), "url": a["url"].split("?")[0], "year": cc.to_int(at.get("caryear")), "title": str(a.get("title") or ""),
                    "body_raw": KIJIJI_BODY.get(at.get("carbodytype"), ""), "gear": {"1": "Manual", "2": "Automatic"}.get(at.get("cartransmission"), ""),
                    "price": round(cents / 100) if isinstance(cents, (int, float)) else None, "km": cc.to_int(at.get("carmileageinkms")),
                    "place": cc._place(town.group(1), town.group(2)) if town else str(loc.get("name") or ""),
                    "geo": point((at_["latitude"], at_["longitude"])) if at_.get("latitude") else "", "vin": vin_mark(at.get("vin")),
                    "photos": kijiji_photos(a), "listed": when if re.match(r"\d{4}-\d\d-\d\d", when) else "", "opening": str(a.get("description") or ""),
                    "seller": {"ownr": "p", "delr": "d"}.get(at.get("forsaleby"), "")})
    page = next((v.get("pagination") or {} for k, v in (st.get("ROOT_QUERY") or {}).items()
                 if k.startswith("searchResultsPageByUrl") and isinstance(v, dict)), {})
    return out, -(-(page.get("totalCount") or 0) // (page.get("limit") or 40)) or 1


ITEMS = {"autotrader": autotrader_items, "kijiji": kijiji_items}


def info_of(it):
    """A search item in the shape parse_listing gives an ad's page."""
    info = {k: it.get(k) for k in ("title", "year", "price", "km", "place", "body_raw", "desc", "images", "finance", "was", "seller", "geo", "vin")}
    info.update(trans_field=it.get("gear") or "", images=it.get("photos") or [], _html=" ".join(it.get("photos") or []))
    return {k: v for k, v in info.items() if v not in (None, "")}


def same_opening(row, it):
    """Kijiji's search page shows the first 200 characters: still those of the text read on the ad's page?"""
    a, b = (re.sub(r"\W+", "", cc.plain(t))[:90] for t in (it.get("opening"), cc.seller_text(row.get("desc"))))
    n = min(len(a), len(b))
    return n >= 40 and a[:n] == b[:n] or n < 40 and not (len(a) >= 40 and not b)      # too short to tell, unless none was kept


def guess_listed(order, dates, today):
    """order: a search's ads, newest first; dates: the listing days known for some of them. The others get the middle
    one of the (up to) three known on each side, marked as a guess until their page is read."""
    known = [(i, dates[lid]) for i, lid in enumerate(order) if dates.get(lid)]
    out = {}
    if len(known) < 3:
        return out
    for i, lid in enumerate(order):
        if dates.get(lid):
            continue
        near = sorted(d for _, d in ([k for k in known if k[0] < i][-3:] + [k for k in known if k[0] > i][:3]))
        out[lid] = min(near[len(near) // 2], today) + GUESS
    return out


MOBI_IMG = "https://image1.mobiauto.com.br/images/api/images/v1.0/{}/transform/fl_progressive,f_webp,q_70,w_1080"


def br_pages(source, html):
    """The pages a Mobiauto search really has, and one more (its order moves between pages): past them it goes on with
    "similar" cars, 385 ads for the 54 manual Civics of 2014. None: until a page brings nothing new."""
    n = cc.to_int((next_data(html).get("deals") or {}).get("numResults")) if source == "mobiauto" else None
    return n // 24 + 2 if n else None


def br_search_items(source, html):
    """Ads in a NaPista / Mobiauto search page (main results only), with what a card needs."""
    pp, out = next_data(html), []
    if source == "napista":
        for o in (pp.get("searchResult") or {}).get("offers") or []:
            loc = o.get("location") or {}
            ph = sorted(o.get("photos") or [], key=lambda x: x.get("order", 0))
            out.append({"key": str(o.get("id")), "title": f'{o.get("modelYear", "")} {o.get("versionName", "")}',
                        "year": cc.to_int(o.get("modelYear")), "gear": str(o.get("versionName") or ""),
                        "price": cc.to_int(o.get("price")), "km": cc.to_int(o.get("mileage")),
                        "place": cc._place(loc.get("city"), loc.get("uf")), "body_raw": str(o.get("versionName") or ""),
                        "photo": ph[0].get("url", "") if ph else "", "photos": [x.get("url", "") for x in ph],
                        "listed": str(o.get("createdDate") or "")[:10] if re.match(r"\d{4}-", str(o.get("createdDate") or "")) else ""})
    else:
        for o in (pp.get("deals") or {}).get("results") or []:
            tr = o.get("trim") or {}
            body = (tr.get("bodystyle") or {}).get("name") or ""
            title = " ".join(str(x) for x in ((tr.get("model") or {}).get("year"), (tr.get("make") or {}).get("name"),
                                                (tr.get("model") or {}).get("name"), tr.get("name"), body) if x)
            loc = (o.get("dealer") or {}).get("location") or o.get("location") or {}
            img = (o.get("images") or [{}])[0].get("imageId")
            ids = [x.get("imageId") for x in o.get("images") or [] if isinstance(x, dict) and x.get("imageId")]
            out.append({"key": str(o.get("id")), "title": title,
                        "year": cc.to_int((tr.get("model") or {}).get("year") or tr.get("productionYear")),
                        "gear": str((tr.get("transmission") or {}).get("name") or ""),
                        "price": cc.to_int(o.get("price")), "km": cc.to_int(o.get("km")),
                        "place": cc._place(loc.get("city"), loc.get("state") or loc.get("uf")), "body_raw": body,
                        "photo": MOBI_IMG.format(img) if img else "", "photos": [MOBI_IMG.format(i) for i in ids],
                        "listed": ""})
    return out


__all__ = ["GUESS", "ITEMS", "MOBI_IMG", "PAGES", "WHOLE", "autotrader_items", "br_pages", "br_search_items", "guess_listed", "info_of", "kijiji_gallery", "kijiji_items", "kijiji_no_price", "same_opening", "vin_mark"]
