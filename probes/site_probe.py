"""What do these addresses answer from GitHub's servers? For sites the development workspace can't reach.

Put addresses in URLS and push to carwatch-test, or run the "probe" workflow by hand. It reads each one once, with the
collector's own User-Agent, stops at the first 403, and writes probes/results.json. Empty the list when done."""
import json
import os
import time

import requests

URLS: list[str] = []
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) personal-car-watch/2.0"

out = {}
for url in URLS:
    r = requests.get(url, headers={"User-Agent": UA}, timeout=30)
    out[url] = {"status": r.status_code, "type": r.headers.get("content-type"), "bytes": len(r.content),
                "final": r.url, "start": r.text[:300] if "text" in (r.headers.get("content-type") or "") else ""}
    if r.status_code == 403:
        break
    time.sleep(2)
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "results.json"), "w", encoding="utf-8") as f:
    json.dump(out, f, indent=1, ensure_ascii=False)
print(json.dumps(out, indent=1, ensure_ascii=False))
