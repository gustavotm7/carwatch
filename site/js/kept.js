"use strict";
// ---------- pasted ads, kept as live ones ----------
// An ad added here stands in the list with the others, on this phone. What CarWatch can't see for itself it says: the price
// is the one of the day it was pasted, until the ad is pasted again or the new price is typed in. Webmotors publishes the
// number of every ad it has, each morning, with the day it was posted (collector/cw_index.py): a kept ad that leaves that
// list is gone, and one that returns to it is back. The other closed sites publish nothing.
const keepAll = list => { lsSet("cw-mine-" + COUNTRY, list.slice(0, 200)); SHARED_VER++; };
const keptOne = id => mineAds().find(a => a.id === id);
const shortDay = iso => fmtDate(iso, new Date().getFullYear() !== +String(iso).slice(0, 4));
const stop = s => s.replace(/\.?$/, ".");                 // "26 de dez." already ends a sentence
const adNumber = a => a.site === "webmotors" ? (String(a.url || "").match(/\/(\d{6,})\/?$/) || [])[1] || "" : "";
const sameAd = (k, a) => k.id === a.id || (k.url && a.url ? cleanUrl(k.url) === cleanUrl(a.url)
  : k.site === a.site && k.name === a.name && +k.year === +a.year && !!k.km && +k.km === +a.km && (!k.city || !a.city || k.city === a.city));
const histOf = k => k.hist?.length ? k.hist : [[String(k.price_on || k.updated || k.added || today()).slice(0, 10), +k.price]];
function renewed(old, a) {                      // a kept ad with what a new paste says; the price keeps its history
  const day = today(), price = +a.price || +old.price, poorer = old.read && !a.read;       // a results page says less than the ad's own page did
  const said = Object.fromEntries(Object.entries(a).filter(([k, v]) => v !== "" && v !== false && v != null && !(Array.isArray(v) && !v.length) && !(k === "gear" && v === "u") && !(poorer && ["red", "green", "title", "version"].includes(k))));
  const h = histOf(old), last = h[h.length - 1];
  return {...old, ...said, id: old.id, url: a.url || old.url, price, price_on: +a.price ? day : old.price_on, seen: day, gone: "", told: false, updated: new Date().toISOString(),
    photos: (a.photos || []).length > (old.photos || []).length ? a.photos : old.photos || [], hist: last[1] === price ? h : [...h.filter(x => x[0] !== day), [day, price]]};      // one price a day: the last one
}
function addKept(a) {                           // into the list, or refreshed there -> its record
  const rec = recordOf(a), old = mineAds().find(k => sameAd(k, rec)), now = new Date().toISOString(), day = today();
  const out = old ? renewed(old, rec) : {...rec, added: now, updated: now, price_on: day, seen: day, hist: [[day, +rec.price]]};
  keepAll([out, ...mineAds().filter(k => k.id !== out.id)]);
  return out;
}
async function showKept(id, said) {             // its details, as any live ad's, once Webmotors' list was asked about it
  await Promise.race([checkUp(), new Promise(r => setTimeout(r, 1500))]);
  render(); sharedCars();
  if (openCar(id)) $("#sheet").scrollTop = 0;
  toast(said);
}
function takeNews(ads) {                        // a page or an ad pasted again refreshes the kept ones on it -> what changed: [{a, was}]
  const news = [], list = mineAds().map(k => {
    const a = ads.find(x => x.name && x.price && x.year && sameAd(k, {...recordOf(x), id: x.id || recordOf(x).id}));
    if (!a) return k;
    const out = renewed(k, recordOf({...a, id: k.id}));
    news.push({a: out, was: +k.price, pics: out.photos.length - (k.photos || []).length});
    return out;
  });
  if (news.length) keepAll(list);
  return news;
}
function newsTxt(news) {                        // for the short message at the bottom
  const moved = news.filter(n => n.was !== n.a.price), [n] = moved, pics = news.reduce((s, x) => s + Math.max(0, x.pics || 0), 0);
  if (!news.length) return "";
  if (pics && !moved.length) return L(pics === 1 ? "1 photo added." : `${pics} photos added.`, pics === 1 ? "1 foto adicionada." : `${pics} fotos adicionadas.`);
  if (moved.length === 1) return L(`${n.a.year} ${n.a.name}: now ${money(n.a.price)}, was ${money(n.was)}.`, `${n.a.year} ${n.a.name}: agora ${money(n.a.price)}, era ${money(n.was)}.`);
  return moved.length ? L(`${moved.length} of your ads changed price.`, `${moved.length} dos seus anúncios mudaram de preço.`)
    : L(news.length === 1 ? "Same price as before: your ad is up to date." : `Same prices as before: ${news.length} of your ads are up to date.`,
      news.length === 1 ? "Mesmo preço: seu anúncio está em dia." : `Mesmos preços: ${news.length} dos seus anúncios estão em dia.`);
}

