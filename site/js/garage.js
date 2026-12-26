"use strict";
const gKey = () => "cw-garage-" + COUNTRY;
function garageList() {                         // [{k: "Brand|Model", g: [names] or null for all}]; older versions kept names or keys
  let g = lsGet(gKey(), null);
  if (!g) {
    const old = lsGet("cw-pins-" + COUNTRY, []), names = allNames();
    g = [...new Set(old.map(x => names.find(n => n.name === x)).filter(Boolean).map(mKey))];
  }
  g = g.map(x => typeof x === "string" ? {k: x, g: null} : x);
  lsSet(gKey(), g);
  return g;
}
function garageKeys() { return garageList().map(x => x.k); }
function togglePin(key, gens) {                 // star: the generations picked right now, or all of them
  const g = garageList();
  lsSet(gKey(), g.some(x => x.k === key) ? g.filter(x => x.k !== key) : [...g, {k: key, g: gens && gens.length ? gens : null}]);
}
function garageGens(m) {                         // the starred generations of a model (all when none were named)
  const e = garageList().find(x => x.k === m.key), want = e && e.g ? m.gens.filter(g => e.g.includes(g.name)) : m.gens;
  return want.length ? want : m.gens;
}
function adCounts() { const k = {}; for (const c of DATA.cars) k[c.name] = (k[c.name] || 0) + 1; return k; }
const modelOfName = n => n.model || ((DATA.families || []).find(f => f.family === n.family) || {}).model || n.name;
const mKey = n => (n.brand || "") + "|" + modelOfName(n) + (n.daily ? "|d" : "");   // daily drivers are their own model card
function modelsHere() {                          // every model of this list: its generations, ads, new ads, best deal, a photo
  const st = {};
  for (const c of DATA.cars) {
    const s = st[c.name] ??= {n: 0, fresh: 0, from: Infinity, best: null, deals: 0, photo: "", ps: -1};
    s.n++; if (isNew(c)) s.fresh++;
    if (c.price && c.price < s.from) s.from = c.price;
    const vs = vsOf(c), k = dealC(c);
    if (k === "great" || k === "good") { s.deals++; if (s.best == null || vs > s.best) s.best = vs; }
    const sc = scoreOf(c) ?? 0;
    if ((c.photos || []).length && sc > s.ps) { s.ps = sc; s.photo = c.photos[0]; }
  }
  const M = new Map();
  const add = n => {
    const k = mKey(n);
    if (!M.has(k)) M.set(k, {key: k, brand: n.brand, model: modelOfName(n), daily: !!n.daily, gens: [], n: 0, fresh: 0, from: Infinity, best: null, deals: 0, photo: "", ps: -1});
    const m = M.get(k), s = st[n.name];
    if (m.gens.some(g => g.name === n.name)) return;
    m.gens.push({...n, s: s || null});
    if (!s) return;
    m.n += s.n; m.fresh += s.fresh; m.deals += s.deals; m.from = Math.min(m.from, s.from);
    if (s.best != null && (m.best == null || s.best > m.best)) m.best = s.best;
    if (s.photo && s.ps > m.ps) { m.ps = s.ps; m.photo = s.photo; }
  };
  DATA.names.forEach(add);
  if (!AUTO) (DATA.names_all || []).forEach(add);
  for (const m of M.values()) m.gens.sort((a, b) => a.years[0] - b.years[0] || a.name.localeCompare(b.name));
  return M;
}
function genLabel(g, m) {                        // "E46" for E46 M3, unless that would leave two the same
  const drop = new Set(m.model.toLowerCase().split(/[\s/]+/).filter(Boolean));
  const cut = n => n.split(/\s+/).filter(w => !drop.has(w.toLowerCase())).join(" ").trim();
  const s = cut(g.name);
  return s && m.gens.filter(x => cut(x.name) === s).length === 1 ? s : g.name;
}
function modelToggle(m) {                        // all of a model's generations with ads, in or out
  const live = m.gens.filter(g => g.s).map(g => g.name), on = live.length && live.every(isSel);
  for (const n of live) if (isSel(n) === on) pkToggle(n);
}
const bestTxt = vs => L(`best −${Math.round(vs * 100)}%`, `melhor −${Math.round(vs * 100)}%`);
function pkToggle(name) {                       // one model in or out of the list's selection
  const b = brandOf(name), mine = DATA.names.filter(n => n.brand === b).map(n => n.name);
  if (state.brands.includes(b)) {               // the whole brand was on: keep the rest of it
    state.brands = state.brands.filter(x => x !== b);
    state.names = [...state.names.filter(n => brandOf(n) !== b), ...mine.filter(n => n !== name)];
  } else if (state.names.includes(name)) state.names = state.names.filter(n => n !== name);
  else {
    state.names = [...state.names, name];
    if (mine.length > 1 && mine.every(n => state.names.includes(n))) {   // every model of the brand: show it as the brand
      state.names = state.names.filter(n => !mine.includes(n)); state.brands = [...state.brands, b];
    }
  }
}
function pkBrand(b) {
  if (state.brands.includes(b)) state.brands = state.brands.filter(x => x !== b);
  else { state.brands = [...state.brands, b]; state.names = state.names.filter(n => brandOf(n) !== b); }
}
function renderChips() {                       // the gearbox and the car picker; what is picked goes below them (tap to take it off)
  const counts = adCounts(), prices = state.tab === "prices";
  const gm = MAN_DATA && MAN_DATA.auto_file          // one button showing the current gearbox; a tap switches
    ? `<button class="gmode ${AUTO ? "is-auto" : "is-man"}" data-gm="${AUTO ? "m" : "a"}" type="button"
        aria-label="${AUTO ? L("Showing automatic cars. Tap for manual.", "Mostrando carros automáticos. Toque para manual.")
                           : L("Showing manual cars. Tap for automatic.", "Mostrando carros manuais. Toque para automático.")}">
        <svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M2 4.5h9M8.5 2l2.5 2.5L8.5 7M12 9.5H3M5.5 7 3 9.5 5.5 12"/></svg>${AUTO ? L("Automatic", "Automático") : "Manual"}</button>` : "";
  const pick = `<button class="chip pick" data-pick type="button" aria-haspopup="dialog">${ICON.search}${prices ? L("Car", "Carro") : L("Cars", "Carros")}</button>`;
  const x = (label, attr, n) => `<button class="chip" ${attr} aria-pressed="true" type="button" aria-label="${esc(L(`Remove ${label}`, `Tirar ${label}`))}">${esc(label)} <span class="n">${nf(n)}</span>${ICON.x}</button>`;
  let html = "";
  if (prices) {
    const ana = DATA.names.some(n => n.name === state.ana) ? state.ana : "";
    if (ana) html += x(ana, `data-name="${esc(ana)}"`, counts[ana] || 0);
    else if (effBrand()) html += x(L(`All ${effBrand()}`, `${effBrand()} (todos)`), `data-pbrand="${esc(effBrand())}"`,
      DATA.names.filter(n => n.brand === effBrand()).reduce((s, n) => s + (counts[n.name] || 0), 0));
  } else {
    const names = effNames(), brands = selBrands(), M = modelsHere(), done = new Set();
    for (const b of brands) html += x(L(`All ${b}`, `${b} (todos)`), `data-pbrand="${esc(b)}"`,
      DATA.names.filter(n => n.brand === b).reduce((s, n) => s + (counts[n.name] || 0), 0));
    for (const nm of names) {                    // a whole model picked shows as the model
      if (done.has(nm)) continue;
      const m = M.get(mKey(DATA.names.find(n => n.name === nm))), live = m ? m.gens.filter(g => g.s).map(g => g.name) : [];
      if (m && live.length > 1 && live.every(g => names.includes(g))) {
        live.forEach(g => done.add(g));
        html += x(`${m.model}`, `data-pmodelchip="${esc(m.key)}"`, m.n);
      } else { done.add(nm); html += x(nm, `data-name="${esc(nm)}"`, counts[nm] || 0); }
    }
    if (names.length + brands.length > 1) html += `<button class="chip clear" id="chipClear" type="button">${L("Clear", "Limpar")}</button>`;
  }
  $("#chips").innerHTML = gm + pick; $("#picked").innerHTML = html;
  fitBar(); fitChips();
}
function garageHTML() {                         // your starred models as cards: photo, ads, new, best deal
  const M = modelsHere(), prices = state.tab === "prices";
  const cards = garageKeys().map(k => M.get(k)).filter(Boolean);
  const mine = m => garageGens(m).filter(g => g.s);
  const on = m => prices ? garageGens(m).some(g => g.name === state.ana)
    : mine(m).length > 0 && mine(m).every(g => isSel(g.name));
  const st = m => mine(m).reduce((s, g) => ({n: s.n + g.s.n, f: s.f + g.s.fresh, b: g.s.best != null && (s.b == null || g.s.best > s.b) ? g.s.best : s.b}), {n: 0, f: 0, b: null});
  const card = m => `<button class="gc" type="button" data-gmodel="${esc(m.key)}" aria-pressed="${on(m)}">
      <span class="gc-ph">${m.photo ? `<img class="mph" src="${esc(m.photo)}" alt="" loading="lazy" decoding="async">` : ""}</span>
      <span class="gc-t"><small>${esc(m.brand)}</small><b>${esc(m.model)}</b>
        <span class="gc-g">${garageGens(m).map(g => `<i${g.s ? "" : ` class="off"`}>${esc(genLabel(g, m))}</i>`).join("")}</span>
        <span class="gc-s">${nf(st(m).n)} ${L(st(m).n === 1 ? "ad" : "ads", st(m).n === 1 ? "anúncio" : "anúncios")}${st(m).f ? `, ${nf(st(m).f)} ${L("new", st(m).f === 1 ? "novo" : "novos")}` : ""}</span>
        ${st(m).b != null ? `<span class="gc-d">${bestTxt(st(m).b)}</span>` : ""}</span></button>`;
  if (!cards.length) return "";
  return `<div class="garage" role="group" aria-label="${L("Your garage", "Sua garagem")}">${cards.map(card).join("")}
    <button class="gc add" type="button" data-pick>${ICON.star}<span>${L("Add cars", "Adicionar")}</span></button>
    ${cards.length && !prices && !PUBLIC ? `<button class="gc add" type="button" data-alerts>${ICON.bell}<span>${L("Phone alerts", "Alertas no celular")}</span></button>` : ""}</div>`;
}
// Phone alerts: the collector posts each model's new ads and price cuts to its own ntfy.sh topic once a day
const alertTopic = m => `carwatch-${COUNTRY.toLowerCase()}-${(m.brand + " " + m.model).toLowerCase().normalize("NFKD")
  .replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}${m.daily ? "-daily" : ""}`;
