"use strict";
// ---------- a whole page of results from another site ----------
// OLX, Webmotors, Mercado Livre and Marketplace turn robots away, not people: someone who opened a results page there
// copies it (Select all, Copy) or shares it from Chrome, and every car on it that CarWatch follows gets a fair price here.
// A copy carries the page's HTML: an ad is the largest piece of it whose links all lead to that one ad. Shared text has
// no links: the ads are told apart by the lines each one repeats (title, price, km, town), in the order the site uses.
// Android gives up on copies near 1 MB (a long Kijiji page), and shares any page: both ways have to work.
// Nothing read here leaves the phone.
const MAKES = /\b(acura|alfa romeo|aston martin|audi|bentley|bmw|buick|byd|cadillac|caoa|chery|chevrolet|chevy|chrysler|citroen|daewoo|daihatsu|datsun|dodge|ferrari|fiat|ford|genesis|gm|gmc|gurgel|gwm|haval|honda|hummer|hyundai|infiniti|isuzu|jac|jaguar|jeep|kia|lada|lamborghini|land rover|lexus|lifan|lincoln|lotus|maserati|mazda|mclaren|mercedes|mercury|mini|mitsubishi|nissan|oldsmobile|opel|peugeot|plymouth|polestar|pontiac|porsche|puma|ram|renault|rolls|saab|saturn|scion|smart|ssangyong|subaru|suzuki|tesla|toyota|triumph|troller|volkswagen|volvo|vw|willys)\b/;   // no "mg": also a state
const plainLine = s => plain(s).replace(/\s+/g, " ").trim();
function tidyLines(parts) {                      // no empty lines; "R$" and its number, or an odometer's digits and their "km", back together
  const out = [];
  let digit = false;
  for (const p of parts) {
    const t = String(p || "").replace(/[\s\u200b-\u200f\u2060\ufeff]+/g, " ").trim(), last = out[out.length - 1] || "", one = /^[\d.,]$/.test(t);
    if (!t) continue;
    if (/^(r|ca|c|us)?\$$/i.test(last) && /^\d/.test(t) || one && digit) out[out.length - 1] += t;
    else if (/^\d[\d.,]{2,}$/.test(last) && /^(mil )?kms?$/i.test(t)) out[out.length - 1] += " " + t;
    else out.push(t);
    digit = one;
  }
  return out;
}

// ---- amounts: the asking price, never the installment, the FIPE value or the price before the cut
const AMOUNT = /(?:r\$|ca\$|c\$|us\$|\$) ?(?:(\d{1,3}(?:[.,]\d)?) ?(?:mil|k)\b|(\d{1,3}(?:[.,]\d{3})+|\d{1,3}(?: \d{3})+|\d+)(?:[.,]\d{2}(?!\d))?)|(?:^|[^\d.,$])(\d{1,3}(?: \d{3})+|\d{3,}) ?\$(?! ?\d)/g;
const amounts = p => [...p.matchAll(AMOUNT)].map(m => m[1] ? Math.round(parseFloat(m[1].replace(",", ".")) * 1000) : +(m[2] || m[3]).replace(/\D/g, ""));
const NOT_ASKED = /\ba partir\b|\bstarting (at|from)\b|\d ?x\b|\bx de\b|parcel|\bmes\b|mensa|\bentrada\b|estimad|simul|financ|econom|\bsave|\boff\b|descont|\bfipe\b|\bfrete|month|week|\/ ?(mo|wk)\b|payment|\bdown\b|reduced|\bdrop|\babaixo|\bacima|below|above/;
const NAMES_IT = /^(valor |preco )?(estimado|medio|da fipe|fipe|tabela fipe)( de| em)?:?$|parcelas?( a partir)?( de)?:?$|^entrada( de| a partir de)?:?$|^(est\.?|estimated) ?(payment)?:?$|simul|financ/;   // a line that says what the number under it is
const NO_PRICE = /^(free|gratis|gratuit|swap ?\/ ?trade|please contact|(please )?(call|contact)( us)?( for)?( the)?( price)?|price on request|not priced|sob consulta|consulte( o)?( preco| valor)?|a combinar|sur demande|echange.*)$/;
const ROUND_IT = /\b(por|de|from|now|was|only|so|a vista|preco|price|cad|plus|taxes?|tax|lic|gst|hst|and|licen[cs]\w+|obo|negociavel|firm)\b/g;      // words that may stand next to a price
function askedIn(line, above = "") {             // a line that is a price: {price}; {price: null} for "Contact for price"; null: no price
  const p = plainLine(line);
  if (NO_PRICE.test(p)) return {price: null};
  const a = p.includes("$") ? amounts(p).filter(Boolean) : [];
  if (!a.length || NOT_ASKED.test(p) || NAMES_IT.test(plainLine(above)) || p.replace(AMOUNT, " ").replace(ROUND_IT, " ").replace(/[^a-z0-9]/g, "").length > 12) return null;
  const hi = Math.max(...a);
  return {price: Math.min(...a.filter(v => v >= hi / 2))};     // "de R$ 95.000 por R$ 89.900": the price now
}
function pricesIn(lines, isTitle = () => false) {   // -> [{at, end, price}], one per ad: the old price next to the new one is the same ad's
  const out = [];
  lines.forEach((l, i) => {
    const a = askedIn(l, lines[i - 1]), p = out[out.length - 1];
    if (!a) return;
    if (!p || i - p.end > 2 || isTitle(i) || i - p.end === 2 && isTitle(i - 1)) return out.push({at: i, end: i, price: a.price});
    const lo = Math.min(a.price || p.price, p.price || a.price), hi = Math.max(a.price, p.price);
    p.end = i; p.price = hi ? lo >= hi / 2 ? lo : hi : null;
  });
  return out;
}

// ---- the lines an ad repeats: title, km, town
const KM_LINE = /(?:^|[^\d.,])(\d{1,3}(?:[.,]\d{3})+|\d{1,3}(?: \d{3})+|\d{1,3}(?:[.,]\d)?(?= ?(?:mil|k)\b)|\d{1,6}) ?(mil|k)? ?(?:km|kms|quilometros|kilomet(?:er|re)s?)\b(?! ?\/)/;
const KM_AWAY = /\b(within|away|radius|raio|distancia|perto|de voce|from you|garantia|warranty|autonomia)\b/;
function kmIn(line) {
  const p = plainLine(line), m = !KM_AWAY.test(p) && p.match(KM_LINE), v = m && (m[2] ? parseFloat(m[1].replace(",", ".")) * 1000 : +m[1].replace(/\D/g, ""));
  return m && v < 1e6 ? Math.round(v) : null;
}
const REGIONS = {BR: {acre: "AC", alagoas: "AL", amapa: "AP", amazonas: "AM", bahia: "BA", ceara: "CE", "distrito federal": "DF", "espirito santo": "ES", goias: "GO", maranhao: "MA",
    "mato grosso": "MT", "mato grosso do sul": "MS", "minas gerais": "MG", para: "PA", paraiba: "PB", parana: "PR", pernambuco: "PE", piaui: "PI", "rio de janeiro": "RJ",
    "rio grande do norte": "RN", "rio grande do sul": "RS", rondonia: "RO", roraima: "RR", "santa catarina": "SC", "sao paulo": "SP", sergipe: "SE", tocantins: "TO"},
  CA: {alberta: "AB", "british columbia": "BC", manitoba: "MB", "new brunswick": "NB", "newfoundland and labrador": "NL", "nova scotia": "NS", ontario: "ON", "prince edward island": "PE",
    quebec: "QC", saskatchewan: "SK", yukon: "YT", "northwest territories": "NT", nunavut: "NU"}};
