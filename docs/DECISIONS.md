# Decisions

What was decided and why, newest first. Change a rule here before changing the code that follows it.

## Rules that hold everywhere

- **No getting around bot protection.** CarWatch reads only sites that answer a plain request. OLX, Webmotors,
  Mercado Livre and Facebook Marketplace stay one-tap search links, and their ads come in only when a person pastes or
  shares them (**Check an ad**). A site that answers 403 is reported, not worked around: no scraping services, no
  browser automation, no rotating addresses. The health check's "refused" alarm exists to make this visible.
- **No manufacturer logos.** The app groups models by brand name, in text.
- **Metric units, power in cv.** Generations are named by chassis code (AP1, E46, R56).
- **Brazil is manual-only**, with these exceptions behind the app's Manual/Automatic button (`allow_auto`): the FA5
  and FB Civic (not the Si, which stays manual), the Yaris sedan, and the R56 / R57 Mini Cooper 1.6, Cooper S and
  John Cooper Works (added 21 Dec 2026: most Brazilian Minis are automatic; FIPE lists the 2011-2013 Cooper S as
  automatic only). Automatics are priced only against automatics.
- **Mini turbo: N18 only.** The Cooper S and JCW are tracked for 2011-2013 (N18), not 2007-2010 (N14, the engine with
  the timing-chain and fuel-pump reputation). The JCW is a generation of its own (own chip, fair price and FIPE rule),
  picked by the words JCW / John / Works, which also catch FIPE's "COOPER John Works" naming.

## 21 December 2026 (redo of the 7 December review fixes)

- **One `identify()` step.** `identify(title, slug, year, body_raw)` decides model, generation and body for a new ad;
  the collector and the tests both call it, so a test of a title tests what the collector does.
- **Tests gate everything.** The `test` job runs first; `collect` needs it, and `publish` only runs after it passed.
  Real ads from the latest snapshots are part of the tests: a config change that moves saved ads to another
  generation fails them, on purpose. Families known to have moved are listed in `KNOWN_MOVED` in
  `tests/test_identify.py`, with the reason.
- **Sold-ad safety check counts 404s and works per site.** A site answering 404 for every address is the case the
  check must catch, so 404s are no longer marked sold unconditionally. Each site's ads that look gone are judged
  against that site's ads confirmed that day (opened, seen on its search pages, or still listed); past 35%, none of
  that site's are marked. Per site, so one healthy site's many confirmations can't hide another site's breakage.
- **Health report in the repo, alarm by ntfy.** The report is a file the app can show (no server), and the alarm uses
  the same ntfy service as the car alerts. One message per run, not one per problem. The busy-search alarm uses the
  counts already in `collector_log.txt` instead of new state.
- **Watchdog at 30 hours.** The daily run sometimes doesn't start (GitHub skips scheduled runs under load). 30 hours
  leaves room for a late run; checking every 6 hours bounds the gap at 36 hours.
- **Fair-price accuracy is leave-one-out, by model.** Each car against the median of the other cars of its model, with
  the same km and year slopes: it measures what a buyer sees (how far a typical ad sits from its fair price), without
  letting a car vouch for itself. `score.err` is the median over manual models: pooling all cars would let Brazil's
  many, alike commuter automatics hide the spread of the enthusiast cars (pooled, Brazil reads 4%).
- **Autotrader searches stay as configured (no automatic year bounds).** Adding `fregfrom` / `fregto` at each car's
  years ±1 was tried in the 21 Dec run and emptied most Canadian searches (Autotrader ads seen fell from 2,269 to 364;
  the M2 and Corvette searches from 60 to 0), so it was taken out the same day. The health check's busy-search
  alarm caught it on the first run.
- **Resting searches.** 7 empty runs in a row, then weekly. Only when the site listed ads on other searches that run:
  a broken site must show up as an alarm, not as a quiet list of resting searches.
- **Lighter data.** Ad texts are most of the list files' size and are needed only when a car's details open, so they
  live in `*_desc.json`. 8 snapshots are enough for the price history (it is carried in each row) and for a week of
  look-back. A sold ad's text has no use after the 7-day re-check window; 14 days leaves margin.
- **Every photo, on the card (21 Dec, Gustavo's request).** The sites already send every photo with the ad (page or
  search data); up to 12 are kept, packed as the differing part of each address so the snapshots grow little. The
  gallery lives on the card itself, as a native sideways scroll-snap strip: the browser locks each gesture to one
  direction, so scrolling the list never moves the photos. Its photos come in a separate file loaded after the list
  shows, so the list loads as fast as before. Photos still load from the sites' own servers; nothing is stored.
- **File split by duty, shared state as `cc.<name>`.** The four parts that are self-contained (FIPE, Bring a Trailer,
  alerts and health, Excel) moved out; the car rules, the daily steps and the export stayed together because they
  share most of the state. Star-imports keep every name reachable as before. Running the file as a script re-imports
  it as a module, so there is one copy of its state. The split was checked by comparing every output before and
  after on the same data.
