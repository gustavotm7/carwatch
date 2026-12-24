# Backlog

Open items, roughly by value. Questions for Gustavo first.

The order of work is in `docs/MVP_PLAN.md`; this is everything else.

## Waiting on Gustavo

- **The target purchase** the tool should serve: car, budget, date. It decides which alarms and views matter most.
- **Brazil's commuter automatics** (FA5 / FB Civic, Yaris sedan): keep or drop? They are about 75% of Brazil's data
  (and most of `cars_br_auto.json`).
- **Mercado Livre and Marketplace by their own alerts.** Both can e-mail the new ads of a saved car search (Marketplace
  once e-mail is switched on in its settings). A small Google script in Gustavo's account could read those e-mails and add
  the ads to the group's sheet, which the app already shows with a score. Needs one real e-mail from each to know what it
  holds. OLX only notifies in its app: share the ad to CarWatch from there.
- **A reader for a whole search page.** On a computer, one click on a bookmark could send every ad of an OLX, Mercado Livre,
  Marketplace or Webmotors search to CarWatch, prices included. On a phone it is clumsy: their links open their own apps,
  and Chrome runs a bookmark only from the address bar.

## Car lists

- **Civic Si coupe in two families (Brazil).** 2012-2015 Si coupes can land in `FG4_SI` (its own generation) or in
  `FB_SI` (the split of the FB sedan, `body: coupe`). Saved ads from before `FG4_SI` stay `FB_SI`; new ones go to
  `FG4_SI`, except 2016 cars, which only `FB_SI` covers. Pick one family for the 9th-gen Si coupe (and its years),
  then drop `FB_SI` from `KNOWN_MOVED` in the tests.
- **Mini Cooper 1.6 chassis code.** The `code` rule (`r5[67]`) accepts an ad naming R56 / R57 one year outside
  2011-2013; a 2010 R56 has the older N12 engine. Drop `code` for this family, or set it only where it helps.
- **"Wanted" ads (Canada).** The S2000's `none` list has no `wanted` / `wtb`; Kijiji "Wanted: Honda S2000" posts can
  get through. Add the usual words to the models that lack them.
- **Mini automatic checklist.** The Cooper 1.6 checklist has no item on the 6-speed automatic (the Cooper S and JCW
  lists have one); add it.
- **JCW on the sites.** The Cooper S and JCW are read from the Cooper searches; if NaPista or Mobiauto list the JCW as
  a model of its own, add that search.

## Collector

- **SóCarrão's big model pages** (Gol, Uno, Corsa, Ka, Sandero, 208: 7 to 28 pages of 55 ads each) are not read for their
  few GTI, Turbo, GSi, Sport, R.S. and GT cars; the other sites cover those. Read them weekly if the cars matter.

- **The Windows workbook** (`cw_excel.py`, photo downloads, `--done-file`: about 700 lines) only serves CarWatch.xlsm,
  which is not in the repository. If nobody uses it any more, delete it.

- **Big Autotrader searches.** With the broken year filters gone (22 Dec), the Civic searches list hundreds of ads
  (785 manual, 6,328 automatic) of which a run reads the newest 60. Most are newer Civics the list doesn't track. If
  older ones are missed, read more pages for those searches, or find a working year filter.

- The health check's thresholds (20 unseen, 200 late, 10%, 5 refusals, 30%) are first guesses: revisit after a few
  weeks of reports.
- Resting searches are read weekly from the day they rested; spread them over the week if several rest at once.
- `car_collector.py` is still 2,300 lines: the export (`export_json`, market stats) could be its own file next.