const townKey = s => plain(s).replace(/[^a-z0-9]+/g, " ").trim();
let TOWN_IX = {};                                // {of: the towns it was made from, by: a town's plain name -> its entries}
function townsNamed(name) {
  if (!TOWNS) return [];
  if (TOWN_IX.of !== TOWNS) {
    TOWN_IX = {of: TOWNS, by: new Map()};
    for (const t of TOWNS) TOWN_IX.by.set(townKey(t[0]), [...(TOWN_IX.by.get(townKey(t[0])) || []), t]);
  }
  return TOWN_IX.by.get(townKey(name)) || [];
}
// "Guarulhos (SP)", "Atibaia - São Paulo", "Toronto, ON"; OLX's "Sorocaba, Jardim Saira" when the state is known or a
// single town has that name. -> {name, geo} or null
function townIn(line, hint = "") {
  const m = line.length < 60 && line.match(/^(\p{L}[\p{L} .'’-]+?) ?(?:,|\(| - | – |\/) ?(\p{L}[\p{L} .'’-]*)\)?$/u);
  if (!m) return null;
  const all = REGIONS[COUNTRY], uf = all[townKey(m[2])] || Object.values(all).find(u => u === m[2].trim().toUpperCase()) || "";
  const known = townsNamed(m[1]), t = uf ? known.find(x => x[1] === uf) : known.find(x => x[1] === hint) || (known.length === 1 ? known[0] : null);
  return t ? {name: t[0] + ", " + t[1], geo: [t[2], t[3]]} : uf ? {name: placeTxt(m[1].trim()) + ", " + uf, geo: null} : null;
}
function namesCar(line) {                        // could be an ad's title: it has a make, or a car on the list
  if (line.length < 4 || line.length > 150) return false;
  const t = words1(line);
  return MAKES.test(t) || (RULES?.models || []).some(m => named(m, t));
}

// ---- one ad's lines -> what "Check an ad" knows about an ad
const CARD_AUTO = /\b(automatic[oa]?|automatique|automatizad[oa]|aut|auto|cvt|dct|pdk|smg|dkg|dsg|tiptronic|steptronic|selectshift|powershift|dualogic|easytronic|i ?motion|\w*tronic|semi[ -]?auto\w*)\b/;
const CARD_MANUAL = /\b(manual|manuelle?|mec|mecanic[oa]|stick( ?shift)?|[456][ -]?(speed|spd|sp|marchas|vitesses)|[56] ?mt)\b/;
const CARD_RED = [["Rebuilt title", /\brebuilt\b(?! (engine|motor|trans))|\bbranded\b|\breconstruit/], ["Salvage title", /\bsalvage\b|\bwrite ?-?off\b|\btotal loss\b/],
  ["Accident mentioned", /\bleil(ao|oes)\b|\bsinistr|\brecuperad[oa]\b|\bbatid[oa]\b|\bmonta\b/],
  ["Engine trouble", /\bblown (engine|motor|head)|\bneeds? (a )?(new )?(engine|motor)\b|\bnot running\b|\bdoes ?n.?t (run|start)|\bno[- ]start\b|\bmotor (batido|fundido|batendo|travado)|\bnao liga\b/],
  ["Down payment not in price", /\bentrada\b.{0,25}(\+|mais|parcel|\d ?x)|\bagio\b|\bassum\w+ (as )?(parcelas|divida|financiamento)|\btransf\w+ (a )?divida/],
  ["Sold as-is", /\bas[- ]is\b|\brepasse\b|\bno estado\b|\btel quel/], ["Needs work", /\bproject\b|\bneeds (work|tlc)\b|\bmechanic.?s special/]];
