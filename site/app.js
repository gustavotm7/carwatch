"use strict";
const $ = s => document.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const FLAGS = {
  CA: `<svg class="cflag" viewBox="0 0 9600 4800" role="img" aria-label="Canada"><path fill="#d52b1e" d="M0 0h9600v4800H0z"/><path fill="#fff" d="M2400 0h4800v4800H2400z"/><path fill="#d52b1e" d="M4890 4430l-45-863a95 95 0 0 1 111-98l859 151-116-320a65 65 0 0 1 20-73l941-762-212-99a65 65 0 0 1-34-79l186-572-542 115a65 65 0 0 1-73-38l-105-247-423 454a65 65 0 0 1-111-57l204-1052-327 189a65 65 0 0 1-91-27l-332-652-332 652a65 65 0 0 1-91 27l-327-189 204 1052a65 65 0 0 1-111 57l-423-454-105 247a65 65 0 0 1-73 38l-542-115 186 572a65 65 0 0 1-34 79l-212 99 941 762a65 65 0 0 1 20 73l-116 320 859-151a95 95 0 0 1 111 98l-45 863z"/></svg>`,
  BR: `<svg class="cflag" viewBox="0 0 720 504" role="img" aria-label="Brazil"><path fill="#009c3b" d="M0 0h720v504H0z"/><path fill="#ffdf00" d="M61 252 360 61l299 191-299 191z"/><circle cx="360" cy="252" r="126" fill="#002776"/><clipPath id="brc"><circle cx="360" cy="252" r="126"/></clipPath><path clip-path="url(#brc)" d="M230 222c90-20 180-6 262 44" fill="none" stroke="#fff" stroke-width="20"/></svg>`,
};
const COUNTRIES = {
  CA: {name: "Canada", adj: "Canadian", file: "data/cars.json", sym: "$", locale: "en-CA", next: "BR"},
  BR: {name: "Brazil", adj: "Brazilian", file: "data/cars_br.json", sym: "R$\u00a0", locale: "pt-BR", next: "CA"},
};
let COUNTRY = (() => { try { return COUNTRIES[localStorage.getItem("cw-country")] ? localStorage.getItem("cw-country") : "CA"; } catch (e) { return "CA"; } })();
const CUR = () => COUNTRIES[COUNTRY];
const PT = () => COUNTRY === "BR";                    // the Brazil store is in Brazilian Portuguese
const L = (en, pt) => PT() ? pt : en;
const dec = (v, n = 1) => v.toLocaleString(CUR().locale, {minimumFractionDigits: n, maximumFractionDigits: n});
const FLAG_PT = {
  "Rebuilt title": "Recuperado de sinistro", "Salvage title": "Perda total", "Accident mentioned": "Leilão ou sinistro",
  "Sold as-is": "Vendido no estado", "Needs work": "Precisa de reparo", "Modified": "Modificado", "Price hidden": "Preço oculto", "Mileage looks wrong": "Km suspeita",
  "Rod bearings done": "Bronzinas trocadas", "Subframe reinforced": "Subchassi reforçado", "VANOS/timing done": "VANOS/corrente feitos",
  "Clutch done": "Embreagem trocada", "Service records": "Revisões comprovadas", "No accidents stated": "Sem batida ou leilão",
  "One owner": "Único dono", "Winter stored": "Guardado no inverno", "Gearbox serviced": "Câmbio revisado",
  "Gearbox problem": "Problema no câmbio", "Clutch slipping": "Embreagem patinando",
};
const flagTxt = f => esc(PT() ? FLAG_PT[f] || f : f);
let AUTO = false, MAN_DATA = null, AUTO_DATA = null;     // gearbox mode: always starts on manual, never saved
const LOC_DEFAULTS = {
  BR: [{name: "São Paulo, SP", geo: [-23.533, -46.639]}, {name: "Teresina, PI", geo: [-5.092, -42.803]}],
  CA: [],
};
const RADII = [0, 25, 50, 100, 200, 400];          // km; 0 = that town only
function loadLoc() {
  try {
    const s = JSON.parse(localStorage.getItem("cw-loc-" + COUNTRY) || "null");
    if (s && Array.isArray(s.favs)) return {favs: s.favs, active: s.active || null, radius: RADII.includes(s.radius) ? s.radius : 100};
  } catch (e) {}
  return {favs: (LOC_DEFAULTS[COUNTRY] || []).map(f => ({...f})), active: null, radius: 100};
}
function saveLoc() { try { localStorage.setItem("cw-loc-" + COUNTRY, JSON.stringify(LOC)); } catch (e) {} }
let LOC = loadLoc();
function kmBetween(a, b) {                     // great-circle distance in km
  const R = 6371, r = Math.PI / 180, dLa = (b[0] - a[0]) * r, dLo = (b[1] - a[1]) * r;
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const locLabel = () => !LOC.active ? "" : LOC.radius
  ? L(`within ${LOC.radius} km of ${LOC.active.name}`, `a até ${LOC.radius} km de ${LOC.active.name}`)
  : L(`in ${LOC.active.name}`, `em ${LOC.active.name}`);
const radiusTxt = r => r ? r + " km" : L("town only", "só a cidade");
// Local price level: how far asking prices around a town sit from the national fair price (same model, km, year),
// from every car in the radius, manual and automatic. Few cars: leans on the state level (already shrunk to its region).
function areaLevel(town, radius) {
  const A = DATA && DATA.areas;
  if (!A || !town) return null;
  const uf = town.name.split(",").pop().trim().toUpperCase();
  const st = A.uf[uf] ? A.uf[uf][0] : (A.reg[(A.region_of || {})[uf]] || [0])[0];
  let n = 0, s = 0;
  for (const [la, lo, tn, ts] of A.towns) if (kmBetween(town.geo, [la, lo]) <= (radius || 1)) { n += tn; s += ts; }
  return {lv: (s + A.k * st) / (n + A.k), n, uf, few: n < A.k};
}
function levelTxt(lv) {                        // "2% above the national average"
  const p = Math.exp(lv) - 1, r = Math.round(Math.abs(p) * 100);
  if (r < 1) return L("same as the national average", "na média do Brasil");
  return p > 0 ? L(`${r}% above the national average`, `${r}% acima da média do Brasil`)
               : L(`${r}% below the national average`, `${r}% abaixo da média do Brasil`);
}
let LOCAL = null;                              // {lv, n, uf, few} while a town is selected and the data has levels
const vsOf = c => LOCAL && c._lvs != null ? c._lvs : c.vs_fair;
const scoreOf = c => LOCAL && c._ls != null ? c._ls : c.score;
const money = n => n == null ? "" : CUR().sym + Math.round(n).toLocaleString(CUR().locale);
const kmFmt = n => n == null ? L("km n/a", "km n/d") : (n >= 1000 ? Math.round(n / 1000) + L("k km", " mil km") : n + " km");
const kmFull = n => n.toLocaleString(CUR().locale) + " km";
const SITES = {
  autotrader: {label: "Autotrader", domain: "autotrader.ca"},
  kijiji: {label: "Kijiji", domain: "kijiji.ca"},
  carpages: {label: "CarPages", domain: "carpages.ca"},
  napista: {label: "NaPista", domain: "napista.com.br"},
  mobiauto: {label: "Mobiauto", domain: "mobiauto.com.br"},
  olx: {label: "OLX", domain: "olx.com.br"},
  mercadolivre: {label: "Mercado Livre", domain: "mercadolivre.com.br"},
  webmotors: {label: "Webmotors", domain: "webmotors.com.br"},
  icarros: {label: "iCarros", domain: "icarros.com.br"},
  marketplace: {label: "Marketplace", domain: "facebook.com"},
};
const GEARBOX_PT = {
  m: {cls: "gb-m", label: "Manual", long: "Manual: os dados do anúncio e o texto do vendedor dizem manual."},
  c: {cls: "gb-c", label: "Confirmar câmbio", long: "Os dados do anúncio e o texto do vendedor não batem (manual x automático). Pergunte ao vendedor."},
  u: {cls: "gb-u", label: "Manual?", long: "Os dados dizem manual, mas o texto do vendedor não confirma. Pergunte antes."},
  a: {cls: "gb-a", label: "Automático", long: "Câmbio automático (aparece só com o botão Automático ligado)."},
};
const GB = () => PT() ? GEARBOX_PT : GEARBOX;
const GEARBOX = {
  m: {cls: "gb-m", label: "Manual", long: "Manual: the ad's data and the seller's text both say manual."},
  c: {cls: "gb-c", label: "Check gearbox", long: "The ad's data and the seller's text disagree (manual vs automatic/SMG). Ask the seller."},
  u: {cls: "gb-u", label: "Manual?", long: "The data says manual but the text never confirms it. These cars also came with SMG/DCT, so ask."},
  a: {cls: "gb-a", label: "Automatic", long: "Automatic gearbox (shown only with the Automatic button on)."},
};
const BODY_EN = {coupe: "Coupe", conv: "Convertible", sedan: "Sedan", wagon: "Wagon", hatch: "Hatchback", unk: "Body n/a"};
const BODY_PT = {coupe: "Cupê", conv: "Conversível", sedan: "Sedã", wagon: "Perua", hatch: "Hatch", unk: "Carroceria n/d"};
const BD = () => PT() ? BODY_PT : BODY_EN;
const HARD = () => PT() ? ["Accident mentioned"] : ["Rebuilt title", "Salvage title"];   // the serious flags in each market
const DEFAULT_STATE = {sort: "score", dir: "desc", names: [], gear: ["m", "c", "u"], bodies: [], maxPrice: 0,
                       maxKm: 0, yearFrom: 0, yearTo: 0, hideHard: false, hideRed: false, hideHigh: false, hideSus: false,
                       tab: "list", ana: "", budget: 0, ext: false, brand: "", brands: []};
let DATA = null, state = load();

function stateKey() { return COUNTRY === "CA" ? "cw-state" : "cw-state-" + COUNTRY; }   // filters kept per country
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(stateKey()) || "{}");
    if (!("brands" in s) && s.brand && s.tab !== "prices") s.brands = [s.brand];   // the old single brand chip
    return Object.assign({}, DEFAULT_STATE, s);
  }
  catch (e) { return Object.assign({}, DEFAULT_STATE); }
}
function save() { try { localStorage.setItem(stateKey(), JSON.stringify(state)); } catch (e) {} }

function scoreColor(s) {                       // red 0 -> amber 5 -> green 10
  const t = Math.max(0, Math.min(1, (s ?? 0) / 10));
  return `hsl(${Math.round(4 + t * 138)} 72% ${t > .4 && t < .7 ? 52 : 50}%)`;
}
function gauge(s) {                            // 270 degree tach arc
  const r = 27, c = 2 * Math.PI * r, arc = c * .75, val = arc * Math.max(0, Math.min(1, (s ?? 0) / 10));
  const col = scoreColor(s);
  return `<div class="gauge" aria-label="${L("Score", "Nota")} ${s == null ? "n/a" : dec(s)} ${L("out of", "de")} 10">
    <svg viewBox="0 0 66 66"><g transform="rotate(135 33 33)" fill="none" stroke-width="5" stroke-linecap="round">
      <circle cx="33" cy="33" r="${r}" stroke="#2b333e" stroke-dasharray="${arc} ${c}"/>
      <circle cx="33" cy="33" r="${r}" stroke="${col}" stroke-dasharray="${val} ${c}"/></g></svg>
    <b style="color:${col}">${scoreTxt(s)}</b><small>${L("score", "nota")}</small></div>`;
}
function nameColor(name) {
  const n = DATA.names.find(x => x.name === name) || allNames().find(x => x.name === name);
  return n ? n.color : "#59626e";
}
function yearShade(y) {
  const ys = DATA.cars.map(c => c.year).filter(Boolean);
  const lo = Math.min(...ys), hi = Math.max(...ys), t = hi > lo ? (y - lo) / (hi - lo) : .5;
  return `background:hsl(215 12% ${20 + t * 26}%);color:${t > .55 ? "#0f1318" : "#e9edf2"}`;
}
function isNew(c) {
  if (!c.first_seen || c.first_seen <= DATA.baseline) return false;
  return (Date.now() - new Date(c.first_seen + "T12:00:00")) / 864e5 <= 3;
}
const DAY = 864e5;
const asDate = iso => new Date(String(iso).slice(0, 10) + "T12:00:00");
const fmtDate = (iso, yr = true) => asDate(iso).toLocaleDateString(CUR().locale, yr ? {month: "short", day: "numeric", year: "numeric"}
                                                                       : {month: "short", day: "numeric"});
const kShort = n => {                        // $59.5k / R$ 59,5 mil
  if (n < 1000) return money(n);
  const v = Math.round(n / 100) / 10;
  return CUR().sym.trim() + L("", " ") + dec(v, n >= 1e5 || v % 1 === 0 ? 0 : 1) + L("k", " mil");
};
const num = v => dec(v, v % 1 ? 1 : 0);        // 5 / 1,5
const nf = n => n.toLocaleString(CUR().locale);  // 2,798 / 2.798
const scoreTxt = s => s == null ? "–" : s >= 9.95 ? "10" : dec(s);
function daysTag(c) {
  if (c.days == null || (c.days_src !== "site" && c.days < 1)) return "";
  const long = c.days >= 60;
  const tip = c.days_src === "site" ? L("Days since the ad went up", "Dias desde que o anúncio foi publicado")
                                    : L("Days since CarWatch first saw it", "Dias desde que o CarWatch o viu pela primeira vez");
  return `<span class="tag age${long ? " long" : ""}" title="${tip}">${c.days}${c.days_src === "site" ? "" : "+"} ${L("days", c.days === 1 ? "dia" : "dias")}</span>`;
}
function totalChange(c) {                     // first price CarWatch saw -> now
  const h = c.hist;
  if (h && h.length > 1) return {from: h[0][1], since: h[0][0], diff: c.price - h[0][1]};
  if (c.prev_price && c.prev_price !== c.price) return {from: c.prev_price, since: null, diff: c.price - c.prev_price};
  return null;
}
function ago(iso) {
  const h = (Date.now() - new Date(iso)) / 36e5;
  if (h < 1) return L("updated just now", "atualizado agora");
  if (h < 36) return L(`updated ${Math.round(h)} h ago`, `atualizado há ${Math.round(h)} h`);
  return L(`updated ${Math.round(h / 24)} days ago`, `atualizado há ${Math.round(h / 24)} dias`);
}

// ---------- filtering + sorting ----------
function effNames() { return state.names.filter(n => DATA.names.some(x => x.name === n)); }
function brandOf(name) {                       // the make a model is grouped under (Acura NSX in Canada, Honda NSX in Brazil)
  return ((DATA.names.find(n => n.name === name) || allNames().find(n => n.name === name)) || {}).brand || "";
}
function effBrand() {                          // one brand in view: the Prices brand, or the only brand picked for the list
  const b = state.tab === "prices" ? (state.ana ? brandOf(state.ana) : state.brand)
    : (state.brands.length === 1 && !effNames().length ? state.brands[0] : "");
  return b && DATA.names.some(n => n.brand === b) ? b : "";
}
function selBrands() { return state.brands.filter(b => DATA.names.some(n => n.brand === b)); }   // whole brands picked
function isSel(name) { return state.names.includes(name) || state.brands.includes(brandOf(name)); }
function brandsHere() {                        // [brand, ads] A to Z, for the first chip row
  const cnt = {};
  for (const c of DATA.cars) { const b = brandOf(c.name); if (b) cnt[b] = (cnt[b] || 0) + 1; }
  return Object.keys(cnt).sort((a, b) => a.localeCompare(b)).map(b => [b, cnt[b]]);
}
function pricePart(vs) {                       // same as the collector: a price far under the market earns nothing
  const s = dealCuts().sus;
  return vs < s ? vs : Math.max(0, s - (vs - s) * 3);
}
function applyLoc(cars) {                     // cars within the selected town's radius, with local fair price, % and score
  LOCAL = LOC.active ? areaLevel(LOC.active, LOC.radius) : null;
  if (!LOC.active) return cars;
  for (const c of cars) c._dist = c.geo ? kmBetween(LOC.active.geo, c.geo) : null;
  const near = cars.filter(c => c._dist != null && c._dist <= (LOC.radius || 1));
  if (LOCAL) {
    const ppp = DATA.score.pct_per_point;
    for (const c of near) {
      c._lf = c.fair ? Math.round(c.fair * Math.exp(LOCAL.lv) / 100) * 100 : null;
      c._lvs = c._lf ? 1 - c.price / c._lf : null;
      c._ls = c._lvs != null && c.sr != null && c.vs_fair != null
        ? Math.round(Math.max(0, Math.min(10, c.sr + (pricePart(c._lvs) - pricePart(c.vs_fair)) / ppp * (c.conf ?? 1))) * 10) / 10 : c.score;
    }
  }
  return near;
}
function locRowHTML() {                         // Anywhere / favourite towns / Edit (Brazil only: needs town coordinates)
  if (!(MAN_DATA || DATA).cars.some(c => c.geo)) return "";
  const pin = `<svg width="14" height="16" viewBox="0 0 12 14" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M6 13s4.5-4.2 4.5-7.5a4.5 4.5 0 0 0-9 0C1.5 8.8 6 13 6 13Z"/><circle cx="6" cy="5.5" r="1.6"/></svg>`;
  const isFav = LOC.active && LOC.favs.some(f => f.name === LOC.active.name);
  return `<div class="locrow" role="group" aria-label="${L("Location", "Localização")}"><button class="locpin" id="locPin" type="button" aria-label="${L("Location settings", "Ajustes de localização")}">${pin}</button>
      <button class="loc" data-loc="" type="button" aria-pressed="${!LOC.active}">${L("Anywhere", "Qualquer lugar")}</button>
      ${LOC.favs.map(f => `<button class="loc" data-loc="${esc(f.name)}" type="button" aria-pressed="${LOC.active?.name === f.name}">${esc(f.name)}${LOC.active?.name === f.name ? `<span class="r">${radiusTxt(LOC.radius)}</span>` : ""}</button>`).join("")}
      ${LOC.active && !isFav ? `<button class="loc" data-loc="${esc(LOC.active.name)}" type="button" aria-pressed="true">${esc(LOC.active.name)}<span class="r">${radiusTxt(LOC.radius)}</span></button>` : ""}
      <button class="loc edit" id="locEdit" type="button">${L("Edit", "Editar")}</button></div>`;
}
const basisTxt = () => `${L("based on", "base")}: ${nf(LOCAL.n)} ${L(LOCAL.n === 1 ? "car" : "cars", LOCAL.n === 1 ? "carro" : "carros")}${LOCAL.few ? L(` + the ${LOCAL.uf} average`, ` + média de ${LOCAL.uf}`) : ""}`;
function filtered() {
  const names = effNames(), brands = selBrands();
  let cars = [...DATA.cars, ...sharedCars()].filter(c =>
    (!names.length && !brands.length || names.includes(c.name) || brands.includes(brandOf(c.name))) &&
    (AUTO ? c.trans === "a" : state.gear.includes(c.trans)) &&
    (!state.bodies.length || state.bodies.includes(c.body)) &&
    (!state.maxPrice || c.price <= state.maxPrice) &&
    (!state.maxKm || (c.km ?? 0) <= state.maxKm) &&
    (!state.yearFrom || (c.year ?? 0) >= state.yearFrom) &&
    (!state.yearTo || (c.year ?? 9999) <= state.yearTo) &&
    (!state.ext || c.mine || c.shared) &&
    !(state.hideHard && c.red.some(f => HARD().includes(f))) &&
    !(state.hideRed && c.red.length));
  cars = applyLoc(cars);
  if (state.hideHigh || state.hideSus) cars = cars.filter(c => {
    const k = dealOf(vsOf(c));
    return !(state.hideHigh && (k === "high" || k === "over")) && !(state.hideSus && k === "sus");
  });
  const key = {score: c => scoreOf(c) ?? -1, price: c => c.price, km: c => c.km ?? 1e9, year: c => c.year ?? 0,
               deal: c => vsOf(c) ?? -9, new: c => c.first_seen || "", days: c => c.days ?? -1,
               sold: c => c.sold?.vs ?? -9, near: c => c._dist ?? 1e9}[state.sort] || (c => c.score ?? -1);
  const sgn = state.dir === "asc" ? 1 : -1;
  return cars.sort((a, b) => { const x = key(a), y = key(b); return (x > y ? 1 : x < y ? -1 : a.price - b.price) * sgn; });
}
function activeFilterCount() {
  let n = 0;
  if (!AUTO && state.gear.length < 3) n++;
  if (state.bodies.length) n++;
  if (state.maxPrice) n++;
  if (state.ext) n++;
  if (state.maxKm) n++;
  if (state.yearFrom || state.yearTo) n++;
  if (state.hideHard || state.hideRed || state.hideHigh || state.hideSus) n++;
  if (!["score", "price"].includes(state.sort)) n++;
  return n;
}

// ---------- rendering ----------
// ---------- verdicts: price labels, suggested offers, buying guide ----------
const DEAL_TXT = {sus: ["Too good? Be careful", "Bom demais? Desconfie"], great: ["Great price", "Ótimo preço"],
                  good: ["Good price", "Bom preço"], fair: ["Fair price", "Preço justo"], high: ["High price", "Preço alto"],
                  over: ["Overpriced", "Caro"]};
const DEAL_SHORT = {sus: ["Be careful", "Desconfie"], great: ["Great", "Ótimo"], good: ["Good", "Bom"], fair: ["Fair", "Justo"],
                    high: ["High", "Alto"], over: ["Overpriced", "Caro"]};
const DEAL_ORDER = ["sus", "great", "good", "fair", "high", "over"];
const pctSmall = x => dec(Math.abs(x * 100), Math.abs(x) < .02 ? 1 : 0) + "%";   // "0.4%", "3%": the words say the direction
const DEAL_COL = {sus: "#9085e9", great: "#2f9c66", good: "#62b98a", fair: "#69717d", high: "#c98a45", over: "#d2645b"};
const dealCuts = () => (DATA.score && DATA.score.deal) || {good: .03, great: .08, sus: .15};
function dealOf(vs) {                            // vs: fraction under the fair price (negative = over)
  if (vs == null) return null;
  const D = dealCuts();
  return vs >= D.sus ? "sus" : vs >= D.great ? "great" : vs >= D.good ? "good" : vs > -D.good ? "fair" : vs > -D.great ? "high" : "over";
}
const dealName = k => L(...DEAL_TXT[k]);
const mkOfCar = c => c.family + (c.trans === "a" ? "|auto" : "");
// How far the fair price typically misses: each car of the model priced from the median of the others (the
// collector measures it every run, leave one out). The whole list's figure for comparison.
function accuracyRow(c) {
  const e = DATA.score?.families?.[mkOfCar(c)]?.err, all = c.trans === "a" ? DATA.score?.err_auto : DATA.score?.err;
  if (e == null && all == null) return "";
  const pc = v => Math.round(v * 100) + "%";
  return `<dt>${L("Fair-price accuracy", "Precisão do preço justo")}</dt><dd>${e != null
    ? L(`Typically off by ${pc(e)} for this model`, `Costuma errar ${pc(e)} neste modelo`)
    : L("Too few cars of this model to measure", "Poucos carros deste modelo para medir")}${all != null
    ? L(` (${pc(all)} across all models)`, ` (${pc(all)} na média dos modelos)`) : ""}</dd>`;
}
const verOf = c => (c.trim || "").trim().toUpperCase() || null;
const verAdj = (mk, v) => ((DATA.score.versions || {})[mk] || {})[v]?.[0] || 0;
const stepOf = () => COUNTRY === "BR" ? 500 : 250;
const roundTo = (v, s = stepOf()) => Math.round(v / s) * s;
function fairAt(mk, year, km, ver, conv, lv = 0) {  // the fair-price model for any year, km and version
  const m = DATA.market?.[mk]?.model;
  if (!m) return null;
  return Math.exp(m[0] + m[1] * km / 1e4 + m[2] * (year - 2000) + (conv ? DATA.b_conv || 0 : 0) + verAdj(mk, ver) + lv);
}
function typicalKm(name, year) {
  const same = DATA.cars.filter(c => c.name === name && c.year === year && c.km).map(c => c.km);
  return same.length >= 5 ? medv(same) : medv(DATA.cars.filter(c => c.name === name && c.km).map(c => c.km));
}
const fairUsed = c => LOCAL && c._lf ? c._lf : c.fair;
function cutStats(cars) {                        // price cuts since tracking began
  const cut = cars.filter(c => c.hist && c.hist.some(([, p], i) => i && p < c.hist[i - 1][1]));
  return {n: cut.length, share: cars.length ? cut.length / cars.length : 0, med: cut.length ? medv(cut.map(c => 1 - c.price / c.hist[0][1])) : null};
}
function roomOf(name) {                          // typical negotiating room for this model: observed cuts, else 5%
  const s = cutStats(DATA.cars.filter(c => c.name === name));
  return s.n >= 5 && s.med ? Math.max(.03, Math.min(.10, s.med)) : .05;
}
function offerFor(c) {
  const F = fairUsed(c);
  if (!F || !c.price) return null;
  const D = dealCuts(), k = dealOf(1 - c.price / F);
  let room = roomOf(c.name);
  if (c.days_src === "site" && c.days > 60) room += .02;              // older ads: sellers bend more
  const base = Math.min(c.price, F);
  return {F, k, room, start: roundTo(base * (1 - room)), close: roundTo(base * (1 - room / 2)), max: roundTo(F * (1 + D.good))};
}
// no fair-price verdict when the price is hidden or the km can't be right (667,435 km on a Monza)
const noDeal = c => c.red.includes("Price hidden") || c.red.includes("Mileage looks wrong");
function dealPill(c) {
  const vs = vsOf(c), k = dealOf(vs);
  if (!k || noDeal(c)) return "";
  const pct = Math.round(Math.abs(vs) * 100);
  return `<span class="deal dl-${k}">${L(...DEAL_SHORT[k])}${pct >= 1 && k !== "fair" ? ` <b>${vs > 0 ? "−" : "+"}${pct}%</b>` : ""}</span>`;
}
function dealScale(vs, extra = []) {             // six equal bands, a marker for this price, ticks for other references
  const W = 340, n = DEAL_ORDER.length, w = (W - (n - 1) * 3) / n, D = dealCuts(), k = dealOf(vs);
  const edges = {sus: [D.sus + .06, D.sus], great: [D.sus, D.great], good: [D.great, D.good], fair: [D.good, -D.good],
                 high: [-D.good, -D.great], over: [-D.great, -D.great - .06]};
  const xOf = v => {                             // position of a "fraction under fair" on the band scale
    for (let i = 0; i < n; i++) {
      const [a, b] = edges[DEAL_ORDER[i]];
      if ((v <= a && v >= b) || (i === 0 && v > a) || (i === n - 1 && v < b)) {
        const t = Math.max(0, Math.min(1, (a - v) / (a - b)));
        return i * (w + 3) + t * w;
      }
    }
    return W / 2;
  };
  const bands = DEAL_ORDER.map((d, i) => `<rect x="${(i * (w + 3)).toFixed(1)}" y="16" width="${w.toFixed(1)}" height="12" rx="4" fill="${DEAL_COL[d]}" opacity="${d === k ? 1 : .32}"/>
      <text x="${(i * (w + 3) + w / 2).toFixed(1)}" y="44" text-anchor="middle" class="${d === k ? "vl" : ""}">${L(...DEAL_SHORT[d])}</text>`).join("");
  const ticks = extra.map(([v, lab]) => `<line x1="${xOf(v).toFixed(1)}" x2="${xOf(v).toFixed(1)}" y1="12" y2="32" stroke="var(--text)" stroke-width="1.5" stroke-dasharray="2 2"/>
      <text x="${Math.min(W - 2, Math.max(2, xOf(v))).toFixed(1)}" y="58" text-anchor="middle">${lab}</text>`).join("");
  const x = xOf(vs);
  return `<svg class="viz" viewBox="0 0 ${W} ${extra.length ? 62 : 50}" role="img" aria-label="${dealName(k)}">${bands}
    <line x1="${xOf(0).toFixed(1)}" x2="${xOf(0).toFixed(1)}" y1="12" y2="32" stroke="var(--text)" stroke-width="2"/>${ticks}
    <path d="M${x.toFixed(1)} 13 l-6 -9 h12 z" fill="var(--text)"/></svg>`;
}
function verdictHTML(c) {
  const o = offerFor(c);
  if (!o || noDeal(c)) return "";
  const vs = 1 - c.price / o.F, k = dealOf(vs), mk = mkOfCar(c), pct = Math.round(Math.abs(vs) * 100);
  const hard = c.red.some(f => HARD().includes(f)), where = LOCAL && c._lf ? L(` near ${esc(LOC.active.name)}`, ` perto de ${esc(LOC.active.name)}`) : "";
  const what = esc([c.name, c.year, verOf(c) || "", c.trans === "a" ? L("automatic", "automático") : ""].filter(Boolean).join(" "));
  const why = [];
  why.push(Math.abs(vs) < .01 ? L(`At the fair price${where} for a ${what} with ${kmFmt(c.km)}.`, `No preço justo${where} para um ${what} com ${kmFmt(c.km)}.`)
    : L(`${pct}% ${vs > 0 ? "under" : "over"} the fair price${where} (${money(o.F)}) for a ${what} with ${kmFmt(c.km)}.`,
        `${pct}% ${vs > 0 ? "abaixo" : "acima"} do preço justo${where} (${money(o.F)}) para um ${what} com ${kmFmt(c.km)}.`));
  const tk = c.year && c.km ? typicalKm(c.name, c.year) : null;
  if (tk && c.km < tk * .8) why.push(L(`Low km for a ${c.year} (typical: ${kmFmt(Math.round(tk))}).`, `Km baixa para um ${c.year} (típico: ${kmFmt(Math.round(tk))}).`)
    + (Math.abs(Math.exp(DATA.market?.[mk]?.model?.[1] || 0) - 1) < .005 ? L(" The market barely charges for it: an advantage for you.", " O mercado quase não cobra por isso: vantagem para você.") : ""));
  if (tk && c.km > tk * 1.25) why.push(L(`High km for a ${c.year} (typical: ${kmFmt(Math.round(tk))}): check maintenance records.`, `Km alta para um ${c.year} (típico: ${kmFmt(Math.round(tk))}): peça o histórico de revisões.`));
  if (!verOf(c) && DATA.score.versions?.[mk]) why.push(L("Version not identified: the fair price uses the average of the versions. Confirm it with the seller.", "Versão não identificada: o preço justo usa a média das versões. Confirme com o vendedor."));
  const tc = totalChange(c);
  if (tc && tc.diff < 0) why.push(L(`Price already cut by ${money(-tc.diff)} since ${fmtDate(tc.since)}: the seller is open to offers.`, `Já baixou ${money(-tc.diff)} desde ${fmtDate(tc.since)}: o vendedor está aberto a propostas.`));
  if (c.days_src === "site" && c.days > 60) why.push(L(`Listed ${c.days} days ago: more room to negotiate.`, `Anunciado há ${c.days} dias: mais margem para negociar.`));
  if (hard) why.push(L("The ad mentions an auction or insurance write-off history, which explains part of a low price. Only buy with a full inspection report.",
                       "O anúncio cita leilão ou sinistro, o que explica parte de um preço baixo. Só compre com laudo cautelar."));
  const reds = c.red.filter(f => !HARD().includes(f) && f !== "Price hidden");
  if (reds.length) why.push(L(`Watch out: ${reds.map(flagTxt).join(", ")}.`, `Atenção: ${reds.map(flagTxt).join(", ")}.`));
  if (c.green.length) why.push(L(`Good signs: ${c.green.map(flagTxt).join(", ")}.`, `Pontos positivos: ${c.green.map(flagTxt).join(", ")}.`));
  if (c.trans === "u" || c.trans === "c") why.push(L("Confirm it really is a manual before visiting.", "Confirme que é mesmo manual antes de ir ver."));
  if ((c.conf ?? 1) < .6) why.push(L("Few cars of this model for sale: the fair price is rough.", "Poucos carros deste modelo à venda: o preço justo é aproximado."));
  const fipe = fipeOf(c);
  if (fipe) {
    const s = DATA.fipe?.series?.[c.fipe_k], mon = monShort(DATA.fipe?.month), d = c.price / fipe - 1, p = Math.round(Math.abs(d) * 100);
    why.push(L(`FIPE table${mon ? ` (${mon})` : ""}${s ? ` for ${esc(s.name)}, ${c.year}` : ""}: ${money(fipe)}. ${p < 1 ? "This ad asks about the same." : `This ad asks ${p}% ${d > 0 ? "more" : "less"}.`}`,
               `Tabela FIPE${mon ? ` (${mon})` : ""}${s ? ` para ${esc(s.name)}, ${c.year}` : ""}: ${money(fipe)}. ${p < 1 ? "Este anúncio pede praticamente o mesmo." : `Este anúncio pede ${p}% ${d > 0 ? "a mais" : "a menos"}.`}`)
      + (d > .5 ? L(" FIPE rarely reflects rare or collectible cars.", " A FIPE raramente reflete carros raros ou de coleção.") : ""));
  }
  let offer;
  if (k === "sus") offer = `<p class="warnline">${L("This price is far below the market. Before any deposit: ask why, check the documents and get an inspection report. It is often a scam, an auction car, a write-off or a hidden fault.",
                                                    "Este preço está muito abaixo do mercado. Antes de qualquer sinal: pergunte o motivo, confira os documentos e faça o laudo cautelar. Costuma ser golpe, carro de leilão, sinistro ou defeito escondido.")}</p>`;
  else if (k === "high" || k === "over") offer = `<dl class="kv"><dt>${L("Worth it at", "Vale a pena por")}</dt><dd>${L("up to", "até")} ${money(o.max)}</dd>
      <dt>${L("Open with", "Proponha")}</dt><dd>${money(o.start)}</dd></dl><p class="fine">${L("Above that, similar cars cost less: compare before visiting.", "Acima disso, carros parecidos custam menos: compare antes de ir ver.")}</p>`;
  else offer = `<dl class="kv"><dt>${L("Open with", "Proponha")}</dt><dd>${money(o.start)}</dd><dt>${L("Good deal at", "Bom fechamento")}</dt><dd>${L("up to", "até")} ${money(Math.max(o.close, o.start))}</dd>
      <dt>${L("Don't pay over", "Não pague mais que")}</dt><dd>${money(Math.min(o.max, c.price))}</dd></dl>`;
  const ticks = fipe ? [[1 - fipe / o.F, "FIPE"]] : [];
  return `<section class="verdict v-${k}">
    <div class="v-head"><b>${dealName(k)}</b><span>${money(c.price)}${pct >= 1 ? `, ${pct}% ${vs > 0 ? L("under", "abaixo do") : L("over", "acima do")} ${L("fair", "justo")}` : ""}</span></div>
    ${dealScale(vs, ticks)}
    <p class="fine" style="margin-top:2px">${L("Triangle: this ad. Line: fair price", "Triângulo: este anúncio. Linha: preço justo")} ${money(o.F)}${where}.</p>
    ${offer}
    <ul class="why">${why.map(x => `<li>${x}</li>`).join("")}</ul>
    <button class="linkbtn" type="button" data-checklist="${esc(c.name)}">${L("What to check before buying", "O que verificar antes de comprar")}</button>
    <p class="fine">${L("This judges the price, not the car's condition.", "Isto avalia o preço, não o estado do carro.")}</p>
  </section>`;
}

