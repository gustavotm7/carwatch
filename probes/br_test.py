"""One-off probe, run on GitHub by test-br.yml: open the live CarWatch app (Brazil) in a phone-sized Chromium and
record what Mobiauto (and NaPista, for comparison) answer to the photo requests the page makes: status, headers,
failures, and whether the photos on the cards end up drawn. Writes probes/br_results.json."""
import json, os, subprocess, sys

here = os.path.dirname(os.path.abspath(__file__))
subprocess.run([sys.executable, "-m", "pip", "install", "-q", "playwright"], check=True)
subprocess.run([sys.executable, "-m", "playwright", "install", "--with-deps", "chromium"], check=True,
               stdout=subprocess.DEVNULL)
from playwright.sync_api import sync_playwright  # noqa: E402

out = {"responses": [], "failed": [], "cards": [], "console": []}
with sync_playwright() as pw:
    b = pw.chromium.launch()
    ctx = b.new_context(**pw.devices["Pixel 7"])
    ctx.add_init_script("localStorage.setItem('cw-country', 'BR')")
    page = ctx.new_page()
    page.on("console", lambda m: out["console"].append(m.text[:200]) if m.type in ("error", "warning") else None)
    def resp(r):
        if any(h in r.url for h in ("mobiauto.com.br", "napista.com.br")) and r.request.resource_type == "image":
            out["responses"].append({"url": r.url[:140], "status": r.status, "type": r.headers.get("content-type"),
                                     "server": r.headers.get("server"), "cf": r.headers.get("cf-mitigated"),
                                     "referer_sent": r.request.headers.get("referer")})
    page.on("response", resp)
    page.on("requestfailed", lambda r: out["failed"].append({"url": r.url[:140], "error": r.failure}) if "mobiauto" in r.url or "napista" in r.url else None)
    page.goto("https://gustavotm7.github.io/carwatch/", wait_until="networkidle")
    page.wait_for_timeout(4000)
    for _ in range(6):
        page.mouse.wheel(0, 1500); page.wait_for_timeout(1200)
    out["cards"] = page.evaluate("""() => [...document.querySelectorAll('#list .card')].slice(0, 40).map(c => ({
        id: c.dataset.id, imgs: [...c.querySelectorAll('.gal img')].map(i => ({w: i.naturalWidth, done: i.complete, src: (i.getAttribute('src') || '').slice(0, 90)})),
        noPhoto: !c.querySelector('.nophoto')?.hidden, count: c.querySelector('.pcount')?.textContent || ''}))
        .filter(c => c.id.startsWith('mobiauto')).slice(0, 8)""")
    out["referrer_policy"] = page.evaluate("document.referrer + ' | ' + (document.querySelector('meta[name=referrer]')?.content || 'none')")
    b.close()
by = {}
for r in out["responses"]:
    k = ("mobiauto" if "mobiauto" in r["url"] else "napista") + f" {r['status']}"
    by[k] = by.get(k, 0) + 1
out["summary"] = by
out["responses"] = out["responses"][:12]
out["failed"] = out["failed"][:12]
json.dump(out, open(os.path.join(here, "br_results.json"), "w"), indent=1)
print(json.dumps(out, indent=1)[:5000])
