# CarWatch

Used, mostly manual cars in Canada and Brazil, checked every morning, shown in a phone-friendly web page. Both stores
track the same cars, grouped by brand in the app (tap a brand, then a model):

- **Acura / Honda:** NA1 / NA2 / NA2 facelift NSX, DC2 Integra Type R, DC5 RSX Type-S, AP1 / AP2 S2000, FA5 / FB Civic
  sedan (Si apart), EP3 Civic SiR, FK8 Civic Type R, BB6 Prelude (Type SH apart).
- **BMW:** E30 / E36 / E46 / E9X M3, E39 / E60 M5, E46 330, E91 wagon, Z3 M and Z4 M (roadster and coupe apart),
  E82 1M, E82 135i, E9X 335i, F87 M2 (Competition and CS apart).
- **Chevrolet / Ford / Pontiac:** 5th-gen Camaro SS, C5 / C6 Corvette (Z06 and ZR1 apart), S197 / S550 Mustang GT,
  LS1 / LS2 GTO.
- **Datsun / Nissan / Infiniti:** S30 240Z / 260Z / 280Z, Z32 300ZX (Twin Turbo apart), 350Z, 370Z, R32 / R33 / R34
  Skyline GT-R, Silvia S10 to S15, S13 / S14 240SX, RPS13 180SX, CV35 G35 and CV36 G37 coupes.
- **Mazda:** NA / NB / NC MX-5 (Mazdaspeed apart), FB / FC / FD RX-7 (FC Turbo II apart), SE3P RX-8.
- **Mitsubishi / Subaru:** Z16A 3000GT VR-4, Lancer Evolution I to X (the IX wagon apart), GC8 / GD / GR / VA WRX STI,
  ZC6 BRZ.
- **Porsche:** 986 / 987 Boxster (S and Spyder apart).
- **Toyota / Hyundai:** A70 / A80 Supra (Turbo apart), AW11 / SW20 / ZZW30 MR2 (SW20 Turbo apart), rear-drive AE86,
  JZX100 Chaser, ZN6 86 (and Scion FR-S), Yaris sedan, BK1 / BK2 Genesis Coupe.
- **Brazil adds** its own classics and hot hatches (Gol GTI, Escort XR3, Kadett / Vectra / Corsa GSi, Opala, Uno and
  Marea Turbo, Bravo and Punto T-Jet, Maverick, Puma GT and more) and the 2011-2013 R56 / R57 MINI: Cooper 1.6
  (naturally aspirated N16), Cooper S and John Cooper Works (N18 turbo, JCW on its own chip): see `cars_config_br.json`.

