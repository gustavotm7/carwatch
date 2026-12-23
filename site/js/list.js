"use strict";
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
