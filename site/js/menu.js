"use strict";
function filterSheet() {
  const prices = DATA.cars.map(c => c.price), kms = DATA.cars.map(c => c.km || 0), years = DATA.cars.map(c => c.year).filter(Boolean);
  const pMax = Math.ceil(Math.max(...prices) / 5000) * 5000, kMax = Math.ceil(Math.max(...kms) / 10000) * 10000;
  const yLo = Math.min(...years), yHi = Math.max(...years);
  const yOpts = sel => { let o = `<option value="0">${L("Any", "Qualquer")}</option>`; for (let y = yLo; y <= yHi; y++) o += `<option ${sel === y ? "selected" : ""}>${y}</option>`; return o; };
  const t = JSON.parse(JSON.stringify(state));
  const opt = (group, val, label, on) => `<button class="opt" data-g="${group}" data-v="${val}" aria-pressed="${on}">${label}</button>`;
  openSheet(`
    <h2>${L("Filters", "Filtros")}</h2>
    <h3>${L("Body", "Carroceria")}</h3><div class="opt-group">
      ${["coupe", "conv", "sedan", "wagon", "hatch"].map(b => opt("body", b, BD()[b], t.bodies.includes(b))).join("")}</div>
    <h3>${L("Highest price", "Preço máximo")}</h3><div class="range"><input type="range" id="fPrice" min="5000" max="${pMax}" step="1000" value="${t.maxPrice || pMax}"><output id="oPrice"></output></div>
    <h3>${L("Most km", "Km máximo")}</h3><div class="range"><input type="range" id="fKm" min="10000" max="${kMax}" step="5000" value="${t.maxKm || kMax}"><output id="oKm"></output></div>
    <h3>${L("Year", "Ano")}</h3><div class="range"><select id="fY1" class="opt">${yOpts(t.yearFrom)}</select><span>${L("to", "até")}</span><select id="fY2" class="opt">${yOpts(t.yearTo)}</select></div>
    ${AUTO ? "" : `<h3>${L("Is it really manual?", "É manual mesmo?")}</h3><div class="opt-group">
      ${[["m", L("Confirmed", "Confirmado")], ["u", L("Ad data only", "Só nos dados do anúncio")], ["c", L("Ad contradicts itself", "Anúncio se contradiz")]].map(([k, l]) => opt("gear", k, l, t.gear.includes(k))).join("")}</div>`}
    <h3>${L("Hide", "Ocultar")}</h3><div class="opt-group">
      ${opt("hide", "hard", L("Rebuilt or salvage titles", "Leilão ou sinistro"), t.hideHard)}${opt("hide", "red", L("Any red flag", "Qualquer alerta"), t.hideRed)}
      ${opt("hide", "high", L("High prices", "Preço alto ou caro"), t.hideHigh)}${opt("hide", "sus", L("Too good to be true", "Bom demais (desconfie)"), t.hideSus)}</div>
    <h3>${L("Sort by", "Ordenar por")}</h3><div class="opt-group">
      ${["score", "price", "deal", ...((DATA.comps || []).length ? ["sold"] : []), "days", "km", "year", "new", ...(LOC.active ? ["near"] : [])].map(k => [k, SORTS()[k]])
        .map(([v, l]) => opt("sort", v, l, t.sort === v)).join("")}</div>
    <div class="sheet-actions"><button id="fReset">${L("Reset", "Limpar")}</button><button class="go" id="fApply">${L("Show cars", "Mostrar carros")}</button></div>`, L("Filters", "Filtros"));
  const sh = $("#sheet");
  const upd = () => {
    const p = +$("#fPrice").value, k = +$("#fKm").value;
    $("#oPrice").textContent = p >= pMax ? L("Any", "Qualquer") : money(p);
    $("#oKm").textContent = k >= kMax ? L("Any", "Qualquer") : kmFull(k);
  };
  const readInto = s => {
    const on = g => [...sh.querySelectorAll(`[data-g=${g}][aria-pressed=true]`)].map(b => b.dataset.v);
    const gear = on("gear");
    s.gear = gear.length ? gear : ["m", "c", "u"];
    s.bodies = on("body");
    s.maxPrice = +$("#fPrice").value >= pMax ? 0 : +$("#fPrice").value;
    s.maxKm = +$("#fKm").value >= kMax ? 0 : +$("#fKm").value;
    s.yearFrom = +$("#fY1").value; s.yearTo = +$("#fY2").value;
    const hide = on("hide"); s.hideHard = hide.includes("hard"); s.hideRed = hide.includes("red");
    s.hideHigh = hide.includes("high"); s.hideSus = hide.includes("sus");
  };
  const live = () => {                         // the button says how many cars these filters leave
    const keep = state; state = Object.assign({}, keep); readInto(state);
    let n = 0; try { n = filtered().length; } finally { state = keep; }
    $("#fApply").textContent = L(`Show ${nf(n)} ${n === 1 ? "car" : "cars"}`, `Mostrar ${nf(n)} ${n === 1 ? "carro" : "carros"}`);
  };
  upd(); live();
  $("#fPrice").oninput = $("#fKm").oninput = () => { upd(); live(); };
  $("#fY1").onchange = $("#fY2").onchange = live;
  sh.querySelectorAll(".opt[data-g]").forEach(b => b.onclick = () => {
    const g = b.dataset.g, v = b.dataset.v;
    if (g === "sort") { sh.querySelectorAll('[data-g=sort]').forEach(x => x.setAttribute("aria-pressed", x === b)); return; }
    b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") !== "true");
    live();
  });
  $("#fReset").onclick = () => { Object.assign(state, DEFAULT_STATE, {names: state.names, brands: state.brands, tab: state.tab}); closeSheet(); render(); };
  $("#fApply").onclick = () => {
    readInto(state);
    const srt = [...sh.querySelectorAll("[data-g=sort][aria-pressed=true]")].map(b => b.dataset.v)[0] || "score";
    if (srt !== state.sort) { state.sort = srt; state.dir = ["price", "km"].includes(srt) ? "asc" : "desc"; }
    closeSheet(); render(); window.scrollTo({top: 0});
  };
}
// The collector's report on its last visit to the sites (site/data/health_<ca|br>.json): when, what it read,
// and anything that looked wrong (the owner gets the same list by phone).
function healthInto(el) {
  if (!el) return;
  const cc = COUNTRY.toLowerCase();
  fetch(`data/health_${cc}.json?${Date.now()}`, {cache: "no-store"}).then(r => r.ok ? r.json() : null).catch(() => null).then(h => {
    if (!el.isConnected) return;
    if (!h || !h.updated) { el.innerHTML = `<p class="none">${L("No report yet: it comes with the next daily run.", "Ainda sem relatório: ele vem com a próxima atualização diária.")}</p>`; return; }
    const probs = h.problems || [];
    const m = h.minutes || [];
    const rebuilt = h.rebuilt && h.rebuilt > h.updated
      ? ` ${L(`Rebuilt from saved data ${ago(h.rebuilt).replace(/^updated /, "")}.`, `Refeito com os dados salvos (${ago(h.rebuilt).replace(/^atualizado /, "")}).`)}` : "";
    el.innerHTML = `
      <p class="${probs.length ? "bad" : "ok"}">${probs.length
        ? L(`${probs.length} problem${probs.length > 1 ? "s" : ""} in the last visit to the sites, ${ago(h.updated).replace(/^updated /, "")}:`,
            `${probs.length} problema${probs.length > 1 ? "s" : ""} na última visita aos sites (${ago(h.updated).replace(/^atualizado /, "")}):`)
        : L(`All checks passed, ${ago(h.updated)}.`, `Tudo certo, ${ago(h.updated)}.`)}${rebuilt}</p>
      ${probs.length ? `<ul>${probs.map(p => `<li>${esc(PT() ? p.pt : p.en)}</li>`).join("")}</ul>` : ""}
      <p class="sub">${L(`Re-checked ${nf(h.checked)} ads (${nf(h.unreadable)} unreadable), ${nf((h.seen_in_search || 0) + (h.listed || 0))} confirmed on search pages;
        ${nf(h.new)} added of ${nf(h.candidates)} unseen, ${nf(h.gone)} sold or removed, ${nf(h.price_changes)} price changes.`,
        `Conferiu ${nf(h.checked)} anúncios (${nf(h.unreadable)} ilegíveis), ${nf((h.seen_in_search || 0) + (h.listed || 0))} confirmados nas buscas;
        ${nf(h.new)} adicionados de ${nf(h.candidates)} novos, ${nf(h.gone)} vendidos ou removidos, ${nf(h.price_changes)} mudanças de preço.`)}
        ${m.length === 3 ? L(` Minutes: searches ${m[0]}, re-checks ${m[1]}, new ads ${m[2]}.`, ` Minutos: buscas ${m[0]}, conferência ${m[1]}, novos ${m[2]}.`) : ""}
        ${h.searches ? L(` ${nf(h.searches)} searches, ${nf(h.searches_empty)} empty`, ` ${nf(h.searches)} buscas, ${nf(h.searches_empty)} vazias`) : ""}${h.searches_resting
          ? L(`, ${nf(h.searches_resting)} resting (no ads for a week of runs: read weekly)`, `, ${nf(h.searches_resting)} em descanso (sem anúncios há 7 execuções: lidas 1 vez por semana)`) : ""}${h.searches ? "." : ""}</p>`;
  });
}
function menuSheet() {
  const repo = DATA.repo;
  const gone = DATA.gone.slice(0, 15).map(g => `<li><a href="${esc(g.url)}" target="_blank" rel="noopener">${esc(g.year + " " + g.name)}</a>, ${money(+g.price)}, ${goneTxt(g)}</li>`).join("");
  openSheet(`
    <h2>CarWatch</h2>
    <p class="sub">${nf(DATA.cars.length)} ${AUTO ? L("automatic cars", "carros automáticos") : L("cars", "carros")}, ${ago(DATA.updated)}. ${L("The list refreshes every morning.", "A lista é atualizada toda manhã.")}</p>
    <nav class="menu">
      <button id="howScore"><span>${L("How the score works<small>Price against similar cars, gearbox certainty and flags</small>",
                                      "Como a nota funciona<small>Preço comparado a carros parecidos, certeza do câmbio, alertas e pontos positivos</small>")}</span></button>
      <button id="menuEval"><span>${L("Check ads from other sites<small>Paste or share one ad or a whole results page (OLX, Marketplace...): fair prices and what to offer</small>",
                                       "Avaliar anúncios de outros sites<small>Cole ou compartilhe um anúncio ou uma página inteira de resultados (OLX, Marketplace...): preço justo e quanto oferecer</small>")}</span></button>
      <button id="menuLinks"><span>${(DATA.links || []).length ? L("Search OLX, Webmotors, Mercado Livre<small>And Marketplace: one-tap searches per car, to copy and check here</small>",
                                      "Pesquisar na OLX, Webmotors e Mercado Livre<small>E no Marketplace: buscas com um toque por carro, para copiar e avaliar aqui</small>")
        : L("Search Marketplace<small>One-tap searches per car, to copy and check here</small>", "Pesquisar no Marketplace<small>Buscas com um toque por carro, para copiar e avaliar aqui</small>")}</span></button>
      ${groupCfg().url || isOwner() ? `<button id="menuGroup"><span>${groupCfg().url ? L("Group<small>Connected: invite people, or leave</small>", "Grupo<small>Conectado: convide pessoas ou saia</small>")
        : L("Group<small>Share ads with friends: everyone sees them in the list</small>", "Grupo<small>Divida anúncios com amigos: todos veem na lista</small>")}</span></button>` : ""}
      ${INSTALL ? `<button id="menuInstall"><span>${L("Install CarWatch<small>It then shows in Android's Share menu</small>", "Instalar o CarWatch<small>Assim ele aparece no menu Compartilhar do Android</small>")}</span></button>` : ""}
      <button id="menuCountry"><span>${L(`Switch to ${COUNTRIES[CUR().next].name}<small>Or tap the flag next to the name</small>`,
                                          `Mudar para o Canadá<small>Ou toque na bandeira ao lado do nome</small>`)}</span></button>
      <button id="menuAbout"><span>${L("About<small>Where the ads come from, and what the numbers mean</small>", "Sobre<small>De onde vêm os anúncios e o que os números significam</small>")}</span></button>
      ${repo && isOwner() ? `<a href="https://github.com/${esc(repo)}/actions/workflows/update.yml" target="_blank" rel="noopener">
        <span>${L(`Update now<small>Opens GitHub: press "Run workflow". New data shows here in about an hour.</small>`,
                  `Atualizar agora<small>Abre o GitHub: toque em "Run workflow". Os dados novos aparecem aqui em cerca de 1 hora.</small>`)}</span></a>` : ""}
    </nav>
    ${isOwner() ? `<h3>${L("Last update", "Última atualização")}</h3><div id="health" class="health"><p class="none">…</p></div>` : ""}
    ${gone ? `<h3>${L("Recently sold or removed", "Vendidos ou removidos recentemente")}</h3><ul class="gone">${gone}</ul>` : ""}`, "Menu");
  healthInto($("#health"));
  $("#menuLinks").onclick = () => linksSheet();
  $("#menuEval").onclick = () => evalSheet();
  $("#menuAbout").onclick = () => aboutSheet();
  if ($("#menuGroup")) $("#menuGroup").onclick = () => groupSheet();
  if ($("#menuInstall")) $("#menuInstall").onclick = () => { const p = INSTALL; INSTALL = null; closeSheet(); p.prompt(); };
  $("#menuCountry").onclick = () => confirmCountry();
  $("#howScore").onclick = () => openSheet(PT() ? `
    <h2>Como a nota funciona</h2>
    <p>Todo carro começa com nota ${num(DATA.score.base)} de 10. O preço justo é estimado a partir dos outros carros do mesmo modelo,
      ajustado por km, ano, versão, carroceria conversível ou não e por como o carro é vendido (repasse, leilão). Quanto abaixo dele vale um ponto depende do modelo:
      cerca de 3% onde carros iguais pedem quase o mesmo, até 8% onde os preços variam muito. Em modelos com poucos carros anunciados, o preço pesa menos.</p>
    <p>Preço local: com uma cidade escolhida em Localização, o preço justo é ajustado ao nível de preços da área.
      Ele vem dos carros no raio, comparados pelo mesmo modelo, km e ano, com os carros do dia a dia separados dos esportivos e clássicos. Com poucos carros
      na área, pesa mais a média do estado e da região. A nota, o % e a ordem passam a usar esse preço local.</p>
    ${AUTO ? `<p>Automáticos: cada carro é comparado só com automáticos do mesmo modelo e não perde pontos pelo câmbio.
      Alertas e pontos positivos de embreagem não valem para automáticos; os de câmbio (revisado, com tranco ou patinando) valem.</p>`
      : `<p>Câmbio: um manual com câmbio duvidoso perde até um ponto. Automáticos ficam numa lista própria (botão Manual/Automático)
      e não perdem pontos pelo câmbio.</p>`}
    <p>Alertas no texto do anúncio tiram pontos (leilão ou sinistro tira ${num(Math.abs(DATA.score.red["Accident mentioned"] ?? 1))} ${Math.abs(DATA.score.red["Accident mentioned"] ?? 1) > 1 ? "pontos" : "ponto"});
      pontos positivos, como revisões comprovadas, somam até ${num(DATA.score.green_cap)} pontos.</p>
    <p>A lista vem do NaPista, Mobiauto, Chaves na Mão, SóCarrão e UsadosBR. Do Webmotors, o CarWatch só sabe quais carros
      estão à venda, sem preço. OLX e Mercado Livre bloqueiam a leitura automática: pesquise neles pelo botão "Pesquisar" na lista.</p>
    <p class="none">Os alertas só pegam o que o vendedor escreveu. Peça um laudo cautelar e uma vistoria antes de comprar.</p>` : `
    <h2>How the score works</h2>
    <p>Every car starts at ${DATA.score.base} of 10. The fair price is estimated from the other cars of the same model,
      adjusted for km, year, version, convertible or not and how the car is sold (as-is, rebuilt). How far under it is worth a point depends on the model:
      about 3% where alike cars all ask about the same, up to 8% where prices are all over the place. For models with only a few cars listed, the price counts less.</p>
    <p>Local price: with a town picked under Location, the fair price moves to the price level around it, worked out from the cars there, commuters apart from
      enthusiast cars (an old Civic asks about 13% less in Quebec, an M3 about 4%). With few cars nearby it leans on the province. The score, the % and the order then use it.</p>
    <p>Gearbox: a doubtful manual costs up to a point. Red flags from the ad text take points off (a rebuilt title costs 3);
      good signs such as rod bearings done add up to ${DATA.score.green_cap}.</p>
    ${COUNTRY === "CA" ? `<p>Sold prices from Bring a Trailer show in each car's details but don't change the score: they are US auction results,
      a different market from Canadian asking prices. Use them as a check on the fair price.</p>` :
      `<p>In Brazil the list comes from NaPista, Mobiauto, Chaves na Mão, SóCarrão and UsadosBR. From Webmotors, CarWatch only knows
      which cars are for sale, without prices. OLX and Mercado Livre block automated reading, so check them with the Search button in the list.</p>`}
    <p class="none">Flags only catch what the seller wrote. Get a history report and an inspection before you buy.</p>`, L("How the score works", "Como a nota funciona"));
}