// What to check: general steps for each country, then the model's own list (CHECKS, filled from data/guides.json)
let GUIDES = null;
const fipeOf = c => c.fipe || null;
const monShort = m => m ? String(m).replace(/^(\S{3})\S*(?: de |\/)(\d{4})$/, "$1/$2") : "";   // "novembro de 2026" -> "nov/2026"
function loadGuides() {
  if (GUIDES) return Promise.resolve(GUIDES);
  return fetch("data/guides.json").then(r => r.ok ? r.json() : {}).catch(() => ({})).then(g => (GUIDES = g || {}));
}
function checklistSheet(name) {
  loadGuides().then(G => {
    const fam = (allNames().find(n => n.name === name) || {}).family;
    const gen = (G.general || {})[COUNTRY] || [], mod = ((G.models || {})[fam] || {});
    const items = (mod.items || []).filter(it => !it.only || it.only === COUNTRY);       // some checks are one country's
    const item = it => `<li><b>${esc(PT() ? it.pt || it.en : it.en)}</b>${it.why_en ? `<br><span class="m">${esc(PT() ? it.why_pt || it.why_en : it.why_en)}</span>` : ""}
      ${it.src ? `<br><a href="${esc(it.src)}" target="_blank" rel="noopener" class="src-link">${L("Source", "Fonte")}: ${esc(new URL(it.src).hostname.replace(/^www\./, ""))}</a>` : ""}</li>`;
    openSheet(`<h2>${L("What to check", "O que verificar")}</h2>
      ${items.length ? `<h3>${esc(name)}</h3><p class="sub">${esc(PT() ? mod["intro_pt_" + COUNTRY] || mod.intro_pt || mod.intro_en || "" : mod["intro_en_" + COUNTRY] || mod.intro_en || "")}</p><ol class="checks">${items.map(item).join("")}</ol>` : ""}
      <h3>${L("Every used car", "Todo carro usado")}</h3><ol class="checks">${gen.map(item).join("")}</ol>
      <p class="fine">${L("A list to help you ask the right questions; it doesn't replace an inspection by a mechanic you trust.",
                          "Uma lista para ajudar a fazer as perguntas certas; não substitui a vistoria de um mecânico de confiança.")}</p>`,
      L("What to check", "O que verificar"));
  });
}

// Year by year: how much each newer year costs, for the same km and version
function yearSteps(cars, mk) {
  const m = DATA.market?.[mk]?.model;
  if (!m) return null;
  const kmRef = medv(cars.filter(c => c.km).map(c => c.km));
  const g = {};
  cars.forEach(c => {
    if (!c.year || !c.km || !c.price) return;
    const p = c.price * Math.exp(-m[1] * (c.km - kmRef) / 1e4 - verAdj(mk, verOf(c)) - (c.body === "conv" ? DATA.b_conv || 0 : 0));
    (g[c.year] = g[c.year] || []).push(p);
  });
  const ys = Object.keys(g).map(Number).filter(y => g[y].length >= 5).sort((a, b) => a - b);
  const med = Object.fromEntries(ys.map(y => [y, medv(g[y])]));
  const steps = ys.slice(1).map((y, i) => ({y, from: ys[i], step: ys[i] === y - 1 ? med[y] / med[ys[i]] - 1 : null})).filter(s => s.step != null);
  const pos = steps.filter(s => s.step > 0).map(s => s.step), avg = pos.length ? pos.reduce((a, b) => a + b, 0) / pos.length : 0;
  return {ys, med, n: Object.fromEntries(ys.map(y => [y, g[y].length])), steps, avg, kmRef,
          best: steps.filter(s => s.step <= Math.max(.01, avg * .4)), jumps: steps.filter(s => avg && s.step >= Math.max(.06, avg * 1.8))};
}

function guideCard(name, cars, mk) {             // the plain-language buying guide for one model
  const D = dealCuts(), lv = LOCAL ? LOCAL.lv : 0, m = DATA.market?.[mk]?.model;
  if (!cars.length || !m) return "";
  const S = yearSteps(cars, mk) || {steps: [], best: [], jumps: [], ys: []};
  const buy = [];
  S.best.forEach(s => buy.push(s.step <= 0
    ? L(`<b>${s.y}</b> costs no more than ${s.from} (${pctTxt(s.step)} for the same km and version): the newer year is the better buy.`,
        `<b>${s.y}</b> não custa mais que ${s.from} (${pctTxt(s.step)} com a mesma km e versão): o ano mais novo é a melhor compra.`)
    : L(`<b>${s.y}</b> costs only ${pctSmall(s.step)} more than ${s.from}: good value for a newer car.`,
        `<b>${s.y}</b> custa só ${pctSmall(s.step)} a mais que ${s.from}: bom custo-benefício por um carro mais novo.`)));
  S.jumps.forEach(s => buy.push(L(`<b>${s.y}</b> costs ${pctAbs(s.step)} more than ${s.from}: a ${s.from} saves the most.`,
                                  `<b>${s.y}</b> custa ${pctAbs(s.step)} a mais que ${s.from}: um ${s.from} economiza mais.`)));
  const V = (DATA.score.versions || {})[mk];
  if (V) {
    const vs = Object.entries(V).sort((a, b) => a[1][0] - b[1][0]), lo = vs[0], hi = vs[vs.length - 1], top = vs.slice().sort((a, b) => b[1][1] - a[1][1])[0];
    buy.push(L(`Versions: <b>${esc(hi[0])}</b> costs about ${pctAbs(Math.exp(hi[1][0] - lo[1][0]) - 1)} more than <b>${esc(lo[0])}</b>; ${esc(top[0])} is the most common.`,
               `Versões: <b>${esc(hi[0])}</b> custa cerca de ${pctAbs(Math.exp(hi[1][0] - lo[1][0]) - 1)} a mais que <b>${esc(lo[0])}</b>; ${esc(top[0])} é a mais comum.`));
  }
  const kmEff = Math.exp(m[1]) - 1;
  buy.push(Math.abs(kmEff) < .005 ? L("Km barely changes the price here: for the same money, pick the lowest km.", "A km quase não muda o preço aqui: pelo mesmo valor, escolha a de km mais baixa.")
    : L(`Each 10,000 km more takes about ${pctSmall(kmEff)} off the price.`, `Cada 10 mil km a mais tira cerca de ${pctSmall(kmEff)} do preço.`));
  const byY = {};
  cars.forEach(c => { if (c.year) (byY[c.year] = byY[c.year] || []).push(c); });
  const pay = Object.entries(byY).sort((a, b) => b[1].length - a[1].length).slice(0, 3).sort((a, b) => a[0] - b[0]).map(([y, cs]) => {
    const vc = {}; cs.forEach(c => { const v = verOf(c); if (v) vc[v] = (vc[v] || 0) + 1; });
    const ver = Object.entries(vc).sort((a, b) => b[1] - a[1])[0]?.[0] || null, km = medv(cs.filter(c => c.km).map(c => c.km)) || S.kmRef;
    const F = fairAt(mk, +y, km, ver, cs.filter(c => c.body === "conv").length > cs.length / 2, lv);
    return F ? `<li><b>${y}${ver ? " " + esc(ver) : ""}</b>, ~${kmFmt(Math.round(km / 1000) * 1000)}: ${kShort(F * (1 - D.good))} – ${kShort(F * (1 + D.good))}</li>` : "";
  }).join("");
  const neg = [], cs = cutStats(cars);
  if (cs.n >= 5) neg.push(L(`${Math.round(cs.share * 100)}% of sellers have already cut their price, by a median ${pctSmall(cs.med)}.`,
                            `${Math.round(cs.share * 100)}% dos vendedores já baixaram o preço, em mediana ${pctSmall(cs.med)}.`));
  const dated = cars.filter(c => c.days_src === "site" && c.vs_fair != null);
  const fresh = dated.filter(c => c.days <= 30).map(c => -c.vs_fair), stale = dated.filter(c => c.days > 60).map(c => -c.vs_fair);
  if (fresh.length >= 5 && stale.length >= 5 && medv(stale) - medv(fresh) > .015)
    neg.push(L(`Ads listed over 60 days ask ${pctAbs(medv(stale) - medv(fresh))} more than new ones: push harder on those.`,
               `Anúncios com mais de 60 dias pedem ${pctAbs(medv(stale) - medv(fresh))} a mais que os novos: negocie mais forte neles.`));
  neg.push(L(`Open around ${Math.round(roomOf(name) * 100)}% below the fair price and justify it with what the car needs (tyres, service, km).`,
             `Comece cerca de ${Math.round(roomOf(name) * 100)}% abaixo do preço justo e justifique com o que o carro precisa (pneus, revisões, km).`));
  neg.push(L(`Don't pay over the top of the fair range unless the car is exceptional (full records, one owner, low km).`,
             `Não passe do topo da faixa justa, a não ser que o carro seja excepcional (revisões completas, único dono, km baixa).`));
  const sus = cars.filter(c => dealOf(vsOf(c)) === "sus").length;
  const warn = [L(`Prices ${Math.round(D.sus * 100)}%+ under fair${sus ? ` (${sus} ${sus === 1 ? "ad" : "ads"} now)` : ""}: often a scam, an auction car, a write-off or a hidden fault. Ask why before anything else.`,
                  `Preço ${Math.round(D.sus * 100)}%+ abaixo do justo${sus ? ` (${sus} ${sus === 1 ? "anúncio" : "anúncios"} agora)` : ""}: costuma ser golpe, leilão, sinistro ou defeito escondido. Pergunte o motivo antes de tudo.`),
                L("Never pay a deposit before seeing the car and its documents in person.", "Nunca pague sinal antes de ver o carro e os documentos pessoalmente.")];
  const counts = {};
  cars.forEach(c => { const k = dealOf(vsOf(c)); if (k) counts[k] = (counts[k] || 0) + 1; });
  const mix = ["great", "good", "fair", "high", "over"].map(k => counts[k] ? `<span class="deal dl-${k}">${L(...DEAL_SHORT[k])} <b>${counts[k]}</b></span>` : "").join("");
  const sec = (t, body) => body ? `<h3>${t}</h3>${body}` : "";
  return `<section class="ana guide"><h2>${L("Buying guide", "Guia de compra")}</h2>
    <p class="sub">${L(`From ${nf(cars.length)} ads${LOCAL ? ` near ${esc(LOC.active.name)}` : ""}, comparing like with like. It judges prices, not each car's condition.`,
                       `A partir de ${nf(cars.length)} anúncios${LOCAL ? ` perto de ${esc(LOC.active.name)}` : ""}, comparando carros equivalentes. Avalia preços, não o estado de cada carro.`)}</p>
    <div class="mix">${mix}</div>
    ${sec(L("Which to buy", "Qual comprar"), `<ul class="facts-list">${buy.map(x => `<li>${x}</li>`).join("")}</ul>`)}
    ${sec(L("What to pay", "Quanto pagar") + (LOCAL ? L(" here", " aqui") : ""), pay ? `<ul class="facts-list">${pay}</ul><p class="fine">${L("Fair range for the most common version and km of the years with most ads.", "Faixa justa para a versão e a km mais comuns dos anos com mais anúncios.")}</p>` : "")}
    ${sec(L("How to negotiate", "Como negociar"), `<ul class="facts-list">${neg.map(x => `<li>${x}</li>`).join("")}</ul>`)}
    ${sec(L("Warning signs", "Sinais de alerta"), `<ul class="facts-list">${warn.map(x => `<li>${x}</li>`).join("")}</ul>`)}
    <button class="linkbtn" type="button" data-checklist="${esc(name)}">${L("What to check before buying", "O que verificar antes de comprar")}</button>
  </section>`;
}
function guideOverview(cars) {                   // "All": where the good prices are, and the general steps
  const rows = DATA.names.map(n => {
    const cs = cars.filter(c => c.name === n.name), good = cs.filter(c => ["great", "good"].includes(dealOf(vsOf(c)))).length;
    return cs.length ? `<li><span class="dot" style="--c:${n.color}"></span>${esc(n.name)}: <b>${good}</b> ${L("good or great prices", "com preço bom ou ótimo")} ${L("of", "de")} ${nf(cs.length)}</li>` : "";
  }).join("");
  return `<section class="ana guide"><h2>${L("Buying guide", "Guia de compra")}</h2>
    <p class="sub">${L("Pick a model above for advice on years, versions, prices and negotiating.", "Escolha um modelo acima para ver conselhos de ano, versão, preço e negociação.")}</p>
    <h3>${L("Good prices right now", "Bons preços agora")}${LOCAL ? L(" here", " aqui") : ""}</h3><ul class="facts-list plain">${rows}</ul>
    <button class="linkbtn" type="button" data-checklist="">${L("What to check before buying any used car", "O que verificar antes de comprar qualquer usado")}</button></section>`;
}

// Photo gallery on the card (photos asked for without a Referer: some image hosts refuse other sites' pages): the
// first photo comes with the list; the others from data/<list>_photos.json, loaded
// once the list shows. Swipe sideways through them (a CSS scroll-snap strip: the browser picks one direction per
// gesture, so scrolling the page down never moves the photos); a small "1/12" under the photo counts them.
const MORE = {};                                 // photos file -> {car id: [addresses]}, filled when it loads
const unpackPhotos = p => {                      // '<prefix>{}<suffix> tok tok' (the collector's pack_photos)
  if (!p || !p.includes(" ")) return [];
  const [tpl, ...toks] = p.split(" "), i = tpl.indexOf("{}");
  return toks.filter(Boolean).map(t => tpl.slice(0, i) + t + tpl.slice(i + 2));
};
const morePhotos = c => (MORE[DATA?.photos_file] || {})[c.id] || [];
const photosKnown = c => !!(MORE[DATA?.photos_file] || {})[c.id];   // the collector has read the ad's whole set
function galHTML(c) {
  const more = morePhotos(c);
  return `<div class="gal">` +
    `<img class="pic" src="${esc(c.photos[0])}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-alt="${esc(c.photos[1] || "")}">` +
    more.map(u => `<img class="pic more" src="${esc(u)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`).join("") + `</div>` +
    (more.length ? `<button class="gnav prev" type="button" aria-label="${L("Previous photo", "Foto anterior")}" hidden>‹</button>` +
      `<button class="gnav next" type="button" aria-label="${L("Next photo", "Próxima foto")}">›</button>` : "");
}
// "1/12", or "1/1" for an ad known to have one photo; nothing while the ad's photos have not been read yet
const countHTML = c => c.photos.length && photosKnown(c) ? `<span class="pcount">1/${morePhotos(c).length + 1}</span>` : "";
function loadMorePhotos() {                      // after the list shows: fetch the gallery file, then add the photos in place
  const file = DATA?.photos_file;
  if (!file || MORE[file]) return;
  MORE[file] = {};
  fetch("data/" + file + "?" + String(DATA.updated || "").slice(0, 16), {cache: "no-cache"})
    .then(r => r.ok ? r.json() : {}).catch(() => ({})).then(m => {
      for (const id in m) MORE[file][id] = unpackPhotos(m[id]);
      if (DATA?.photos_file !== file) return;
      document.querySelectorAll("#list .card[data-id]").forEach(el => {
        const c = carById(el.dataset.id), gal = el.querySelector(".gal");
        if (!c || !gal || gal.children.length > 1 || !photosKnown(c) || el.querySelector(".pcount")) return;
        const extra = document.createElement("div");
        extra.innerHTML = galHTML(c);                 // the first photo stays as it is (already loaded or fallen back)
        gal.append(...[...extra.querySelector(".gal").children].slice(1));
        gal.after(...[...extra.children].filter(x => x.classList.contains("gnav")));
        if (gal.children.length) el.querySelector(".nophoto")?.setAttribute("hidden", "");   // first photo had failed
        if (gal.children.length) el.querySelector(".body").insertAdjacentHTML("afterbegin", `<span class="pcount">1/${gal.children.length}</span>`);
      });
    });
}
function galMoved(g) {                           // keep "n/total" and the arrows in step with the strip
  if (!g.children.length) return;
  const n = g.children.length, i = Math.min(n - 1, Math.round(g.scrollLeft / Math.max(1, g.clientWidth)));
  const card = g.closest(".card");
  const pc = card?.querySelector(".pcount");
  if (pc) pc.textContent = `${i + 1}/${n}`;
  const pv = card?.querySelector(".gnav.prev"), nx = card?.querySelector(".gnav.next");
  if (pv) pv.hidden = i === 0;
  if (nx) nx.hidden = i >= n - 1;
}
document.addEventListener("scroll", e => { if (e.target instanceof Element && e.target.classList.contains("gal")) galMoved(e.target); },
  {capture: true, passive: true});
function card(c) {
  const col = nameColor(c.name), site = SITES[c.source] || {label: c.source || L("Saved", "Salvo"), domain: ""};
  const g = GB()[c.trans] || GB().u;
  const deal = dealPill(c);                     // price label against the local fair price while a town is selected
  const tc = totalChange(c);
  const change = tc && tc.diff
      ? `<span class="tag ${tc.diff < 0 ? "drop" : "rise"}">${tc.diff < 0 ? "▼" : "▲"} ${money(Math.abs(tc.diff))}</span>` : "";
  const km = c.km ?? 0, kmW = Math.min(100, km / 250000 * 100);
  const flags = c.red.map(f => `<span class="flag${HARD().includes(f) ? " hard" : ""}">${flagTxt(f)}</span>`).join("");
  return `<article class="card${c.mine || c.shared ? " ext" : ""}" tabindex="0" data-id="${esc(c.id)}" aria-label="${esc(c.year + " " + c.name + ", " + money(c.price))}">
    <div class="photo">
      ${c.photos.length ? galHTML(c) : ""}
      <span class="nophoto"${c.photos.length ? " hidden" : ""}>${L("No photo", "Sem foto")}</span>
      <span class="name" style="--c:${col}">${esc(c.name)}</span>
      ${gauge(scoreOf(c))}
      <span class="src">${site.domain ? `<img src="https://www.google.com/s2/favicons?domain=${site.domain}&sz=64" alt="" loading="lazy">` : ""}${esc(site.label)}${(c.also || []).map(a => " + " + esc((SITES[a.source] || {label: a.source}).label)).join("")}</span>
      <span class="tags">${c.shared ? `<span class="tag grp">${L("Group", "Grupo")}</span>` : c.mine ? `<span class="tag grp">${L("Saved", "Salvo")}</span>`
        : isNew(c) ? `<span class="tag new">${L("New", "Novo")}</span>` : ""}${change}${daysTag(c)}</span>
    </div>
    <div class="body">
      <div class="row1"><span class="price">${money(c.price)}</span>${deal}
        <button class="info" data-info="${esc(c.id)}" aria-label="${L("Details", "Detalhes")}">
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="9" cy="9" r="7.2"/><path d="M9 8v5"/><circle cx="9" cy="5.3" r=".6" fill="currentColor"/></svg>
        </button></div>
      ${countHTML(c)}
      ${flags ? `<div class="flags">${flags}</div>` : ""}
      <div class="facts">
        <span class="fact year" style="${yearShade(c.year)}">${c.year ?? ""}</span>
        <span class="fact km">${kmFmt(c.km)}<i style="width:${kmW}%"></i></span>
        <span class="fact ${g.cls}">${g.label}</span>
        <span class="fact body-${esc(c.body)}">${BD()[c.body] || BD().unk}</span>
        ${c.trim ? `<span class="fact trim">${esc(c.trim)}</span>` : ""}
      </div>
      ${c.place ? `<div class="place"><svg width="12" height="14" viewBox="0 0 12 14" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M6 13s4.5-4.2 4.5-7.5a4.5 4.5 0 0 0-9 0C1.5 8.8 6 13 6 13Z"/><circle cx="6" cy="5.5" r="1.6"/></svg>${esc(c.place)}${LOC.active && c._dist != null ? `<span class="dist">${c._dist < 1 ? L("in town", "na cidade") : Math.round(c._dist) + " km"}</span>` : ""}</div>` : ""}
    </div></article>`;
}
const ICON = {
  search: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="7" cy="7" r="4.6"/><path d="m10.5 10.5 3.5 3.5"/></svg>',
  x: '<svg class="x" width="12" height="12" viewBox="0 0 12 12" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 3l6 6M9 3 3 9"/></svg>',
  check: '<svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="#10151c" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 7.4 2.7 2.6L11 4.4"/></svg>',
  bell: '<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M5 14V9a5 5 0 0 1 10 0v5l1.5 2h-13zM8 17.5a2 2 0 0 0 4 0"/></svg>',
  star: '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2.6l2.3 4.8 5.2.7-3.8 3.6.9 5.2L10 14.4l-4.6 2.5.9-5.2-3.8-3.6 5.2-.7z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
};
const gKey = () => "cw-garage-" + COUNTRY;
function garageList() {                         // [{k: "Brand|Model", g: [names] or null for all}]; older versions kept names or keys
  let g = lsGet(gKey(), null);
  if (!g) {
    const old = lsGet("cw-pins-" + COUNTRY, []), names = allNames();
    g = [...new Set(old.map(x => names.find(n => n.name === x)).filter(Boolean).map(mKey))];
  }
  g = g.map(x => typeof x === "string" ? {k: x, g: null} : x);
  lsSet(gKey(), g);
  return g;
}
function garageKeys() { return garageList().map(x => x.k); }
function togglePin(key, gens) {                 // star: the generations picked right now, or all of them
  const g = garageList();
  lsSet(gKey(), g.some(x => x.k === key) ? g.filter(x => x.k !== key) : [...g, {k: key, g: gens && gens.length ? gens : null}]);
}
function garageGens(m) {                         // the starred generations of a model (all when none were named)
  const e = garageList().find(x => x.k === m.key), want = e && e.g ? m.gens.filter(g => e.g.includes(g.name)) : m.gens;
  return want.length ? want : m.gens;
}
function adCounts() { const k = {}; for (const c of DATA.cars) k[c.name] = (k[c.name] || 0) + 1; return k; }
const modelOfName = n => n.model || ((DATA.families || []).find(f => f.family === n.family) || {}).model || n.name;
const mKey = n => (n.brand || "") + "|" + modelOfName(n) + (n.daily ? "|d" : "");   // daily drivers are their own model card
function modelsHere() {                          // every model of this list: its generations, ads, new ads, best deal, a photo
  const st = {};
  for (const c of DATA.cars) {
    const s = st[c.name] ??= {n: 0, fresh: 0, from: Infinity, best: null, deals: 0, photo: "", ps: -1};
    s.n++; if (isNew(c)) s.fresh++;
    if (c.price && c.price < s.from) s.from = c.price;
    const vs = vsOf(c), k = dealOf(vs);
    if (k === "great" || k === "good") { s.deals++; if (s.best == null || vs > s.best) s.best = vs; }
    const sc = scoreOf(c) ?? 0;
    if ((c.photos || []).length && sc > s.ps) { s.ps = sc; s.photo = c.photos[0]; }
  }
  const M = new Map();
  const add = n => {
    const k = mKey(n);
    if (!M.has(k)) M.set(k, {key: k, brand: n.brand, model: modelOfName(n), daily: !!n.daily, gens: [], n: 0, fresh: 0, from: Infinity, best: null, deals: 0, photo: "", ps: -1});
    const m = M.get(k), s = st[n.name];
    if (m.gens.some(g => g.name === n.name)) return;
    m.gens.push({...n, s: s || null});
    if (!s) return;
    m.n += s.n; m.fresh += s.fresh; m.deals += s.deals; m.from = Math.min(m.from, s.from);
    if (s.best != null && (m.best == null || s.best > m.best)) m.best = s.best;
    if (s.photo && s.ps > m.ps) { m.ps = s.ps; m.photo = s.photo; }
  };
  DATA.names.forEach(add);
  if (!AUTO) (DATA.names_all || []).forEach(add);
  for (const m of M.values()) m.gens.sort((a, b) => a.years[0] - b.years[0] || a.name.localeCompare(b.name));
  return M;
}
function genLabel(g, m) {                        // "E46" for E46 M3, unless that would leave two the same
  const drop = new Set(m.model.toLowerCase().split(/[\s/]+/).filter(Boolean));
  const cut = n => n.split(/\s+/).filter(w => !drop.has(w.toLowerCase())).join(" ").trim();
  const s = cut(g.name);
  return s && m.gens.filter(x => cut(x.name) === s).length === 1 ? s : g.name;
}
function modelToggle(m) {                        // all of a model's generations with ads, in or out
  const live = m.gens.filter(g => g.s).map(g => g.name), on = live.length && live.every(isSel);
  for (const n of live) if (isSel(n) === on) pkToggle(n);
}
const bestTxt = vs => L(`best −${Math.round(vs * 100)}%`, `melhor −${Math.round(vs * 100)}%`);
function pkToggle(name) {                       // one model in or out of the list's selection
  const b = brandOf(name), mine = DATA.names.filter(n => n.brand === b).map(n => n.name);
  if (state.brands.includes(b)) {               // the whole brand was on: keep the rest of it
    state.brands = state.brands.filter(x => x !== b);
    state.names = [...state.names.filter(n => brandOf(n) !== b), ...mine.filter(n => n !== name)];
  } else if (state.names.includes(name)) state.names = state.names.filter(n => n !== name);
  else {
    state.names = [...state.names, name];
    if (mine.length > 1 && mine.every(n => state.names.includes(n))) {   // every model of the brand: show it as the brand
      state.names = state.names.filter(n => !mine.includes(n)); state.brands = [...state.brands, b];
    }
  }
}
function pkBrand(b) {
  if (state.brands.includes(b)) state.brands = state.brands.filter(x => x !== b);
  else { state.brands = [...state.brands, b]; state.names = state.names.filter(n => brandOf(n) !== b); }
}
function renderChips() {                       // one row: the car picker, then what is picked (tap to take it off)
  const counts = adCounts(), prices = state.tab === "prices";
  const gm = MAN_DATA && MAN_DATA.auto_file          // one button showing the current gearbox; a tap switches
    ? `<button class="gmode ${AUTO ? "is-auto" : "is-man"}" data-gm="${AUTO ? "m" : "a"}" type="button"
        aria-label="${AUTO ? L("Showing automatic cars. Tap for manual.", "Mostrando carros automáticos. Toque para manual.")
                           : L("Showing manual cars. Tap for automatic.", "Mostrando carros manuais. Toque para automático.")}">
        <svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2 4.5h9M8.5 2l2.5 2.5L8.5 7M12 9.5H3M5.5 7 3 9.5 5.5 12"/></svg>${AUTO ? L("Automatic", "Automático") : "Manual"}</button>` : "";
  const pick = `<button class="chip pick" data-pick type="button" aria-haspopup="dialog">${ICON.search}${prices ? L("Car", "Carro") : L("Cars", "Carros")}</button>`;
  const x = (label, attr, n) => `<button class="chip" ${attr} aria-pressed="true" type="button" aria-label="${esc(L(`Remove ${label}`, `Tirar ${label}`))}">${esc(label)} <span class="n">${nf(n)}</span>${ICON.x}</button>`;
  let html = gm + pick;
  if (prices) {
    const ana = DATA.names.some(n => n.name === state.ana) ? state.ana : "";
    if (ana) html += x(ana, `data-name="${esc(ana)}"`, counts[ana] || 0);
    else if (effBrand()) html += x(L(`All ${effBrand()}`, `${effBrand()} (todos)`), `data-pbrand="${esc(effBrand())}"`,
      DATA.names.filter(n => n.brand === effBrand()).reduce((s, n) => s + (counts[n.name] || 0), 0));
  } else {
    const names = effNames(), brands = selBrands(), M = modelsHere(), done = new Set();
    for (const b of brands) html += x(L(`All ${b}`, `${b} (todos)`), `data-pbrand="${esc(b)}"`,
      DATA.names.filter(n => n.brand === b).reduce((s, n) => s + (counts[n.name] || 0), 0));
    for (const nm of names) {                    // a whole model picked shows as the model
      if (done.has(nm)) continue;
      const m = M.get(mKey(DATA.names.find(n => n.name === nm))), live = m ? m.gens.filter(g => g.s).map(g => g.name) : [];
      if (m && live.length > 1 && live.every(g => names.includes(g))) {
        live.forEach(g => done.add(g));
        html += x(`${m.model}`, `data-pmodelchip="${esc(m.key)}"`, m.n);
      } else { done.add(nm); html += x(nm, `data-name="${esc(nm)}"`, counts[nm] || 0); }
    }
    if (names.length + brands.length > 1) html += `<button class="chip clear" id="chipClear" type="button">${L("Clear", "Limpar")}</button>`;
  }
  $("#chips").innerHTML = html;
  fitChips();
}
function garageHTML() {                         // your starred models as cards: photo, ads, new, best deal
  const M = modelsHere(), prices = state.tab === "prices";
  const cards = garageKeys().map(k => M.get(k)).filter(Boolean);
  const mine = m => garageGens(m).filter(g => g.s);
  const on = m => prices ? garageGens(m).some(g => g.name === state.ana)
    : mine(m).length > 0 && mine(m).every(g => isSel(g.name));
  const st = m => mine(m).reduce((s, g) => ({n: s.n + g.s.n, f: s.f + g.s.fresh, b: g.s.best != null && (s.b == null || g.s.best > s.b) ? g.s.best : s.b}), {n: 0, f: 0, b: null});
  const card = m => `<button class="gc" type="button" data-gmodel="${esc(m.key)}" aria-pressed="${on(m)}">
      <span class="gc-ph">${m.photo ? `<img class="mph" src="${esc(m.photo)}" alt="" loading="lazy" decoding="async">` : ""}</span>
      <span class="gc-t"><small>${esc(m.brand)}</small><b>${esc(m.model)}</b>
        <span class="gc-g">${garageGens(m).map(g => `<i${g.s ? "" : ` class="off"`}>${esc(genLabel(g, m))}</i>`).join("")}</span>
        <span class="gc-s">${nf(st(m).n)} ${L(st(m).n === 1 ? "ad" : "ads", st(m).n === 1 ? "anúncio" : "anúncios")}${st(m).f ? `, ${nf(st(m).f)} ${L("new", st(m).f === 1 ? "novo" : "novos")}` : ""}</span>
        ${st(m).b != null ? `<span class="gc-d">${bestTxt(st(m).b)}</span>` : ""}</span></button>`;
  return `<div class="garage" role="group" aria-label="${L("Your garage", "Sua garagem")}">${cards.map(card).join("")}
    <button class="gc add" type="button" data-pick>${ICON.star}<span>${cards.length ? L("Add cars", "Adicionar") : L("Star cars to keep them here", "Marque carros com a estrela para deixá-los aqui")}</span></button>
    ${cards.length && !prices ? `<button class="gc add" type="button" data-alerts>${ICON.bell}<span>${L("Phone alerts", "Alertas no celular")}</span></button>` : ""}</div>`;
}
// Phone alerts: the collector posts each model's new ads and price cuts to its own ntfy.sh topic once a day
const alertTopic = m => `carwatch-${COUNTRY.toLowerCase()}-${(m.brand + " " + m.model).toLowerCase().normalize("NFKD")
  .replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}${m.daily ? "-daily" : ""}`;
