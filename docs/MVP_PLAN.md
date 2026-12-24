# CarWatch MVP plan

**Waiting since 24 December:** CarWatch is for Gustavo's own use, not a product. Kept for if that changes.

23 December 2026. Goal: put CarWatch in the hands of 12 to 20 real people through the Play Store's closed test, and
learn whether it helps them buy a car.

## The product in one line

Someone who knows little about cars opens CarWatch and learns, in under a minute, **which car is a good deal, what to
offer for it, and what to check before paying**. Everything in the MVP serves that; everything else waits.

## Where the app stands

Strong: daily data that checks itself (4 sites, 5,600 live ads), fair prices with a measured accuracy (about 15%), and
a verdict that says what to offer. Weak, seen through a stranger's eyes:

| Finding (23 Dec audit) | State |
|---|---|
| The first car started 65% (Canada) and 76% (Brazil) down the first screen | Fixed: 21% and 28% |
| Tapping a car left the app; the verdict hid behind a small "i" | Fixed: details open in the app |
| No way to save an ad, or to send one to a friend | Fixed: Saved tab, share links |
| Developer tools in everyone's menu ("Update now: opens GitHub") | Fixed: owner only (`?owner=1`) |
| Everyone landed in Canada; preset towns were Gustavo's | Fixed: country guessed, asked once |
| No test covered the app itself: every bug of 21-22 Dec was found by hand | Fixed: 13 browser tests |
| One failed publish left the app a run behind, unnoticed by the watchdog | Fixed: it retries |
| **Alerts need a second app (ntfy), and personal limits need a GitHub account** | Milestone 2 |
| **No way for a tester to say something is wrong** | Milestone 2 |
| A car taken down and posted again showed as "New, 1 day" (16% of Brazil's cars) | Fixed: its real time on sale |
| Brazil's first page is mostly commuter cars with a 10 | Decision 3 |

## Milestones

**1. Ready for strangers. Done (this branch).** The fixes above, `app.js` split into one script per feature, dead code out.

**2. A reason to come back.** Needs a free Firebase project (decision 2).
- Real push notifications: "your saved Civic dropped R$ 2,000", "sold", "new E46 M3 under your limit". The phone's
  token and choices go in Firestore; the daily run reads them and sends through Firebase Cloud Messaging. No server
  to run. It replaces ntfy and the GitHub limits file.
- "Send feedback" in the menu and on every car ("the price is wrong", "this is not that model"), with the ad attached.
- Relisted cars: recognize the same car (model, year, km, town) and show its real time on sale and price history. **Done.**
- *Done when:* a test phone gets the alert for a price cut in the same morning's data, and feedback reaches Gustavo.

**2b. The version for other people. Built, waiting for decision 1.** Starts in Brazil with the enthusiast cars, commuters
one tap away, no owner tools, sellers' phones taken out. Privacy page, store text and the friends-round kit are in
`docs/launch/`.

**3. In the store.** Android package around this same web app (Trusted Web Activity, made with Bubblewrap), so every
fix reaches testers without a store update. Needs an address of its own: the package is verified through a file at the
root of the domain, which `gustavotm7.github.io/carwatch` can't hold. Store listing, privacy page, icon.
- New personal developer accounts must run a closed test with 12 testers for 14 days in a row before going public, so
  the test we want is also the one Google asks for.
- *Done when:* the app installs from the store on three different phones and passes the test list below.

**4. The test, two weeks.** 12 to 20 people who are really looking for a car, both countries.
- Watch five of them use it for ten minutes without helping. That finds more than any number.
- Fix the top three problems each week; nothing else changes.

## How we decide it worked

Proposed bar, agreed before the test so the answer can't be argued with later:

- 4 of 5 watched people find a good deal, say what they would offer, and why, without help, in under 2 minutes.
- At least 40% open it again in the second week.
- At least 3 people contact a seller about a car they found here.
- No day without fresh data; no wrong model reported twice.

Below that: fix the promise, not the features. Above it: open the test wider and choose what comes next from feedback.

## Decisions for Gustavo

1. **The data, before anyone else gets the app.** Read on 23 December: NaPista, Mobiauto and Autotrader ask for
   permission before their ads are shown elsewhere, as Kijiji does (`docs/launch/PERMISSIONS.md`). **This decides whether there is a
   public product, so it comes before milestone 3 and before sending anyone the link.** The public version is ready and
   shows only the sites that say yes; one yes is enough to start, once the app can run with a single country (small, not built). If none does: an app that checks the ad a person
   pastes, against FIPE and each model's checklist, needs nobody's listings.
2. **A Firebase project** (free plan, your Google account) for alerts and feedback.
3. **One country first?** Recommended: Brazil. FIPE prices, a wider gap between good and bad deals, two sites that
   answer well. Canada keeps running for you. And for its default list: enthusiast cars first, commuters one tap away.
4. **A name and an address.** "CarWatch" is a common name; check it is free, then buy the domain.

## Not in the MVP

Accounts, payments, iPhone, chat with sellers, more countries, more sites, adding cars by free text, a rewrite in a
framework or as a native app. Each one delays the only thing that matters now: strangers using it.

## How we work

What has given consistent results in this project, kept as the rule:

1. **One change at a time, with the test that proves it.** The test must fail on the old code.
2. **Three gates before anything is live:** the data tests, the app tests in a phone-sized browser, and the health
   check after each run.
3. **Check on real data and look at the screens.** Unit tests missed the 21 Dec Autotrader filter that hid 84% of the
   ads; the first real run's health check caught it.
4. **Measure, then decide.** Before and after numbers in every commit that claims an improvement.
5. **Decisions are written down** (`docs/DECISIONS.md`), so nothing is argued twice.

## Test list for each release

New phone, both countries: first visit; find a car; read the verdict; save it; share it; open the ad; come back the next
day; offline; slow network; large text; Android Back everywhere.