- **Web app:** `https://gustavotm7.github.io/carwatch/` (add it to your phone's home screen).
- **Update now:** Actions tab > **update** > **Run workflow** (or the app's menu, for the owner). A run takes 40
  to 110 minutes (budgets: Canada 85, Brazil 110; Brazil's searches alone take about 30).
- **Daily run:** automatic, in time for the Toronto morning: asked for at 01:17 UTC, since GitHub starts it about
  9 hours late. Nothing runs on your PC.
- **Owner's tools:** open the app once with `?owner=1` and the menu also shows Update now, the last run's report
  (what it found and anything wrong) and groups. `?owner=0` hides them again.
- **Where this is going:** `docs/MVP_PLAN.md`.

## Add a car

Edit `cars_config.json` and push (the GitHub web editor works). Copy a block under `models`, change it, set
`"enabled": true`. The next run starts tracking it. Brazil's list is `cars_config_br.json`, same format.

| Field | What it does |
|---|---|
| `brand` | The make the app groups the model under (Acura NSX in Canada, Honda NSX in Brazil) |
| `make`, `match`, `none` | Words that must / must not be in the ad title or address (regular expressions) |
| `generations` | One per chassis: `years`, the `name` shown in the app (e.g. `AP1 S2000`), `color` |
| `name_by_body` | Optional: name by body, like E90 / E92 / E93 M3 |
| `smg_risk` | `true` if an automated gearbox existed, so the ad text must also say manual |
| `bodies` | Bodies the car came in (first one is the default) |
| `trims` | `[regex, label]` pairs, first match wins |
| `comps` | Optional sold prices from Bring a Trailer: `bat` = results page id(s) of the model, `match` = regex the auction title must contain, `body` = body when the title doesn't say |
| `none_body` | Bodies the listing page states that drop the ad (a hatchback Yaris, a Civic coupe) |
| `base`, `in_text`, `in_desc` | Optional: the title may stop at the `base` car ("2019 Subaru WRX") when the seller's text begins by naming this one (`in_text`) or has words, anywhere, that only this car's ads have (`in_desc`: an STI's DCCD) |
| `split` | Optional: a version priced on its own, with its own chip (FA5 Civic Si, Supra Turbo); `body` forces the body |
| `code` | Optional, per generation: the chassis code in an ad's title (S13, FD, R34) picks that generation at a boundary year |
| `need` | Optional, per generation: a word the ad must have (`evo` for the Evolution I to VII: a 1993 Lancer GSR is another car) |
| `body` | Optional, per generation: the only body it came in (MR2 Spyder: `conv`) |
| `body_as` | Optional, per generation: what a site's body means for it (`{"wagon": "hatch"}`: the GR STI hatchback) |
| `manual_only`, `auto_trims`, `manual_trims` | Optional, per generation: it never came with an automatic, or these versions came only with one (Evo VII GT-A) or only without |
| `confirm`, `doubt_under` | Optional (Brazil): what the text says when it really is that version; under this share of FIPE's price, an ad that doesn't is marked "Version unconfirmed" and stays out of the fair price |
| `bodies` (per generation) | Optional: the only bodies a generation takes, so a model splits by body (Z3 M Roadster / Coupe) or drops a body for some years (the 2012–13 335i sedan is an F30) |
| `recheck` | `true` on the models of a new batch: ads rejected before it whose address names one are opened once more |
| `searches` | Search pages read every day, per site. Autotrader's ask for the years of the model's generations, unless the address has its own (`?modelyearfrom=1994&modelyearto=2001`). Chaves na Mão's carry the search as `brand`, `model`, `transmission`, `minYear`, `maxYear`, `minPrice` |

`sites`, above `models`, holds lists that cover a whole site rather than one car: Craigslist's cities in Canada; UsadosBR's
ads and Webmotors' index in Brazil. Canada reads **Autotrader**, **Kijiji** and **Craigslist**.

## Brazil

Tap the flag next to the name to switch between Canada and Brazil (the app remembers the choice and keeps
filters per country). The Brazil store is in Brazilian Portuguese, numbers and dates included; the Canada store is in
English. The data stays in English inside (flag names, gearbox codes), and the app translates it on screen
(`L(en, pt)` and `FLAG_PT` in `site/js/core.js`). In Brazil the serious flag is "Leilão ou sinistro". The Brazil list comes from `cars_config_br.json`, same format as `cars_config.json`:

- Read every day: **NaPista**, **Mobiauto**, **Chaves na Mão**, **SóCarrão** and **UsadosBR** (data in `data_br/`, app
  data in `site/data/cars_br.json`).
- **Webmotors** blocks automated reading but publishes the address of every ad. CarWatch keeps the tracked cars
  (`data_br/webmotors.json`) and shows them apart, without a price or a score: "453 carros no Webmotors" after the first cars.
- **OLX and Mercado Livre** block automated reading, so each car has one-tap search links (`links` in the config),
  shown after the first cars of the Brazil list and in the menu.
- Prices in R$. The score works the same way, against the other Brazilian cars of the same model.
- Manual only, except the FA5 and FB Civic (not the Si), the Yaris sedan and the R56/R57 Mini Cooper 1.6, Cooper S and John Cooper Works (`allow_auto` in the config): their automatics are
  shown with the Manual | Automatic toggle at the start of the car chips. The app always opens on Manual.
- The Civic Si are their own cars: own chip and own fair price. Brazil's 9th-generation Si only came as a coupe (FG4);
  Canada had it as a sedan (FB Civic Si) and as a coupe.
- Most of the enthusiast cars (S2000, NSX, Genesis Coupe, the Japanese imports, the American V8s, the BMW Z and 1 Series
  cars) are rare in Brazil with a manual gearbox: few ads on the sites read, and no FIPE price. Their OLX,
  Webmotors and Mercado Livre links are in the list, and the ad reader recognizes them.
- On NaPista and Mobiauto, ads seen in the day's searches are confirmed from the search data without opening
  them; automatics are added from the search data and their pages read later for the description.
- Brazilian years are model years (a "2010/2011" car is a 2011).

## How a run works

`.github/workflows/update.yml` runs every morning, on **Run workflow**, and on a push to `carwatch-test` that
changes the collector, a car list, the site, the tests or the workflow. Its jobs:

1. **test**: `python -m pytest`, offline (see Tests below). If it fails, nothing is collected or published. On a push,
   **ui** also runs the app's own tests in a phone-sized browser; if they fail, nothing is published.
2. **collect**, Canada and Brazil side by side: `collector/car_collector.py` reads the search pages, re-checks
   saved ads, opens new ones, writes the day's snapshot and `site/data/*.json`, and commits that country's files.
   A push that changes only the site (or a commit marked `[site-only]`) rebuilds from saved data without visiting
   any site (`--no-network`).
3. **publish** (tries twice): puts `site/` on GitHub Pages, with `app.css` and every `js/*.js` stamped `?v=<commit>` so phones load the
   new ones. It publishes whatever was saved, even if one country failed, but never after failed tests.
4. **alarm**: when any job fails, one ntfy message to the owner topic.

`.github/workflows/watchdog.yml` runs every 6 hours. When the newest **update** run failed, it runs the failed jobs
again, once. When none has finished in 30 hours and none is waiting or running, it starts one and tells the owner.

Autotrader's search pages carry whole ads (price, km, year, gearbox, the seller's text, every photo), 20 to a page:
every page is read, newest first and only for the model years on the car list, and ads are added and re-read without
opening them (`collector/cw_search.py`). What the results don't say, the body (a convertible, a hatchback Yaris), is
asked with the site's own filter. A new ad's page is opened once, for the day it went up, the best prices first;
until then its age is worked out from the ads around it (`listed` ends in `~`). Kijiji's search pages confirm price
and km; a new ad's page is opened for its whole text and photos.

Crawling: a search that found nothing for 7 runs in a row rests: it is read once a week until it lists ads again (`data*/search_rest.json`). An empty search only counts toward rest when its site
listed ads elsewhere that run, so a blocked site never sends its searches to rest.

## Health check and alarms

After each run the collector writes `site/data/health_ca.json` / `health_br.json`: what it re-checked, added and
dropped, refusals by site, minutes per step, and a list of problems. The app shows it in the owner's menu under **Last
update**. When the list is not empty, the run sends **one** ntfy message to the owner topic
`carwatch-owner-uhlmg46hnw` (subscribe to it in the ntfy app). A rebuild that visits no site keeps the last report.

| Alarm | Means | Look at |
|---|---|---|
| No ads added while 20+ unseen waited | New ads were found on the search pages but none could be read or all were rejected | The run log's rejected reasons; a site may have changed its ad pages |
| More than 200 ads not re-checked | The time budget ran out before the re-checks were done | Normal once after a big batch of new cars; if it repeats, raise `--max-minutes` or trim searches |
| FIPE did not answer | Brazil's reference prices were not updated (the cached ones are still used) | The FIPE API's status; it usually comes back by itself |
| Safety check tripped | Over 35% of a site's ads confirmed that day looked sold, 404s included, so none of that site's were marked sold | The site may be blocking or have changed its addresses |
| More than 10% of re-checks unreadable | Ad pages answered but their price could not be read | The site changed its page layout: the parser needs a fix |
| A site refused 5+ requests (403 / 429 / 503) | The site is limiting or blocking the run | Wait, slow down, or drop the site |
| A usually busy search is now empty | A search that had ads in most recent runs returned none (or an error, or Mobiauto ignored it) | The search address in the car list may need updating |
| Live ads fell by more than 30% | Many ads left the list in one run | Usually a site problem rather than a real market move |

## Tests

`python -m pytest` from the repository root (needs `pytest`, `requests`, `openpyxl`, and Node for the page check).
They run offline in about two minutes, before every collection:

- the app's ad reader against the collector: both must name the same car for every saved ad (`tests/test_app_rules.py`);
- each site's reader on answers built the way the site builds them (`tests/test_sites.py`);
- ad titles against the generation they should land in: hand-picked cases, then up to four real ads per generation
  from each country's latest snapshot, through `identify()`, the same step the collector uses for a new ad;
- the car lists: every pattern compiles, families are unique (one family may span two year ranges with one
  colour), every generation has a colour, years and a checklist in `guides.json`, every search and link points at
  a known site;
- an offline rebuild of both countries, `node --check` on the page script, and whole runs against a fake web
  (`tests/fake_web.py`) where every page is empty or answers 404: no ad may be marked sold;
- each alarm of the health check, the sold-ad safety check, search rest, and the fair-price accuracy.

- the app (`node tests/ui/app.test.js`, needs the `playwright` package): first visit, details, saved ads, shared
  links, photo swipes, failed photos, sorting and filters, every screen in both countries, offline.

`probes/site_probe.py` asks a site a question from GitHub's servers (the **probe** workflow). Decisions and their reasons are in `docs/DECISIONS.md`;
open items in `docs/BACKLOG.md`.

## Files

- `collector/car_collector.py` – checks ads, finds new ones, scores them, exports the app's data (also runs on
  Windows; see the Excel version). Parts of it live in `cw_fipe.py` (FIPE), `cw_comps.py` (Bring a Trailer),
  `cw_relist.py` (cars posted again), `cw_search.py` (whole ads from the search pages), `cw_read.py` (what an ad's words
  say: gearbox, warnings, wanted ads, the price behind the price), `cw_price.py` (the fair price, the labels and the
  score), `cw_sites.py` (Chaves na Mão, SóCarrão, UsadosBR, Craigslist), `cw_index.py`
  (Webmotors' index), `cw_alerts.py` (phone alerts, watch lists, health check) and `cw_excel.py` (the
  workbook); they share its state as `cc.<name>`, so copy all the files together.
- `data/`, `data_br/` – daily snapshots (last 8 kept). Each listing carries its price history (`price_hist`) and the
  date the ad went up on the site (`listed`), and up to 12 photos (`photo_id`, then `photo_more`, packed as the part
  of each address that differs); an ad sold or removed more than 14 days ago loses its text and extra photos (its
  flags stay). `comps_bat.csv` holds Bring a Trailer sales (last 3 years, in CAD at the Bank of Canada rate of the sale
  day, `fx_usdcad.csv`). `collector_log.txt` has one line per run, with every search's count. `search_rest.json`:
  the resting searches.
- `site/` – the web app: `index.html`, `app.css`, and one script per feature in `js/` (plain scripts, no build step; they share one scope and load in the order `index.html` lists). `site/data/cars.json` (and `cars_br.json`, and the
  `_auto` files for automatics) is rebuilt every run; the ad texts are in `*_desc.json`, loaded when a car's details
  open; every ad's other photos are in `*_photos.json`, loaded after the list shows (swipe a card's photo sideways;
  "1/12" under it counts them); `health_*.json` is the run's report. `site/data/guides.json` holds the "what to check" lists (edit it by hand).
- `data_br/fipe_cache.json` – FIPE reference prices (Brazil), kept between runs.

Scores, fair prices and flags are guides, not appraisals: flags only catch what the seller wrote.
Sold prices are US auction results (hammer price, before the 5% buyer's fee and import costs); they are shown
next to each car but do not change the score.
CarPages blocks GitHub's servers, so the cloud run reads Autotrader and Kijiji only. Kijiji's keyword searches
return many other cars: what the results say about each is enough to leave those out
without opening them. Each run has a time budget (`--max-minutes`: Canada 85, Brazil 110): when it runs out, the remaining
ads keep their status until the next morning.

### Location filter

Brazil: each car's town is matched to IBGE municipality coordinates (`collector/geo_br.csv`, 5,570 towns) when the
JSON is exported. Canada: Kijiji gives each ad's point, Autotrader its postal code; the towns come from GeoNames
(`geo_ca.csv`, CC BY 4.0, by way of the geonamescache package) and the middle of each postal area from the npm package
zipcodes (`fsa_ca.csv`, BSD). In the app, the row of chips above the list filters by distance from a favourite town
(in Brazil, São Paulo, SP and Teresina, PI come pre-saved). Tap the pin or **Edit** to change the distance
(town only to 400 km) or to add and remove favourites. Favourites are saved on the phone.

### Local prices

Asking prices differ by region (for the same model, km and year, a commuter Civic asks 13% less in Quebec and 17% more
in Alberta; an enthusiast car 4% less and 5% more). The collector measures each state's or province's price level,
commuters apart from enthusiast cars, shrunk toward its region when it has few cars, and fits the fair-price model on
prices corrected for it. It exports a table of towns with each town's gap to the national price (manual and automatic cars).
When a town is picked in the location filter, the app works out the local level from the cars in the radius
(leaning on the state level when there are fewer than 10) and uses the local fair price for the % badge, the score
and sorting. The details show both prices. Settings: `K_AREA` and `AREA_CLIP` in `cw_price.py`.

### Gearbox-aware flags

Automatics are priced only against automatics and lose no points for the gearbox. Clutch flags ("Clutch done",
"Clutch slipping") only apply to manuals; "Gearbox serviced" and "Gearbox problem" apply to both. Ads read before
these flags existed are checked again from their stored text on every run.

### Prices tab

The Prices tab analyses the market for the model chosen in the chips (All: a table of every model
and, in Brazil, the price level by state). Per model: headline numbers, price against km with the fair-price line,
what moves the price (km, year, convertible, from the fair-price fit), price by year, time on sale (ads with a site
listing date only), price changes, the weekly market (shown after 3 weeks of data), ads that left, by state (Brazil)
and the best deals. The Manual/Automatic button switches the analysis too. The collector exports what the app can't
work out from the cars on sale: `market` (per model: fit numbers, weekly ads on sale and price level, stats on ads
that left) and `b_conv`. The convertible effect is only measured when a model is listed both ways.

### Verdict and buying guide

Every ad gets a price label against its fair price: Great, Good, Fair, High, Overpriced, and **Be careful** when it is
far below (often a scam, an auction car, a write-off or a hidden fault). The cut-offs follow how alike the
model's prices are (`score.families[model].deal`): 8% under is a great price for a GR86 and nothing special for a Chevette.

The fair price (`cw_price.py`) is one regression per model on the ads for sale and those that left in the last 90 days:
km, year, version, convertible, price level of the state or province, and how the car is sold ("repasse", rebuilt,
rust, a Brazilian collector plate). What a model's few ads can't tell leans on all models. The price that counts is the
cash price when an ad shows one that needs the dealer's financing.

How good it is: every run, each car is priced by a fit that leaves it out (`score.families[model].err`; `score.err` is the
median over manual models, `score.err_auto` over automatic ones). A car's details show its model's figure next to
the list's. On cars hidden from the fit, 24 December 2026: enthusiast cars 10% in Canada and 12% in Brazil (classics
17 to 48%, everything else 4 to 13%), commuters 12% and 4%.

The car details open with a verdict: the label on a scale, what to offer (open with, good deal at, don't pay over,
from the price cuts seen on that model), the reasons (km against the typical km for the year, version, price cuts,
days listed, flags, FIPE) and **What to check before buying**: each model's known weak points plus the general
steps for the country, every item with its source (`site/data/guides.json`). Prices tab, per model: a buying guide
(which year and version, what to pay, how to negotiate, warning signs), a budget finder (the years and versions
that fit an amount, and the best fair-or-better ads up to it; the list link applies it as the price filter),
the years x km grid (tap a cell for its best ads), the version ladder and a tile map of price levels by state or province. The details
also show similar cars for sale and how the fair price is built.

**Write to the seller** (`site/js/seller.js`) fills a message with the questions the ad leaves open: the price in cash,
the gearbox, the version, accidents, records, and the model's own weak points from its guide. English or French in
Canada (French by default in Quebec), Portuguese in Brazil; copy it, or send it by WhatsApp or text when the ad gives a
number. In **Saved**, **Compare side by side** puts up to four cars in one table with the best number of each line marked.

### FIPE (Brazil)

The collector looks up the FIPE price of each version and model year on sale with the free FIPE API
(`fipe.parallelum.com.br`, 500 requests a day; a run uses at most 300 and only asks for what the cache lacks, so
after the first day a run costs one request until the month changes). Each generation's `fipe` rule in
`cars_config_br.json` says how to find it: brand, a regex on the FIPE model name, whether the ad's version must be
in the name, and how the brand marks automatics when it doesn't say "Aut." (`330iA`). Convertibles only take a
convertible's FIPE entry. The app shows the FIPE price in the verdict and as a tick on its scale, and the Prices tab
has **Preço x Tabela FIPE**: how the ads ask against FIPE, where the fair price sits, how FIPE moved over the
months in the cache, and FIPE, fair and asking prices for the most common years and versions. `--no-fipe` skips it.

### Ads from other sites, and the group

OLX, Mercado Livre, Webmotors and Facebook Marketplace block automated reading, so CarWatch doesn't collect their prices.
Instead, **Check ads** (**Paste** in the top bar, or the menu) takes any ad's link or text: on Android, once CarWatch is
installed, share an ad from those apps and pick CarWatch (`share_target` in `site/manifest.webmanifest`). It reads the
site, model, year, km, price, version, gearbox and town it can find (the model by the collector's own rules, `site/js/identify.js`), you fix the rest, and it shows the same verdict,
fair price and score as any other car, priced where the car is. **Save to my list** keeps it on that phone; **Send to
the group** puts it in a Google Sheet that everyone invited to the group sees in their list (`apps-script/`, set up
once: see `apps-script/README.md`). An ad already in the list opens its details instead.

**A whole page of results** (`site/js/page.js`) goes in the same box. Open a search on the site (**Search them** has one per
car), select all, copy and paste: every car on it that CarWatch follows is listed by score with its fair price, what the
rest were is counted, and a heart keeps a car in your list. Pasting the same search again marks what is new and what got
cheaper; a car already on CarWatch from another site says so. A copy carries each ad's link and photo. Android refuses to
copy very long pages: **Share** the selected text to CarWatch instead (no links), or use the bookmark the app offers, which
sends the open page as it is. When only a piece of a page is pasted and the prices could belong to either neighbour, it
says so and shows nothing. What is pasted stays on the phone.

**One ad's own page**, copied whole, becomes an ad of the list (`adpage.js`, `kept.js`): its photos, the seller's text with the
same warnings and good signs as any other ad (`flags.js`, on the collector's own words, `site/data/words_<ca|br>.json`), town, km,
version, score and what to offer. It stands among the others on that phone, tagged **Added**. CarWatch can't see its price
change, and the card says so ("Price from Dec 26: it doesn't update by itself"): one tap confirms the price, a new one can be
typed in, and pasting the ad or its results page again brings it up to date, with a price history. A Webmotors ad is looked up
each day in the site's own list of ads (`cars_br_up.json`): when it leaves, the ad goes to the Saved tab as gone, and comes
back if it returns. A plain copy doesn't carry the ad's address: the app offers the ads of that car and year on Webmotors'
list to pick from, or takes the link.

**Photos** need the bookmark (Menu, or "Set up the bookmark" on an ad without photos): a gallery that turns with a swipe can't be
selected, so a page copied or shared leaves its photos behind. The bookmark reads the open page instead: every photo of the ad,
its link and its text, in one tap. Used on an ad you already added, it brings the photos to it.

`site/sw.js` keeps the last
copy of the app for offline use, which also lets Chrome offer to install it.