function alertsSheet() {
  const M = modelsHere(), ms = garageKeys().map(k => M.get(k)).filter(Boolean);
  openSheet(`<h2>${L("Phone alerts", "Alertas no celular")}</h2>
    <p class="sub">${L("Once a day, after the update, CarWatch sends each starred car's new ads and price cuts to ntfy, a free notification app. Nothing to sign up for.",
      "Uma vez por dia, depois da atualização, o CarWatch envia os anúncios novos e as baixas de preço de cada carro marcado para o ntfy, um app de notificações gratuito. Sem cadastro.")}</p>
    <h3>${L("1. Install ntfy", "1. Instale o ntfy")}</h3>
    <p><a href="https://play.google.com/store/apps/details?id=io.heckel.ntfy" target="_blank" rel="noopener">Android</a> · <a href="https://apps.apple.com/app/id1625396347" target="_blank" rel="noopener">iPhone</a></p>
    <h3>${L("2. Subscribe to your cars", "2. Assine seus carros")}</h3>
    <p class="fine">${L("Android: tap Subscribe. iPhone: tap Copy, then in ntfy tap + and paste the name.", "Android: toque em Assinar. iPhone: toque em Copiar e, no ntfy, toque em + e cole o nome.")}</p>
    ${ms.length ? `<ul class="alerts">${ms.map(m => `<li><span><b>${esc(m.brand)} ${esc(m.model)}</b><small>${esc(alertTopic(m))}</small></span>
      <a class="chip" href="ntfy://ntfy.sh/${esc(alertTopic(m))}">${L("Subscribe", "Assinar")}</a>
      <button class="chip" type="button" data-copy="${esc(alertTopic(m))}">${L("Copy", "Copiar")}</button></li>`).join("")}</ul>`
      : `<p class="none">${L("Star a car first: its alerts appear here.", "Marque um carro primeiro: os alertas dele aparecem aqui.")}</p>`}
    <p class="fine">${L("Each alert covers the whole model, every generation. Anyone with a topic name can read it, and it only carries public ad details.",
      "Cada alerta cobre o modelo inteiro, todas as gerações. Quem souber o nome do tópico pode lê-lo, e ele só traz dados públicos dos anúncios.")}</p>
    ${ms.length ? watchHTML(ms) : ""}`,
    L("Phone alerts", "Alertas no celular"));
}
// Your own limits: one personal topic for the whole garage, only ads within each model's limits, and a Sunday
// summary. The site has no server, so the list is saved as a small file in the CarWatch repository through
// GitHub's new-file page (the collector reads watches/*.json; the newest file per id counts).
const REPO_BRANCH = "carwatch-test";
const watchKey = () => "cw-watch-" + COUNTRY;
function myWatch() {
  let w = lsGet(watchKey(), null);
  if (!w || !w.id) {
    const id = Array.from(crypto.getRandomValues(new Uint8Array(6)), b => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");
    w = {id, topic: `carwatch-${COUNTRY.toLowerCase()}-me-${id}`, weekly: true, models: {}, saved: null};
    lsSet(watchKey(), w);
  }
  return w;
}
function watchFileURL(ms) {
  const w = myWatch(), gh = location.hostname.endsWith(".github.io");
  const owner = gh ? location.hostname.split(".")[0] : "gustavotm7", repo = (gh && location.pathname.split("/").filter(Boolean)[0]) || "carwatch";
  const models = ms.map(m => ({topic: alertTopic(m), label: `${m.brand} ${m.model}`, ...(w.models[alertTopic(m)] || {})}));
  const body = JSON.stringify({id: w.id, country: COUNTRY.toLowerCase(), topic: w.topic, weekly: !!w.weekly, models}, null, 1);
  const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 12);
  return `https://github.com/${owner}/${repo}/new/${REPO_BRANCH}?filename=${encodeURIComponent(`watches/${COUNTRY.toLowerCase()}-${w.id}-${stamp}.json`)}&value=${encodeURIComponent(body)}`;
}
function watchHTML(ms) {
  const w = myWatch(), sym = CUR().sym.trim();
  const f = (t, k, ph, label) => `<label><span>${label}</span><input inputmode="numeric" data-w="${esc(t)}|${k}" value="${esc(String((w.models[t] || {})[k] ?? ""))}" placeholder="${ph}"></label>`;
  return `<h3>${L("3. Your own limits (optional)", "3. Seus limites (opcional)")}</h3>
    <p class="fine">${L("One alert for your whole garage, only with the ads inside your limits, plus a Sunday summary. Leave a box empty for no limit.",
      "Um alerta para a garagem toda, só com os anúncios dentro dos seus limites, e um resumo aos domingos. Deixe vazio para não limitar.")}</p>
    <ul class="alerts watch">${ms.map(m => { const t = alertTopic(m); return `<li><b>${esc(m.brand)} ${esc(m.model)}</b>
      <div class="wl">${f(t, "max_price", L("any", "qualquer"), L(`Up to ${sym}`, `Até ${sym}`))}${f(t, "max_km", L("any", "qualquer"), L("Up to km", "Até km"))}${f(t, "min_year", L("any", "qualquer"), L("From year", "A partir de"))}</div>
      ${m.daily ? `<label class="wa"><input type="checkbox" data-w="${esc(t)}|auto"${(w.models[t] || {}).auto ? " checked" : ""}> ${L("Automatics too", "Automáticos também")}</label>` : ""}</li>`; }).join("")}</ul>
    <label class="wa"><input type="checkbox" data-w="|weekly"${w.weekly ? " checked" : ""}> ${L("Sunday summary: ads for sale, median price, new and sold", "Resumo de domingo: à venda, preço mediano, novos e vendidos")}</label>
    <p><a class="primary" id="watchSave" href="${esc(watchFileURL(ms))}" target="_blank" rel="noopener">${L("Save on GitHub", "Salvar no GitHub")}</a></p>
    <p class="fine">${L("GitHub opens with the file filled in: tap Commit changes. It applies from the next daily update. Change a limit? Save again: the newest file counts.",
      "O GitHub abre com o arquivo pronto: toque em Commit changes. Vale a partir da próxima atualização diária. Mudou um limite? Salve de novo: o arquivo mais novo vale.")}${w.saved ? ` ${L("Last saved", "Salvo por último")} ${fmtShort(w.saved)}.` : ""}</p>
    <ul class="alerts"><li><span><b>${L("Your alert", "Seu alerta")}</b><small>${esc(w.topic)}</small></span>
      <a class="chip" href="ntfy://ntfy.sh/${esc(w.topic)}">${L("Subscribe", "Assinar")}</a>
      <button class="chip" type="button" data-copy="${esc(w.topic)}">${L("Copy", "Copiar")}</button></li></ul>`;
}
document.addEventListener("input", e => {
  const el = e.target.closest && e.target.closest("[data-w]");
  if (!el) return;
  const w = myWatch(), [t, k] = el.dataset.w.split("|");
  if (!t) w[k] = el.checked;
  else {
    const m = w.models[t] = w.models[t] || {};
    if (el.type === "checkbox") m[k] = el.checked;
    else { const v = parseInt(el.value.replace(/\D/g, ""), 10); if (v) m[k] = v; else delete m[k]; }
  }
  lsSet(watchKey(), w);
  const a = document.getElementById("watchSave");
  if (a) a.href = watchFileURL(garageKeys().map(k2 => modelsHere().get(k2)).filter(Boolean));
});
document.addEventListener("click", e => {
  if (e.target.closest && e.target.closest("#watchSave")) { const w = myWatch(); w.saved = new Date().toISOString(); lsSet(watchKey(), w); }
});
// Since your last visit: new ads and price cuts among the starred cars
const visitKey = () => "cw-visit-" + COUNTRY;
function inGarage(c) {
  const n = DATA.names.find(x => x.name === c.name);
  if (!n) return false;
  const e = garageList().find(x => x.k === mKey(n));
  return !!e && (!e.g || e.g.includes(c.name));
}
function sinceVisit() {
  const day = lsGet(visitKey(), null);
  if (!day) { lsSet(visitKey(), DATA.updated.slice(0, 10)); return null; }
  const out = [];
  for (const c of DATA.cars) {
    if (!inGarage(c)) continue;
    if (c.first_seen > day) out.push({c, cut: false, txt: L("new", "novo")});
    else if (c.hist && c.hist.length > 1) {
      const [d1, p1] = c.hist[c.hist.length - 1], p0 = c.hist[c.hist.length - 2][1];
      if (d1 > day && p1 < p0) out.push({c, cut: true, txt: `${money(p0)} → ${money(p1)}`});
    }
  }
  return {day, out};
}
function visitNote() {
  const v = sinceVisit();
  try { navigator.setAppBadge && (v && v.out.length ? navigator.setAppBadge(v.out.length) : navigator.clearAppBadge()); } catch (e) {}
  if (!v || !v.out.length) return "";
  const nNew = v.out.filter(x => !x.cut).length, nCut = v.out.length - nNew;
  return `<div class="visit" role="status"><span>${L("Since", "Desde")} ${fmtShort(v.day)}: <b>${[nNew ? `${nNew} ${L(nNew === 1 ? "new ad" : "new ads", nNew === 1 ? "anúncio novo" : "anúncios novos")}` : "",
      nCut ? `${nCut} ${L(nCut === 1 ? "price cut" : "price cuts", nCut === 1 ? "baixa de preço" : "baixas de preço")}` : ""].filter(Boolean).join(L(" and ", " e "))}</b> ${L("in your garage.", "na sua garagem.")}</span>
    <button type="button" data-visit>${L("Show", "Ver")}</button><button type="button" class="x" data-visit-x aria-label="${L("Mark as seen", "Marcar como visto")}">${ICON.x}</button></div>`;
}
function visitSheet() {
  const v = sinceVisit();
  lsSet(visitKey(), DATA.updated.slice(0, 10));
  openSheet(`<h2>${L("Since your last visit", "Desde sua última visita")}</h2>
    <p class="sub">${L(`Starred cars, since ${fmtDate(v.day)}.`, `Carros marcados, desde ${fmtDate(v.day)}.`)}</p>
    <ul class="rows">${v.out.map(x => carRow(x.c, `${esc(x.c.name)}, ${x.txt}`)).join("")}</ul>`, L("Since your last visit", "Desde sua última visita"));
  render();
}
function fitChips() {                           // at most two lines; the rest goes behind "+N more"
  const row = $("#chips"), kids = [...row.children];
  if (kids.length < 3 || !row.offsetParent) return;
  const h = kids[0].offsetHeight, max = kids[0].offsetTop + 2 * h + 10;
  const fits = el => el.offsetTop + el.offsetHeight <= max;
  if (fits(kids[kids.length - 1])) return;
  const clr = $("#chipClear");                   // Clear goes first (the picker has its own)
  if (clr) { clr.remove(); if (fits(row.lastElementChild)) return; }
  const more = document.createElement("button");
  more.type = "button"; more.className = "chip more"; more.dataset.pick = "";
  row.appendChild(more);
  const out = kids.filter(k => k.isConnected && !k.matches(".gmode,.pick"));
  let hidden = 0;
  while (out.length) {
    more.textContent = L(`+${hidden} more`, `+${hidden} mais`);
    if (hidden && fits(more)) break;
    out.pop().remove(); hidden++;
  }
}
let chipT = 0;
window.addEventListener("resize", () => { clearTimeout(chipT); chipT = setTimeout(() => DATA && renderChips(), 150); });
function render() {
  paintTabs();
  if (state.tab === "picks") {                 // today's top 5 in each category
    LIST = []; SHOWN = 0;
    $("#list").innerHTML = locRowHTML() + picksView();
    save();
    return;
  }
  if (state.tab === "prices") {                // market analysis of the chosen model (or all models)
    LIST = []; SHOWN = 0;
    renderChips();
    $("#list").innerHTML = locRowHTML() + garageHTML() + pricesView();
    save();
    return;
  }
  const cars = filtered();
  $("#sortScore").setAttribute("aria-pressed", state.sort === "score");
  $("#sortPrice").setAttribute("aria-pressed", state.sort === "price");
  $("#dirBtn").dataset.dir = state.dir;
  const asc = state.dir === "asc";
  $("#dirLabel").textContent = state.sort === "year" || state.sort === "new" ? (asc ? L("Oldest first", "Mais antigos") : L("Newest first", "Mais novos"))
      : state.sort === "days" ? (asc ? L("Shortest", "Menos tempo") : L("Longest", "Mais tempo"))
      : state.sort === "near" ? (asc ? L("Nearest", "Mais perto") : L("Farthest", "Mais longe"))
      : (asc ? L("Low first", "Do menor") : L("High first", "Do maior"));
  const n = activeFilterCount();
  $("#fCount").hidden = !n; $("#fCount").textContent = n;
  renderChips();
  const others = `<div class="others"><span>${(DATA.links || []).length ? L("<b>OLX, Webmotors, Mercado Livre and Marketplace</b> aren't read automatically.",
      "<b>OLX, Webmotors, Mercado Livre e Marketplace</b> não são lidos automaticamente.") : L("<b>Marketplace and other sites</b> aren't read automatically.",
      "<b>Marketplace e outros sites</b> não são lidos automaticamente.")}</span><span class="ob">${(DATA.links || []).length
      ? `<button id="othersBtn" type="button">${L("Search them", "Pesquisar")}</button>` : ""}<button id="evalBtn" type="button">${L("Check an ad", "Avaliar anúncio")}</button>${(n => n || state.ext
      ? `<button id="extBtn" type="button" aria-pressed="${state.ext}">${L("Saved and group", "Salvos e grupo")} <span class="n">${n}</span></button>` : "")(sharedCars().length)}</span></div>`;
  const autoNote = AUTO
    ? `<div class="auto-note" role="status"><span><b>${L("Automatic cars only.", "Só carros automáticos.")}</b> ${esc(DATA.names.map(n => n.name).join(L(" and ", " e ")))}.</span><button data-gm="m" type="button">${L("Back to manual", "Voltar ao manual")}</button></div>` : "";
  const word = AUTO ? L("automatic cars", "carros automáticos") : L("cars", "carros");
  const locRow = locRowHTML();
  const where = LOC.active ? " " + esc(locLabel()) : "";
  const lvl = LOCAL ? `<span class="lvl">${L("Prices here", "Preços aqui")}: ${levelTxt(LOCAL.lv)} (${basisTxt()}). ${L("Scores and % use the local price.", "Notas e % usam o preço local.")}</span>` : "";
  $("#list").innerHTML = autoNote + locRow + visitNote() + garageHTML() + others + (cars.length
    ? `<div class="count">${cars.length === DATA.cars.length ? `${nf(cars.length)} ${word}` : `${nf(cars.length)} ${L("of", "de")} ${nf(DATA.cars.length)} ${word}`}${where}${lvl}</div><div id="more"></div>`
    : LOC.active
      ? `<div class="empty">${L(`No ${word}${where} with these filters.`, `Nenhum carro${AUTO ? " automático" : ""}${where} com estes filtros.`)}<br><button id="locEdit2">${L("Change distance or town", "Mudar distância ou cidade")}</button></div>`
      : `<div class="empty">${L("No cars match these filters.", "Nenhum carro com estes filtros.")}<br><button id="clearAll">${L("Clear filters", "Limpar filtros")}</button></div>`);
  LIST = cars; SHOWN = 0;
  moreCards();
  watchMore();
  save();
}

let LIST = [], SHOWN = 0;
const BATCH = 40;                              // cards added per batch as you scroll (light on a phone)
function moreCards() {
  const m = $("#more");
  if (!m || SHOWN >= LIST.length) return;
  m.insertAdjacentHTML("beforebegin", LIST.slice(SHOWN, SHOWN + BATCH).map(card).join(""));
  SHOWN += BATCH;
}
const moreObs = "IntersectionObserver" in window
  ? new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { moreCards(); watchMore(); } }, {rootMargin: "1200px 0px"}) : null;
function watchMore() { if (!moreObs) { while (SHOWN < LIST.length) moreCards(); return; } moreObs.disconnect(); const m = $("#more"); if (m) moreObs.observe(m); }

// ---------- sheets ----------
let SHEET_OPEN = false, SHEET_HIST = 0;           // SHEET_HIST: 1 = our history entry is on top, 2 = going back from it
function openSheet(html, label, cls = "") {
  $("#sheet").className = "sheet" + (cls ? " " + cls : "");
  $("#sheet").innerHTML = `<div class="grab"></div><button class="icon-btn close" data-close aria-label="${L("Close", "Fechar")}">
    <svg width="18" height="18" viewBox="0 0 18 18" stroke="currentColor" stroke-width="1.8"><path d="M4 4l10 10M14 4 4 14"/></svg></button>` + html;
  $("#sheet").setAttribute("aria-label", label);
  $("#layer").hidden = false;
  SHEET_OPEN = true;
  if (!SHEET_HIST) { try { history.pushState({cwSheet: 1}, ""); SHEET_HIST = 1; } catch (e) {} }   // the phone's Back closes it
  requestAnimationFrame(() => requestAnimationFrame(() => $("#layer").classList.add("open")));
  $("#sheet").querySelector("[data-close]").focus({preventScroll: true});
}
function hideSheet() {
  SHEET_OPEN = false;
  $("#layer").classList.remove("open");
  setTimeout(() => { if (!SHEET_OPEN) $("#layer").hidden = true; }, 220);
}
function closeSheet() {
  if (SHEET_HIST === 1) { SHEET_HIST = 2; history.back(); }
  hideSheet();
}
window.addEventListener("popstate", () => {
  if (SHEET_HIST === 2) {                         // our own step back; a sheet opened meanwhile gets a new entry
    SHEET_HIST = 0;
    if (SHEET_OPEN) { try { history.pushState({cwSheet: 1}, ""); SHEET_HIST = 1; } catch (e) {} }
  } else if (SHEET_HIST === 1) { SHEET_HIST = 0; hideSheet(); }
});

// ---------- car picker: brands grouped by country, search, counts, pins ----------
const BRAND_COUNTRY = {Lexus: "jp", Volkswagen: "de", Audi: "de", Cadillac: "us", Fiat: "it", Renault: "fr", "Citroën": "fr", Peugeot: "fr",
  MINI: "gb", Puma: "br", Dodge: "us", Lotus: "gb",
  Acura: "jp", Datsun: "jp", Honda: "jp", Infiniti: "jp", Mazda: "jp", Mitsubishi: "jp", Nissan: "jp",
  Subaru: "jp", Toyota: "jp", BMW: "de", Porsche: "de", Chevrolet: "us", Ford: "us", Pontiac: "us", Hyundai: "kr"};
const MINI_FLAG = {                           // small flags for the country headings in the car picker
  jp: '<svg class="pk-flag" viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" fill="#fff"/><circle cx="15" cy="10" r="6" fill="#BC002D"/></svg>',
  de: '<svg class="pk-flag" viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="7" fill="#000"/><rect y="6.67" width="30" height="6.67" fill="#DD0000"/><rect y="13.33" width="30" height="6.67" fill="#FFCE00"/></svg>',
  us: '<svg class="pk-flag" viewBox="0 0 38 20" aria-hidden="true"><rect width="38" height="20" fill="#fff"/><rect y="0.00" width="38" height="1.54" fill="#B22234"/><rect y="3.08" width="38" height="1.54" fill="#B22234"/><rect y="6.15" width="38" height="1.54" fill="#B22234"/><rect y="9.23" width="38" height="1.54" fill="#B22234"/><rect y="12.31" width="38" height="1.54" fill="#B22234"/><rect y="15.38" width="38" height="1.54" fill="#B22234"/><rect y="18.46" width="38" height="1.54" fill="#B22234"/><rect width="15.2" height="10.77" fill="#3C3B6E"/></svg>',
  kr: '<svg class="pk-flag" viewBox="0 0 36 24" aria-hidden="true"><rect width="36" height="24" fill="#fff"/><g transform="rotate(33.7 18 12)"><path d="M12 12a6 6 0 0 1 12 0z" fill="#CD2E3A"/><path d="M12 12a6 6 0 0 0 12 0z" fill="#0047A0"/><circle cx="15" cy="12" r="3" fill="#CD2E3A"/><circle cx="21" cy="12" r="3" fill="#0047A0"/></g><g stroke="#000" stroke-width="1.1"><path d="M5.2 6.8l3.2-4.8M6.4 7.6l3.2-4.8M7.6 8.4l3.2-4.8M25.4 15.6l3.2 4.8M26.6 14.8l3.2 4.8M27.8 14l3.2 4.8M25.4 8.4l3.2-4.8M27.8 6.8l3.2-4.8M5.2 17.2l3.2 4.8M7.6 15.6l3.2 4.8"/></g></svg>',
  it: '<svg class="pk-flag" viewBox="0 0 30 20" aria-hidden="true"><rect width="10" height="20" fill="#009246"/><rect x="10" width="10" height="20" fill="#fff"/><rect x="20" width="10" height="20" fill="#CE2B37"/></svg>',
  fr: '<svg class="pk-flag" viewBox="0 0 30 20" aria-hidden="true"><rect width="10" height="20" fill="#0055A4"/><rect x="10" width="10" height="20" fill="#fff"/><rect x="20" width="10" height="20" fill="#EF4135"/></svg>',
  gb: '<svg class="pk-flag" viewBox="0 0 60 30" aria-hidden="true"><rect width="60" height="30" fill="#012169"/><path d="M0 0l60 30M60 0 0 30" stroke="#fff" stroke-width="6"/><path d="M0 0l60 30M60 0 0 30" stroke="#C8102E" stroke-width="2"/><path d="M30 0v30M0 15h60" stroke="#fff" stroke-width="10"/><path d="M30 0v30M0 15h60" stroke="#C8102E" stroke-width="6"/></svg>',
  br: '<svg class="pk-flag" viewBox="0 0 30 21" aria-hidden="true"><rect width="30" height="21" fill="#009C3B"/><path d="M15 2.5 27 10.5 15 18.5 3 10.5z" fill="#FFDF00"/><circle cx="15" cy="10.5" r="4.6" fill="#002776"/></svg>',
  dd: '<svg class="pk-flag dd" viewBox="0 0 24 16" aria-hidden="true"><rect width="24" height="16" rx="2" fill="#2a313b"/><path d="M5 10.5h14M7 10.5l1.6-3.6h6.8l1.6 3.6M8 12.6v.4M16 12.6v.4" fill="none" stroke="#aeb7c2" stroke-width="1.4" stroke-linecap="round"/></svg>',
  xx: "",
};
const COUNTRY_ORDER = [["jp", "Japan", "Japão"], ["de", "Germany", "Alemanha"], ["us", "USA", "EUA"], ["kr", "South Korea", "Coreia do Sul"],
  ["it", "Italy", "Itália"], ["fr", "France", "França"], ["gb", "United Kingdom", "Reino Unido"], ["br", "Brazil", "Brasil"], ["xx", "Other", "Outros"],
  ["dd", "Daily drivers", "Carros do dia a dia"]];
const groupOf = m => m.daily ? "dd" : BRAND_COUNTRY[m.brand] || "xx";   // a country, or the daily drivers
const CAR_ALIAS = {"GR Corolla": "grc gr corolla circuit morizo", "Integra": "de5 type s a-spec", "TSX": "cl9 cu2 euro r", "Challenger": "392 scat pack hellcat r/t srt8", "S4": "b5 b6 b7 b8 audi s4", "Eclipse": "gsx gs-t dsm 2g talon", "Elise": "lotus", "Maverick": "gt v8 302 quadrijet", "Dart / Charger": "charger r/t dart 318 dojão", "SP2": "sp1 vw sp2", "Monza": "s/r classic sle gls", "Corsa GSi": "gsi corsa", "Bravo T-Jet": "tjet bravo", "Golf GTI": "gti mk5 mk6 mk7 golf", "Golf R": "mk7", "Mazdaspeed3": "ms3 speed3", "Cooper S": "mini r53 jcw",
  "911 Carrera": "996 997 carrera porsche", "Cayman": "987 981", "3 Series (E36)": "e36 328is 325i 318is", "M235i / M240i": "f22 2 series",
  "Chevrolet SS": "chevy ss", "Gol GTI": "gti quadrado bolinha", "Escort XR3": "xr3", "Kadett GSi": "gsi", "Vectra GSi": "gsi",
  "Opala": "ss comodoro diplomata 250", "Uno Turbo": "uno turbo", "Marea Turbo": "weekend", "Punto T-Jet": "tjet", "Sandero R.S.": "rs renault sport",
  "S2000": "s2k", "Lancer Evolution": "evo evolution", "MX-5": "miata eunos roadster", "Skyline GT-R": "skyline godzilla",
  "Supra": "mk3 mk4 mkiii mkiv", "AE86": "hachiroku corolla trueno levin", "86": "gt86 frs scion", "BRZ": "gt86 frs",
  "350Z": "fairlady", "370Z": "fairlady", "300ZX": "fairlady", "240Z / 260Z / 280Z": "fairlady", "Civic Type R": "ctr", "Integra Type R": "itr",
  "Impreza WRX STI": "subie", "Corvette": "vette", "Genesis Coupe": "gen coupe", "Z3 M / Z4 M": "clown shoe clownshoe",
  "Chaser": "tourer", "Silvia": "s chassis", "240SX": "s chassis", "180SX": "s chassis", "Mustang GT": "stang", "Boxster": "porsche"};
