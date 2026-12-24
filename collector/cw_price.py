"""The fair price: what a car like this one usually asks, and the 0-10 score that comes from it.

Part of car_collector.py (see cw_alerts.py on how the files share state). Each model (automatics apart) is fitted on its
own ads, those for sale and those that left in the last 90 days, each car once:

    log price = level + km + year (curved for models sold over 12 years or more) + convertible + version
                + the state's price level (Brazil) + how the car is sold (as-is, auction history...)

A model with few ads leans on what the others show for km, year and convertible; a version with few ads leans on its
model's average. Odd ads (typos, wrecks) weigh next to nothing. Measured on cars hidden from the fit, 24 Dec 2026, the
same cars for both: it typically misses by 9.6% in Canada (10.8% before) and 10.0% in Brazil (11.4%), on commuters by
12.5% (14.6%) and 3.6% (4.0%)."""
from __future__ import annotations

import datetime as dt
import functools
import math
import re

import car_collector as cc

SIG = 0.18              # how far apart alike cars ask in a typical model (log price): a model with few ads leans on this
SD_KM, SD_YEAR, SD_CONV, SD_CURVE, SD_VER = 0.012, 0.03, 0.2, 0.3, 0.25     # how much models and versions differ from each other
POOLED = {"km": -0.02, "year": 0.04, "conv": 0.05}                           # where the models' own slopes start from
LEAN = 8.0              # a model's spread leans on SIG as if it had this many more ads
CURVE_SPAN, CURVE_ADS = 12, 8
GONE_DAYS, GONE_WEIGHT = 90, 0.8
# Not a price for a car like the others: left out of the fit (some are still priced, with their own discount)
NOT_ALIKE = re.compile(r"Rebuilt|Salvage|Mileage looks wrong|Engine trouble|Down payment|Price hidden|Theft|Failed insp|Goes to auction")
NO_VERDICT = re.compile(r"Mileage looks wrong|Down payment|Price hidden|Goes to auction")
# What sellers knock off for how a car is sold, as a log price: where it starts from, before the day's ads are counted
CONDITION = {"Rebuilt title": -0.28, "Salvage title": -0.40, "Engine trouble": -0.80, "Needs work": -0.22, "Failed inspection": -0.15, "Theft record": -0.12,
             "Sold as-is": -0.08, "Accident mentioned": -0.05, "Needs a trade-in": -0.06, "Old ad": -0.05, "Rust": -0.05, "Safety extra": -0.03,
             "Collector plate": 0.20}      # Brazil's "placa preta", for certified originals: 40 of 170 classics, asking about 25% more (24 Dec 2026)
K_COND = 6.0            # ... which counts as this many ads


class Fit(tuple):
    """One model's price: (level at year 2000, per 10,000 km, per year, ads, convertible, curve, the curve's year, spread)."""


def _inverse(A):
    n = len(A)
    M = [list(map(float, row)) + [1.0 if i == j else 0.0 for j in range(n)] for i, row in enumerate(A)]
    for c in range(n):
        p = max(range(c, n), key=lambda r: abs(M[r][c]))
        if abs(M[p][c]) < 1e-12:
            continue
        M[c], M[p] = M[p], M[c]
        pv = M[c][c]
        M[c] = [v / pv for v in M[c]]
        for r in range(n):
            f = M[r][c]
            if r != c and f:
                M[r] = [a - f * b for a, b in zip(M[r], M[c])]
    return [row[n:] for row in M]