let LINK_AUTO = false;                         // gearbox of the searches in the "Search other sites" sheet
// The searches to open on other sites, by model: Brazil's come from the car list, and Marketplace takes any car's name
function searchGroups(auto) {
  const d = MAN_DATA || DATA, models = new Map();
  for (const n of [...(d.names_all || []), ...(d.names || [])]) models.set(n.model || n.name, {brand: n.brand || "", fams: [...(models.get(n.model || n.name)?.fams || []), n.family]});
  const market = (brand, model) => {
    const m = model.split(" / ")[0].replace(/\(.*?\)/g, "").trim(), q = plain(m).startsWith(plain(brand)) ? m : `${brand} ${m}`.trim();
    return {site: COUNTRY === "BR" ? "Marketplace SP" : "Marketplace", url: `https://www.facebook.com/marketplace/${COUNTRY === "BR" ? "saopaulo/" : ""}search/?query=${encodeURIComponent(q)}`};
  };
  const brandFor = g => [...models.values()].find(m => m.fams.some(f => g.families.includes(f)))?.brand || "";
  const groups = d.links?.length ? d.links.map(g => ({...g, brand: brandFor(g), links: (auto ? g.links_auto : g.links) || []})).filter(g => g.links.length)
    : [...models].map(([model, m]) => ({model, brand: m.brand, families: m.fams, links: []})).sort((a, b) => (a.brand + a.model).localeCompare(b.brand + b.model));
  return groups.map(g => ({...g, links: [...g.links, market(g.brand, g.model)]}));
}
function linksSheet(auto = AUTO) {
  LINK_AUTO = auto;
  const sel = new Set(effNames());
  const famOf = n => ((MAN_DATA || DATA).names.find(x => x.name === n) || {}).family;
  const selFams = new Set([...sel].map(famOf));
  if (!sel.size && effBrand()) (MAN_DATA || DATA).names.filter(n => n.brand === effBrand()).forEach(n => selFams.add(n.family));
  const br = COUNTRY === "BR", hasAuto = ((MAN_DATA || DATA).links || []).some(g => (g.links_auto || []).length), chosen = g => g.families.some(f => selFams.has(f));
  const groups = searchGroups(auto).sort((a, b) => chosen(b) - chosen(a));
  const toggle = hasAuto
    ? `<button class="gmode inline ${auto ? "is-auto" : "is-man"}" id="linkGear" type="button"
        aria-label="${auto ? L("Searching automatic cars. Tap for manual.", "Buscando carros automáticos. Toque para manual.")
                           : L("Searching manual cars. Tap for automatic.", "Buscando carros manuais. Toque para automático.")}">
        <svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2 4.5h9M8.5 2l2.5 2.5L8.5 7M12 9.5H3M5.5 7 3 9.5 5.5 12"/></svg>${auto ? L("Automatic", "Automático") : "Manual"}</button>` : "";
  openSheet(`
    <h2>${L("Search other sites", "Pesquisar em outros sites")}</h2>
    <p class="sub">${br ? L("OLX, Webmotors, Mercado Livre and Marketplace don't let CarWatch in, but they let you in. Open a search, copy the whole results page and paste it here: every car on it gets a fair price.",
      "OLX, Webmotors, Mercado Livre e Marketplace não deixam o CarWatch entrar, mas deixam você. Abra uma busca, copie a página inteira de resultados e cole aqui: todos os carros ganham preço justo.")
      : L("Marketplace doesn't let CarWatch in, but it lets you in. Open a search, copy the whole results page and paste it here: every car on it gets a fair price.",
      "O Marketplace não deixa o CarWatch entrar, mas deixa você. Abra uma busca, copie a página inteira de resultados e cole aqui: todos os carros ganham preço justo.")}${br && auto ? L(" Automatics: FA5 and FB Civic, Yaris Sedan, and the R56 Mini Cooper, Cooper S and JCW only.", " Automáticos: só Civic FA5 e FB, Yaris Sedan e Mini R56 Cooper, Cooper S e JCW.") : ""}</p>
    <div class="sheet-actions top"><button class="go" id="linkPaste" type="button">${L("Paste a page", "Colar uma página")}</button></div>
    <p class="fine">${L("If a button opens the site's app, hold it instead and choose to open it in Chrome.", "Se um botão abrir o app do site, segure o dedo nele e escolha abrir no Chrome.")}</p>
    ${toggle}
    <div class="linkset">${groups.every(g => g.links.length === 1) ? `<div class="btns">${groups.map(g =>       // one site only: the cars themselves are the buttons
      `<a href="${esc(g.links[0].url)}" target="_blank" rel="noopener">${plain(g.model).startsWith(plain(g.brand)) ? "" : esc(g.brand) + " "}${esc(g.model)}</a>`).join("")}</div>` : groups.map(g => `<div><h3>${g.brand && !plain(g.model).startsWith(plain(g.brand)) ? `<small>${esc(g.brand)}</small> ` : ""}${esc(g.model)}</h3><div class="btns">${g.links.map(l =>
      `<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.site)}</a>`).join("")}</div></div>`).join("")}</div>`, L("Search other sites", "Pesquisar em outros sites"));
  if ($("#linkGear")) $("#linkGear").onclick = () => linksSheet(!LINK_AUTO);
  $("#linkPaste").onclick = () => evalSheet({}, true);
}
let AUTO_REQ = null;
function loadAuto() {                          // the automatics' file, fetched once per country when first needed
  if (AUTO_DATA || !MAN_DATA?.auto_file) return Promise.resolve(AUTO_DATA);
  const want = COUNTRY;
  return AUTO_REQ ??= fetch("data/" + MAN_DATA.auto_file, {cache: "no-cache"})
    .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(d => want === COUNTRY ? (AUTO_DATA = d) : null).finally(() => { AUTO_REQ = null; });
}
function setAuto(on) {
  if (on === AUTO || !MAN_DATA) return;
  if (!on) { AUTO = false; DATA = MAN_DATA; return paintMode(); }
  if (!AUTO_DATA) $("#meta").textContent = L("Loading automatics…", "Carregando automáticos…");
  loadAuto().then(d => { if (!d) return; AUTO = true; DATA = d; paintMode(); loadMorePhotos(); })
    .catch(err => { $("#meta").textContent = L(`Automatics could not be loaded (${err.message})`, `Não foi possível carregar os automáticos (${err.message})`); });
}
function paintMode() {
  document.querySelector(".top").classList.toggle("auto-on", AUTO);
  $("#meta").textContent = ago(DATA.updated);
  window.scrollTo({top: 0});
  render();
}
function confirmCountry() {
  const to = COUNTRIES[CUR().next];
  openSheet(PT() ? `
    <h2>Mudar de loja?</h2>
    <p class="sub">Tem certeza que quer mudar para a loja canadense? Ela está em inglês.</p>
    <div class="confirm"><button class="primary" id="doSwitch" type="button">Mudar para o Canadá</button>
      <button data-close type="button">Ficar no Brasil</button></div>` : `
    <h2>Change store?</h2>
    <p class="sub">Are you sure you want to change to the ${to.adj} store? It's in Brazilian Portuguese.</p>
    <div class="confirm"><button class="primary" id="doSwitch" type="button">Change to ${to.name}</button>
      <button data-close type="button">Stay in ${esc(CUR().name)}</button></div>`, L("Change store", "Mudar de loja"));
  $("#doSwitch").onclick = () => { closeSheet(); switchCountry(); };
}
let TOWNS = null;                               // [[town, UF, lat, lon]] loaded when the location sheet opens
function locSheet(msg = "") {
  openSheet(`
    <h2>${L("Location", "Localização")}</h2>
    <p class="sub">${L("Show cars near a town. Your favourites sit at the top of the list for one tap.",
                       "Mostre carros perto de uma cidade. Suas favoritas ficam no topo da lista, a um toque.")}</p>
    <h3>${L("Distance", "Distância")}</h3><div class="opt-group">${RADII.map(r =>
      `<button class="opt" data-radius="${r}" type="button" aria-pressed="${LOC.radius === r}">${r ? r + " km" : L("Town only", "Só a cidade")}</button>`).join("")}</div>
    <h3>${L("Favourites", "Favoritas")}</h3>
    ${LOC.favs.length ? `<ul class="favs">${LOC.favs.map((f, i) => `<li><span>${esc(f.name)}${(a => a ? `<small>${L("Prices", "Preços")}: ${levelTxt(a.lv)}</small>` : "")(areaLevel(f, LOC.radius, AUTO ? "daily" : "fun"))}</span>
      <button data-usefav="${i}" type="button">${LOC.active?.name === f.name ? L("In use", "Em uso") : L("Use", "Usar")}</button>
      <button data-delfav="${i}" type="button" aria-label="${L("Remove", "Remover")} ${esc(f.name)}">${L("Remove", "Remover")}</button></li>`).join("")}</ul>`
      : `<p class="none">${L("No favourites yet.", "Nenhuma favorita ainda.")}</p>`}
    <h3>${L("Add a town", "Adicionar cidade")}</h3>
    <div class="addtown"><input id="townIn" list="townList" placeholder="${L("Type a town, e.g. Ottawa", "Digite uma cidade, ex.: Campinas")}" autocomplete="off">
      <button id="townAdd" type="button">${L("Add", "Adicionar")}</button></div>
    <datalist id="townList"></datalist>
    <p class="addmsg" id="townMsg">${esc(msg)}</p>`, L("Location", "Localização"));
  const fill = () => { $("#townList").innerHTML = TOWNS.map(x => `<option value="${esc(x[0] + ", " + x[1])}">`).join(""); };
  if (TOWNS) fill();
  else fetch(`data/geo_${COUNTRY.toLowerCase()}.json`).then(r => r.json()).then(d => { TOWNS = d; if ($("#townList")) fill(); }).catch(() => {});
  document.querySelectorAll("[data-radius]").forEach(b => b.onclick = () => { LOC.radius = +b.dataset.radius; saveLoc(); render(); locSheet(); });
  document.querySelectorAll("[data-usefav]").forEach(b => b.onclick = () => { LOC.active = LOC.favs[+b.dataset.usefav]; saveLoc(); render(); locSheet(); });
  document.querySelectorAll("[data-delfav]").forEach(b => b.onclick = () => {
    const [gone] = LOC.favs.splice(+b.dataset.delfav, 1);
    if (LOC.active && gone && LOC.active.name === gone.name) LOC.active = null;
    saveLoc(); render(); locSheet();
  });
  $("#townAdd").onclick = () => {
    const v = $("#townIn").value.trim();
    const norm = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
    const hit = (TOWNS || []).find(x => norm(x[0] + ", " + x[1]) === norm(v));
    if (!hit) return locSheet(v ? L(`"${v}" isn't in the town list. Pick one from the suggestions (town, province).`,
                                    `"${v}" não está na lista de cidades. Escolha uma das sugestões (cidade, UF).`)
                                : L("Type a town first.", "Digite uma cidade primeiro."));
    const name = hit[0] + ", " + hit[1];
    if (!LOC.favs.some(f => f.name === name)) LOC.favs.push({name, geo: [hit[2], hit[3]]});
    LOC.active = LOC.favs.find(f => f.name === name);
    saveLoc(); render(); locSheet(L(`Added ${name}.`, `Cidade adicionada: ${name}.`));
  };
}
function paintFlag() {
  const b = $("#flagBtn");
  b.innerHTML = FLAGS[COUNTRY];
  b.setAttribute("aria-label", L(`Showing ${CUR().name}. Switch to ${COUNTRIES[CUR().next].name}`, "Mostrando o Brasil. Mudar para o Canadá"));
  b.title = L(`Switch to ${COUNTRIES[CUR().next].name}`, "Mudar para o Canadá");
  paintStatic();
}
function paintStatic() {                       // fixed page text, in the store's language
  document.documentElement.lang = L("en", "pt-BR");
  $("#fLabel").textContent = L("Filters", "Filtros");
  $("#pLabel").textContent = L("Paste", "Colar");
  $("#pasteBtn").title = L("Paste ads from another site", "Colar anúncios de outro site");
  $("#menuBtn").setAttribute("aria-label", "Menu");
  $("#chips").setAttribute("aria-label", L("Car", "Carro"));
  $("#picked").setAttribute("aria-label", L("Picked cars", "Carros escolhidos"));
  $("#tabList span").textContent = L("Cars", "Carros");
  $("#tabSaved span").textContent = L("Saved", "Salvos");
  $("#tabPrices span").textContent = L("Prices", "Preços");
  $("#tabPicks span").textContent = L("Picks", "Escolhas");
  document.querySelector(".tabs").setAttribute("aria-label", L("View", "Visão"));
}
function switchCountry() {
  save();
  COUNTRY = CUR().next;
  lsPut("cw-country", COUNTRY);
  state = load();
  LOC = loadLoc();
  TOWNS = null;
  paintFlag();
  window.scrollTo({top: 0});
  boot();
}
