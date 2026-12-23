"use strict";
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