const BRAND_ALIAS = {Chevrolet: "chevy", Mitsubishi: "mitsu", Subaru: "subie"};
const pkNorm = s => String(s).toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, "");
function pkHay(n) {
  const model = n.model || ((DATA.families || []).find(f => f.family === n.family) || {}).model || "";
  return pkNorm([n.name, model, n.brand, n.family, CAR_ALIAS[model] || "", BRAND_ALIAS[n.brand] || ""].join(" "));
}
let PK_OPEN = new Set();                        // countries opened in the picker; it always starts closed
const yrsTxt = y => !y ? "" : y[0] === y[1] ? String(y[0]) : `${y[0]}–${y[1]}`;
let PK_SORT = "az";
function pickerSheet() {
  const single = state.tab === "prices";
  PK_OPEN = new Set();
  openSheet(`<div class="pk-top"><div class="pk-h"><h2>${single ? L("Choose a car", "Escolha um carro") : L("Choose cars", "Escolha os carros")}</h2>
      <button class="pk-clear" id="pkClear" type="button">${single ? L("All models", "Todos os modelos") : L("Clear", "Limpar")}</button></div>
      <label class="pk-q">${ICON.search}<input id="pkQ" type="search" enterkeyhint="search" autocomplete="off" spellcheck="false"
        placeholder="${L("S2000, E46, Evo, Miata…", "Civic, Si, E46, Evo…")}" aria-label="${L("Search by name or chassis code", "Buscar por nome ou código do chassi")}"></label>
      <div class="pk-sort" role="group" aria-label="${L("Order", "Ordem")}">${[["az", L("By country", "Por país")], ["new", L("Newest ads", "Mais novos")], ["deals", L("Best deals", "Melhores ofertas")]]
        .map(([k, l]) => `<button class="opt" type="button" data-psort="${k}" aria-pressed="${PK_SORT === k}">${l}</button>`).join("")}</div></div>
    <div class="pk-list" id="pkList"></div>
    ${single ? "" : `<div class="pk-foot"><button class="go" id="pkGo" type="button"></button></div>`}`,
    single ? L("Choose a car", "Escolha um carro") : L("Choose cars", "Escolha os carros"), "full");
  pkFill();
  const list = $("#pkList"), q = $("#pkQ");
  q.oninput = () => { list.scrollTop = 0; pkFill(); };
  q.onkeydown = e => { if (e.key === "Enter") q.blur(); };
  const done = () => { closeSheet(); window.scrollTo({top: 0}); render(); };
  $("#pkClear").onclick = () => {
    if (single) { state.ana = ""; state.brand = ""; return done(); }
    state.names = []; state.brands = []; pkAfter();
  };
  $("#sheet").querySelectorAll("[data-psort]").forEach(b => b.onclick = () => {
    PK_SORT = b.dataset.psort;
    $("#sheet").querySelectorAll("[data-psort]").forEach(x => x.setAttribute("aria-pressed", x === b));
    list.scrollTop = 0; pkFill();
  });
  if ($("#pkGo")) $("#pkGo").onclick = () => { closeSheet(); window.scrollTo({top: 0}); };
  list.onclick = e => {
    const t = e.target;
    const ct = t.closest("[data-pcountry]");
    if (ct) { const k = ct.dataset.pcountry; PK_OPEN.has(k) ? PK_OPEN.delete(k) : PK_OPEN.add(k); return pkFill(); }
    const st = t.closest("[data-pstar]");
    if (st) {                                    // star what is picked of this model, or the whole model
      const m = modelsHere().get(st.dataset.pstar), picked = m ? m.gens.filter(g => g.s && (single ? state.ana === g.name : isSel(g.name))).map(g => g.name) : [];
      const live = m ? m.gens.filter(g => g.s).length : 0;
      togglePin(st.dataset.pstar, picked.length && picked.length < live ? picked : null); pkFill(); return render();
    }
    const all = t.closest("[data-pball]");
    if (all) {
      if (single) { state.ana = ""; state.brand = all.dataset.pball; return done(); }
      pkBrand(all.dataset.pball); return pkAfter();
    }
    const mh = t.closest("[data-pmodel]");
    if (mh) {
      const m = modelsHere().get(mh.dataset.pmodel);
      if (!m || !m.n) return;
      if (single) { const g = m.gens.filter(x => x.s).sort((a, b) => b.s.n - a.s.n)[0]; state.ana = g.name; state.brand = m.brand; return done(); }
      modelToggle(m); return pkAfter();
    }
    const row = t.closest("[data-pn]");
    if (!row) return;
    if (single) { state.ana = row.dataset.pn; state.brand = brandOf(state.ana); return done(); }
    pkToggle(row.dataset.pn); pkAfter();
  };
}
function pkAfter() { render(); pkFill(); }      // the list behind updates as you tick
function modelCard(m, single, flat) {           // photo, name, figures; its generations on a timeline below
  const live = m.gens.filter(g => g.s), selN = live.filter(g => single ? state.ana === g.name : isSel(g.name)).length;
  const full = !single && live.length > 0 && selN === live.length;
  const cols = [];
  for (const g of m.gens) {                      // variants that start the same year share a column
    const c = cols.find(c => c.y0 === g.years[0]);
    if (c) { c.gens.push(g); c.y1 = Math.max(c.y1, g.years[1]); } else cols.push({y0: g.years[0], y1: g.years[1], gens: [g]});
  }
  const pill = g => g.s
    ? `<button class="gp" type="button" data-pn="${esc(g.name)}" aria-pressed="${single ? state.ana === g.name : isSel(g.name)}"
        aria-label="${esc(`${g.name}, ${g.s.n} ${L("ads", "anúncios")}`)}">${esc(genLabel(g, m))}<span>${nf(g.s.n)}</span></button>`
    : `<span class="gp zero" title="${L("No ads right now", "Sem anúncios agora")}">${esc(genLabel(g, m))}</span>`;
  const tl = cols.map(c => `<div class="tl-c">${c.gens.map(pill).join("")}<small class="tl-y">${c.y0 === c.y1 ? c.y0 : `${c.y0}–${String(c.y1).slice(2)}`}</small></div>`)
    .join(`<span class="tl-l" aria-hidden="true"></span>`);
  const pin = garageKeys().includes(m.key), pinG = pin ? garageGens(m) : [];
  const figs = m.n ? `${nf(m.n)} ${L(m.n === 1 ? "ad" : "ads", m.n === 1 ? "anúncio" : "anúncios")}, ${L("from", "a partir de")} ${kShort(m.from)}${selN && !full && !single ? `, ${L(`${selN} picked`, `${selN} ${selN === 1 ? "escolhido" : "escolhidos"}`)}` : ""}`
    : L("No ads right now", "Sem anúncios agora");
  return `<div class="md${m.n ? "" : " off"}">
    <div class="md-top"><button class="md-h" type="button" data-pmodel="${esc(m.key)}" aria-pressed="${full}"${m.n ? "" : " disabled"}>
      <span class="md-ph">${m.photo ? `<img class="mph" src="${esc(m.photo)}" alt="" loading="lazy" decoding="async">` : ""}${full ? `<span class="ck">${ICON.check}</span>` : ""}</span>
      <span class="md-t">${flat ? `<small>${esc(m.brand)}</small>` : ""}<b>${esc(m.model)}</b><span class="md-s">${figs}</span>
        ${pin && pinG.length < m.gens.length ? `<span class="md-s">${L("In your garage", "Na garagem")}: ${pinG.map(g => esc(genLabel(g, m))).join(", ")}</span>` : ""}
        ${m.fresh || m.best != null ? `<span class="md-k">${m.fresh ? `<i class="nw">${nf(m.fresh)} ${L("new", m.fresh === 1 ? "novo" : "novos")}</i>` : ""}${m.best != null ? `<i class="dl">${bestTxt(m.best)}</i>` : ""}</span>` : ""}</span></button>
      ${m.n ? `<button class="pk-star" type="button" data-pstar="${esc(m.key)}" aria-pressed="${pin}"
        aria-label="${esc(pin ? L(`Take ${m.model} out of your garage`, `Tirar ${m.model} da garagem`) : L(`Add ${m.model} to your garage`, `Pôr ${m.model} na garagem`))}">${ICON.star}</button>` : ""}</div>
    <div class="tl">${tl}</div></div>`;
}
function pkFill() {
  const list = $("#pkList");
  if (!list) return;
  const single = state.tab === "prices", raw = ($("#pkQ")?.value || "").trim();
  const toks = raw.split(/\s+/).map(pkNorm).filter(Boolean), phrase = pkNorm(raw);
  const all = [...modelsHere().values()];
  const hay = m => pkNorm(m.model + " " + m.brand + " " + (CAR_ALIAS[m.model] || "") + " " + (BRAND_ALIAS[m.brand] || "")) + m.gens.map(pkHay).join(" ");
  const whole = phrase.length > 2 && all.some(m => hay(m).includes(phrase));
  const hit = m => !toks.length || (whole ? hay(m).includes(phrase) : toks.every(k => hay(m).includes(k)));
  const ms = all.filter(hit);
  let html = "";
  if (PK_SORT !== "az") {                        // one list of models, busiest first
    const key = PK_SORT === "new" ? m => [m.fresh, m.n] : m => [m.deals, m.best ?? -1];
    const live = ms.filter(m => m.n && (PK_SORT === "new" ? m.fresh : m.deals)).sort((a, b) => { const x = key(a), y = key(b); return y[0] - x[0] || y[1] - x[1]; });
    html = live.map(m => modelCard(m, single, true)).join("")
      || `<div class="pk-empty">${PK_SORT === "new" ? L("No new ads in the last 3 days.", "Nenhum anúncio novo nos últimos 3 dias.") : L("No good or great prices right now.", "Nenhum preço bom ou ótimo agora.")}</div>`;
  } else {
    const G = {};                                 // group (country or daily drivers) -> brand -> models
    for (const m of ms) ((G[groupOf(m)] ??= {})[m.brand] ??= []).push(m);
    const here = COUNTRY_ORDER.filter(([k]) => G[k]);
    for (const [k, en, pt] of here) {
      const by = G[k];
      const bs = Object.keys(by)
        .sort((a, b) => (by[b].some(m => m.n) - by[a].some(m => m.n)) || a.localeCompare(b));   // brands with ads first, A to Z
      const open = toks.length > 0 || here.length === 1 || PK_OPEN.has(k);
      const ads = bs.reduce((s, b) => s + by[b].reduce((x, m) => x + m.n, 0), 0);
      const picked = bs.reduce((s, b) => s + by[b].reduce((x, m) => x + m.gens.filter(g => g.s && (single ? state.ana === g.name : isSel(g.name))).length, 0), 0);
      const withAds = bs.filter(b => by[b].some(m => m.n));
      html += `<button class="pk-c" type="button" data-pcountry="${k}" aria-expanded="${open}" aria-controls="pkc-${k}">${MINI_FLAG[k]}
        <span class="t"><b>${L(en, pt)}</b><small>${nf(ads)} ${L(ads === 1 ? "ad" : "ads", ads === 1 ? "anúncio" : "anúncios")}: ${esc(withAds.join(", ") || L("none right now", "nenhum agora"))}</small></span>
        ${picked ? `<span class="on">${single ? L("chosen", "escolhido") : L(`${picked} picked`, `${picked} ${picked === 1 ? "escolhido" : "escolhidos"}`)}</span>` : ""}
        <svg class="chev" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg></button>
        <div class="pk-cb" id="pkc-${k}"${open ? "" : " hidden"}>`;
      if (open) for (const b of bs) {
        const tot = by[b].reduce((s, m) => s + m.n, 0);
        const on = single ? !state.ana && state.brand === b : state.brands.includes(b);
        html += `<div class="pk-b"><div class="pk-bh"><b>${esc(b)}</b>
            <span class="n">${tot ? `${nf(tot)} ${L(tot === 1 ? "ad" : "ads", tot === 1 ? "anúncio" : "anúncios")}` : L("no ads right now", "sem anúncios agora")}</span>
            ${tot && k !== "dd" ? `<button class="pk-all" type="button" data-pball="${esc(b)}" aria-pressed="${on}" aria-label="${esc(L(`All ${b}`, `Todos ${b}`))}">${L("All", "Todos")}</button>` : ""}</div>
          ${by[b].sort((x, y) => (y.n > 0) - (x.n > 0)).map(m => modelCard(m, single, false)).join("")}</div>`;
      }
      html += `</div>`;
    }
    if (!html) html = `<div class="pk-empty">${L(`No car matches “${esc(raw)}”.`, `Nenhum carro corresponde a “${esc(raw)}”.`)}</div>`;
  }
  const keep = list.scrollTop;
  list.innerHTML = html;
  list.scrollTop = keep;
  const go = $("#pkGo");
  if (go) {
    const n = LIST.length, any = effNames().length || selBrands().length;
    go.textContent = any ? L(`Show ${nf(n)} ${n === 1 ? "car" : "cars"}`, `Mostrar ${nf(n)} ${n === 1 ? "carro" : "carros"}`)
                         : L(`Show all ${nf(n)} cars`, `Mostrar os ${nf(n)} carros`);
  }
}
// ---------- Daily picks: the best 5 ads of the day in each category ----------
// Categories come from what enthusiasts say (forums, Reddit, Hagerty, Road & Track, Grassroots Motorsports)
// and from the data itself (new, price cuts, km, days listed, budget, distance). A car needs to pass the
// checks below to be picked: no serious title or accident flag, not "too good to be true", photos, a price.
const PICK_CATS = [
  {id: "track", grp: "type", en: ["Track-day starters", "Light, cheap to run and forgiving: the cars track-day regulars tell beginners to buy."],
   pt: ["Para começar na pista", "Leves, baratos de manter e fáceis de guiar: os carros que quem anda em track day indica para iniciantes."],
   src: "r/CarTrackDays, Grassroots Motorsports, Road & Track",
   fam: ["MX5_NA", "MX5_NB", "MX5_NB_MS", "MX5_NC", "ZN6", "ZC6", "S2K_AP1", "S2K_AP2", "FA5_SI", "FB_SI", "ITR_DC2", "RSX_S", "EP3", "FK8",
         "B986", "B986S", "B987", "B987S", "Z350", "E46_330", "C5", "M2_F87", "M2C_F87"]},
  {id: "drift", grp: "type", en: ["Drift-ready", "Rear-drive, easy to slide and backed by a big aftermarket: grassroots drift favourites."],
   pt: ["Prontos para drift", "Tração traseira, fáceis de sair de traseira e com muitas peças: os favoritos do drift amador."],
   src: "Drifted, Fast Car, CarGurus, HotCars",
   fam: ["S13", "S14", "S15", "S13_240", "S14_240", "RPS13", "Z350", "Z370", "AE86", "E46_330", "E46M3", "GC_BK1", "GC_BK2", "MX5_NA", "MX5_NB", "JZX100", "E36M3"]},
  {id: "revs", grp: "type", en: ["High-revving NA engines", "No turbo, all revs: the engines enthusiasts rank among the best ever made."],
   pt: ["Aspirados de giro alto", "Sem turbo e com muito giro: motores que os entusiastas colocam entre os melhores já feitos."],
   src: "Car and Driver, Goodwood, evo, S2Ki",
   fam: ["S2K_AP1", "S2K_AP2", "ITR_DC2", "EP3", "RSX_S", "E30M3", "E46M3", "Z4M_R", "Z4M_C", "E9XM3", "E60M5", "RX8", "NSX_NA1", "NSX_NA2", "NSX_NA2F"]},
  {id: "classic", grp: "type", en: ["Future classics", "Models whose values are rising, several on Hagerty's Bull Market lists."],
   pt: ["Clássicos do futuro", "Modelos que estão valorizando; vários estão nas listas de valorização da Hagerty."],
   src: "Hagerty Bull Market 2025 and 2026, Hagerty price guide",
   fam: ["S2K_AP1", "S2K_AP2", "ITR_DC2", "MX5_NB", "MX5_NB_MS", "GTR_R32", "GTR_R33", "GTR_R34", "E60M5", "C6Z06", "E46M3", "E9XM3",
         "NSX_NA1", "NSX_NA2", "NSX_NA2F", "Z4M_C", "A80_TT", "RX7_FD", "E82_1M", "M2CS_F87"]},
  {id: "sleeper", grp: "type", en: ["Sleepers", "Quick cars that look ordinary."], pt: ["Lobos em pele de cordeiro", "Carros rápidos com cara de carro comum."],
   src: "Road & Track, Hagerty, HotCars", fam: ["E39M5", "E9X_335", "JZX100", "E91"]},
  {id: "tuner", grp: "type", en: ["Tuner platforms", "Engines known to take big power with tuning and bolt-ons."],
   pt: ["Bases para preparação", "Motores conhecidos por aguentar muita potência com preparação."],
   src: "Bimmerpost, Spool Street, EvoM, NASIOC",
   fam: ["E9X_335", "E82_135", "EVO8", "EVO9", "EVOX", "STI_GD", "STI_GR", "GC_BK1", "GC_BK2", "A80_TT", "Z32_TT", "MR2_SW20T", "VR4",
         "GTR_R32", "GTR_R33", "GTR_R34", "S13", "S14", "S15", "RPS13", "A70_TT"]},
  {id: "easy", grp: "type", en: ["Low-drama ownership", "Known for running for years on routine maintenance."],
   pt: ["Pouca dor de cabeça", "Conhecidos por durar anos só com manutenção básica."],
   src: "The Drive, S2Ki, Classic Motorsports, Road & Track",
   fam: ["MX5_NA", "MX5_NB", "MX5_NB_MS", "MX5_NC", "S2K_AP1", "S2K_AP2", "FA5", "FA5_SI", "FB", "FB_SI", "ITR_DC2", "RSX_S", "EP3",
         "ZN6", "ZC6", "C5", "YARIS_S"]},
  {id: "v8", grp: "type", en: ["Eight cylinders and up", "V8s, and the E60 M5's V10."], pt: ["Oito cilindros ou mais", "V8 e o V10 do M5 E60."],
   fam: ["S197_46", "S197_50", "S550", "CAM5_SS", "C5", "C5Z06", "C6", "C6Z06", "C6ZR1", "GTO_LS1", "GTO_LS2", "E9XM3", "E39M5", "E60M5"]},
  {id: "awd", grp: "type", en: ["Turbo all-wheel drive", "Rally heroes and Skylines: grip in any weather."], pt: ["Turbo com tração integral", "Heróis do rali e Skylines: aderência em qualquer tempo."],
   fam: ["EVO8", "EVO9", "EVOX", "STI_GD", "STI_GR", "GTR_R32", "GTR_R33", "GTR_R34", "VR4"]},
  {id: "rotary", grp: "type", en: ["Rotary", "Wankel engines: RX-7 and RX-8."], pt: ["Motor rotativo", "Motores Wankel: RX-7 e RX-8."],
   fam: ["RX7_FB", "RX7_FC", "RX7_FC_T2", "RX7_FD", "RX8"]},
  {id: "jdm90", grp: "type", en: ["90s JDM heroes", "Japan's golden era, 1989 to 2002."], pt: ["Japoneses dos anos 90", "A era de ouro japonesa, de 1989 a 2002."],
   fam: ["A70", "A70_TT", "A80", "A80_TT", "GTR_R32", "GTR_R33", "GTR_R34", "RX7_FC", "RX7_FC_T2", "RX7_FD", "NSX_NA1", "NSX_NA2", "Z32", "Z32_TT",
         "S13", "S14", "S15", "S13_240", "S14_240", "RPS13", "JZX100", "ITR_DC2", "VR4", "MR2_SW20", "MR2_SW20T", "BB6", "BB6_SH", "MX5_NA", "MX5_NB"],
   test: c => c.year >= 1989 && c.year <= 2002},
  {id: "old", grp: "type", en: ["Built before 1990", "Classics from the 70s and 80s."], pt: ["Antes de 1990", "Clássicos dos anos 70 e 80."], test: c => c.year && c.year < 1990},
  {id: "roof", grp: "type", en: ["Roadsters and convertibles", "Roof down, all of them."], pt: ["Roadsters e conversíveis", "Todos de capota aberta."], test: c => c.body === "conv"},
  {id: "doors", grp: "type", en: ["Fun with four doors", "Sedans, wagons and hatchbacks you can live with."], pt: ["Diversão com quatro portas", "Sedãs, peruas e hatches para o dia a dia."],
   test: c => ["sedan", "wagon", "hatch"].includes(c.body)},
  {id: "fresh", grp: "today", en: ["Just listed", "First seen in the last 3 days."], pt: ["Recém-anunciados", "Vistos pela primeira vez nos últimos 3 dias."], test: c => isNew(c)},
  {id: "drop", grp: "today", en: ["Price just dropped", "Biggest cuts since CarWatch first saw the ad."], pt: ["Preço acabou de cair", "Maiores reduções desde que o CarWatch viu o anúncio."],
   test: c => { const t = totalChange(c); return t && t.diff < 0 && -t.diff / t.from >= .02; },
   rank: c => { const t = totalChange(c); return -t.diff / t.from; }},
  {id: "near", grp: "today", en: ["Near you", "Within the distance you set."], pt: ["Perto de você", "Dentro da distância que você escolheu."], test: c => c._near},
  {id: "cheap", grp: "money", en: ["Under $15k", "The best cars at the lowest prices."], pt: ["Até R$ 60 mil", "Os melhores carros pelos menores preços."],
   test: c => c.price <= (COUNTRY === "BR" ? 60000 : 15000)},
  {id: "lowkm", grp: "money", en: ["Low km for the year", "Well under the usual distance for their age."], pt: ["Km baixa para o ano", "Bem abaixo da quilometragem normal para a idade."],
   test: c => c.km > 0 && c.year && c.km / Math.max(1, new Date().getFullYear() - c.year + .5) < 6000},
  {id: "deal", grp: "money", en: ["Room to negotiate", "Listed 60 days or more at a fair price or better: sellers may move."],
   pt: ["Espaço para negociar", "Anunciados há 60 dias ou mais por preço justo ou melhor: o vendedor pode ceder."],
   test: c => c.days >= 60 && ["great", "good", "fair"].includes(dealOf(vsOf(c))), rank: c => c.days},
];
PICK_CATS.push(
  {id: "hothatch", grp: "type", en: ["Hot hatches", "Practical hatchbacks with real performance."], pt: ["Hot hatches", "Hatches práticos com desempenho de verdade."],
   src: "What Car, PistonHeads, Auto Express, Grassroots Motorsports",
   fam: ["GTI_MK5", "GTI_MK6", "GTI_MK7", "GOLFR_MK7", "FOCUS_ST3", "FIESTA_ST", "MS3_BK", "MS3_BL", "VELO_N", "R53", "EP3", "FK8",
         "GOLF4_GTI", "GOL_GTI1", "GOL_GTI2", "GOL_GTI3", "GOL_GTS", "PUNTO_TJET", "SANDERO_RS", "DS3_THP", "P208_GT", "F500_ABARTH", "KA_SPORT", "UNO_TURBO", "XR3_MK3", "XR3_MK5", "KADETT_GSI"]},
  {id: "brclassic", grp: "type", en: ["Brazilian classics", "The Brazilian-built cars collectors chase, several up strongly on Fipe."],
   pt: ["Clássicos nacionais", "Os nacionais que os colecionadores procuram; vários valorizaram forte na Fipe."], src: "Fipe via NSC Total, AutoPapo, Autoo, Garagem 360",
   fam: ["GOL_GTI1", "GOL_GTI2", "GOL_GTI3", "GOL_GTS", "XR3_MK3", "XR3_MK5", "KADETT_GSI", "VECTRA_GSI", "OMEGA_A", "OPALA", "OPALA_SS", "PUMA_GT",
         "UNO_TURBO", "TEMPRA_TURBO", "MAREA_TURBO", "CHEVETTE"]},
  {id: "brturbo", grp: "type", en: ["Brazilian factory turbos", "From the 1994 Uno Turbo to the T-Jet."], pt: ["Turbos de fábrica nacionais", "Do Uno Turbo de 1994 ao T-Jet."],
   src: "AutoPapo, iCarros", fam: ["UNO_TURBO", "TEMPRA_TURBO", "MAREA_TURBO", "PUNTO_TJET", "GOLF4_GTI"]},
  {id: "dailyd", grp: "money", en: ["Daily drivers", "The sensible cars on the list."], pt: ["Carros do dia a dia", "Os carros sensatos da lista."], daily: true},
  {id: "paper", grp: "money", en: ["Paper trail", "Ads that mention service records, one owner or the big jobs already done."],
   pt: ["Com histórico", "Anúncios que citam revisões, único dono ou os serviços caros já feitos."],
   test: c => c.green.some(f => PAPER.includes(f)), rank: c => c.green.filter(f => PAPER.includes(f)).length * 10 + (scoreOf(c) ?? 0)},
  {id: "auction", grp: "money", en: ["Under auction prices", "Asking less than similar cars sold for on Bring a Trailer."],
   pt: ["Abaixo dos leilões", "Pedindo menos do que carros parecidos venderam no Bring a Trailer."],
   test: c => c.sold && c.sold.vs != null && c.sold.vs >= .1, rank: c => c.sold.vs},
  {id: "fipe", grp: "money", en: ["Under Fipe", "Asking at least 8% under the Fipe reference price."], pt: ["Abaixo da Fipe", "Pedindo pelo menos 8% abaixo do preço da tabela Fipe."],
   test: c => c.fipe && c.price < c.fipe * .92, rank: c => 1 - c.price / c.fipe});
const PAPER = ["Service records", "One owner", "Clutch done", "Rod bearings done", "VANOS/timing done", "Gearbox serviced"];
const PICK_MORE4 = {                             // batch 4
  track: ["GRC", "DE_INT", "DE_INTS", "CL9", "CU2", "ELISE_S2"], revs: ["CL9", "CU2", "ELISE_S2"], easy: ["CL9", "CU2", "DE_INT"],
  classic: ["ELISE_S2", "D32A", "MAVERICK", "DART_BR", "SP2", "CORSA_GSI"], sleeper: ["B6_S4", "B7_S4", "B8_S4"],
  tuner: ["GRC", "D32A", "B5_S4", "B8_S4", "BRAVO_TJET"], v8: ["LC_CHAL", "B6_S4", "B7_S4", "MAVERICK", "DART_BR"],
  awd: ["GRC", "D32A", "B5_S4", "B6_S4", "B7_S4", "B8_S4"], hothatch: ["GRC", "DE_INTS", "CORSA_GSI", "BRAVO_TJET", "R56_S", "R56_JCW"],
  brclassic: ["MAVERICK", "DART_BR", "SP2", "MONZA", "CORSA_GSI"], brturbo: ["BRAVO_TJET"],
};
const PICK_MORE = {                              // the new cars in the categories they belong to
  track: ["MX5_ND", "ZN8", "ZD8", "FG2_SI", "FG4_SI", "FC3_SI", "GTI_MK5", "GTI_MK6", "GTI_MK7", "FOCUS_ST3", "FIESTA_ST", "C987", "C987S", "C981", "C981S", "SANDERO_RS"],
  drift: ["E36_3", "IS300_XE10", "CHEVETTE", "OPALA", "OPALA_SS", "ZN8", "ZD8"],
  revs: ["FG2_SI", "B986S", "P996", "P997", "P997S", "C987S", "C981S"],
  classic: ["GOL_GTI1", "GOL_GTI2", "XR3_MK3", "VECTRA_GSI", "OMEGA_A", "OPALA_SS", "UNO_TURBO", "S130", "S130_T", "BA4", "BB1", "R53", "TT_8N"],
  sleeper: ["E39_540", "CHEVY_SS", "G8_GXP", "CTSV2", "OMEGA_A", "MAREA_TURBO"],
  tuner: ["GTI_MK5", "GTI_MK6", "GTI_MK7", "GOLFR_MK7", "FOCUS_ST3", "MS3_BK", "MS3_BL", "VELO_N", "ELAN_N", "WRX_GD", "WRX_GR", "WRX_VA", "S130_T",
          "GOLF4_GTI", "PUNTO_TJET", "MAREA_TURBO", "TT_8N"],
  easy: ["MX5_ND", "ZN8", "ZD8", "FG2_SI", "FG4_SI", "IS300_XE10"],
  v8: ["CHEVY_SS", "G8_GXP", "CTSV2", "E39_540"],
  awd: ["WRX_GD", "WRX_GR", "WRX_VA", "GOLFR_MK7", "TT_8N"],
  jdm90: ["BA4", "BB1"],
};
for (const k of PICK_CATS) if (PICK_MORE[k.id]) k.fam = [...k.fam, ...PICK_MORE[k.id]];
for (const k of PICK_CATS) if (PICK_MORE4[k.id] && k.fam) k.fam = [...k.fam, ...PICK_MORE4[k.id]];
const PICK_GROUPS = [["today", "Today", "Hoje"], ["type", "By kind of car", "Por tipo de carro"], ["money", "Price and condition", "Preço e estado"]];
let PICK_OPEN = new Set(["garage"]);
function pickable(c) {
  return c.price > 0 && (c.photos || []).length && dealOf(vsOf(c)) !== "sus" && !c.red.some(f => HARD().includes(f));
}
function topFive(cars, rank) {                   // best first, at most 2 of the same model
  const by = (rank || (c => scoreOf(c) ?? -1)), out = [], per = {};
  for (const c of cars.slice().sort((a, b) => by(b) - by(a) || a.price - b.price)) {
    const n = allNames().find(x => x.name === c.name), k = n ? mKey(n) : c.name;
    if ((per[k] || 0) >= 2) continue;
    per[k] = (per[k] || 0) + 1; out.push(c);
    if (out.length === 5) break;
  }
  return out;
}
function pickWhy(c) {                            // up to three short reasons
  const r = [], vs = vsOf(c), d = dealOf(vs), t = totalChange(c);
  if (d === "great" || d === "good") r.push(dealTxt(vs));
  if (isNew(c)) r.push(L("new", "novo"));
  if (t && t.diff < 0) r.push(`${L("down", "baixou")} ${money(-t.diff)}`);
  if (c.km > 0 && c.year && c.km / Math.max(1, new Date().getFullYear() - c.year + .5) < 6000) r.push(L("low km", "km baixa"));
  if (c.days >= 60) r.push(`${c.days} ${L("days listed", "dias anunciado")}`);
  if (c._dist != null && LOC.active) r.push(`${Math.round(c._dist)} km`);
  return r.slice(0, 3).join(", ");
}
function picksView() {
  const near = LOC.active ? applyLoc(DATA.cars.slice()) : (LOCAL = null);
  const nearIds = new Set((near || []).map(c => c.id));
  const dailyNames = new Set([...(DATA.names || []), ...(DATA.names_all || [])].filter(n => n.daily).map(n => n.name));
  const pool = DATA.cars.filter(pickable);
  for (const c of pool) c._near = nearIds.has(c.id);
  const M = modelsHere(), cats = [];
  const gNames = new Set(garageList().flatMap(e => { const m = M.get(e.k); return m ? garageGens(m).map(g => g.name) : []; }));
  if (gNames.size) cats.push({id: "garage", grp: "today", en: [L("Your garage", "Sua garagem"), ""], pt: ["Sua garagem", ""], cars: topFive(pool.filter(c => gNames.has(c.name)))});
  for (const k of PICK_CATS) {
    const fam = k.fam ? new Set(k.fam) : null;
    const cs = pool.filter(c => (!!k.daily === dailyNames.has(c.name)) && (!fam || fam.has(c.family)) && (!k.test || k.test(c)));
    if (cs.length >= 3) cats.push({...k, cars: topFive(cs, k.rank)});
  }
  // what's new since the last data day this phone saw, and what dropped out (sold or taken down)
  const day = String(DATA.updated || "").slice(0, 10), seenKey = "cw-picks-" + COUNTRY + (AUTO ? "-a" : "");
  const all = [...new Map(cats.flatMap(k => k.cars).map(c => [c.id, c])).values()];
  let seen = lsGet(seenKey, null);
  if (!seen || seen.day !== day) {
    seen = {day, ids: all.map(c => c.id), prev: seen ? seen.ids : [], prevInfo: seen ? seen.info || {} : {},
            info: Object.fromEntries(all.map(c => [c.id, `${c.year || ""} ${c.name}, ${money(c.price)}`]))};
    lsSet(seenKey, seen);
  }
  const prev = new Set(seen.prev || []), live = new Set(DATA.cars.map(c => c.id));
  const gone = (seen.prev || []).filter(id => !live.has(id)).map(id => (seen.prevInfo || {})[id]).filter(Boolean);
  const row = (c, i) => `<li><button type="button" class="pkr" data-car="${esc(c.id)}">
      <span class="pkr-n">${i + 1}</span>
      <span class="pkr-ph">${(c.photos || [])[0] ? `<img class="mph" src="${esc(c.photos[0])}" alt="" loading="lazy" decoding="async">` : ""}</span>
      <span class="pkr-t"><b>${esc(`${c.year || ""} ${c.name}`)}</b><span>${money(c.price)}, ${kmFmt(c.km)}${c.place ? `, ${esc(c.place)}` : ""}</span>
        <span class="pkr-w">${esc(pickWhy(c))}${prev.size && !prev.has(c.id) ? ` <i>${L("New pick", "Nova escolha")}</i>` : ""}</span></span>
      <span class="pkr-s" style="color:${scoreColor(scoreOf(c))}">${scoreTxt(scoreOf(c))}</span></button></li>`;
  let html = `<section class="picks"><header class="picks-h"><h2>${L("Today's picks", "Escolhas do dia")}</h2>
    <p>${L("The 5 best ads in each category, by score. At most 2 of the same model; no serious title or accident flags, no prices too good to be true.",
           "Os 5 melhores anúncios de cada categoria, pela nota. No máximo 2 do mesmo modelo; sem alertas graves e sem preços bons demais para ser verdade.")}</p></header>`;
  for (const [g, en, pt] of PICK_GROUPS) {
    const ks = cats.filter(k => k.grp === g);
    if (!ks.length) continue;
    html += `<h3 class="picks-g">${L(en, pt)}</h3>`;
    for (const k of ks) {
      const [title, why] = PT() ? k.pt : k.en, open = PICK_OPEN.has(k.id), top = k.cars[0];
      html += `<div class="pkc"><button class="pkc-h" type="button" data-pcat="${k.id}" aria-expanded="${open}">
          <span class="t"><b>${esc(k.id === "garage" ? L("Your garage", "Sua garagem") : title)}</b>
          <small>${open && why ? esc(why) : top ? esc(`1. ${top.year || ""} ${top.name}, ${money(top.price)}`) : ""}</small></span>
          <svg class="chev" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg></button>
        ${open ? `<ol class="pkl">${k.cars.map(row).join("")}</ol>${k.src ? `<p class="pkc-src">${L("Based on", "Com base em")}: ${esc(k.src)}</p>` : ""}` : ""}</div>`;
    }
  }
  if (gone.length) html += `<h3 class="picks-g">${L("Gone since your last visit", "Saíram desde a última visita")}</h3><p class="pkc-gone">${gone.map(esc).join("<br>")}</p>`;
  return html + `</section>`;
}

