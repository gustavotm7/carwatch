"""One-off probe, run on GitHub by test-br.yml: do Mobiauto's photo addresses still answer, and does it matter that
the request comes from the CarWatch page (Referer) or from a phone browser? Writes probes/br_results.json."""
import json, os, time
import requests

here = os.path.dirname(os.path.abspath(__file__))
IMG = "https://image1.mobiauto.com.br/images/api/images/v1.0/{}/transform/fl_progressive,f_webp,q_70,w_{}"
PHONE = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36"
tries = [("first photo", 667451069, 1080), ("extra photo", 667451315, 1080), ("same, 600 wide", 667451069, 600)]
heads = {"no referer": {"User-Agent": PHONE, "Accept": "image/avif,image/webp,image/*,*/*;q=0.8"},
         "from CarWatch": {"User-Agent": PHONE, "Accept": "image/avif,image/webp,image/*,*/*;q=0.8",
                           "Referer": "https://gustavotm7.github.io/carwatch/"},
         "from mobiauto": {"User-Agent": PHONE, "Accept": "image/avif,image/webp,image/*,*/*;q=0.8",
                           "Referer": "https://www.mobiauto.com.br/"}}
out = {}
for name, iid, w in tries:
    for hn, h in heads.items():
        r = requests.get(IMG.format(iid, w), headers=h, timeout=30, allow_redirects=True); time.sleep(1.5)
        out[f"{name} / {hn}"] = {"status": r.status_code, "type": r.headers.get("content-type"), "bytes": len(r.content),
                                 "final": r.url if r.url != IMG.format(iid, w) else "", "cors": r.headers.get("access-control-allow-origin"),
                                 "server": r.headers.get("server"), "body": r.text[:120] if "image" not in (r.headers.get("content-type") or "") else ""}
json.dump(out, open(os.path.join(here, "br_results.json"), "w"), indent=1)
print(json.dumps(out, indent=1))
