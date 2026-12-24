"""Relisted cars: the same car taken down and posted again under another ad.

Part of car_collector.py (see cw_alerts.py on how the files share state). Nothing is stored: the snapshot keeps every
ad as the site showed it, and the match is worked out again on each run."""
from __future__ import annotations

import car_collector as cc

RELIST_GAP = 45                                    # days off the market before it counts as a new sale
RELIST_PRICE = 0.20                                # largest price difference with an exact km (47,658)
RELIST_PRICE_ROUND = 0.02                          # with a round one (110,000), which other cars share


def ad_start(r):
    """The day this ad went up: the site's own date, or the day CarWatch first saw it."""
    return min(x for x in (r.get("listed"), r["first_seen"]) if x)


LATE_FIND = 7


def went_up(r):
    """This ad appeared while CarWatch was watching. One that had been up for more than a week is an older ad found late:
    a search read deeper, a site added to the list."""
    a, b = cc.d(r.get("listed")), cc.d(r["first_seen"])
    return not a or not b or (b - a).days <= LATE_FIND


def counted_since(rows, first_day):
    """The day from which a model's ads can be counted from week to week: the last one that brought in many ads which
    were already up (first_day: {site: the first day it was read})."""
    late, on = {}, {}
    begin = min(r["first_seen"] for r in rows)
    for r in rows:
        if r["first_seen"] > begin and (not went_up(r) or r["first_seen"] == first_day.get(r["source"])):
            late[r["first_seen"]] = late.get(r["first_seen"], 0) + 1
    for day in late:
        on[day] = sum(1 for r in rows if r["first_seen"] <= day and (r["status"] == "active" or r["last_seen"] >= day))
    return max((day for day, n in late.items() if n >= max(5, 0.2 * on[day])), default=begin)


def _town(r):
    p = cc._norm(r["place"])
    return (p if cc.COUNTRY["country"] == "BR" else p.split(",")[0]).strip()


def _same_car(a, b):
    if a["trim"] and b["trim"] and a["trim"] != b["trim"]:
        return False
    pa, pb = int(a["price"]), int(b["price"])
    if abs(pa - pb) > (RELIST_PRICE if int(a["km"]) % 1000 else RELIST_PRICE_ROUND) * max(pa, pb):
        return False
    first, second = sorted((a, b), key=ad_start)
    return first["status"] != "gone" or (cc.d(second["first_seen"]) - cc.d(first["last_seen"])).days <= RELIST_GAP


def same_cars(rows):
    """{listing_id: [the same car's other ads, oldest first]}, only for cars with more than one ad."""
    by = {}
    for r in rows:
        if (r["status"] in ("active", "gone") and str(r["km"]).isdigit() and int(r["km"]) > 1000
                and str(r["price"]).isdigit() and r["place"] and cc.d(r["first_seen"]) and cc.d(r["last_seen"])):
            by.setdefault((r["family"], r["year"], r["trans"], r["km"], _town(r)), []).append(r)
    out = {}
    for ads in by.values():
        if len(ads) < 2:
            continue
        ads.sort(key=lambda r: (ad_start(r), r["listing_id"]))
        for r in ads:
            same = [o for o in ads if o is not r and _same_car(r, o)]
            if same:
                out[r["listing_id"]] = same
    return out


def older_ads(r, same):
    """This car's ads from before this one."""
    me = (ad_start(r), r["listing_id"])
    return [o for o in same.get(r["listing_id"], []) if (ad_start(o), o["listing_id"]) < me]


def still_for_sale(r, same):
    """A 'gone' ad whose car is on sale under another ad, or left later under one: not a sale of its own."""
    return any(o["status"] == "active" or (o["last_seen"], o["listing_id"]) > (r["last_seen"], r["listing_id"])
               for o in same.get(r["listing_id"], []))


def car_start(r, same):
    """The ad that put this car on sale first (this one, if it has no older ad)."""
    return min([r] + older_ads(r, same), key=ad_start)


def car_hist(r, same):
    """This ad's price points, after those of the ads it replaced on the same site."""
    chain = [o for o in older_ads(r, same) if o["source"] == r["source"] and o["status"] == "gone"] + [r]
    pts = []
    for i, o in enumerate(chain):
        until = chain[i + 1]["first_seen"] if i + 1 < len(chain) else "9999"
        for day, price in cc.hist_points(o.get("price_hist")) or [(o["first_seen"], int(o["price"]))]:
            if day < until and (not pts or pts[-1][1] != price):
                pts.append((day, price))
    return pts


__all__ = ["LATE_FIND", "ad_start", "car_hist", "car_start", "counted_since", "older_ads", "same_cars", "still_for_sale", "went_up"]
