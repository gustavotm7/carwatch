"use strict";
// ---------- which car an ad is ----------
// The collector's own rules (identify in collector/car_collector.py), so an ad pasted or shared here lands on the same
// car as one it reads itself: the words a title must and must not have, the years, the chassis code, the body. They come
// from the car list (data/rules_<ca|br>.json, written on every run): a car added there is known here too. Any change to
// one side goes to the other; tests/test_app_rules.py compares them on every saved ad.
let RULES = null, RULES_REQ = null;            // RULES: {country, models}
const bare = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "");
const plain = s => bare(s).toLowerCase();
const words1 = s => plain(s).replace(/[-_]/g, " ");      // the collector's _norm, without accents
function useRules(list, country) {
  const rx = p => p && new RegExp(bare(p), "i"), all = l => (l || []).map(rx);
  RULES = {country, models: list.map(m => ({...m, match: all(m.match), none: all(m.none), none_body: all(m.none_body),
    gens: m.gens.map(g => ({...g, code: rx(g.code), need: rx(g.need), split: (g.split || []).map(s => ({...s, match: rx(s.match)}))}))}))};
}
function loadRules() {                         // once per country; without them the model is picked by hand
  const want = COUNTRY;
  if (RULES?.country === want) return Promise.resolve(RULES);
  return RULES_REQ ??= fetch(`data/rules_${want.toLowerCase()}.json`, {cache: "no-cache"}).then(r => r.ok ? r.json() : null).catch(() => null)
    .then(l => { if (l && want === COUNTRY) useRules(l, want); return RULES; }).finally(() => { RULES_REQ = null; });
}
function bodyWords(text) {
  const t = plain(text);
  return /convertible|cabrio|roadster|conversivel/.test(t) ? "conv"
    : /wagon|estate|wgn|perua/.test(t) || /touring/.test(t) && t.includes("bmw") ? "wagon"
    : /coupe|\bcpe\b|cupe/.test(t) ? "coupe"
    : /sedan|berline|\bseda\b|\bsed\./.test(t) ? "sedan"
    : /hatch|liftback|fastback|\bhb\b|\b[35] ?(dr|door|portes|portas)\b|\b[35]p\b/.test(t) ? "hatch" : "unk";
}
function fixBody(m, body, text) {              // a body the car never came in falls back to the model's own
  const ok = m.bodies || [];
  if (!ok.length || ok.includes(body)) return body;
  if (ok.includes("conv") && /roadster|convertible|cabrio|spyder|spider/.test(words1(text))) return "conv";
  return ok.length === 1 || ["unk", "sedan", "wagon", "hatch"].includes(body) ? ok[0] : body;
}
function genFor(m, year, text, body = null) {  // by a chassis code within a year of its range, else by year; no year: the first that fits
  const t = words1(text), fits = g => (body === null || !g.bodies || g.bodies.includes(body)) && (!g.need || g.need.test(t));
  return m.gens.find(g => g.code && (!year || g.years[0] - 1 <= year && year <= g.years[1] + 1) && g.code.test(t) && fits(g))
    || m.gens.find(g => (!year || g.years[0] <= year && year <= g.years[1]) && fits(g)) || null;
}
function identify(title, slug = "", year = null, bodyRaw = "") {   // -> {family, name, body} or null
  const t = words1(title + " " + slug);
  const m = (RULES?.models || []).find(m => (!m.make || t.includes(m.make)) && m.match.every(r => r.test(t)) && !m.none.some(r => r.test(t)) && genFor(m, year, t));
  if (!m || m.none_body.some(r => r.test(words1(bodyRaw)))) return null;
  const text = slug + " " + title, first = bodyWords(text), body = fixBody(m, first !== "unk" ? first : bodyWords(bodyRaw), text);
  const g = genFor(m, year, title + " " + slug, body);
  if (!g) return null;                         // a 2012 335i sedan is an F30, not an E90
  const s = g.split.find(s => s.match.test(bare(title)));
  return s ? {family: s.family, name: s.name, body: s.body || g.body || body}
    : {family: g.family, name: g.by_body?.[body] || g.name, body: g.body || body};
}
