"""Whole runs, offline: a rebuild from the saved data of each country, the page script, and a run against a
fake web where every page is empty (a site that changed or blocks must not lose the list)."""
import csv
import glob
import json
import os
import re
import shutil
import subprocess
import sys

import pytest

from conftest import COUNTRIES, ROOT

SCRIPT = os.path.join(ROOT, "collector", "car_collector.py")
EXTRA = {"ca": ["--skip-sources", "carpages"], "br": ["--no-comps"]}      # as in update.yml


def copy_data(country, dest):
    """The newest finished snapshot and the side files (FIPE, sold prices, exchange rates): enough for a run."""
    src = COUNTRIES[country]["data"]
    snaps = sorted(f for f in glob.glob(os.path.join(src, "car_listings_*.csv")) if os.path.exists(f[:-4] + ".ok"))
    if not snaps:
        pytest.skip(f"no saved snapshot for {country}")
    os.makedirs(dest)
    for f in [snaps[-1], snaps[-1][:-4] + ".ok"] + [f for f in glob.glob(os.path.join(src, "*"))
                                                    if not os.path.basename(f).startswith("car_listings_")]:
        if os.path.isfile(f):
            shutil.copy(f, dest)
    with open(snaps[-1], newline="", encoding="utf-8") as fh:
        return [r for r in csv.DictReader(fh)]


def run(cmd, cwd):
    p = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, timeout=900)
    out = p.stdout + p.stderr
    assert p.returncode == 0, out[-4000:]
    return out


def collector_args(country, data, out_json):
    return ["--config", COUNTRIES[country]["config"], "--data-dir", data, "--export-json", out_json,
            "--no-xlsx", "--no-photos", "--max-new", "400", "--max-minutes", "20"] + EXTRA[country]


def check_export(path, country):
    with open(path, encoding="utf-8") as f:
        d = json.load(f)
    assert d["country"] == country.upper()
    assert d["cars"], "no cars exported"
    fams = {f["family"] for f in d["families"]}
    assert all(c.get("family") in fams for c in d["cars"])
    # ad texts sit in their own file, keyed by car id
    assert not any("desc" in c for c in d["cars"])
    with open(os.path.join(os.path.dirname(str(path)), d["desc_file"]), encoding="utf-8") as f:
        descs = json.load(f)
    assert descs and set(descs) <= {c["id"] for c in d["cars"]}
    # the card galleries' other photos too (empty until pages are read with the gallery code)
    with open(os.path.join(os.path.dirname(str(path)), d["photos_file"]), encoding="utf-8") as f:
        assert set(json.load(f)) <= {c["id"] for c in d["cars"]}
    assert not any("_more" in c for c in d["cars"])
    if d.get("auto_file"):
        with open(os.path.join(os.path.dirname(str(path)), d["auto_file"]), encoding="utf-8") as f:
            a = json.load(f)
        assert a["desc_file"] != d["desc_file"] and not any("desc" in c for c in a["cars"])
        assert os.path.exists(os.path.join(os.path.dirname(str(path)), a["desc_file"]))
    return d


def test_offline_rebuild(country, tmp_path):
    rows = copy_data(country, str(tmp_path / "data"))
    out = tmp_path / "cars.json"
    log = run([sys.executable, SCRIPT, *collector_args(country, str(tmp_path / "data"), str(out)), "--no-network"], ROOT)
    assert "rebuilt from saved data" in log
    check_export(out, country)
    n_active = int(re.search(r"active (\d+)", log).group(1))
    assert n_active >= 0.9 * sum(1 for r in rows if r["status"] == "active")      # a rebuild loses no live ads


def page_files():
    with open(os.path.join(ROOT, "site", "index.html"), encoding="utf-8") as f:
        html = f.read()
    return html, re.findall(r'(?:src|href)="([\w/]+\.(?:js|css))\?v=[A-Za-z0-9]+"', html)


def test_page_files():
    """index.html loads its styles and every script in site/js once, all with the ?v= the publish step stamps."""
    html, files = page_files()
    on_disk = {f"js/{f}" for f in os.listdir(os.path.join(ROOT, "site", "js"))} | {"app.css"}
    assert sorted(files) == sorted(on_disk) and files[-1] == "js/main.js"
    assert "<style>" not in html and "<script>" not in html


def test_page_script():
    node = shutil.which("node")
    if not node:
        pytest.skip("node is not installed")
    for f in [f for f in page_files()[1] if f.endswith(".js")] + ["sw.js"]:
        p = subprocess.run([node, "--check", os.path.join(ROOT, "site", f)], capture_output=True, text=True)
        assert p.returncode == 0, f"{f}: {p.stderr}"


def fake_run(country, tmp_path, mode):
    rows = copy_data(country, str(tmp_path / "data"))
    out = tmp_path / "cars.json"
    log = run([sys.executable, os.path.join(ROOT, "tests", "fake_web.py"), mode,
               *collector_args(country, str(tmp_path / "data"), str(out))], ROOT)
    snaps = sorted(glob.glob(str(tmp_path / "data" / "car_listings_*.csv")))
    with open(snaps[-1], newline="", encoding="utf-8") as fh:
        after = {r["listing_id"]: r for r in csv.DictReader(fh)}
    before_active = {r["listing_id"] for r in rows if r["status"] == "active"}
    # an ad whose own words say it is another car comes off on any run, broken web or not: with its reason, and few of them
    off = {lid for lid in before_active if after.get(lid, {}).get("status") == "skip" and REASON.search(after[lid]["note"])}
    assert len(off) <= len(before_active) // 25, sorted(after[lid]["note"] for lid in off)[:10]
    lost = [lid for lid in before_active - off if after.get(lid, {}).get("status") not in ("active", "unverified")]
    return log, out, before_active, lost


REASON = re.compile(r"already sold|not one of the cars on the list|names another (?:car|version)|wanted ad|a part, not a car|automatic in a manual-only generation")


def test_fake_web_empty_pages(country, tmp_path):
    log, out, before, lost = fake_run(country, tmp_path, "empty")
    check_export(out, country)
    assert "pages asked for" in log
    assert not lost, f"{len(lost)} of {len(before)} live ads marked sold by a web of empty pages"


def test_fake_web_every_page_404(country, tmp_path):
    log, out, before, lost = fake_run(country, tmp_path, "404")
    check_export(out, country)
    assert not lost, f"{len(lost)} of {len(before)} live ads marked sold by a web answering 404 everywhere"


def test_health_report(country, tmp_path):
    """The fake web of empty pages is a run that went wrong: the health file says so, and an offline rebuild
    afterwards keeps that report and only notes the rebuild."""
    log, out, before, lost = fake_run(country, tmp_path, "empty")
    path = tmp_path / f"health_{country}.json"
    with open(path, encoding="utf-8") as f:
        h = json.load(f)
    assert h["country"] == country.upper() and h["updated"] and h["ok"] is False
    codes = {p["code"] for p in h["problems"]}
    assert "unreadable" in codes
    assert all(p["en"] and p["pt"] for p in h["problems"])
    assert "Owner alarm: not sent" in log                          # CARWATCH_ALERTS is off in tests
    run([sys.executable, SCRIPT, *collector_args(country, str(tmp_path / "data"), str(out)), "--no-network"], ROOT)
    with open(path, encoding="utf-8") as f:
        h2 = json.load(f)
    assert h2["updated"] == h["updated"] and h2["problems"] == h["problems"] and h2["rebuilt"] >= h["updated"]
