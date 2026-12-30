"""Phone alerts (ntfy.sh), personal watch lists, and the run's health check with the owner's alarm.

Part of car_collector.py, split out to keep that file readable. It shares the collector's state as
cc.<name>, and car_collector.py star-imports it at its end, so import car_collector, not this file."""
from __future__ import annotations

import datetime as dt
import glob
import json
import os
import re
import time
import unicodedata

import car_collector as cc

# --------------------------------------------------------------------------------------------
# Phone alerts (ntfy.sh): one topic per model, so a phone subscribes only to the cars it starred
# --------------------------------------------------------------------------------------------
NTFY = "https://ntfy.sh/"


def alert_topic(brand, model, daily=False):
    """carwatch-ca-nissan-350z; the app builds the same name for its Subscribe link."""
    s = unicodedata.normalize("NFKD", f"{brand} {model}".lower())
    s = re.sub(r"[^a-z0-9]+", "-", "".join(ch for ch in s if not unicodedata.combining(ch))).strip("-")
    return f'carwatch-{cc.COUNTRY["country"].lower()}-{s}' + ("-daily" if daily else "")


def topic_of_family():
    where = {}
    for m in cc.MODELS:
        brand = m.get("brand") or m["model"]
        for g in m["generations"]:
            where[g["family"]] = alert_topic(brand, m["model"], bool(g.get("daily")))
            for sp in g.get("split", []):
                where[sp["family"]] = alert_topic(brand, m["model"], bool(sp.get("daily", g.get("daily"))))
    return where


def _money_fmt():
    br = cc.COUNTRY["country"] == "BR"
    sym = "R$ " if br else "$"
    return br, sym, (lambda v: sym + (f"{int(v):,}".replace(",", "." if br else ",")))


ALERT_MODEL = {}                                   # today's fair-price fit, once the run has one: the alerts then say how good a price is
DEAL_WORDS = {"great": ("great price", "\u00f3timo pre\u00e7o"), "good": ("good price", "bom pre\u00e7o"), "sus": ("be careful", "cuidado")}


def deal_words(r, br):
    """(where it goes in the message, " (great price, 22% under fair)")."""
    label, vs = cc.label_of(ALERT_MODEL, r)
    if label not in DEAL_WORDS:
        return {"high": 3, "over": 3}.get(label, 2), ""
    return {"great": 0, "good": 1, "sus": 2}[label], f' ({DEAL_WORDS[label][br]}, {round(vs * 100)}% {"abaixo do justo" if br else "under fair"})'


def alert_events(rows, today):
    """[(model topic, row, line)] for today's new ads and price cuts, the best prices first (a great one is often gone in
    two weeks); the same car on two sites counts once, and one taken down and posted again is news only if it got cheaper."""
    where = topic_of_family()
    cap = cc.MAX_PRICE.get(cc.COUNTRY["country"], 10 ** 7)
    br, sym, money = _money_fmt()
    out, seen, same = [], set(), cc.same_cars(rows)
    ads = {}                                             # site, and each car on it -> [its ads, those first seen today]
    for r in rows:
        for k in (r["source"], (r["source"], r["family"])):
            n = ads.setdefault(k, [0, 0])
            n[0] += 1
            n[1] += r["first_seen"] == today

    def old_news(r):                                     # a search added today brings all of a car's ads: only the ones dated these days are news
        n, new = ads[r["source"], r["family"]]
        up = cc.d(r.get("listed")) if not str(r.get("listed") or "").endswith("~") else None
        return new >= 3 and new >= .6 * n and not (up and (cc.d(today) - up).days <= 3)
    for r in rows:
        if ads[r["source"]][0] == ads[r["source"]][1] >= 10:     # the site's first day: every ad would look new
            continue
        if r["status"] != "active" or not r["price"] or int(r["price"]) > cap or r["family"] not in where:
            continue
        dup = (r["family"], r["year"], r["km"], r["price"])      # the same car on two sites: one line
        if dup in seen:
            continue
        pts = cc.car_hist(r, same)
        car = f'{r["year"]} {r["name"]}' + (f', {money(r["km"])[len(sym):]} km' if r["km"] else "") \
              + (" (aut.)" if r["trans"] == "a" else "")
        if r["first_seen"] == today and cc.went_up(r) and not cc.older_ads(r, same) and not old_news(r):
            line = f'{"Novo" if br else "New"}: {car}, {money(r["price"])}' + (f', {r["place"]}' if r["place"] else "")
        elif len(pts) > 1 and pts[-1][0] == today and pts[-1][1] < pts[-2][1]:
            line = f'\u25bc {money(pts[-2][1] - pts[-1][1])}: {car}, {"agora" if br else "now"} {money(pts[-1][1])}'
        else:
            continue
        seen.add(dup)
        rank, words = deal_words(r, br)
        out.append((rank, where[r["family"]], r, line + words))
    return [e[1:] for e in sorted(out, key=lambda e: e[0])]