// ---- still up? Webmotors' own daily list
let UP_REQ = null;                              // the list of the country and day loaded: {read, day: number -> the day it was posted, all}
async function upList() {
  const file = MAN_DATA?.up_file, base = MAN_DATA?.index_file;
  if (!file && !base) return null;
  const key = COUNTRY + MAN_DATA.updated;
  if (UP_REQ?.key !== key) UP_REQ = {key, got: fetch("data/" + (file || base), {cache: "no-cache"}).then(r => r.ok ? r.json() : null).catch(() => null).then(d => d && {read: d.read, all: !!d.days,
    day: new Map(d.days ? Object.entries(d.days).flatMap(([day, ns]) => ns.split(" ").map(n => [n, day])) : d.ads.map(a => [a.id, a.updated]))})};
  return UP_REQ.got;
}
async function checkUp() {
  const mine = mineAds();
  if (!mine.some(adNumber)) return;
  const want = COUNTRY, up = await upList();
  if (!up || want !== COUNTRY) return;
  let moved = false;
  const now = mineAds().map(k => {
    const n = adNumber(k), posted = up.day.get(n);
    if (!n || up.read === k.checked && !!posted === !k.gone) return k;
    // Seen there before and missing from a newer whole list: gone. Never seen there: too new for that list, which may be the
    // site's of the day before, or, two days later, an ad it can't follow (sold at once, another address): the details say so.
    const out = posted ? {...k, checked: up.read, up: up.read, posted, gone: "", missed: "", told: false} : k.up && up.all && up.read > k.up ? {...k, checked: up.read, gone: k.gone || up.read}
      : {...k, checked: up.read, missed: !k.up && up.all && asDate(up.read) - asDate(String(k.added || up.read).slice(0, 10)) > DAY ? up.read : ""};
    if (out.gone !== k.gone || out.posted !== k.posted || out.up !== k.up || out.missed !== (k.missed || "")) moved = true;
    return out;
  });
  if (JSON.stringify(now) !== JSON.stringify(mineAds())) keepAll(now);
  if (moved && !SHEET_OPEN) render();
}
// Which ad on Webmotors' list a pasted page without its address may be: same car and year, the closest version first
function lookAlikes(a) {
  if (a.site !== "webmotors" || a.url || !INDEX || INDEX.site !== "webmotors") return [];
  const own = (a.numbers || []).map(n => INDEX.ads.find(x => x.id === n)).filter(x => x && x.name === a.name && x.year === +a.year);
  if (own.length === 1) return own;
  const words = new Set(words1(a.title).split(/[^a-z0-9.]+/)), taken = new Set(mineAds().map(adNumber)), near = x => words1(x.version).split(/[^a-z0-9.]+/).filter(w => words.has(w)).length;
  return INDEX.ads.filter(x => x.name === a.name && x.year === +a.year && !taken.has(x.id)).sort((x, y) => near(y) - near(x)).slice(0, 5);
}
const linkFrom = x => INDEX.base + x.path;

