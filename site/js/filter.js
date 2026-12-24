"use strict";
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
function pricePart(vs, mk) {                   // same as the collector: a price far under the market earns nothing
  const s = dealCuts(mk).sus;
  return vs < s ? vs : Math.max(0, s - (vs - s) * 3);
}
function applyLoc(cars) {                     // cars within the selected town's radius, with local fair price, % and score
  LOCAL = LOC.active ? areaLevel(LOC.active, LOC.radius) : null;
  if (!LOC.active) return cars;
  for (const c of cars) c._dist = c.geo ? kmBetween(LOC.active.geo, c.geo) : null;
  const near = cars.filter(c => c._dist != null && c._dist <= (LOC.radius || 1));
  if (LOCAL) {
    for (const c of near) {
      const mk = mkOfCar(c);
      c._lf = c.fair ? Math.round(c.fair * Math.exp(LOCAL.lv) / 100) * 100 : null;
      c._lvs = c._lf ? 1 - payOf(c) / c._lf : null;
      c._ls = c._lvs != null && c.sr != null && c.vs_fair != null && !noDeal(c)
        ? Math.round(Math.max(0, Math.min(10, c.sr + (pricePart(c._lvs, mk) - pricePart(c.vs_fair, mk)) / pointOf(mk) * (c.conf ?? 1))) * 10) / 10 : c.score;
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
      <button class="loc edit" id="locEdit" type="button">${LOC.favs.length ? L("Edit", "Editar") : L("Choose a city", "Escolher cidade")}</button></div>`;
}
const basisTxt = () => `${L("based on", "base")}: ${nf(LOCAL.n)} ${L(LOCAL.n === 1 ? "car" : "cars", LOCAL.n === 1 ? "carro" : "carros")}${LOCAL.few ? L(` + the ${LOCAL.uf} average`, ` + média de ${LOCAL.uf}`) : ""}`;
// The public list opens on the enthusiast cars; the commuters (FA5 and FB Civic, Yaris) are one tap away.
const isDaily = c => DATA.names.some(n => n.daily && n.name === c.name);
const canSplit = () => PUBLIC && !AUTO && !effNames().length && !selBrands().length;
const dailyCount = () => canSplit() ? DATA.cars.filter(isDaily).length : 0;
function dailyHTML() {
  const n = dailyCount(), all = DATA.cars.length;
  if (!n || n === all) return "";
  const b = (on, txt, k) => `<button type="button" data-daily="${on ? 1 : ""}" aria-pressed="${!!state.daily === on}">${txt} <span class="n">${nf(k)}</span></button>`;
  return `<div class="seg split" role="group" aria-label="${L("Kind of car", "Tipo de carro")}">${b(false, L("Enthusiast", "Esportivos e clássicos"), all - n)}${b(true, L("Commuters", "Dia a dia"), n)}</div>`;
}
function filtered() {
  const names = effNames(), brands = selBrands();
  const split = !!dailyCount(), dailies = new Set(DATA.names.filter(n => n.daily).map(n => n.name));
  let cars = [...DATA.cars, ...sharedCars()].filter(c =>
    (!names.length && !brands.length || names.includes(c.name) || brands.includes(brandOf(c.name))) &&
    (!split || c.mine || c.shared || dailies.has(c.name) === !!state.daily) &&
    (AUTO ? c.trans === "a" : state.gear.includes(c.trans)) &&
    (!state.bodies.length || state.bodies.includes(c.body)) &&
    (!state.maxPrice || c.price <= state.maxPrice) &&
    (!state.maxKm || (c.km ?? 0) <= state.maxKm) &&
    (!state.yearFrom || (c.year ?? 0) >= state.yearFrom) &&
    (!state.yearTo || (c.year ?? 9999) <= state.yearTo) &&
    !(state.hideHard && c.red.some(f => HARD().includes(f))) &&
    !(state.hideRed && c.red.length));
  cars = applyLoc(cars);
  if (state.hideHigh || state.hideSus) cars = cars.filter(c => {
    const k = dealC(c);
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
  if (state.maxKm) n++;
  if (state.yearFrom || state.yearTo) n++;
  if (state.hideHard || state.hideRed || state.hideHigh || state.hideSus) n++;
  return n;
}
