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
// The public version (tools/build_public.py marks its pages) keeps its own things on the phone, apart from the owner's
// version, which lives at the same address.
const PUBLIC = document.documentElement.dataset.app === "public";
const PRE = PUBLIC ? "pub-" : "";
const lsText = k => { try { return localStorage.getItem(PRE + k); } catch (e) { return null; } };
const lsPut = (k, text) => { try { text == null ? localStorage.removeItem(PRE + k) : localStorage.setItem(PRE + k, text); } catch (e) {} };
const lsGet = (k, d) => { try { return JSON.parse(lsText(k) || "null") ?? d; } catch (e) { return d; } };
const lsSet = (k, v) => lsPut(k, JSON.stringify(v));
// First visit: nothing of ours stored yet. The country is guessed from the phone's clock and language, then asked.
const FIRST = (() => { try { return !Object.keys(localStorage).some(k => k.startsWith(PRE + "cw-")); } catch (e) { return false; } })();
const BR_ZONES = /^(Brazil\/|America\/(Sao_Paulo|Fortaleza|Recife|Bahia|Belem|Manaus|Cuiaba|Campo_Grande|Maceio|Araguaina|Santarem|Porto_Velho|Boa_Vista|Rio_Branco|Eirunepe|Noronha))/;
const guessCountry = () => PUBLIC || BR_ZONES.test(Intl.DateTimeFormat().resolvedOptions().timeZone || "") || /^pt/i.test(navigator.language || "") ? "BR" : "CA";
let COUNTRY = (c => COUNTRIES[c] ? c : FIRST || PUBLIC ? guessCountry() : "CA")(lsText("cw-country"));
if (FIRST) { lsSet("cw-new", 1); lsSet("cw-loc-BR", {favs: [], active: null, radius: 100}); lsPut("cw-country", COUNTRY); }
const isOwner = () => !PUBLIC && lsGet("cw-owner", 0) === 1;
const CUR = () => COUNTRIES[COUNTRY];
const PT = () => COUNTRY === "BR";                    // the Brazil store is in Brazilian Portuguese
const L = (en, pt) => PT() ? pt : en;
const dec = (v, n = 1) => v.toLocaleString(CUR().locale, {minimumFractionDigits: n, maximumFractionDigits: n});
const FLAG_PT = {
  "Rebuilt title": "Recuperado de sinistro", "Salvage title": "Perda total", "Accident mentioned": "Leilão ou sinistro",
  "Sold as-is": "Repasse ou no estado", "Needs work": "Precisa de reparo", "Modified": "Modificado", "Price hidden": "Preço oculto", "Mileage looks wrong": "Km suspeita",
  "Rod bearings done": "Bronzinas trocadas", "Subframe reinforced": "Subchassi reforçado", "VANOS/timing done": "VANOS/corrente feitos",
  "Clutch done": "Embreagem trocada", "Service records": "Revisões comprovadas", "No accidents stated": "Sem batida ou leilão",
  "One owner": "Único dono", "Winter stored": "Guardado no inverno", "Gearbox serviced": "Câmbio revisado",
  "Gearbox problem": "Problema no câmbio", "Clutch slipping": "Embreagem patinando", "Engine trouble": "Problema no motor", "Rust": "Ferrugem",
  "Failed inspection": "Laudo reprovado", "Theft record": "Passagem por roubo ou furto", "Gas conversion": "Kit gás (GNV)", "Needs a trade-in": "Só com troca",
  "Down payment not in price": "Preço sem a entrada", "Old ad": "Anúncio antigo", "Safety extra": "Certificado à parte", "Odometer in miles": "Hodômetro em milhas", "Version unconfirmed": "Confirmar versão", "Goes to auction": "Vai a leilão",
  "Inspection approved": "Laudo aprovado", "Safety included": "Certificado incluso", "Collector plate": "Placa preta", "No rust stated": "Sem ferrugem",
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
    const s = lsGet("cw-loc-" + COUNTRY, null);
    if (s && Array.isArray(s.favs)) return {favs: s.favs, active: s.active || null, radius: RADII.includes(s.radius) ? s.radius : 100};
  } catch (e) {}
  return {favs: (LOC_DEFAULTS[COUNTRY] || []).map(f => ({...f})), active: null, radius: 100};
}
function saveLoc() { lsSet("cw-loc-" + COUNTRY, LOC); }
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
// Each kind of car has its own levels (24 Dec 2026: a commuter Civic asks 16% less in Quebec, an enthusiast car 4%).
const dailyFams = () => DATA._daily ??= new Set((DATA.names_all || DATA.names).filter(n => n.daily).map(n => n.family));
const kindOf = fam => dailyFams().has(String(fam || "").split("|")[0]) ? "daily" : "fun";
const areasOf = kind => { const A = DATA?.areas; return !A ? null : A.uf ? A : A[kind] || null; };      // A.uf: a list saved before the two kinds
function areaLevel(town, radius, kind = "fun") {
  const A = areasOf(kind);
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
let LOCAL = null;                              // {fun: {lv, n, uf, few}, daily: ...} while a town is selected and the data has levels
function setLocal() {
  const [fun, daily] = LOC.active ? ["fun", "daily"].map(k => areaLevel(LOC.active, LOC.radius, k)) : [];
  LOCAL = fun || daily ? {fun, daily} : null;
}
const localLv = fam => LOCAL?.[kindOf(fam)]?.lv || 0;
const KIND_TXT = {fun: () => L("enthusiast cars", "esportivos e clássicos"), daily: () => L("commuters", "carros do dia a dia")};
const basisTxt = a => `${L("based on", "base")}: ${nf(a.n)} ${L(a.n === 1 ? "car" : "cars", a.n === 1 ? "carro" : "carros")}${a.few ? L(` + the ${a.uf} average`, ` + média de ${a.uf}`) : ""}`;
function localTxt(cars) {                      // "4% below the national average (based on: 120 cars)", for each kind of car in view
  const ks = ["fun", "daily"].filter(k => LOCAL[k] && cars.some(c => kindOf(c.family) === k));
  return ks.map(k => `${ks.length > 1 ? KIND_TXT[k]() + " " : ""}${levelTxt(LOCAL[k].lv)} (${basisTxt(LOCAL[k])})`).join("; ");
}
const vsOf = c => LOCAL && c._lvs != null ? c._lvs : c.vs_fair;
const scoreOf = c => LOCAL && c._ls != null ? c._ls : c.score;
const money = n => n == null ? "" : CUR().sym + Math.round(n).toLocaleString(CUR().locale);
const kmFmt = n => n == null ? L("km n/a", "km n/d") : (n >= 1000 ? Math.round(n / 1000) + L("k km", " mil km") : n + " km");
const placeTxt = p => p && p === p.toUpperCase() && /[A-Z]{4}/.test(p) ? p.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()) : p || "";   // SAINT-HUBERT
const kmFull = n => n.toLocaleString(CUR().locale) + " km";
const SITES = {
  autotrader: {label: "Autotrader", domain: "autotrader.ca"},
  kijiji: {label: "Kijiji", domain: "kijiji.ca"},
  carpages: {label: "CarPages", domain: "carpages.ca"},
  napista: {label: "NaPista", domain: "napista.com.br"},
  mobiauto: {label: "Mobiauto", domain: "mobiauto.com.br"},
  chavesnamao: {label: "Chaves na Mão", domain: "chavesnamao.com.br"},
  socarrao: {label: "SóCarrão", domain: "socarrao.com.br"},
  usadosbr: {label: "UsadosBR", domain: "usadosbr.com"},
  craigslist: {label: "Craigslist", domain: "craigslist.org"},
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
const HARD = () => PT() ? ["Accident mentioned", "Failed inspection", "Theft record", "Engine trouble", "Down payment not in price"]     // the serious flags in each market
  : ["Rebuilt title", "Salvage title", "Engine trouble", "Theft record", "Goes to auction"];
const DEFAULT_STATE = {sort: "score", dir: "desc", names: [], gear: ["m", "c", "u"], bodies: [], maxPrice: 0,
                       maxKm: 0, yearFrom: 0, yearTo: 0, hideHard: false, hideRed: false, hideHigh: false, hideSus: false,
                       tab: "list", ana: "", budget: 0, brand: "", brands: [], daily: false};
let DATA = null, state = load();

function stateKey() { return COUNTRY === "CA" ? "cw-state" : "cw-state-" + COUNTRY; }   // filters kept per country
function load() {
  try {
    const s = lsGet(stateKey(), {});
    if (!("brands" in s) && s.brand && s.tab !== "prices") s.brands = [s.brand];   // the old single brand chip
    return Object.assign({}, DEFAULT_STATE, s);
  }
  catch (e) { return Object.assign({}, DEFAULT_STATE); }
}
function save() { lsSet(stateKey(), state); }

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
function yearShade(y) {
  const ys = DATA.cars.map(c => c.year).filter(Boolean);
  const lo = Math.min(...ys), hi = Math.max(...ys), t = hi > lo ? (y - lo) / (hi - lo) : .5;
  return `background:hsl(215 12% ${20 + t * 26}%);color:${t > .55 ? "#0f1318" : "#e9edf2"}`;
}
const lateFind = c => !!c.listed && !!c.first_seen && (asDate(c.first_seen) - asDate(c.listed)) / DAY > 7;   // up long before CarWatch found it
const upSince = c => lateFind(c) ? c.listed : c.first_seen || "";
function isNew(c) {
  if (!c.first_seen || c.first_seen <= DATA.baseline || lateFind(c)) return false;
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
  if (c.days == null || (c.days_src === "tracked" && c.days < 1)) return "";
  const long = c.days >= 60;
  const tip = c.days_src === "site" ? L("Days since the car was first advertised", "Dias desde que o carro foi anunciado")
    : c.days_src === "about" ? L("About how long it has been advertised, from the ads around it", "Tempo aproximado de anúncio, pelos anúncios vizinhos")
                                    : L("Days since CarWatch first saw it", "Dias desde que o CarWatch o viu pela primeira vez");
  return `<span class="tag age${long ? " long" : ""}" title="${tip}">${c.days_src === "about" ? "~" : ""}${c.days}${c.days_src === "tracked" ? "+" : ""} ${L("days", c.days === 1 ? "dia" : "dias")}</span>`;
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
