"use strict";
// ---------- cars known only by their address ----------
// Webmotors' pages can't be read, but it publishes the address of every ad, which says the model, version, gearbox and
// year. The collector keeps the tracked cars (collector/cw_index.py). Without a price they have no score, so they stay
// apart from the list: one tap opens the ad, and sharing it back to CarWatch gives the verdict.
let INDEX = null;                              // {site, read: day, base: address, ads: [{id, name, family, year, version, trans, path, updated: the day it was posted, first}]}
function loadIndex() {
  const file = MAN_DATA?.index_file, want = COUNTRY;
  INDEX = null;
  if (!file) return;
  fetch("data/" + file, {cache: "no-cache"}).then(r => r.ok ? r.json() : null).catch(() => null).then(d => {
    if (!d || want !== COUNTRY) return;
    INDEX = d;
    if (state.tab === "list") $("#list .others")?.insertAdjacentHTML("beforebegin", indexHTML());   // the list is already up
  });
}
const idxDays = day => Math.max(0, Math.round((asDate(INDEX.read) - asDate(day)) / DAY));
const idxNew = a => !!a.first && idxDays(a.first) < 3;
function indexAds() {                          // the ads for the cars in view: gearbox, chosen models or brands, years
  if (!INDEX) return [];
  const names = effNames(), brands = selBrands();
  return INDEX.ads.filter(a => (a.trans === "a") === AUTO &&
    (!names.length && !brands.length || names.includes(a.name) || brands.includes(brandOf(a.name))) &&
    (!state.yearFrom || a.year >= state.yearFrom) && (!state.yearTo || a.year <= state.yearTo));
}
function indexHTML() {
  const ads = indexAds(), fresh = ads.filter(idxNew).length, names = [...new Set(ads.map(a => a.name))];
  if (!ads.length) return "";
  const what = names.length === 1 ? esc(names[0]) : L(ads.length === 1 ? "car" : "cars", ads.length === 1 ? "carro" : "carros");
  return `<div class="others wm"><span><b>${L(`${nf(ads.length)} ${what} on Webmotors`, `${nf(ads.length)} ${what} no Webmotors`)}</b>${fresh
    ? `, ${nf(fresh)} ${L("new", fresh === 1 ? "novo" : "novos")}` : ""}. ${L("The price is in the ad.", "O preço está no anúncio.")}</span><button id="indexBtn" type="button">${L("See them", "Ver")}</button></div>`;
}
function idxAge(day) {
  const n = idxDays(day), m = Math.round(n / 30);
  return n < 1 ? L("today", "hoje") : n < 2 ? L("yesterday", "ontem") : n < 45 ? L(`${n} days ago`, `há ${n} dias`) : L(`${m} months ago`, `há ${m} meses`);
}
function indexSheet() {
  const by = new Map();
  for (const a of indexAds()) by.set(a.name, [...(by.get(a.name) || []), a]);
  const groups = [...by].sort((x, y) => x[0].localeCompare(y[0], CUR().locale));
  openSheet(`
    <h2>${L("On Webmotors", "No Webmotors")}</h2>
    <p class="sub">${L("Webmotors doesn't let CarWatch read prices and km, only which cars are for sale. Liked one? Open it, copy its whole page and paste it here: it joins your list with its price, photos and score.",
      "O Webmotors não deixa o CarWatch ler preço e km, só quais carros estão à venda. Gostou de um? Abra, copie a página inteira e cole aqui: ele entra na sua lista com preço, fotos e nota.")}</p>
    ${groups.map(([name, ads]) => {
      const fresh = ads.filter(idxNew).length;
      return `<details class="idx"${groups.length < 3 ? " open" : ""}><summary><small>${esc(brandOf(name))}</small> <b>${esc(name)}</b><span class="n">${nf(ads.length)}</span>${fresh
        ? `<i class="nw">${nf(fresh)} ${L("new", fresh === 1 ? "novo" : "novos")}</i>` : ""}</summary><ul>${ads
        .sort((a, b) => idxNew(b) - idxNew(a) || b.updated.localeCompare(a.updated) || a.year - b.year)
        .map(a => `<li><a href="${esc(INDEX.base + a.path)}" target="_blank" rel="noopener"><b>${a.year}</b> <span>${esc(a.version)}</span>${idxNew(a)
          ? `<i class="nw">${L("new", "novo")}</i>` : ""}<small>${idxAge(a.updated)}</small></a></li>`).join("")}</ul></details>`;
    }).join("")}
    <p class="fine">${L("The date is the day the ad was posted. Ads older than six months are left out.", "A data é o dia em que o anúncio foi publicado. Anúncios com mais de seis meses ficam de fora.")}</p>`,
    L("On Webmotors", "No Webmotors"));
}
