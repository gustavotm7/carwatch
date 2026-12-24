"use strict";
// ---------- ads from other sites: check one, keep it, share it with a group ----------
// An ad shared from another app (Android share menu), pasted, or opened from the group gets the same fair price,
// verdict and score as the cars CarWatch reads itself. Saved ads stay on this phone; group ads live in a Google sheet
// (apps-script/Code.gs) that everyone with the invite reads and, with the code, adds to.
const SITE_OF = [[/(^|\.)olx\.com\.br$/, "olx"], [/(^|\.)mercadoli[vb]re\.com(\.br)?$/, "mercadolivre"], [/(^|\.)webmotors\.com\.br$/, "webmotors"],
  [/(^|\.)icarros\.com\.br$/, "icarros"], [/(^|\.)(facebook\.com|fb\.com|fb\.me)$/, "marketplace"], [/(^|\.)kijiji\.ca$/, "kijiji"],
  [/(^|\.)autotrader\.ca$/, "autotrader"], [/(^|\.)carpages\.ca$/, "carpages"], [/(^|\.)napista\.com\.br$/, "napista"], [/(^|\.)mobiauto\.com\.br$/, "mobiauto"],
  [/(^|\.)chavesnamao\.com\.br$/, "chavesnamao"], [/(^|\.)socarrao\.com\.br$/, "socarrao"], [/(^|\.)usadosbr\.com$/, "usadosbr"], [/(^|\.)craigslist\.org$/, "craigslist"]];
const MODEL_RX = [["FK8", /\bcivic\b.*(type.?r\b|\bfk8\b)|\bfk8\b/], ["EP3", /\bcivic\b.*\b(si.?r|ep3)\b|\bep3\b/],
  ["FA5_SI", /\bcivic\b.*\bsi\b|\bsi\b.*\bcivic\b/], ["FB_SI", /\bcivic\b.*\bsi\b|\bsi\b.*\bcivic\b/],
  ["FA5", /\bcivic\b/], ["FB", /\bcivic\b/], ["YARIS_S", /\byaris\b/],
  ["R56_JCW", /\bmini\b.*\b(jcw|john|works)\b/], ["R56_S", /\bmini\b.*\bcooper s\b/],
  ["R56_COOPER", /\bmini\b.*\bcooper\b(?!.*\b(s|sd|d|jcw|works|countryman|clubman|paceman|roadster|coupe)\b)/],
  ["S2K_AP1", /\bs ?2000\b/], ["S2K_AP2", /\bs ?2000\b/], ["GC_BK1", /\bgenesis\b.*\bcoup|\bcoup.*\bgenesis\b/], ["GC_BK2", /\bgenesis\b.*\bcoup|\bcoup.*\bgenesis\b/],
  ["NSX_NA1", /\bnsx\b/], ["NSX_NA2", /\bnsx\b/], ["NSX_NA2F", /\bnsx\b/],
  ["A80_TT", /\bsupra\b.*(twin.?turbo|\btt\b|2jz.?gte|\bturbo\b|\brz\b|\bgz\b)|(twin.?turbo|2jz.?gte|\bturbo\b).*\bsupra\b/], ["A80", /\bsupra\b/],
  ["A70_TT", /\bsupra\b.*(turbo|7m.?gte|1jz)|(turbo|7m.?gte).*\bsupra\b/], ["A70", /\bsupra\b/],
  ["RX7_FC_T2", /\brx.?7\b.*(turbo|\btii\b)|(turbo|\btii\b).*\brx.?7\b/], ["RX7_FB", /\brx.?7\b/], ["RX7_FC", /\brx.?7\b/], ["RX7_FD", /\brx.?7\b/],
  ["RX8", /\brx.?8\b/],
  ["GTR_R32", /\bgt.?r\b.*(skyline|\br3[234]\b)|(skyline|\br3[234]\b).*\bgt.?r\b/], ["GTR_R33", /\bgt.?r\b.*(skyline|\br3[234]\b)|(skyline|\br3[234]\b).*\bgt.?r\b/],
  ["GTR_R34", /\bgt.?r\b.*(skyline|\br3[234]\b)|(skyline|\br3[234]\b).*\bgt.?r\b/],
  ["MR2_SW20T", /\bmr.?2\b.*\bturbo\b|\bturbo\b.*\bmr.?2\b/], ["MR2_ZZW30", /\bmr.?2\b.*spyder|spyder.*\bmr.?2\b|\bmr.?s\b/],
  ["MR2_AW11", /\bmr.?2\b/], ["MR2_SW20", /\bmr.?2\b/], ["MR2_ZZW30", /\bmr.?2\b/],
  ["AE86", /\bae.?86\b|trueno|levin|corolla.*\b(gt.?s|sr.?5)\b/],
  ["S10", /\bs[iy]lvia\b/], ["S110", /\bs[iy]lvia\b/], ["S12", /\bs[iy]lvia\b/], ["S13", /\bs[iy]lvia\b/], ["S14", /\bs[iy]lvia\b/], ["S15", /\bs[iy]lvia\b/],
  ["E30M3", /\bm3\b/], ["E36M3", /\bm3\b/], ["E46M3", /\bm3\b/], ["E9XM3", /\bm3\b/], ["E39M5", /\bm5\b/], ["E60M5", /\bm5\b/],
  ["E91", /\b(wagon|touring|sport ?wagon|perua)\b/], ["E46_330", /\b330 ?c?i?\b/], ["Z350", /\b350 ?z\b/], ["Z370", /\b370 ?z\b/],
  ["MX5_NB_MS", /\b(mx.?5|miata)\b.*mazda.?speed|mazda.?speed.*\b(mx.?5|miata)\b/],
  ["MX5_NA", /\b(mx.?5|miata|eunos)\b/], ["MX5_NB", /\b(mx.?5|miata)\b/], ["MX5_NC", /\b(mx.?5|miata)\b/],
  ["Z3M_C", /\b(z.?3.?m|m)\b.?coup/], ["Z4M_C", /\b(z.?4.?m|m)\b.?coup/], ["Z3M_R", /\bz.?3.?m\b|\bm.?roadster\b/], ["Z4M_R", /\bz.?4.?m\b|\bm.?roadster\b/],
  ["B987SP", /\bboxs?ter\b.*\bspyder\b/], ["B986S", /\bboxs?ter.?s\b/], ["B987S", /\bboxs?ter.?s\b/], ["B986", /\bboxs?ter\b/], ["B987", /\bboxs?ter\b/],
  ["ITR_DC2", /\bintegra\b.*(type.?r\b|\bitr\b)|\bitr\b/], ["RSX_S", /\brsx\b.*type.?s\b|\brsx.?s\b/],
  ["BB6_SH", /\bprelude\b.*(type.?sh|\bsh\b)/], ["BB6", /\bprelude\b/],
  ["Z32_TT", /\b(300.?zx|fairlady.?z)\b.*(twin.?turbo|\btt\b|\bturbo\b)|twin.?turbo.*\b300.?zx\b/], ["Z32", /\b300.?zx\b|\bfairlady.?z\b/],
  ["VR4", /\b3000.?gt\b.*\bvr.?4\b|\bvr.?4\b.*\b3000.?gt\b|mitsubishi.?gto\b/],
  ["EVOX", /\bevo(lution)?.?(x|10)\b/], ["EVO9", /\bevo(lution)?.?(ix|9)\b/], ["EVO8", /\bevo(lution)?.?(viii|8)\b/],
  ["EVO8", /\blancer.?evo/], ["EVO9", /\blancer.?evo/], ["EVOX", /\blancer.?evo/],
  ["STI_GD", /\b(wrx|impreza|subaru)\b.*\bsti\b|\bsti\b.*\b(wrx|impreza)\b/], ["STI_GR", /\b(wrx|impreza|subaru)\b.*\bsti\b|\bsti\b.*\b(wrx|impreza)\b/],
  ["JZX100", /\bchaser\b/], ["S13_240", /\b240.?sx\b/], ["S14_240", /\b240.?sx\b/], ["RPS13", /\b180.?sx\b/],
  ["ZN6", /\b(toyota|scion|gt).?86\b|\bfr.?s\b/], ["ZC6", /\bbrz\b/],
  ["S30_240", /\b240.?z\b/], ["S30_260", /\b260.?z\b/], ["S30_280", /\b280.?z\b/],
  ["G35C", /\bg.?35\b/], ["G37C", /\bg.?37s?\b|\bq.?60\b/],
  ["E82_1M", /\bbmw\b.*\b1.?m\b|\b1.?series.?m\b|\b1m.?coup/], ["E82_135", /\b135.?is?\b/], ["E9X_335", /\b335.?is?\b/],
  ["M2CS_F87", /\bm2\b.*\bcs\b/], ["M2_F87", /\bm2\b/], ["M2C_F87", /\bm2\b/],
  ["S197_46", /\bmustang\b.*\bgt\b|\bgt\b.*\bmustang\b/], ["S197_50", /\bmustang\b.*\bgt\b|\bgt\b.*\bmustang\b/], ["S550", /\bmustang\b.*\bgt\b|\bgt\b.*\bmustang\b/],
  ["CAM5_SS", /\bcamaro\b/],
  ["C6ZR1", /\bzr.?1\b/], ["C5Z06", /\b(corvette|vette)\b.*\bz.?06\b|\bz.?06\b.*\bcorvette\b/], ["C6Z06", /\b(corvette|vette)\b.*\bz.?06\b|\bz.?06\b.*\bcorvette\b/],
  ["C5", /\b(corvette|vette)\b/], ["C6", /\b(corvette|vette)\b/], ["GTO_LS1", /\bgto\b/], ["GTO_LS2", /\bgto\b/]];