const CLEAN = /\b(sem|nunca|nao|no|never|not|sans) (?:\w+ ){0,2}?(leil\w+|sinistr\w+|acident\w+|accidents?|batid\w+|rebuilt|salvage|recuperad\w+)/g;
function carNamed(t, year, body, about = "") {   // the rules, then again with the make the title leaves out ("Civic Si 2008")
  const car = identify(t, "", year, body, about), w = words1(t);
  if (car || MAKES.test(w)) return car;
  const m = (RULES?.models || []).find(m => m.make && named(m, w));
  return m ? identify(m.make + " " + t, "", year, body, about) : null;
}
const urlPath = u => { try { return decodeURIComponent(new URL(u).pathname); } catch (e) { return ""; } };
const hostOf = u => { try { return new URL(u).hostname.replace(/^(www|m)\./, ""); } catch (e) { return ""; } };
const siteOf = host => (SITE_OF.find(([rx]) => rx.test(host)) || [null, host])[1];
function yearIn(line) {                          // "2014/2015": the model year; not a number of the km
  const p = plainLine(line).replace(KM_LINE, " "), two = p.match(/\b((?:19|20)\d\d) ?[\/-] ?((?:19|20)\d\d)\b/), top = new Date().getFullYear() + 1;
  if (two && two[2] - two[1] >= 0 && two[2] - two[1] <= 1) return +two[2];
  return (p.match(/\b(19[5-9]\d|20[0-3]\d)\b/g) || []).map(Number).find(y => y <= top) || null;
}
// title: the line the ad's title is on, when only the lines tell the ads apart: a car named elsewhere is another ad's.
// Model and version often sit on two lines ("HONDA CIVIC", "2.0 SI 16V GASOLINA"), so they are read together first.
function readCard(lines, {url = "", photo = "", hint = "", title = -1, about = ""} = {}) {       // about: the seller's text, on an ad's own page
  const host = hostOf(url), path = urlPath(url), slug = pathWords(host, path), top = pricesIn(lines).find(p => p.price);
  const isPrice = (l, i) => !!askedIn(l, lines[i - 1]) || l.includes("$") && l.length < 60, said = lines.filter((l, i) => !isPrice(l, i));
  const isFact = l => kmIn(l) != null || !!townIn(l);
  const heads = (title >= 0 ? [title] : lines.map((l, i) => namesCar(l) ? i : -1).filter(i => i >= 0).slice(0, 3)).map(i => {
    const next = lines[i + 1] || "", both = next && !isPrice(next, i + 1) && !isFact(next) ? lines[i] + " " + next : lines[i];
    return [both, lines[i]];
  });
  const block = [slug, heads[0]?.[0]].filter(Boolean).join(" "), year = [heads[0]?.[0] || "", ...said, path, slug].map(yearIn).find(Boolean) || null;
  const b = plain(block), body = /\b(conversivel|cabrio|cabriolet|convertible|roadster)\b/.test(b) ? "conv" : /\b(sedan|seda|4p|4 portas|4 ?dr)\b/.test(b) ? "sedan"
    : /\b(coupe|cupe|2p|2 portas|2 ?dr)\b/.test(b) ? "coupe" : /\b(wagon|touring|perua)\b/.test(b) ? "wagon" : /\b(hatch|hatchback|liftback|3p|5p|3 portas|5 portas)\b/.test(b) ? "hatch" : "";
  const car = [block, slug, ...heads.flat()].reduce((c, t) => c || t && t.length < 300 && carNamed(t, year, body, about) || null, null), name = car?.name || "";
  const words = plain([...said, slug].join(" | ")).replace(NOT_GEAR, " "), manual = CARD_MANUAL.test(b) || !CARD_AUTO.test(b) && CARD_MANUAL.test(words), auto = !manual && CARD_AUTO.test(words);
  const known = Object.keys((DATA.score.versions || {})[(car?.family || "") + (auto ? "|auto" : "")] || {}).sort((x, y) => y.length - x.length), trim = (car?.trim || "").toUpperCase();
  const version = known.includes(trim) ? trim : known.find(v => new RegExp("(^|[^a-z0-9])" + plain(v).replace(/[^a-z0-9]+/g, " ") + "([^a-z0-9]|$)").test(words1(block))) || "";
  const uf = (host.match(/^([a-z]{2})\.olx\.com\.br$/) || [])[1]?.toUpperCase() || hint, fresh = year >= new Date().getFullYear() - 1;
  const red = CARD_RED.filter(([, rx]) => rx.test(words.replace(CLEAN, " "))).map(([f]) => f), at = title >= 0 ? title : lines.findIndex(namesCar);
  return {url, site: host ? siteOf(host) : "", host, title: (lines[at] || said[0] || "").slice(0, 140), near: top && at >= 0 ? Math.abs(top.at - at) : 99, name, year, price: top?.price || null,
    km: said.map(kmIn).find(v => v != null && (v >= 300 || fresh)) ?? null, version, gear: manual ? "m" : auto ? "a" : "u",
    body: name ? [car.body, body].find(x => bodiesOf(name).includes(x)) || "" : "", town: said.map(l => townIn(l, uf)).find(Boolean) || null, ufHint: uf, photo, red, size: lines.length};
}

