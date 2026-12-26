"""Build the public version of the app: python tools/build_public.py site/app

The same app and data as site/, except:
- only ads of the sites in PERMITTED are in it. The others are removed from a copy of the saved data and the lists are
  rebuilt from the rest, so they are not behind a price, a chart or a sold count either. While PERMITTED is empty,
  nothing is built and nothing is published;
- <html data-app="public">: starts in Brazil, enthusiast cars first, no owner or test tools (PUBLIC in js/core.js);
- phone numbers and e-mails that sellers wrote in their ad texts are taken out: they stay in the ad itself;
- search engines are asked not to list it while it is a test.
The publish step of update.yml runs it; nothing it writes is saved in the repository."""
import csv
import glob
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# Sites that said yes in writing: {"napista": "2027-01-15, e-mail from ..."}. Every site's terms ask for it
# (docs/launch/PERMISSIONS.md), so a site goes in here only with its answer. Bring a Trailer's name: "bat".
PERMITTED = {}
CONTACTS_OUT = [("O texto aparece como o vendedor escreveu.", "Telefones e e-mails escritos no texto são retirados."),
                ("The text appears as the seller wrote it.", "Phone numbers and e-mails written in the text are taken out.")]
HOSTS = {"napista": "napista.com.br", "mobiauto": "mobiauto.com.br", "autotrader": "autotrader.ca", "kijiji": "kijiji.ca",
         "carpages": "carpages.ca", "bat": "bringatrailer.com", "chavesnamao": "chavesnamao.com.br", "socarrao": "socarrao.com.br",
         "usadosbr": "usadosbr.com", "craigslist": "craigslist.org"}
# files in the data folders that hold one site's data: left out without its permission ("webmotors": its ad index)
FILES = {"comps_": "bat", "webmotors.json": "webmotors", "webmotors_up.json": "webmotors"}
COUNTRIES = {"ca": ("cars_config.json", "data", "cars", ["--skip-sources", "carpages"]),
             "br": ("cars_config_br.json", "data_br", "cars_br", [])}
EMAIL = r"[\w.+-]+@[\w-]+\.[\w.]*\w"
PHONE = {"br": re.compile(r"(?<![\d.,])(?:\+?55[\s.-]*)?\(?0?\d{2}\)?[\s.-]*(?:9[\s.-]?)?\d{4}[\s.-]?\d{4}(?![\d.,]*\d)"
                          r"|(?<![\d.,])9?\d{4}-\d{4}(?!\d)|" + EMAIL),
         "ca": re.compile(r"(?<![\d.,])(?:\+?1[\s.-]?)?\(?[2-9]\d{2}\)?[\s.-]?\d{3}[\s.-]\d{4}(?!\d)|" + EMAIL)}
IN_AD = {"br": "[contato no anúncio]", "ca": "[contact in the ad]"}


def no_contacts(text, cc):
    return PHONE[cc].sub(IN_AD[cc], text)


def rebuild(cc, site, tmp):
    """The country's lists without the left-out sites, from its newest finished snapshot."""
    config, folder, name, extra = COUNTRIES[cc]
    src = os.path.join(ROOT, folder)
    snap = max(f for f in glob.glob(os.path.join(src, "car_listings_*.csv")) if os.path.exists(f[:-4] + ".ok"))
    with open(snap, newline="", encoding="utf-8") as f:
        rd = csv.DictReader(f)
        cols, rows = rd.fieldnames, list(rd)
    keep = [r for r in rows if r["source"] in PERMITTED]
    if not any(r["status"] == "active" for r in keep):
        raise SystemExit(f"no permitted site for {cc}: the app needs a one-country mode first")
    data = os.path.join(tmp, folder)
    os.makedirs(data)
    for f in glob.glob(os.path.join(src, "*")):    # sold prices, exchange rates
        if os.path.isfile(f) and not os.path.basename(f).startswith(("car_listings_", "collector_log", *(k for k, s in FILES.items() if s not in PERMITTED))):
            shutil.copy(f, data)
    base = os.path.join(data, os.path.basename(snap))
    with open(base, "w", newline="", encoding="utf-8") as f:
        wr = csv.DictWriter(f, cols)
        wr.writeheader()
        wr.writerows(keep)
    shutil.copy(snap[:-4] + ".ok", data)
    for f in glob.glob(os.path.join(site, "data", name + "*.json")):
        if cc != "ca" or "cars_br" not in f:
            os.remove(f)
    subprocess.run([sys.executable, os.path.join(ROOT, "collector", "car_collector.py"), "--config", os.path.join(ROOT, config),
                    "--data-dir", data, "--export-json", os.path.join(site, "data", name + ".json"), "--no-network", "--no-xlsx",
                    "--no-photos", "--no-comps", *extra], check=True, stdout=subprocess.DEVNULL, env={**os.environ, "CARWATCH_ALERTS": "0"})


def build(out):
    out = os.path.abspath(out)
    if not PERMITTED:
        shutil.rmtree(out, ignore_errors=True)
        print("public version: not published, no site has given permission yet (docs/launch/PERMISSIONS.md)")
        return
    with tempfile.TemporaryDirectory() as tmp:
        site = os.path.join(tmp, "site")
        shutil.copytree(os.path.join(ROOT, "site"), site, ignore=shutil.ignore_patterns("app", "health_*.json"))
        for cc in COUNTRIES:
            rebuild(cc, site, tmp)
        for f in glob.glob(os.path.join(site, "data", "health_*.json")):
            os.remove(f)
        for f in glob.glob(os.path.join(site, "data", "*_desc.json")):
            cc = "br" if "cars_br" in f else "ca"
            with open(f, encoding="utf-8") as fh:
                texts = json.load(fh)
            with open(f, "w", encoding="utf-8") as fh:
                json.dump({k: no_contacts(v, cc) for k, v in texts.items()}, fh, ensure_ascii=False, separators=(",", ":"))
        for page in ("index.html", "privacy.html"):
            p = os.path.join(site, page)
            with open(p, encoding="utf-8") as f:
                html = f.read()
            new = html.replace('<html lang="en"', '<html lang="pt-BR" data-app="public"', 1)
            if "noindex" not in new:               # index.html already asks not to be listed
                new = new.replace("<title>", '<meta name="robots" content="noindex">\n<title>', 1)
            assert new.count("data-app") == html.count("data-app") + 1 and "noindex" in new, page
            if page == "privacy.html":             # the owner's app shows the texts whole; here the contacts are out
                for was, now in CONTACTS_OUT:
                    assert new.count(was) == 1, was
                    new = new.replace(was, now)
            with open(p, "w", encoding="utf-8") as f:
                f.write(new)
        for f in glob.glob(os.path.join(site, "data", "*.json")):
            with open(f, encoding="utf-8") as fh:
                text = fh.read()
            json.loads(text)
            for src, host in HOSTS.items():
                if src not in PERMITTED and (host + "/" in text and "guides" not in f or f'"source":"{src}"' in text):
                    raise SystemExit(f"{os.path.basename(f)} still has {src}'s ads")
        shutil.rmtree(out, ignore_errors=True)
        shutil.copytree(site, out)
    print("public version:", out)


if __name__ == "__main__":
    build(sys.argv[1])