def med(v):
    v = sorted(v)
    m = len(v)
    return None if not m else v[m // 2] if m % 2 else (v[m // 2 - 1] + v[m // 2]) / 2


def clamp(x, lo, hi):
    return max(lo, min(hi, x))


def _flags(r):
    return [f for f in (r.get("red_flags") or "").split("; ") if f]


def reasons(r):
    """What moves this car's price besides its model, year, km and version."""
    return [f for f in _flags(r) + (r.get("green_flags") or "").split("; ") if f in CONDITION]


def fair_rows(rows, today=None):
    """The ads a fair price is worked out from: for sale, or gone in the last 90 days; a car on two sites, or posted
    again, counts once (its live ad first, then the latest)."""
    today = today or dt.date.today()
    cap = cc.MAX_PRICE.get(cc.COUNTRY["country"], 10 ** 7)
    out, seen = [], {}
    ok = [r for r in rows if r["status"] == "active" or r["status"] == "gone" and cc.d(r["last_seen"]) and (today - cc.d(r["last_seen"])).days <= GONE_DAYS]
    for r in sorted(ok, key=lambda r: (r["status"] == "active", r.get("last_seen") or ""), reverse=True):
        try:
            price, km = int(r["price"]), int(float(r["km"]))
            float(r["year"])
        except (TypeError, ValueError):
            continue
        if not (cc.MIN_PRICE <= price <= cap) or not km or misnamed(r):
            continue
        same = seen.setdefault((mkey(r), r["year"], km), [])
        if any(abs(price - p) <= 0.1 * max(price, p) for p in same):
            continue
        same.append(price)
        out.append(r)
    return out


def _fit_model(rs, offs, pooled):
    """One model's ridge regression, repeated with the odd ads weighing less. rs: its ads. -> (Fit, versions, misses, spread)."""
    years = [float(r["year"]) for r in rs]
    y0 = med(years)
    curve = max(years) - min(years) >= CURVE_SPAN and len(rs) >= CURVE_ADS
    vers = sorted({version_of(r) for r in rs} - {None})
    at = {v: 5 + i for i, v in enumerate(vers)}
    p = 5 + len(vers)
    prior = [0.0, pooled["km"], pooled["year"], pooled["conv"], 0.0] + [0.0] * len(vers)
    pen = [1e-6, (SIG / SD_KM) ** 2, (SIG / SD_YEAR) ** 2, (SIG / SD_CONV) ** 2, (SIG / SD_CURVE) ** 2 if curve else 1e9] + [(SIG / SD_VER) ** 2] * len(vers)
    X, y, w0 = [], [], []
    for r, off in zip(rs, offs):
        yr = float(r["year"]) - y0
        x = [(0, 1.0), (1, float(r["km"]) / 1e4), (2, yr)]
        if r["body"] == "conv":
            x.append((3, 1.0))
        if curve:
            x.append((4, (yr / 10) ** 2))
        if version_of(r) in at:
            x.append((at[version_of(r)], 1.0))
        X.append(x)
        y.append(math.log(float(r["price"])) - off)
        w0.append(1.0 if r["status"] == "active" else GONE_WEIGHT)
    w, s, n, last = w0, SIG, len(rs), None
    for _ in range(8):
        A = [[0.0] * p for _ in range(p)]
        b = [pen[i] * prior[i] for i in range(p)]
        for i in range(p):
            A[i][i] = pen[i]
        for x, yy, ww in zip(X, y, w):
            for i, vi in x:
                b[i] += ww * vi * yy
                for j, vj in x:
                    A[i][j] += ww * vi * vj
        inv = _inverse(A)
        beta = [sum(row[k] * b[k] for k in range(p)) for row in inv]
        res = [yy - sum(beta[i] * v for i, v in x) for x, yy in zip(X, y)]
        if n >= 6:
            s = math.sqrt((n * max(0.05, 1.4826 * med([abs(e) for e in res])) ** 2 + LEAN * SIG ** 2) / (n + LEAN))
        w = [ww * (max(0.02, (1 - (e / (3 * s)) ** 2) ** 2) if abs(e) < 3 * s else 0.02) for ww, e in zip(w0, res)]
        if last and max(abs(a - b2) for a, b2 in zip(beta, last)) < 2e-4:
            break
        last = beta
    miss = []                                            # each ad against the fit without it (leave one out)
    for x, e, ww in zip(X, res, w):
        h = ww * sum(vi * vj * inv[i][j] for i, vi in x for j, vj in x)
        miss.append(e / max(0.15, 1 - h))
    spread = SIG if n < 6 else math.sqrt((n * max(0.03, 1.4826 * med([abs(e) for e in miss])) ** 2 + LEAN * SIG ** 2) / (n + LEAN))
    count = {v: 0 for v in vers}
    for r in rs:
        if version_of(r):
            count[version_of(r)] += 1
    fit = Fit((beta[0] - beta[2] * (y0 - 2000), beta[1], beta[2], n, beta[3], beta[4] if curve else 0.0, y0, spread))
    return fit, {v: (beta[at[v]], count[v]) for v in vers}, miss


FIT_ERR = {}           # the last fit's leave-one-out accuracy: {"families": {model key: median miss}}
VADJ = {}              # (model key, version) -> log price level against the model's own
VERSIONS = {}          # export: {model key: {version: [level, ads]}}
COND = {}              # flag -> its discount today (log price)
AREAS = {}             # state and region levels, towns table (Brazil)


def fit_prices(rows):
    """-> {model key: Fit}. Fills FIT_ERR, VADJ, VERSIONS, COND and AREAS. rows: what fair_rows() picked."""
    global AREAS
    alike, flagged, by = [], [], {}
    for r in rows:
        if r["price"] and r["year"] and r["km"]:
            (flagged if NOT_ALIKE.search(r.get("red_flags") or "") else alike).append(r)
    for r in alike:
        by.setdefault(mkey(r), []).append(r)
    cc.load_geo()
    pooled, states = dict(POOLED), {}                    # states: {kind: {state: level}}, commuters apart from the others
    kinds = {}
    for r in alike:
        if area_of(r):
            kinds.setdefault(kind_of(r), []).append(r)
    COND.clear()
    COND.update(CONDITION)
    model, vers, misses = {}, {}, {}
    for turn in range(4):
        for k, rs in by.items():
            here = states.get(kind_of(rs[0]), {})
            offs = [here.get(area_of(r), 0.0) + condition_of(r) for r in rs]
            model[k], vers[k], misses[k] = _fit_model(rs, offs, pooled)
        VADJ.clear()
        VADJ.update({(k, v): lv for k, vs in vers.items() for v, (lv, n) in vs.items()})
        if turn == 3:
            break
        big = [(min(m[3], 60), m, len({r["body"] == "conv" for r in by[k]}) == 2) for k, m in model.items() if m[3] >= 8]
        if big:
            tot = sum(n for n, _, _ in big)
            pooled["km"], pooled["year"] = sum(n * m[1] for n, m, _ in big) / tot, sum(n * m[2] for n, m, _ in big) / tot
            both = [(n, m[4]) for n, m, two in big if two]
            if both:
                pooled["conv"] = sum(n * c for n, c in both) / sum(n for n, _ in both)
        for kind, rs in kinds.items():
            states[kind] = area_levels([(area_of(r), clamp(_gap(model, r, state=False), -AREA_CLIP, AREA_CLIP)) for r in rs])[0]
        AREAS = {kind: {"uf": {uf: [v, 0] for uf, v in lv.items()}} for kind, lv in states.items()}
        gaps = {}
        for r in alike + flagged:
            here = reasons(r)
            g = _gap(model, r, cond=False) if len(here) == 1 else None      # one reason at a time
            if g is not None:
                gaps.setdefault(here[0], []).append(g)
        for f, start in CONDITION.items():
            v = gaps.get(f, [])
            COND[f] = (min if start < 0 else max)(0.0, (K_COND * start + len(v) * (med(v) or 0.0)) / (K_COND + len(v)))
    VERSIONS.clear()
    VERSIONS.update({k: {v: [round(lv, 4), n] for v, (lv, n) in vs.items()} for k, vs in vers.items() if len(vs) >= 2 and sum(n for _, n in vs.values()) >= 4})
    FIT_ERR.clear()
    FIT_ERR.update(families={k: med([abs(math.exp(e) - 1) for e in v]) for k, v in misses.items() if len(v) >= 3})
    AREAS = {}
    for kind, rs in kinds.items():
        g = [(r, clamp(_gap(model, r, state=False), -AREA_CLIP, AREA_CLIP)) for r in rs if r["status"] == "active"]
        lv, reg, n_st, n_rg = area_levels([(area_of(r), e) for r, e in g], normalize=False)
        towns = {}
        for r, e in g:
            geo = cc.geo_row(r)
            if geo:
                s = towns.setdefault(geo, [0, 0.0])
                s[0] += 1
                s[1] += e
        AREAS[kind] = {"k": K_AREA, "uf": {uf: [round(v, 4), n_st[uf]] for uf, v in lv.items()}, "reg": {k: [round(v, 4), n_rg[k]] for k, v in reg.items()},
                 "region_of": region_of(), "towns": [[la, lo, n, round(s, 3)] for (la, lo), (n, s) in sorted(towns.items())]}
    cc.AREAS = AREAS
    return model


def condition_of(r):
    """What the way this car is sold does to its price (log): the strongest reasons against it, not a pile of them."""
    v = sorted(COND.get(f, 0.0) for f in reasons(r))
    return max(-1.2, sum(x / 2 ** i for i, x in enumerate(v) if x < 0)) + sum(x for x in v if x > 0) if v else 0.0


def log_fair_base(model, r):
    """Log of the model's fair price for this year, km and body, before version, state and condition; or None."""
    m = model.get(mkey(r))
    try:
        km, year = float(r["km"]), float(r["year"])
    except (TypeError, ValueError):
        return None
    if not m or not km:
        return None
    return m[0] + m[1] * km / 1e4 + m[2] * (year - 2000) + m[4] * (r["body"] == "conv") + m[5] * ((year - m[6]) / 10) ** 2


def log_fair(model, b_conv, r):
    """Log of the national fair price: with the version's level and how the car is sold, or None. (b_conv: each model has
    its own now; the argument stays for the callers.)"""
    b = log_fair_base(model, r)
    return None if b is None else b + VADJ.get((mkey(r), version_of(r)), 0.0) + condition_of(r)


def _gap(model, r, state=True, cond=True):
    """How far this ad asks from its fair price (log)."""
    b = log_fair(model, 0.0, r)
    if b is None:
        return None
    return math.log(float(r["price"])) - b - (state_level(r) if state else 0.0) + (0.0 if cond else condition_of(r))


def spread_of(model, r):
    m = model.get(mkey(r))
    return m[7] if m else SIG


def mkey(r):
    """Fair-price group: automatics are priced against automatics only."""
    return r["family"] + ("|auto" if r.get("trans") == "a" else "")


def version_of(r):
    v = (r.get("trim") or "").strip().upper()
    return v or None


# --------------------------------------------------------------------------------------------
# Regional price levels: how far each state's or province's asking prices sit from the national fair price, for the
# same model, km and year (24 Dec 2026: Quebec 7% under, British Columbia 7% over). The app uses them for a local fair
# price around a chosen town.
# --------------------------------------------------------------------------------------------
REGIONS = {"BR": {"N": "AC AM AP PA RO RR TO", "NE": "AL BA CE MA PB PE PI RN SE", "CO": "DF GO MS MT", "SE": "ES MG RJ SP", "S": "PR RS SC"},
           "CA": {"W": "BC AB YT NT NU", "P": "SK MB", "ON": "ON", "QC": "QC", "AT": "NB NS PE NL"}}
REGIONS = {c: {uf: g for g, s in rs.items() for uf in s.split()} for c, rs in REGIONS.items()}
K_AREA = 10.0          # a place with few cars leans on the wider area as if it had this many cars at its level
AREA_CLIP = 0.25       # one car moves a price level by at most 25% (typos, odd ads)


def kind_of(r):
    """A commuter Civic asks 16% less in Quebec than in Ontario, an M3 4% less: each kind has its own price levels."""
    return "daily" if r["family"] in cc.DAILY else "fun"


def state_level(r):
    """The level (log) of the state or province the car is in, against the national fair price."""
    return AREAS.get(kind_of(r), {}).get("uf", {}).get(area_of(r), [0.0])[0]


def region_of():
    return REGIONS[cc.COUNTRY["country"]]


@functools.lru_cache(maxsize=8192)
def _area(country, place):
    uf = place.rpartition(",")[2].strip().upper()
    if uf in REGIONS[country]:
        return uf
    return cc.province_of(place) if country == "CA" else None       # "City of Toronto, Toronto (GTA)"


def area_of(r):
    return _area(cc.COUNTRY["country"], r.get("place") or "")


def area_levels(gaps, normalize=True):
    """gaps: [(state, log gap)]. Region level = sum / (n + K): few cars -> near 0 (national).
    State level shrinks the same way toward its region. normalize: the median well-measured state = 0."""
    st, rg, regions = {}, {}, region_of()
    for uf, e in gaps:
        for d, k in ((st, uf), (rg, regions[uf])):
            s = d.setdefault(k, [0.0, 0])
            s[0] += e
            s[1] += 1
    reg = {g: rg.get(g, [0.0, 0])[0] / (rg.get(g, [0.0, 0])[1] + K_AREA) for g in sorted(set(regions.values()))}
    lv = {uf: (st.get(uf, [0.0, 0])[0] + K_AREA * reg[regions[uf]]) / (st.get(uf, [0.0, 0])[1] + K_AREA)
          for uf in regions}
    off = 0.0
    if normalize and cc.COUNTRY["country"] == "CA":      # five provinces hold nearly every ad: the average ad is at 0
        off = sum(lv[uf] * n for uf, (_, n) in st.items()) / max(1, sum(n for _, n in st.values()))
    elif normalize:
        off = med([lv[uf] for uf in lv if st.get(uf, [0, 0])[1] >= 10]) or 0.0
    return ({uf: v - off for uf, v in lv.items()}, {g: v - off for g, v in reg.items()},
            {uf: st.get(uf, [0, 0])[1] for uf in lv}, {g: rg.get(g, [0, 0])[1] for g in reg})


# --------------------------------------------------------------------------------------------
# The score
# --------------------------------------------------------------------------------------------
GEARBOX_LABEL = {"m": "\u2714 Manual", "c": "\u26A0 Conflict", "u": "? Unconfirmed", "a": "Automatic"}


def deal_cuts(spread):
    """What counts as good, great and too good to be true, as a share under the fair price. It follows how far apart alike
    cars of that model ask: 8% under is a lot for a GR86 (they all ask about the same) and nothing for a Chevette."""
    good, great = clamp(0.5 * spread, 0.03, 0.08), clamp(1.25 * spread, 0.08, 0.20)
    return {"good": round(good, 3), "great": round(great, 3), "sus": round(max(great + 0.07, clamp(2.2 * spread, 0.15, 0.35)), 3)}


def point_size(spread):
    """Share under the fair price that is worth one point."""
    return max(0.03, round(2 * spread / 5, 3))


def price_part(vs, cuts):
    """A price far under the market earns nothing: too good to be true."""
    s = cuts["sus"]
    return vs if vs < s else max(0.0, s - (vs - s) * 3)


def score_rows(active, model=None):
    """Fair price, % under it, confidence and the 0-10 score, per listing id; and what the app needs to do the same maths."""
    model = fit_prices(active) if model is None else model
    out = {}
    for r in active:
        o = {"fair": None, "vs_fair": None, "conf": None, "score": None}
        red, green, value = _flags(r), [f for f in (r.get("green_flags") or "").split("; ") if f], 0.0
        lf, m = log_fair(model, 0.0, r), model.get(mkey(r))
        if lf is not None and r["price"]:
            fair = round(math.exp(lf), -2)
            o["conf"] = round(m[3] / (m[3] + 5), 2)
            if fair:
                vs = 1 - (cash_price(r) or float(r["price"])) / fair
                o.update(fair=int(fair), vs_fair=round(vs, 4))
                if abs(condition_of(r)) > 0.005:
                    o["cond"] = round(math.exp(condition_of(r)) - 1, 3)
                cuts = deal_cuts(m[7])
                if not NO_VERDICT.search(r.get("red_flags") or ""):
                    value = price_part(vs, cuts) / point_size(m[7]) * o["conf"]
                if misnamed(r) or vs >= cuts["great"] and unconfirmed(r):     # dealers pick the wrong version: it is priced like the ordinary one
                    o["doubt"], red, value = True, red + ["Version unconfirmed"], min(value, value / 2)
                elif vs >= cuts["great"] and value > 0 and days_up(r) > STALE_DAYS:        # a bargain nobody took in half a year: something is wrong with it
                    value /= 2
        pts = (cc.SCORE["base"] + value + cc.SCORE["gearbox"].get(GEARBOX_LABEL.get(r["trans"], ""), 0.0)
               + sum(cc.SCORE["red"].get(f, 0.0) for f in red) + min(cc.SCORE["green_cap"], sum(cc.SCORE["green"].get(f, 0.0) for f in green)))
        o["score"] = round(clamp(pts, 0.0, 10.0), 1)
        o["sr"] = round(pts, 3)                          # before the 0-10 limits: the app moves it for a local price
        out[r["listing_id"]] = o
    err = FIT_ERR.get("families", {})
    typical = med([m[7] for k, m in model.items() if not k.endswith("|auto") and m[3] >= 6]) or SIG
    r3 = lambda x: None if x is None else round(x, 3)
    return out, {"sd": round(typical, 3), "pct_per_point": point_size(typical), "deal": deal_cuts(typical), "versions": VERSIONS,
                 "cond": {f: round(math.exp(v) - 1, 3) for f, v in COND.items() if abs(v) > 0.005},
                 "families": {k: {"n": m[3], "pp": point_size(m[7]), "deal": list(deal_cuts(m[7]).values()), **({"err": round(err[k], 3)} if k in err else {})}
                              for k, m in model.items()},
                 # the typical model's miss: median over manual models (automatics apart, as the app shows them)
                 "err": r3(med([e for k, e in err.items() if not k.endswith("|auto")])), "err_auto": r3(med([e for k, e in err.items() if k.endswith("|auto")]))}


STALE_DAYS = 180


def days_up(r):
    start = cc.d(r.get("listed")) or cc.d(r.get("first_seen"))
    return (dt.date.today() - start).days if start else 0


def unconfirmed(r):
    """The site's list says T-Jet, the seller's text doesn't. Asked only of cars priced like the ordinary version."""
    rx = cc.CONFIRM.get(r["family"])
    return bool(rx) and not re.search(rx, cc.plain(cc.seller_text(r.get("desc"))))


def misnamed(r):
    """Unconfirmed, and far under FIPE for that version, where the ordinary ones cost nearly as much ('doubt_under' in the
    config): R$ 114 to 122 thousand for a 2020 Civic Si coupe is what the EXL sedans ask."""
    share = cc.DOUBT_UNDER.get(r["family"])
    fipe = cc.fipe_of(r)[0] if share and str(r["price"]).isdigit() else None
    return bool(fipe) and int(r["price"]) < share * fipe and unconfirmed(r)


def deal_of(vs, spread):
    c = deal_cuts(spread)
    return ("sus" if vs >= c["sus"] else "great" if vs >= c["great"] else "good" if vs >= c["good"] else "fair" if vs > -c["good"]
            else "high" if vs > -c["great"] else "over")


def label_of(model, r):
    """(label, share under the national fair price) of one ad; (None, 0.0) when there is no telling."""
    lf = log_fair(model, 0.0, r) if model else None
    if lf is None or NO_VERDICT.search(r.get("red_flags") or ""):
        return None, 0.0
    vs = 1 - (cash_price(r) or float(r["price"])) / math.exp(lf)
    return deal_of(vs, spread_of(model, r)), vs


PACE_DAYS, PACE_ADS = 14, 25


def pace(rows, model, same, today):
    """How soon ads leave the market, by the label their first price had: {label: share gone within two weeks}. Only ads
    CarWatch saw go up, and only cars that were not simply posted again."""
    start, n = {}, {}
    for r in rows:
        if r["first_seen"] and r["status"] != "skip":
            start[r["source"]] = min(start.get(r["source"], "9999"), r["first_seen"])
    for r in rows:
        if r["status"] not in ("active", "gone") or not cc.d(r["first_seen"]) or r["first_seen"] <= start.get(r["source"], "") or not cc.went_up(r) or NOT_ALIKE.search(r.get("red_flags") or ""):
            continue
        left = r["status"] == "gone"
        if left and cc.still_for_sale(r, same) or cc.older_ads(r, same):
            continue
        up = ((cc.d(r["last_seen"]) if left else today) - cc.d(r["first_seen"])).days
        if up < PACE_DAYS and not left:
            continue                                     # not watched long enough to tell
        lf = log_fair(model, 0.0, r)
        first = (cc.hist_points(r.get("price_hist")) or [(0, int(r["price"] or 0))])[0][1]
        if lf is None or not first:
            continue
        s = n.setdefault(deal_of(1 - first / math.exp(lf + state_level(r)), spread_of(model, r)), [0, 0])
        s[0] += 1
        s[1] += left and up <= PACE_DAYS
    return {k: round(e / t, 2) for k, (t, e) in n.items() if t >= PACE_ADS}


def cash_price(r):
    """The price without the dealer's financing, when the ad shows the financed one and states both."""
    m = re.search(r'"cash":(\d+)', r.get("facts") or "")
    return int(m.group(1)) if m and int(m.group(1)) else None


def model_export(m):
    """A Fit for the app: level, km, year, ads, convertible, curve, the curve's year."""
    return [round(m[0], 5), round(m[1], 5), round(m[2], 5), m[3], round(m[4], 4), round(m[5], 4), m[6]]


__all__ = ["CONDITION", "FIT_ERR", "GEARBOX_LABEL", "VADJ", "VERSIONS", "area_of", "cash_price", "condition_of", "deal_cuts", "fair_rows", "fit_prices", "label_of", "log_fair", "misnamed",
           "log_fair_base", "mkey", "model_export", "pace", "score_rows", "spread_of", "state_level", "version_of"]