function alertsSheet() {
  const M = modelsHere(), ms = garageKeys().map(k => M.get(k)).filter(Boolean);
  openSheet(`<h2>${L("Phone alerts", "Alertas no celular")}</h2>
    <p class="sub">${L("Once a day, after the update, CarWatch sends each starred car's new ads and price cuts to ntfy, a free notification app. Nothing to sign up for.",
      "Uma vez por dia, depois da atualização, o CarWatch envia os anúncios novos e as baixas de preço de cada carro marcado para o ntfy, um app de notificações gratuito. Sem cadastro.")}</p>
    <h3>${L("1. Install ntfy", "1. Instale o ntfy")}</h3>
    <p><a href="https://play.google.com/store/apps/details?id=io.heckel.ntfy" target="_blank" rel="noopener">Android</a> · <a href="https://apps.apple.com/app/id1625396347" target="_blank" rel="noopener">iPhone</a></p>
    <h3>${L("2. Subscribe to your cars", "2. Assine seus carros")}</h3>
    <p class="fine">${L("Android: tap Subscribe. iPhone: tap Copy, then in ntfy tap + and paste the name.", "Android: toque em Assinar. iPhone: toque em Copiar e, no ntfy, toque em + e cole o nome.")}</p>
    ${ms.length ? `<ul class="alerts">${ms.map(m => `<li><span><b>${esc(m.brand)} ${esc(m.model)}</b><small>${esc(alertTopic(m))}</small></span>
      <a class="chip" href="ntfy://ntfy.sh/${esc(alertTopic(m))}">${L("Subscribe", "Assinar")}</a>
      <button class="chip" type="button" data-copy="${esc(alertTopic(m))}">${L("Copy", "Copiar")}</button></li>`).join("")}</ul>`
      : `<p class="none">${L("Star a car first: its alerts appear here.", "Marque um carro primeiro: os alertas dele aparecem aqui.")}</p>`}
    <p class="fine">${L("Each alert covers the whole model, every generation. Anyone with a topic name can read it, and it only carries public ad details.",
      "Cada alerta cobre o modelo inteiro, todas as gerações. Quem souber o nome do tópico pode lê-lo, e ele só traz dados públicos dos anúncios.")}</p>
    ${ms.length && isOwner() ? watchHTML(ms) : ""}`,
    L("Phone alerts", "Alertas no celular"));
}
// Your own limits: one personal topic for the whole garage, only ads within each model's limits, and a Sunday
// summary. The site has no server, so the list is saved as a small file in the CarWatch repository through
// GitHub's new-file page (the collector reads watches/*.json; the newest file per id counts).
const REPO_BRANCH = "carwatch-test";
const watchKey = () => "cw-watch-" + COUNTRY;
function myWatch() {
  let w = lsGet(watchKey(), null);
  if (!w || !w.id) {
    const id = Array.from(crypto.getRandomValues(new Uint8Array(6)), b => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");
    w = {id, topic: `carwatch-${COUNTRY.toLowerCase()}-me-${id}`, weekly: true, models: {}, saved: null};
    lsSet(watchKey(), w);
  }
  return w;
}
function watchFileURL(ms) {
  const w = myWatch(), gh = location.hostname.endsWith(".github.io");
  const owner = gh ? location.hostname.split(".")[0] : "gustavotm7", repo = (gh && location.pathname.split("/").filter(Boolean)[0]) || "carwatch";
  const models = ms.map(m => ({topic: alertTopic(m), label: `${m.brand} ${m.model}`, ...(w.models[alertTopic(m)] || {})}));
  const body = JSON.stringify({id: w.id, country: COUNTRY.toLowerCase(), topic: w.topic, weekly: !!w.weekly, models}, null, 1);
  const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 12);
  return `https://github.com/${owner}/${repo}/new/${REPO_BRANCH}?filename=${encodeURIComponent(`watches/${COUNTRY.toLowerCase()}-${w.id}-${stamp}.json`)}&value=${encodeURIComponent(body)}`;
}
function watchHTML(ms) {
  const w = myWatch(), sym = CUR().sym.trim();
  const f = (t, k, ph, label) => `<label><span>${label}</span><input inputmode="numeric" data-w="${esc(t)}|${k}" value="${esc(String((w.models[t] || {})[k] ?? ""))}" placeholder="${ph}"></label>`;
  return `<h3>${L("3. Your own limits (optional)", "3. Seus limites (opcional)")}</h3>
    <p class="fine">${L("One alert for your whole garage, only with the ads inside your limits, plus a Sunday summary. Leave a box empty for no limit.",
      "Um alerta para a garagem toda, só com os anúncios dentro dos seus limites, e um resumo aos domingos. Deixe vazio para não limitar.")}</p>
    <ul class="alerts watch">${ms.map(m => { const t = alertTopic(m); return `<li><b>${esc(m.brand)} ${esc(m.model)}</b>
      <div class="wl">${f(t, "max_price", L("any", "qualquer"), L(`Up to ${sym}`, `Até ${sym}`))}${f(t, "max_km", L("any", "qualquer"), L("Up to km", "Até km"))}${f(t, "min_year", L("any", "qualquer"), L("From year", "A partir de"))}</div>
      ${m.daily ? `<label class="wa"><input type="checkbox" data-w="${esc(t)}|auto"${(w.models[t] || {}).auto ? " checked" : ""}> ${L("Automatics too", "Automáticos também")}</label>` : ""}</li>`; }).join("")}</ul>
    <label class="wa"><input type="checkbox" data-w="|weekly"${w.weekly ? " checked" : ""}> ${L("Sunday summary: ads for sale, median price, new and sold", "Resumo de domingo: à venda, preço mediano, novos e vendidos")}</label>
    <p><a class="primary" id="watchSave" href="${esc(watchFileURL(ms))}" target="_blank" rel="noopener">${L("Save on GitHub", "Salvar no GitHub")}</a></p>
    <p class="fine">${L("GitHub opens with the file filled in: tap Commit changes. It applies from the next daily update. Change a limit? Save again: the newest file counts.",
      "O GitHub abre com o arquivo pronto: toque em Commit changes. Vale a partir da próxima atualização diária. Mudou um limite? Salve de novo: o arquivo mais novo vale.")}${w.saved ? ` ${L("Last saved", "Salvo por último")} ${fmtShort(w.saved)}.` : ""}</p>
    <ul class="alerts"><li><span><b>${L("Your alert", "Seu alerta")}</b><small>${esc(w.topic)}</small></span>
      <a class="chip" href="ntfy://ntfy.sh/${esc(w.topic)}">${L("Subscribe", "Assinar")}</a>
      <button class="chip" type="button" data-copy="${esc(w.topic)}">${L("Copy", "Copiar")}</button></li></ul>`;
}
document.addEventListener("input", e => {
  const el = e.target.closest && e.target.closest("[data-w]");
  if (!el) return;
  const w = myWatch(), [t, k] = el.dataset.w.split("|");
  if (!t) w[k] = el.checked;
  else {
    const m = w.models[t] = w.models[t] || {};
    if (el.type === "checkbox") m[k] = el.checked;
    else { const v = parseInt(el.value.replace(/\D/g, ""), 10); if (v) m[k] = v; else delete m[k]; }
  }
  lsSet(watchKey(), w);
  const a = document.getElementById("watchSave");
  if (a) a.href = watchFileURL(garageKeys().map(k2 => modelsHere().get(k2)).filter(Boolean));
});
document.addEventListener("click", e => {
  if (e.target.closest && e.target.closest("#watchSave")) { const w = myWatch(); w.saved = new Date().toISOString(); lsSet(watchKey(), w); }
});
// Since your last visit: new ads and price cuts among the starred cars
const visitKey = () => "cw-visit-" + COUNTRY;
function inGarage(c) {
  const n = DATA.names.find(x => x.name === c.name);
  if (!n) return false;
  const e = garageList().find(x => x.k === mKey(n));
  return !!e && (!e.g || e.g.includes(c.name));
}
function sinceVisit() {
  const day = lsGet(visitKey(), null);
  if (!day) { lsSet(visitKey(), DATA.updated.slice(0, 10)); return null; }
  const out = [];
  for (const c of DATA.cars) {
    if (!inGarage(c)) continue;
    if (c.first_seen > day && !lateFind(c)) out.push({c, cut: false, txt: L("new", "novo")});
    else if (c.hist && c.hist.length > 1) {
      const [d1, p1] = c.hist[c.hist.length - 1], p0 = c.hist[c.hist.length - 2][1];
      if (d1 > day && p1 < p0) out.push({c, cut: true, txt: `${money(p0)} → ${money(p1)}`});
    }
  }
  return {day, out};
}
function visitNote() {
  const v = sinceVisit();
  try { navigator.setAppBadge && (v && v.out.length ? navigator.setAppBadge(v.out.length) : navigator.clearAppBadge()); } catch (e) {}
  if (!v || !v.out.length) return "";
  const nNew = v.out.filter(x => !x.cut).length, nCut = v.out.length - nNew;
  return `<div class="visit" role="status"><span>${L("Since", "Desde")} ${fmtShort(v.day)}: <b>${[nNew ? `${nNew} ${L(nNew === 1 ? "new ad" : "new ads", nNew === 1 ? "anúncio novo" : "anúncios novos")}` : "",
      nCut ? `${nCut} ${L(nCut === 1 ? "price cut" : "price cuts", nCut === 1 ? "baixa de preço" : "baixas de preço")}` : ""].filter(Boolean).join(L(" and ", " e "))}</b> ${L("in your garage.", "na sua garagem.")}</span>
    <button type="button" data-visit>${L("Show", "Ver")}</button><button type="button" class="x" data-visit-x aria-label="${L("Mark as seen", "Marcar como visto")}">${ICON.x}</button></div>`;
}
function visitSheet() {
  const v = sinceVisit();
  lsSet(visitKey(), DATA.updated.slice(0, 10));
  openSheet(`<h2>${L("Since your last visit", "Desde sua última visita")}</h2>
    <p class="sub">${L(`Starred cars, since ${fmtDate(v.day)}.`, `Carros marcados, desde ${fmtDate(v.day)}.`)}</p>
    <ul class="rows">${v.out.map(x => carRow(x.c, `${esc(x.c.name)}, ${x.txt}`)).join("")}</ul>`, L("Since your last visit", "Desde sua última visita"));
  render();
}
