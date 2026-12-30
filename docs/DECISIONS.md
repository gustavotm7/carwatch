# Decisions

What was decided and why, newest first. Change a rule here before changing the code that follows it.

## Rules that hold everywhere

- **CarWatch is Gustavo's own tool, so it adds no caution of its own (24 Dec, his call).** Whatever a site gives a plain
  request is read, and Mobiauto's photos are copied for him. Asking for permission is only for the public version.
- **One line stays: no getting past a site's block.** A 403, a check page or a login is a refusal; there are no disguises, no
  rotating addresses, no scraping services, no use of his accounts by a robot. It also protects those accounts and the GitHub
  one the app lives on. OLX, Mercado Livre, Facebook Marketplace and Webmotors' own pages come in through a person: pasted
  or shared (**Check ads**). What a site itself publishes for other software (an index, an endpoint) is a front door.
- **No manufacturer logos.** The app groups models by brand name, in text.
- **Metric units, power in cv.** Generations are named by chassis code (AP1, E46, R56).
- **Brazil is manual-only**, with these exceptions behind the app's Manual/Automatic button (`allow_auto`): the FA5
  and FB Civic (not the Si, which stays manual), the Yaris sedan, and the R56 / R57 Mini Cooper 1.6, Cooper S and
  John Cooper Works (added 21 Dec 2026: most Brazilian Minis are automatic; FIPE lists the 2011-2013 Cooper S as
  automatic only). Automatics are priced only against automatics.
- **Mini turbo: N18 only.** The Cooper S and JCW are tracked for 2011-2013 (N18), not 2007-2010 (N14, the engine with
  the timing-chain and fuel-pump reputation). The JCW is a generation of its own (own chip, fair price and FIPE rule),
  picked by the words JCW / John / Works, which also catch FIPE's "COOPER John Works" naming.

## What Gustavo wants the app to be

- **Purpose.** Track used, preferably manual, enthusiast cars in Canada and Brazil, as a buying guide for people who
  know little about cars: a verdict, a fair price and what to check.
- **Look.** Clean, dark and minimal. Big photos, two or three ads per phone screen. Chassis-code names (E46 M3,
  AP1 / AP2 S2000). A big colour-coded score, red flags first. Sorted by score by default, with a toggle to price.
- **Car picker.** Brands grouped by country with real flags; countries collapsible and closed by default. A star pins
  a car to the garage. No colour coding for cars or brands.
- **Garage.** Starred cars with photo tiles, a generation timeline per model, sorted by newest or best deals.
- **Daily picks tab.** The top 5 per category, with categories from enthusiast and forum opinion. "Daily drivers"
  (name kept) holds the FB Civic, the non-Si FA5 Civic and the Yaris sedan.
- **Gearbox.** The app always opens on Manual, with a one-button Manual/Automatic toggle at the top (not in Filters).
  In Canada the FB Civic and the Yaris may include automatics; FA5 automatics are allowed in both countries
  (30 Nov). The FA5 Si has its own chip and its own price comparison. Tapping the flag asks before switching country.
