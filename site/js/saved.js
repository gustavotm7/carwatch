"use strict";
// ---------- saved ads: a heart on any ad; the Saved tab follows its price and says when it is gone ----------
const savedKey = () => "cw-saved-" + COUNTRY;
let SAVED = null;                               // {key, list, ids}: the stored list, read once per country
function savedAds() {
  if (SAVED?.key !== savedKey()) { const list = lsGet(savedKey(), []) || []; SAVED = {key: savedKey(), list, ids: new Set(list.map(s => s.id))}; }
  return SAVED.list;
}
const isSaved = id => { savedAds(); return SAVED.ids.has(id); };
const HEART = `<svg width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M12 20.3S3.6 15.4 3.6 9.3A4.6 4.6 0 0 1 12 6.7a4.6 4.6 0 0 1 8.4 2.6c0 6.1-8.4 11-8.4 11Z"/></svg>`;
// a car on two sites, or posted again, may have been saved under its other ad
const savedId = c => [c.id, ...otherIds(c)].find(isSaved) || c.id;
const saveBtn = c => c.mine || c.shared ? "" : `<button class="save" type="button" data-save="${esc(savedId(c))}" aria-pressed="${isSaved(savedId(c))}" aria-label="${L("Save this ad", "Salvar anúncio")}">${HEART}</button>`;
function toggleSave(id) {
  const on = !isSaved(id), c = carById(id);
  if (on && !c) return;
  const list = on ? [{id, at: new Date().toISOString(), name: c.name, year: c.year, price: c.price, km: c.km, trans: c.trans, photo: c.photos[0] || "", url: c.url}, ...savedAds()]
                  : savedAds().filter(s => s.id !== id);
  lsSet(savedKey(), list); SAVED = null;
  document.querySelectorAll(`[data-save="${CSS.escape(id)}"]`).forEach(b => b.setAttribute("aria-pressed", on));
  toast(on ? L("Saved. Find it in the Saved tab.", "Salvo. Veja na aba Salvos.") : L("Removed from Saved.", "Tirado dos Salvos."));
  if (state.tab === "saved") render();
}
// An ad by id in either gearbox list; a car on two sites, or posted again, also answers to its other ads' ids.
const otherIds = c => [...(c.also || []).map(a => a.id), ...(c.was || [])];
const findIn = (d, id) => d && (d.cars.find(c => c.id === id) || d.cars.find(c => otherIds(c).includes(id)));
const findCar = id => findIn(MAN_DATA, id) || findIn(AUTO_DATA, id);
function openCar(id) {                          // its details, switching manual / automatic when it is in the other list
  if (!carById(id) && findCar(id)) {
    AUTO = !findIn(MAN_DATA, id); DATA = AUTO ? AUTO_DATA : MAN_DATA;
    paintMode();
  }
  const c = carById(id);
  if (c) detailSheet(c);
  return !!c;
}
function savedView() {
  const list = savedAds(), waiting = MAN_DATA.auto_file && !AUTO_DATA && list.some(s => s.trans === "a");
  if (waiting) loadAuto().then(() => { if (state.tab === "saved") render(); }).catch(() => {});
  const row = s => {
    const c = findCar(s.id), d = c ? c.price - s.price : 0;
    if (c) return card(c, d ? `<div class="since ${d < 0 ? "down" : "up"}">${d < 0 ? "▼" : "▲"} ${money(Math.abs(d))} ${L("since you saved it", "desde que você salvou")}</div>` : "");
    const wait = waiting && s.trans === "a";
    return `<article class="gonead"><div><b>${esc([s.year, s.name].filter(Boolean).join(" "))}</b><span>${money(s.price)}${s.km ? ", " + kmFmt(s.km) : ""}</span>
      <small>${wait ? L("Checking…", "Conferindo…") : L("No longer listed: sold or taken down", "Fora do ar: vendido ou retirado")}</small></div>
      <button type="button" class="chip" data-save="${esc(s.id)}" aria-pressed="false">${L("Remove", "Tirar")}</button></article>`;
  };
  sharedCars();                                 // fills the cache with both gearboxes
  const added = SHARED_CACHE.cars.filter(c => c.mine), left = goneKept(), group = SHARED_CACHE.cars.filter(c => c.shared);
  const part = (title, html) => html ? `<h2 class="sect">${title}</h2>${html}` : "";
  if (left.some(a => !a.told)) keepAll(mineAds().map(a => a.gone ? {...a, told: true} : a));       // seen now: no longer news above the list
  const out = a => `<article class="gonead"><div><b>${esc(`${a.year} ${a.name}`)}</b><span>${money(a.price)}${a.km ? ", " + kmFmt(a.km) : ""}</span>
      <small>${L(`Left Webmotors on ${shortDay(a.gone)}: probably sold or taken down`, `Saiu do Webmotors em ${shortDay(a.gone)}: provavelmente vendido ou retirado`)}</small></div>
      <button type="button" class="chip" data-unkeep="${esc(a.id)}">${L("Remove", "Tirar")}</button></article>`;
  if (!list.length && !added.length && !group.length && !left.length) return `<div class="empty"><span class="big">${HEART}</span><b>${L("No saved ads yet", "Nenhum anúncio salvo ainda")}</b>
    <p>${L("Tap the heart on a car to keep it here. CarWatch follows its price and tells you when it is gone.",
           "Toque no coração de um carro para guardá-lo aqui. O CarWatch acompanha o preço e avisa quando sair do ar.")}</p>
    <button type="button" data-tab="list">${L("Browse cars", "Ver carros")}</button></div>`;
  const compare = cmpCars().length > 1 ? `<button type="button" class="secondary cmp-open" data-compare>${L("Compare side by side", "Comparar lado a lado")}</button>` : "";
  return part(L("Saved ads", "Anúncios salvos"), (list.length ? compare : "") + list.map(row).join(""))
    + part(L("Ads you added", "Anúncios que você adicionou"), added.map(c => card(c)).join("") + left.map(out).join(""))
    + part(L("From your group", "Do seu grupo"), group.filter(c => !c.mine).map(c => card(c)).join(""));
}

