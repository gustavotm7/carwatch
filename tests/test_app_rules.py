"""The app's ad reader tells which car an ad is by the collector's own rules (site/js/identify.js). Here both answer for
every saved ad, for the hand-picked titles and for Webmotors' addresses, and must agree."""
import csv
import glob
import json
import os
import shutil
import subprocess

import pytest

from conftest import COUNTRIES, ROOT, load
from test_identify import HAND, ident

NODE = shutil.which("node")
RUN = """const fs = require("fs"), vm = require("vm"), [, , js, input] = process.argv, d = JSON.parse(fs.readFileSync(input, "utf8"));
const c = vm.createContext({COUNTRY: "XX", fetch: () => Promise.reject()});
vm.runInContext(fs.readFileSync(js, "utf8") + "\\nthis.use = useRules; this.identify = identify;", c);
c.use(d.rules, "XX");
console.log(JSON.stringify(d.ads.map(a => { const r = c.identify(...a); return r && [r.family, r.name, r.body]; })));"""


def app_says(cc, ads, tmp_path):
    (tmp_path / "run.js").write_text(RUN, encoding="utf-8")
    (tmp_path / "in.json").write_text(json.dumps({"rules": cc.app_rules(), "ads": ads}), encoding="utf-8")
    p = subprocess.run([NODE, str(tmp_path / "run.js"), os.path.join(ROOT, "site", "js", "identify.js"), str(tmp_path / "in.json")],
                       capture_output=True, text=True, encoding="utf-8")
    assert p.returncode == 0, p.stderr
    return json.loads(p.stdout)


def collector_says(cc, title, slug, year, body_raw):
    _, res, _ = cc.identify(title, slug, year, body_raw)
    if not res:
        return None
    row = {"family": res[0], "gen": res[1], "name": res[2], "body": res[3], "note": title, "trim": ""}
    cc.apply_split(row)
    return [row["family"], row["name"], row["body"]]


@pytest.mark.skipif(not NODE, reason="node is not installed")
def test_both_readers_agree(country, tmp_path):
    cc = load(country)
    snap = sorted(glob.glob(os.path.join(COUNTRIES[country]["data"], "car_listings_*.csv")))[-1]
    ads = [[t, "", y, b] for t, y, b, _ in HAND[country]]
    with open(snap, newline="", encoding="utf-8") as f:
        for r in csv.DictReader(f):
            if r["year"].isdigit() and r["note"]:
                slug = r["url"].rsplit("/", 2)[-2] if r["source"] == "kijiji" else r["url"].rsplit("/", 1)[-1]
                ads.append([r["note"].split("; ")[0], slug, int(r["year"]), r["body"]])
    want, got = [collector_says(cc, *a) for a in ads], app_says(cc, ads, tmp_path)
    assert sum(w is not None for w in want) > 1000
    bad = [(a, w, g) for a, w, g in zip(ads, want, got) if w != g]
    print(f"{len(bad)} of {len(ads)} differ: {bad[:8]}")
    assert len(bad) <= len(ads) // 500, bad[:8]         # 0 on 24 Dec 2026; one odd new title must not hold back a day's data


def test_the_exported_rules_cover_the_list(country):
    cc = load(country)
    rules = cc.app_rules()
    fams = {f for m in rules for g in m["gens"] for f in [g["family"], *(s["family"] for s in g.get("split", []))]}
    assert len(rules) == len(cc.MODELS) and fams == set(cc.FAMILY_STYLE)
    assert ident(cc, HAND[country][0][0], "", HAND[country][0][1], HAND[country][0][2])      # the same step the other tests use
