"""One-off probe, run on GitHub by test-br.yml (this workspace can't reach Autotrader): do the year filters written
into the Canadian car list (fregfrom / fregto) hide ads? Reads each search with and without them, 3 pages each like
the collector, and counts the ads and the years on them. Stops at the first 403. Writes probes/br_results.json."""
import json, os, re, time
import requests

here = os.path.dirname(os.path.abspath(__file__))
s = requests.Session(); s.headers.update({"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) personal-car-watch/2.0",
                                          "Accept-Language": "en-CA,en;q=0.8"})
UUID = r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
AD = re.compile(r"(?:https?://www\.autotrader\.ca)?(/offers/([A-Za-z0-9_\-.%+]+)-(" + UUID + r"))")
pairs = {
    "civic manual": ("https://www.autotrader.ca/cars/honda/civic/tr_manual", "?fregfrom=2006&fregto=2015"),
    "civic automatic": ("https://www.autotrader.ca/cars/honda/civic/tr_automatic", "?fregfrom=2006&fregto=2015"),
    "yaris automatic": ("https://www.autotrader.ca/cars/toyota/yaris/tr_automatic", "?fregfrom=2007&fregto=2019"),
    "integra manual": ("https://www.autotrader.ca/cars/acura/integra/tr_manual", "?fregfrom=2023"),
}
out = {}
for name, (base, years) in pairs.items():
    out[name] = {}
    for label, url in (("without years", base), ("with years", base + years)):
        ids, yrs, total, status = set(), {}, None, None
        for i in range(3):
            u = url if i == 0 else url + ("&" if "?" in url else "?") + f"page={i + 1}"
            r = s.get(u, timeout=30); time.sleep(2)
            status = status or r.status_code
            if r.status_code != 200:
                break
            m = re.search(r'"(?:totalCount|numberOfResults|totalResults|resultCount)"\s*:\s*(\d+)', r.text)
            total = total or (int(m.group(1)) if m else None)
            new = {}
            for m2 in AD.finditer(r.text):
                new[m2.group(3)] = m2.group(2)
            if not set(new) - ids:
                break
            for k, slug in new.items():
                if k not in ids:
                    y = re.search(r"\b(19[5-9]\d|20[0-3]\d)\b", slug)
                    yrs[y.group(1) if y else "?"] = yrs.get(y.group(1) if y else "?", 0) + 1
            ids |= set(new)
        out[name][label] = {"status": status, "ads_on_3_pages": len(ids), "site_total": total,
                            "years": dict(sorted(yrs.items()))}
        if status == 403:
            out["stopped"] = "Autotrader answered 403"
            break
    if "stopped" in out:
        break
json.dump(out, open(os.path.join(here, "br_results.json"), "w"), indent=1)
print(json.dumps(out, indent=1))