- **Data and copy.** Look facts up online and cite them; for S2000 research, S2Ki and Reddit first.
- **Sites.** On a Kijiji 403, report it and stop. Cars & Bids sold prices are out: its pages carry no price, which
  only comes through signed API requests. CarPages is skipped (`--skip-sources carpages`: it blocks GitHub's servers).
- **Wished for, not built yet.** Adding cars in the app by typing free text ("e36 m3", "997 911").

## How the sites behave (learned the hard way)

- **What each site answers GitHub's servers** (24 Dec probes, one ordinary request each):
  - *Open, and read since:* Chaves na Mão (robots.txt invites software to `/api/mcp`, no key), SóCarrão, UsadosBR,
    Craigslist.
  - *Half open:* Webmotors. Its pages answer 403 (PerimeterX, which people report also refusing home connections and
    paid proxies), but robots.txt lists an index of every ad, rewritten daily about 09:00 UTC. No price in it.
  - *Closed:* OLX (Cloudflare 403, robots.txt included), iCarros (403), Mercado Livre (a check page; its search API
    answers 403 even with a key), Facebook Marketplace (login page), CarGurus.ca (406), CarPages (403), Carfax.ca
    (403), eBay.ca (403).
- **Official assistants' apps:** OLX and Webmotors both have a ChatGPT app (May and August 2026). Fine for a question by
  hand; no published address for other software was found. CarGurus' own endpoint covers the US only.
- **Alerts the closed sites offer:** Mercado Livre sends e-mail for a saved car search; OLX only notifies in its phone
  app; Marketplace can notify by push and, if switched on, by e-mail.
- **Chaves na Mão, SóCarrão** write "Mecânico" for manual. A removed ad is a 200 "Página não encontrada" on the first,
  another status on the second; UsadosBR sends it to a search page; Craigslist answers 404.
- **Craigslist** fills a small city's results with nearby ones, US cities included, and its search date is the last
  renewal: the day an ad went up is only on its page.

- **NaPista:** an unknown model address quietly returns the whole brand's results. Its search results carry one photo
  per ad (21 Dec probe); its ad pages carry them all. A taken-down ad's page answers 410 and its photos 404 at once.
- **Mobiauto blocks some countries.** From Canada its site is blank and its photos fail (22 Dec, screenshots from
  GitHub's servers: a US server sees the photos, a Canadian one doesn't). The app's Mobiauto cards then say so
  ("use a VPN"). Until 24 Dec its photos were not copied, out of caution; Gustavo had asked for it, and for his own tool
  they are now (`tools/copy_photos.py`): the publish step makes small copies (1,873 photos, 67 MB, two and a half minutes the
  first time) for the cars that have no other photo, nothing goes into the repository, and search engines are asked not to
  list the app. A Brazil collection that lands on a Canadian GitHub server would find Mobiauto's searches empty; the health
  check flags it.
- **Mobiauto:** an unknown model address redirects to /brasil; the collector logs both cases as "ignored by site"
  (the Chevette search was removed for it, and the 500 Abarth uses NaPista's `fiat/500`). Addresses can combine year
  and gearbox: `/ano-2012/s/cambio-manual`. Its search results carry every photo.
- **Autotrader:** the `/tr_manual` and `/tr_automatic` path parts work. The `fregfrom` / `fregto` year pair does not:
  it hides nearly every ad (22 Dec probe: Civic manual 785 ads on the site, 7 with 2006-2015; Civic automatic 6,328
  and 14; Yaris automatic 178 and 1), and `fregfrom` alone is ignored. So no search uses them, in the car list or
  added by the collector. A search reads 3 pages (60 ads), the newest first.
- **Kijiji:** its search pages carry every photo of every ad (`imageUrls`), and so does an ad's own page data; the page's
  JSON-LD names only the first four, which is all CarWatch had until 30 Dec 2026.
- **One car, several model names on a site.** NaPista files a Mini Cooper S under the model "Mini" (297 ads; "Cooper" has 31), and
  Mobiauto has the John Cooper Works and the Cooper Cabrio apart. When a car is added, look at the make's own list of models.
- **Brazilian empty searches** are usually genuine: no cars for sale.
- **Brazil's sold ads:** ads seen on search pages are confirmed without being opened, so the ads that do get opened
  are mostly the sold ones. The safety check counts every ad confirmed that day, or it would block real removals.
- **GitHub's schedule:** scheduled runs start hours late: about 9, and from 2 to 22 (40 runs, 19 Nov to 29 Dec 2026). Hence the
  watchdog, and a cron at 01:17 UTC for a list ready in the Toronto morning. Sites this workspace can't reach are probed on GitHub with `probes/site_probe.py` (the probe workflow).

## 30 December 2026 (every car on every site)

- **Every car has a search on every site that can be read.** Some cars had only ever been given one in Canada:
  170 WRXs from Autotrader and one from Kijiji, no Golf GTI, 911 or Challenger from Kijiji, no Focus ST or Elantra N from
  Autotrader. With the missing searches, a trial on the real sites found 270 ads for Canada and 79 for Brazil that CarWatch
  didn't have: 152 and 45 different cars once the same car on two sites is joined, 38 of them Minis.
- **Kijiji's gearbox field is trusted for a plain automatic** (1 of 306 known manuals had it wrong, and said "6-Speed Manual" in its
  first line), so the wider searches don't open every automatic to turn it away. An ad that doesn't say is still opened.
- **One 9th-generation Civic Si in Brazil,** the coupe (`FG4_SI`): three cars had been split in two models, each with its own fair price.
  A plain Civic that a dealer lists as an Si goes back to the FB (`back_to`).
- **An Omega whose text calls it a Suprema comes off,** as it does by its title: the wagon isn't on the list, and dealers pick the CD
  for a four-cylinder GLS. A Z3 named "E36 Z3M" is not an E36, and a "Cooper Cabrio S" is a Cooper S.
- **The Webmotors list is believed make by make.** If one make's file comes out under half its size, the reading is dropped (for
  three days at most): an empty Mini file would have marked every pasted Mini as sold.
