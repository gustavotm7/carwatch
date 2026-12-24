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
// "Hellcat wheels", "Z06 spoiler", "not a Scat Pack": a part, not the version (the collector's PART_OF)
const PART_OF = /\b(?:not|pas) (?:an?|une?) [\w\/.]+(?:[ -]pack)?|\b(?:(?:scat|type|carrera|club|grand) )?[\w\/.]+[ -](?:style[ds]?|look|replica|clone|tribute|conversion|wheels?|rims?|mags|jantes?|rodas|bumpers?|spoiler|aerofolio|wing|kit|badges?|emblems?|seats?|bancos|brakes?|calipers?|exhaust|intake|hood|capot|shifter|springs|fenders?|grille?|diffuser|skirts?)\b/gi;
const opening = text => bare(text).replace(/\s+/g, " ").trim().slice(0, 200).replace(PART_OF, " ");
function useRules(list, country) {
  const rx = p => p && new RegExp(bare(p), "i"), all = l => (l || []).map(rx);
  const trims = g => ({trims: [g.trims, g.trims2].map(l => (l || []).map(([p, label]) => [rx(p), label])), none_text: rx(g.none_text)});
  RULES = {country, models: list.map(m => ({...m, match: all(m.match), none: all(m.none), none_body: all(m.none_body),
    base: rx(m.base), in_text: rx(m.in_text), in_desc: rx(m.in_desc),
    gens: m.gens.map(g => ({...g, ...trims(g), code: rx(g.code), need: rx(g.need),
      split: (g.split || []).map(s => ({...s, ...trims(s), match: rx(s.match), in_text: "in_text" in s ? rx(s.in_text) || null : undefined}))}))}))};
}
const trimOf = (g, text) => { const t = words1(text); return g.trims.map(l => (l.find(([p]) => p.test(t)) || [])[1]).filter(Boolean).join(" "); };
function versionIn(g, title, slug, year, text) {  // the title or the address names it, else the opening of the seller's text
  const y = year ? `y${year} ` : "";
  return trimOf(g, y + words1(title + " " + slug).replace(PART_OF, " ")) || (text ? trimOf(g, y + opening(text)) : "");
}
function splitOf(g, title, slug, text) {         // a version priced on its own: an Integra Type S, a Corvette Z06
  const named = bare(title + " " + slug.replace(/[-_]/g, " ")).replace(PART_OF, " "), start = text && g.split.length ? opening(text) : "";
  const ok = g.split.filter(s => !(start && s.none_text && s.none_text.test(start)));
  return ok.find(s => s.match.test(named)) || (start && ok.find(s => (s.in_text === undefined ? s.match : s.in_text)?.test(start))) || null;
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
const genBody = (g, body) => g.body_as?.[body] || body;                    // as this generation came: the GR STI hatchback isn't a wagon
function genFor(m, year, text, body = null) {  // by a chassis code within a year of its range, else by year; no year: the first that fits
  const t = words1(text), fits = g => (body === null || !g.bodies || g.bodies.includes(genBody(g, body))) && (!g.need || g.need.test(t));
  return m.gens.find(g => g.code && (!year || g.years[0] - 1 <= year && year <= g.years[1] + 1) && g.code.test(t) && fits(g))
    || m.gens.find(g => (!year || g.years[0] <= year && year <= g.years[1]) && fits(g)) || null;
}
const named = (m, t) => m.match.every(r => r.test(t));
function told(m, t, about) {                   // the title stops at "2019 Subaru WRX" and the seller's text says WRX STI
  return !!about && !!m.base && m.base.test(t) && (m.in_text.test(plain(opening(about))) || !!m.in_desc && m.in_desc.test(plain(about)));
}
function genWords(m, title, slug, about) {     // what tells the generation: the title, and how the text begins when only it names the car
  const t = words1(title + " ; " + slug);
  return named(m, t) || !told(m, t, about) ? t : t + " ; " + words1(opening(about));
}
function identify(title, slug = "", year = null, bodyRaw = "", about = "") {   // about: the seller's text. -> {family, name, body, trim} or null
  const t = words1(title + " ; " + slug);
  const m = (RULES?.models || []).find(m => (!m.make || t.includes(m.make)) && (named(m, t) || told(m, t, about)) && !m.none.some(r => r.test(t))
    && genFor(m, year, genWords(m, title, slug, about)));
  if (!m || m.none_body.some(r => r.test(words1(bodyRaw)))) return null;
  const text = slug + " " + title, first = bodyWords(text), read = fixBody(m, first !== "unk" ? first : bodyWords(bodyRaw), text);
  const g = genFor(m, year, genWords(m, title, slug, about), read);
  if (!g) return null;                         // a 2012 335i sedan is an F30, not an E90
  const body = genBody(g, read);
  const s = splitOf(g, title, slug, about), trim = versionIn(s || g, title, slug, year, about);
  return s ? {family: s.family, name: s.name, body: s.body || g.body || body, trim}
    : {family: g.family, name: g.by_body?.[body] || g.name, body: g.body || body, trim};
}