function priceChart(c) {                      // step chart of asking price since CarWatch first saw the ad
  const pts = (c.hist || []).map(([d, p]) => [asDate(d).getTime(), p]);
  if (pts.length < 2) return "";
  const x0 = pts[0][0], x1 = Math.max(Date.now(), x0 + 7 * DAY);
  const ps = pts.map(p => p[1]);
  let lo = Math.min(...ps), hi = Math.max(...ps);
  const pad = Math.max((hi - lo) * .2, hi * .02); lo -= pad; hi += pad;
  const W = 320, H = 118, PL = 6, R = 6, T = 22, B = 20;
  const X = v => PL + (v - x0) / (x1 - x0) * (W - PL - R), Y = p => T + (hi - p) / (hi - lo) * (H - T - B);
  let path = `M${X(pts[0][0]).toFixed(1)},${Y(pts[0][1]).toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) path += `H${X(pts[i][0]).toFixed(1)}V${Y(pts[i][1]).toFixed(1)}`;
  path += `H${X(x1).toFixed(1)}`;
  const dots = pts.map(([x, p], i) => {
    const col = i === 0 ? "#8d97a5" : p < pts[i - 1][1] ? "#3ccf8e" : "#f2675c";
    return `<circle cx="${X(x).toFixed(1)}" cy="${Y(p).toFixed(1)}" r="3.6" fill="${col}" stroke="#171c23" stroke-width="1.5"/>`;
  }).join("");
  const first = pts[0], last = pts[pts.length - 1];
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${L(`Price went from ${money(first[1])} to ${money(last[1])}`, `O preço foi de ${money(first[1])} para ${money(last[1])}`)}">
    <line x1="${PL}" x2="${W - R}" y1="${H - B + 4}" y2="${H - B + 4}" stroke="#29313c"/>
    <path d="${path}" fill="none" stroke="#cfd6df" stroke-width="2" stroke-linejoin="round"/>${dots}
    <text class="lab" x="${X(first[0])}" y="${Y(first[1]) - 9}">${kShort(first[1])}</text>
    <text class="lab" x="${W - R}" y="${Y(last[1]) - 9}" text-anchor="end">${kShort(last[1])}</text>
    <text x="${PL}" y="${H - 3}">${fmtDate(c.hist[0][0], false)}</text>
    <text x="${W - R}" y="${H - 3}" text-anchor="end">${L("Today", "Hoje")}</text></svg>`;
}
function historySection(c) {
  const site = SITES[c.source] || {label: c.source};
  const others = DATA.cars.filter(x => x.days != null).map(x => x.days);
  const longer = c.days != null && others.length > 4 ? Math.round(others.filter(v => v < c.days).length / others.length * 100) : null;
  const more = longer != null && longer >= 50;
  const when = c.days_src === "site"
    ? L(`<p>Listed on ${esc(site.label)} ${fmtDate(c.listed)}: <b>${c.days} days</b> on the market${more ? `, longer than ${longer}% of the cars here` : ""}.</p>`,
        `<p>Anunciado em ${fmtDate(c.listed)} (${esc(site.label)}): <b>${c.days} ${c.days === 1 ? "dia" : "dias"}</b> à venda${more ? `, mais que ${longer}% dos carros aqui` : ""}.</p>`)
    : L(`<p>On CarWatch since ${fmtDate(c.first_seen)}${c.days != null ? ` (${c.days} days)` : ""}. ${esc(site.label)} doesn't show when the ad went up.</p>`,
        `<p>No CarWatch desde ${fmtDate(c.first_seen)}${c.days != null ? ` (${c.days} ${c.days === 1 ? "dia" : "dias"})` : ""}. ${esc(site.label)}: o site não mostra quando o anúncio foi publicado.</p>`);
  const tc = totalChange(c);
  let body = "";
  if (c.hist && c.hist.length > 1) {
    const rows = c.hist.map(([d, p], i) => {
      const diff = i ? p - c.hist[i - 1][1] : 0;
      return `<li><span>${fmtDate(d)}</span><span>${money(p)}${diff ? ` <span class="${diff < 0 ? "dn" : "up"}">(${diff < 0 ? "−" : "+"}${money(Math.abs(diff))})</span>` : ""}</span></li>`;
    }).join("");
    const pct = Math.round(Math.abs(tc.diff) / tc.from * 100);
    const n = c.hist.length - 1;
    body = `${priceChart(c)}<p>${L(`${tc.diff < 0 ? `Down ${money(-tc.diff)} (${pct}%)` : tc.diff > 0 ? `Up ${money(tc.diff)} (${pct}%)` : "Back to the first price"}
      since ${fmtDate(tc.since)}, in ${n} change${n > 1 ? "s" : ""}.`,
      `${tc.diff < 0 ? `Caiu ${money(-tc.diff)} (${pct}%)` : tc.diff > 0 ? `Subiu ${money(tc.diff)} (${pct}%)` : "Voltou ao primeiro preço"}
      desde ${fmtDate(tc.since)}, em ${n} ${n > 1 ? "mudanças" : "mudança"}.`)}</p><ul class="steps">${rows}</ul>`;
  } else {
    const since = fmtDate(c.hist?.[0]?.[0] || c.first_seen);
    body = `<p class="none">${L(`Same price since CarWatch first saw it on ${since}.`, `Mesmo preço desde que o CarWatch o viu pela primeira vez, em ${since}.`)}</p>`;
  }
  return `<h3>${L("Price history", "Histórico de preço")}</h3>${when}${body}`;
}
function soldSection(c) {
  const s = c.sold;
  const conv = c.body === "conv";
  const band = DATA.sold_bands?.[`${c.family}|${conv ? "conv" : "fixed"}`];
  const fam = (DATA.families.find(f => f.family === c.family) || {}).label || c.name;
  const gone = (DATA.gone || []).filter(g => g.family === c.family && g.id !== c.id && g.trans !== "a" &&
      (g.body === "conv") === conv && Math.abs(+g.year - (c.year || 0)) <= 2).slice(0, 4);
  if (!s && !band && !gone.length) return "";
  let html = `<h3>${s || band ? "Sold prices" : L("Similar ads that left (often sold)", "Anúncios parecidos que saíram (muitas vezes vendidos)")}</h3>`;
  if (s && s.est) {
    const vs = s.vs;
    const pill = vs > .02 ? `<span class="deal under">ask ${Math.round(vs * 100)}% under</span>`
               : vs < -.02 ? `<span class="deal over">ask ${Math.round(-vs * 100)}% over</span>` : `<span class="deal">ask about the same</span>`;
    html += `<div class="est"><b>${money(s.est)}</b>${pill}</div>
      <p class="none">Median of ${s.refs.length} similar manual cars sold on Bring a Trailer (US), each adjusted to this car's km and year.</p>`;
  } else if (s && s.refs.length) {
    html += `<p class="none">Only ${s.refs.length} close sale${s.refs.length > 1 ? "s" : ""} on Bring a Trailer: too few for an estimate.</p>`;
  }
  if (s && s.refs.length) {
    html += `<ul class="comps">${s.refs.map(([i, adj]) => {
      const x = DATA.comps[i];
      return `<li><a href="${esc(x.url)}" target="_blank" rel="noopener">
        <span class="t">${esc(x.t)}</span><span class="p">${money(x.cad)}</span>
        <span class="m">${fmtDate(x.sold)}, ${x.km != null ? x.km.toLocaleString("en-CA") + " km" : "km not stated"}</span>
        <span class="a">${money(adj)} for this car</span></a></li>`;
    }).join("")}</ul>`;
  }
  if (band) html += `<p style="margin-top:10px">All manual ${esc(fam)} sales there in the last 2 years (${conv ? "convertibles only" : "no convertibles"}):
      half went for ${money(band.p25)} to ${money(band.p75)}, median ${money(band.med)}, ${band.n} sales.</p>`;
  if (gone.length) html += `${s || band ? `<p style="margin:12px 0 4px">${L("Similar ads that left CarWatch (often sold):", "Anúncios parecidos que saíram do CarWatch (muitas vezes vendidos):")}</p>` : ""}<ul class="steps">${gone.map(g =>
      `<li><span>${esc(g.year)}, ${kmFmt(g.km ? +g.km : null)}</span><span><a href="${esc(g.url)}" target="_blank" rel="noopener" style="color:var(--text)">${L("asked", "pedia")} ${money(+g.price)}</a>,
        ${goneTxt(g)}</span></li>`).join("")}</ul>`;
  if (s || band) html += `<p class="fine">US auction prices in Canadian dollars at the Bank of Canada rate of the sale day. They are hammer prices: the buyer also pays a 5% fee, and importing adds duty, tax and fees.</p>`;
  return html;
}
function goneTxt(g) {                         // "gone Nov 3 after 20 days"
  const d = fmtDate(g.last_seen, false);
  return g.days ? L(`gone ${d} after ${g.days} days`, `saiu em ${d}, após ${g.days} ${g.days === 1 ? "dia" : "dias"}`) : L(`gone ${d}`, `saiu em ${d}`);
}
// Ad texts live in their own file (data/<list>_desc.json), fetched the first time a car's details open.
const DESC = {};
const descHTML = t => `<div class="desc">${esc(t)}${t.length >= 690 ? "…" : ""}</div>`;
function descInto(c) {
  const file = DATA.desc_file, box = () => document.getElementById("descBox");
  if (!file || !box()) return;
  DESC[file] ??= fetch("data/" + file + "?" + String(DATA.updated || "").slice(0, 16), {cache: "no-cache"})
    .then(r => r.ok ? r.json() : {}).catch(() => { delete DESC[file]; return {}; });
  DESC[file].then(m => { const el = box(); if (el && el.dataset.car === c.id && m[c.id]) el.outerHTML = descHTML(m[c.id]); });
}
function detailSheet(c) {
  const g = GB()[c.trans] || GB().u, site = SITES[c.source] || {label: c.source}, ext = c.mine || c.shared;
  const sc = DATA.score, gearPts = sc.gearbox[{m: "✔ Manual", c: "⚠ Conflict", u: "? Unconfirmed"}[c.trans]] ?? 0;
  const redPts = c.red.reduce((a, f) => a + (sc.red[f] || 0), 0);
  const greenPts = Math.min(sc.green_cap, c.green.reduce((a, f) => a + (sc.green[f] || 0), 0));
  const shown = scoreOf(c), loc = LOCAL && c._lf;
  const valuePts = shown == null ? 0 : shown - sc.base - gearPts - redPts - greenPts;
  const pts = v => (v > 0 ? "+" : "") + dec(v);
  openSheet(`
    <h2><span class="pill" style="--c:${nameColor(c.name)}">${esc(c.name)}</span>${c.year ?? ""}</h2>
    <p class="sub">${esc([c.trim, BD()[c.body], money(c.price)].filter(Boolean).join(", "))}</p>
    ${verdictHTML(c)}
    ${compareStrip(c)}
    ${ext ? `<p class="extnote">${c.shared ? L(`Shared with the group on ${fmtDate(c.first_seen)}.`, `Compartilhado no grupo em ${fmtDate(c.first_seen)}.`)
      : L(`Saved on this phone on ${fmtDate(c.first_seen)}.`, `Salvo neste aparelho em ${fmtDate(c.first_seen)}.`)}${c.km_guess ? " " + L("Km not given: the typical km for the year is used.", "Km não informada: usada a km típica do ano.") : ""}</p>` : ""}
    <h3>${L("Ad details", "Detalhes do anúncio")}</h3>
    <p>${esc(c.note)}</p>
    ${c.desc ? descHTML(c.desc) : !ext && DATA.desc_file ? `<div id="descBox" data-car="${esc(c.id)}"></div>` : ""}
    ${ext ? `<h3>${L("Red flags", "Alertas")}</h3><p class="none">${L("CarWatch can't read ads from this site, so there are no automatic flags: read the ad carefully.",
      "O CarWatch não lê anúncios deste site, então não há alertas automáticos: leia o anúncio com atenção.")}</p>` : `
    <h3>${L("Red flags", "Alertas")}</h3>
    ${c.red.length ? `<div class="flags">${c.red.map(f => `<span class="flag${HARD().includes(f) ? " hard" : ""}">${flagTxt(f)}</span>`).join("")}</div>`
                   : `<p class="none">${c.flags_read ? L("None found in the ad text.", "Nenhum no texto do anúncio.") : L("Ad text not read yet.", "Texto do anúncio ainda não lido.")}</p>`}
    <h3>${L("Good signs", "Pontos positivos")}</h3>
    ${c.green.length ? `<div class="good-list">${c.green.map(f => `<span class="plus">${flagTxt(f)}</span>`).join("")}</div>`
                     : `<p class="none">${c.flags_read ? L("None mentioned.", "Nenhum mencionado.") : L("Ad text not read yet.", "Texto do anúncio ainda não lido.")}</p>`}
    `}
    <h3>${L("Price and score", "Preço e nota")}</h3>
    <dl class="kv">
      <dt>${L("Listed", "Pedido")}</dt><dd>${money(c.price)}${c.prev_price && c.prev_price !== c.price ? ` (${L("was", "era")} ${money(c.prev_price)})` : ""}${c.red.includes("Price hidden")
        ? `<br><span class="none">${L("The ad now shows no real price (often $1): this is the last price it showed. Often means a sale is pending.",
            "O anúncio não mostra mais um preço real (muitas vezes R$ 1): este é o último preço que mostrou. Costuma indicar venda em andamento.")}</span>` : ""}</dd>
      <dt>${DATA.areas ? L("Fair price, national", "Preço justo no Brasil") : L("Fair price", "Preço justo")}</dt><dd>${c.fair ? money(c.fair) + L(" for this car, km and year", " para este carro, km e ano") : L("Not enough cars to estimate", "Poucos carros para estimar")}${loc ? ` (${c.vs_fair > .005 ? Math.round(c.vs_fair * 100) + L("% under", "% abaixo") : c.vs_fair < -.005 ? Math.round(-c.vs_fair * 100) + L("% over", "% acima") : L("about the same", "igual")})` : ""}</dd>
      ${loc ? `<dt>${L("Local fair price", "Preço justo local")}</dt><dd>${money(c._lf)} ${L("near", "perto de")} ${esc(LOC.active.name)} (${L("prices there", "preços na área")}: ${levelTxt(LOCAL.lv)}, ${L("based on", "base")}: ${nf(LOCAL.n)} ${L("cars", "carros")}${LOCAL.few ? L(` + the ${LOCAL.uf} average`, ` + média de ${LOCAL.uf}`) : ""})</dd>` : ""}
      <dt>${L("Score", "Nota")}</dt><dd><b style="color:${scoreColor(shown)}">${scoreTxt(shown)}</b> ${L("of", "de")} 10${loc ? L(" (local price)", " (preço local)") : ""}:
        ${L("price", "preço")} ${pts(valuePts)}, ${c.trans === "a" ? L("gearbox: automatic, no deduction", "câmbio: automático, sem desconto") : `${L("gearbox", "câmbio")} ${pts(gearPts)}`}, ${L("flags", "alertas e pontos positivos")} ${pts(redPts + greenPts)}</dd>
      <dt>${L("Confidence", "Confiança")}</dt><dd>${c.conf != null ? Math.round(c.conf * 100) + L("% (fewer cars of this model = less weight on price)", "% (menos carros deste modelo = menos peso no preço)") : L("n/a", "n/d")}</dd>
      ${accuracyRow(c)}
    </dl>
    ${fairBreakdown(c)}
    ${ext ? "" : historySection(c)}
    ${soldSection(c)}
    <h3>${L("The car", "O carro")}</h3>
    <dl class="kv">
      <dt>${L("Gearbox", "Câmbio")}</dt><dd>${esc(g.long)}</dd>
      <dt>Km</dt><dd>${c.km != null ? kmFull(c.km) : L("n/a", "n/d")}</dd>
      <dt>${L("Body", "Carroceria")}</dt><dd>${BD()[c.body] || L("n/a", "n/d")}</dd>
      <dt>${L("Location", "Localização")}</dt><dd>${esc(c.place || L("n/a", "n/d"))}</dd>
      <dt>${L("Listed on", "Site")}</dt><dd>${esc(site.label)}${c.listed ? `, ${fmtDate(c.listed)}` : ""}${(c.also || []).map(a =>
        `<br>${L("Also on", "Também no")} ${esc((SITES[a.source] || {label: a.source}).label)}: ${money(a.price)}${a.price === c.price ? "" : a.price > c.price
          ? L(` (${money(a.price - c.price)} more)`, ` (${money(a.price - c.price)} a mais)`) : ""}`).join("")}</dd>
      ${ext ? `<dt>${c.shared ? L("Shared", "Compartilhado em") : L("Saved", "Salvo em")}</dt><dd>${fmtDate(c.first_seen)}</dd>` : `
      <dt>${L("First seen", "Visto pela 1ª vez")}</dt><dd>${PT() ? fmtDate(c.first_seen) : esc(c.first_seen)}</dd>
      <dt>${L("Last checked", "Última verificação")}</dt><dd>${PT() ? fmtDate(c.verified || c.last_seen) : esc(c.verified || c.last_seen)}</dd>`}
    </dl>
    ${c.url ? `<a class="primary" href="${esc(c.url)}" target="_blank" rel="noopener">${site.label ? L(`Open ad on ${esc(site.label)}`, `Abrir anúncio (${esc(site.label)})`) : L("Open the ad", "Abrir o anúncio")}</a>` : ""}
    ${(c.also || []).map(a => `<a class="secondary" href="${esc(a.url)}" target="_blank" rel="noopener">${L(`Same car on ${esc((SITES[a.source] || {label: a.source}).label)}`, `Mesmo carro no ${esc((SITES[a.source] || {label: a.source}).label)}`)}</a>`).join("")}
    ${ext ? extActions(c) : ""}`, L("Car details", "Detalhes do carro"));
  if (ext) bindExt(c);
  else descInto(c);
}
function filterSheet() {
  const prices = DATA.cars.map(c => c.price), kms = DATA.cars.map(c => c.km || 0), years = DATA.cars.map(c => c.year).filter(Boolean);
  const pMax = Math.ceil(Math.max(...prices) / 5000) * 5000, kMax = Math.ceil(Math.max(...kms) / 10000) * 10000;
  const yLo = Math.min(...years), yHi = Math.max(...years);
  const yOpts = sel => { let o = `<option value="0">${L("Any", "Qualquer")}</option>`; for (let y = yLo; y <= yHi; y++) o += `<option ${sel === y ? "selected" : ""}>${y}</option>`; return o; };
  const t = JSON.parse(JSON.stringify(state));
  const opt = (group, val, label, on) => `<button class="opt" data-g="${group}" data-v="${val}" aria-pressed="${on}">${label}</button>`;
  openSheet(`
    <h2>${L("Filters", "Filtros")}</h2>
    ${AUTO ? "" : `<h3>${L("Gearbox", "Câmbio")}</h3><div class="opt-group">
      ${["m", "c", "u"].map(k => opt("gear", k, GB()[k].label, t.gear.includes(k))).join("")}</div>`}
    <h3>${L("Body", "Carroceria")}</h3><div class="opt-group">
      ${["coupe", "conv", "sedan", "wagon", "hatch"].map(b => opt("body", b, BD()[b], t.bodies.includes(b))).join("")}</div>
    <h3>${L("Highest price", "Preço máximo")}</h3><div class="range"><input type="range" id="fPrice" min="5000" max="${pMax}" step="1000" value="${t.maxPrice || pMax}"><output id="oPrice"></output></div>
    <h3>${L("Most km", "Km máximo")}</h3><div class="range"><input type="range" id="fKm" min="10000" max="${kMax}" step="5000" value="${t.maxKm || kMax}"><output id="oKm"></output></div>
    <h3>${L("Year", "Ano")}</h3><div class="range"><select id="fY1" class="opt">${yOpts(t.yearFrom)}</select><span>${L("to", "até")}</span><select id="fY2" class="opt">${yOpts(t.yearTo)}</select></div>
    <h3>${L("Hide", "Ocultar")}</h3><div class="opt-group">
      ${opt("hide", "hard", L("Rebuilt or salvage titles", "Leilão ou sinistro"), t.hideHard)}${opt("hide", "red", L("Any red flag", "Qualquer alerta"), t.hideRed)}
      ${opt("hide", "high", L("High prices", "Preço alto ou caro"), t.hideHigh)}${opt("hide", "sus", L("Too good to be true", "Bom demais (desconfie)"), t.hideSus)}</div>
    <h3>${L("More ways to sort", "Mais formas de ordenar")}</h3><div class="opt-group">
      ${[["score", L("Score", "Nota")], ["price", L("Price", "Preço")], ["deal", L("% under fair", "% abaixo do justo")],
         ...((DATA.comps || []).length ? [["sold", "% under sold"]] : []), ["days", L("Longest listed", "Mais tempo anunciado")],
         ["km", "Km"], ["year", L("Year", "Ano")], ["new", L("Newest ads", "Anúncios mais novos")], ...(LOC.active ? [["near", L("Distance", "Distância")]] : [])]
        .map(([v, l]) => opt("sort", v, l, t.sort === v)).join("")}</div>
    <div class="sheet-actions"><button id="fReset">${L("Reset", "Limpar")}</button><button class="go" id="fApply">${L("Show cars", "Mostrar carros")}</button></div>`, L("Filters", "Filtros"));
  const sh = $("#sheet");
  const upd = () => {
    const p = +$("#fPrice").value, k = +$("#fKm").value;
    $("#oPrice").textContent = p >= pMax ? L("Any", "Qualquer") : money(p);
    $("#oKm").textContent = k >= kMax ? L("Any", "Qualquer") : kmFull(k);
  };
  const readInto = s => {
    const on = g => [...sh.querySelectorAll(`[data-g=${g}][aria-pressed=true]`)].map(b => b.dataset.v);
    const gear = on("gear");
    s.gear = gear.length ? gear : ["m", "c", "u"];
    s.bodies = on("body");
    s.maxPrice = +$("#fPrice").value >= pMax ? 0 : +$("#fPrice").value;
    s.maxKm = +$("#fKm").value >= kMax ? 0 : +$("#fKm").value;
    s.yearFrom = +$("#fY1").value; s.yearTo = +$("#fY2").value;
    const hide = on("hide"); s.hideHard = hide.includes("hard"); s.hideRed = hide.includes("red");
    s.hideHigh = hide.includes("high"); s.hideSus = hide.includes("sus");
  };
  const live = () => {                         // the button says how many cars these filters leave
    const keep = state; state = Object.assign({}, keep); readInto(state);
    let n = 0; try { n = filtered().length; } finally { state = keep; }
    $("#fApply").textContent = L(`Show ${nf(n)} ${n === 1 ? "car" : "cars"}`, `Mostrar ${nf(n)} ${n === 1 ? "carro" : "carros"}`);
  };
  upd(); live();
  $("#fPrice").oninput = $("#fKm").oninput = () => { upd(); live(); };
  $("#fY1").onchange = $("#fY2").onchange = live;
  sh.querySelectorAll(".opt[data-g]").forEach(b => b.onclick = () => {
    const g = b.dataset.g, v = b.dataset.v;
    if (g === "sort") { sh.querySelectorAll('[data-g=sort]').forEach(x => x.setAttribute("aria-pressed", x === b)); return; }
    b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") !== "true");
    live();
  });
  $("#fReset").onclick = () => { Object.assign(state, DEFAULT_STATE, {names: state.names, brands: state.brands, tab: state.tab}); closeSheet(); render(); };
  $("#fApply").onclick = () => {
    readInto(state);
    const srt = [...sh.querySelectorAll("[data-g=sort][aria-pressed=true]")].map(b => b.dataset.v)[0] || "score";
    if (srt !== state.sort) { state.sort = srt; state.dir = ["price", "km"].includes(srt) ? "asc" : "desc"; }
    closeSheet(); render(); window.scrollTo({top: 0});
  };
}
// The collector's report on its last visit to the sites (site/data/health_<ca|br>.json): when, what it read,
// and anything that looked wrong (the owner gets the same list by phone).
function healthInto(el) {
  if (!el) return;
  const cc = COUNTRY.toLowerCase();
  fetch(`data/health_${cc}.json?${Date.now()}`, {cache: "no-store"}).then(r => r.ok ? r.json() : null).catch(() => null).then(h => {
    if (!el.isConnected) return;
    if (!h || !h.updated) { el.innerHTML = `<p class="none">${L("No report yet: it comes with the next daily run.", "Ainda sem relatório: ele vem com a próxima atualização diária.")}</p>`; return; }
    const probs = h.problems || [];
    const m = h.minutes || [];
    const rebuilt = h.rebuilt && h.rebuilt > h.updated
      ? ` ${L(`Rebuilt from saved data ${ago(h.rebuilt).replace(/^updated /, "")}.`, `Refeito com os dados salvos (${ago(h.rebuilt).replace(/^atualizado /, "")}).`)}` : "";
    el.innerHTML = `
      <p class="${probs.length ? "bad" : "ok"}">${probs.length
        ? L(`${probs.length} problem${probs.length > 1 ? "s" : ""} in the last visit to the sites, ${ago(h.updated).replace(/^updated /, "")}:`,
            `${probs.length} problema${probs.length > 1 ? "s" : ""} na última visita aos sites (${ago(h.updated).replace(/^atualizado /, "")}):`)
        : L(`All checks passed, ${ago(h.updated)}.`, `Tudo certo, ${ago(h.updated)}.`)}${rebuilt}</p>
      ${probs.length ? `<ul>${probs.map(p => `<li>${esc(PT() ? p.pt : p.en)}</li>`).join("")}</ul>` : ""}
      <p class="sub">${L(`Re-checked ${nf(h.checked)} ads (${nf(h.unreadable)} unreadable), ${nf((h.seen_in_search || 0) + (h.listed || 0))} confirmed on search pages;
        ${nf(h.new)} added of ${nf(h.candidates)} unseen, ${nf(h.gone)} sold or removed, ${nf(h.price_changes)} price changes.`,
        `Conferiu ${nf(h.checked)} anúncios (${nf(h.unreadable)} ilegíveis), ${nf((h.seen_in_search || 0) + (h.listed || 0))} confirmados nas buscas;
        ${nf(h.new)} adicionados de ${nf(h.candidates)} novos, ${nf(h.gone)} vendidos ou removidos, ${nf(h.price_changes)} mudanças de preço.`)}
        ${m.length === 3 ? L(` Minutes: searches ${m[0]}, re-checks ${m[1]}, new ads ${m[2]}.`, ` Minutos: buscas ${m[0]}, conferência ${m[1]}, novos ${m[2]}.`) : ""}
        ${h.searches ? L(` ${nf(h.searches)} searches, ${nf(h.searches_empty)} empty`, ` ${nf(h.searches)} buscas, ${nf(h.searches_empty)} vazias`) : ""}${h.searches_resting
          ? L(`, ${nf(h.searches_resting)} resting (no ads for a week of runs: read weekly)`, `, ${nf(h.searches_resting)} em descanso (sem anúncios há 7 execuções: lidas 1 vez por semana)`) : ""}${h.searches ? "." : ""}</p>`;
  });
}
function menuSheet() {
  const repo = DATA.repo;
  const gone = DATA.gone.slice(0, 15).map(g => `<li><a href="${esc(g.url)}" target="_blank" rel="noopener">${esc(g.year + " " + g.name)}</a>, ${money(+g.price)}, ${goneTxt(g)}</li>`).join("");
  openSheet(`
    <h2>CarWatch</h2>
    <p class="sub">${nf(DATA.cars.length)} ${AUTO ? L("automatic cars", "carros automáticos") : L("cars", "carros")}, ${ago(DATA.updated)}. ${L("The list refreshes every morning.", "A lista é atualizada toda manhã.")}</p>
    <nav class="menu">
      ${repo ? `<a href="https://github.com/${esc(repo)}/actions/workflows/update.yml" target="_blank" rel="noopener">
        <span>${L(`Update now<small>Opens GitHub: press "Run workflow". New data shows here in about an hour.</small>`,
                  `Atualizar agora<small>Abre o GitHub: toque em "Run workflow". Os dados novos aparecem aqui em cerca de 1 hora.</small>`)}</span></a>` : ""}
      <button id="howScore"><span>${L("How the score works<small>Price against similar cars, gearbox certainty and flags</small>",
                                      "Como a nota funciona<small>Preço comparado a carros parecidos, certeza do câmbio, alertas e pontos positivos</small>")}</span></button>
      ${(DATA.links || []).length ? `<button id="menuLinks"><span>${L("Search OLX, Webmotors, Mercado Livre<small>Sites CarWatch can't read: one-tap searches per car, manual or automatic</small>",
                                      "Pesquisar na OLX, Webmotors e Mercado Livre<small>Sites que o CarWatch não consegue ler: buscas com um toque por carro, manual ou automático</small>")}</span></button>` : ""}
      <button id="menuEval"><span>${L("Check an ad from another site<small>Paste or share any ad (OLX, Marketplace...) to see its fair price and what to offer</small>",
                                       "Avaliar anúncio de outro site<small>Cole ou compartilhe qualquer anúncio (OLX, Marketplace...) para ver o preço justo e quanto oferecer</small>")}</span></button>
      <button id="menuGroup"><span>${groupCfg().url ? L("Group<small>Connected: invite people, or leave</small>", "Grupo<small>Conectado: convide pessoas ou saia</small>")
        : L("Group<small>Share ads with friends: everyone sees them in the list</small>", "Grupo<small>Divida anúncios com amigos: todos veem na lista</small>")}</span></button>
      ${INSTALL ? `<button id="menuInstall"><span>${L("Install CarWatch<small>It then shows in Android's Share menu</small>", "Instalar o CarWatch<small>Assim ele aparece no menu Compartilhar do Android</small>")}</span></button>` : ""}
      <button id="menuCountry"><span>${L(`Switch to ${COUNTRIES[CUR().next].name}<small>Or tap the flag next to the name</small>`,
                                          `Mudar para o Canadá<small>Ou toque na bandeira ao lado do nome</small>`)}</span></button>
    </nav>
    <h3>${L("Last update", "Última atualização")}</h3><div id="health" class="health"><p class="none">…</p></div>
    ${gone ? `<h3>${L("Recently sold or removed", "Vendidos ou removidos recentemente")}</h3><ul class="gone">${gone}</ul>` : ""}`, "Menu");
  healthInto($("#health"));
  if ($("#menuLinks")) $("#menuLinks").onclick = () => linksSheet();
  $("#menuEval").onclick = () => evalSheet();
  $("#menuGroup").onclick = () => groupSheet();
  if ($("#menuInstall")) $("#menuInstall").onclick = () => { const p = INSTALL; INSTALL = null; closeSheet(); p.prompt(); };
  $("#menuCountry").onclick = () => confirmCountry();
  $("#howScore").onclick = () => openSheet(PT() ? `
    <h2>Como a nota funciona</h2>
    <p>Todo carro começa com nota ${num(DATA.score.base)} de 10. O preço justo é estimado a partir dos outros carros do mesmo modelo,
      ajustado por km, ano e carroceria conversível ou não. Cada ${Math.round(DATA.score.pct_per_point * 100)}% abaixo desse preço justo soma cerca de um ponto,
      e cada ${Math.round(DATA.score.pct_per_point * 100)}% acima tira um. Em modelos com poucos carros anunciados, o preço pesa menos.</p>
    <p>Preço local: com uma cidade escolhida em Localização, o preço justo é ajustado ao nível de preços da área.
      Ele vem de todos os carros no raio, manuais e automáticos, comparados pelo mesmo modelo, km e ano. Com poucos carros
      na área, pesa mais a média do estado e da região. A nota, o % e a ordem passam a usar esse preço local.</p>
    ${AUTO ? `<p>Automáticos: cada carro é comparado só com automáticos do mesmo modelo e não perde pontos pelo câmbio.
      Alertas e pontos positivos de embreagem não valem para automáticos; os de câmbio (revisado, com tranco ou patinando) valem.</p>`
      : `<p>Câmbio: um manual com câmbio duvidoso perde até um ponto. Automáticos ficam numa lista própria (botão Manual/Automático)
      e não perdem pontos pelo câmbio.</p>`}
    <p>Alertas no texto do anúncio tiram pontos (leilão ou sinistro tira ${num(Math.abs(DATA.score.red["Accident mentioned"] ?? 1))} ${Math.abs(DATA.score.red["Accident mentioned"] ?? 1) > 1 ? "pontos" : "ponto"});
      pontos positivos, como revisões comprovadas, somam até ${num(DATA.score.green_cap)} pontos.</p>
    <p>A lista vem do NaPista e do Mobiauto. OLX, Webmotors e Mercado Livre bloqueiam a leitura automática: pesquise neles
      pelo botão "Pesquisar" no topo da lista.</p>
    <p class="none">Os alertas só pegam o que o vendedor escreveu. Peça um laudo cautelar e uma vistoria antes de comprar.</p>` : `
    <h2>How the score works</h2>
    <p>Every car starts at ${DATA.score.base} of 10. The fair price is estimated from the other cars of the same model,
      adjusted for km, year and convertible or not. Each ${Math.round(DATA.score.pct_per_point * 100)}% under that fair price adds about a point,
      and each ${Math.round(DATA.score.pct_per_point * 100)}% over it removes one. For models with only a few cars listed, the price counts less.</p>
    <p>Gearbox: a doubtful manual costs up to a point. Red flags from the ad text take points off (a rebuilt title costs 3);
      good signs such as rod bearings done add up to ${DATA.score.green_cap}.</p>
    ${COUNTRY === "CA" ? `<p>Sold prices from Bring a Trailer show in each car's details but don't change the score: they are US auction results,
      a different market from Canadian asking prices. Use them as a check on the fair price.</p>` :
      `<p>In Brazil the list comes from NaPista and Mobiauto. OLX, Webmotors and Mercado Livre block automated reading, so check
      them with the search buttons at the top of the list.</p>`}
    <p class="none">Flags only catch what the seller wrote. Get a history report and an inspection before you buy.</p>`, L("How the score works", "Como a nota funciona"));
}