- **"Com sinistro" counts like "com leilão".** A 2013 Cooper S "com sinistro no documento" had no warning: after com, possui or consta
  only leilão was looked for. Five ads on the list said it. Both kinds ask 11% less than a clean car (39 and 8 ads), so they share the
  one warning. "Laudo aprovado com apontamento" no longer earns the good sign.
- **Ads that only look for sale.** Chaves na Mao answers a sold car's address with "O veículo desta página foi vendido", far below its
  menus: ten such ads had stayed on the list for up to a week. A Kijiji seller who takes the price away ("please contact") leaves the last
  one with a "Price hidden" warning; it used to pass for today's price (a Civic at $2,000 for four weeks). And an ad no site
  confirmed for two weeks leaves the list until one does (one from CarPages, unseen since 18 November).
- **An empty Autotrader search is empty.** Its page suggests other cars: 55 trucks and SUVs were opened for nothing in a day.
- **The first day of a search is not news.** A search added for a car brings all its ads at once (65 WRXs): only the ones the site
  dates within three days send an alert.

## 26 December 2026 (a page of results, read for the person who opened it)

- **Gustavo opens the page, the app reads it.** No robot visits OLX, Webmotors, Mercado Livre or Marketplace: he selects
  the page and pastes or shares it (`site/js/page.js`). Nothing pasted leaves the phone.
- **Three ways in, because none is certain on a phone.** A copy brings the page's HTML, so each ad has its link and photo,
  but with the styles Chrome writes into it a page weighs 0.4 to 1.3 MB (measured on Autotrader, NaPista and Kijiji) and
  Android gives up near 1 MB. Chrome's Share passes the text alone, up to 100,000 characters (those pages: 4 to 7 KB). The
  bookmark reads the open page itself and hands it over after the `#` of CarWatch's address, which no server sees.
- **A copy is cut by links, a text by its lines.** An ad is the largest piece of the page whose links all lead to one ad.
  In plain text only the order of the lines tells: OLX title, km, year, gearbox, price, town, date; Webmotors title,
  version, years and km, town (UF), price last; Mercado Livre title, price, year, km, town - state; Marketplace price, old
  price, title, town, km (`R$28,000` when Facebook is in English).