// ---- the price is only as fresh as the last paste
const priceAge = c => c.price_on ? Math.round((asDate(today()) - asDate(c.price_on)) / DAY) : 0;
const priceNote = c => !c.mine || !c.price_on ? "" : `<p class="pnote${priceAge(c) > 14 ? " old" : ""}">${L(`Price from ${shortDay(c.price_on)}: it doesn't update by itself`, `Preço de ${shortDay(c.price_on)}: não atualiza sozinho`)}</p>`;
function keptBox(c) {                           // in the details: the price's date, how to renew it, and whether the ad is still up
  const site = SITES[c.source]?.label || L("the site", "o site"), n = adNumber({site: c.source, url: c.url});
  const status = c.gone ? L(`It left Webmotors' list on ${shortDay(c.gone)}: probably sold or taken down.`, `Saiu da lista do Webmotors em ${shortDay(c.gone)}: provavelmente vendido ou retirado.`)
    : n && c.up ? L(`Still on Webmotors on ${shortDay(c.up)}. CarWatch looks every day and tells you when it's gone.`, `${stop(`No ar no Webmotors em ${shortDay(c.up)}`)} O CarWatch confere todo dia e avisa quando sair.`)
    : n && c.missed ? stop(L(`It isn't on Webmotors' list of ${shortDay(c.missed)}, so CarWatch can't tell when it's gone: open the ad to see if it's still there`, `Não está na lista do Webmotors de ${shortDay(c.missed)}, então o CarWatch não tem como avisar quando sair: abra o anúncio para ver se ainda está no ar`))
    : n ? L("CarWatch looks for it in Webmotors' daily list and tells you when it's gone.", "O CarWatch procura este anúncio na lista diária do Webmotors e avisa quando sair do ar.")
    : c.source === "webmotors" ? L("Without its link, CarWatch can't tell when this ad is gone.", "Sem o link, o CarWatch não tem como saber quando este anúncio sair do ar.")
    : stop(L(`${site} doesn't let CarWatch check it: open the ad to see if it's still there. Last seen on ${shortDay(c.seen || c.last_seen)}`, `O CarWatch não consegue conferir este anúncio (${site}): abra para ver se ainda está no ar. Visto em ${shortDay(c.seen || c.last_seen)}`));
  return `<section class="kept"><p><b>${stop(L(`Price from ${shortDay(c.price_on)}`, `Preço de ${shortDay(c.price_on)}`))}</b> ${L("It doesn't update by itself: if it changed, type it here or paste the ad again.", "Não atualiza sozinho: se mudou, digite aqui ou cole o anúncio de novo.")}</p>
    <div class="kept-row"><button type="button" id="kSame">${L(`Still ${money(c.price)}`, `Continua ${money(c.price)}`)}</button><button type="button" id="kNew">${L("New price", "Novo preço")}</button></div>
    <form class="kept-row" id="kForm" hidden><input id="kPrice" inputmode="numeric" autocomplete="off" placeholder="${nf(c.price)}" aria-label="${L("New price", "Novo preço")}"><button type="submit">${L("Save", "Salvar")}</button></form>
    <p class="fine">${status}</p>${c.source === "webmotors" && !n ? `<button type="button" class="linkbtn" id="kLink">${L("Add its link", "Adicionar o link")}</button>` : ""}</section>`;
}
function setPrice(id, price) {
  const old = keptOne(id);
  if (!old || !(price > 0)) return;
  const out = renewed(old, {price});
  keepAll([out, ...mineAds().filter(k => k.id !== id)]);
  render(); openCar(id);
  toast(newsTxt([{a: out, was: +old.price}]));
}
// Galleries turned with a swipe can't be selected, so a page copied or shared leaves its photos behind (seen on Autotrader and
// NaPista, Dec 2026). The bookmark takes them from the open page.
function photoAsk(c) {
  if (c.photos.length) return "";
  const v = lsGet("cw-mark", 0), mark = v >= BOOKMARK;
  return `<section class="kept" id="phAsk"><p><b>${L("No photos came with it.", "Veio sem fotos.")}</b> ${v && !mark ? L("Your CarWatch bookmark is an older one: set it up again to bring all the photos.", "Seu favorito do CarWatch é de uma versão antiga: configure de novo para trazer todas as fotos.")
      : c.got === "mark" ? L("Open the ad, wait for its photos to show, then tap the CarWatch bookmark again.", "Abra o anúncio, espere as fotos aparecerem e toque de novo no favorito do CarWatch.")
      : mark ? L("Copying or sharing a page leaves its photos behind. Open the ad and tap the CarWatch bookmark: it brings them.", "Copiar ou compartilhar a página deixa as fotos para trás. Abra o anúncio e toque no favorito do CarWatch: ele traz as fotos.")
      : L("Copying or sharing a page leaves its photos behind. The CarWatch bookmark brings them: set it up once, then use it on the ad's page.", "Copiar ou compartilhar a página deixa as fotos para trás. O favorito do CarWatch traz: configure uma vez e use na página do anúncio.")}</p>
    <button type="button" class="linkbtn" id="phMark">${mark ? L("How to use the bookmark", "Como usar o favorito") : L("Set up the bookmark", "Configurar o favorito")}</button></section>`;
}
function bindKept(c) {
  if ($("#phMark")) $("#phMark").onclick = () => bookmarkSheet();
  if (!$("#kSame")) return;
  $("#kSame").onclick = () => setPrice(c.id, c.price);
  $("#kNew").onclick = () => { $("#kForm").hidden = false; $("#kPrice").focus(); };
  $("#kForm").onsubmit = e => { e.preventDefault(); setPrice(c.id, +$("#kPrice").value.replace(/\D/g, "")); };
  if ($("#kLink")) $("#kLink").onclick = () => { const a = keptOne(c.id); if (a) evalSheet(asForm(a)); };
}
const asForm = a => ({...a, town: a.city ? {name: a.city + (a.uf ? ", " + a.uf : ""), geo: a.lat !== "" && a.lat != null ? [+a.lat, +a.lon] : null} : null});      // a kept record, back in the form's shape
const goneKept = () => mineAds().filter(a => a.gone);
function keptNote() {                           // above the list, until the Saved tab was opened: one of your ads is gone
  const out = goneKept().filter(a => !a.told), [a] = out;
  return !out.length ? "" : `<div class="visit" role="status"><span>${out.length === 1 ? L(`Your <b>${a.year} ${esc(a.name)}</b> left Webmotors: probably sold.`, `Seu <b>${a.year} ${esc(a.name)}</b> saiu do Webmotors: provavelmente vendido.`)
    : L(`<b>${out.length} of your ads</b> left Webmotors: probably sold.`, `<b>${out.length} dos seus anúncios</b> saíram do Webmotors: provavelmente vendidos.`)}</span><button type="button" data-tab="saved">${L("Show", "Ver")}</button></div>`;
}

