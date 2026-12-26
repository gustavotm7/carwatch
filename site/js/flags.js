"use strict";
// ---------- what a seller's words say ----------
// The collector's own warnings and good signs (flags_of in collector/cw_read.py), for the text of an ad pasted here, so
// it gets the same flags as one CarWatch reads itself. The words come from the collector (data/words_<ca|br>.json, written
// on every run); tests/test_app_rules.py compares both readers on every saved ad.
let WORDS = null, WORDS_REQ = null;
const flat = s => bare(s).toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2013\u2014]/g, "-").replace(/\s+/g, " ").trim();
function useWords(w) {
  const rx = (p, f = "") => new RegExp(p, f);
  WORDS = {red: w.red.map(([k, p]) => [k, rx(p, "g")]), green: w.green.map(([k, p]) => [k, rx(p, "g")]), no: rx(w.no), fixed: rx("^(?:" + w.fixed + ")"),
    noSafety: rx(w.no_safety), oldYear: rx(w.old_year, "g"), fixable: w.fixable};
}
function loadWords() {                         // when the first text needs them; without them an ad has no flags from its text
  return WORDS ? Promise.resolve(WORDS) : WORDS_REQ ??= fetch(`data/words_${COUNTRY.toLowerCase()}.json`).then(r => r.ok ? r.json() : null).catch(() => null)
    .then(w => { if (w) useWords(w); return WORDS; }).finally(() => { WORDS_REQ = null; });
}
function said(rx, t, fixedOk = false) {        // does the text say it, not in the negative ("no accidents")? fixedOk: a fault put right doesn't count
  for (const m of t.matchAll(rx)) {
    if (WORDS.no.test(t.slice(Math.max(0, m.index - 110), m.index))) continue;
    if (!fixedOk || !WORDS.fixed.test(t.slice(m.index + m[0].length))) return true;
  }
  return false;
}
function flagsOf(text) {                       // -> {red, green}
  const t = flat(text), has = rx => t.search(rx) >= 0;
  if (!WORDS || !t) return {red: [], green: []};
  let red = WORDS.red.filter(([k, rx]) => k === "Goes to auction" ? has(rx) : said(rx, t, WORDS.fixable.includes(k))).map(([k]) => k);
  if ([...t.matchAll(WORDS.oldYear)].some(m => +m[1] <= new Date().getFullYear() - 2)) red.push("Old ad");
  if (!red.includes("Sold as-is") && WORDS.noSafety.test(t)) red.push("Safety extra");
  if (red.includes("Engine trouble")) red = red.filter(f => f !== "Needs work");           // the engine is the work
  const plate = WORDS.green.find(([k]) => k === "Collector plate");
  const green = WORDS.green.filter(([, rx]) => has(rx)).map(([k]) => k).filter(k => !(
    k === "Collector plate" && !said(plate[1], t) || k === "Safety included" && (red.includes("Sold as-is") || red.includes("Safety extra"))
    || k === "No accidents stated" && red.includes("Accident mentioned") || k === "No rust stated" && red.includes("Rust")));
  return {red, green};
}