// ---- a copy: the ads by their links
const NOT_AD = /\/\/(ajuda|help|suporte|support|blog)\.|\/(article|artigo|perfil|profile|users?|seller|vendedor|lojas?|store|dealers?|o-|revendas?|ajuda|help|blog|noticias|news|revista|editorial)[\/-]/i;
function adKey(href) {                           // the ad's own address, or null for any other link
  const u = /^https?:/i.test(href || "") && cleanUrl(href);
  if (!u) return null;
  const x = new URL(u);
  if (/(^|\.)facebook\.com$/.test(x.hostname)) return /^\/marketplace\/item\/\d+/.test(x.pathname) ? u : null;
  return !NOT_AD.test(u) && /(^|\D)\d{6,}(\D|$)|[\da-f]{8}-[\da-f]{4}-|\/view\/d\//.test(x.pathname) ? u : null;
}
const linkOf = href => { const c = cleanUrl(href); return /facebook\.com\//.test(c) ? c : href.split(/[?#]/)[0]; };
function textLines(el) {
  const out = [], w = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (w.nextNode()) if (!w.currentNode.parentElement?.closest("script,style,noscript,template,svg,title")) out.push(...w.currentNode.nodeValue.split("\n"));
  return tidyLines(out);
}
const okPhoto = u => /^https:\/\//.test(u || "") && (/\/_fotos\/anunc/.test(u) || !/icon|logo|avatar|sprite|badge|\.svg|dealer-info|doubleclick|\/(sop|ads?)\/|[\/_-](map|bg|banner|placeholder|default)[_.-]/i.test(u));        // not a logo, a map or a tracker
// Where a page keeps a photo's address: in the picture, for later ("lazy"), in several sizes, or behind a box as its background
const PIC_AT = ["src", "data-src", "data-lazy-src", "data-lazy", "data-original"], SIZED = ["srcset", "data-srcset"];
function picOf(n) {                              // -> the address, the largest on offer, or ""
  const sizes = v => [...v.matchAll(/((?:https?:)?\/\/\S+?)(?:\s+([\d.]+)[wx])?\s*(?:,(?=\s|https?:|\/\/)|$)/g)].sort((a, b) => (b[2] || 0) - (a[2] || 0)).map(m => m[1]);
  const own = u => { const m = u.match(/\/_next\/image\?url=(https?[^&]+)/); return (m ? decodeURIComponent(m[1]) : u).replace(/^\/\//, "https://"); };      // a server that shrinks another's photo
  const box = (n.getAttribute("style") || "").match(/background[^;]*?url\(\s*["']?([^"')]+)/i);
  return [...PIC_AT.map(k => n.getAttribute(k) || ""), ...SIZED.flatMap(k => sizes(n.getAttribute(k) || "")), box ? box[1] : ""].map(own).find(okPhoto) || "";
}
function picsIn(el) {                            // [address] of every picture, in the page's order; not the small ones
  const small = n => [n.getAttribute("width"), n.getAttribute("height"), ...["width", "height"].map(k => ((n.getAttribute("style") || "").match(new RegExp("(?:^|[ ;])" + k + ": ?(\\d+)(?:\\.\\d+)?px")) || [])[1])].some(v => /^\d+$/.test(v || "") && +v < 60);
  return [...el.querySelectorAll("img, [style*='url(']")].filter(n => !small(n)).map(n => picOf(n) || [...(n.closest("picture")?.querySelectorAll("source") || [])].map(picOf).find(Boolean) || "").filter(Boolean);
}
const photoIn = el => picsIn(el)[0] || "";       // the ad's first picture
function adsByLink(doc) {                        // -> [{href, el: the ad's piece of the page, all: every piece it has}]
  const of = new Map(), links = new Map();       // of: element -> the one ad its links lead to; "" when there are several
  for (const a of doc.querySelectorAll("a[href]")) {
    const key = adKey(a.getAttribute("href"));
    if (!key) continue;
    links.set(key, [...(links.get(key) || []), a]);
    for (let e = a; e && of.get(e) !== ""; e = e.parentElement) of.set(e, [undefined, key].includes(of.get(e)) ? key : "");
  }
  return [...links].map(([key, as]) => {
    const all = [...new Set(as.map(a => { let e = a; while (e.parentElement && of.get(e.parentElement) === key) e = e.parentElement; return e; }))];
    return {href: as[0].getAttribute("href"), as, all, el: all.sort((x, y) => textLines(y).length - textLines(x).length)[0]};       // shown twice: the fuller one
  });
}
function loneAd(a) {                             // the only ad on a page: no neighbour tells where it ends, so the smallest piece with its price, and its km and town when they are near
  const top = a.ownerDocument.body, asks = l => pricesIn(l).some(p => p.price);
  let least = null, n = 0;
  for (let e = a; e && e !== top && e !== top.parentElement; e = e.parentElement) {
    const l = textLines(e);
    if (!asks(l)) continue;
    if (!least) { least = e; n = l.length; }
    if (l.length > n + 8) break;
    if (l.some(x => kmIn(x) != null) && l.some(x => townIn(x))) return e;
  }
  return least || (asks(textLines(top)) ? top : a);
}

// ---- shared text: the ads by the lines they repeat
// -> the two ways to cut them, as {order, worth, ads: [{from, to, title}]}. "HONDA CIVIC, 2009, São Paulo (SP), R$ 110.000"
// over and over (Webmotors) and "R$ 28.000, 2008 Honda Civic, São Paulo, SP" (Marketplace) differ only at the page's ends.
function splitAds(lines) {
  const T = lines.map(namesCar), P = pricesIn(lines, i => T[i]), n = P.length;
  if (!n) return [];
  const K = lines.map(l => kmIn(l) != null), L = lines.map(l => !!townIn(l) && !/\d/.test(l)), F = lines.map((l, i) => K[i] || L[i]);
  const agree = (i, j) => { const a = yearIn(lines[i]), b = yearIn(lines[j]); return !a || !b || a === b; };
  // The title above the price (OLX, Webmotors, Mercado Livre): an ad runs from the last title above its price to the next ad's
  const above = P.map((p, k) => {
    const lo = k ? P[k - 1].end + 1 : 0;
    let t = p.at;
    while (t >= lo && !T[t]) t--;
    while (t > lo && T[t - 1] && agree(t, t - 1)) t--;
    return t < lo ? -1 : t;
  });
  const gaps = P.map((p, k) => p.at - above[k]).filter((g, k) => above[k] >= 0).sort((a, b) => a - b), usual = gaps.length ? gaps[gaps.length >> 1] : 1;
  const cut = (from, title) => {                 // the last ad ends before the page's footer
    const ads = from.map((a, k) => ({from: a, to: k + 1 < n ? from[k + 1] : lines.length, title: title(k, a)})), len = n > 1 ? ads.slice(0, -1).map(a => a.to - a.from).sort((a, b) => a - b)[(n - 1) >> 1] : Math.max(P[0].end, ads[0].title) - ads[0].from + 5;
    ads[n - 1].to = Math.min(ads[n - 1].to, ads[n - 1].from + len + 4);
    return ads;
  };
  const titled = cut(P.map((p, k) => above[k] >= 0 ? above[k] : Math.max(k ? P[k - 1].end + 1 : 0, p.at - usual)), k => above[k]);
  const priced = cut(P.map(p => p.at), (k, a) => { const t = T.indexOf(true, a); return t < 0 || k + 1 < n && t >= P[k + 1].at ? -1 : t; });      // the price above the title (Marketplace)
  const worth = ads => {                         // an ad has one title, then its facts, and one of each
    const some = (l, a) => l.slice(a.from, a.to).filter(Boolean).length;
    return ads.reduce((s, a) => {
      const f = a.title < 0 ? -1 : F.indexOf(true, a.title), first = F.indexOf(true, a.from);
      return s + (a.title < 0 || a.title >= a.to ? 0 : f < 0 || f >= a.to ? 1 : first < a.title ? 0 : 2) - (some(K, a) > 1) - (some(L, a) > 1);
    }, 0) - Math.min(2, F.slice(Math.max(0, ads[0].from - 8), ads[0].from).filter(Boolean).length);          // facts left over above the first ad
  };
  return [{order: "title", worth: worth(titled), ads: titled}, {order: "price", worth: worth(priced), ads: priced}];
}
const PRICE_FIRST = ["marketplace", "kijiji"];
// Cut in the wrong place, every car gets its neighbour's price. Which of two cuts puts the prices closer to the fair ones,
// in standard errors: > 0 the first, < 0 the second, 0 when it can't tell (a page of one model, all asking about the same).
function betterFit(a, b) {
  const off = cards => new Map(cards.map(x => [x.line, x.name && x.year && x.price ? adToCar(recordOf(x), "page") : null]).filter(([, c]) => c?.fair)
    .map(([l, c]) => [l, Math.min(1.5, Math.abs(Math.log(c.price / c.fair)))]));
  const A = off(a), B = off(b), d = [...A].filter(([l]) => B.has(l)).map(([l, x]) => B.get(l) - x), n = d.length;
  if (n < 4) return 0;
  const m = d.reduce((s, x) => s + x, 0) / n, sd = Math.sqrt(d.reduce((s, x) => s + (x - m) ** 2, 0) / (n - 1)) || .01, t = m / sd * Math.sqrt(n);
  return Math.abs(t) < 2 ? 0 : Math.max(-6, Math.min(6, t));
}
function readLines(lines, site, hint, told) {    // the ads of a text, cut the way that fits best; told: the page's own address names the site, not just its words
  const ways = splitAds(lines).map(w => ({...w, cards: w.ads.filter(a => a.title >= 0).map(a => ({...readCard(lines.slice(a.from, a.to), {hint, title: a.title - a.from}), line: a.title}))}));
  if (ways.length > 1) {
    const fit = betterFit(ways[0].cards, ways[1].cards);
    ways[0].worth += Math.max(0, fit); ways[1].worth += Math.max(0, -fit);
    if (site) ways[PRICE_FIRST.includes(site) ? 1 : 0].worth += told ? 3 : 1;
  }
  const same = ways.length < 2 || ways[0].ads.every((a, i) => a.title === ways[1].ads[i].title), [best, other] = ways.sort((x, y) => y.worth - x.worth);
  return best ? {...best, sure: same || best.worth - other.worth >= (site || best.ads.length < 2 ? 1 : 3)} : {cards: [], sure: true};
}

// ---- the page
const SITE_WORDS = {olx: /\bolx\b/g, webmotors: /\bwebmotors\b/g, mercadolivre: /\bmercado ?li[vb]re\b/g, marketplace: /\bmarketplace\b/g, kijiji: /\bkijiji\b/g, autotrader: /\bauto ?trader\b/g,
  napista: /\bnapista\b/g, mobiauto: /\bmobiauto\b/g, icarros: /\bicarros\b/g, chavesnamao: /\bchaves na mao\b/g, carpages: /\bcarpages\b/g, craigslist: /\bcraigslist\b/g};
function siteIn(text) {                          // the site a text names most
  const t = plain(text), best = Object.entries(SITE_WORDS).map(([s, rx]) => [s, (t.match(rx) || []).length]).sort((a, b) => b[1] - a[1])[0];
  return best[1] ? best[0] : "";
}
const pageCountry = ({html = "", text = ""}) => { const t = html + text, br = (t.match(/r\$ ?\d|\.com\.br\//gi) || []).length, ca = (t.match(/ca\$|c\$|\.ca\/|[^r]\$ ?\d/gi) || []).length; return br + ca < 2 ? null : br > ca ? "BR" : "CA"; };
const manyAds = text => pricesIn(tidyLines(String(text || "").split("\n"))).length > 2;
function readPage({html = "", text = ""}) {      // -> {site, url, ads: every ad on it, followed or not}
  const ads = new Map(), add = a => { const id = a.url ? cleanUrl(a.url) : [a.title, a.year, a.km, a.price].join("|"); if ((a.name ? a.price || a.year : a.price && (a.year || a.km != null)) && !ads.has(id)) ads.set(id, a); };
  let url = (text.match(/https?:\/\/[^\s"]+/g) || []).pop()?.replace(/#.*$/, "") || "";
  const hint = (urlPath(url).match(/\/estado-([a-z]{2})(\/|$)/) || [])[1]?.toUpperCase() || "";
  const told = SITES[siteOf(hostOf(url))] ? siteOf(hostOf(url)) : "";
  let site = told, rest = tidyLines(text.replace(/https?:\/\/\S+/g, " ").split("\n"));
  if (html) {
    const doc = new DOMParser().parseFromString(html, "text/html"), found = adsByLink(doc);
    if (found.length === 1) { const el = loneAd(found[0].as[0]); Object.assign(found[0], {el, all: [el]}); }
    url ||= doc.querySelector("meta[name=cw-page]")?.content || "";
    for (const {href, el} of found) add(readCard(textLines(el), {url: linkOf(href), photo: photoIn(el), hint}));
    for (const {all} of found) for (const el of all) if (el !== doc.body && el !== doc.documentElement) el.remove();
    rest = found.some(f => f.el === doc.body) ? [] : textLines(doc.body);      // ads whose links don't say so, and the ad itself on a page about one car
    site = [...ads.values()][0]?.site || site;
  }
  site ||= siteIn(html ? rest.join(" ") : text);
  const {order, cards, sure} = readLines(rest, site, hint, !!told);
  for (const {line, ...a} of cards) if (!html || sure && a.name && a.near < 16 && (a.km || a.town)) add({...a, site});       // a footer names cars and prices, too
  return {site, url, ads: [...ads.values()], order, sure: sure || !!html};
}

// ---------- what a page is worth ----------
// Only the last page and the cars seen on pages are kept, on this phone: pasting the same search again tells what is new
// and what got cheaper.
let PAGE = null;                                 // {cc, site, url, at, others: ads of cars not followed, ads: the followed ones}
const pageKey = () => "cw-page-" + COUNTRY, seenKey = () => "cw-page-seen-" + COUNTRY;
const today = () => new Date().toISOString().slice(0, 10);
const pageCar = a => [a.site, a.name, a.year, a.km || "R" + a.price, a.town?.name || ""].join("|");      // the same car, with or without its link
function lastPage() {
  if (PAGE?.cc !== COUNTRY) PAGE = lsGet(pageKey(), null);
  return PAGE?.ads ? PAGE : null;
}
function keepPage(page, more) {                  // more: another page of the same search joins the ones before. -> did it bring anything?
  const seen = lsGet(seenKey(), {}) || {}, day = today(), before = new Set(Object.entries(seen).filter(([, s]) => s[0] < day).map(([k]) => k.split("|", 2).join("|")));
  const ads = page.ads.filter(a => a.name).map(a => {
    const k = pageCar(a), s = seen[k];
    if (a.price && a.year) seen[k] = [s?.[0] || day, s?.[1] || a.price, day];     // first day, first price, last day
    return {...a, id: hashId(a.url ? cleanUrl(a.url) : "page|" + k), fresh: before.has(a.site + "|" + a.name) && (!s || s[0] === day), was: s && a.price < s[1] ? s[1] : 0, since: s?.[0] || ""};
  });
  const old = more ? lastPage() : null, ids = new Set(ads.map(a => a.id)), added = !old || ads.some(a => !old.ads.some(x => x.id === a.id));
  PAGE = {cc: COUNTRY, site: page.site, url: page.url, at: new Date().toISOString(), others: (old?.others || 0) + (added ? page.ads.length - ads.length : 0),
          ads: [...ads, ...(old?.ads || []).filter(a => !ids.has(a.id))].slice(0, 400)};
  lsSet(pageKey(), PAGE);
  const news = newsTxt(takeNews(ads));            // the kept ones on this paste get today's price
  if (news) setTimeout(() => toast(news), 400);
  const cut = new Date(Date.now() - 120 * DAY).toISOString().slice(0, 10);
  lsSet(seenKey(), Object.fromEntries(Object.entries(seen).filter(([, s]) => s[2] >= cut).sort((a, b) => b[1][2].localeCompare(a[1][2])).slice(0, 2000)));
  return added;
}
// The same car, already on CarWatch from another site. Marketplace rounds the km, and sellers like round numbers: those
// need the same town and a closer price.
function twinOf(a) {
  if (!a.km) return null;
  const uf = p => String(p || "").split(", ").pop(), here = a.town?.name || "", exact = a.km % 1000 !== 0;
  return [MAN_DATA, AUTO_DATA].flatMap(d => d?.cars || []).find(c => c.name === a.name && c.year === a.year && c.km && Math.abs(c.km - a.km) <= (exact ? 50 : 500)
    && Math.abs(c.price / a.price - 1) < (exact ? .08 : .03) && (exact ? !here || uf(c.place) === uf(here) : townKey(c.place) === townKey(here))) || null;
}
// -> {rows: [{a, c}], best score first, auto, low, blank}: what can be judged, and how many can't and why
function judgeAds(ads) {
  const out = {rows: [], auto: 0, low: 0, blank: 0};
  for (const a of ads) {
    const fam = allNames().find(n => n.name === a.name)?.family;
    if (a.gear === "a" && !DATA.market?.[fam + "|auto"]) { out.auto++; continue; }
    const c = a.year && a.price ? adToCar(recordOf(a), "page") : null;
    if (!c) { out.blank++; continue; }
    if (c.fair && a.price < c.fair * .35) { out.low++; continue; }        // a part, a down payment, R$ 1 to be called
    out.rows.push({a, c: priceThere(c, a.town)});
  }
  out.rows.sort((x, y) => (y.c.score ?? -1) - (x.c.score ?? -1) || x.c.price - y.c.price);
  return out;
}
const openRow = a => { const c = listedCar(a.url); return c ? openCar(c.id) : evalSheet({...a, page: true}); };
function pageSheet() {
  const P = lastPage();
  if (!P) return evalSheet();
  const {rows, auto, low, blank} = judgeAds(P.ads), n = rows.length, total = P.ads.length + P.others, site = SITES[P.site]?.label || "", pics = rows.some(r => r.a.photo);
  const mine = mineAds(), kept = new Set(rows.filter(r => mine.some(k => sameAd(k, recordOf(r.a)))).map(r => r.a.id)), links = rows.every(r => r.a.url);
  const why = [P.others && L(`${nf(P.others)} ${P.others === 1 ? "is a car" : "are cars"} CarWatch doesn't follow`, `${nf(P.others)} ${P.others === 1 ? "é de carro" : "são de carros"} que o CarWatch não acompanha`),
    auto && L(`${auto} ${auto === 1 ? "is" : "are"} automatic`, `${auto} ${auto === 1 ? "é automático" : "são automáticos"}`),
    low && L(`${low} ${low === 1 ? "asks" : "ask"} far too little for a whole car (a part, a down payment, or a price just to get calls)`, `${low} ${low === 1 ? "pede" : "pedem"} pouco demais para um carro inteiro (peça, entrada ou preço só para chamar atenção)`),
    blank && L(`${blank} ${blank === 1 ? "has" : "have"} no year or price`, `${blank} ${blank === 1 ? "está" : "estão"} sem ano ou preço`)].filter(Boolean);
  const row = ({a, c}, i) => {
    const here = listedCar(a.url), twin = !here && twinOf(a);
    const notes = [a.fresh ? `<i>${L("New", "Novo")}</i>` : "", a.was ? `<span class="dn">▼ ${money(a.was - a.price)}</span>` : "", c.trans === "a" ? GB().a.label : c.trans === "u" ? L("Gearbox not stated", "Câmbio não informado") : "",
      ...c.red.map(f => flagTxt(f)), here ? L("Already in CarWatch", "Já está no CarWatch") : twin ? L(`Also on ${SITES[twin.source]?.label || "CarWatch"}`, `Também no ${SITES[twin.source]?.label || "CarWatch"}`) : ""].filter(Boolean);
    return `<li><button type="button" class="pkr" data-pg="${i}">${pics ? `<span class="pkr-ph">${a.photo ? `<img class="mph" src="${esc(a.photo)}" alt="" loading="lazy" decoding="async">` : ""}</span>` : ""}
        <span class="pkr-t"><b>${esc(`${c.year} ${c.name}`)}</b><span>${money(c.price)}, ${c.km_guess ? L("km n/a", "km n/d") : kmFmt(c.km)}${c.place ? `, ${esc(c.place)}` : ""}</span>
          <span class="pkr-w">${dealPill(c) || L("No fair price yet", "Sem preço justo ainda")}${notes.length ? " " + notes.join(", ") : ""}</span></span>
        <span class="pkr-s" style="color:${scoreColor(c.score)}">${scoreTxt(c.score)}</span></button>
      <button class="save" type="button" data-pgsave="${i}" aria-pressed="${kept.has(a.id)}" aria-label="${L("Add to CarWatch", "Adicionar ao CarWatch")}">${HEART}</button></li>`;
  };
  openSheet(`
    <h2>${n ? L(`${n} ${n === 1 ? "car" : "cars"} to compare`, `${n} ${n === 1 ? "carro" : "carros"} para comparar`) : L("No car to compare here", "Nenhum carro para comparar")}</h2>
    <p class="sub">${site ? site + ": " : ""}${L(`${nf(total)} ${total === 1 ? "ad" : "ads"} read.`, `${nf(total)} ${total === 1 ? "anúncio lido" : "anúncios lidos"}.`)} ${n
      ? L("Best scores first. Tap a car for what to offer, or the heart to add it to CarWatch.", "Melhores notas primeiro. Toque num carro para ver quanto oferecer, ou no coração para adicionar ao CarWatch.")
      : L("None of them is a car CarWatch can price.", "Nenhum é de um carro que o CarWatch consiga avaliar.")}</p>
    <ul class="pgl" id="pgList">${rows.map(row).join("")}</ul>
    ${why.length ? `<p class="fine">${L("Left out", "Ficaram de fora")}: ${why.join("; ")}.</p>` : ""}
    ${n && !links ? `<p class="fine">${L("Shared text carries no links: to open an ad, find it on the site's page by its price.", "O texto compartilhado vem sem links: para abrir um anúncio, ache-o pelo preço na página do site.")}</p>` : ""}
    <div class="sheet-actions"><button class="go" id="pgMore" type="button">${L("Paste another page", "Colar outra página")}</button></div>
    <p class="addmsg" id="evSaid" role="status"></p>
    <p class="fine">${L("Read on this phone only: nothing was sent anywhere.", "Lido só neste aparelho: nada foi enviado.")}</p>`, L("Results page", "Página de resultados"));
  $("#pgList").onclick = e => {
    const s = e.target.closest("[data-pgsave]"), r = e.target.closest("[data-pg]");
    if (s) keepAd(rows[+s.dataset.pgsave].a, s); else if (r) openRow(rows[+r.dataset.pg].a);
  };
  $("#pgMore").onclick = () => readClipboard().then(got => got ? takePaste(got, true) : evalSheet({}, true));
}
function keepAd(a, btn) {                        // the heart: in "my list" with a score, like an ad kept from Check an ad
  const rec = recordOf(a), on = !mineAds().some(k => sameAd(k, rec));
  if (on) { addKept(a); checkUp(); } else keepAll(mineAds().filter(k => !sameAd(k, rec)));
  btn.setAttribute("aria-pressed", on);
  toast(on ? L("Added: it's in your list with the others.", "Adicionado: está na sua lista com os outros.") : L("Removed from your list.", "Tirado da sua lista."));
  render();
}

// ---------- pasting ----------
async function readClipboard() {                 // {html, text}, or null when the browser won't say
  try {
    const out = {html: "", text: ""};
    for (const it of await navigator.clipboard.read({unsanitized: ["text/html"]})) for (const [k, t] of [["html", "text/html"], ["text", "text/plain"]])
      if (it.types.includes(t) && !out[k]) out[k] = await (await it.getType(t)).text();
    return out.html || out.text ? out : null;
  } catch (e) { return navigator.clipboard?.readText?.().then(text => text ? {text} : null).catch(() => null) ?? null; }
}
async function pasteNow() {                      // the top bar's Paste: straight to the cars once the browser may read what was copied; before that, how to
  if (!DATA) return;
  const may = await navigator.permissions?.query({name: "clipboard-read"}).then(p => p.state === "granted", () => false), got = may && await readClipboard();
  return got ? takePaste(got) : evalSheet({}, true);
}
async function takePaste(input, more = false) {  // one ad: its form, filled in; a page: every car on it
  const cc = pageCountry(input);
  if (cc && cc !== COUNTRY && (manyAds(input.text) || !!input.html && /<a /.test(input.html))) { INCOMING.page = input; closeSheet(); return switchCountry(); }
  const open = id => SHEET_OPEN && !!$(id), form = open("#evPaste") ? EV : {};             // a closed sheet leaves its fields behind: only an open form's count
  const say = t => { if (!open("#evSaid")) evalSheet({}, true); $("#evSaid").textContent = t; };
  if (open("#evSaid")) say(L("Reading…", "Lendo…"));
  await Promise.all([loadRules(), loadTowns(), loadWords()]);
  const mark = (input.html || "").match(/<meta name="cw-page"(?: data-v="(\d+)")?/);
  if (mark) lsSet("cw-mark", +mark[1] || 1);     // the bookmark is set up on this phone, and which one
  const one = readAd(input);
  if (one?.name && (one.price || one.url)) return takeAd(one);
  const page = readPage(input), priced = page.ads.filter(a => a.price), sizes = page.ads.map(a => a.size).sort((a, b) => a - b);
  const main = page.ads.some(a => !a.url && a.name && a.price && a.size > Math.max(25, sizes[sizes.length >> 1] * 2));        // one ad's own page, similar ads below it
  if (priced.length > 1 && !main) {
    if (!page.sure) return say(L("That looks like part of a page, and I can't tell which price goes with which car. Select all of it and try again.",
      "Isso parece só um pedaço da página, e não dá para saber qual preço é de qual carro. Selecione tudo e tente de novo."));
    if (more && !keepPage(page, more)) toast(L("That's the page you already pasted.", "É a página que você já colou."));
    else if (!more) keepPage(page);
    return pageSheet();
  }
  // One ad on it (a search with a single result): what its own lines say, not the page's menu, filters and footer
  const whole = !!input.html || (input.text || "").split("\n").length > 12, own = adKey(page.url) ? linkOf(page.url) : "", [first] = page.ads;
  const lone = one?.price && namesCar(one.title) ? one : page.ads.length === 1 && page.sure && first.price && (first.url || whole) ? first : null;
  if (lone?.name) return takeAd({...lone, url: lone.url || own});
  if (lone) {
    evalSheet({...lone, url: lone.url || own, id: ""});
    return void ($("#evMsg").textContent = L("CarWatch doesn't follow this car, so it has no fair price for it.", "O CarWatch não acompanha este carro, então não tem um preço justo para ele."));
  }
  const a = parseAd("", input.text || "", ""), hit = listedCar(a.url);
  if (hit) return openCar(hit.id);
  if (whole && a.url && !adKey(a.url)) a.url = "";       // the address of a search isn't the ad's
  if (!a.name && !a.price && !a.url) return say(L("No ad in what was pasted. Copy the page again, or type the car below.", "Não achei anúncio no que foi colado. Copie a página de novo ou preencha abaixo."));
  evalSheet({...form, ...Object.fromEntries(Object.entries(a).filter(([, x]) => x)), page: false, id: a.url ? hashId(cleanUrl(a.url) || a.url) : form.id || ""});
}
// For pages too long to copy, and sites that won't let their text be selected: a bookmark that, tapped on an open page,
// takes its text, links and pictures to CarWatch. They travel after the # of the address, which no server ever sees.
function sendPage(app) {                         // runs on the other site's page: only what is written here exists there
  const esc = s => s.replace(/[&<>"]/g, c => "&#" + c.charCodeAt() + ";"), out = ['<meta name="cw-page" data-v="2" content="' + esc(location.href) + '">'];
  const pic = u => u && out.push('<img src="' + esc(u) + '">');
  const walk = n => {
    if (n.nodeType === 3) return void (n.data.trim() && out.push(esc(n.data.trim()), "\n"));
    if (n.nodeType !== 1 || /^(script|style|noscript|svg|iframe|template|video|select)$/i.test(n.tagName)) return;
    if (n.tagName === "IMG") {                   // not loaded yet: the address waits in another attribute, behind a placeholder
      const at = [n.currentSrc, n.src, n.dataset.src, n.dataset.lazy, n.dataset.original, (n.srcset || n.dataset.srcset || "").trim().split(/\s/)[0]];
      return void ((n.clientWidth > 60 || n.naturalWidth > 300) && pic(at.find(u => /^https/.test(u) && !/\.svg|placeholder|default/i.test(u))));
    }
    if (n.clientWidth > 99) pic((getComputedStyle(n).backgroundImage.match(/url\("(https:[^"]+)"\)/) || [])[1]);
    const tag = n.tagName === "A" && n.href ? "a" : n.childNodes.length > 1 ? "div" : "";
    if (tag) out.push(tag === "a" ? '<a href="' + esc(n.href) + '">' : "<div>");
    n.childNodes.forEach(walk);
    if (tag) out.push("</" + tag + ">");
  };
  walk(document.body);
  // A swipe gallery loads a photo when its turn comes: the others are named in the page's own data, starting like the first
  const ID = /[^\/]*-wmimagem|[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}_/, first = [...document.images].map(n => n.currentSrc || n.src).find(u => /^https/.test(u) && ID.test(u));
  if (first) {
    const all = new RegExp(first.match(ID)[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[\\w-]+(\\.(jpe?g|png|webp))?", "g"), own = first.match(all)[0];
    new Set(document.documentElement.innerHTML.match(all)).forEach(name => pic(first.replace(own, name)));
  }
  location.href = app + "#page=" + encodeURIComponent(out.join(""));
}
const BOOKMARK = 2;                              // the data-v above: a phone with an older bookmark is told to set it up again
const bookmarkCode = () => `javascript:(${sendPage.toString().replace(/\/\/ .*$/gm, "").replace(/\s*\n\s*/g, " ")})("${location.origin + location.pathname}")`;
function bookmarkSheet() {
  const touch = matchMedia("(pointer: coarse)").matches;
  openSheet(`<h2>${L("The CarWatch bookmark", "O favorito do CarWatch")}</h2>
    <p class="sub">${L("Set it up once. On an ad or a page of results, one tap brings it all here, with links and photos, however long the page is.",
      "Configure uma vez só. Num anúncio ou numa página de resultados, um toque traz tudo para cá, com links e fotos, por mais longa que seja a página.")}</p>
    ${touch ? `<h3>${L("Set up", "Configurar")}</h3><ol class="checks"><li>${L("Copy the code:", "Copie o código:")} <button class="chip" id="bmCopy" type="button">${L("Copy", "Copiar")}</button></li>
      <li>${L("In Chrome, open any page, tap ⋮ and the star. Tap <b>Edit</b> in the note that shows.", "No Chrome, abra qualquer página, toque em ⋮ e na estrela. Toque em <b>Editar</b> no aviso que aparece.")}</li>
      <li>${L("Name it <b>carwatch</b>, erase the URL and paste the code there.", "Dê o nome <b>carwatch</b>, apague o URL e cole o código no lugar.")}</li></ol>
      <h3>${L("Use", "Usar")}</h3><p>${L("On the ad or the page of results, tap the address bar, type <b>carwatch</b> and tap the one with the star.", "No anúncio ou na página de resultados, toque na barra de endereço, digite <b>carwatch</b> e toque no que tem a estrela.")}</p>`
    : `<p>${L("Drag this button to your bookmarks bar, then click it on an ad or a page of results:", "Arraste este botão para a barra de favoritos e clique nele num anúncio ou numa página de resultados:")}</p><p><a class="chip" id="bmDrag" href="#">CarWatch</a></p>`}
    <p class="fine">${L("It reads the page you have open, when you tap it, and nothing else. Nothing goes to any server.", "Ele lê só a página que você tem aberta, na hora em que você toca. Nada vai para servidor nenhum.")}</p>`, L("The CarWatch bookmark", "O favorito do CarWatch"));
  if ($("#bmCopy")) $("#bmCopy").onclick = e => navigator.clipboard?.writeText(bookmarkCode()).then(() => { e.target.textContent = L("Copied", "Copiado"); }).catch(() => {});
  if ($("#bmDrag")) $("#bmDrag").setAttribute("href", bookmarkCode());
}
function takeAd(a) {                             // one ad's own page: kept already, it is brought up to date; new, its screen opens
  const near = [...(lastPage()?.ads || [])].find(x => x.url && x.name === a.name && x.year === a.year && x.km && x.km === a.km), sure = lookAlikes(a);
  if (!a.url && SHEET_OPEN && EV?.url && EV.name === a.name && +EV.year === a.year) Object.assign(a, {url: EV.url, host: EV.host, site: EV.site || a.site});      // its link was pasted first
  else if (!a.url && near) Object.assign(a, {url: near.url, host: near.host});      // seen on a results page, with its link
  else if (!a.url && sure.length === 1 && a.numbers?.includes(sure[0].id)) a.url = linkFrom(sure[0]);
  const live = listedCar(a.url), news = takeNews([a]);
  if (live) return openCar(live.id);
  if (news.length) return showKept(news[0].a.id, newsTxt(news));
  evalSheet({...a, full: true, id: a.url ? hashId(cleanUrl(a.url)) : hashId("page|" + pageCar(a))});
}
function pasteHTML(open) {
  const touch = matchMedia("(pointer: coarse)").matches, android = /android/i.test(navigator.userAgent), P = lastPage(), site = P && SITES[P.site]?.label;
  const steps = touch ? [L("Open the search in Chrome, not in the site's app.", "Abra a busca no Chrome, não no app do site."),
      L("Hold a finger on a word outside the ads, like the page's title. Tap <b>Select all</b>, then <b>Copy</b>.", "Segure o dedo numa palavra fora dos anúncios, como o título da página. Toque em <b>Selecionar tudo</b> e em <b>Copiar</b>."),
      L("Come back here and tap <b>Paste</b>.", "Volte aqui e toque em <b>Colar</b>.")]
    : [L("Open the search and press <b>Ctrl+A</b>, then <b>Ctrl+C</b>.", "Abra a busca e aperte <b>Ctrl+A</b> e <b>Ctrl+C</b>."), L("Come back here and press <b>Paste</b>.", "Volte aqui e clique em <b>Colar</b>.")];
  return `<div class="evpaste"><textarea id="evPaste" rows="2" placeholder="${L("Paste here", "Cole aqui")}" aria-label="${L("Ads: link, text or whole page", "Anúncios: link, texto ou página inteira")}"></textarea>
      <button id="evRead" type="button">${L("Paste", "Colar")}</button></div>
    <p class="addmsg" id="evSaid" role="status"></p>
    <details class="howto"${open ? " open" : ""}><summary>${L("How to paste a whole results page", "Como colar uma página inteira de resultados")}</summary>
      <ol>${steps.map(s => `<li>${s}</li>`).join("")}</ol>
      ${android ? `<p>${L("<b>Couldn't copy?</b> The page is too long for Android. Select all again, tap <b>Share</b> instead of Copy and pick CarWatch. It works on any page, without the links.",
        "<b>Não deu para copiar?</b> A página é longa demais para o Android. Selecione tudo de novo, toque em <b>Compartilhar</b> em vez de Copiar e escolha o CarWatch. Funciona em qualquer página, só vem sem os links.")}</p>${standalone() ? "" : installHint()}` : ""}
      <button class="linkbtn" id="evMark" type="button">${L("Want the photos too, or can't copy? Use the bookmark", "Quer as fotos também, ou não dá para copiar? Use o favorito")}</button>
      <button class="linkbtn" id="evSites" type="button">${L("Open a search on another site", "Abrir uma busca em outro site")}</button></details>
    ${P?.ads.length ? `<button class="linkbtn" id="evLast" type="button">${L(`Last page${site ? ` (${site})` : ""}, ${ago(P.at).replace("updated ", "")}`, `Última página${site ? ` (${site})` : ""}, ${ago(P.at).replace("atualizado ", "")}`)}</button>` : ""}`;
}
function bindPaste() {
  const box = $("#evPaste"), btn = $("#evRead");
  if (!box) return;
  box.onpaste = e => {
    const html = e.clipboardData?.getData("text/html") || "", text = e.clipboardData?.getData("text/plain") || "";
    if (!html && !text) return void setTimeout(() => box.value.trim() && takePaste({text: box.value}), 0);
    e.preventDefault(); takePaste({html, text});
  };
  box.oninput = () => { btn.textContent = box.value.trim() ? L("Read", "Ler") : L("Paste", "Colar"); };
  btn.onclick = async () => {
    const got = box.value.trim() ? {text: box.value} : await readClipboard();
    if (got) return takePaste(got);
    $("#evSaid").textContent = L("Hold a finger in the box and tap Paste.", "Segure o dedo no campo e toque em Colar."); box.focus();
  };
  $("#evSites").onclick = () => linksSheet();
  $("#evMark").onclick = () => bookmarkSheet();
  if ($("#evLast")) $("#evLast").onclick = () => pageSheet();
  bindInstall();
}