// ---- a pasted ad's screen: what the seller wrote, with its warnings, and the link when the paste came without it
function textHTML(a) {
  const chips = (l, cls) => l.map(f => `<span class="${cls}${cls === "flag" && HARD().includes(f) ? " hard" : ""}">${flagTxt(f)}</span>`).join("");
  return !a.desc && !a.red.length ? "" : `<h3>${L("In the ad", "No anúncio")}</h3>
    ${a.red.length ? `<div class="flags">${chips(a.red, "flag")}</div>` : ""}${a.green.length ? `<div class="good-list">${chips(a.green, "plus")}</div>` : ""}
    ${a.read && !a.red.length ? `<p class="none">${L("No warnings in the seller's text.", "Nenhum alerta no texto do vendedor.")}</p>` : ""}${a.desc ? descHTML(a.desc) : ""}`;
}
function linkAsk(likes) {                        // Webmotors only: with its address, CarWatch can tell when the ad is gone
  if (EV.site !== "webmotors" || EV.url) return "";
  return `<section class="kept"><p><b>${L("Its link is missing.", "Falta o link.")}</b> ${L("With it, CarWatch tells you when the ad leaves Webmotors.", "Com ele, o CarWatch avisa quando o anúncio sair do Webmotors.")} ${likes.length
      ? L("Is it one of these?", "É um destes?") : ""}</p>
    ${likes.length ? `<ul class="likes">${likes.map((x, i) => `<li><a href="${esc(linkFrom(x))}" target="_blank" rel="noopener">${esc(x.version || x.name)}<small>${L("posted", "anunciado em")} ${shortDay(x.updated)}</small></a>
      <button type="button" data-like="${i}">${L("This one", "É este")}</button></li>`).join("")}</ul>` : ""}
    <button type="button" class="linkbtn" id="evAsk">${L("Paste its link", "Colar o link")}</button><p class="addmsg" id="evAskMsg" role="status"></p></section>`;
}
// Only the address was pasted or shared: it names the car and the year, and the rest is on its page
const pageAsk = () => !EV.url || EV.price ? "" : `<section class="kept"><p>${L("A link only tells the model and the year. Open the ad, copy its <b>whole page</b> and paste it here: price, km and the seller's text come along.",
  "O link só diz o modelo e o ano. Abra o anúncio, copie a <b>página inteira</b> e cole aqui: preço, km e o texto do vendedor vêm junto.")}</p><button type="button" class="linkbtn" id="evPage">${L("Paste the ad's page", "Colar a página do anúncio")}</button><p class="addmsg" id="evPageMsg" role="status"></p></section>`;