def ntfy_send(sess, topic, body, title="CarWatch"):
    repo = os.environ.get("GITHUB_REPOSITORY", "")
    app = f'https://{repo.split("/")[0]}.github.io/{repo.split("/")[1]}/' if "/" in repo else ""
    head = {"Title": title, "Tags": "car"} | ({"Click": app} if app else {})
    for attempt in range(3):
        try:
            r = sess.post(NTFY + topic, data=body.encode("utf-8"), headers=head, timeout=20)
            if r.status_code == 429 and attempt < 2:     # ntfy.sh allows bursts of 60, then one every few seconds
                time.sleep(int(r.headers.get("Retry-After", "0") or 0) or 12)
                continue
            ok = r.status_code == 200
        except Exception as e:
            print("   alert failed:", topic, e)
            ok = False
        time.sleep(1.5)
        return ok
    return False


def phone_alerts(sess, rows, today):
    """Today's new ads and price cuts, one message per model topic (at most 6 cars listed)."""
    br = cc.COUNTRY["country"] == "BR"
    events = {}
    for topic, _, line in alert_events(rows, today):
        events.setdefault(topic, []).append(line)
    for topic, line in cc.index_lines(today) if br else []:   # Webmotors' new ads: no price, so after the others
        events.setdefault(topic, []).append(line)
    sent = 0
    for topic, lines in sorted(events.items()):
        if len(lines) > 25:                              # a model's first day of tracking: no flood
            lines = [f'{len(lines)} {"anúncios novos (primeiro dia acompanhando este carro)" if br else "new ads (first day tracking this car)"}']
        body = "\n".join(lines[:6]) + (f'\n+{len(lines) - 6} {"mais" if br else "more"}' if len(lines) > 6 else "")
        sent += ntfy_send(sess, topic, body)
    return sent, len(events)


# Personal alerts: the app writes watches/<country>-<id>-<time>.json (through GitHub's new-file page) with its own
# topic, the garage's models and optional limits; the newest file per id counts.
#   {"id": "k3f9x2", "country": "ca", "topic": "carwatch-ca-me-k3f9x2...", "weekly": true,
#    "models": [{"topic": "carwatch-ca-honda-s2000", "label": "Honda S2000", "max_price": 40000, "max_km": 100000,
#                "min_year": 2004, "auto": false}]}
def load_watches(folder):
    newest = {}
    for path in sorted(glob.glob(os.path.join(folder, "*.json"))):
        try:
            w = json.load(open(path, encoding="utf-8"))
        except (OSError, ValueError) as e:
            print("   watch file not read:", os.path.basename(path), e)
            continue
        if str(w.get("country", "")).upper() != cc.COUNTRY["country"] or not re.fullmatch(r"carwatch-[a-z0-9-]{8,80}", str(w.get("topic", ""))):
            continue
        k = w.get("id") or w["topic"]
        if k not in newest or os.path.basename(path) > newest[k][0]:
            newest[k] = (os.path.basename(path), w)
    return [w for _, w in newest.values()]


def _fits(rule, r):
    def num(k):
        try:
            return float(rule[k]) if rule.get(k) not in (None, "") else None
        except (TypeError, ValueError):
            return None
    price, km, year = int(r["price"]), int(r["km"]) if str(r["km"]).isdigit() else None, int(float(r["year"] or 0))
    if num("max_price") and price > num("max_price"):
        return False
    if num("max_km") and (km is None or km > num("max_km")):
        return False
    if num("min_year") and year < num("min_year"):
        return False
    if num("max_year") and year > num("max_year"):
        return False
    return r["trans"] != "a" or bool(rule.get("auto"))


def watch_alerts(sess, rows, today, watches):
    """One message per personal topic: today's new ads and price cuts within that garage's limits."""
    br = cc.COUNTRY["country"] == "BR"
    ev = alert_events(rows, today)
    sent = 0
    for w in watches:
        rules = {m["topic"]: m for m in w.get("models", []) if m.get("topic")}
        lines = [line for topic, r, line in ev if topic in rules and _fits(rules[topic], r)]
        if not lines:
            continue
        body = "\n".join(lines[:8]) + (f'\n+{len(lines) - 8} {"mais" if br else "more"}' if len(lines) > 8 else "")
        sent += ntfy_send(sess, w["topic"], body, "CarWatch: " + ("seus limites" if br else "your limits"))
    return sent