let LINK_AUTO = false;                         // gearbox of the searches in the "Search other sites" sheet
function linksSheet(auto = AUTO) {
  LINK_AUTO = auto;
  const sel = new Set(effNames());
  const famOf = n => ((MAN_DATA || DATA).names.find(x => x.name === n) || {}).family;
  const selFams = new Set([...sel].map(famOf));
  if (!sel.size && effBrand()) (MAN_DATA || DATA).names.filter(n => n.brand === effBrand()).forEach(n => selFams.add(n.family));
  const all = (MAN_DATA || DATA).links || [];
  const hasAuto = all.some(g => (g.links_auto || []).length);
  const groups = all.filter(g => (auto ? g.links_auto : g.links || []).length)
    .sort((a, b) => (b.families.some(f => selFams.has(f)) ? 1 : 0) - (a.families.some(f => selFams.has(f)) ? 1 : 0));
  const toggle = hasAuto
    ? `<button class="gmode inline ${auto ? "is-auto" : "is-man"}" id="linkGear" type="button"
        aria-label="${auto ? L("Searching automatic cars. Tap for manual.", "Buscando carros automáticos. Toque para manual.")
                           : L("Searching manual cars. Tap for automatic.", "Buscando carros manuais. Toque para automático.")}">
        <svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2 4.5h9M8.5 2l2.5 2.5L8.5 7M12 9.5H3M5.5 7 3 9.5 5.5 12"/></svg>${auto ? L("Automatic", "Automático") : "Manual"}</button>` : "";
  openSheet(`
    <h2>${L("Search other sites", "Pesquisar em outros sites")}</h2>
    <p class="sub">${L(`OLX, Webmotors and Mercado Livre block automated reading, so their ads aren't scored here. These open each site's
      search for the car${hasAuto ? `, filtered to ${auto ? "automatic" : "manual"} gearboxes` : ""}.${auto ? " Automatics: FA5 and FB Civic, Yaris Sedan, and the R56 Mini Cooper, Cooper S and JCW only." : ""}`,
      `OLX, Webmotors e Mercado Livre bloqueiam a leitura automática, então os anúncios deles não recebem nota aqui. Estes botões abrem a
      busca de cada site para o carro${hasAuto ? `, filtrada para câmbio ${auto ? "automático" : "manual"}` : ""}.${auto ? " Automáticos: só Civic FA5 e FB, Yaris Sedan e Mini R56 Cooper, Cooper S e JCW." : ""}`)}</p>
    ${toggle}
    <div class="linkset">${groups.map(g => `<div><h3>${esc(g.model)}</h3><div class="btns">${(auto ? g.links_auto : g.links).map(l =>
      `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.site)}</a>`).join("")}</div></div>`).join("")}</div>`, L("Search other sites", "Pesquisar em outros sites"));
  if ($("#linkGear")) $("#linkGear").onclick = () => linksSheet(!LINK_AUTO);
}
function setAuto(on) {
  if (on === AUTO || !MAN_DATA) return;
  if (!on) { AUTO = false; DATA = MAN_DATA; return paintMode(); }
  if (AUTO_DATA) { AUTO = true; DATA = AUTO_DATA; return paintMode(); }
  const want = COUNTRY;
  $("#meta").textContent = L("Loading automatics…", "Carregando automáticos…");
  fetch("data/" + MAN_DATA.auto_file + "?" + Date.now(), {cache: "no-store"})
    .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(d => { if (want !== COUNTRY) return; AUTO_DATA = d; AUTO = true; DATA = d; paintMode(); loadMorePhotos(); })
    .catch(err => { $("#meta").textContent = L(`Automatics could not be loaded (${err.message})`, `Não foi possível carregar os automáticos (${err.message})`); });
}
function paintMode() {
  document.querySelector(".top").classList.toggle("auto-on", AUTO);
  $("#meta").textContent = `${nf(DATA.cars.length)} ${AUTO ? L("automatic cars", "carros automáticos") : L("cars", "carros")}, ${ago(DATA.updated)}`;
  window.scrollTo({top: 0});
  render();
}
function confirmCountry() {
  const to = COUNTRIES[CUR().next];
  openSheet(PT() ? `
    <h2>Mudar de loja?</h2>
    <p class="sub">Tem certeza que quer mudar para a loja canadense? Ela está em inglês.</p>
    <div class="confirm"><button class="primary" id="doSwitch" type="button">Mudar para o Canadá</button>
      <button data-close type="button">Ficar no Brasil</button></div>` : `
    <h2>Change store?</h2>
    <p class="sub">Are you sure you want to change to the ${to.adj} store? It's in Brazilian Portuguese.</p>
    <div class="confirm"><button class="primary" id="doSwitch" type="button">Change to ${to.name}</button>
      <button data-close type="button">Stay in ${esc(CUR().name)}</button></div>`, L("Change store", "Mudar de loja"));
  $("#doSwitch").onclick = () => { closeSheet(); switchCountry(); };
}
let TOWNS = null;                               // [[town, UF, lat, lon]] loaded when the location sheet opens
function locSheet(msg = "") {
  openSheet(`
    <h2>${L("Location", "Localização")}</h2>
    <p class="sub">${L("Show cars near a town. Your favourites sit at the top of the list for one tap.",
                       "Mostre carros perto de uma cidade. Suas favoritas ficam no topo da lista, a um toque.")}</p>
    <h3>${L("Distance", "Distância")}</h3><div class="opt-group">${RADII.map(r =>
      `<button class="opt" data-radius="${r}" type="button" aria-pressed="${LOC.radius === r}">${r ? r + " km" : L("Town only", "Só a cidade")}</button>`).join("")}</div>
    <h3>${L("Favourites", "Favoritas")}</h3>
    ${LOC.favs.length ? `<ul class="favs">${LOC.favs.map((f, i) => `<li><span>${esc(f.name)}${(a => a ? `<small>${L("Prices", "Preços")}: ${levelTxt(a.lv)}</small>` : "")(areaLevel(f, LOC.radius))}</span>
      <button data-usefav="${i}" type="button">${LOC.active?.name === f.name ? L("In use", "Em uso") : L("Use", "Usar")}</button>
      <button data-delfav="${i}" type="button" aria-label="${L("Remove", "Remover")} ${esc(f.name)}">${L("Remove", "Remover")}</button></li>`).join("")}</ul>`
      : `<p class="none">${L("No favourites yet.", "Nenhuma favorita ainda.")}</p>`}
    <h3>${L("Add a town", "Adicionar cidade")}</h3>
    <div class="addtown"><input id="townIn" list="townList" placeholder="${L("Type a town, e.g. Campinas", "Digite uma cidade, ex.: Campinas")}" autocomplete="off">
      <button id="townAdd" type="button">${L("Add", "Adicionar")}</button></div>
    <datalist id="townList"></datalist>
    <p class="addmsg" id="townMsg">${esc(msg)}</p>`, L("Location", "Localização"));
  const fill = () => { $("#townList").innerHTML = TOWNS.map(x => `<option value="${esc(x[0] + ", " + x[1])}">`).join(""); };
  if (TOWNS) fill();
  else if (COUNTRY === "BR") fetch("data/geo_br.json").then(r => r.json()).then(d => { TOWNS = d; if ($("#townList")) fill(); }).catch(() => {});
  document.querySelectorAll("[data-radius]").forEach(b => b.onclick = () => { LOC.radius = +b.dataset.radius; saveLoc(); render(); locSheet(); });
  document.querySelectorAll("[data-usefav]").forEach(b => b.onclick = () => { LOC.active = LOC.favs[+b.dataset.usefav]; saveLoc(); render(); locSheet(); });
  document.querySelectorAll("[data-delfav]").forEach(b => b.onclick = () => {
    const [gone] = LOC.favs.splice(+b.dataset.delfav, 1);
    if (LOC.active && gone && LOC.active.name === gone.name) LOC.active = null;
    saveLoc(); render(); locSheet();
  });
  $("#townAdd").onclick = () => {
    const v = $("#townIn").value.trim();
    const norm = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
    const hit = (TOWNS || []).find(x => norm(x[0] + ", " + x[1]) === norm(v));
    if (!hit) return locSheet(v ? L(`"${v}" isn't in the town list. Pick one from the suggestions (town, state).`,
                                    `"${v}" não está na lista de cidades. Escolha uma das sugestões (cidade, UF).`)
                                : L("Type a town first.", "Digite uma cidade primeiro."));
    const name = hit[0] + ", " + hit[1];
    if (!LOC.favs.some(f => f.name === name)) LOC.favs.push({name, geo: [hit[2], hit[3]]});
    LOC.active = LOC.favs.find(f => f.name === name);
    saveLoc(); render(); locSheet(L(`Added ${name}.`, `Cidade adicionada: ${name}.`));
  };
}
function paintFlag() {
  const b = $("#flagBtn");
  b.innerHTML = FLAGS[COUNTRY];
  b.setAttribute("aria-label", L(`Showing ${CUR().name}. Switch to ${COUNTRIES[CUR().next].name}`, "Mostrando o Brasil. Mudar para o Canadá"));
  b.title = L(`Switch to ${COUNTRIES[CUR().next].name}`, "Mudar para o Canadá");
  paintStatic();
}
function paintStatic() {                       // fixed page text, in the store's language
  document.documentElement.lang = L("en", "pt-BR");
  $("#sortScore").textContent = L("Score", "Nota");
  $("#sortPrice").textContent = L("Price", "Preço");
  $("#fLabel").textContent = L("Filters", "Filtros");
  $("#menuBtn").setAttribute("aria-label", "Menu");
  $("#dirBtn").setAttribute("aria-label", L("Sort direction", "Direção da ordem"));
  document.querySelector(".seg").setAttribute("aria-label", L("Sort by", "Ordenar por"));
  $("#chips").setAttribute("aria-label", L("Car", "Carro"));
  $("#tabList span").textContent = L("Listings", "Anúncios");
  $("#tabPrices span").textContent = L("Prices", "Preços");
  $("#tabPicks span").textContent = L("Picks", "Escolhas");
  document.querySelector(".tabs").setAttribute("aria-label", L("View", "Visão"));
}
function switchCountry() {
  save();
  COUNTRY = CUR().next;
  try { localStorage.setItem("cw-country", COUNTRY); } catch (e) {}
  state = load();
  LOC = loadLoc();
  paintFlag();
  window.scrollTo({top: 0});
  boot();
}

