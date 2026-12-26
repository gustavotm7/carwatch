"use strict";
// The gearbox, the car picker, Paste and Filters on one line: what doesn't fit goes down to its icon, Filters first
function fitBar() {
  const bar = document.querySelector(".bar"), gear = $("#chips .gmode"), pick = $("#chips .pick");
  for (const tight of ["", " t1", " t2"]) { bar.className = "bar" + tight; if (!gear || !pick?.offsetParent || gear.offsetTop === pick.offsetTop) return; }
}
document.fonts?.ready.then(fitBar);
function fitChips() {                           // the picked cars on one line under the buttons; the rest goes behind "+N more"
  const row = $("#picked"), kids = [...row.children];
  if (kids.length < 2 || !row.offsetParent) return;
  const fits = el => el.offsetTop < kids[0].offsetTop + kids[0].offsetHeight;
  if (fits(kids[kids.length - 1])) return;
  const clr = $("#chipClear");                   // Clear goes first (the picker has its own)
  if (clr) { clr.remove(); if (fits(row.lastElementChild)) return; }
  const more = document.createElement("button");
  more.type = "button"; more.className = "chip more"; more.dataset.pick = "";
  row.appendChild(more);
  const out = kids.filter(k => k.isConnected);
  let hidden = 0;
  while (out.length) {
    more.textContent = L(`+${hidden} more`, `+${hidden} mais`);
    if (hidden && fits(more)) break;
    out.pop().remove(); hidden++;
  }
}
let chipT = 0;
window.addEventListener("resize", () => { clearTimeout(chipT); chipT = setTimeout(() => DATA && renderChips(), 150); });
const SORTS = () => ({score: L("Score", "Nota"), price: L("Price", "Preço"), deal: L("% under fair", "% abaixo do justo"), sold: "% under sold",
  days: L("Longest listed", "Mais tempo anunciado"), km: "Km", year: L("Year", "Ano"), new: L("Newest ads", "Anúncios mais novos"), near: L("Distance", "Distância")});
function sortBy(k) {                            // tap the pressed one again to turn the order around
  if (state.sort === k) state.dir = state.dir === "asc" ? "desc" : "asc";
  else Object.assign(state, {sort: k, dir: ["price", "km", "near"].includes(k) ? "asc" : "desc"});
  render();
}
function sortHTML() {                           // Score | Price, plus the order picked in Filters when it is another one
  const keys = ["score", "price", ...(["score", "price"].includes(state.sort) ? [] : [state.sort])];
  return `<div class="seg" role="group" aria-label="${L("Sort by", "Ordenar por")}">${keys.map(k => {
    const on = state.sort === k, up = state.dir === "asc";
    return `<button type="button" data-sort="${k}" aria-pressed="${on}"${on ? ` title="${up ? L("Low to high. Tap to reverse", "Do menor ao maior. Toque para inverter") : L("High to low. Tap to reverse", "Do maior ao menor. Toque para inverter")}"` : ""}>${SORTS()[k]}${on ? ` <i aria-hidden="true">${up ? "↑" : "↓"}</i>` : ""}</button>`;
  }).join("")}</div>`;
}
function othersHTML() {                         // sites that can't be read: search them, or paste one of their ads
  return indexHTML() + `<div class="others"><span>${(DATA.links || []).length ? L("<b>OLX, Mercado Livre and Marketplace</b> aren't read automatically. Paste a page of their results and every car gets a fair price.",
      "<b>OLX, Mercado Livre e Marketplace</b> não são lidos automaticamente. Cole uma página de resultados e todos os carros ganham preço justo.")
      : L("<b>Marketplace and other sites</b> aren't read automatically. Paste a page of their results and every car gets a fair price.",
      "<b>Marketplace e outros sites</b> não são lidos automaticamente. Cole uma página de resultados e todos os carros ganham preço justo.")}</span><span class="ob"><button id="othersBtn" type="button">${L("Search them", "Pesquisar")}</button><button
      id="evalBtn" type="button">${L("Paste ads", "Colar anúncios")}</button></span></div>`;
}
function render() {
  paintTabs();
  const n = activeFilterCount();
  $("#fCount").hidden = !n; $("#fCount").textContent = n;
  LIST = []; SHOWN = 0;
  if (state.tab === "saved") $("#list").innerHTML = savedView();
  else if (state.tab === "picks") { renderChips(); $("#list").innerHTML = locRowHTML() + picksView(); }        // today's top 5 in each category
  else if (state.tab === "prices") { renderChips(); $("#list").innerHTML = locRowHTML() + garageHTML() + pricesView(); }   // the market of one model, or all
  else renderList();
  save();
}
function renderList() {
  renderChips();
  const cars = filtered();
  const autoNote = AUTO
    ? `<div class="auto-note" role="status"><span><b>${L("Automatic cars only.", "Só carros automáticos.")}</b> ${esc(DATA.names.map(n => n.name).join(L(" and ", " e ")))}.</span><button data-gm="m" type="button">${L("Back to manual", "Voltar ao manual")}</button></div>` : "";
  const word = AUTO ? L("automatic cars", "carros automáticos") : L("cars", "carros");
  const where = LOC.active ? " " + esc(locLabel()) : "";
  const lvl = LOCAL ? `<span class="lvl">${L("Prices here", "Preços aqui")}: ${localTxt(cars.length ? cars : DATA.cars)}. ${L("Scores and % use the local price.", "Notas e % usam o preço local.")}</span>` : "";
  $("#list").innerHTML = autoNote + locRowHTML() + visitNote() + keptNote() + garageHTML() + dailyHTML() + (cars.length
    ? `<div class="listbar"><span class="count">${cars.length === DATA.cars.length || dailyCount() && !activeFilterCount() && !LOC.active ? `${nf(cars.length)} ${word}` : `${nf(cars.length)} ${L("of", "de")} ${nf(DATA.cars.length)} ${word}`}${where}</span>${sortHTML()}${lvl}</div><div id="more"></div>`
    : (LOC.active
      ? `<div class="empty">${L(`No ${word}${where} with these filters.`, `Nenhum carro${AUTO ? " automático" : ""}${where} com estes filtros.`)}<br><button id="locEdit2">${L("Change distance or town", "Mudar distância ou cidade")}</button></div>`
      : `<div class="empty">${L("No cars match these filters.", "Nenhum carro com estes filtros.")}<br><button id="clearAll">${L("Clear filters", "Limpar filtros")}</button></div>`) + othersHTML());
  LIST = cars;
  moreCards();
  watchMore();
}

let LIST = [], SHOWN = 0;
const BATCH = 40;                              // cards added per batch as you scroll (light on a phone)
function moreCards() {
  const m = $("#more");
  if (!m || SHOWN >= LIST.length) return;
  const html = LIST.slice(SHOWN, SHOWN + BATCH).map(c => card(c));
  if (!SHOWN) html.splice(3, 0, othersHTML());   // after the first cars, not before them
  m.insertAdjacentHTML("beforebegin", html.join(""));
  SHOWN += BATCH;
}
const moreObs = "IntersectionObserver" in window
  ? new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { moreCards(); watchMore(); } }, {rootMargin: "1200px 0px"}) : null;
function watchMore() { if (!moreObs) { while (SHOWN < LIST.length) moreCards(); return; } moreObs.disconnect(); const m = $("#more"); if (m) moreObs.observe(m); }
