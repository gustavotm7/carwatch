"""One-off probe (2nd run), run on GitHub by test-br.yml: screenshots from GitHub's server of (1) a Mobiauto card in the live
CarWatch app, first and second photo, and (2) mobiauto.com.br itself, in a phone-sized Chromium. The images go into
probes/br_results.json as base64 (the workflow commits only that file)."""
import base64, json, os, subprocess, sys

here = os.path.dirname(os.path.abspath(__file__))
subprocess.run([sys.executable, "-m", "pip", "install", "-q", "playwright"], check=True)
subprocess.run([sys.executable, "-m", "playwright", "install", "--with-deps", "chromium"], check=True, stdout=subprocess.DEVNULL)
from playwright.sync_api import sync_playwright  # noqa: E402

out = {}
with sync_playwright() as pw:
    b = pw.chromium.launch()
    ctx = b.new_context(**pw.devices["Pixel 7"])
    ctx.add_init_script("localStorage.setItem('cw-country', 'BR')")
    p = ctx.new_page()
    p.goto("https://gustavotm7.github.io/carwatch/", wait_until="networkidle")
    p.wait_for_timeout(4000)
    card = p.locator("#list .card[data-id^='mobiauto']").first
    card.scroll_into_view_if_needed(); p.wait_for_timeout(3000)
    out["card_id"] = card.get_attribute("data-id")
    out["card_photo_widths"] = card.evaluate("c => [...c.querySelectorAll('.gal img')].map(i => i.naturalWidth)")
    out["card_first"] = base64.b64encode(card.screenshot(type="jpeg", quality=80)).decode()
    card.evaluate("c => { const g = c.querySelector('.gal'); g.scrollLeft = g.clientWidth; }")
    p.wait_for_timeout(2500)
    out["card_second"] = base64.b64encode(card.screenshot(type="jpeg", quality=80)).decode()
    m = ctx.new_page()
    m.goto("https://www.mobiauto.com.br/comprar/carros-usados/brasil/mini/cooper", wait_until="domcontentloaded")
    m.wait_for_timeout(6000)
    out["mobiauto_title"] = m.title()
    out["mobiauto_site"] = base64.b64encode(m.screenshot(type="jpeg", quality=70)).decode()
    out["ip_country"] = p.evaluate("fetch('https://www.cloudflare.com/cdn-cgi/trace').then(r => r.text()).then(t => t.match(/loc=(\\w+)/)?.[1]).catch(() => null)")
    b.close()
json.dump(out, open(os.path.join(here, "br_results.json"), "w"))
print({k: (v if len(str(v)) < 200 else f"{len(v)} chars") for k, v in out.items()})