// ---------- prices tab: market analysis per model ----------
const qtl = (v, p) => {
  const s = v.filter(x => x != null && !Number.isNaN(x)).sort((a, b) => a - b);
  if (!s.length) return null;
  const i = (s.length - 1) * p, lo = Math.floor(i), hi = Math.min(lo + 1, s.length - 1);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
};
const medv = v => qtl(v, .5);
const pctTxt = (x, digits = 0) => (Math.round(Math.abs(x) * 10 ** (digits + 2)) === 0 ? "" : x > 0 ? "+" : "−") + dec(Math.abs(x * 100), digits) + "%";
const pctAbs = x => dec(Math.abs(x * 100), 0) + "%";    // "6%" when the words say the direction
const kmTick = v => v >= 1000 ? dec(v / 1000, 0) + L("k", " mil") : String(v);
const fmtShort = iso => fmtDate(iso, false);
function niceDomain(lo, hi, n = 4) {            // round ends and ticks for an axis
  if (hi <= lo) hi = lo + 1;
  const raw = (hi - lo) / n, p = 10 ** Math.floor(Math.log10(raw)), m = raw / p;
  const step = (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
  const a = Math.floor(lo / step) * step, b = Math.ceil(hi / step) * step, t = [];
  for (let v = a; v <= b + step / 2; v += step) t.push(Math.round(v * 1e6) / 1e6);
  return [a, b, t];
}
const YEAR_RAMP = ["#1c5cab", "#2a78d6", "#5598e7", "#86b6ef", "#b7d3f6"];   // older -> newer (lighter on the dark surface)
const yearColor = (y, lo, hi) => hi <= lo ? YEAR_RAMP[2] : YEAR_RAMP[Math.round((y - lo) / (hi - lo) * (YEAR_RAMP.length - 1))];
const VIZ = {blue: "#3987e5", red: "#e66767", grid: "#29313c", fair: "#8d97a5"};
const mkOf = name => {
  const n = DATA.names.find(x => x.name === name);
  return n ? n.family + (AUTO ? "|auto" : "") : null;
};
const sinceTxt = () => DATA.baseline ? fmtDate(DATA.baseline) : "";
const siteDays = cars => cars.filter(c => c.days_src === "site" && c.days != null).map(c => c.days);   // real listing dates only
const fence = v => {                             // axis range that ignores a few extreme values
  const a = qtl(v, .25), b = qtl(v, .75), r = (b - a) || Math.abs(b) * .1 || 1;
  return [Math.max(qtl(v, 0), a - 2.5 * r), Math.min(qtl(v, 1), b + 2.5 * r)];
};
const thin = (ts, max = 4) => ts.length <= max ? ts : ts.filter((_, i) => i % Math.ceil(ts.length / max) === 0);
let ANA = {};                                    // tap targets of the charts on screen

function anaSection(title, sub, body) {
  return `<section class="ana"><h2>${title}</h2>${sub ? `<p class="sub">${sub}</p>` : ""}${body}</section>`;
}
function carRow(c, extra) {
  return `<li><button type="button" data-car="${esc(c.id)}"><span>${esc([c.year, c.trim].filter(Boolean).join(" "))}, ${kmFmt(c.km)}</span>
    <b>${money(c.price)}</b><span class="m wide">${esc(c.place || "")}${c.place && extra ? ": " : ""}${extra}</span></button></li>`;
}
function dealTxt(vs) {
  return vs == null ? "" : vs > .02 ? `${Math.round(vs * 100)}% ${L("under fair", "abaixo do justo")}`
       : vs < -.02 ? `${Math.round(-vs * 100)}% ${L("over fair", "acima do justo")}` : L("about fair", "preço justo");
}

// KPI tiles
function locCard(here, total, what) {             // what the location filter is doing, and a wider radius when it's thin
  const next = RADII.find(r => r > (LOC.radius || 0));
  const thinTxt = here < 5 && next ? `<button class="linkbtn" type="button" data-radius="${next}">${L(`Widen to ${next} km`, `Ampliar para ${next} km`)}</button>` : "";
  return `<section class="ana loc-card"><h2>${L("Near", "Perto de")} ${esc(LOC.active.name)}</h2>
    <p class="sub">${LOC.radius ? L(`Within ${LOC.radius} km`, `Até ${LOC.radius} km`) : L("That town only", "Só a cidade")}: ${nf(here)} ${L("of", "de")} ${nf(total)} ${what}.
      ${here < 5 ? L(" Few ads here: the charts show the rest of Brazil in grey for comparison.", " Poucos anúncios aqui: os gráficos mostram o resto do Brasil em cinza para comparar.") : ""}</p>
    ${LOCAL ? `<p><b>${L("Prices here", "Preços aqui")}: ${levelTxt(LOCAL.lv)}</b> (${basisTxt()}, ${L("same model, km and year", "mesmo modelo, km e ano")}).
      ${L("Fair prices, % and scores below use the local level.", "Preço justo, % e notas abaixo usam o nível local.")}</p>` : ""}${thinTxt}</section>`;
}
function kpis(cars, nat) {                       // nat: every car of the model in Brazil, when cars are the local ones
  const prices = cars.map(c => c.price), kms = cars.map(c => c.km), days = siteDays(cars);
  const weekAgo = new Date(Date.now() - 7 * DAY).toISOString().slice(0, 10);
  const fresh = cars.filter(c => c.first_seen > (DATA.baseline || "") && c.first_seen >= weekAgo).length;
  const tracked7 = DATA.baseline && DATA.baseline <= weekAgo;
  const old60 = days.length ? days.filter(v => v > 60).length / days.length : null;
  const tile = (label, value, note) => `<div class="kpi"><small>${label}</small><b>${value}</b><span>${note}</span></div>`;
  const br = L("Brazil", "Brasil");
  if (nat) {
    const nd = siteDays(nat);
    return `<div class="kpis">
      ${tile(L("On sale here", "À venda aqui"), nf(cars.length), `${br}: ${nf(nat.length)}`)}
      ${tile(L("Median price", "Preço mediano"), cars.length ? money(medv(prices)) : "–", `${br}: ${money(medv(nat.map(c => c.price)))}`)}
      ${tile(L("Median km", "Km mediano"), cars.length ? kmFmt(Math.round(medv(kms) ?? 0)) : "–", `${br}: ${kmFmt(Math.round(medv(nat.map(c => c.km)) ?? 0))}`)}
      ${tile(L("Median time listed", "Tempo anunciado (mediana)"), days.length ? `${Math.round(medv(days))} ${L("days", "dias")}` : "–",
             nd.length ? `${br}: ${Math.round(medv(nd))} ${L("days", "dias")}` : "")}
    </div>`;
  }
  return `<div class="kpis">
    ${tile(L("On sale", "À venda"), nf(cars.length), tracked7 ? L(`${fresh} new in 7 days`, `${fresh} ${fresh === 1 ? "novo" : "novos"} em 7 dias`) : L(`tracked since ${sinceTxt()}`, `acompanhando desde ${sinceTxt()}`))}
    ${tile(L("Median price", "Preço mediano"), money(medv(prices)), `${L("middle half", "metade central")}: ${kShort(qtl(prices, .25))} – ${kShort(qtl(prices, .75))}`)}
    ${tile(L("Median km", "Km mediano"), kmFmt(Math.round(medv(kms) ?? 0)), `${L("middle half", "metade central")}: ${kmTick(Math.round(qtl(kms, .25) ?? 0))} – ${kmFmt(Math.round(qtl(kms, .75) ?? 0))}`)}
    ${tile(L("Median time listed", "Tempo anunciado (mediana)"), days.length ? `${Math.round(medv(days))} ${L("days", "dias")}` : "–",
           old60 != null ? L(`${Math.round(old60 * 100)}% over 60 days`, `${Math.round(old60 * 100)}% há mais de 60 dias`)
                         : L("no listing dates on these sites", "os sites não mostram a data"))}
  </div>`;
}
// Price against km, coloured by year, with the fair-price line for the typical year
function scatter(cars, mk, here) {               // here: the local cars (coloured); the rest of Brazil in grey behind them
  const pts = cars.filter(c => c.km != null && c.price);
  if (pts.length < 4) return "";
  const W = 340, H = 236, PL = 54, PR = 10, PT = 10, PB = 26;
  const [x0, x1, tx] = niceDomain(0, fence(pts.map(c => c.km))[1], 4);
  const [y0, y1, ty] = niceDomain(...fence(pts.map(c => c.price)), 4);
  const X = v => PL + (v - x0) / (x1 - x0) * (W - PL - PR), Y = v => PT + (y1 - v) / (y1 - y0) * (H - PT - PB);
  const years = pts.map(c => c.year).filter(Boolean), ylo = Math.min(...years), yhi = Math.max(...years);
  const inside = c => c.km >= x0 && c.km <= x1 && c.price >= y0 && c.price <= y1;
  const hereIds = here ? new Set(here.map(c => c.id)) : null;
  const front = pts.filter(c => inside(c) && (!hereIds || hereIds.has(c.id))).sort((a, b) => (a.year || 0) - (b.year || 0));
  const back = hereIds ? pts.filter(c => inside(c) && !hereIds.has(c.id)) : [];
  const r = front.length > 500 ? 3 : here ? 5 : 4;
  ANA.scatter = [...back, ...front].map(c => ({id: c.id, x: X(c.km), y: Y(c.price), front: !hereIds || hereIds.has(c.id)}));
  const m = DATA.market?.[mk]?.model, yr = Math.round(medv(years));
  const convShare = pts.filter(c => c.body === "conv").length / pts.length;
  const lv = here && LOCAL ? LOCAL.lv : 0;
  let fair = "", band = "";
  const byDeal = (state.scatCol || "deal") === "deal";
  if (m) {
    const f = km => Math.exp(m[0] + m[1] * km / 1e4 + m[2] * (yr - 2000) + (convShare > .5 ? DATA.b_conv || 0 : 0) + lv);
    const seg = [], up = [], dn = [], g = dealCuts().good, cy = p => Y(Math.max(y0, Math.min(y1, p))).toFixed(1);
    for (let i = 0; i <= 24; i++) {
      const k = x0 + (x1 - x0) * i / 24, p = f(k);
      if (p >= y0 && p <= y1) seg.push(`${X(k).toFixed(1)},${Y(p).toFixed(1)}`);
      up.push(`${X(k).toFixed(1)},${cy(p * (1 + g))}`); dn.unshift(`${X(k).toFixed(1)},${cy(p * (1 - g))}`);
    }
    if (seg.length > 1) fair = `<polyline points="${seg.join(" ")}" fill="none" stroke="${VIZ.fair}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
    band = `<polygon points="${up.concat(dn).join(" ")}" fill="${VIZ.fair}" opacity=".16"/>`;
  }
  const grid = ty.map(v => `<line x1="${PL}" x2="${W - PR}" y1="${Y(v)}" y2="${Y(v)}" stroke="${VIZ.grid}"/><text x="${PL - 6}" y="${Y(v) + 4}" text-anchor="end">${kShort(v)}</text>`).join("")
    + tx.map(v => `<text x="${X(v)}" y="${H - 8}" text-anchor="middle">${kmTick(v)}</text>`).join("");
  const bg = back.map(c => `<circle cx="${X(c.km).toFixed(1)}" cy="${Y(c.price).toFixed(1)}" r="${back.length > 500 ? 2.5 : 3}" fill="#3a4350"/>`).join("");
  const dotCol = c => byDeal ? DEAL_COL[dealOf(vsOf(c))] || VIZ.fair : yearColor(c.year, ylo, yhi);
  const dots = front.map(c => `<circle cx="${X(c.km).toFixed(1)}" cy="${Y(c.price).toFixed(1)}" r="${r}" fill="${dotCol(c)}" stroke="var(--surface)" stroke-width="${r > 3 ? 2 : 1}"/>`).join("");
  const hidden = (here || pts).filter(c => !inside(c)).length;
  const ys = []; for (let y = ylo; y <= yhi; y++) ys.push(y);
  const present = DEAL_ORDER.filter(k => front.some(c => dealOf(vsOf(c)) === k));
  const legend = `<div class="minisw" role="group" aria-label="${L("Dot colour", "Cor dos pontos")}"><span>${L("Colour:", "Cor:")}</span>
      <button type="button" data-scatcol="deal" aria-pressed="${byDeal}">${L("price label", "preço")}</button><button type="button" data-scatcol="year" aria-pressed="${!byDeal}">${L("year", "ano")}</button></div>
    <div class="legend">${byDeal ? present.map(k => `<i style="background:${DEAL_COL[k]}"></i>${L(...DEAL_SHORT[k])}`).join(" ")
      : `${here ? L("Here, by year", "Aqui, por ano") : L("Year", "Ano")}: ${(ys.length > 6 ? [ylo, Math.round((ylo + yhi) / 2), yhi] : ys).map(y => `<i style="background:${yearColor(y, ylo, yhi)}"></i>${y}`).join(" ")}`}
    ${here ? `<i style="background:#3a4350;margin-left:10px"></i>${L("rest of Brazil", "resto do Brasil")}` : ""}
    ${fair ? `<span class="ln"></span>${here && LOCAL ? L(`local fair price, ${yr}`, `preço justo local, ${yr}`) : L(`fair price for a ${yr}`, `preço justo de um ${yr}`)}<i class="bandkey"></i>${L("fair range", "faixa justa")}` : ""}</div>`;
  return `${legend}<svg class="viz" id="scat" viewBox="0 0 ${W} ${H}" role="img" aria-label="${L("Asking price against km", "Preço pedido por km")}">
    ${grid}${band}${bg}${dots}${fair}<circle id="scatSel" r="7" fill="none" stroke="var(--text)" stroke-width="2" visibility="hidden"/></svg>
    <div class="readout" id="scatOut">${L("Tap a dot to see that car.", "Toque num ponto para ver o carro.")}${hidden ? ` <span class="m">(${hidden} ${L("outside the scale", "fora da escala")})</span>` : ""}</div>`;
}
// What moves the price: km, year, convertible (from the fair-price fit)
function movers(cars, mk) {
  const m = DATA.market?.[mk]?.model;
  if (!m) return "";
  const p = medv(cars.map(c => c.price)), km = Math.exp(m[1]) - 1, yr = Math.exp(m[2]) - 1;
  const lines = [];
  lines.push(Math.abs(km) < .005
    ? L(`<b>Km barely moves the asking price</b>: under 0.5% per 10,000 km. Lower km at the same price is the better buy.`,
        `<b>A km quase não muda o preço pedido</b>: menos de 0,5% a cada 10 mil km. Km mais baixa pelo mesmo preço é o melhor negócio.`)
    : L(`<b>Each 10,000 km more: ${pctTxt(km, 1)}</b> (about ${money(Math.abs(km * p))})`,
        `<b>Cada 10 mil km a mais: ${pctTxt(km, 1)}</b> (cerca de ${money(Math.abs(km * p))})`));
  lines.push(L(`<b>Each year newer: ${pctTxt(yr, 1)}</b> (about ${money(Math.abs(yr * p))})`,
               `<b>Cada ano mais novo: ${pctTxt(yr, 1)}</b> (cerca de ${money(Math.abs(yr * p))})`));
  if (LOC.active && LOCAL)
    lines.push(L(`<b>Near ${esc(LOC.active.name)}:</b> ${levelTxt(LOCAL.lv)} for the same car`,
                 `<b>Perto de ${esc(LOC.active.name)}:</b> ${levelTxt(LOCAL.lv)} para o mesmo carro`));
  if (DATA.b_conv && cars.some(c => c.body === "conv") && cars.some(c => c.body !== "conv"))
    lines.push(L(`<b>Convertible: ${pctTxt(Math.exp(DATA.b_conv) - 1, 1)}</b> against a fixed roof`,
                 `<b>Conversível: ${pctTxt(Math.exp(DATA.b_conv) - 1, 1)}</b> em relação ao teto fixo`));
  return `<ul class="facts-list">${lines.map(l => `<li>${l}</li>`).join("")}</ul>`;
}

// Price by model year: middle half (bar) and median (dot)
function byYear(cars, here, mk) {                 // here: local cars; Brazil's median then shows as a grey tick
  const group = cs => { const g = {}; cs.forEach(c => { if (c.year) (g[c.year] = g[c.year] || []).push(c.price); }); return g; };
  const g = group(cars), h = here ? group(here) : null, main = h || g;
  const ys = Object.keys(g).map(Number).sort((a, b) => b - a);
  if (ys.length < 2) return "";
  const W = 340, RH = 28, PL = 84, PR = 100, PT = 4;
  const S = mk ? yearSteps(cars, mk) : null, stepTxt = {};
  if (S) S.steps.forEach(s => stepTxt[s.y] = [s.step, S.best.includes(s) ? "best" : S.jumps.includes(s) ? "jump" : ""]);
  const all = ys.flatMap(y => [qtl(g[y], .25), qtl(g[y], .75), ...(h && h[y] ? [qtl(h[y], .25), qtl(h[y], .75)] : [])]);
  const [x0, x1, tx0] = niceDomain(Math.min(...all), Math.max(...all), 3);
  const tx = thin(tx0, 3);
  const X = v => PL + (v - x0) / (x1 - x0) * (W - PL - PR);
  const H = PT + ys.length * RH + 20;
  const rows = ys.map((y, i) => {
    const v = main[y] || [], cy = PT + i * RH + RH / 2;
    const tick = h ? `<rect x="${(X(medv(g[y])) - 1).toFixed(1)}" y="${cy - 7}" width="2" height="14" rx="1" fill="${VIZ.fair}"/>` : "";
    const st = stepTxt[y], stepEl = st ? `<rect x="38" y="${cy - 9}" width="40" height="18" rx="6" fill="${st[1] === "best" ? "rgba(47,156,102,.35)" : st[1] === "jump" ? "rgba(201,138,69,.3)" : "rgba(105,113,125,.25)"}"/>
      <text x="58" y="${cy + 4}" text-anchor="middle" style="fill:var(--text);font-size:11px">${pctTxt(st[0])}</text>` : "";
    if (!v.length) return `<text x="0" y="${cy + 4}" class="vl">${y}</text>${stepEl}${tick}<text x="${W}" y="${cy + 4}" text-anchor="end">${L("none here", "nenhum aqui")}</text>`;
    const a = qtl(v, .25), b = qtl(v, .75), m = medv(v);
    return `<text x="0" y="${cy + 4}" class="vl">${y}</text>${stepEl}
      ${v.length >= 3 ? `<rect x="${X(a).toFixed(1)}" y="${cy - 3}" width="${Math.max(6, X(b) - X(a)).toFixed(1)}" height="6" rx="3" fill="#1c5cab"/>` : ""}
      ${tick}<circle cx="${X(m).toFixed(1)}" cy="${cy}" r="5" fill="#b7d3f6" stroke="var(--surface)" stroke-width="2"/>
      <text x="${W}" y="${cy + 4}" text-anchor="end"><tspan class="vl">${kShort(m)}</tspan> (${v.length})</text>`;
  }).join("");
  const axis = tx.map(v => `<line x1="${X(v)}" x2="${X(v)}" y1="${PT}" y2="${H - 18}" stroke="${VIZ.grid}"/><text x="${X(v)}" y="${H - 4}" text-anchor="middle">${kShort(v)}</text>`).join("");
  return `${h ? `<div class="legend"><i style="background:#b7d3f6"></i>${L("median here", "mediana aqui")}<span class="ln" style="width:2px;height:12px"></span>${L("median in Brazil", "mediana no Brasil")}</div>` : ""}
    <svg class="viz" viewBox="0 0 ${W} ${H}" role="img" aria-label="${L("Price by model year", "Preço por ano-modelo")}">${axis}${rows}</svg>
    ${S && S.steps.length ? `<p class="fine">${L("Tag: how much more than the year before, for the same km and version. Green: best value; amber: a big jump.",
                                                  "Etiqueta: quanto custa a mais que o ano anterior, com a mesma km e versão. Verde: melhor custo-benefício; laranja: um salto grande.")}</p>` : ""}`;
}
// Time on the market: ads by days listed, and what old ads ask against new ones
function timeListed(cars, nat) {
  const B = [[0, 15, "0–15"], [16, 30, "16–30"], [31, 60, "31–60"], [61, 90, "61–90"], [91, 180, "91–180"], [181, 1e9, "180+"]];
  const withDays = cars.filter(c => c.days_src === "site" && c.days != null);
  if (withDays.length < 5) return `<p class="none">${L("Too few ads show their listing date.", "Poucos anúncios mostram a data de publicação.")}</p>`;
  const n = B.map(([a, b]) => withDays.filter(c => c.days >= a && c.days <= b).length), max = Math.max(...n, 1);
  const W = 340, H = 150, PT = 18, PB = 22, slot = W / B.length, bw = 24;
  const cols = B.map(([, , lab], i) => {
    const h = n[i] / max * (H - PT - PB), x = i * slot + (slot - bw) / 2, y = H - PB - h;
    return `${n[i] ? `<path d="M${x},${H - PB} V${y + 4} q0,-4 4,-4 h${bw - 8} q4,0 4,4 V${H - PB} Z" fill="${VIZ.blue}"/>` : ""}
      <text x="${x + bw / 2}" y="${y - 5}" text-anchor="middle" class="vl">${n[i]}</text>
      <text x="${x + bw / 2}" y="${H - 6}" text-anchor="middle">${lab}</text>`;
  }).join("");
  const fresh = withDays.filter(c => c.days <= 30 && c.vs_fair != null).map(c => -c.vs_fair);
  const stale = withDays.filter(c => c.days > 60 && c.vs_fair != null).map(c => -c.vs_fair);
  let note = "";
  if (fresh.length >= 5 && stale.length >= 5) {
    const f = medv(fresh), s = medv(stale), rel = v => Math.abs(v) < .005 ? L("about the fair price", "perto do preço justo")
      : `${pctAbs(v)} ${v > 0 ? L("over fair", "acima do justo") : L("under fair", "abaixo do justo")}`;
    note = `<p>${L(`Ads listed over 60 days ask ${rel(s)}; ads up to 30 days old, ${rel(f)}.`,
                   `Anúncios com mais de 60 dias pedem ${rel(s)}; os de até 30 dias, ${rel(f)}.`)}
      ${s - f > .02 ? L(" Older ads usually have more room to negotiate.", " Os mais antigos costumam ter mais margem para negociar.") : ""}</p>`;
  }
  const without = cars.length - withDays.length;
  if (nat) {
    const nd = siteDays(nat);
    if (nd.length) note += `<p>${L(`Median here: ${Math.round(medv(withDays.map(c => c.days)))} days; Brazil: ${Math.round(medv(nd))} days.`,
                                    `Mediana aqui: ${Math.round(medv(withDays.map(c => c.days)))} dias; Brasil: ${Math.round(medv(nd))} dias.`)}</p>`;
  }
  return `<svg class="viz" viewBox="0 0 ${W} ${H}" role="img" aria-label="${L("Ads by days listed", "Anúncios por dias à venda")}">
    <line x1="0" x2="${W}" y1="${H - PB}" y2="${H - PB}" stroke="${VIZ.grid}"/>${cols}</svg>${note}
    ${without ? `<p class="fine">${L(`${without} ads have no listing date on their site and are left out.`,
                                    `${without} anúncios não têm data de publicação no site e ficam de fora.`)}</p>` : ""}`;
}

// Price changes since tracking began
function priceCuts(cars) {
  const ch = cars.filter(c => c.hist && c.hist.length > 1);
  const cut = ch.filter(c => c.hist.some(([, p], i) => i && p < c.hist[i - 1][1]));
  if (!ch.length) return `<p class="none">${L(`No price changes since ${sinceTxt()}, when tracking began. They show here as sellers change prices.`,
                                              `Nenhuma mudança de preço desde ${sinceTxt()}, quando o acompanhamento começou. Elas aparecem aqui conforme os vendedores mudam os preços.`)}</p>`;
  const total = cut.map(c => c.price / c.hist[0][1] - 1);
  const recent = ch.map(c => ({c, d: c.hist[c.hist.length - 1][0], from: c.hist[c.hist.length - 2][1]}))
    .sort((a, b) => b.d.localeCompare(a.d)).slice(0, 6);
  return `<p>${L(`<b>${cut.length} of ${cars.length} ads (${Math.round(cut.length / cars.length * 100)}%)</b> cut their price since ${sinceTxt()}`,
                 `<b>${cut.length} de ${cars.length} anúncios (${Math.round(cut.length / cars.length * 100)}%)</b> baixaram o preço desde ${sinceTxt()}`)}${total.length
      ? L(`, by a median ${pctTxt(medv(total), 1)}.`, `, em mediana ${pctTxt(medv(total), 1)}.`) : "."}</p>
    <h3>${L("Latest changes", "Últimas mudanças")}</h3>
    <ul class="rows">${recent.map(({c, d, from}) => carRow(c, `${money(from)} → ${money(c.price)} (${pctTxt(c.price / from - 1, 1)}), ${fmtShort(d)}`)).join("")}</ul>`;
}

// Sold prices over time (Bring a Trailer, half-years): median line over the middle-half band
function soldTrend(mk) {
  const h = DATA.sold_hist?.[(mk || "").split("|")[0]];
  if (!h || h.length < 2) return "";
  const W = 340, H = 150, PL = 46, PR = 14, PT = 12, PB = 24;
  const [y0, y1, ty] = niceDomain(Math.min(...h.map(x => x[2])), Math.max(...h.map(x => x[3])), 3);
  const X = i => PL + i / (h.length - 1) * (W - PL - PR), Y = v => PT + (y1 - v) / (y1 - y0) * (H - PT - PB);
  const band = h.map((x, i) => `${X(i).toFixed(1)},${Y(x[3]).toFixed(1)}`).join(" ") + " "
             + h.map((x, i) => `${X(i).toFixed(1)},${Y(x[2]).toFixed(1)}`).reverse().join(" ");
  const lab = x => x[0].slice(2, 4) + " " + x[0].slice(5);
  const last = h.length - 1, chg = h[last][1] / h[0][1] - 1;
  const svg = `<svg class="viz" viewBox="0 0 ${W} ${H}" role="img" aria-label="${L("Median sold price by half-year", "Preço de venda mediano por semestre")}">
    ${ty.map(v => `<line x1="${PL}" x2="${W - PR}" y1="${Y(v)}" y2="${Y(v)}" stroke="${VIZ.grid}"/><text x="${PL - 6}" y="${Y(v) + 4}" text-anchor="end">${kShort(v)}</text>`).join("")}
    <polygon points="${band}" fill="${VIZ.blue}" opacity=".18"/>
    <polyline points="${h.map((x, i) => `${X(i).toFixed(1)},${Y(x[1]).toFixed(1)}`).join(" ")}" fill="none" stroke="${VIZ.blue}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    ${h.map((x, i) => `<g><circle cx="${X(i)}" cy="${Y(x[1])}" r="${i === last ? 4 : 3}" fill="${VIZ.blue}" stroke="var(--surface)" stroke-width="2"/>
      <circle cx="${X(i)}" cy="${Y(x[1])}" r="14" fill="transparent"><title>${esc(x[0])}: ${money(x[1])} ${L("median", "mediana")}, ${x[4]} ${L("sold", "vendidos")}, ${Math.round(x[5] * 100)}% ${L("manual", "manuais")}</title></circle></g>`).join("")}
    ${h.map((x, i) => i % Math.ceil(h.length / 4) && i !== last ? "" : `<text x="${X(i)}" y="${H - 6}" text-anchor="${i === 0 ? "start" : i === last ? "end" : "middle"}">${lab(x)}</text>`).join("")}</svg>`;
  return anaSection(L("Sold prices over time", "Preços de venda ao longo do tempo"),
    L("Bring a Trailer results for this generation, in CAD. Line: median sale each half-year. Band: the middle half of the sales.",
      "Resultados do Bring a Trailer desta geração, em CAD. Linha: venda mediana por semestre. Faixa: a metade central das vendas."),
    svg + `<p class="fine">${L(`Median ${money(h[0][1])} in ${lab(h[0])}, ${money(h[last][1])} in ${lab(h[last])} (${pctTxt(chg, 1)}), from ${h.reduce((a, x) => a + x[4], 0)} sales. The mix of km, condition and gearbox changes between halves, so read it as a direction, not an exact price.`,
      `Mediana de ${money(h[0][1])} em ${lab(h[0])}, ${money(h[last][1])} em ${lab(h[last])} (${pctTxt(chg, 1)}), de ${h.reduce((a, x) => a + x[4], 0)} vendas. A mistura de km, estado e câmbio muda entre semestres, então leia como tendência, não como preço exato.`)}</p>`);
}

// Weekly market: price level against today's fair price, and ads on sale (two charts, one scale each)
function trend(mk) {
  const w = (DATA.market?.[mk]?.weeks || []).filter(x => x[2] != null);
  const newN = w.reduce((a, x) => a + x[3], 0), goneN = w.reduce((a, x) => a + x[4], 0);
  const flow = L(`${newN} new ${newN === 1 ? "ad" : "ads"}, ${goneN} left`,
                 `${newN} ${newN === 1 ? "anúncio novo" : "anúncios novos"}, ${goneN} ${goneN === 1 ? "saiu" : "saíram"}`);
  if (w.length < 3) return `<p class="none">${L(`The weekly charts appear after 3 weeks of data. Since ${sinceTxt()}: ${flow}.`,
                                                `Os gráficos semanais aparecem com 3 semanas de dados. Desde ${sinceTxt()}: ${flow}.`)}</p>`;
  const W = 340, H = 130, PL = 40, PR = 44, PT = 14, PB = 22;
  const lv = w.map(x => x[2] / w[0][2] - 1);
  const [y0, y1, ty] = niceDomain(Math.min(...lv, 0), Math.max(...lv, 0), 3);
  const X = i => PL + i / (w.length - 1) * (W - PL - PR), Y = v => PT + (y1 - v) / (y1 - y0) * (H - PT - PB);
  const line = lv.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
  const last = lv.length - 1;
  const lineSvg = `<svg class="viz" viewBox="0 0 ${W} ${H}" role="img" aria-label="${L("Price level by week", "Nível de preço por semana")}">
    ${ty.map(v => `<line x1="${PL}" x2="${W - PR}" y1="${Y(v)}" y2="${Y(v)}" stroke="${VIZ.grid}"/><text x="${PL - 6}" y="${Y(v) + 4}" text-anchor="end">${pctTxt(v)}</text>`).join("")}
    <polyline points="${line}" fill="none" stroke="${VIZ.blue}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${X(last)}" cy="${Y(lv[last])}" r="4" fill="${VIZ.blue}" stroke="var(--surface)" stroke-width="2"/>
    <text x="${X(last) + 8}" y="${Y(lv[last]) + 4}" class="vl">${pctTxt(lv[last], 1)}</text>
    <text x="${PL}" y="${H - 5}">${fmtShort(w[0][0])}</text><text x="${W - PR}" y="${H - 5}" text-anchor="end">${fmtShort(w[last][0])}</text></svg>`;
  const n = w.map(x => x[1]), nmax = Math.max(...n, 1), slot = (W - PL - PR) / w.length, bw = Math.min(24, slot - 2);
  const cols = `<svg class="viz" viewBox="0 0 ${W} 96" role="img" aria-label="${L("Ads on sale by week", "Anúncios à venda por semana")}">
    <line x1="${PL}" x2="${W - PR}" y1="74" y2="74" stroke="${VIZ.grid}"/>
    ${n.map((v, i) => { const h = v / nmax * 58, x = PL + i * slot + (slot - bw) / 2;
      return `<path d="M${x},74 V${74 - h + 3} q0,-3 3,-3 h${bw - 6} q3,0 3,3 V74 Z" fill="${VIZ.blue}"/>`; }).join("")}
    <text x="${PL + slot / 2}" y="90" text-anchor="middle">${n[0]}</text><text x="${PL + (w.length - .5) * slot}" y="90" text-anchor="middle" class="vl">${n[last]}</text></svg>`;
  return `<h3>${L("Asking prices against today's fair price, change since the first week", "Preço pedido em relação ao justo de hoje, variação desde a 1ª semana")}</h3>${lineSvg}
    <h3>${L("Ads on sale each week", "Anúncios à venda por semana")}</h3>${cols}
    <p class="fine">${L(`Since ${sinceTxt()}: ${flow}.`, `Desde ${sinceTxt()}: ${flow}.`)}</p>`;
}

// Ads that left (often sold)
function leftMarket(cars, mk) {
  const g = DATA.market?.[mk]?.gone;
  if (!g || !g.n) return `<p class="none">${L(`None has left yet since ${sinceTxt()}.`, `Nenhum saiu ainda desde ${sinceTxt()}.`)}</p>`;
  const act = medv(cars.filter(c => c.vs_fair != null).map(c => -c.vs_fair));
  const rel = v => v == null ? "" : Math.abs(v) < .005 ? L("about the fair price", "perto do preço justo")
    : `${pctAbs(v)} ${v > 0 ? L("over fair", "acima do justo") : L("under fair", "abaixo do justo")}`;
  return `<p>${L(`<b>${g.n} left</b> in the last 90 days`, `<b>${g.n} ${g.n === 1 ? "saiu" : "saíram"}</b> nos últimos 90 dias`)}${g.days != null
      ? L(`, after a median ${g.days} days on sale`, `, depois de ${g.days} ${g.days === 1 ? "dia" : "dias"} à venda (mediana)`) : ""}.</p>
    ${g.idx != null ? `<p>${L(`They were asking ${rel(g.idx - 1)}; the ads still on sale ask ${rel(act)}.`,
                               `Eles pediam ${rel(g.idx - 1)}; os que continuam à venda pedem ${rel(act)}.`)}</p>` : ""}
    ${g.cut_share ? `<p>${L(`${Math.round(g.cut_share * 100)}% had cut their price first${g.cut != null ? `, by a median ${pctTxt(g.cut, 1)}` : ""}.`,
                            `${Math.round(g.cut_share * 100)}% tinham baixado o preço antes${g.cut != null ? `, em mediana ${pctTxt(g.cut, 1)}` : ""}.`)}</p>` : ""}`;
}

// Price level by state for this model (Brazil): diverging bars around the national fair price
const locUf = () => LOC.active ? LOC.active.name.split(",").pop().trim().toUpperCase() : null;   // state of the selected town
const REGION_NAME = {N: ["the North", "Norte"], NE: ["the Northeast", "Nordeste"], CO: ["the Centre-West", "Centro-Oeste"],
                     SE: ["the Southeast", "Sudeste"], S: ["the South", "Sul"]};
function divBars(rows, label, mark) {            // rows: [name, value (fraction) or null, n]; mark: a row name to point out
  if (!rows.length) return "";
  const W = 340, RH = 26, PL = 78, PR = 48, H = rows.length * RH + 6;
  const lim = Math.max(.05, ...rows.filter(r => r[1] != null).map(r => Math.abs(r[1])));
  const mid = PL + (W - PL - PR) / 2, half = (W - PL - PR) / 2;
  const bars = rows.map(([nm, v, n], i) => {
    const cy = 3 + i * RH + RH / 2, w = v == null ? 0 : Math.abs(v) / lim * half, x = v < 0 ? mid - w : mid;
    return `${nm === mark ? `<rect x="-6" y="${cy - RH / 2 + 1}" width="${W + 12}" height="${RH - 2}" rx="6" fill="var(--raised)"/>` : ""}<text x="0" y="${cy + 4}" class="vl">${esc(nm)}${nm === mark ? " ◂" : ""}</text><text x="${PL - 8}" y="${cy + 4}" text-anchor="end">${nf(n)}</text>
      ${w >= 1 ? `<rect x="${x.toFixed(1)}" y="${cy - 6}" width="${w.toFixed(1)}" height="12" rx="3" fill="${v < 0 ? VIZ.blue : VIZ.red}"/>` : ""}
      <text x="${W}" y="${cy + 4}" text-anchor="end" class="vl">${v == null ? "–" : pctTxt(v)}</text>`;
  }).join("");
  return `<svg class="viz" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}"><line x1="${mid}" x2="${mid}" y1="0" y2="${H}" stroke="${VIZ.fair}"/>${bars}</svg>
    <div class="legend"><i style="background:${VIZ.blue};border-radius:2px"></i>${L("cheaper than the national level", "mais barato que a média do Brasil")}
      <i style="background:${VIZ.red};border-radius:2px;margin-left:8px"></i>${L("more expensive", "mais caro")}</div>`;
}
function byState(cars, name) {
  if (!DATA.areas) return "";
  const g = {};
  cars.forEach(c => { const uf = (c.place || "").split(",").pop().trim(); if (uf && c.vs_fair != null) (g[uf] = g[uf] || []).push(-c.vs_fair); });   // price / fair - 1
  const rows = Object.entries(g).filter(([, v]) => v.length >= 5).map(([uf, v]) => [uf, medv(v), v.length]).sort((a, b) => b[2] - a[2]).slice(0, 10);
  const uf0 = locUf();
  let note = "";
  if (uf0 && !rows.some(r => r[0] === uf0)) {    // the selected town's state is always shown, even with few ads
    const v = g[uf0] || [];
    rows.push([uf0, v.length ? medv(v) : null, v.length]);
    const lvAll = DATA.areas.uf[uf0];
    note = v.length >= 5 ? "" : v.length
      ? L(`${uf0}: only ${v.length} ${v.length === 1 ? "ad" : "ads"} of this model, so its figure is rough.`,
          `${uf0}: só ${v.length} ${v.length === 1 ? "anúncio" : "anúncios"} deste modelo, então o valor é aproximado.`)
      : L(`No ${esc(name)} on sale in ${uf0} right now.`, `Nenhum ${esc(name)} à venda em ${uf0} agora.`);
    if (v.length < 5 && lvAll) note += L(` Across all models, ${uf0} prices are ${levelTxt(lvAll[0])}.`,
                                          ` Considerando todos os modelos, os preços em ${uf0} estão ${levelTxt(lvAll[0])}.`);
  }
  if (rows.length < 2 && !uf0) return "";
  return anaSection(L("By state", "Por estado"), L("Median asking price against the national fair price, same year and km. States with 5+ ads; the number is how many.",
      "Preço pedido mediano em relação ao preço justo do Brasil, mesmo ano e km. Estados com 5+ anúncios; o número é quantos.")
      + (uf0 ? L(` ◂ marks ${uf0}, the selected town's state.`, ` ◂ marca ${uf0}, o estado da cidade escolhida.`) : ""),
    divBars(rows, L("Price by state", "Preço por estado"), uf0) + (note ? `<p>${note}</p>` : ""));
}

function bestDeals(cars, name) {                  // uses the local score and % while a town is selected
  const top = cars.filter(c => vsOf(c) != null).sort((a, b) => (scoreOf(b) ?? 0) - (scoreOf(a) ?? 0) || vsOf(b) - vsOf(a)).slice(0, 3);
  if (!top.length) return "";
  return anaSection(L("Best deals now", "Melhores negócios agora"),
    LOCAL ? L("Highest scores with the local fair price.", "Maiores notas com o preço justo local.") : L("Highest scores, national fair price.", "Maiores notas, preço justo do Brasil."),
    `<ul class="rows">${top.map(c => carRow(c, `${L("score", "nota")} ${scoreTxt(scoreOf(c))}, ${dealTxt(vsOf(c))}`)).join("")}</ul>
     <button class="linkbtn" type="button" data-golist="${esc(name)}">${L("See all in the list, best deals first", "Ver todos na lista, melhores negócios primeiro")}</button>`);
}
// "All": one row per model, and the price level by state for every model together
function overview(near) {                         // near: cars within the selected town's radius
  const brand = effBrand();                       // a brand chip picked: that brand's models only
  const list = brand ? DATA.names.filter(n => n.brand === brand)
    : [...DATA.names].sort((a, b) => (a.brand || "").localeCompare(b.brand || ""));
  const scope = (near || DATA.cars).filter(c => !brand || brandOf(c.name) === brand);
  let lastB = "";
  const rows = list.map(n => {
    const head = !brand && n.brand && n.brand !== lastB ? `<tr class="bh"><th colspan="5">${esc(lastB = n.brand)}</th></tr>` : "";
    const nat = DATA.cars.filter(c => c.name === n.name), cs = near ? near.filter(c => c.name === n.name) : nat;
    const days = siteDays(cs);
    const cut = cs.filter(c => c.hist && c.hist.some(([, p], i) => i && p < c.hist[i - 1][1])).length;
    return head + `<tr data-ana="${esc(n.name)}"><td><span class="dot" style="--c:${n.color}"></span>${esc(n.name)}</td><td>${nf(cs.length)}</td>
      ${near ? `<td class="m">${nf(nat.length)}</td>` : ""}
      <td>${cs.length ? kShort(medv(cs.map(c => c.price))) : "–"}</td><td>${days.length ? Math.round(medv(days)) : "–"}</td>
      ${near ? "" : `<td>${cs.length ? Math.round(cut / cs.length * 100) + "%" : "–"}</td>`}</tr>`;
  }).join("");
  let html = near ? locCard(near.length, DATA.cars.length, AUTO ? L("automatic cars", "carros automáticos") : L("cars", "carros")) : "";
  html += guideOverview(scope) + budgetCard(scope, "");
  html += anaSection(brand ? L(`${brand} models`, `Modelos ${brand}`) : L("All models", "Todos os modelos"), L("Tap a model for its full analysis.", "Toque num modelo para ver a análise completa."),
    `<table class="otab"><thead><tr><th>${L("Model", "Modelo")}</th><th>${near ? L("Here", "Aqui") : L("Ads", "Anúncios")}</th>
      ${near ? `<th>${L("Brazil", "Brasil")}</th>` : ""}<th>${L("Median", "Mediana")}</th><th>${L("Days", "Dias")}</th>
      ${near ? "" : `<th>${L("Cut price", "Baixaram")}</th>`}</tr></thead><tbody>${rows}</tbody></table>
     <p class="fine">${near ? L("Median asking price and days listed of the ads here (days: ads with a site date only).",
                                "Preço pedido mediano e dias anunciado dos anúncios daqui (dias: só anúncios com data no site).")
       : `${L("Median asking price and median days listed (ads with a site date only). Cut price: share of ads that lowered their price since",
              "Preço pedido mediano e dias anunciado (mediana, só anúncios com data no site). Baixaram: parte dos anúncios que reduziram o preço desde")} ${sinceTxt()}.`}</p>`);
  const A = DATA.areas;
  if (A) {
    const uf0 = locUf();
    const st = Object.entries(A.uf).filter(([uf, [, n]]) => n >= 10 || uf === uf0).map(([uf, [lv, n]]) => [uf, Math.exp(lv) - 1, n]).sort((a, b) => a[1] - b[1]);
    const few = uf0 && A.uf[uf0] && A.uf[uf0][1] < 10 ? (r => `<p>${L(`${uf0}: only ${A.uf[uf0][1]} ads, so its level leans on the average of ${r[0]}.`,
        `${uf0}: só ${A.uf[uf0][1]} anúncios, então o nível também usa a média do ${r[1]}.`)}</p>`)(REGION_NAME[(A.region_of || {})[uf0]] || ["its region", "região"]) : "";
    html += anaSection(L("Price level by state", "Nível de preço por estado"),
      L("All models, manual and automatic, against the national fair price for the same model, km and year. Dashed: under 10 ads.",
        "Todos os modelos, manuais e automáticos, em relação ao preço justo do Brasil para o mesmo modelo, km e ano. Tracejado: menos de 10 anúncios.")
        + (uf0 ? L(` ◂ marks ${uf0}, the selected town's state.`, ` ◂ marca ${uf0}, o estado da cidade escolhida.`) : ""),
      tileMap(A, uf0) + few);
  }
  return html;
}
// ---------- phase 2 charts ----------
// Where the good prices are: years x km bands, coloured by the median asking price against fair
function yearKmGrid(cars) {
  const cs = cars.filter(c => c.year && c.km && vsOf(c) != null);
  if (cs.length < 12) return "";
  const kms = cs.map(c => c.km), st = 10000;
  const cuts = [...new Set([qtl(kms, .25), qtl(kms, .5), qtl(kms, .75)].map(v => Math.round(v / st) * st))].filter(v => v > 0).sort((a, b) => a - b);
  const bands = [0, ...cuts, Infinity].slice(0, -1).map((a, i, arr) => [a, i + 1 < arr.length ? arr[i + 1] : Infinity]);
  const bandOf = km => bands.findIndex(([a, b]) => km >= a && km < b);
  const lab = ([a, b]) => b === Infinity ? `${kmTick(a)}+` : a === 0 ? `<${kmTick(b)}` : `${kmTick(a).replace(/ mil$|k$/, "")}–${kmTick(b)}`;
  const yc = {};
  cs.forEach(c => yc[c.year] = (yc[c.year] || 0) + 1);
  const ys = Object.keys(yc).map(Number).filter(y => yc[y] >= 3).sort((a, b) => b - a);
  if (ys.length < 2) return "";
  ANA.grid = {};
  cs.forEach(c => { const k = c.year + "|" + bandOf(c.km); (ANA.grid[k] = ANA.grid[k] || []).push(c); });
  const shade = v => v <= -.05 ? ["rgba(57,135,229,.55)", "#d6e8fd"] : v <= -.02 ? ["rgba(57,135,229,.25)", "#b7d3f6"]
    : v < .02 ? ["rgba(105,113,125,.28)", "var(--text)"] : v < .05 ? ["rgba(230,103,103,.25)", "#f5c0bb"] : ["rgba(230,103,103,.5)", "#ffe0dc"];
  const head = `<span></span>${bands.map(b => `<span class="gh">${lab(b)}</span>`).join("")}`;
  const rows = ys.map(y => `<span class="gy">${y}</span>${bands.map((_, i) => {
    const c = ANA.grid[y + "|" + i] || [];
    if (c.length < 3) return `<span class="gc few">${c.length ? c.length : "–"}</span>`;
    const v = medv(c.map(x => -vsOf(x))), [bg, fg] = shade(v);
    return `<button class="gc" type="button" data-cell="${y}|${i}" style="background:${bg};color:${fg}">${pctTxt(v)}<small>${c.length}</small></button>`;
  }).join("")}`).join("");
  return `<div class="ygrid" style="grid-template-columns:44px repeat(${bands.length},minmax(0,1fr))">${head}${rows}</div>
    <div class="legend"><i style="background:rgba(57,135,229,.55);border-radius:2px"></i>${L("asking under fair", "pedem menos que o justo")}
      <i style="background:rgba(230,103,103,.5);border-radius:2px;margin-left:8px"></i>${L("over fair", "mais que o justo")}</div>
    <div class="readout" id="gridOut">${L("Tap a cell to see its best ads. Small number: how many ads.", "Toque numa célula para ver os melhores anúncios. Número pequeno: quantos anúncios.")}</div>`;
}
function gridTap(cell) {
  const list = (ANA.grid[cell] || []).slice().sort((a, b) => (scoreOf(b) ?? 0) - (scoreOf(a) ?? 0)).slice(0, 3);
  const [y] = cell.split("|");
  $("#gridOut").outerHTML = `<div id="gridOut"><p class="fine">${L(`Best ${y} ads in this km band:`, `Melhores anúncios ${y} nesta faixa de km:`)}</p>
    <ul class="rows">${list.map(c => carRow(c, `${dealName(dealOf(vsOf(c)))}, ${L("score", "nota")} ${scoreTxt(scoreOf(c))}`)).join("")}</ul></div>`;
}

// Versions: what each costs over the cheapest one, for the same year and km
function versionLadder(mk, cars) {
  const V = (DATA.score.versions || {})[mk];
  if (!V || Object.keys(V).length < 2) return "";
  const rows = Object.entries(V).map(([v, [adj, n]]) => [v, adj, n, medv(cars.filter(c => verOf(c) === v).map(c => c.price))]).sort((a, b) => a[1] - b[1]);
  const lo = rows[0][1], prem = rows.map(r => Math.exp(r[1] - lo) - 1), max = Math.max(.05, ...prem);
  const W = 340, RH = 28, PL = 112, PR = 84, H = rows.length * RH + 4;
  const bars = rows.map(([v, , n, med], i) => {
    const cy = 2 + i * RH + RH / 2, w = prem[i] / max * (W - PL - PR - 50);
    return `<text x="0" y="${cy + 4}" class="vl">${esc(v)}</text><text x="${PL - 8}" y="${cy + 4}" text-anchor="end">${nf(n)}</text>
      ${w >= 1 ? `<path d="M${PL},${cy - 6} h${(w - 4).toFixed(1)} q4,0 4,4 v4 q0,4 -4,4 h-${(w - 4).toFixed(1)} z" fill="${VIZ.blue}"/>` : `<rect x="${PL}" y="${cy - 6}" width="2" height="12" fill="${VIZ.fair}"/>`}
      <text x="${(PL + Math.max(w, 2) + 6).toFixed(1)}" y="${cy + 4}" class="vl">${i ? "+" + pctSmall(prem[i]) : L("base", "base")}</text>
      <text x="${W}" y="${cy + 4}" text-anchor="end">${med ? kShort(med) : ""}</text>`;
  }).join("");
  return `<svg class="viz" viewBox="0 0 ${W} ${H}" role="img" aria-label="${L("Price of each version", "Preço de cada versão")}">${bars}</svg>
    <p class="fine">${L("Bar: how much more than the cheapest version, same year and km. Left: how many ads. Right: their median asking price.",
                       "Barra: quanto custa a mais que a versão mais barata, com o mesmo ano e km. À esquerda: quantos anúncios. À direita: preço pedido mediano.")}</p>`;
}

// Brazil as a grid of equal tiles, coloured by each state's price level
const BR_TILES = {RR: [1, 0], AP: [3, 0], AM: [1, 1], PA: [2, 1], MA: [3, 1], CE: [4, 1], RN: [5, 1], AC: [0, 2], RO: [1, 2], TO: [2, 2],
  PI: [3, 2], PE: [4, 2], PB: [5, 2], MT: [1, 3], GO: [2, 3], BA: [3, 3], SE: [4, 3], AL: [5, 3], MS: [1, 4], DF: [2, 4], MG: [3, 4],
  ES: [4, 4], PR: [1, 5], SP: [2, 5], RJ: [3, 5], SC: [1, 6], RS: [1, 7]};
function tileMap(A, mark) {
  const W = 340, cols = 6, gap = 4, tw = (W - gap * (cols - 1)) / cols, th = 40, H = 8 * (th + gap);
  const fill = v => v <= -.05 ? "#2a78d6" : v <= -.02 ? "rgba(57,135,229,.5)" : v < .02 ? "#4a525e" : v < .05 ? "rgba(230,103,103,.55)" : "#d2564f";
  ANA.tiles = {};
  const tiles = Object.entries(BR_TILES).map(([uf, [cx, cy]]) => {
    const [lv, n] = A.uf[uf] || [0, 0], v = Math.exp(lv) - 1, x = cx * (tw + gap), y = cy * (th + gap), few = n < 10;
    ANA.tiles[uf] = [v, n];
    return `<g data-tile="${uf}" style="cursor:pointer">
      <rect x="${x.toFixed(1)}" y="${y}" width="${tw.toFixed(1)}" height="${th}" rx="6" fill="${fill(v)}" opacity="${few ? .45 : 1}"
        ${uf === mark ? `stroke="var(--text)" stroke-width="2.5"` : few ? `stroke="var(--muted)" stroke-dasharray="3 3"` : ""}/>
      <text x="${(x + tw / 2).toFixed(1)}" y="${y + 17}" text-anchor="middle" class="vl">${uf}</text>
      <text x="${(x + tw / 2).toFixed(1)}" y="${y + 31}" text-anchor="middle" style="fill:var(--text)">${n ? pctTxt(v) : "–"}</text></g>`;
  }).join("");
  return `<svg class="viz" id="tiles" viewBox="0 0 ${W} ${H}" role="img" aria-label="${L("Price level by state", "Nível de preço por estado")}">${tiles}</svg>
    <div class="legend"><i style="background:#2a78d6;border-radius:2px"></i>${L("cheaper", "mais barato")}<i style="background:#4a525e;border-radius:2px;margin-left:8px"></i>${L("about average", "na média")}
      <i style="background:#d2564f;border-radius:2px;margin-left:8px"></i>${L("more expensive", "mais caro")}<i style="border:1px dashed var(--muted);margin-left:8px"></i>${L("under 10 ads", "menos de 10 anúncios")}</div>
    <div class="readout" id="tileOut">${L("Tap a state for details.", "Toque num estado para ver detalhes.")}</div>`;
}
function tileTap(uf) {
  const [v, n] = ANA.tiles[uf] || [0, 0], A = DATA.areas, reg = REGION_NAME[(A.region_of || {})[uf]] || ["its region", "região"];
  $("#tileOut").innerHTML = `<span><b>${uf}</b>: ${levelTxt(Math.log(1 + v))}, ${L("based on", "base")}: ${nf(n)} ${L(n === 1 ? "ad" : "ads", n === 1 ? "anúncio" : "anúncios")}${n < 10 ? L(`, so it leans on the average of ${reg[0]}`, `, então usa também a média do ${reg[1]}`) : ""}.</span>`;
}

// Car details: where this car sits among similar ones, and how its fair price is built
function compareStrip(c) {
  const v0 = vsOf(c);
  if (v0 == null || !c.year) return "";
  const peers = DATA.cars.filter(x => x.name === c.name && x.year && Math.abs(x.year - c.year) <= 1 && vsOf(x) != null && x.id !== c.id && !noDeal(x));
  if (peers.length < 5) return "";
  const W = 340, H = 74, lim = .3, X = v => 8 + (Math.max(-lim, Math.min(lim, v)) + lim) / (2 * lim) * (W - 16);
  const dots = peers.map((x, i) => `<circle cx="${X(-vsOf(x)).toFixed(1)}" cy="${(14 + (i * 7) % 35).toFixed(1)}" r="3" fill="#69717d" opacity=".75"/>`).join("");
  const cheaper = peers.filter(x => -vsOf(x) > -v0).length;
  return `<h3>${L("Against similar ads", "Comparado com anúncios parecidos")}</h3>
    <svg class="viz" viewBox="0 0 ${W} ${H}" role="img" aria-label="${L("This ad against similar ones", "Este anúncio comparado com parecidos")}">
      <line x1="${X(0)}" x2="${X(0)}" y1="6" y2="52" stroke="var(--text)" stroke-width="1.5" opacity=".6"/>${dots}
      <circle cx="${X(-v0).toFixed(1)}" cy="31" r="7" fill="${DEAL_COL[dealOf(v0)]}" stroke="var(--text)" stroke-width="2"/>
      <text x="8" y="${H - 4}">−30%</text><text x="${X(0)}" y="${H - 4}" text-anchor="middle">${L("fair", "justo")}</text><text x="${W - 8}" y="${H - 4}" text-anchor="end">+30%</text></svg>
    <p class="fine">${L(`Cheaper than ${Math.round(cheaper / peers.length * 100)}% of ${peers.length} similar ads (${esc(c.name)} ${c.year - 1}–${c.year + 1}), comparing each with its own fair price.`,
                       `Mais barato que ${Math.round(cheaper / peers.length * 100)}% de ${peers.length} anúncios parecidos (${esc(c.name)} ${c.year - 1}–${c.year + 1}), comparando cada um com o seu preço justo.`)}</p>`;
}
function fairBreakdown(c) {
  const mk = mkOfCar(c);
  if (!DATA.market?.[mk]?.model || !c.year || !c.fair) return "";
  const tk = typicalKm(c.name, c.year) || c.km, km = c.km || tk, conv = c.body === "conv";
  const base = fairAt(mk, c.year, tk, null, conv), withKm = fairAt(mk, c.year, km, null, conv), withVer = fairAt(mk, c.year, km, verOf(c), conv);
  const lv = LOCAL && c._lf ? LOCAL.lv : 0, fin = withVer * Math.exp(lv);
  const d = v => `${v >= 0 ? "+" : "−"}${money(Math.abs(Math.round(v / 100) * 100))}`;
  const rows = [[L(`${esc(c.name)} ${c.year}${c.trans === "a" ? " automatic" : ""}, typical ${kmFmt(Math.round(tk / 1000) * 1000)}`, `${esc(c.name)} ${c.year}${c.trans === "a" ? " automático" : ""}, ${kmFmt(Math.round(tk / 1000) * 1000)} típicos`), money(Math.round(base / 100) * 100)],
    [L(`This car's km (${kmFmt(km)})`, `Km deste carro (${kmFmt(km)})`), d(withKm - base)],
    [verOf(c) ? L(`Version ${esc(verOf(c))}`, `Versão ${esc(verOf(c))}`) : L("Version not identified (average)", "Versão não identificada (média)"), d(withVer - withKm)]];
  if (lv) rows.push([L(`Region: near ${esc(LOC.active.name)}`, `Região: perto de ${esc(LOC.active.name)}`), d(fin - withVer)]);
  rows.push([`<b>${L("Fair price", "Preço justo")}</b>`, `<b>${money(Math.round(fin / 100) * 100)}</b>`]);
  return `<h3>${L("How the fair price is built", "Como o preço justo é calculado")}</h3>
    <dl class="kv breakdown">${rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("")}</dl>
    <p class="fine">${L("From every ad of this model: year, km and version, compared like with like.", "A partir de todos os anúncios deste modelo: ano, km e versão, comparando carros equivalentes.")}</p>`;
}

// ---------- phase 3: FIPE and budget ----------
const barTop = (x, y, w, h, r = 3) => {          // a bar with rounded top corners, anchored to its baseline
  r = Math.min(r, w / 2, h);
  return `M${x.toFixed(1)} ${(y + h).toFixed(1)}V${(y + r).toFixed(1)}Q${x.toFixed(1)} ${y.toFixed(1)} ${(x + r).toFixed(1)} ${y.toFixed(1)}`
    + `H${(x + w - r).toFixed(1)}Q${(x + w).toFixed(1)} ${y.toFixed(1)} ${(x + w).toFixed(1)} ${(y + r).toFixed(1)}V${(y + h).toFixed(1)}Z`;
};
// Asking prices against the FIPE table, Brazil's national reference price for each version and year
function fipeSection(cars) {
  const F = DATA.fipe;
  if (!F || !F.series) return "";
  const cs = cars.filter(c => c.fipe && c.price && !c.red.includes("Price hidden"));
  if (cs.length < 8) return "";
  const rel = c => c.price / c.fipe - 1, r = cs.map(rel), med = medv(r), q1 = qtl(r, .25), q3 = qtl(r, .75);
  const fmed = medv(cs.map(c => fairUsed(c) ? fairUsed(c) / c.fipe - 1 : null).filter(x => x != null));
  const lo = -.3, bw = .05, nb = 14, z = 6;                       // 5% bins from -30% to +40%; the end bins hold the rest
  const bins = Array.from({length: nb}, () => []);
  cs.forEach(c => bins[Math.max(0, Math.min(nb - 1, Math.floor((rel(c) - lo) / bw + 1e-9)))].push(c));
  let a = bins.findIndex(b => b.length), b = nb - 1 - bins.slice().reverse().findIndex(b => b.length);
  a = Math.min(a, z - 1); b = Math.max(b, z);
  ANA.fbins = bins.slice(a, b + 1).map((list, i) => ({list, from: lo + (a + i) * bw, first: a + i === 0, last: a + i === nb - 1}));
  const W = 340, PL = 4, PR = 4, base = 104, top = 26, n = b - a + 1, cw = (W - PL - PR) / n;
  const max = Math.max(...ANA.fbins.map(x => x.list.length));
  const x0 = lo + a * bw, x1 = lo + (b + 1) * bw, xOf = v => PL + (Math.max(x0, Math.min(x1, v)) - x0) / bw * cw;
  const bars = ANA.fbins.map((x, i) => {
    const h = x.list.length / max * (base - top);
    return `<g data-fbin="${i}"><rect x="${(PL + i * cw).toFixed(1)}" y="${top - 10}" width="${cw.toFixed(1)}" height="${base - top + 26}" fill="transparent"/>`
      + (x.list.length ? `<path d="${barTop(PL + i * cw + 1, base - h, cw - 2, h)}" fill="${VIZ.blue}" opacity=".85"/>` : "") + `</g>`;
  }).join("");
  const ticks = [];
  for (let v = Math.ceil(x0 * 10 - 1e-9) / 10; v <= x1 + 1e-9; v += .1) ticks.push(Math.round(v * 10) / 10);
  const tickTxt = ticks.map(v => { const x = xOf(v), an = x < 18 ? "start" : x > W - 18 ? "end" : "middle";
    return `<text x="${(an === "start" ? Math.max(x - 4, 0) : an === "end" ? Math.min(x + 4, W) : x).toFixed(1)}" y="${base + 16}" text-anchor="${an}">${v === 0 ? "0" : pctTxt(v)}</text>`; }).join("");
  const xf = xOf(0), xj = fmed != null ? xOf(fmed) : null, close = xj != null && Math.abs(xj - xf) < 44;
  const lab = (x, txt, side) => `<text x="${x.toFixed(1)}" y="12" text-anchor="${side}" class="vl">${txt}</text>`;
  const lines = `<line x1="${xf.toFixed(1)}" x2="${xf.toFixed(1)}" y1="16" y2="${base}" stroke="var(--text)" stroke-width="1.5" stroke-dasharray="3 3"/>`
    + lab(xf, "FIPE", close ? (xj >= xf ? "end" : "start") : "middle")
    + (xj != null ? `<line x1="${xj.toFixed(1)}" x2="${xj.toFixed(1)}" y1="16" y2="${base}" stroke="${VIZ.fair}" stroke-width="2"/>`
       + lab(xj, L("fair", "justo"), close ? (xj >= xf ? "start" : "end") : "middle") : "")
    + `<path d="M${xOf(med).toFixed(1)} ${base + 2} l-5 7 h10 z" fill="var(--text)"/>`;
  const svg = `<svg class="viz" id="fipeHist" viewBox="0 0 ${W} ${base + 22}" role="img" aria-label="${L("Asking prices against FIPE", "Preços pedidos em relação à FIPE")}">
    <line x1="${PL}" x2="${W - PR}" y1="${base}" y2="${base}" stroke="${VIZ.grid}"/>${bars}${lines}${tickTxt}</svg>`;
  const adv = fmed == null ? "" : fmed > .02
    ? L(`The fair price runs ${pctAbs(fmed)} above FIPE here: paying FIPE or less is a good price.`, `O preço justo fica ${pctAbs(fmed)} acima da FIPE: pagar a FIPE ou menos é um bom preço.`)
    : fmed < -.02 ? L(`The fair price runs ${pctAbs(fmed)} below FIPE here: treat FIPE as a ceiling, not a target.`, `O preço justo fica ${pctAbs(fmed)} abaixo da FIPE: use a FIPE como teto, não como alvo.`)
    : L("The fair price is close to FIPE.", "O preço justo está perto da FIPE.");
  // FIPE's own movement over the months we have, for the versions on sale
  const keys = [...new Set(cs.map(c => c.fipe_k))].filter(k => F.series[k]?.hist?.length >= 2);
  let trendTxt = "";
  if (keys.length) {
    const span = Math.min(...keys.map(k => F.series[k].hist.length));   // the months every version has
    const ch = medv(keys.map(k => { const h = F.series[k].hist.slice(-span); return h[h.length - 1][1] / h[0][1] - 1; }));
    const h0 = F.series[keys[0]].hist.slice(-span);
    trendTxt = L(`FIPE moved ${pctTxt(ch, 1)} from ${monShort(h0[0][0])} to ${monShort(h0[h0.length - 1][0])} (median of the versions on sale).`,
                 `A FIPE variou ${pctTxt(ch, 1)} de ${monShort(h0[0][0])} a ${monShort(h0[h0.length - 1][0])} (mediana das versões à venda).`);
  }
  // the most common year and version pairs: FIPE, fair price and what the ads ask
  const groups = {};
  cs.forEach(c => (groups[c.fipe_k] = groups[c.fipe_k] || []).push(c));
  const rows = Object.entries(groups).sort((p, q) => q[1].length - p[1].length).slice(0, 6).map(([k, g]) => {
    const [, ver, , year] = k.split("|");
    return {year: +year, ver, n: g.length, fipe: g[0].fipe, fair: medv(g.map(c => fairUsed(c)).filter(Boolean)), ask: medv(g.map(c => c.price))};
  }).sort((p, q) => p.year - q.year || p.ver.localeCompare(q.ver));
  const th = v => dec(v / 1000, 1);                // thousands, so four columns fit a phone
  const table = `<table class="otab"><caption>${L("In thousands of reais", "Em milhares de reais")}</caption><thead><tr><th>${L("Year, version", "Ano, versão")}</th><th>FIPE</th><th>${L("Fair", "Justo")}</th><th>${L("Asking", "Pedem")}</th></tr></thead><tbody>
    ${rows.map(x => `<tr><td>${x.year}${x.ver ? " " + esc(x.ver) : ""} <span class="m">(${x.n})</span></td><td>${th(x.fipe)}</td><td>${x.fair ? th(x.fair) : "–"}</td><td>${th(x.ask)}</td></tr>`).join("")}</tbody></table>`;
  return anaSection(L("Price against the FIPE table", "Preço x Tabela FIPE"),
    L(`${nf(cs.length)} ads matched to their FIPE version and year. The middle half asks between ${pctTxt(q1)} and ${pctTxt(q3)} of FIPE; ▲ the median, ${pctTxt(med)}.`,
      `${nf(cs.length)} anúncios ligados à versão e ao ano da FIPE. A metade central pede entre ${pctTxt(q1)} e ${pctTxt(q3)} da FIPE; ▲ a mediana, ${pctTxt(med)}.`),
    svg + `<div class="readout" id="fipeOut">${L("Tap a bar to see its best ads.", "Toque numa barra para ver os melhores anúncios dela.")}</div>`
    + `<p>${adv}${trendTxt ? " " + trendTxt : ""}</p>` + table
    + `<p class="fine">${L(`FIPE (${monShort(F.month)}): the national reference table, used in Brazil to negotiate and insure; it doesn't see each car's condition or region. Fair: this site's price for the same cars, at their km. In brackets: how many ads.`,
                           `FIPE (${monShort(F.month)}): a tabela nacional de referência, usada para negociar e para seguro; não vê o estado nem a região de cada carro. Justo: o preço deste site para os mesmos carros, com a km deles. Entre parênteses: quantos anúncios.`)}</p>`);
}
function fipeTap(i) {
  const x = ANA.fbins?.[i];
  if (!x) return;
  const range = x.first ? L(`${pctTxt(x.from + .05)} or less`, `${pctTxt(x.from + .05)} ou menos`) : x.last ? L(`${pctTxt(x.from)} or more`, `${pctTxt(x.from)} ou mais`)
    : `${x.from === 0 ? "0" : pctTxt(x.from)} ${L("to", "a")} ${pctTxt(x.from + .05)}`;
  const best = x.list.slice().sort((p, q) => (scoreOf(q) ?? 0) - (scoreOf(p) ?? 0)).slice(0, 3);
  $("#fipeOut").outerHTML = `<div id="fipeOut"><p class="fine">${L(`${x.list.length} ${x.list.length === 1 ? "ad" : "ads"} asking ${range} against FIPE`, `${x.list.length} ${x.list.length === 1 ? "anúncio pede" : "anúncios pedem"} ${range} em relação à FIPE`)}${best.length ? L("; the best:", "; os melhores:") : "."}</p>
    <ul class="rows">${best.map(c => carRow(c, `FIPE ${kShort(c.fipe)}, ${dealName(dealOf(vsOf(c)))}`)).join("")}</ul></div>`;
}

// What a budget buys: per version, the newest year whose fair price fits, and the best ads up to it
const budStep = () => COUNTRY === "BR" ? 5000 : 2500;
function budgetPicks(cars) {                     // three round amounts around the middle of the asking prices
  const ps = cars.map(c => c.price).filter(Boolean);
  if (ps.length < 5) return [];
  return [...new Set([.25, .5, .75].map(q => Math.max(budStep(), Math.round(qtl(ps, q) / budStep()) * budStep())))];
}
function parseBudget(s) {                        // "70 mil", "70k", "70.000", "R$ 70.000,00", "$45,000"
  const t = String(s || "").toLowerCase().trim();
  if (/\d\s*(k|mil)\b/.test(t)) {
    const f = parseFloat(t.replace(/[^\d,.]/g, "").replace(",", "."));
    return f ? Math.round(f * 1000) : 0;
  }
  let v = +t.replace(/[.,]\d{1,2}$/, "").replace(/\D/g, "");
  if (v && v < 1000) v *= 1000;
  return v || 0;
}
function budgetFit(name, B) {
  const mk = mkOf(name), m = DATA.market?.[mk]?.model;
  if (!m) return [];
  const cs = DATA.cars.filter(c => c.name === name && c.year), lv = LOCAL ? LOCAL.lv : 0;
  const conv = cs.filter(c => c.body === "conv").length > cs.length / 2;
  const V = (DATA.score.versions || {})[mk];
  return (V ? Object.keys(V) : [null]).map(v => {
    const mine = cs.filter(c => !v || verOf(c) === v);
    const at = [...new Set(mine.map(c => c.year))].sort((p, q) => p - q).map(y => {
      const km = typicalKm(name, y);
      return {y, km, F: fairAt(mk, y, km, v, conv, lv)};
    }).filter(x => x.F);
    const fit = at.filter(x => x.F <= B), best = fit.length ? fit[fit.length - 1] : null;
    const next = best ? at.find(x => x.y > best.y) : at[0];
    let more = null;                             // the next year up fits too with more km, where km moves the price
    if (next && m[1] < -.005) {
      const km2 = next.km + Math.log(B / next.F) / m[1] * 1e4;
      if (km2 > next.km * 1.05 && km2 <= Math.min(next.km * 1.7, 320000)) more = {y: next.y, km: km2};
    }
    return {v, best, more, from: at.length ? Math.min(...at.map(x => x.F)) : null, n: mine.length, adj: v ? V[v][0] : 0};
  }).filter(r => r.n >= 2 && r.from).sort((p, q) => p.adj - q.adj);
}
function budgetCard(cars, name) {
  const B = state.budget || 0, picks = budgetPicks(cars);
  if (!picks.length) return "";
  const kmR = v => kmFmt(Math.round(v / 5000) * 5000);
  let body = "";
  if (B) {
    const inB = cars.filter(c => c.price && c.price <= B && !c.red.includes("Price hidden"));
    const moreTxt = r => !r.more ? "" : r.best ? L(`; ${r.more.y} if it has over ${kmR(r.more.km)}`, `; ${r.more.y} se tiver mais de ${kmR(r.more.km)}`)
      : L(`; a ${r.more.y} fits with over ${kmR(r.more.km)}`, `; um ${r.more.y} cabe com mais de ${kmR(r.more.km)}`);
    let li;
    if (name) {
      const cap = (s, r) => r.v ? s : s.charAt(0).toUpperCase() + s.slice(1);
      li = budgetFit(name, B).map(r => `<li>${r.v ? `<b>${esc(r.v)}</b>: ` : ""}${cap(r.best
        ? L(`up to <b>${r.best.y}</b>, with ~${kmR(r.best.km)} (fair ~${kShort(r.best.F)})`, `até <b>${r.best.y}</b>, com ~${kmR(r.best.km)} (justo ~${kShort(r.best.F)})`)
        : L(`at typical km, from ${kShort(r.from)}`, `com km típica, a partir de ${kShort(r.from)}`), r)}${moreTxt(r)}.</li>`).join("");
    } else {
      li = DATA.names.filter(n => !effBrand() || n.brand === effBrand()).map(n => {
        const fit = budgetFit(n.name, B), ok = fit.filter(r => r.best).sort((p, q) => q.best.y - p.best.y || p.best.F - q.best.F);
        const g = inB.filter(c => c.name === n.name && ["great", "good"].includes(dealOf(vsOf(c)))).length;
        if (!fit.length) return "";
        const dot = `<span class="dot" style="--c:${n.color}"></span>${esc(n.name)}: `;
        if (!ok.length) return `<li>${dot}${L("from", "a partir de")} ${kShort(Math.min(...fit.map(r => r.from)))}</li>`;
        return `<li>${dot}${L("up to", "até")} <b>${ok[0].best.y}</b>${ok[0].v ? " " + esc(ok[0].v) : ""}${g ? L(`; ${g} good or great ${g === 1 ? "price" : "prices"}`, `; ${g} com preço bom ou ótimo`) : ""}</li>`;
      }).join("");
    }
    body += li ? `<h3>${L("What fits", "O que cabe")}</h3><ul class="facts-list${name ? "" : " plain"}">${li}</ul>` : "";
    const top = inB.filter(c => ["great", "good", "fair"].includes(dealOf(vsOf(c)))).sort((p, q) => (scoreOf(q) ?? 0) - (scoreOf(p) ?? 0)).slice(0, 4);
    body += top.length ? `<h3>${L(`Best ads up to ${kShort(B)}`, `Melhores anúncios até ${kShort(B)}`)}</h3>
        <ul class="rows">${top.map(c => carRow(c, `${name ? "" : esc(c.name) + ", "}${dealName(dealOf(vsOf(c)))}, ${L("score", "nota")} ${scoreTxt(scoreOf(c))}`)).join("")}</ul>
        <button class="linkbtn" type="button" data-budlist="${esc(name || "")}">${L(`See all ${nf(inB.length)} up to ${kShort(B)} in the list`, `Ver os ${nf(inB.length)} até ${kShort(B)} na lista`)}</button>`
      : `<p>${L("No ads at or under this amount right now.", "Nenhum anúncio até esse valor agora.")}</p>`;
    body += `<p class="fine">${L(`Fair prices at each year's typical km${LOCAL ? ` near ${esc(LOC.active.name)}` : ""}. Leave room for taxes, registration and the first maintenance.`,
                                 `Preços justos com a km típica de cada ano${LOCAL ? ` perto de ${esc(LOC.active.name)}` : ""}. Reserve dinheiro para transferência, documentação e as primeiras manutenções.`)}</p>`;
  }
  return `<section class="ana budget"><h2>${L("What your budget buys", "O que seu orçamento compra")}</h2>
    <p class="sub">${L("Pick or type an amount to see the years and versions that fit, and the best ads up to it.", "Escolha ou digite um valor para ver os anos e versões que cabem e os melhores anúncios até ele.")}</p>
    <form class="budget-in" data-budget><label for="budIn">${L("Up to", "Até")}</label>
      <input id="budIn" inputmode="numeric" enterkeyhint="go" autocomplete="off" placeholder="${esc(nf(picks[Math.floor(picks.length / 2)]))}" value="${B ? esc(nf(B)) : ""}">
      <button type="submit">${L("Show", "Ver")}</button></form>
    <div class="bud-picks">${picks.map(p => `<button type="button" data-bud="${p}" aria-pressed="${p === B}">${kShort(p)}</button>`).join("")}
      ${B ? `<button type="button" data-bud="0">${L("Clear", "Limpar")}</button>` : ""}</div>${body}</section>`;
}

function pricesView() {
  ANA = {};
  const near = LOC.active ? applyLoc(DATA.cars.slice()) : (LOCAL = null);
  const name = DATA.names.some(n => n.name === state.ana) ? state.ana : "";
  if (!name) return overview(near);
  const cars = DATA.cars.filter(c => c.name === name), mk = mkOf(name);
  const here = near ? near.filter(c => c.name === name) : null;
  const use = here || cars;
  const gear = AUTO ? L(" (automatic)", " (automático)") : "";
  const brT = here ? L(" (Brazil)", " (Brasil)") : "";
  return (here ? locCard(here.length, cars.length, name) : "") + guideCard(name, use, mk) + budgetCard(use, name) + kpis(use, here ? cars : null)
    + fipeSection(use)
    + anaSection(L("Price against km", "Preço por km") + gear, here ? L("Each dot is an ad: the ones here in colour, the rest of Brazil in grey. The line is the local fair price the score uses.",
        "Cada ponto é um anúncio: os daqui em cor, o resto do Brasil em cinza. A linha é o preço justo local que a nota usa.")
        : L("Each dot is an ad on sale. The line is the fair price the score uses.", "Cada ponto é um anúncio à venda. A linha é o preço justo que a nota usa."), scatter(cars, mk, here))
    + anaSection(L("Where the good prices are", "Onde estão os bons preços"), L("Median asking price against fair, by year and km.",
        "Preço pedido mediano em relação ao justo, por ano e km."), yearKmGrid(use))
    + anaSection(L("What moves the price", "O que muda o preço"), L("From all ads of this model, comparing like with like.",
        "A partir de todos os anúncios deste modelo, comparando carros equivalentes."), movers(cars, mk))
    + anaSection(L("Price by year", "Preço por ano"), L("Dot: median asking price. Bar: the middle half of the ads. In brackets: how many.",
        "Ponto: preço pedido mediano. Barra: a metade central dos anúncios. Entre parênteses: quantos."), byYear(cars, here, mk))
    + (versionLadder(mk, cars) ? anaSection(L("Versions", "Versões"), "", versionLadder(mk, cars)) : "")
    + anaSection(L("Time on sale", "Tempo à venda"), L("Ads by days since they went up.", "Anúncios por dias desde a publicação."), timeListed(use, here ? cars : null))
    + anaSection(L("Price changes", "Mudanças de preço"), "", priceCuts(use))
    + soldTrend(mk)
    + anaSection(L("Market week by week", "Mercado semana a semana") + brT, "", trend(mk))
    + anaSection(L("Ads that left", "Anúncios que saíram") + brT, L("Ads that disappeared from the sites, often because they sold.",
        "Anúncios que sumiram dos sites, muitas vezes porque foram vendidos."), leftMarket(cars, mk))
    + byState(cars, name) + bestDeals(use, name);
}
function scatTap(e) {
  const svg = $("#scat");
  if (!svg || !ANA.scatter) return;
  const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
  const p = pt.matrixTransform(svg.getScreenCTM().inverse());
  let best = null, bd = 24 * 24;
  for (const s of ANA.scatter) { const d = (s.x - p.x) ** 2 + (s.y - p.y) ** 2; if (d < bd) { bd = d; best = s; } }
  const sel = $("#scatSel");
  if (!best) { sel.setAttribute("visibility", "hidden"); return; }
  const c = DATA.cars.find(x => x.id === best.id);
  sel.setAttribute("cx", best.x); sel.setAttribute("cy", best.y); sel.setAttribute("visibility", "visible");
  const loc = LOC.active && c._dist != null ? ` (${c._dist < 1 ? L("in town", "na cidade") : Math.round(c._dist) + " km"})` : "";
  $("#scatOut").innerHTML = `<span><b>${money(c.price)}</b> ${c.year ?? ""}, ${kmFmt(c.km)}<br><span class="m">${esc(dealTxt(best.front ? vsOf(c) : c.vs_fair))}${c.place ? ", " + esc(c.place) + loc : ""}</span></span>
    <button type="button" data-car="${esc(c.id)}">${L("Details", "Detalhes")}</button>`;
}
function paintTabs() {
  const pr = state.tab === "prices", pk = state.tab === "picks";
  $("#tabList").setAttribute("aria-selected", !pr && !pk);
  $("#tabPrices").setAttribute("aria-selected", pr);
  $("#tabPicks").setAttribute("aria-selected", pk);
  document.querySelector(".top").classList.toggle("prices", pr);
  document.querySelector(".top").classList.toggle("picks", pk);
}

// ---------- ads from other sites: check one, keep it, share it with a group ----------
// An ad shared from another app (Android share menu), pasted, or opened from the group gets the same fair price,
// verdict and score as the cars CarWatch reads itself. Saved ads stay on this phone; group ads live in a Google sheet
// (apps-script/Code.gs) that everyone with the invite reads and, with the code, adds to.
const SITE_OF = [[/(^|\.)olx\.com\.br$/, "olx"], [/(^|\.)mercadoli[vb]re\.com(\.br)?$/, "mercadolivre"], [/(^|\.)webmotors\.com\.br$/, "webmotors"],
  [/(^|\.)icarros\.com\.br$/, "icarros"], [/(^|\.)(facebook\.com|fb\.com|fb\.me)$/, "marketplace"], [/(^|\.)kijiji\.ca$/, "kijiji"],
  [/(^|\.)autotrader\.ca$/, "autotrader"], [/(^|\.)carpages\.ca$/, "carpages"], [/(^|\.)napista\.com\.br$/, "napista"], [/(^|\.)mobiauto\.com\.br$/, "mobiauto"]];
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
const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || "null") ?? d; } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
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
const carById = id => DATA.cars.find(c => c.id === id) || SHARED_CACHE.cars.find(c => c.id === id);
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
      : L("Saved ads show in your list with a score, on this phone only. To share them with friends, set up a group: Menu > Group.",
          "Anúncios salvos aparecem na sua lista com nota, só neste aparelho. Para dividir com amigos, crie um grupo: Menu > Grupo.")}</p>`, L("Check an ad", "Avaliar anúncio"));
  if ($("#evShow")) $("#evShow").onclick = () => {      // the list of the ad's gearbox, filtered to its model
    const want = EV.gear === "a";
    Object.assign(state, {tab: "list", names: [EV.name], brand: brandOf(EV.name), ext: true});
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
  if ($("#gLeave")) $("#gLeave").onclick = () => { localStorage.removeItem("cw-group"); SHARED_VER++; render(); groupSheet(L("You left the group on this phone.", "Você saiu do grupo neste aparelho.")); };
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
      localStorage.removeItem("cw-group");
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
  if (out.invite || out.share) history.replaceState(null, "", location.pathname);
  return out;
})();
function handleIncoming() {
  if (INCOMING.invite) {
    const g = INCOMING.invite;
    INCOMING.invite = null;
    if (/^https:\/\/script\.google(usercontent)?\.com\//.test(g.url)) return joinGroup(g, m => groupSheet(m));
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

// ---------- events ----------
document.addEventListener("submit", e => {
  const f = e.target.closest("form[data-budget]");
  if (!f) return;
  e.preventDefault();
  state.budget = parseBudget(f.querySelector("input").value);
  f.querySelector("input").blur();
  save(); render();
});
document.addEventListener("click", e => {
  const t = e.target;
  if (t.closest("[data-close]") || t.id === "scrim") return closeSheet();
  const info = t.closest("[data-info]");
  if (info) { e.stopPropagation(); return detailSheet(carById(info.dataset.info)); }
  const gmb = t.closest("[data-gm]");
  if (gmb) return setAuto(gmb.dataset.gm === "a");
  if (t.closest("#scat")) return scatTap(e);
  const cellB = t.closest("[data-cell]");
  if (cellB) return gridTap(cellB.dataset.cell);
  const tile = t.closest("[data-tile]");
  if (tile) return tileTap(tile.dataset.tile);
  const sc = t.closest("[data-scatcol]");
  if (sc) { state.scatCol = sc.dataset.scatcol; return render(); }
  const fb = t.closest("[data-fbin]");
  if (fb) return fipeTap(+fb.dataset.fbin);
  const bud = t.closest("[data-bud]");
  if (bud) { state.budget = +bud.dataset.bud; save(); return render(); }
  const budList = t.closest("[data-budlist]");
  if (budList) {
    const bb = !budList.dataset.budlist && effBrand();     // the Prices brand overview: that brand on the list
    Object.assign(state, {tab: "list", names: budList.dataset.budlist ? [budList.dataset.budlist] : [], brands: bb ? [bb] : [],
                          maxPrice: state.budget, sort: "score", dir: "desc"});
    window.scrollTo({top: 0}); return render();
  }
  const chk = t.closest("[data-checklist]");
  if (chk) return checklistSheet(chk.dataset.checklist);
  if (t.closest("[data-alerts]")) return alertsSheet();
  if (t.closest("[data-visit]")) return visitSheet();
  if (t.closest("[data-visit-x]")) { lsSet(visitKey(), DATA.updated.slice(0, 10)); return render(); }
  const cp = t.closest("[data-copy]");
  if (cp) { navigator.clipboard?.writeText(cp.dataset.copy).then(() => { cp.textContent = L("Copied", "Copiado"); }).catch(() => {}); return; }
  const carB = t.closest("[data-car]");
  if (carB) return detailSheet(DATA.cars.find(c => c.id === carB.dataset.car));
  const anaRow = t.closest("[data-ana]");
  if (anaRow) { state.ana = anaRow.dataset.ana; window.scrollTo({top: 0}); return render(); }
  const widen = t.closest(".ana [data-radius]");
  if (widen) { LOC.radius = +widen.dataset.radius; saveLoc(); return render(); }
  const goList = t.closest("[data-golist]");
  if (goList) {
    Object.assign(state, {tab: "list", names: [goList.dataset.golist], brands: [], sort: "score", dir: "desc"});
    window.scrollTo({top: 0}); return render();
  }
  if (t.closest("[data-pick]")) return pickerSheet();
  const bchip = t.closest(".chip[data-pbrand]");
  if (bchip) {                                   // a whole brand picked: tap to take it off
    if (state.tab === "prices") state.brand = "";
    else state.brands = state.brands.filter(b => b !== bchip.dataset.pbrand);
    window.scrollTo({top: 0}); return render();
  }
  const pcat = t.closest("[data-pcat]");
  if (pcat) { const k = pcat.dataset.pcat; PICK_OPEN.has(k) ? PICK_OPEN.delete(k) : PICK_OPEN.add(k); return render(); }
  const gcard = t.closest("[data-gmodel]");
  if (gcard) {                                   // a garage card: its starred generations on the list, or the busiest one on Prices
    const m = modelsHere().get(gcard.dataset.gmodel), mine = m ? garageGens(m).filter(x => x.s) : [];
    if (!mine.length) return;
    if (state.tab === "prices") {
      const g = mine.slice().sort((a, b) => b.s.n - a.s.n)[0];
      state.ana = mine.some(x => x.name === state.ana) ? "" : g.name; state.brand = state.ana ? m.brand : "";
    } else {
      const on = mine.every(x => isSel(x.name));
      for (const x of mine) if (isSel(x.name) === on) pkToggle(x.name);
    }
    window.scrollTo({top: 0}); return render();
  }
  const mchip = t.closest(".chip[data-pmodelchip]");
  if (mchip) { const m = modelsHere().get(mchip.dataset.pmodelchip); if (m) modelToggle(m); return render(); }
  if (t.closest("#chipClear")) { state.names = []; state.brands = []; window.scrollTo({top: 0}); return render(); }
  const chip = t.closest(".chip[data-name]");
  if (chip && state.tab === "prices") {          // one car at a time; tap it again for the overview
    const n = chip.dataset.name;
    state.ana = state.ana === n ? "" : n;
    state.brand = state.ana ? brandOf(state.ana) : "";
    window.scrollTo({top: 0}); return render();
  }
  if (chip) { pkToggle(chip.dataset.name); return render(); }
  if (t.id === "clearAll") { Object.assign(state, DEFAULT_STATE); return render(); }
  if (t.closest("#othersBtn")) return linksSheet();
  if (t.closest("#evalBtn")) return evalSheet();
  if (t.closest("#extBtn")) { state.ext = !state.ext; window.scrollTo({top: 0}); return render(); }
  if (t.closest("#locEdit") || t.closest("#locEdit2") || t.closest("#locPin")) return locSheet();
  const lb = t.closest("[data-loc]");
  if (lb) {
    const name = lb.dataset.loc;
    const f = LOC.favs.find(x => x.name === name);
    LOC.active = !name || (LOC.active && LOC.active.name === name && f) ? null : (f || LOC.active);
    if (!LOC.active && state.sort === "near") state.sort = "score";
    saveLoc(); window.scrollTo({top: 0}); return render();
  }
  const nav = t.closest(".gnav");
  if (nav) {                                     // mouse: step through the photos without opening the ad
    const g = nav.parentElement.querySelector(".gal");
    if (g) g.scrollBy({left: (nav.classList.contains("prev") ? -1 : 1) * g.clientWidth, behavior: "smooth"});
    return;
  }
  const cardEl = t.closest(".card");
  if (cardEl) { const c = carById(cardEl.dataset.id); if (c && c.url) window.open(c.url, "_blank", "noopener"); else if (c) detailSheet(c); }
});
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && !$("#layer").hidden) closeSheet();
  if (e.key === "Enter" && e.target.classList?.contains("card")) e.target.click();
});
// Mobiauto refuses visitors from some countries (Canada, 22 Dec 2026), its photos included. While no Mobiauto photo
// has loaded on this phone, a Mobiauto card with no photo says why, instead of just "No photo".
let MOBI_SEEN = false;
const MOBI_BLOCKED = () => L("Mobiauto blocks access from some countries (Canada among them): use a VPN to see its photos",
  "A Mobiauto bloqueia o acesso de alguns países (como o Canadá): use VPN para ver as fotos");