// ---------- sharing an ad, and the short messages at the bottom ----------
function shareCar(c) {
  const url = `${location.origin}${location.pathname}?c=${COUNTRY}&car=${encodeURIComponent(c.id)}`;
  const text = `${[c.year, brandOf(c.name), c.name].filter(Boolean).join(" ")}, ${money(c.price)}`;
  if (navigator.share) return navigator.share({title: "CarWatch", text, url}).catch(() => {});
  navigator.clipboard?.writeText(`${text} ${url}`).then(() => toast(L("Link copied.", "Link copiado."))).catch(() => {});
}
let toastT = 0;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg; t.classList.add("on");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 2600);
}

// ---------- first visit: which country, and what the app does ----------
function welcomeSheet() {
  const pts = [[L("The score, 0 to 10", "A nota, de 0 a 10"), L("compares each asking price with similar cars.", "compara o preço pedido com carros parecidos.")],
    [L("Tap a car", "Toque em um carro"), L("for its fair price, what to offer and what to check before buying.", "para ver o preço justo, quanto oferecer e o que conferir antes de comprar.")],
    [L("Tap the heart", "Toque no coração"), L("to keep it and follow its price.", "para guardar e acompanhar o preço.")]];
  openSheet(`<h2>${L("Find a good car at a fair price", "Ache um bom carro por um preço justo")}</h2>
    <p class="sub">${L("Where are you looking?", "Onde você está procurando?")}</p>
    <div class="where">${Object.entries(COUNTRIES).map(([k, v]) => `<button type="button" data-where="${k}" aria-pressed="${k === COUNTRY}">${FLAGS[k]}<b>${k === "BR" ? "Brasil" : v.name}</b></button>`).join("")}</div>
    <ul class="how">${pts.map(([b, t]) => `<li><b>${b}</b> ${t}</li>`).join("")}</ul>
    <button class="primary" type="button" data-close>${L("Start", "Começar")}</button>`, L("Welcome", "Boas-vindas"));
}
function aboutSheet() {
  openSheet(`<h2>${L("About CarWatch", "Sobre o CarWatch")}</h2>
    <p>${L("CarWatch compares public used-car ads and estimates what each car should cost. It does not sell cars and is not connected to the sites, dealers or makers it shows. Ads and photos belong to their owners.",
           "O CarWatch compara anúncios públicos de carros usados e estima quanto cada um deveria custar. Ele não vende carros e não tem ligação com os sites, lojas ou marcas que aparecem aqui. Anúncios e fotos pertencem aos seus donos.")}</p>
    <p>${L("Scores and fair prices are estimates from asking prices, not appraisals, and flags only catch what the seller wrote. Always inspect the car and its papers before paying.",
           "Notas e preços justos são estimativas a partir dos preços pedidos, não avaliações, e os alertas só pegam o que o vendedor escreveu. Sempre vistorie o carro e os documentos antes de pagar.")}</p>
    <p>${L("There is no account. Your saved ads, filters and towns stay on this phone.", "Não há cadastro. Anúncios salvos, filtros e cidades ficam só neste aparelho.")}
      <a href="privacy.html" target="_blank" rel="noopener">${L("Privacy", "Privacidade")}</a></p>
    <p class="fine">${L("Canadian towns: GeoNames, CC BY 4.0.", "Municípios: IBGE.")}</p>`, L("About", "Sobre"));
}