- **A price on the wrong car is the one mistake that matters:** it would invent a bargain. Webmotors' order and
  Marketplace's repeat the same lines and differ only at the page's ends, so the site, the ends and the fair prices vote
  (cut in the wrong place, every car gets its neighbour's price, and that shows). When they don't settle it, nothing is
  shown and the whole page is asked for.
- **Unstated gearboxes are priced as manual** (automatics ask 7 to 25% more, so the verdict errs on the careful side), say so,
  and lose half a point. Under 35% of the fair price it isn't a whole car: a part, a down payment, or a price to get calls.
- **Measured** on five real pages of open sites (187 ads, their own data as the answer key) and 168 generated pages in the
  closed sites' layouts (3,566 ads): no wrong price, year or km from a copy or a shared page; pieces cut at random never
  passed unnoticed. **Not tried on the closed sites themselves:** their layouts come from search-engine excerpts. If one
  reads badly, its pasted text is what is needed to fix it.
- **A pasted ad can become a live one** (Gustavo: "grab the info from the ad i pasted and transform it into a live ad"). It gets
  what the ads CarWatch reads itself have, from the page he copied: photos, the seller's words and their warnings, by the
  collector's own rules (a test compares both readers on every saved text). It lives on his phone only.
- **Its price is dated, never presented as current** (his ask: "there should be a note"). The card and the details say from
  which day it is and that it doesn't update by itself; one tap confirms it, or the new price is typed or pasted. One price a
  day is kept, so a typo corrected at once is not a price cut.
- **Webmotors' date is the day an ad was posted, not its last edit.** The index calls it lastmod and CarWatch had read it that
  way; but over 562 ads it follows the ad number (rank correlation 0.9998) and moved for none of them in two days. So it can't
  tell that a price changed; it does tell how long the ad has been up. All 3,263 ads of tracked cars are kept with it
  (`webmotors_up.json`, 38 KB), so commuters, automatics and old ads can be looked up, too.
- **Gone is said carefully.** A pasted ad is gone when it was on that list and no longer is; one never seen there gets no
  verdict, and once a later day's list came without it the details say it can't be followed. Ads were seen to leave for a day and return, so a returning one simply comes back. OLX, Mercado Livre and
  Marketplace publish no such list: the ad says when it was last seen.
- **Measured on real pages:** 12 ad pages of Kijiji, Autotrader, NaPista and Mobiauto, against CarWatch's own data: 11 right in
  every field, warnings included; the twelfth is a dealer's wrong version that only the hidden text gives away.
- **Photos come with the bookmark, not with a copy.** Gustavo's first Webmotors ad (26 Dec) arrived complete but for its photos.
  Real pages showed why: NaPista's and Autotrader's galleries are marked not selectable, so "Select all" leaves them out, and what
  had been read there as photos were trackers and a dealer's logo (now refused). Webmotors' public list names no photos either.
  The bookmark reads the open page, also the photos not swiped to yet, named in the page's own data: 24, 17 and 12 from
  Autotrader, 23, 20 and 10 from NaPista. An ad without photos says so and offers the bookmark.
- **A search with one result** has no neighbour to tell where its ad ends: it came out twice, or with the filters' km ("Within
  65 km") and the footer's car. Its piece is now the smallest one with the price, and a car CarWatch doesn't follow says so. A
  link inside a pasted ad's page counts as its own only when it names the same car and year and stands by no other price.
- **Long shares used to break:** the shared text travels in the address, and the server refuses long ones. The service
  worker now asks for the page without it.

## 24 December 2026 (sites that weren't read)

- **CarWatch is Gustavo's own tool to look for cars, not a product.** It is on GitHub and public only because that is
  free and simple. The store plan (`MVP_PLAN.md`) and the public version wait.
- **New sites by what they add, measured first.** Run through CarWatch's own rules and compared by model, year and km
  with the cars it had: Chaves na Mão, SóCarrão and UsadosBR add 194 enthusiast cars to 438 (the everyday Civics and
  Yaris left out), all with a price. Commuters are not taken from them: the older sites have thousands.
- **Webmotors' cars stay apart.** An address says what the car is, not what it costs, so they get no score, no place in
  the list and no part in the fair price. On 23 Dec: 451 manual enthusiast cars updated in the last six months, more than
  the list had. Ads posted longer ago are left out: some in the index date from 2006.
- **The new sites are read side by side**, a thread and a pace for each, while NaPista and Mobiauto are read: they add
  little to a run that was already near its limit. Search data leads and confirms; each new ad's page is opened once for
  its text and photos.
- **One car, any number of sites.** The cheapest ad leads and the others sit under it. When Mobiauto leads and another
  site has photos, those show: Mobiauto's don't load from Canada (159 cards on that day's list).
- **A site's first day is not news:** its ads don't go out as phone alerts.
- **One set of rules for which car an ad is.** The app's ad reader had its own list, which knew none of the Brazilian
  classics and no car before 1980: of Webmotors' 507 cars it recognized 94. The collector now writes its rules for the app
  (`data/rules_*.json`), `site/js/identify.js` applies the same steps, and a test compares both on every saved ad.
- **Saved ads follow a changed rule** when their model now rules them out by a word and another model claims them. The
  first case: Mobiauto's "Cooper 1.6 S Exclusive" is a Cooper S, and five were priced as a Cooper 1.6.

## 24 December 2026 (the whole market, and prices to trust)

- **Every page of every Autotrader search.** Until today a run read the first three pages, 60 ads, in the site's own
  order, which puts its "top price" ads first: 45 of 722 manual GTIs, 40 of 700 WRXs, and the cheap end of them, so the
  fair prices came out low too. The results carry the whole ad, so reading them all takes fewer visits than opening
  the ads did: a trial run found 1,260 more cars in 38 minutes instead of 61.
- **The model year bounds a search, not the registration.** `fregfrom` / `fregto` (first registration, blank in
  Canada) emptied the searches on 21 Dec; `modelyearfrom` / `modelyearto` works.
- **Nothing is remembered about an Autotrader ad that isn't taken:** the results judge it again every day, so a changed rule
  reaches it at once. Other sites keep their list of rejections, because looking again means opening the ad.
- **A sold ad is opened again for two days, not seven.** Brazil opened 751 of them on every run, over 20 minutes, and all 24
  that came back did so within two days. One that returns later shows up in the search results, and is opened again then.
- **An ad found late is not new.** One that had been up for more than a week when CarWatch first saw it gets no alert, no
  "New" and no place among the week's arrivals, and a model's weekly chart starts again on a day that brought in many.
- **Autotrader's titles stop at the model.** A Type S, Z06, Boxster S or GT3 is "2023 Acura Integra", "2007 Porsche 911":
  the address (the seller's headline and the site's version codes) and the opening of the text tell them apart. A GT3 RS at
  $899,800 was among the Carreras.
- **How a car is sold is part of its fair price.** "Repasse" cars ask about 14% less than alike ones with a warranty: 15% under
  the fair price was never a bargain. Measured from the ads on each run, leaning on what was found on 24 Dec. A Brazilian
  collector plate goes the other way, about 25% more.
- **The new fair price was kept because it misses less on cars it hasn't seen**, the same cars for both: 10.8% to 9.6% for
  Canada's enthusiast cars, 11.4% to 10.0% for Brazil's, 14.6% to 12.5% and 4.0% to 3.6% for commuters.
- **Labels follow the model.** Fixed cut-offs called half the Chevettes bargains or overpriced and hardly any GR86. The
  check: how soon ads leave. In Canada 62% of "great" prices were gone in two weeks, 44% of "good", 26% of "fair".
- **Commuters and enthusiast cars have their own regional levels.** The gap between provinces is three times as wide for an old
  Civic as for an M3; one level for both was wrong for both.
- **A warning is only as good as its negatives.** 13 of 18 "accident" flags in Canada were "no accidents" or a collision
  sensor. Every change to the text rules is checked by reading the ads whose flags change (tests hold the odd ones).
- **The gearbox: words first, then the site's field, then what the car came with.** "Automatic climate control" is no gearbox, and
  a car that never came with an automatic stays manual whatever the form says.
- **The seller gets questions, not an opening offer.** The message asks what the ad leaves open; the offer is one tap away, better
  made after seeing the car. CarWatch never writes to anyone by itself.

## 24 December 2026 (every STI and Lancer Evolution)

- **An STI is told by the site's code or the seller's words, not only by the title.** Autotrader calls them all "Subaru WRX":
  34 STIs, an S209 at $155,209 among them, were filed as VA WRXs. Apart, the WRX's fair price misses by 7.7% instead of 9.7%,
  and the STI's by 5.7%. Parts don't count: "STI wheels", "STI brakes", "swapped in an STi engine".
- **For an Evolution the number counts before the year.** A 1996 can be a III or a IV; without a number the year decides.
  FIPE's single name for three of them ("Evolut. VII/ VIII/ IX") goes by the year.
- **Sharing the name isn't enough:** a 1993 Lancer GSR, an L200 3.2 Evolution (three pickups were listed as Evo X in Brazil),
  a Forester STI and a WRX Type RA stay out. The GC8 WRX that isn't an STI does too.
- **A car that only came with a manual is never turned away for a gearbox nobody stated.** 52 Kijiji ads rejected before that
  rule (Civic Si, STI, Type R) get a second look.
- **A sold car comes back only when its own page opens.** NaPista's search pages can be weeks old: on 24 Dec they brought back 80
  cars whose pages answer "gone".
- **Yesterday's ads can't stop today's update.** Two tests compare the rules with the ads the last run saved (`saved_ads`). They
  must pass after a push; on the daily run, where the code hasn't changed, they only warn. One read the saved ads without
  their text and would have stopped every update from 25 Dec on. Before a merge, all tests also run on the data the next
  run would save, not only on today's.
- **A cheap "Civic Si 1.5" in Brazil is probably an EXL.** Far under FIPE and with a silent text, it is marked and doesn't count
  for the Si's fair price: the only real one looked 70% too dear.

## 23 December 2026 (towards an MVP: docs/MVP_PLAN.md)

- **The 7 Dec freeze is lifted for the MVP.** The target is now a closed Play Store test with real people; features
  that don't serve it still wait.
- **A tap opens the car in the app, not the ad.** The verdict is what CarWatch adds; the ad is one more tap, in a bar
  that stays in view. Save and Share sit next to it.
- **Bottom navigation** (Cars, Picks, Saved, Prices), and nothing above the first car but one row of controls. The
  Manual/Automatic button stays at the top, and Score/Price stays one tap, as before; tapping the pressed one reverses
  the order. Notes about other sites come after the third car.
- **Owner's tools are hidden** until the app is opened once with `?owner=1` (Update now, the run report, groups,
  limits saved through GitHub). Not a secret, only out of the way: they hold nothing private.
- **One script per feature, no build step.** `site/js/*.js` are plain scripts sharing one scope, so the site is still
  just files. The split moved every line unchanged and was checked on 77 screens.
- **The app has its own tests** (`tests/ui`, a phone-sized browser on the current data). They gate publishing when
  something is pushed, not on the daily run: a browser hiccup must not hold back the day's data.
- **Publishing retries, and the watchdog re-runs a failed run once.** On 22 Dec GitHub lost the publish step's files and
  the app stayed a run behind.
- **Web app in an Android shell, not a rewrite.** Same code for the web and the store, and fixes reach testers at once.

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
- **The public version shows only sites that agreed (23 Dec).** The first idea was to leave out Kijiji alone. Reading the
  other sites' terms showed they ask for the same permission, so the build works from a list of sites that said yes,
  empty until one does. It is built at publish time from the same app, so there is one codebase, and the unwanted ads
  are removed before the prices are worked out, not hidden afterwards.
- **The daily updates go on unchanged while the sites are asked (23 Dec).** Gustavo's choice, knowing that Autotrader's
  terms allow no automated access and that NaPista's `robots.txt` leaves out its ad pages. If a site says no, or
  answers 403, its searches stop.
- **Relisted cars (23 Dec).** The same car is the same model, year, gearbox, trim, town and exact km, at most 45 days
  off the market. The price may differ by 20% with an exact km (47,658) but 2% with a round one (110,000), which other
  cars share. Measured on Brazil's 22 Dec list against cars a little apart in km: about 4 of 690 matches would be
  chance. On those lists 549 of Brazil's 3,377 cars had been for sale longer than their ad said, and the ads that
  "left" fell from 3,928 to 2,165: the rest had been posted again or had a second ad. Another site's older ad gives
  the car its date but not its price, because dealers ask different prices per site. Nothing is stored: the match is
  worked out on each run, so the rule can change without repairing data.
- **File split by duty, shared state as `cc.<name>`.** The four parts that are self-contained (FIPE, Bring a Trailer,
  alerts and health, Excel) moved out; the car rules, the daily steps and the export stayed together because they
  share most of the state. Star-imports keep every name reachable as before. Running the file as a script re-imports
  it as a module, so there is one copy of its state. The split was checked by comparing every output before and
  after on the same data.

## Earlier decisions (from the old chat; the first DECISIONS.md was lost on 7 Dec)

- **7 Dec.** Features frozen until a target purchase (car, budget, date) is named. Tests gate every run; health
  alarm and watchdog; 404s stay under the sold-ad safety check; empty searches read weekly; ad texts in their own
  file; the fair price's miss shown per model. (All lost before they were pushed; redone on 21 Dec, above.)
- **30 Nov.** The two countries collect in parallel, 85 minutes each. FA5 automatics in both countries (the FA5 Si
  stays manual). Personal alert limits saved as files through GitHub's new-file page. Cars & Bids dropped.
- **26 Nov.** The same car on two sites shown once; one dealer's reposts in several cities shown once. Canadian FB
  Civic and Yaris automatics. The non-Si FA5 counts as a daily driver. Canada's re-checks share time with new ads;
  ads on today's search pages are opened every other day.
- **23 Nov.** Brazilian FB Civic and Yaris sedan automatics, behind the toggle.
- **22 Nov.** Brazil from NaPista and Mobiauto; FIPE from the free FIPE API; Bring a Trailer sold prices for Canada.
- **18 Nov.** Everything on free services (GitHub Actions, Pages, ntfy); a feasibility probe first.
