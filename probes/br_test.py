"""One-off probe, run on GitHub by test-br.yml: can Mobiauto's photo server send JPEG instead of WebP (its photos show
black on Gustavo's phone, NaPista's JPEGs don't)? Tries other format codes in the address. Writes probes/br_results.json."""
import json, os, time
import requests

here = os.path.dirname(os.path.abspath(__file__))
PHONE = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36"
base = "https://image1.mobiauto.com.br/images/api/images/v1.0/758508541"
tries = {"webp (now)": "/transform/fl_progressive,f_webp,q_70,w_1080", "jpg": "/transform/fl_progressive,f_jpg,q_70,w_1080",
         "jpeg": "/transform/fl_progressive,f_jpeg,q_70,w_1080", "jpg plain": "/transform/f_jpg,q_70,w_1080",
         "auto": "/transform/f_auto,q_70,w_1080", "no format": "/transform/q_70,w_1080", "original": ""}
out = {}
for name, tail in tries.items():
    for accept in ("image/avif,image/webp,image/*,*/*;q=0.8", "image/jpeg,image/*;q=0.8"):
        r = requests.get(base + tail, headers={"User-Agent": PHONE, "Accept": accept}, timeout=30); time.sleep(1.5)
        out[f"{name} | accept {accept[:10]}"] = {"url": base + tail, "status": r.status_code, "type": r.headers.get("content-type"),
                                                 "bytes": len(r.content), "magic": r.content[:12].hex()}
json.dump(out, open(os.path.join(here, "br_results.json"), "w"), indent=1)
print(json.dumps(out, indent=1))