const plain = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const hashId = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return "sh" + h.toString(36).padStart(7, "0"); };
function cleanUrl(u) {                           // the same ad shared twice gives the same address: no tracking, no anchor
  try {
    const x = new URL(String(u).trim());
    if (!/^https?:$/.test(x.protocol)) return null;
    const fb = x.pathname.match(/\/marketplace\/item\/(\d+)/);
    if (fb) return "https://www.facebook.com/marketplace/item/" + fb[1];
    return (x.protocol + "//" + x.hostname.replace(/^(www|m)\./, "") + x.pathname).replace(/\/+$/, "").toLowerCase();
  } catch (e) { return null; }
}
function allNames() {                            // every model this store tracks, manual or automatic
  const seen = new Map();
  for (const d of [MAN_DATA, AUTO_DATA, DATA]) for (const n of [...(d?.names || []), ...(d?.names_all || [])]) if (!seen.has(n.name)) seen.set(n.name, n);
  return [...seen.values()];
}
function bodiesOf(name) {                        // bodies seen for a model, most common first; else the ones it came in
  const cnt = {};
  for (const d of [MAN_DATA, AUTO_DATA]) for (const c of (d?.cars || [])) if (c.name === name && c.body) cnt[c.body] = (cnt[c.body] || 0) + 1;
  const seen = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a]);
  return seen.length ? seen : [...((allNames().find(n => n.name === name) || {}).bodies || [])];
}
function loadTowns() {
  if (TOWNS || COUNTRY !== "BR") return Promise.resolve(TOWNS);
  return fetch("data/geo_br.json").then(r => r.json()).then(d => (TOWNS = d)).catch(() => null);
}
function findTown(raw, ufHint) {                 // "Campinas - SP" / "Campinas, SP" in the ad text, or the town in a site's own state
  if (!TOWNS || !raw) return null;
  const w = " " + plain(raw).replace(/[^a-z0-9]+/g, " ") + " ";
  let best = null;
  for (const t of TOWNS) {
    const tn = plain(t[0]).replace(/[^a-z0-9]+/g, " ").trim();
    if (tn.length < 4 || !w.includes(" " + tn + " ")) continue;
    const s = (w.includes(" " + tn + " " + t[1].toLowerCase() + " ") ? 2 : 0) + (ufHint && t[1] === ufHint ? 1 : 0) + tn.length / 100;
    if (s >= 1 && (!best || s > best.s)) best = {t, s};
  }
  return best ? {name: best.t[0] + ", " + best.t[1], geo: [best.t[2], best.t[3]]} : null;
}
function parseAd(title, text, url) {             // what an ad's link and text say: site, model, year, km, price, version, gearbox
  const raw = [title, text, url].filter(Boolean).join(" ");
  const link = (String(url || "").match(/https?:\/\/[^\s"'<>]+/i) || raw.match(/https?:\/\/[^\s"'<>]+/i) || [])[0] || "";
  let host = "", path = "";
  try { const u = new URL(link); host = u.hostname.replace(/^(www|m)\./, ""); path = decodeURIComponent(u.pathname); } catch (e) {}
  const site = (SITE_OF.find(([rx]) => rx.test(host)) || [null, host])[1];
  const country = /\.br$/.test(host) ? "BR" : /\.ca$/.test(host) ? "CA" : null;
  const prose = raw.replace(/https?:\/\/\S+/g, " ");
  const words = plain(prose + " " + path.replace(/[\/_.-]+/g, " "));
  const ys = allNames().flatMap(n => n.years || []), y0 = Math.min(...ys) - 1, y1 = Math.max(...ys) + 1;
  let year = null;
  const pair = plain(prose + " " + path).match(/\b((?:19|20)\d\d) ?[\/-] ?((?:19|20)\d\d)\b/);         // "2014/2015": model year
  if (pair && +pair[2] - +pair[1] >= 0 && +pair[2] - +pair[1] <= 1) year = +pair[2];
  else year = [...words.matchAll(/\b(19[89]\d|20[0-3]\d)\b/g)].map(m => +m[1]).find(v => v >= y0 && v <= y1) || null;
  const br = (country || COUNTRY) === "BR";
  const pm = prose.match(br ? /R\$\s?(\d{1,3}(?:\.\d{3})+|\d{4,})(?:,\d{2})?/i : /\$\s?(\d{1,3}(?:,\d{3})+|\d{4,})(?:\.\d{2})?/);
  const price = pm ? +pm[1].replace(/[.,]/g, "") : null;
  const kmM = words.match(/\b(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?) ?(mil|k)? ?(km|kms|quilometros)\b/);
  let km = kmM ? (kmM[2] ? parseFloat(kmM[1].replace(",", ".")) * 1000 : +kmM[1].replace(/[.,]/g, "")) : null;
  if (!(km > 0 && km < 1e6)) km = null;
  const names = allNames(), fit = n => !year || (year >= n.years[0] && year <= n.years[1]);
  const fam = (MODEL_RX.find(([f, rx]) => rx.test(words) && names.some(n => n.family === f && fit(n))) || [])[0];
  const body = /\b(conversivel|cabrio|cabriolet|convertible|roadster)\b/.test(words) ? "conv" : /\b(sedan|seda|4p|4 portas)\b/.test(words) ? "sedan"
    : /\b(coupe|cupe|2p|2 portas)\b/.test(words) ? "coupe" : /\b(wagon|touring|perua)\b/.test(words) ? "wagon"
    : /\b(hatch|hatchback|liftback|fastback|3p|5p|3 portas|5 portas)\b/.test(words) ? "hatch" : "";
  const cands = names.filter(n => n.family === fam && fit(n));
  const name = (cands.find(n => body && bodiesOf(n.name)[0] === body) || cands[0] || {}).name || "";
  const gear = /\b(aut|automatico|automatica|automatic|cvt)\b/.test(words) ? "a" : /\b(manual|mec|mecanico)\b/.test(words) ? "m" : (AUTO ? "a" : "m");
  const mk = fam ? fam + (gear === "a" ? "|auto" : "") : "";
  const version = Object.keys((DATA.score.versions || {})[mk] || {}).sort((a, b) => b.length - a.length)
    .find(v => new RegExp("(^|[^a-z0-9])" + plain(v).replace(/[^a-z0-9]+/g, " ") + "([^a-z0-9]|$)").test(words)) || "";
  const ufHint = (host.match(/^([a-z]{2})\.olx\.com\.br$/) || [])[1]?.toUpperCase() || "";
  const kj = path.match(/^\/v-[^/]+\/([a-z-]+)-([a-z]{2})\//);                  // Kijiji: /v-cars-trucks/kingston-on/...
  const town = kj ? {name: kj[1].split("-").map(w => w[0].toUpperCase() + w.slice(1)).join(" ") + ", " + kj[2].toUpperCase(), geo: null} : null;
  const short = String(title || prose).replace(/\s+/g, " ").trim().slice(0, 140);
  return {url: link, site, host, country, title: short, year, km, price, name, gear, version, body: body && name && bodiesOf(name).includes(body) ? body : "",
          town, ufHint, raw: prose};
}

// saved ads (this phone) and the group's ads (the Google sheet), as cars the list understands
const groupCfg = () => lsGet("cw-group", {}) || {};
const mineAds = () => lsGet("cw-mine-" + COUNTRY, []) || [];
const feedAds = () => (lsGet("cw-feed-" + COUNTRY, {}) || {}).ads || [];
let SHARED_VER = 0, SHARED_CACHE = {key: "", cars: []}, INSTALL = null;
function adToCar(a, origin) {
  const n = allNames().find(x => x.name === a.name) || allNames().find(x => x.family === a.family);
  const year = +a.year || null, price = +a.price || null;
  if (!n || !year || !price) return null;
  const trans = a.gear === "a" ? "a" : "m";
  const first = String(a.added || new Date().toISOString()).slice(0, 10), last = String(a.updated || a.added || first).slice(0, 10);
  const c = {id: a.id || "sh-eval", name: n.name, family: n.family, year, km: +a.km || null, price, trim: a.version || "", trans,
    body: a.body || bodiesOf(n.name)[0] || "coupe", place: a.city ? a.city + (a.uf ? ", " + a.uf : "") : a.uf || "",
    geo: a.lat !== "" && a.lat != null && a.lon !== "" && a.lon != null && isFinite(+a.lat) ? [+a.lat, +a.lon] : null,
    url: a.url || "", source: a.site || "", photos: [], red: [], green: [], flags_read: false, note: a.title || "", desc: "",
    first_seen: first, last_seen: last, verified: last, days: Math.max(0, Math.round((Date.now() - asDate(first)) / DAY)), days_src: "tracked",
    shared: origin === "group", mine: origin === "mine"};
  if (!c.km) { const tk = typicalKm(n.name, year); c.km = tk ? Math.round(tk / 1000) * 1000 : null; c.km_guess = true; }
  const mk = mkOfCar(c), m = DATA.market?.[mk]?.model;
  if (m && c.km != null) {                       // the collector's maths: national fair price, % under it, confidence, score
    c.fair = Math.round(fairAt(mk, year, c.km, verOf(c), c.body === "conv") / 100) * 100;
    c.vs_fair = 1 - price / c.fair;
    c.conf = Math.round(m[3] / (m[3] + 5) * 100) / 100;
    c.sr = DATA.score.base + pricePart(c.vs_fair) / DATA.score.pct_per_point * c.conf;
    c.score = Math.round(Math.max(0, Math.min(10, c.sr)) * 10) / 10;
  } else c.fair = c.vs_fair = c.conf = c.sr = c.score = null;
  const S = DATA.fipe?.series;
  if (S) for (const k of [`${n.family}|${verOf(c) || ""}|${trans}|${year}`, `${n.family}||${trans}|${year}`].map(k => k + (c.body === "conv" ? "|conv" : ""))) {
    if (S[k]) { const h = S[k].hist; c.fipe = h[h.length - 1][1]; c.fipe_k = k; break; }
  }
  return c;
}
function sharedCars() {                          // saved and group ads for the current gearbox; the group copy wins
  if (!DATA) return [];
  const key = COUNTRY + "|" + SHARED_VER + "|" + (AUTO ? "a" : "m");
  if (SHARED_CACHE.key !== key) {
    const by = new Map(), cut = Date.now() - 60 * DAY;
    for (const a of mineAds()) { const c = adToCar(a, "mine"); if (c) by.set(c.id, c); }
    for (const a of feedAds()) {
      if (a.country !== COUNTRY || a.status === "gone" || new Date(a.updated || a.added) < cut) continue;
      const c = adToCar(a, "group");
      if (c) { c.mine = by.has(c.id); by.set(c.id, c); }
    }
    SHARED_CACHE = {key, cars: [...by.values()]};
  }
  return SHARED_CACHE.cars.filter(c => AUTO ? c.trans === "a" : c.trans !== "a");
}
const carById = id => findIn(DATA, id) || SHARED_CACHE.cars.find(c => c.id === id);
function loadFeed() {                            // the group's ads, refreshed in the background after the list shows
  const g = groupCfg();
  if (!g.url) return;
  const want = COUNTRY, ctl = new AbortController();
  setTimeout(() => ctl.abort(), 15000);
  fetch(g.url + (g.url.includes("?") ? "&" : "?") + "country=" + COUNTRY, {signal: ctl.signal})
    .then(r => r.json()).then(d => {
      if (want !== COUNTRY || !d || !d.ok) return;
      const before = JSON.stringify(feedAds());
      lsSet("cw-feed-" + COUNTRY, {at: Date.now(), ads: d.ads || []});
      if (JSON.stringify(d.ads || []) === before) return;
      SHARED_VER++;
      if (state.tab === "list" && window.scrollY < 300 && $("#layer").hidden) render();
    }).catch(() => {});
}
function groupPost(body) {                       // plain-text body: Apps Script answers without a CORS pre-check
  const g = groupCfg();
  if (!g.url || !g.code) return Promise.reject(new Error("nogroup"));
  return fetch(g.url, {method: "POST", body: JSON.stringify({...body, code: g.code})}).then(r => r.json());
}
const groupErr = e => ({code: L("The group code is wrong: check it in Menu > Group.", "Código do grupo errado: confira em Menu > Grupo."),
  invalid: L("Something in the ad doesn't look right: check the link, year, km and price.", "Algo no anúncio não parece certo: confira o link, ano, km e preço."),
  full: L("The group's sheet is full.", "A planilha do grupo está cheia."), missing: L("This ad is no longer in the group.", "Este anúncio não está mais no grupo."),
  nogroup: L("Join a group first: Menu > Group.", "Entre em um grupo primeiro: Menu > Grupo.")}[e] ||
  L("Couldn't reach the group. Check the connection and try again.", "Não foi possível falar com o grupo. Confira a conexão e tente de novo."));

// the "Check an ad" sheet
let EV = null;
function evalSheet(ad) {
  EV = Object.assign({id: "", url: "", site: "", host: "", title: "", name: "", year: "", km: "", price: "", version: "", gear: AUTO ? "a" : "m",
                      body: "", town: null, ufHint: "", raw: ""}, ad || {});
  if (EV.name && !EV.body) EV.body = bodiesOf(EV.name)[0] || "";
  paintEval();
  if (COUNTRY === "BR" && !EV.town && EV.raw) loadTowns().then(() => {
    const t = findTown(EV.raw, EV.ufHint);
    if (t && EV && !EV.town && $("#evTown")) { EV.town = t; $("#evTown").value = t.name; paintOut(); }
  });
}
function evRecord() {
  const n = allNames().find(x => x.name === EV.name), tn = EV.town?.name || "";
  return {id: EV.id || (EV.url ? hashId(cleanUrl(EV.url) || EV.url) : "sh" + Date.now().toString(36)), country: COUNTRY, site: EV.site || "", url: EV.url || "",
    name: EV.name, family: n?.family || "", year: +EV.year || "", km: +EV.km || "", price: +EV.price || "", version: EV.version || "", gear: EV.gear,
    body: EV.body || "", city: tn.split(",")[0].trim(), uf: (tn.split(",")[1] || EV.ufHint || "").trim(),
    lat: EV.town?.geo?.[0] ?? "", lon: EV.town?.geo?.[1] ?? "", title: EV.title || ""};
}
function evalOut() {
  const n = allNames().find(x => x.name === EV.name);
  if (!n) return `<p class="none">${L("Choose the model to see the verdict.", "Escolha o modelo para ver o veredito.")}</p>`;
  if (!EV.year || !EV.price) return `<p class="none">${L("Fill in the year and the price to see the verdict.", "Preencha o ano e o preço para ver o veredito.")}</p>`;
  if (EV.year < n.years[0] || EV.year > n.years[1])
    return `<p class="none">${L(`CarWatch tracks the ${esc(n.name)} from ${n.years[0]} to ${n.years[1]}: check the year or the model.`,
                                `O CarWatch acompanha o ${esc(n.name)} de ${n.years[0]} a ${n.years[1]}: confira o ano ou o modelo.`)}</p>`;
  const c = adToCar(evRecord(), "eval");
  if (!c || !c.fair) return `<p class="none">${L("Not enough cars of this model to estimate a fair price.", "Poucos carros deste modelo para estimar um preço justo.")}</p>`;
  const notes = [];
  if (c.km_guess) notes.push(L(`Km not given: using the typical km for a ${c.year} (${kmFmt(c.km)}).`, `Km não informada: usei a km típica de um ${c.year} (${kmFmt(c.km)}).`));
  let show = c;
  const a = EV.town?.geo ? areaLevel(EV.town, LOC.radius) : null;
  if (a && Math.abs(a.lv) > .001) {              // priced where the car is, not where you are
    const lf = Math.round(c.fair * Math.exp(a.lv) / 100) * 100;
    show = {...c, fair: lf, vs_fair: 1 - c.price / lf};
    notes.push(L(`Fair price for ${esc(EV.town.name)}, where prices are ${levelTxt(a.lv)}.`, `Preço justo de ${esc(EV.town.name)}, onde os preços estão ${levelTxt(a.lv)}.`));
  }
  return verdictHTML(show) + (notes.length ? `<p class="fine">${notes.join(" ")}</p>` : "") + compareStrip(show);
}
const paintOut = () => { if ($("#evOut")) $("#evOut").innerHTML = evalOut(); };
function paintEval(msg = "", show = false) {
  const names = allNames(), n = names.find(x => x.name === EV.name), fam = n?.family;
  const hasAuto = !!(fam && DATA.market?.[fam + "|auto"]), hasMan = !!(fam && DATA.market?.[fam]);
  if (fam && EV.gear === "a" && !hasAuto) EV.gear = "m";
  if (fam && EV.gear === "m" && !hasMan && hasAuto) EV.gear = "a";
  const vers = fam ? Object.keys((DATA.score.versions || {})[fam + (EV.gear === "a" ? "|auto" : "")] || {}).sort() : [];
  if (EV.version && !vers.includes(EV.version)) EV.version = "";
  const bodies = n ? bodiesOf(n.name) : [];
  if (bodies.length && !bodies.includes(EV.body)) EV.body = bodies[0];
  const site = SITES[EV.site] || {label: EV.host || ""}, g = groupCfg();
  const known = !!EV.id && mineAds().some(a => a.id === EV.id);
  const tk = n && EV.year ? typicalKm(n.name, +EV.year) : null;
  const towns = [...(LOC.active ? [LOC.active] : []), ...LOC.favs].filter((t, i, a) => a.findIndex(x => x.name === t.name) === i).slice(0, 4);
  openSheet(`
    <h2>${L("Check an ad", "Avaliar anúncio")}</h2>
    <p class="sub">${EV.url ? `${site.label ? L(`From ${esc(site.label)}.`, `Site: ${esc(site.label)}.`) + " " : ""}<a href="${esc(EV.url)}" target="_blank" rel="noopener">${L("Open the ad", "Abrir o anúncio")}</a>`
      : L("Paste the link or the text of an ad from any site (OLX, Mercado Livre, Webmotors, Marketplace...). On Android you can also share it straight to CarWatch.",
          "Cole o link ou o texto de um anúncio de qualquer site (OLX, Mercado Livre, Webmotors, Marketplace...). No Android, dá para compartilhar direto para o CarWatch.")}</p>
    ${EV.url ? "" : `<div class="evpaste"><textarea id="evPaste" rows="3" placeholder="${L("Paste here", "Cole aqui")}" aria-label="${L("Ad link or text", "Link ou texto do anúncio")}"></textarea>
      <button id="evRead" type="button">${L("Read", "Ler")}</button></div>`}
    <div class="evform">
      <label class="wide">${L("Model", "Modelo")}<select id="evName"><option value="">${L("Choose", "Escolha")}</option>${(by => Object.keys(by).sort((a, b) => a.localeCompare(b)).map(b =>
        `<optgroup label="${esc(b)}">${by[b].map(x => `<option value="${esc(x.name)}" ${x.name === EV.name ? "selected" : ""}>${esc(x.name)} (${x.years[0]}–${x.years[1]})</option>`).join("")}</optgroup>`).join(""))(
        names.reduce((by, x) => ((by[x.brand || ""] ||= []).push(x), by), {}))}</select></label>
      <label>${L("Year", "Ano")}<input id="evYear" inputmode="numeric" maxlength="4" autocomplete="off" value="${EV.year || ""}"></label>
      <label>Km<input id="evKm" inputmode="numeric" autocomplete="off" value="${EV.km ? nf(+EV.km) : ""}" placeholder="${tk ? L("typical ", "típica ") + nf(Math.round(tk / 1000) * 1000) : ""}"></label>
      <label class="wide">${L("Price", "Preço")} (${CUR().sym.trim()})<input id="evPrice" inputmode="numeric" autocomplete="off" value="${EV.price ? nf(+EV.price) : ""}"></label>
      ${vers.length ? `<label>${L("Version", "Versão")}<select id="evVer"><option value="">${L("Not sure", "Não sei")}</option>${vers.map(v =>
        `<option ${v === EV.version ? "selected" : ""}>${esc(v)}</option>`).join("")}</select></label>` : ""}
      ${bodies.length > 1 ? `<label>${L("Body", "Carroceria")}<select id="evBody">${bodies.map(b => `<option value="${esc(b)}" ${b === EV.body ? "selected" : ""}>${BD()[b] || esc(b)}</option>`).join("")}</select></label>` : ""}
      ${hasAuto && hasMan ? `<div class="wide opt-group" role="group" aria-label="${L("Gearbox", "Câmbio")}">${[["m", "Manual"], ["a", L("Automatic", "Automático")]].map(([v, l]) =>
        `<button class="opt" type="button" data-evgear="${v}" aria-pressed="${EV.gear === v}">${l}</button>`).join("")}</div>` : ""}
      <label class="wide">${L("Town", "Cidade")}<input id="evTown" ${COUNTRY === "BR" ? 'list="evTowns"' : ""} autocomplete="off" value="${esc(EV.town?.name || "")}"
        placeholder="${L("Where the car is, e.g. Kingston, ON", "Onde o carro está, ex.: Campinas, SP")}"></label>
      ${COUNTRY === "BR" ? `<datalist id="evTowns"></datalist>` : ""}
      ${towns.length ? `<div class="wide opt-group">${towns.map(t => `<button class="opt" type="button" data-evtown="${esc(t.name)}" aria-pressed="${EV.town?.name === t.name}">${esc(t.name)}</button>`).join("")}</div>` : ""}
    </div>
    <div id="evOut">${evalOut()}</div>
    <div class="sheet-actions">
      <button id="evSave" type="button">${known ? L("Update my copy", "Atualizar minha cópia") : L("Save to my list", "Salvar na minha lista")}</button>
      ${g.url && g.code ? `<button class="go" id="evSend" type="button">${L("Send to the group", "Enviar ao grupo")}</button>` : ""}
    </div>
    <p class="addmsg" id="evMsg" role="status">${esc(msg)}${show ? ` <button class="linkbtn" id="evShow" type="button">${L("See it in the list", "Ver na lista")}</button>` : ""}</p>
    <p class="fine">${g.url && g.code ? L("Saved ads stay on this phone. Group ads show for everyone in your group.", "Anúncios salvos ficam só neste aparelho. Os do grupo aparecem para todos do seu grupo.")
      : L("Saved ads show in your list and in the Saved tab, with a score, on this phone only.", "Anúncios salvos aparecem na lista e na aba Salvos, com nota, só neste aparelho.")}</p>`, L("Check an ad", "Avaliar anúncio"));
  if ($("#evShow")) $("#evShow").onclick = () => {      // the list of the ad's gearbox, filtered to its model
    const want = EV.gear === "a";
    state.tab = "saved";
    closeSheet();
    if (want !== AUTO && MAN_DATA?.auto_file) setAuto(want); else { window.scrollTo({top: 0}); render(); }
  };
  const digits = v => +String(v).replace(/\D/g, "") || "";
  const onNum = (id, key) => $(id).oninput = e => { EV[key] = digits(e.target.value); paintOut(); };
  onNum("#evYear", "year"); onNum("#evKm", "km"); onNum("#evPrice", "price");
  $("#evYear").onchange = () => paintEval();                                    // the typical km follows the year
  $("#evName").onchange = e => { EV.name = e.target.value; EV.body = ""; paintEval(); };
  if ($("#evVer")) $("#evVer").onchange = e => { EV.version = e.target.value; paintOut(); };
  if ($("#evBody")) $("#evBody").onchange = e => { EV.body = e.target.value; paintOut(); };
  document.querySelectorAll("[data-evgear]").forEach(b => b.onclick = () => { EV.gear = b.dataset.evgear; paintEval(); });
  document.querySelectorAll("[data-evtown]").forEach(b => b.onclick = () => {
    EV.town = [LOC.active, ...LOC.favs].find(t => t && t.name === b.dataset.evtown) || null; paintEval();
  });
  $("#evTown").onchange = e => {                 // Brazil: a town from the list (it has coordinates); Canada: any text
    const v = e.target.value.trim();
    if (COUNTRY !== "BR") { EV.town = v ? {name: v, geo: null} : null; return paintOut(); }
    const hit = (TOWNS || []).find(x => plain(x[0] + ", " + x[1]).replace(/\s+/g, " ") === plain(v).replace(/\s+/g, " "));
    EV.town = hit ? {name: hit[0] + ", " + hit[1], geo: [hit[2], hit[3]]} : v ? {name: v, geo: null} : null;
    paintOut();
  };
  if (COUNTRY === "BR") $("#evTown").onfocus = () => loadTowns().then(T => {
    if (T && $("#evTowns") && !$("#evTowns").childElementCount) $("#evTowns").innerHTML = T.map(x => `<option value="${esc(x[0] + ", " + x[1])}">`).join("");
  });
  if ($("#evPaste")) {                           // a paste reads itself; typed text waits for Read
    const go = () => {
      const v = $("#evPaste").value;
      if (!v.trim()) return;
      const a = parseAd("", v, ""), hit = listedCar(a.url);
      if (hit) return detailSheet(hit);
      evalSheet({...EV, ...Object.fromEntries(Object.entries(a).filter(([, x]) => x)), id: a.url ? hashId(cleanUrl(a.url) || a.url) : EV.id});
    };
    $("#evPaste").onpaste = () => setTimeout(go, 0);
    $("#evRead").onclick = go;
  }
  const check = () => {
    const r = evRecord();
    if (!r.name || !r.year || !r.price) { $("#evMsg").textContent = L("Fill in the model, year and price first.", "Preencha modelo, ano e preço primeiro."); return null; }
    return r;
  };
  $("#evSave").onclick = () => {
    const r = check();
    if (!r) return;
    const old = mineAds().find(a => a.id === r.id), now = new Date().toISOString();
    lsSet("cw-mine-" + COUNTRY, [{...r, added: old?.added || now, updated: now}, ...mineAds().filter(a => a.id !== r.id)].slice(0, 200));
    SHARED_VER++; EV.id = r.id;
    if (state.tab === "list") render();
    paintEval(L("Saved: it's in your list with a score.", "Salvo: está na sua lista, com nota."), true);
  };
  if ($("#evSend")) $("#evSend").onclick = () => {
    const r = check();
    if (!r) return;
    if (!r.url) { $("#evMsg").textContent = L("To send it to the group, paste the ad's link.", "Para enviar ao grupo, cole o link do anúncio."); return; }
    $("#evSend").disabled = true; $("#evMsg").textContent = L("Sending…", "Enviando…");
    groupPost({action: "add", ad: r}).then(d => {
      if (!d.ok) throw new Error(d.error);
      const now = new Date().toISOString(), old = feedAds().find(a => a.id === r.id);
      lsSet("cw-feed-" + COUNTRY, {at: Date.now(), ads: [{...r, added: old?.added || now, updated: now, status: "active"}, ...feedAds().filter(a => a.id !== r.id)]});
      SHARED_VER++; EV.id = r.id;
      if (state.tab === "list") render();
      paintEval(d.updated ? L("Updated in the group.", "Atualizado no grupo.") : L("Sent: everyone in the group sees it now.", "Enviado: todos do grupo já veem o anúncio."), true);
    }).catch(e => { if ($("#evSend")) $("#evSend").disabled = false; if ($("#evMsg")) $("#evMsg").textContent = groupErr(e.message); });
  };
}
function listedCar(url) {                        // an ad CarWatch already reads: open it instead of checking it again
  const u = url && cleanUrl(url);
  if (!u) return null;
  for (const d of [MAN_DATA, AUTO_DATA]) { const c = (d?.cars || []).find(x => cleanUrl(x.url) === u); if (c) return c; }
  return null;
}
function extActions(c) {                         // buttons under a saved or group ad
  const g = groupCfg(), canSend = c.mine && !c.shared && g.url && g.code && c.url;
  return `<div class="sheet-actions wrap"><button id="extEdit" type="button">${L("Edit", "Editar")}</button>
    ${canSend ? `<button id="extSend" type="button">${L("Send to the group", "Enviar ao grupo")}</button>` : ""}
    ${c.mine ? `<button id="extDel" type="button">${L("Remove from my list", "Tirar da minha lista")}</button>` : ""}
    ${c.shared ? `<button id="extGone" type="button">${L("Sold or removed", "Vendido ou saiu do ar")}</button>` : ""}</div>
    <p class="addmsg" id="extMsg" role="status"></p>`;
}
function bindExt(c) {
  const rec = () => mineAds().find(a => a.id === c.id) || feedAds().find(a => a.id === c.id);
  const asEV = a => ({...a, town: a.city ? {name: a.city + (a.uf ? ", " + a.uf : ""), geo: a.lat !== "" && a.lat != null ? [+a.lat, +a.lon] : null} : null});
  if ($("#extEdit")) $("#extEdit").onclick = () => { const a = rec(); if (a) evalSheet(asEV(a)); };
  if ($("#extSend")) $("#extSend").onclick = () => { const a = rec(); if (a) { evalSheet(asEV(a)); $("#evSend")?.click(); } };
  if ($("#extDel")) $("#extDel").onclick = () => {
    lsSet("cw-mine-" + COUNTRY, mineAds().filter(a => a.id !== c.id));
    SHARED_VER++; closeSheet(); render();
  };
  if ($("#extGone")) $("#extGone").onclick = () => {
    $("#extGone").disabled = true; $("#extMsg").textContent = L("Sending…", "Enviando…");
    groupPost({action: "gone", id: c.id}).then(d => {
      if (!d.ok && d.error !== "missing") throw new Error(d.error);
      lsSet("cw-feed-" + COUNTRY, {at: Date.now(), ads: feedAds().filter(a => a.id !== c.id)});
      SHARED_VER++; closeSheet(); render();
    }).catch(e => { if ($("#extGone")) $("#extGone").disabled = false; if ($("#extMsg")) $("#extMsg").textContent = groupErr(e.message); });
  };
}

// the group: settings, invite link, install hint
const inviteLink = g => location.origin + location.pathname + "?g=" + encodeURIComponent(g.code) + "&s=" + encodeURIComponent(g.url);
const standalone = () => window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone === true;
function installHint() {
  if (standalone()) return `<p class="fine">${L("Installed: share an ad from any app and pick CarWatch.", "Instalado: compartilhe um anúncio de qualquer app e escolha o CarWatch.")}</p>`;
  return `<p class="fine">${L("To get CarWatch in Android's Share menu, install it: Chrome menu ⋮ > Install app (or Add to home screen). On an iPhone, paste the link in Check an ad.",
    "Para o CarWatch aparecer no menu Compartilhar do Android, instale o app: menu ⋮ do Chrome > Instalar app (ou Adicionar à tela inicial). No iPhone, cole o link em Avaliar anúncio.")}</p>`
    + (INSTALL ? `<div class="confirm"><button id="doInstall" type="button">${L("Install CarWatch", "Instalar o CarWatch")}</button></div>` : "");
}
function bindInstall() {
  if ($("#doInstall")) $("#doInstall").onclick = () => { const p = INSTALL; INSTALL = null; p.prompt(); p.userChoice?.finally(() => closeSheet()); };
}
function groupSheet(msg = "") {
  const g = groupCfg(), on = !!(g.url && g.code), repo = (MAN_DATA || DATA)?.repo;
  const n = feedAds().filter(a => a.status !== "gone").length;
  openSheet(`
    <h2>${L("Group", "Grupo")}</h2>
    <p class="sub">${L("Share ads from sites CarWatch can't read with people you invite. Everyone in the group sees them in the list, with a score and a verdict.",
                       "Compartilhe anúncios de sites que o CarWatch não lê com quem você convidar. Todos do grupo veem esses anúncios na lista, com nota e veredito.")}</p>
    ${on ? `<p>${L(`Connected. ${n} group ${n === 1 ? "ad" : "ads"} in this store.`, `Conectado. ${n} ${n === 1 ? "anúncio do grupo" : "anúncios do grupo"} nesta loja.`)}</p>
      <div class="confirm"><button class="primary" id="gInvite" type="button">${L("Invite someone", "Convidar alguém")}</button></div>`
    : `<p>${L("Got an invite? Just open its link. To start a group, set up the free Google sheet that keeps the ads, once (about 5 minutes on a computer):",
              "Recebeu um convite? É só abrir o link. Para criar um grupo, configure uma vez a planilha gratuita do Google que guarda os anúncios (uns 5 minutos num computador):")}
      ${repo ? `<a href="https://github.com/${esc(repo)}/blob/carwatch-test/apps-script/README.md" target="_blank" rel="noopener">${L("setup steps", "passo a passo")}</a>.` : ""}</p>`}
    <h3>${L("Group address", "Endereço do grupo")}</h3>
    <div class="addtown"><input id="gUrl" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(g.url || "")}" autocomplete="off" inputmode="url"></div>
    <h3>${L("Group code", "Código do grupo")}</h3>
    <div class="addtown"><input id="gCode" value="${esc(g.code || "")}" autocomplete="off" autocapitalize="characters" spellcheck="false">
      <button id="gSave" type="button">${L("Save", "Salvar")}</button></div>
    <p class="addmsg" id="gMsg" role="status">${esc(msg)}</p>
    ${on ? `<button class="linkbtn" id="gLeave" type="button">${L("Leave the group on this phone", "Sair do grupo neste aparelho")}</button>` : ""}
    <p class="fine">${L("Group ads are public listings: the sheet keeps only the link, model, year, km, price, version, gearbox and town. Anyone with the invite sees them, and the code lets them add ads. An ad nobody updates for 60 days leaves the list.",
                        "Os anúncios do grupo são anúncios públicos: a planilha guarda só o link, modelo, ano, km, preço, versão, câmbio e cidade. Quem tem o convite vê os anúncios, e o código permite adicionar. Um anúncio que ninguém atualiza por 60 dias sai da lista.")}</p>
    ${installHint()}`, L("Group", "Grupo"));
  bindInstall();
  if ($("#gInvite")) $("#gInvite").onclick = () => {
    const link = inviteLink(g), text = L("Join my CarWatch group to share used-car ads:", "Entre no meu grupo do CarWatch para dividir anúncios de carros usados:");
    if (navigator.share) return navigator.share({title: "CarWatch", text, url: link}).catch(() => {});
    navigator.clipboard?.writeText(link).then(() => groupSheet(L("Invite link copied: send it to whoever you want in the group.", "Link do convite copiado: mande para quem você quiser no grupo.")),
      () => groupSheet(link));
  };
  if ($("#gLeave")) $("#gLeave").onclick = () => { lsPut("cw-group", null); SHARED_VER++; render(); groupSheet(L("You left the group on this phone.", "Você saiu do grupo neste aparelho.")); };
  $("#gSave").onclick = () => {
    const url = $("#gUrl").value.trim(), code = $("#gCode").value.trim().toUpperCase();
    if (!/^https:\/\/script\.google(usercontent)?\.com\/\S+$/.test(url)) return void ($("#gMsg").textContent = L("The address should look like https://script.google.com/macros/s/…/exec", "O endereço deve ser como https://script.google.com/macros/s/…/exec"));
    if (!code) return void ($("#gMsg").textContent = L("Type the group code too.", "Digite o código do grupo também."));
    joinGroup({url, code}, m => groupSheet(m));
  };
}
function joinGroup(g, done) {                    // checks the address and the code before keeping them
  lsSet("cw-group", g);
  if ($("#gMsg")) $("#gMsg").textContent = L("Checking…", "Conferindo…");
  groupPost({action: "ping"}).then(d => {
    if (!d.ok) throw new Error(d.error);
    lsSet("cw-feed-" + COUNTRY, {}); SHARED_VER++; loadFeed();
    done(L("You're in the group. Shared ads show in the list with a Group tag.", "Você está no grupo. Os anúncios compartilhados aparecem na lista com a etiqueta Grupo."));
  }).catch(e => {
    if (e.message === "code" || e.name === "SyntaxError") {               // wrong code, or an address that isn't a CarWatch group
      lsPut("cw-group", null);
      return done(e.name === "SyntaxError" ? L("That address didn't answer like a CarWatch group: check it.", "Esse endereço não respondeu como um grupo do CarWatch: confira.") : groupErr("code"));
    }
    SHARED_VER++;
    done(L("Saved, but the group couldn't be reached now: its ads load when the connection is back.", "Salvo, mas não deu para falar com o grupo agora: os anúncios carregam quando a conexão voltar."));
  });
}

// arriving from the share menu (?title=&text=&url=) or from an invite (?g=code&s=address)
const INCOMING = (() => {
  const p = new URLSearchParams(location.search), out = {};
  if (p.get("g") && p.get("s")) out.invite = {code: p.get("g").trim().toUpperCase(), url: p.get("s").trim()};
  if (p.get("title") || p.get("text") || p.get("url")) out.share = {title: p.get("title") || "", text: p.get("text") || "", url: p.get("url") || ""};
  if (p.get("car")) out.car = {id: p.get("car"), c: p.get("c")};
  if (["picks", "saved", "prices"].includes(p.get("tab"))) out.tab = p.get("tab");
  if (p.has("owner")) lsSet("cw-owner", p.get("owner") === "1" ? 1 : 0);          // ?owner=1: the tools only the owner needs
  if (location.search) history.replaceState(null, "", location.pathname);
  return out;
})();
function handleIncoming() {
  if (INCOMING.invite) {
    const g = INCOMING.invite;
    INCOMING.invite = null;
    if (/^https:\/\/script\.google(usercontent)?\.com\//.test(g.url)) return joinGroup(g, m => groupSheet(m));
  }
  if (INCOMING.car) {                             // a shared CarWatch link: that ad's details
    const {id, c: cc} = INCOMING.car;
    if (COUNTRIES[cc] && cc !== COUNTRY) return switchCountry();                  // boot() comes back here
    INCOMING.car = null;
    const miss = () => toast(L("That ad is no longer listed.", "Esse anúncio saiu do ar."));
    if (!openCar(id)) loadAuto().then(() => openCar(id) || miss()).catch(miss);
    return;
  }
  if (!INCOMING.share) return;
  const s = INCOMING.share, a = parseAd(s.title, s.text, s.url);
  if (a.country && a.country !== COUNTRY) return switchCountry();     // the store of that site; boot() comes back here
  INCOMING.share = null;
  const hit = listedCar(a.url);
  if (hit) return detailSheet(hit);
  const id = a.url ? hashId(cleanUrl(a.url) || a.url) : "", saved = id && (mineAds().find(x => x.id === id) || feedAds().find(x => x.id === id));
  evalSheet(saved ? {...saved, town: saved.city ? {name: saved.city + (saved.uf ? ", " + saved.uf : ""), geo: saved.lat !== "" && saved.lat != null ? [+saved.lat, +saved.lon] : null} : null}
                  : {...a, id});
}
window.addEventListener("beforeinstallprompt", e => { INSTALL = e; });          // Chrome's own install banner still shows
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
