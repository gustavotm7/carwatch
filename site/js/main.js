"use strict";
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
  const uk = t.closest("[data-unkeep]");
  if (uk) { keepAll(mineAds().filter(a => a.id !== uk.dataset.unkeep)); return render(); }
  const sv = t.closest("[data-save]");
  if (sv) return toggleSave(sv.dataset.save);
  const ms = t.closest("[data-msg]");
  if (ms) { const c = carById(ms.dataset.msg); return c && sellerSheet(c); }
  if (t.closest("[data-compare]")) return compareSheet();
  const sh = t.closest("[data-share]");
  if (sh) { const c = carById(sh.dataset.share); return c && shareCar(c); }
  const tb = t.closest("[data-tab]");
  if (tb) return goTab(tb.dataset.tab);
  const so = t.closest("[data-sort]");
  if (so) return sortBy(so.dataset.sort);
  const wh = t.closest("[data-where]");
  if (wh) { if (wh.dataset.where !== COUNTRY) switchCountry(); return welcomeSheet(); }
  if (t.closest("[data-retry]")) return boot();
  const gmb = t.closest("[data-gm]");
  if (gmb) return setAuto(gmb.dataset.gm === "a");
  if (t.closest("#scat")) return scatTap(e);
  const cellB = t.closest("[data-cell]");
  if (cellB) return gridTap(cellB.dataset.cell);
  const tile = t.closest("[data-tile]");
  if (tile) return tileTap(tile.dataset.tile);
  const sc = t.closest("[data-scatcol]");
  if (sc) { state.scatCol = sc.dataset.scatcol; return render(); }
  const tk = t.closest("[data-tilekind]");
  if (tk) { state.tileKind = tk.dataset.tilekind; return render(); }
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
  const dl = t.closest("[data-daily]");
  if (dl) { state.daily = !!dl.dataset.daily; return render(); }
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
  if (t.closest("#indexBtn")) return indexSheet();
  if (t.closest("#evalBtn")) return evalSheet();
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
  if (cardEl) openCar(cardEl.dataset.id);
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
  if (!MOBI_SEEN && e.target instanceof HTMLImageElement && e.target.naturalWidth && /^https:\/\/[\w.-]*mobiauto\.com\.br\//.test(e.target.src)) MOBI_SEEN = true;
}, true);
document.addEventListener("error", e => {          // photo fallback: second address, then "No photo"
  const img = e.target;
  if (img instanceof HTMLImageElement && img.classList.contains("mph")) return img.remove();   // garage and picker photos
  if (!(img instanceof HTMLImageElement) || !img.classList.contains("pic")) return;
  if (img.dataset.alt) { const a = img.dataset.alt; img.dataset.alt = ""; img.src = a; return; }
  const card = img.closest("[data-id]");              // before the photo leaves the card: afterwards it has no card
  const g = img.parentElement;
  img.remove();
  if (g?.classList.contains("gal") && g.querySelector("img")) { galMoved(g); return; }   // the gallery's next photo leads
  const ph = card?.querySelector(".nophoto");    // no photo left at all: say so, without a counter or arrows
  if (ph && /^mobiauto:/.test(card.dataset.id || "") && !MOBI_SEEN) ph.textContent = MOBI_BLOCKED();
  if (ph) ph.hidden = false;
  card?.querySelector(".pcount")?.remove();
  card?.querySelectorAll(".gnav").forEach(b => b.remove());
}, true);
$("#filtersBtn").onclick = () => filterSheet();
$("#pasteBtn").onclick = () => pasteNow();
$("#menuBtn").onclick = () => menuSheet();
$("#flagBtn").onclick = () => confirmCountry();
function goTab(tab) {
  if (state.tab === tab) return window.scrollTo({top: 0, behavior: "smooth"});      // tapped again: back to the top
  if (tab === "prices") {
    const one = effNames(), bs = selBrands();
    if (one.length === 1 && !bs.length) state.ana = one[0];      // coming from the list with one model picked: open that model
    else if (!one.length && bs.length === 1) { state.ana = ""; state.brand = bs[0]; }   // one brand picked: its overview
  }
  state.tab = tab;
  window.scrollTo({top: 0}); render();
}

function boot() {
  const want = COUNTRY;
  DATA = MAN_DATA = AUTO_DATA = null;
  AUTO = false;
  document.querySelector(".top").classList.remove("auto-on");
  $("#meta").textContent = L("Loading…", "Carregando…");
  $("#chips").innerHTML = $("#picked").innerHTML = "";
  $("#list").innerHTML = `<div class="skel"></div>`.repeat(3);
  fetch(CUR().file, {cache: "no-cache"})         // asks the server whether it changed; downloads it only then
    .then(r => { if (!r.ok) throw new Error(r.status === 404 ? "not built yet" : r.status); return r.json(); })
    .then(d => {
      if (want !== COUNTRY) return;                  // switched again while loading
      DATA = MAN_DATA = d;
      state.names = state.names.filter(n => d.names.some(x => x.name === n));
      if (!["list", "picks", "saved", "prices"].includes(state.tab)) state.tab = "list";
      $("#meta").textContent = ago(d.updated);
      if (INCOMING.tab) { state.tab = INCOMING.tab; INCOMING.tab = null; }
      SHARED_VER++;
      render();
      loadMorePhotos();
      loadIndex();
      checkUp();
      loadRules();
      if (lsGet("cw-new", 0) && !INCOMING.car && !INCOMING.share && !INCOMING.page && !INCOMING.invite) { lsSet("cw-new", 0); welcomeSheet(); }
      handleIncoming();
      loadFeed();
    })
    .catch(err => {
      if (want !== COUNTRY) return;
      $("#meta").textContent = "";
      $("#list").innerHTML = err.message === "not built yet"
        ? `<div class="empty">${L(`The ${esc(CUR().name)} list appears after the next daily update. Tap the flag to go back.`,
                                   "A lista do Brasil aparece depois da próxima atualização diária. Toque na bandeira para voltar.")}</div>`
        : `<div class="empty">${L(`The car list could not be loaded (${esc(err.message)}). Check your connection.`,
                                  `Não foi possível carregar a lista de carros (${esc(err.message)}). Confira sua conexão.`)}<br><button data-retry type="button">${L("Try again", "Tentar de novo")}</button></div>`;
    });
}
paintFlag();
boot();