document.addEventListener("load", e => {
  if (!MOBI_SEEN && e.target instanceof HTMLImageElement && e.target.naturalWidth && /mobiauto\.com\.br/.test(e.target.src)) MOBI_SEEN = true;
}, true);
document.addEventListener("error", e => {          // photo fallback: second address, then "No photo"
  const img = e.target;
  if (img instanceof HTMLImageElement && img.classList.contains("mph")) return img.remove();   // garage and picker photos
  if (!(img instanceof HTMLImageElement) || !img.classList.contains("pic")) return;
  if (img.dataset.alt) { const a = img.dataset.alt; img.dataset.alt = ""; img.src = a; return; }
  const card = img.closest(".card");              // before the photo leaves the card: afterwards it has no card
  const g = img.parentElement;
  img.remove();
  if (g?.classList.contains("gal") && g.querySelector("img")) { galMoved(g); return; }   // the gallery's next photo leads
  const ph = card?.querySelector(".nophoto");    // no photo left at all: say so, without a counter or arrows
  if (ph && /^mobiauto:/.test(card.dataset.id || "") && !MOBI_SEEN) ph.textContent = MOBI_BLOCKED();
  if (ph) ph.hidden = false;
  card?.querySelector(".pcount")?.remove();
  card?.querySelectorAll(".gnav").forEach(b => b.remove());
}, true);
$("#sortScore").onclick = () => { if (state.sort !== "score") { state.sort = "score"; state.dir = "desc"; } render(); };
$("#sortPrice").onclick = () => { if (state.sort !== "price") { state.sort = "price"; state.dir = "asc"; } render(); };
$("#dirBtn").onclick = () => { state.dir = state.dir === "asc" ? "desc" : "asc"; render(); };
$("#filtersBtn").onclick = () => filterSheet();
$("#menuBtn").onclick = () => menuSheet();
$("#flagBtn").onclick = () => confirmCountry();
$("#tabList").onclick = () => { if (state.tab !== "list") { state.tab = "list"; window.scrollTo({top: 0}); render(); } };
$("#tabPicks").onclick = () => { if (state.tab !== "picks") { state.tab = "picks"; window.scrollTo({top: 0}); render(); } };
$("#tabPrices").onclick = () => {
  if (state.tab === "prices") return;
  state.tab = "prices";
  const one = effNames();
  const bs = selBrands();
  if (one.length === 1 && !bs.length) state.ana = one[0];      // coming from the list with one model picked: open that model
  else if (!one.length && bs.length === 1) { state.ana = ""; state.brand = bs[0]; }   // one brand picked: its overview
  window.scrollTo({top: 0}); render();
};

function boot() {
  const want = COUNTRY;
  DATA = MAN_DATA = AUTO_DATA = null;
  AUTO = false;
  document.querySelector(".top").classList.remove("auto-on");
  $("#meta").textContent = L("Loading…", "Carregando…");
  $("#chips").innerHTML = "";
  $("#list").innerHTML = "";
  fetch(CUR().file + "?" + Date.now(), {cache: "no-store"})
    .then(r => { if (!r.ok) throw new Error(r.status === 404 ? "not built yet" : r.status); return r.json(); })
    .then(d => {
      if (want !== COUNTRY) return;                  // switched again while loading
      DATA = MAN_DATA = d;
      state.names = state.names.filter(n => d.names.some(x => x.name === n));
      $("#meta").textContent = `${nf(d.cars.length)} ${L("cars", "carros")}, ${ago(d.updated)}`;
      SHARED_VER++;
      render();
      loadMorePhotos();
      handleIncoming();
      loadFeed();
    })
    .catch(err => {
      if (want !== COUNTRY) return;
      $("#meta").textContent = "";
      $("#list").innerHTML = err.message === "not built yet"
        ? `<div class="empty">${L(`The ${esc(CUR().name)} list appears after the next daily update. Tap the flag to go back.`,
                                   "A lista do Brasil aparece depois da próxima atualização diária. Toque na bandeira para voltar.")}</div>`
        : `<div class="empty">${L(`The car list could not be loaded (${esc(err.message)}). Check your connection and pull down to refresh.`,
                                  `Não foi possível carregar a lista de carros (${esc(err.message)}). Confira sua conexão e puxe para baixo para recarregar.`)}</div>`;
    });
}
paintFlag();
boot();
