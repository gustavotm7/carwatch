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
- **If the bookmark proves awkward on the phone:** one photo at a time, with Chrome's "Copy image" and a Paste photo button on
  the ad (the picture would be kept on the phone).
- **A pasted ad on every device:** ads added in the app live on the phone they were pasted on. The group's sheet already
  carries the basics between devices; photos and text would need a wider sheet.
- **First tries of the page reader** on the real OLX, Webmotors, Mercado Livre and Marketplace. If a site reads badly, the
  text pasted in the chat is enough to fix it.

## Car lists

- **Close to cars on the list, but not on it:** the GC8 WRX that isn't an STI (Canada, two or three at a time), the GD WRX in
  Brazil (Webmotors had five on 24 Dec), the Mustang Shelby GT350 / GT500 and Bullitt.

## Collector

- **SóCarrão's big model pages** (Gol, Uno, Corsa, Ka, Sandero, 208: 7 to 28 pages of 55 ads each) are not read for their
  few GTI, Turbo, GSi, Sport, R.S. and GT cars; the other sites cover those. Read them weekly if the cars matter.

- **The Windows workbook** (`cw_excel.py`, photo downloads, `--done-file`: about 700 lines) only serves CarWatch.xlsm,
  which is not in the repository. If nobody uses it any more, delete it.

- The health check's thresholds (20 unseen, 200 late, 10%, 5 refusals, 30%) are first guesses: revisit after a few
  weeks of reports.
- Resting searches are read weekly from the day they rested; spread them over the week if several rest at once.
- `car_collector.py` is still 2,300 lines: the export (`export_json`, market stats) could be its own file next.