def weekly_summary(sess, rows, today, watches):
    """Sundays: per watched model, ads now and their median ask against the snapshot a week ago, new and sold."""
    br, sym, money = _money_fmt()
    where = topic_of_family()
    week_ago = (cc.d(today) - dt.timedelta(days=7)).isoformat()
    old_path = os.path.join(cc.DATA_DIR, cc.SNAPSHOT_FMT.format(cc.d(week_ago)))
    old = cc.load_rows(old_path) if os.path.exists(old_path) else []
    cap = cc.MAX_PRICE.get(cc.COUNTRY["country"], 10 ** 7)
    same = cc.same_cars(rows)

    def med(xs):
        xs = sorted(xs)
        return xs[len(xs) // 2] if xs else None
    sent = 0
    for w in watches:
        if not w.get("weekly"):
            continue
        out = []
        for m in w.get("models", []):
            mine = lambda rs, st: [r for r in rs if where.get(r["family"]) == m.get("topic") and r["status"] == st
                                   and r["price"] and int(r["price"]) <= cap and _fits(m, r)]
            now, then = mine(rows, "active"), mine(old, "active")
            new = sum(1 for r in now if r["first_seen"] > week_ago and cc.went_up(r) and not cc.older_ads(r, same))
            sold = sum(1 for r in mine(rows, "gone") if r["last_seen"] >= week_ago and not cc.still_for_sale(r, same))
            a, b = med([int(r["price"]) for r in now]), med([int(r["price"]) for r in then])
            if not now and not sold:
                continue
            sign = "+" if a and b and a >= b else "\u2212"
            ch = f" ({sign}{abs(round(100 * (a / b - 1)))}%)" if a and b and abs(a / b - 1) >= .01 else ""
            out.append(f'{m.get("label") or m["topic"]}: {len(now)} {"à venda" if br else "for sale"}, '
                       + (f'{"mediana" if br else "median"} {money(a)}{ch}, ' if a else "")
                       + f'{new} {"novos" if br else "new"}, {sold} {"vendidos" if br else "sold"}')
        if out:
            sent += ntfy_send(sess, w["topic"], "\n".join(out[:12]), "CarWatch: " + ("sua semana" if br else "your week"))
    return sent


# --------------------------------------------------------------------------------------------
# Health check: after each run, site/data/health_<ca|br>.json (the app shows it under "Last update"), and one
# message to the owner's ntfy topic when something looks wrong
# --------------------------------------------------------------------------------------------
OWNER_TOPIC = "carwatch-owner-uhlmg46hnw"
BUSY_MIN = 5                                       # a search with at least this many ads in most recent runs


def search_history(n=7):
    """The ad counts of each search in the last n runs that visited the sites, from collector_log.txt."""
    import ast
    runs = []
    try:
        with open(os.path.join(cc.DATA_DIR, "collector_log.txt"), encoding="utf-8") as f:
            for line in f:
                i = line.find(" searches=[(")
                if i < 0:
                    continue
                try:
                    runs.append(ast.literal_eval(line[i + len(" searches="):].strip()))
                except (ValueError, SyntaxError):
                    continue
    except OSError:
        return {}
    hist = {}
    for run_ in runs[-n:]:
        for src, base, cnt in run_:
            hist.setdefault(base, []).append(cnt)
    return hist


def health_problems(stats, n_active, n_before, hist):
    """-> [(code, English, Portuguese)] for what looks wrong in a run that visited the sites."""
    out = []
    late = stats.get("late", 0)
    safety = stats.get("safety") or []
    unread = stats.get("failed", 0) - sum(n for _, n, _ in safety)
    if stats.get("new", 0) == 0 and stats.get("candidates", 0) >= 20:
        out.append(("no_new", f"No ads added while {stats['candidates']} unseen ads waited",
                    f"Nenhum anúncio adicionado com {stats['candidates']} novos esperando"))
    if late > 200:
        out.append(("late", f"{late} ads not re-checked (out of time)", f"{late} anúncios não conferidos (sem tempo)"))
    if cc.FIPE_RUN.get("tried") and not cc.FIPE_RUN.get("answered"):
        out.append(("fipe", "FIPE did not answer", "A FIPE não respondeu"))
    for src, n, base in safety:
        out.append(("safety", f"{src}: {n} ads looked sold out of {base}; none marked (blocked or changed?)",
                    f"{src}: {n} anúncios pareciam vendidos de {base}; nenhum marcado (bloqueio ou mudança?)"))
    if stats.get("checked", 0) >= 20 and unread > 0.1 * stats["checked"]:
        out.append(("unreadable", f"{unread} of {stats['checked']} re-checked ads unreadable",
                    f"{unread} de {stats['checked']} anúncios conferidos ilegíveis"))
    for host, n in sorted(cc.REFUSED.items()):
        if n >= 5:
            out.append(("refused", f"{host} refused {n} requests (403/429/503)", f"{host} recusou {n} pedidos (403/429/503)"))
    for src, base, cnt in stats.get("searches", []):
        past = [c for c in hist.get(base, []) if isinstance(c, int)]
        if (cnt == 0 or (isinstance(cnt, str) and cnt != "resting")) and len(past) >= 3 and sorted(past)[len(past) // 2] >= BUSY_MIN:
            out.append(("empty_search", f"Search usually with ~{sorted(past)[len(past) // 2]} ads now {cnt or 'empty'}: {base}",
                        f"Busca que costuma ter ~{sorted(past)[len(past) // 2]} anúncios agora {cnt or 'vazia'}: {base}"))
    if n_before >= 50 and n_active < 0.7 * n_before:
        out.append(("drop", f"Live ads fell from {n_before} to {n_active}", f"Anúncios ativos caíram de {n_before} para {n_active}"))
    return out


def write_health(path, network, stats, n_active, n_before, problems):
    """The run's health file. A rebuild that visited no site keeps the last visit's report and only notes when."""
    now = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    prev = {}
    try:
        with open(path, encoding="utf-8") as f:
            prev = json.load(f)
    except (OSError, ValueError):
        pass
    if not network:
        h = prev or {"country": cc.COUNTRY["country"], "updated": None, "ok": None, "problems": []}
        h["rebuilt"] = now
        h["active"] = n_active
    else:
        safety = stats.get("safety") or []
        h = {"country": cc.COUNTRY["country"], "updated": now, "ok": not problems,
             "problems": [{"code": c, "en": en, "pt": pt} for c, en, pt in problems],
             "active": n_active, "active_before": n_before,
             "checked": stats.get("checked", 0), "unreadable": stats.get("failed", 0) - sum(n for _, n, _ in safety),
             "seen_in_search": stats.get("seen_in_search", 0), "listed": stats.get("listed", 0),
             "candidates": stats.get("candidates", 0), "new": stats.get("new", 0), "rejected": stats.get("skipped", 0),
             "gone": stats.get("gone", 0), "back": stats.get("back", 0), "price_changes": stats.get("price_changes", 0), "photos_read": stats.get("photos_read", 0),
             "late": stats.get("late", 0), "minutes": list(stats.get("minutes", [])),
             "refused": dict(sorted(cc.REFUSED.items())), "safety": safety,
             "fipe": ("silent" if not cc.FIPE_RUN.get("answered") else "ok") if cc.FIPE_RUN.get("tried") else None,
             "searches": len(stats.get("searches", [])),
             "searches_empty": sum(1 for _, _, n in stats.get("searches", []) if n == 0 or (isinstance(n, str) and n != "resting")),
             "searches_resting": sum(1 for _, _, n in stats.get("searches", []) if n == "resting"),
             "run": os.environ.get("GITHUB_RUN_ID", "")}
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(h, f, ensure_ascii=False, indent=1)
    return h


def owner_alarm(sess, problems):
    """One message to the owner's topic listing what looks wrong (only when CARWATCH_ALERTS=1)."""
    if not problems or sess is None or os.environ.get("CARWATCH_ALERTS") != "1":
        return False
    repo = os.environ.get("GITHUB_REPOSITORY", "")
    run_id = os.environ.get("GITHUB_RUN_ID", "")
    lines = [f"- {en}" for _, en, _ in problems[:12]] + ([f"... and {len(problems) - 12} more"] if len(problems) > 12 else [])
    if repo and run_id:
        lines.append(f"https://github.com/{repo}/actions/runs/{run_id}")
    n = len(problems)
    return ntfy_send(sess, OWNER_TOPIC, "\n".join(lines),
                     title=f"CarWatch {cc.COUNTRY['country']}: {n} problem{'s' if n > 1 else ''} in today's run")


__all__ = ["ALERT_MODEL", "BUSY_MIN", "NTFY", "OWNER_TOPIC", "_fits", "_money_fmt", "alert_events", "alert_topic", "health_problems", "load_watches", "ntfy_send", "owner_alarm", "phone_alerts", "search_history", "topic_of_family", "watch_alerts", "weekly_summary", "write_health"]
