"use strict";
// ---------- prices tab: market analysis per model ----------
const qtl = (v, p) => {
  const s = v.filter(x => x != null && !Number.isNaN(x)).sort((a, b) => a - b);
  if (!s.length) return null;
  const i = (s.length - 1) * p, lo = Math.floor(i), hi = Math.min(lo + 1, s.length - 1);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
};
const medv = v => qtl(v, .5);
const pctTxt = (x, digits = 0) => (Math.round(Math.abs(x) * 10 ** (digits + 2)) === 0 ? "" : x > 0 ? "+" : "−") + dec(Math.abs(x * 100), digits) + "%";
const pctAbs = x => dec(Math.abs(x * 100), 0) + "%";    // "6%" when the words say the direction
const kmTick = v => v >= 1000 ? dec(v / 1000, 0) + L("k", " mil") : String(v);
const fmtShort = iso => fmtDate(iso, false);
function niceDomain(lo, hi, n = 4) {            // round ends and ticks for an axis
  if (hi <= lo) hi = lo + 1;
  const raw = (hi - lo) / n, p = 10 ** Math.floor(Math.log10(raw)), m = raw / p;
  const step = (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
  const a = Math.floor(lo / step) * step, b = Math.ceil(hi / step) * step, t = [];
  for (let v = a; v <= b + step / 2; v += step) t.push(Math.round(v * 1e6) / 1e6);
  return [a, b, t];
}
const YEAR_RAMP = ["#1c5cab", "#2a78d6", "#5598e7", "#86b6ef", "#b7d3f6"];   // older -> newer (lighter on the dark surface)
const yearColor = (y, lo, hi) => hi <= lo ? YEAR_RAMP[2] : YEAR_RAMP[Math.round((y - lo) / (hi - lo) * (YEAR_RAMP.length - 1))];
const VIZ = {blue: "#3987e5", red: "#e66767", grid: "#29313c", fair: "#8d97a5"};
const mkOf = name => {
  const n = DATA.names.find(x => x.name === name);
  return n ? n.family + (AUTO ? "|auto" : "") : null;
};
const sinceTxt = () => DATA.baseline ? fmtDate(DATA.baseline) : "";
const siteDays = cars => cars.filter(c => c.days_src !== "tracked" && c.days != null).map(c => c.days);   // listing dates only
const fence = v => {                             // axis range that ignores a few extreme values
  const a = qtl(v, .25), b = qtl(v, .75), r = (b - a) || Math.abs(b) * .1 || 1;
  return [Math.max(qtl(v, 0), a - 2.5 * r), Math.min(qtl(v, 1), b + 2.5 * r)];
};
const thin = (ts, max = 4) => ts.length <= max ? ts : ts.filter((_, i) => i % Math.ceil(ts.length / max) === 0);
let ANA = {};                                    // tap targets of the charts on screen

function anaSection(title, sub, body) {
  return `<section class="ana"><h2>${title}</h2>${sub ? `<p class="sub">${sub}</p>` : ""}${body}</section>`;
}
function carRow(c, extra) {
  return `<li><button type="button" data-car="${esc(c.id)}"><span>${esc([c.year, c.trim].filter(Boolean).join(" "))}, ${kmFmt(c.km)}</span>
    <b>${money(c.price)}</b><span class="m wide">${esc(c.place || "")}${c.place && extra ? ": " : ""}${extra}</span></button></li>`;
}
function dealTxt(vs) {
  return vs == null ? "" : vs > .02 ? `${Math.round(vs * 100)}% ${L("under fair", "abaixo do justo")}`
       : vs < -.02 ? `${Math.round(-vs * 100)}% ${L("over fair", "acima do justo")}` : L("about fair", "preço justo");
}

// KPI tiles
function locCard(here, total, what, cars) {             // what the location filter is doing, and a wider radius when it's thin
  const next = RADII.find(r => r > (LOC.radius || 0));
  const thinTxt = here < 5 && next ? `<button class="linkbtn" type="button" data-radius="${next}">${L(`Widen to ${next} km`, `Ampliar para ${next} km`)}</button>` : "";
  return `<section class="ana loc-card"><h2>${L("Near", "Perto de")} ${esc(LOC.active.name)}</h2>
    <p class="sub">${LOC.radius ? L(`Within ${LOC.radius} km`, `Até ${LOC.radius} km`) : L("That town only", "Só a cidade")}: ${nf(here)} ${L("of", "de")} ${nf(total)} ${what}.
      ${here < 5 ? L(" Few ads here: the charts show the rest of Canada in grey for comparison.", " Poucos anúncios aqui: os gráficos mostram o resto do Brasil em cinza para comparar.") : ""}</p>
    ${LOCAL ? `<p><b>${L("Prices here", "Preços aqui")}: ${localTxt(cars)}</b>, ${L("same model, km and year", "mesmo modelo, km e ano")}.
      ${L("Fair prices, % and scores below use the local level.", "Preço justo, % e notas abaixo usam o nível local.")}</p>` : ""}${thinTxt}</section>`;
}
function kpis(cars, nat) {                       // nat: every car of the model in Brazil, when cars are the local ones
  const prices = cars.map(c => c.price), kms = cars.map(c => c.km), days = siteDays(cars);
  const weekAgo = new Date(Date.now() - 7 * DAY).toISOString().slice(0, 10);
  const fresh = cars.filter(c => c.first_seen > (DATA.baseline || "") && c.first_seen >= weekAgo && !lateFind(c)).length;
  const tracked7 = DATA.baseline && DATA.baseline <= weekAgo;
  const old60 = days.length ? days.filter(v => v > 60).length / days.length : null;
  const tile = (label, value, note) => `<div class="kpi"><small>${label}</small><b>${value}</b><span>${note}</span></div>`;
  const br = L("Canada", "Brasil");
  if (nat) {
    const nd = siteDays(nat);
    return `<div class="kpis">
      ${tile(L("On sale here", "À venda aqui"), nf(cars.length), `${br}: ${nf(nat.length)}`)}
      ${tile(L("Median price", "Preço mediano"), cars.length ? money(medv(prices)) : "–", `${br}: ${money(medv(nat.map(c => c.price)))}`)}
      ${tile(L("Median km", "Km mediano"), cars.length ? kmFmt(Math.round(medv(kms) ?? 0)) : "–", `${br}: ${kmFmt(Math.round(medv(nat.map(c => c.km)) ?? 0))}`)}
      ${tile(L("Median time listed", "Tempo anunciado (mediana)"), days.length ? `${Math.round(medv(days))} ${L("days", "dias")}` : "–",
             nd.length ? `${br}: ${Math.round(medv(nd))} ${L("days", "dias")}` : "")}
    </div>`;
  }
  return `<div class="kpis">
    ${tile(L("On sale", "À venda"), nf(cars.length), tracked7 ? L(`${fresh} new in 7 days`, `${fresh} ${fresh === 1 ? "novo" : "novos"} em 7 dias`) : L(`tracked since ${sinceTxt()}`, `acompanhando desde ${sinceTxt()}`))}
    ${tile(L("Median price", "Preço mediano"), money(medv(prices)), `${L("middle half", "metade central")}: ${kShort(qtl(prices, .25))} – ${kShort(qtl(prices, .75))}`)}
    ${tile(L("Median km", "Km mediano"), kmFmt(Math.round(medv(kms) ?? 0)), `${L("middle half", "metade central")}: ${kmTick(Math.round(qtl(kms, .25) ?? 0))} – ${kmFmt(Math.round(qtl(kms, .75) ?? 0))}`)}
    ${tile(L("Median time listed", "Tempo anunciado (mediana)"), days.length ? `${Math.round(medv(days))} ${L("days", "dias")}` : "–",
           old60 != null ? L(`${Math.round(old60 * 100)}% over 60 days`, `${Math.round(old60 * 100)}% há mais de 60 dias`)
                         : L("no listing dates on these sites", "os sites não mostram a data"))}
  </div>`;
}
// Price against km, coloured by year, with the fair-price line for the typical year
function scatter(cars, mk, here) {               // here: the local cars (coloured); the rest of Brazil in grey behind them
  const pts = cars.filter(c => c.km != null && c.price);
  if (pts.length < 4) return "";
  const W = 340, H = 236, PL = 54, PR = 10, PT = 10, PB = 26;
  const [x0, x1, tx] = niceDomain(0, fence(pts.map(c => c.km))[1], 4);
  const [y0, y1, ty] = niceDomain(...fence(pts.map(c => c.price)), 4);
  const X = v => PL + (v - x0) / (x1 - x0) * (W - PL - PR), Y = v => PT + (y1 - v) / (y1 - y0) * (H - PT - PB);
  const years = pts.map(c => c.year).filter(Boolean), ylo = Math.min(...years), yhi = Math.max(...years);
  const inside = c => c.km >= x0 && c.km <= x1 && c.price >= y0 && c.price <= y1;
  const hereIds = here ? new Set(here.map(c => c.id)) : null;
  const front = pts.filter(c => inside(c) && (!hereIds || hereIds.has(c.id))).sort((a, b) => (a.year || 0) - (b.year || 0));
  const back = hereIds ? pts.filter(c => inside(c) && !hereIds.has(c.id)) : [];
  const r = front.length > 500 ? 3 : here ? 5 : 4;
  ANA.scatter = [...back, ...front].map(c => ({id: c.id, x: X(c.km), y: Y(c.price), front: !hereIds || hereIds.has(c.id)}));
  const m = DATA.market?.[mk]?.model, yr = Math.round(medv(years));
  const convShare = pts.filter(c => c.body === "conv").length / pts.length;
  const lv = here ? localLv(mk) : 0;
  let fair = "", band = "";
  const byDeal = (state.scatCol || "deal") === "deal";
  if (m) {
    const f = km => Math.exp(logFair(m, yr, km, convShare > .5) + lv);
    const seg = [], up = [], dn = [], g = dealCuts(mk).good, cy = p => Y(Math.max(y0, Math.min(y1, p))).toFixed(1);
    for (let i = 0; i <= 24; i++) {
      const k = x0 + (x1 - x0) * i / 24, p = f(k);
      if (p >= y0 && p <= y1) seg.push(`${X(k).toFixed(1)},${Y(p).toFixed(1)}`);
      up.push(`${X(k).toFixed(1)},${cy(p * (1 + g))}`); dn.unshift(`${X(k).toFixed(1)},${cy(p * (1 - g))}`);
    }
    if (seg.length > 1) fair = `<polyline points="${seg.join(" ")}" fill="none" stroke="${VIZ.fair}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
    band = `<polygon points="${up.concat(dn).join(" ")}" fill="${VIZ.fair}" opacity=".16"/>`;
  }
  const grid = ty.map(v => `<line x1="${PL}" x2="${W - PR}" y1="${Y(v)}" y2="${Y(v)}" stroke="${VIZ.grid}"/><text x="${PL - 6}" y="${Y(v) + 4}" text-anchor="end">${kShort(v)}</text>`).join("")
    + tx.map(v => `<text x="${X(v)}" y="${H - 8}" text-anchor="middle">${kmTick(v)}</text>`).join("");
  const bg = back.map(c => `<circle cx="${X(c.km).toFixed(1)}" cy="${Y(c.price).toFixed(1)}" r="${back.length > 500 ? 2.5 : 3}" fill="#3a4350"/>`).join("");
  const dotCol = c => byDeal ? DEAL_COL[dealC(c)] || VIZ.fair : yearColor(c.year, ylo, yhi);
  const dots = front.map(c => `<circle cx="${X(c.km).toFixed(1)}" cy="${Y(c.price).toFixed(1)}" r="${r}" fill="${dotCol(c)}" stroke="var(--surface)" stroke-width="${r > 3 ? 2 : 1}"/>`).join("");
  const hidden = (here || pts).filter(c => !inside(c)).length;
  const ys = []; for (let y = ylo; y <= yhi; y++) ys.push(y);
  const present = DEAL_ORDER.filter(k => front.some(c => dealC(c) === k));
  const legend = `<div class="minisw" role="group" aria-label="${L("Dot colour", "Cor dos pontos")}"><span>${L("Colour:", "Cor:")}</span>
      <button type="button" data-scatcol="deal" aria-pressed="${byDeal}">${L("price label", "preço")}</button><button type="button" data-scatcol="year" aria-pressed="${!byDeal}">${L("year", "ano")}</button></div>
    <div class="legend">${byDeal ? present.map(k => `<i style="background:${DEAL_COL[k]}"></i>${L(...DEAL_SHORT[k])}`).join(" ")
      : `${here ? L("Here, by year", "Aqui, por ano") : L("Year", "Ano")}: ${(ys.length > 6 ? [ylo, Math.round((ylo + yhi) / 2), yhi] : ys).map(y => `<i style="background:${yearColor(y, ylo, yhi)}"></i>${y}`).join(" ")}`}
    ${here ? `<i style="background:#3a4350;margin-left:10px"></i>${L("rest of Canada", "resto do Brasil")}` : ""}
    ${fair ? `<span class="ln"></span>${here && LOCAL ? L(`local fair price, ${yr}`, `preço justo local, ${yr}`) : L(`fair price for a ${yr}`, `preço justo de um ${yr}`)}<i class="bandkey"></i>${L("fair range", "faixa justa")}` : ""}</div>`;
  return `${legend}<svg class="viz" id="scat" viewBox="0 0 ${W} ${H}" role="img" aria-label="${L("Asking price against km", "Preço pedido por km")}">
    ${grid}${band}${bg}${dots}${fair}<circle id="scatSel" r="7" fill="none" stroke="var(--text)" stroke-width="2" visibility="hidden"/></svg>
    <div class="readout" id="scatOut">${L("Tap a dot to see that car.", "Toque num ponto para ver o carro.")}${hidden ? ` <span class="m">(${hidden} ${L("outside the scale", "fora da escala")})</span>` : ""}</div>`;
}
// What moves the price: km, year, convertible (from the fair-price fit)
function movers(cars, mk) {
  const m = DATA.market?.[mk]?.model;
  if (!m) return "";
  const mid = medv(cars.map(c => c.year).filter(Boolean)), p = medv(cars.map(c => c.price)), km = Math.exp(m[1]) - 1;
  const yr = Math.exp(m[2] + (m[5] ? m[5] * (mid - m[6]) / 50 : 0)) - 1;           // around the typical year, for a curved model
  const lines = [];
  lines.push(Math.abs(km) < .005
    ? L(`<b>Km barely moves the asking price</b>: under 0.5% per 10,000 km. Lower km at the same price is the better buy.`,
        `<b>A km quase não muda o preço pedido</b>: menos de 0,5% a cada 10 mil km. Km mais baixa pelo mesmo preço é o melhor negócio.`)
    : L(`<b>Each 10,000 km more: ${pctTxt(km, 1)}</b> (about ${money(Math.abs(km * p))})`,
        `<b>Cada 10 mil km a mais: ${pctTxt(km, 1)}</b> (cerca de ${money(Math.abs(km * p))})`));
  lines.push(L(`<b>Each year newer: ${pctTxt(yr, 1)}</b> (about ${money(Math.abs(yr * p))})`,
               `<b>Cada ano mais novo: ${pctTxt(yr, 1)}</b> (cerca de ${money(Math.abs(yr * p))})`));
  if (LOC.active && LOCAL)
    lines.push(L(`<b>Near ${esc(LOC.active.name)}:</b> ${levelTxt(localLv(mk))} for the same car`,
                 `<b>Perto de ${esc(LOC.active.name)}:</b> ${levelTxt(localLv(mk))} para o mesmo carro`));
  if (Math.abs(convOf(m)) > .005 && cars.some(c => c.body === "conv") && cars.some(c => c.body !== "conv"))
    lines.push(L(`<b>Convertible: ${pctTxt(Math.exp(convOf(m)) - 1, 1)}</b> against a fixed roof`,
                 `<b>Conversível: ${pctTxt(Math.exp(convOf(m)) - 1, 1)}</b> em relação ao teto fixo`));
  return `<ul class="facts-list">${lines.map(l => `<li>${l}</li>`).join("")}</ul>`;
}

// Price by model year: middle half (bar) and median (dot)
function byYear(cars, here, mk) {                 // here: local cars; Brazil's median then shows as a grey tick
  const group = cs => { const g = {}; cs.forEach(c => { if (c.year) (g[c.year] = g[c.year] || []).push(c.price); }); return g; };
  const g = group(cars), h = here ? group(here) : null, main = h || g;
  const ys = Object.keys(g).map(Number).sort((a, b) => b - a);
  if (ys.length < 2) return "";
  const W = 340, RH = 28, PL = 84, PR = 100, PT = 4;
  const S = mk ? yearSteps(cars, mk) : null, stepTxt = {};
  if (S) S.steps.forEach(s => stepTxt[s.y] = [s.step, S.best.includes(s) ? "best" : S.jumps.includes(s) ? "jump" : ""]);
  const all = ys.flatMap(y => [qtl(g[y], .25), qtl(g[y], .75), ...(h && h[y] ? [qtl(h[y], .25), qtl(h[y], .75)] : [])]);
  const [x0, x1, tx0] = niceDomain(Math.min(...all), Math.max(...all), 3);
  const tx = thin(tx0, 3);
  const X = v => PL + (v - x0) / (x1 - x0) * (W - PL - PR);
  const H = PT + ys.length * RH + 20;
  const rows = ys.map((y, i) => {
    const v = main[y] || [], cy = PT + i * RH + RH / 2;
    const tick = h ? `<rect x="${(X(medv(g[y])) - 1).toFixed(1)}" y="${cy - 7}" width="2" height="14" rx="1" fill="${VIZ.fair}"/>` : "";
    const st = stepTxt[y], stepEl = st ? `<rect x="38" y="${cy - 9}" width="40" height="18" rx="6" fill="${st[1] === "best" ? "rgba(47,156,102,.35)" : st[1] === "jump" ? "rgba(201,138,69,.3)" : "rgba(105,113,125,.25)"}"/>
      <text x="58" y="${cy + 4}" text-anchor="middle" style="fill:var(--text);font-size:11px">${pctTxt(st[0])}</text>` : "";
    if (!v.length) return `<text x="0" y="${cy + 4}" class="vl">${y}</text>${stepEl}${tick}<text x="${W}" y="${cy + 4}" text-anchor="end">${L("none here", "nenhum aqui")}</text>`;
    const a = qtl(v, .25), b = qtl(v, .75), m = medv(v);
    return `<text x="0" y="${cy + 4}" class="vl">${y}</text>${stepEl}
      ${v.length >= 3 ? `<rect x="${X(a).toFixed(1)}" y="${cy - 3}" width="${Math.max(6, X(b) - X(a)).toFixed(1)}" height="6" rx="3" fill="#1c5cab"/>` : ""}
      ${tick}<circle cx="${X(m).toFixed(1)}" cy="${cy}" r="5" fill="#b7d3f6" stroke="var(--surface)" stroke-width="2"/>
      <text x="${W}" y="${cy + 4}" text-anchor="end"><tspan class="vl">${kShort(m)}</tspan> (${v.length})</text>`;
  }).join("");
  const axis = tx.map(v => `<line x1="${X(v)}" x2="${X(v)}" y1="${PT}" y2="${H - 18}" stroke="${VIZ.grid}"/><text x="${X(v)}" y="${H - 4}" text-anchor="middle">${kShort(v)}</text>`).join("");
  return `${h ? `<div class="legend"><i style="background:#b7d3f6"></i>${L("median here", "mediana aqui")}<span class="ln" style="width:2px;height:12px"></span>${L("median in Canada", "mediana no Brasil")}</div>` : ""}
    <svg class="viz" viewBox="0 0 ${W} ${H}" role="img" aria-label="${L("Price by model year", "Preço por ano-modelo")}">${axis}${rows}</svg>
    ${S && S.steps.length ? `<p class="fine">${L("Tag: how much more than the year before, for the same km and version. Green: best value; amber: a big jump.",
                                                  "Etiqueta: quanto custa a mais que o ano anterior, com a mesma km e versão. Verde: melhor custo-benefício; laranja: um salto grande.")}</p>` : ""}`;
}
// Time on the market: ads by days listed, and what old ads ask against new ones
function timeListed(cars, nat) {
  const B = [[0, 15, "0–15"], [16, 30, "16–30"], [31, 60, "31–60"], [61, 90, "61–90"], [91, 180, "91–180"], [181, 1e9, "180+"]];
  const withDays = cars.filter(c => c.days_src !== "tracked" && c.days != null);
  if (withDays.length < 5) return `<p class="none">${L("Too few ads show their listing date.", "Poucos anúncios mostram a data de publicação.")}</p>`;
  const n = B.map(([a, b]) => withDays.filter(c => c.days >= a && c.days <= b).length), max = Math.max(...n, 1);
  const W = 340, H = 150, PT = 18, PB = 22, slot = W / B.length, bw = 24;
  const cols = B.map(([, , lab], i) => {
    const h = n[i] / max * (H - PT - PB), x = i * slot + (slot - bw) / 2, y = H - PB - h;
    return `${n[i] ? `<path d="M${x},${H - PB} V${y + 4} q0,-4 4,-4 h${bw - 8} q4,0 4,4 V${H - PB} Z" fill="${VIZ.blue}"/>` : ""}
      <text x="${x + bw / 2}" y="${y - 5}" text-anchor="middle" class="vl">${n[i]}</text>
      <text x="${x + bw / 2}" y="${H - 6}" text-anchor="middle">${lab}</text>`;
  }).join("");
  const fresh = withDays.filter(c => c.days <= 30 && c.vs_fair != null).map(c => -c.vs_fair);
  const stale = withDays.filter(c => c.days > 60 && c.vs_fair != null).map(c => -c.vs_fair);
  let note = "";
  if (fresh.length >= 5 && stale.length >= 5) {
    const f = medv(fresh), s = medv(stale), rel = v => Math.abs(v) < .005 ? L("about the fair price", "perto do preço justo")
      : `${pctAbs(v)} ${v > 0 ? L("over fair", "acima do justo") : L("under fair", "abaixo do justo")}`;
    note = `<p>${L(`Ads listed over 60 days ask ${rel(s)}; ads up to 30 days old, ${rel(f)}.`,
                   `Anúncios com mais de 60 dias pedem ${rel(s)}; os de até 30 dias, ${rel(f)}.`)}
      ${s - f > .02 ? L(" Older ads usually have more room to negotiate.", " Os mais antigos costumam ter mais margem para negociar.") : ""}</p>`;
  }
  const without = cars.length - withDays.length;
  if (nat) {
    const nd = siteDays(nat);
    if (nd.length) note += `<p>${L(`Median here: ${Math.round(medv(withDays.map(c => c.days)))} days; Canada: ${Math.round(medv(nd))} days.`,
                                    `Mediana aqui: ${Math.round(medv(withDays.map(c => c.days)))} dias; Brasil: ${Math.round(medv(nd))} dias.`)}</p>`;
  }
  return `<svg class="viz" viewBox="0 0 ${W} ${H}" role="img" aria-label="${L("Ads by days listed", "Anúncios por dias à venda")}">
    <line x1="0" x2="${W}" y1="${H - PB}" y2="${H - PB}" stroke="${VIZ.grid}"/>${cols}</svg>${note}
    ${without ? `<p class="fine">${L(`${without} ads have no listing date on their site and are left out.`,
                                    `${without} anúncios não têm data de publicação no site e ficam de fora.`)}</p>` : ""}`;
}

// Price changes since tracking began
function priceCuts(cars) {
  const ch = cars.filter(c => c.hist && c.hist.length > 1);
  const cut = ch.filter(c => c.hist.some(([, p], i) => i && p < c.hist[i - 1][1]));
  if (!ch.length) return `<p class="none">${L(`No price changes since ${sinceTxt()}, when tracking began. They show here as sellers change prices.`,
                                              `Nenhuma mudança de preço desde ${sinceTxt()}, quando o acompanhamento começou. Elas aparecem aqui conforme os vendedores mudam os preços.`)}</p>`;
  const total = cut.map(c => c.price / c.hist[0][1] - 1);
  const recent = ch.map(c => ({c, d: c.hist[c.hist.length - 1][0], from: c.hist[c.hist.length - 2][1]}))
    .sort((a, b) => b.d.localeCompare(a.d)).slice(0, 6);
  return `<p>${L(`<b>${cut.length} of ${cars.length} ads (${Math.round(cut.length / cars.length * 100)}%)</b> cut their price since ${sinceTxt()}`,
                 `<b>${cut.length} de ${cars.length} anúncios (${Math.round(cut.length / cars.length * 100)}%)</b> baixaram o preço desde ${sinceTxt()}`)}${total.length
      ? L(`, by a median ${pctTxt(medv(total), 1)}.`, `, em mediana ${pctTxt(medv(total), 1)}.`) : "."}</p>
    <h3>${L("Latest changes", "Últimas mudanças")}</h3>
    <ul class="rows">${recent.map(({c, d, from}) => carRow(c, `${money(from)} → ${money(c.price)} (${pctTxt(c.price / from - 1, 1)}), ${fmtShort(d)}`)).join("")}</ul>`;
}

// Sold prices over time (Bring a Trailer, half-years): median line over the middle-half band
function soldTrend(mk) {
  const h = DATA.sold_hist?.[(mk || "").split("|")[0]];
  if (!h || h.length < 2) return "";
  const W = 340, H = 150, PL = 46, PR = 14, PT = 12, PB = 24;
  const [y0, y1, ty] = niceDomain(Math.min(...h.map(x => x[2])), Math.max(...h.map(x => x[3])), 3);
  const X = i => PL + i / (h.length - 1) * (W - PL - PR), Y = v => PT + (y1 - v) / (y1 - y0) * (H - PT - PB);
  const band = h.map((x, i) => `${X(i).toFixed(1)},${Y(x[3]).toFixed(1)}`).join(" ") + " "
             + h.map((x, i) => `${X(i).toFixed(1)},${Y(x[2]).toFixed(1)}`).reverse().join(" ");
  const lab = x => x[0].slice(2, 4) + " " + x[0].slice(5);
  const last = h.length - 1, chg = h[last][1] / h[0][1] - 1;
  const svg = `<svg class="viz" viewBox="0 0 ${W} ${H}" role="img" aria-label="${L("Median sold price by half-year", "Preço de venda mediano por semestre")}">
    ${ty.map(v => `<line x1="${PL}" x2="${W - PR}" y1="${Y(v)}" y2="${Y(v)}" stroke="${VIZ.grid}"/><text x="${PL - 6}" y="${Y(v) + 4}" text-anchor="end">${kShort(v)}</text>`).join("")}
    <polygon points="${band}" fill="${VIZ.blue}" opacity=".18"/>
    <polyline points="${h.map((x, i) => `${X(i).toFixed(1)},${Y(x[1]).toFixed(1)}`).join(" ")}" fill="none" stroke="${VIZ.blue}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    ${h.map((x, i) => `<g><circle cx="${X(i)}" cy="${Y(x[1])}" r="${i === last ? 4 : 3}" fill="${VIZ.blue}" stroke="var(--surface)" stroke-width="2"/>
      <circle cx="${X(i)}" cy="${Y(x[1])}" r="14" fill="transparent"><title>${esc(x[0])}: ${money(x[1])} ${L("median", "mediana")}, ${x[4]} ${L("sold", "vendidos")}, ${Math.round(x[5] * 100)}% ${L("manual", "manuais")}</title></circle></g>`).join("")}
    ${h.map((x, i) => i % Math.ceil(h.length / 4) && i !== last ? "" : `<text x="${X(i)}" y="${H - 6}" text-anchor="${i === 0 ? "start" : i === last ? "end" : "middle"}">${lab(x)}</text>`).join("")}</svg>`;
  return anaSection(L("Sold prices over time", "Preços de venda ao longo do tempo"),
    L("Bring a Trailer results for this generation, in CAD. Line: median sale each half-year. Band: the middle half of the sales.",
      "Resultados do Bring a Trailer desta geração, em CAD. Linha: venda mediana por semestre. Faixa: a metade central das vendas."),
    svg + `<p class="fine">${L(`Median ${money(h[0][1])} in ${lab(h[0])}, ${money(h[last][1])} in ${lab(h[last])} (${pctTxt(chg, 1)}), from ${h.reduce((a, x) => a + x[4], 0)} sales. The mix of km, condition and gearbox changes between halves, so read it as a direction, not an exact price.`,
      `Mediana de ${money(h[0][1])} em ${lab(h[0])}, ${money(h[last][1])} em ${lab(h[last])} (${pctTxt(chg, 1)}), de ${h.reduce((a, x) => a + x[4], 0)} vendas. A mistura de km, estado e câmbio muda entre semestres, então leia como tendência, não como preço exato.`)}</p>`);
}

// Weekly market: price level against today's fair price, and ads on sale (two charts, one scale each)
function trend(mk) {
  const w = (DATA.market?.[mk]?.weeks || []).filter(x => x[2] != null);
  const newN = w.reduce((a, x) => a + x[3], 0), goneN = w.reduce((a, x) => a + x[4], 0);
  const flow = L(`${newN} new ${newN === 1 ? "ad" : "ads"}, ${goneN} left`,
                 `${newN} ${newN === 1 ? "anúncio novo" : "anúncios novos"}, ${goneN} ${goneN === 1 ? "saiu" : "saíram"}`);
  if (w.length < 3) return `<p class="none">${L(`The weekly charts appear after 3 weeks of data. Since ${sinceTxt()}: ${flow}.`,
                                                `Os gráficos semanais aparecem com 3 semanas de dados. Desde ${sinceTxt()}: ${flow}.`)}</p>`;
  const W = 340, H = 130, PL = 40, PR = 44, PT = 14, PB = 22;
  const lv = w.map(x => x[2] / w[0][2] - 1);
  const [y0, y1, ty] = niceDomain(Math.min(...lv, 0), Math.max(...lv, 0), 3);
  const X = i => PL + i / (w.length - 1) * (W - PL - PR), Y = v => PT + (y1 - v) / (y1 - y0) * (H - PT - PB);
  const line = lv.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
  const last = lv.length - 1;
  const lineSvg = `<svg class="viz" viewBox="0 0 ${W} ${H}" role="img" aria-label="${L("Price level by week", "Nível de preço por semana")}">
    ${ty.map(v => `<line x1="${PL}" x2="${W - PR}" y1="${Y(v)}" y2="${Y(v)}" stroke="${VIZ.grid}"/><text x="${PL - 6}" y="${Y(v) + 4}" text-anchor="end">${pctTxt(v)}</text>`).join("")}
    <polyline points="${line}" fill="none" stroke="${VIZ.blue}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${X(last)}" cy="${Y(lv[last])}" r="4" fill="${VIZ.blue}" stroke="var(--surface)" stroke-width="2"/>
    <text x="${X(last) + 8}" y="${Y(lv[last]) + 4}" class="vl">${pctTxt(lv[last], 1)}</text>
    <text x="${PL}" y="${H - 5}">${fmtShort(w[0][0])}</text><text x="${W - PR}" y="${H - 5}" text-anchor="end">${fmtShort(w[last][0])}</text></svg>`;
  const n = w.map(x => x[1]), nmax = Math.max(...n, 1), slot = (W - PL - PR) / w.length, bw = Math.min(24, slot - 2);
  const cols = `<svg class="viz" viewBox="0 0 ${W} 96" role="img" aria-label="${L("Ads on sale by week", "Anúncios à venda por semana")}">
    <line x1="${PL}" x2="${W - PR}" y1="74" y2="74" stroke="${VIZ.grid}"/>
    ${n.map((v, i) => { const h = v / nmax * 58, x = PL + i * slot + (slot - bw) / 2;
      return `<path d="M${x},74 V${74 - h + 3} q0,-3 3,-3 h${bw - 6} q3,0 3,3 V74 Z" fill="${VIZ.blue}"/>`; }).join("")}
    <text x="${PL + slot / 2}" y="90" text-anchor="middle">${n[0]}</text><text x="${PL + (w.length - .5) * slot}" y="90" text-anchor="middle" class="vl">${n[last]}</text></svg>`;
  return `<h3>${L("Asking prices against today's fair price, change since the first week", "Preço pedido em relação ao justo de hoje, variação desde a 1ª semana")}</h3>${lineSvg}
    <h3>${L("Ads on sale each week", "Anúncios à venda por semana")}</h3>${cols}
    <p class="fine">${L(`Since ${sinceTxt()}: ${flow}.`, `Desde ${sinceTxt()}: ${flow}.`)}</p>`;
}

// Ads that left (often sold)
function leftMarket(cars, mk) {
  const g = DATA.market?.[mk]?.gone;
  if (!g || !g.n) return `<p class="none">${L(`None has left yet since ${sinceTxt()}.`, `Nenhum saiu ainda desde ${sinceTxt()}.`)}</p>`;
  const act = medv(cars.filter(c => c.vs_fair != null).map(c => -c.vs_fair));
  const rel = v => v == null ? "" : Math.abs(v) < .005 ? L("about the fair price", "perto do preço justo")
    : `${pctAbs(v)} ${v > 0 ? L("over fair", "acima do justo") : L("under fair", "abaixo do justo")}`;
  return `<p>${L(`<b>${g.n} left</b> in the last 90 days`, `<b>${g.n} ${g.n === 1 ? "saiu" : "saíram"}</b> nos últimos 90 dias`)}${g.days != null
      ? L(`, after a median ${g.days} days on sale`, `, depois de ${g.days} ${g.days === 1 ? "dia" : "dias"} à venda (mediana)`) : ""}.</p>
    ${g.idx != null ? `<p>${L(`They were asking ${rel(g.idx - 1)}; the ads still on sale ask ${rel(act)}.`,
                               `Eles pediam ${rel(g.idx - 1)}; os que continuam à venda pedem ${rel(act)}.`)}</p>` : ""}
    ${g.cut_share ? `<p>${L(`${Math.round(g.cut_share * 100)}% had cut their price first${g.cut != null ? `, by a median ${pctTxt(g.cut, 1)}` : ""}.`,
                            `${Math.round(g.cut_share * 100)}% tinham baixado o preço antes${g.cut != null ? `, em mediana ${pctTxt(g.cut, 1)}` : ""}.`)}</p>` : ""}`;
}

// Price level by state or province for this model: diverging bars around the national fair price
const locUf = () => LOC.active ? LOC.active.name.split(",").pop().trim().toUpperCase() : null;   // state of the selected town
const REGION_NAME = {N: ["the North", "Norte"], NE: ["the Northeast", "Nordeste"], CO: ["the Centre-West", "Centro-Oeste"],
                     SE: ["the Southeast", "Sudeste"], S: ["the South", "Sul"],
                     W: ["the West"], P: ["the Prairies"], ON: ["Ontario"], QC: ["Quebec"], AT: ["the Atlantic provinces"]};
function divBars(rows, label, mark) {            // rows: [name, value (fraction) or null, n]; mark: a row name to point out
  if (!rows.length) return "";
  const W = 340, RH = 26, PL = 78, PR = 48, H = rows.length * RH + 6;
  const lim = Math.max(.05, ...rows.filter(r => r[1] != null).map(r => Math.abs(r[1])));
  const mid = PL + (W - PL - PR) / 2, half = (W - PL - PR) / 2;
  const bars = rows.map(([nm, v, n], i) => {
    const cy = 3 + i * RH + RH / 2, w = v == null ? 0 : Math.abs(v) / lim * half, x = v < 0 ? mid - w : mid;
    return `${nm === mark ? `<rect x="-6" y="${cy - RH / 2 + 1}" width="${W + 12}" height="${RH - 2}" rx="6" fill="var(--raised)"/>` : ""}<text x="0" y="${cy + 4}" class="vl">${esc(nm)}${nm === mark ? " ◂" : ""}</text><text x="${PL - 8}" y="${cy + 4}" text-anchor="end">${nf(n)}</text>
      ${w >= 1 ? `<rect x="${x.toFixed(1)}" y="${cy - 6}" width="${w.toFixed(1)}" height="12" rx="3" fill="${v < 0 ? VIZ.blue : VIZ.red}"/>` : ""}
      <text x="${W}" y="${cy + 4}" text-anchor="end" class="vl">${v == null ? "–" : pctTxt(v)}</text>`;
  }).join("");
  return `<svg class="viz" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}"><line x1="${mid}" x2="${mid}" y1="0" y2="${H}" stroke="${VIZ.fair}"/>${bars}</svg>
    <div class="legend"><i style="background:${VIZ.blue};border-radius:2px"></i>${L("cheaper than the national level", "mais barato que a média do Brasil")}
      <i style="background:${VIZ.red};border-radius:2px;margin-left:8px"></i>${L("more expensive", "mais caro")}</div>`;
}
function byState(cars, name) {
  const A = areasOf(kindOf(mkOf(name))), g = {};
  if (!A) return "";
  cars.forEach(c => { const uf = (c.place || "").split(",").pop().trim(); if (A.uf[uf] && c.vs_fair != null) (g[uf] = g[uf] || []).push(-c.vs_fair); });   // price / fair - 1
  const rows = Object.entries(g).filter(([, v]) => v.length >= 5).map(([uf, v]) => [uf, medv(v), v.length]).sort((a, b) => b[2] - a[2]).slice(0, 10);
  const uf0 = locUf();
  let note = "";
  if (uf0 && !rows.some(r => r[0] === uf0)) {    // the selected town's state is always shown, even with few ads
    const v = g[uf0] || [];
    rows.push([uf0, v.length ? medv(v) : null, v.length]);
    const lvAll = A.uf[uf0];
    note = v.length >= 5 ? "" : v.length
      ? L(`${uf0}: only ${v.length} ${v.length === 1 ? "ad" : "ads"} of this model, so its figure is rough.`,
          `${uf0}: só ${v.length} ${v.length === 1 ? "anúncio" : "anúncios"} deste modelo, então o valor é aproximado.`)
      : L(`No ${esc(name)} on sale in ${uf0} right now.`, `Nenhum ${esc(name)} à venda em ${uf0} agora.`);
    if (v.length < 5 && lvAll) note += L(` Across all models, ${uf0} prices are ${levelTxt(lvAll[0])}.`,
                                          ` Considerando todos os modelos, os preços em ${uf0} estão ${levelTxt(lvAll[0])}.`);
  }
  if (rows.length < 2 && !uf0) return "";
  return anaSection(L("By province", "Por estado"), L("Median asking price against the national fair price, same year and km. Provinces with 5+ ads; the number is how many.",
      "Preço pedido mediano em relação ao preço justo do Brasil, mesmo ano e km. Estados com 5+ anúncios; o número é quantos.")
      + (uf0 ? L(` ◂ marks ${uf0}, the selected town's province.`, ` ◂ marca ${uf0}, o estado da cidade escolhida.`) : ""),
    divBars(rows, L("Price by province", "Preço por estado"), uf0) + (note ? `<p>${note}</p>` : ""));
}

function bestDeals(cars, name) {                  // uses the local score and % while a town is selected
  const top = cars.filter(c => vsOf(c) != null).sort((a, b) => (scoreOf(b) ?? 0) - (scoreOf(a) ?? 0) || vsOf(b) - vsOf(a)).slice(0, 3);
  if (!top.length) return "";
  return anaSection(L("Best deals now", "Melhores negócios agora"),
    LOCAL ? L("Highest scores with the local fair price.", "Maiores notas com o preço justo local.") : L("Highest scores, national fair price.", "Maiores notas, preço justo do Brasil."),
    `<ul class="rows">${top.map(c => carRow(c, `${L("score", "nota")} ${scoreTxt(scoreOf(c))}, ${dealTxt(vsOf(c))}`)).join("")}</ul>
     <button class="linkbtn" type="button" data-golist="${esc(name)}">${L("See all in the list, best deals first", "Ver todos na lista, melhores negócios primeiro")}</button>`);
}
// "All": one row per model, and the price level by state for every model together
function overview(near) {                         // near: cars within the selected town's radius
  const brand = effBrand();                       // a brand chip picked: that brand's models only
  const list = brand ? DATA.names.filter(n => n.brand === brand)
    : [...DATA.names].sort((a, b) => (a.brand || "").localeCompare(b.brand || ""));
  const scope = (near || DATA.cars).filter(c => !brand || brandOf(c.name) === brand);
  let lastB = "";
  const rows = list.map(n => {
    const head = !brand && n.brand && n.brand !== lastB ? `<tr class="bh"><th colspan="5">${esc(lastB = n.brand)}</th></tr>` : "";
    const nat = DATA.cars.filter(c => c.name === n.name), cs = near ? near.filter(c => c.name === n.name) : nat;
    const days = siteDays(cs);
    const cut = cs.filter(c => c.hist && c.hist.some(([, p], i) => i && p < c.hist[i - 1][1])).length;
    return head + `<tr data-ana="${esc(n.name)}"><td><span class="dot" style="--c:${n.color}"></span>${esc(n.name)}</td><td>${nf(cs.length)}</td>
      ${near ? `<td class="m">${nf(nat.length)}</td>` : ""}
      <td>${cs.length ? kShort(medv(cs.map(c => c.price))) : "–"}</td><td>${days.length ? Math.round(medv(days)) : "–"}</td>
      ${near ? "" : `<td>${cs.length ? Math.round(cut / cs.length * 100) + "%" : "–"}</td>`}</tr>`;
  }).join("");
  let html = near ? locCard(near.length, DATA.cars.length, AUTO ? L("automatic cars", "carros automáticos") : L("cars", "carros"), scope.length ? scope : DATA.cars) : "";
  html += guideOverview(scope) + budgetCard(scope, "");
  html += anaSection(brand ? L(`${brand} models`, `Modelos ${brand}`) : L("All models", "Todos os modelos"), L("Tap a model for its full analysis.", "Toque num modelo para ver a análise completa."),
    `<table class="otab"><thead><tr><th>${L("Model", "Modelo")}</th><th>${near ? L("Here", "Aqui") : L("Ads", "Anúncios")}</th>
      ${near ? `<th>${L("Canada", "Brasil")}</th>` : ""}<th>${L("Median", "Mediana")}</th><th>${L("Days", "Dias")}</th>
      ${near ? "" : `<th>${L("Cut price", "Baixaram")}</th>`}</tr></thead><tbody>${rows}</tbody></table>
     <p class="fine">${near ? L("Median asking price and days listed of the ads here (days: ads with a site date only).",
                                "Preço pedido mediano e dias anunciado dos anúncios daqui (dias: só anúncios com data no site).")
       : `${L("Median asking price and median days listed (ads with a site date only). Cut price: share of ads that lowered their price since",
              "Preço pedido mediano e dias anunciado (mediana, só anúncios com data no site). Baixaram: parte dos anúncios que reduziram o preço desde")} ${sinceTxt()}.`}</p>`);
  const kind = AUTO ? "daily" : state.tileKind || "fun", A = areasOf(kind);
  if (A) {
    const uf0 = locUf(), both = !AUTO && !DATA.areas.uf && DATA.areas.daily && DATA.areas.fun;
    const st = Object.entries(A.uf).filter(([uf, [, n]]) => n >= 10 || uf === uf0).map(([uf, [lv, n]]) => [uf, Math.exp(lv) - 1, n]).sort((a, b) => a[1] - b[1]);
    const few = uf0 && A.uf[uf0] && A.uf[uf0][1] < 10 ? (r => `<p>${L(`${uf0}: only ${A.uf[uf0][1]} ads, so its level leans on the average of ${r[0]}.`,
        `${uf0}: só ${A.uf[uf0][1]} anúncios, então o nível também usa a média do ${r[1]}.`)}</p>`)(REGION_NAME[(A.region_of || {})[uf0]] || ["its region", "região"]) : "";
    html += anaSection(L("Price level by province", "Nível de preço por estado"),
      L("Against the national fair price for the same model, km and year. Dashed: under 10 ads.",
        "Em relação ao preço justo do Brasil para o mesmo modelo, km e ano. Tracejado: menos de 10 anúncios.")
        + (uf0 ? L(` ◂ marks ${uf0}, the selected town's province.`, ` ◂ marca ${uf0}, o estado da cidade escolhida.`) : ""),
      (both ? `<div class="minisw" role="group" aria-label="${L("Kind of car", "Tipo de carro")}">${["fun", "daily"].map(k =>
        `<button type="button" data-tilekind="${k}" aria-pressed="${k === kind}">${KIND_TXT[k]()}</button>`).join("")}</div>` : "") + tileMap(A, uf0) + few);
  }
  return html;
}
// ---------- phase 2 charts ----------
// Where the good prices are: years x km bands, coloured by the median asking price against fair
function yearKmGrid(cars) {
  const cs = cars.filter(c => c.year && c.km && vsOf(c) != null);
  if (cs.length < 12) return "";
  const kms = cs.map(c => c.km), st = 10000;
  const cuts = [...new Set([qtl(kms, .25), qtl(kms, .5), qtl(kms, .75)].map(v => Math.round(v / st) * st))].filter(v => v > 0).sort((a, b) => a - b);
  const bands = [0, ...cuts, Infinity].slice(0, -1).map((a, i, arr) => [a, i + 1 < arr.length ? arr[i + 1] : Infinity]);
  const bandOf = km => bands.findIndex(([a, b]) => km >= a && km < b);
  const lab = ([a, b]) => b === Infinity ? `${kmTick(a)}+` : a === 0 ? `<${kmTick(b)}` : `${kmTick(a).replace(/ mil$|k$/, "")}–${kmTick(b)}`;
  const yc = {};
  cs.forEach(c => yc[c.year] = (yc[c.year] || 0) + 1);
  const ys = Object.keys(yc).map(Number).filter(y => yc[y] >= 3).sort((a, b) => b - a);
  if (ys.length < 2) return "";
  ANA.grid = {};
  cs.forEach(c => { const k = c.year + "|" + bandOf(c.km); (ANA.grid[k] = ANA.grid[k] || []).push(c); });
  const shade = v => v <= -.05 ? ["rgba(57,135,229,.55)", "#d6e8fd"] : v <= -.02 ? ["rgba(57,135,229,.25)", "#b7d3f6"]
    : v < .02 ? ["rgba(105,113,125,.28)", "var(--text)"] : v < .05 ? ["rgba(230,103,103,.25)", "#f5c0bb"] : ["rgba(230,103,103,.5)", "#ffe0dc"];
  const head = `<span></span>${bands.map(b => `<span class="gh">${lab(b)}</span>`).join("")}`;
  const rows = ys.map(y => `<span class="gy">${y}</span>${bands.map((_, i) => {
    const c = ANA.grid[y + "|" + i] || [];
    if (c.length < 3) return `<span class="gc few">${c.length ? c.length : "–"}</span>`;
    const v = medv(c.map(x => -vsOf(x))), [bg, fg] = shade(v);
    return `<button class="gc" type="button" data-cell="${y}|${i}" style="background:${bg};color:${fg}">${pctTxt(v)}<small>${c.length}</small></button>`;
  }).join("")}`).join("");
  return `<div class="ygrid" style="grid-template-columns:44px repeat(${bands.length},minmax(0,1fr))">${head}${rows}</div>
    <div class="legend"><i style="background:rgba(57,135,229,.55);border-radius:2px"></i>${L("asking under fair", "pedem menos que o justo")}
      <i style="background:rgba(230,103,103,.5);border-radius:2px;margin-left:8px"></i>${L("over fair", "mais que o justo")}</div>
    <div class="readout" id="gridOut">${L("Tap a cell to see its best ads. Small number: how many ads.", "Toque numa célula para ver os melhores anúncios. Número pequeno: quantos anúncios.")}</div>`;
}
function gridTap(cell) {
  const list = (ANA.grid[cell] || []).slice().sort((a, b) => (scoreOf(b) ?? 0) - (scoreOf(a) ?? 0)).slice(0, 3);
  const [y] = cell.split("|");
  $("#gridOut").outerHTML = `<div id="gridOut"><p class="fine">${L(`Best ${y} ads in this km band:`, `Melhores anúncios ${y} nesta faixa de km:`)}</p>
    <ul class="rows">${list.map(c => carRow(c, `${dealName(dealC(c))}, ${L("score", "nota")} ${scoreTxt(scoreOf(c))}`)).join("")}</ul></div>`;
}

// Versions: what each costs over the cheapest one, for the same year and km
function versionLadder(mk, cars) {
  const V = (DATA.score.versions || {})[mk];
  if (!V || Object.keys(V).length < 2) return "";
  const rows = Object.entries(V).map(([v, [adj, n]]) => [v, adj, n, medv(cars.filter(c => verOf(c) === v).map(c => c.price))]).sort((a, b) => a[1] - b[1]);
  const lo = rows[0][1], prem = rows.map(r => Math.exp(r[1] - lo) - 1), max = Math.max(.05, ...prem);
  const W = 340, RH = 28, PL = 112, PR = 84, H = rows.length * RH + 4;
  const bars = rows.map(([v, , n, med], i) => {
    const cy = 2 + i * RH + RH / 2, w = prem[i] / max * (W - PL - PR - 50);
    return `<text x="0" y="${cy + 4}" class="vl">${esc(v)}</text><text x="${PL - 8}" y="${cy + 4}" text-anchor="end">${nf(n)}</text>
      ${w >= 1 ? `<path d="M${PL},${cy - 6} h${(w - 4).toFixed(1)} q4,0 4,4 v4 q0,4 -4,4 h-${(w - 4).toFixed(1)} z" fill="${VIZ.blue}"/>` : `<rect x="${PL}" y="${cy - 6}" width="2" height="12" fill="${VIZ.fair}"/>`}
      <text x="${(PL + Math.max(w, 2) + 6).toFixed(1)}" y="${cy + 4}" class="vl">${i ? "+" + pctSmall(prem[i]) : L("base", "base")}</text>
      <text x="${W}" y="${cy + 4}" text-anchor="end">${med ? kShort(med) : ""}</text>`;
  }).join("");
  return `<svg class="viz" viewBox="0 0 ${W} ${H}" role="img" aria-label="${L("Price of each version", "Preço de cada versão")}">${bars}</svg>
    <p class="fine">${L("Bar: how much more than the cheapest version, same year and km. Left: how many ads. Right: their median asking price.",
                       "Barra: quanto custa a mais que a versão mais barata, com o mesmo ano e km. À esquerda: quantos anúncios. À direita: preço pedido mediano.")}</p>`;
}

// The country as a grid of equal tiles, coloured by each state's or province's price level
const CA_TILES = {YT: [0, 0], NT: [1, 0], NU: [2, 0], BC: [0, 1], AB: [1, 1], SK: [2, 1], MB: [3, 1], ON: [4, 1], QC: [5, 1], NL: [6, 1], NB: [5, 2], PE: [6, 2], NS: [6, 3]};
const BR_TILES = {RR: [1, 0], AP: [3, 0], AM: [1, 1], PA: [2, 1], MA: [3, 1], CE: [4, 1], RN: [5, 1], AC: [0, 2], RO: [1, 2], TO: [2, 2],
  PI: [3, 2], PE: [4, 2], PB: [5, 2], MT: [1, 3], GO: [2, 3], BA: [3, 3], SE: [4, 3], AL: [5, 3], MS: [1, 4], DF: [2, 4], MG: [3, 4],
  ES: [4, 4], PR: [1, 5], SP: [2, 5], RJ: [3, 5], SC: [1, 6], RS: [1, 7]};
function tileMap(A, mark) {
  const T = PT() ? BR_TILES : CA_TILES, at = Object.values(T), cols = 1 + Math.max(...at.map(p => p[0])), lines = 1 + Math.max(...at.map(p => p[1]));
  const W = 340, gap = 4, tw = (W - gap * (cols - 1)) / cols, th = 40, H = lines * (th + gap);
  ANA.area = A;
  const fill = v => v <= -.05 ? "#2a78d6" : v <= -.02 ? "rgba(57,135,229,.5)" : v < .02 ? "#4a525e" : v < .05 ? "rgba(230,103,103,.55)" : "#d2564f";
  ANA.tiles = {};
  const tiles = Object.entries(T).map(([uf, [cx, cy]]) => {
    const [lv, n] = A.uf[uf] || [0, 0], v = Math.exp(lv) - 1, x = cx * (tw + gap), y = cy * (th + gap), few = n < 10;
    ANA.tiles[uf] = [v, n];
    return `<g data-tile="${uf}" style="cursor:pointer">
      <rect x="${x.toFixed(1)}" y="${y}" width="${tw.toFixed(1)}" height="${th}" rx="6" fill="${fill(v)}" opacity="${few ? .45 : 1}"
        ${uf === mark ? `stroke="var(--text)" stroke-width="2.5"` : few ? `stroke="var(--muted)" stroke-dasharray="3 3"` : ""}/>
      <text x="${(x + tw / 2).toFixed(1)}" y="${y + 17}" text-anchor="middle" class="vl">${uf}</text>
      <text x="${(x + tw / 2).toFixed(1)}" y="${y + 31}" text-anchor="middle" style="fill:var(--text)">${n ? pctTxt(v) : "–"}</text></g>`;
  }).join("");
  return `<svg class="viz" id="tiles" viewBox="0 0 ${W} ${H}" role="img" aria-label="${L("Price level by province", "Nível de preço por estado")}">${tiles}</svg>
    <div class="legend"><i style="background:#2a78d6;border-radius:2px"></i>${L("cheaper", "mais barato")}<i style="background:#4a525e;border-radius:2px;margin-left:8px"></i>${L("about average", "na média")}
      <i style="background:#d2564f;border-radius:2px;margin-left:8px"></i>${L("more expensive", "mais caro")}<i style="border:1px dashed var(--muted);margin-left:8px"></i>${L("under 10 ads", "menos de 10 anúncios")}</div>
    <div class="readout" id="tileOut">${L("Tap a province for details.", "Toque num estado para ver detalhes.")}</div>`;
}
function tileTap(uf) {
  const [v, n] = ANA.tiles[uf] || [0, 0], A = ANA.area || {}, reg = REGION_NAME[(A.region_of || {})[uf]] || ["its region", "região"];
  $("#tileOut").innerHTML = `<span><b>${uf}</b>: ${levelTxt(Math.log(1 + v))}, ${L("based on", "base")}: ${nf(n)} ${L(n === 1 ? "ad" : "ads", n === 1 ? "anúncio" : "anúncios")}${n < 10 ? L(`, so it leans on the average of ${reg[0]}`, `, então usa também a média do ${reg[1]}`) : ""}.</span>`;
}

// Car details: where this car sits among similar ones, and how its fair price is built
function compareStrip(c) {
  const v0 = vsOf(c);
  if (v0 == null || !c.year) return "";
  const peers = DATA.cars.filter(x => x.name === c.name && x.year && Math.abs(x.year - c.year) <= 1 && vsOf(x) != null && x.id !== c.id && !noDeal(x));
  if (peers.length < 5) return "";
  const W = 340, H = 74, lim = .3, X = v => 8 + (Math.max(-lim, Math.min(lim, v)) + lim) / (2 * lim) * (W - 16);
  const dots = peers.map((x, i) => `<circle cx="${X(-vsOf(x)).toFixed(1)}" cy="${(14 + (i * 7) % 35).toFixed(1)}" r="3" fill="#69717d" opacity=".75"/>`).join("");
  const cheaper = peers.filter(x => -vsOf(x) > -v0).length;
  return `<h3>${L("Against similar ads", "Comparado com anúncios parecidos")}</h3>
    <svg class="viz" viewBox="0 0 ${W} ${H}" role="img" aria-label="${L("This ad against similar ones", "Este anúncio comparado com parecidos")}">
      <line x1="${X(0)}" x2="${X(0)}" y1="6" y2="52" stroke="var(--text)" stroke-width="1.5" opacity=".6"/>${dots}
      <circle cx="${X(-v0).toFixed(1)}" cy="31" r="7" fill="${DEAL_COL[dealC(c)]}" stroke="var(--text)" stroke-width="2"/>
      <text x="8" y="${H - 4}">−30%</text><text x="${X(0)}" y="${H - 4}" text-anchor="middle">${L("fair", "justo")}</text><text x="${W - 8}" y="${H - 4}" text-anchor="end">+30%</text></svg>
    <p class="fine">${L(`Cheaper than ${Math.round(cheaper / peers.length * 100)}% of ${peers.length} similar ads (${esc(c.name)} ${c.year - 1}–${c.year + 1}), comparing each with its own fair price.`,
                       `Mais barato que ${Math.round(cheaper / peers.length * 100)}% de ${peers.length} anúncios parecidos (${esc(c.name)} ${c.year - 1}–${c.year + 1}), comparando cada um com o seu preço justo.`)}</p>`;
}
function fairBreakdown(c) {
  const mk = mkOfCar(c);
  if (!DATA.market?.[mk]?.model || !c.year || !c.fair) return "";
  const tk = typicalKm(c.name, c.year) || c.km, km = c.km || tk, conv = c.body === "conv";
  const base = fairAt(mk, c.year, tk, null, conv), withKm = fairAt(mk, c.year, km, null, conv), withVer = fairAt(mk, c.year, km, verOf(c), conv);
  const lv = LOCAL && c._lf ? localLv(mk) : 0, asSold = withVer * (1 + (c.cond || 0)), fin = asSold * Math.exp(lv);
  const d = v => `${v >= 0 ? "+" : "−"}${money(Math.abs(Math.round(v / 100) * 100))}`;
  const rows = [[L(`${esc(c.name)} ${c.year}${c.trans === "a" ? " automatic" : ""}, typical ${kmFmt(Math.round(tk / 1000) * 1000)}`, `${esc(c.name)} ${c.year}${c.trans === "a" ? " automático" : ""}, ${kmFmt(Math.round(tk / 1000) * 1000)} típicos`), money(Math.round(base / 100) * 100)],
    [L(`This car's km (${kmFmt(km)})`, `Km deste carro (${kmFmt(km)})`), d(withKm - base)],
    [verOf(c) ? L(`Version ${esc(verOf(c))}`, `Versão ${esc(verOf(c))}`) : L("Version not identified (average)", "Versão não identificada (média)"), d(withVer - withKm)]];
  if (c.cond) rows.push([c.red.filter(f => DATA.score.cond?.[f]).map(flagTxt).join(", "), d(asSold - withVer)]);
  if (lv) rows.push([L(`Region: near ${esc(LOC.active.name)}`, `Região: perto de ${esc(LOC.active.name)}`), d(fin - asSold)]);
  rows.push([`<b>${L("Fair price", "Preço justo")}</b>`, `<b>${money(Math.round(fin / 100) * 100)}</b>`]);
  return `<h3>${L("How the fair price is built", "Como o preço justo é calculado")}</h3>
    <dl class="kv breakdown">${rows.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("")}</dl>
    <p class="fine">${L("From every ad of this model: year, km and version, compared like with like.", "A partir de todos os anúncios deste modelo: ano, km e versão, comparando carros equivalentes.")}</p>`;
}

// ---------- phase 3: FIPE and budget ----------
const barTop = (x, y, w, h, r = 3) => {          // a bar with rounded top corners, anchored to its baseline
  r = Math.min(r, w / 2, h);
  return `M${x.toFixed(1)} ${(y + h).toFixed(1)}V${(y + r).toFixed(1)}Q${x.toFixed(1)} ${y.toFixed(1)} ${(x + r).toFixed(1)} ${y.toFixed(1)}`
    + `H${(x + w - r).toFixed(1)}Q${(x + w).toFixed(1)} ${y.toFixed(1)} ${(x + w).toFixed(1)} ${(y + r).toFixed(1)}V${(y + h).toFixed(1)}Z`;
};
// Asking prices against the FIPE table, Brazil's national reference price for each version and year
function fipeSection(cars) {
  const F = DATA.fipe;
  if (!F || !F.series) return "";
  const cs = cars.filter(c => c.fipe && c.price && !c.red.includes("Price hidden"));
  if (cs.length < 8) return "";
  const rel = c => c.price / c.fipe - 1, r = cs.map(rel), med = medv(r), q1 = qtl(r, .25), q3 = qtl(r, .75);
  const fmed = medv(cs.map(c => fairUsed(c) ? fairUsed(c) / c.fipe - 1 : null).filter(x => x != null));
  const lo = -.3, bw = .05, nb = 14, z = 6;                       // 5% bins from -30% to +40%; the end bins hold the rest
  const bins = Array.from({length: nb}, () => []);
  cs.forEach(c => bins[Math.max(0, Math.min(nb - 1, Math.floor((rel(c) - lo) / bw + 1e-9)))].push(c));
  let a = bins.findIndex(b => b.length), b = nb - 1 - bins.slice().reverse().findIndex(b => b.length);
  a = Math.min(a, z - 1); b = Math.max(b, z);
  ANA.fbins = bins.slice(a, b + 1).map((list, i) => ({list, from: lo + (a + i) * bw, first: a + i === 0, last: a + i === nb - 1}));
  const W = 340, PL = 4, PR = 4, base = 104, top = 26, n = b - a + 1, cw = (W - PL - PR) / n;
  const max = Math.max(...ANA.fbins.map(x => x.list.length));
  const x0 = lo + a * bw, x1 = lo + (b + 1) * bw, xOf = v => PL + (Math.max(x0, Math.min(x1, v)) - x0) / bw * cw;
  const bars = ANA.fbins.map((x, i) => {
    const h = x.list.length / max * (base - top);
    return `<g data-fbin="${i}"><rect x="${(PL + i * cw).toFixed(1)}" y="${top - 10}" width="${cw.toFixed(1)}" height="${base - top + 26}" fill="transparent"/>`
      + (x.list.length ? `<path d="${barTop(PL + i * cw + 1, base - h, cw - 2, h)}" fill="${VIZ.blue}" opacity=".85"/>` : "") + `</g>`;
  }).join("");
  const ticks = [];
  for (let v = Math.ceil(x0 * 10 - 1e-9) / 10; v <= x1 + 1e-9; v += .1) ticks.push(Math.round(v * 10) / 10);
  const tickTxt = ticks.map(v => { const x = xOf(v), an = x < 18 ? "start" : x > W - 18 ? "end" : "middle";
    return `<text x="${(an === "start" ? Math.max(x - 4, 0) : an === "end" ? Math.min(x + 4, W) : x).toFixed(1)}" y="${base + 16}" text-anchor="${an}">${v === 0 ? "0" : pctTxt(v)}</text>`; }).join("");
  const xf = xOf(0), xj = fmed != null ? xOf(fmed) : null, close = xj != null && Math.abs(xj - xf) < 44;
  const lab = (x, txt, side) => `<text x="${x.toFixed(1)}" y="12" text-anchor="${side}" class="vl">${txt}</text>`;
  const lines = `<line x1="${xf.toFixed(1)}" x2="${xf.toFixed(1)}" y1="16" y2="${base}" stroke="var(--text)" stroke-width="1.5" stroke-dasharray="3 3"/>`
    + lab(xf, "FIPE", close ? (xj >= xf ? "end" : "start") : "middle")
    + (xj != null ? `<line x1="${xj.toFixed(1)}" x2="${xj.toFixed(1)}" y1="16" y2="${base}" stroke="${VIZ.fair}" stroke-width="2"/>`
       + lab(xj, L("fair", "justo"), close ? (xj >= xf ? "start" : "end") : "middle") : "")
    + `<path d="M${xOf(med).toFixed(1)} ${base + 2} l-5 7 h10 z" fill="var(--text)"/>`;
  const svg = `<svg class="viz" id="fipeHist" viewBox="0 0 ${W} ${base + 22}" role="img" aria-label="${L("Asking prices against FIPE", "Preços pedidos em relação à FIPE")}">
    <line x1="${PL}" x2="${W - PR}" y1="${base}" y2="${base}" stroke="${VIZ.grid}"/>${bars}${lines}${tickTxt}</svg>`;
  const adv = fmed == null ? "" : fmed > .02
    ? L(`The fair price runs ${pctAbs(fmed)} above FIPE here: paying FIPE or less is a good price.`, `O preço justo fica ${pctAbs(fmed)} acima da FIPE: pagar a FIPE ou menos é um bom preço.`)
    : fmed < -.02 ? L(`The fair price runs ${pctAbs(fmed)} below FIPE here: treat FIPE as a ceiling, not a target.`, `O preço justo fica ${pctAbs(fmed)} abaixo da FIPE: use a FIPE como teto, não como alvo.`)
    : L("The fair price is close to FIPE.", "O preço justo está perto da FIPE.");
  // FIPE's own movement over the months we have, for the versions on sale
  const keys = [...new Set(cs.map(c => c.fipe_k))].filter(k => F.series[k]?.hist?.length >= 2);
  let trendTxt = "";
  if (keys.length) {
    const span = Math.min(...keys.map(k => F.series[k].hist.length));   // the months every version has
    const ch = medv(keys.map(k => { const h = F.series[k].hist.slice(-span); return h[h.length - 1][1] / h[0][1] - 1; }));
    const h0 = F.series[keys[0]].hist.slice(-span);
    trendTxt = L(`FIPE moved ${pctTxt(ch, 1)} from ${monShort(h0[0][0])} to ${monShort(h0[h0.length - 1][0])} (median of the versions on sale).`,
                 `A FIPE variou ${pctTxt(ch, 1)} de ${monShort(h0[0][0])} a ${monShort(h0[h0.length - 1][0])} (mediana das versões à venda).`);
  }
  // the most common year and version pairs: FIPE, fair price and what the ads ask
  const groups = {};
  cs.forEach(c => (groups[c.fipe_k] = groups[c.fipe_k] || []).push(c));
  const rows = Object.entries(groups).sort((p, q) => q[1].length - p[1].length).slice(0, 6).map(([k, g]) => {
    const [, ver, , year] = k.split("|");
    return {year: +year, ver, n: g.length, fipe: g[0].fipe, fair: medv(g.map(c => fairUsed(c)).filter(Boolean)), ask: medv(g.map(c => c.price))};
  }).sort((p, q) => p.year - q.year || p.ver.localeCompare(q.ver));
  const th = v => dec(v / 1000, 1);                // thousands, so four columns fit a phone
  const table = `<table class="otab"><caption>${L("In thousands of reais", "Em milhares de reais")}</caption><thead><tr><th>${L("Year, version", "Ano, versão")}</th><th>FIPE</th><th>${L("Fair", "Justo")}</th><th>${L("Asking", "Pedem")}</th></tr></thead><tbody>
    ${rows.map(x => `<tr><td>${x.year}${x.ver ? " " + esc(x.ver) : ""} <span class="m">(${x.n})</span></td><td>${th(x.fipe)}</td><td>${x.fair ? th(x.fair) : "–"}</td><td>${th(x.ask)}</td></tr>`).join("")}</tbody></table>`;
  return anaSection(L("Price against the FIPE table", "Preço x Tabela FIPE"),
    L(`${nf(cs.length)} ads matched to their FIPE version and year. The middle half asks between ${pctTxt(q1)} and ${pctTxt(q3)} of FIPE; ▲ the median, ${pctTxt(med)}.`,
      `${nf(cs.length)} anúncios ligados à versão e ao ano da FIPE. A metade central pede entre ${pctTxt(q1)} e ${pctTxt(q3)} da FIPE; ▲ a mediana, ${pctTxt(med)}.`),
    svg + `<div class="readout" id="fipeOut">${L("Tap a bar to see its best ads.", "Toque numa barra para ver os melhores anúncios dela.")}</div>`
    + `<p>${adv}${trendTxt ? " " + trendTxt : ""}</p>` + table
    + `<p class="fine">${L(`FIPE (${monShort(F.month)}): the national reference table, used in Brazil to negotiate and insure; it doesn't see each car's condition or region. Fair: this site's price for the same cars, at their km. In brackets: how many ads.`,
                           `FIPE (${monShort(F.month)}): a tabela nacional de referência, usada para negociar e para seguro; não vê o estado nem a região de cada carro. Justo: o preço deste site para os mesmos carros, com a km deles. Entre parênteses: quantos anúncios.`)}</p>`);
}
function fipeTap(i) {
  const x = ANA.fbins?.[i];
  if (!x) return;
  const range = x.first ? L(`${pctTxt(x.from + .05)} or less`, `${pctTxt(x.from + .05)} ou menos`) : x.last ? L(`${pctTxt(x.from)} or more`, `${pctTxt(x.from)} ou mais`)
    : `${x.from === 0 ? "0" : pctTxt(x.from)} ${L("to", "a")} ${pctTxt(x.from + .05)}`;
  const best = x.list.slice().sort((p, q) => (scoreOf(q) ?? 0) - (scoreOf(p) ?? 0)).slice(0, 3);
  $("#fipeOut").outerHTML = `<div id="fipeOut"><p class="fine">${L(`${x.list.length} ${x.list.length === 1 ? "ad" : "ads"} asking ${range} against FIPE`, `${x.list.length} ${x.list.length === 1 ? "anúncio pede" : "anúncios pedem"} ${range} em relação à FIPE`)}${best.length ? L("; the best:", "; os melhores:") : "."}</p>
    <ul class="rows">${best.map(c => carRow(c, `FIPE ${kShort(c.fipe)}, ${dealName(dealC(c))}`)).join("")}</ul></div>`;
}

// What a budget buys: per version, the newest year whose fair price fits, and the best ads up to it
const budStep = () => COUNTRY === "BR" ? 5000 : 2500;
function budgetPicks(cars) {                     // three round amounts around the middle of the asking prices
  const ps = cars.map(c => c.price).filter(Boolean);
  if (ps.length < 5) return [];
  return [...new Set([.25, .5, .75].map(q => Math.max(budStep(), Math.round(qtl(ps, q) / budStep()) * budStep())))];
}
function parseBudget(s) {                        // "70 mil", "70k", "70.000", "R$ 70.000,00", "$45,000"
  const t = String(s || "").toLowerCase().trim();
  if (/\d\s*(k|mil)\b/.test(t)) {
    const f = parseFloat(t.replace(/[^\d,.]/g, "").replace(",", "."));
    return f ? Math.round(f * 1000) : 0;
  }
  let v = +t.replace(/[.,]\d{1,2}$/, "").replace(/\D/g, "");
  if (v && v < 1000) v *= 1000;
  return v || 0;
}
function budgetFit(name, B) {
  const mk = mkOf(name), m = DATA.market?.[mk]?.model;
  if (!m) return [];
  const cs = DATA.cars.filter(c => c.name === name && c.year), lv = localLv(mk);
  const conv = cs.filter(c => c.body === "conv").length > cs.length / 2;
  const V = (DATA.score.versions || {})[mk];
  return (V ? Object.keys(V) : [null]).map(v => {
    const mine = cs.filter(c => !v || verOf(c) === v);
    const at = [...new Set(mine.map(c => c.year))].sort((p, q) => p - q).map(y => {
      const km = typicalKm(name, y);
      return {y, km, F: fairAt(mk, y, km, v, conv, lv)};
    }).filter(x => x.F);
    const fit = at.filter(x => x.F <= B), best = fit.length ? fit[fit.length - 1] : null;
    const next = best ? at.find(x => x.y > best.y) : at[0];
    let more = null;                             // the next year up fits too with more km, where km moves the price
    if (next && m[1] < -.005) {
      const km2 = next.km + Math.log(B / next.F) / m[1] * 1e4;
      if (km2 > next.km * 1.05 && km2 <= Math.min(next.km * 1.7, 320000)) more = {y: next.y, km: km2};
    }
    return {v, best, more, from: at.length ? Math.min(...at.map(x => x.F)) : null, n: mine.length, adj: v ? V[v][0] : 0};
  }).filter(r => r.n >= 2 && r.from).sort((p, q) => p.adj - q.adj);
}
function budgetCard(cars, name) {
  const B = state.budget || 0, picks = budgetPicks(cars);
  if (!picks.length) return "";
  const kmR = v => kmFmt(Math.round(v / 5000) * 5000);
  let body = "";
  if (B) {
    const inB = cars.filter(c => c.price && c.price <= B && !c.red.includes("Price hidden"));
    const moreTxt = r => !r.more ? "" : r.best ? L(`; ${r.more.y} if it has over ${kmR(r.more.km)}`, `; ${r.more.y} se tiver mais de ${kmR(r.more.km)}`)
      : L(`; a ${r.more.y} fits with over ${kmR(r.more.km)}`, `; um ${r.more.y} cabe com mais de ${kmR(r.more.km)}`);
    let li;
    if (name) {
      const cap = (s, r) => r.v ? s : s.charAt(0).toUpperCase() + s.slice(1);
      li = budgetFit(name, B).map(r => `<li>${r.v ? `<b>${esc(r.v)}</b>: ` : ""}${cap(r.best
        ? L(`up to <b>${r.best.y}</b>, with ~${kmR(r.best.km)} (fair ~${kShort(r.best.F)})`, `até <b>${r.best.y}</b>, com ~${kmR(r.best.km)} (justo ~${kShort(r.best.F)})`)
        : L(`at typical km, from ${kShort(r.from)}`, `com km típica, a partir de ${kShort(r.from)}`), r)}${moreTxt(r)}.</li>`).join("");
    } else {
      li = DATA.names.filter(n => !effBrand() || n.brand === effBrand()).map(n => {
        const fit = budgetFit(n.name, B), ok = fit.filter(r => r.best).sort((p, q) => q.best.y - p.best.y || p.best.F - q.best.F);
        const g = inB.filter(c => c.name === n.name && ["great", "good"].includes(dealC(c))).length;
        if (!fit.length) return "";
        const dot = `<span class="dot" style="--c:${n.color}"></span>${esc(n.name)}: `;
        if (!ok.length) return `<li>${dot}${L("from", "a partir de")} ${kShort(Math.min(...fit.map(r => r.from)))}</li>`;
        return `<li>${dot}${L("up to", "até")} <b>${ok[0].best.y}</b>${ok[0].v ? " " + esc(ok[0].v) : ""}${g ? L(`; ${g} good or great ${g === 1 ? "price" : "prices"}`, `; ${g} com preço bom ou ótimo`) : ""}</li>`;
      }).join("");
    }
    body += li ? `<h3>${L("What fits", "O que cabe")}</h3><ul class="facts-list${name ? "" : " plain"}">${li}</ul>` : "";
    const top = inB.filter(c => ["great", "good", "fair"].includes(dealC(c))).sort((p, q) => (scoreOf(q) ?? 0) - (scoreOf(p) ?? 0)).slice(0, 4);
    body += top.length ? `<h3>${L(`Best ads up to ${kShort(B)}`, `Melhores anúncios até ${kShort(B)}`)}</h3>
        <ul class="rows">${top.map(c => carRow(c, `${name ? "" : esc(c.name) + ", "}${dealName(dealC(c))}, ${L("score", "nota")} ${scoreTxt(scoreOf(c))}`)).join("")}</ul>
        <button class="linkbtn" type="button" data-budlist="${esc(name || "")}">${L(`See all ${nf(inB.length)} up to ${kShort(B)} in the list`, `Ver os ${nf(inB.length)} até ${kShort(B)} na lista`)}</button>`
      : `<p>${L("No ads at or under this amount right now.", "Nenhum anúncio até esse valor agora.")}</p>`;
    body += `<p class="fine">${L(`Fair prices at each year's typical km${LOCAL ? ` near ${esc(LOC.active.name)}` : ""}. Leave room for taxes, registration and the first maintenance.`,
                                 `Preços justos com a km típica de cada ano${LOCAL ? ` perto de ${esc(LOC.active.name)}` : ""}. Reserve dinheiro para transferência, documentação e as primeiras manutenções.`)}</p>`;
  }
  return `<section class="ana budget"><h2>${L("What your budget buys", "O que seu orçamento compra")}</h2>
    <p class="sub">${L("Pick or type an amount to see the years and versions that fit, and the best ads up to it.", "Escolha ou digite um valor para ver os anos e versões que cabem e os melhores anúncios até ele.")}</p>
    <form class="budget-in" data-budget><label for="budIn">${L("Up to", "Até")}</label>
      <input id="budIn" inputmode="numeric" enterkeyhint="go" autocomplete="off" placeholder="${esc(nf(picks[Math.floor(picks.length / 2)]))}" value="${B ? esc(nf(B)) : ""}">
      <button type="submit">${L("Show", "Ver")}</button></form>
    <div class="bud-picks">${picks.map(p => `<button type="button" data-bud="${p}" aria-pressed="${p === B}">${kShort(p)}</button>`).join("")}
      ${B ? `<button type="button" data-bud="0">${L("Clear", "Limpar")}</button>` : ""}</div>${body}</section>`;
}

function pricesView() {
  ANA = {};
  const near = LOC.active ? applyLoc(DATA.cars.slice()) : (LOCAL = null);
  const name = DATA.names.some(n => n.name === state.ana) ? state.ana : "";
  if (!name) return overview(near);
  const cars = DATA.cars.filter(c => c.name === name), mk = mkOf(name);
  const here = near ? near.filter(c => c.name === name) : null;
  const use = here || cars;
  const gear = AUTO ? L(" (automatic)", " (automático)") : "";
  const brT = here ? L(" (Canada)", " (Brasil)") : "";
  return (here ? locCard(here.length, cars.length, name, cars) : "") + guideCard(name, use, mk) + budgetCard(use, name) + kpis(use, here ? cars : null)
    + fipeSection(use)
    + anaSection(L("Price against km", "Preço por km") + gear, here ? L("Each dot is an ad: the ones here in colour, the rest of Canada in grey. The line is the local fair price the score uses.",
        "Cada ponto é um anúncio: os daqui em cor, o resto do Brasil em cinza. A linha é o preço justo local que a nota usa.")
        : L("Each dot is an ad on sale. The line is the fair price the score uses.", "Cada ponto é um anúncio à venda. A linha é o preço justo que a nota usa."), scatter(cars, mk, here))
    + anaSection(L("Where the good prices are", "Onde estão os bons preços"), L("Median asking price against fair, by year and km.",
        "Preço pedido mediano em relação ao justo, por ano e km."), yearKmGrid(use))
    + anaSection(L("What moves the price", "O que muda o preço"), L("From all ads of this model, comparing like with like.",
        "A partir de todos os anúncios deste modelo, comparando carros equivalentes."), movers(cars, mk))
    + anaSection(L("Price by year", "Preço por ano"), L("Dot: median asking price. Bar: the middle half of the ads. In brackets: how many.",
        "Ponto: preço pedido mediano. Barra: a metade central dos anúncios. Entre parênteses: quantos."), byYear(cars, here, mk))
    + (versionLadder(mk, cars) ? anaSection(L("Versions", "Versões"), "", versionLadder(mk, cars)) : "")
    + anaSection(L("Time on sale", "Tempo à venda"), L("Ads by days since they went up.", "Anúncios por dias desde a publicação."), timeListed(use, here ? cars : null))
    + anaSection(L("Price changes", "Mudanças de preço"), "", priceCuts(use))
    + soldTrend(mk)
    + anaSection(L("Market week by week", "Mercado semana a semana") + brT, "", trend(mk))
    + anaSection(L("Ads that left", "Anúncios que saíram") + brT, L("Ads that disappeared from the sites, often because they sold.",
        "Anúncios que sumiram dos sites, muitas vezes porque foram vendidos."), leftMarket(cars, mk))
    + byState(cars, name) + bestDeals(use, name);
}
function scatTap(e) {
  const svg = $("#scat");
  if (!svg || !ANA.scatter) return;
  const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
  const p = pt.matrixTransform(svg.getScreenCTM().inverse());
  let best = null, bd = 24 * 24;
  for (const s of ANA.scatter) { const d = (s.x - p.x) ** 2 + (s.y - p.y) ** 2; if (d < bd) { bd = d; best = s; } }
  const sel = $("#scatSel");
  if (!best) { sel.setAttribute("visibility", "hidden"); return; }
  const c = DATA.cars.find(x => x.id === best.id);
  sel.setAttribute("cx", best.x); sel.setAttribute("cy", best.y); sel.setAttribute("visibility", "visible");
  const loc = LOC.active && c._dist != null ? ` (${c._dist < 1 ? L("in town", "na cidade") : Math.round(c._dist) + " km"})` : "";
  $("#scatOut").innerHTML = `<span><b>${money(c.price)}</b> ${c.year ?? ""}, ${kmFmt(c.km)}<br><span class="m">${esc(dealTxt(best.front ? vsOf(c) : c.vs_fair))}${c.place ? ", " + esc(c.place) + loc : ""}</span></span>
    <button type="button" data-car="${esc(c.id)}">${L("Details", "Detalhes")}</button>`;
}
function paintTabs() {
  for (const b of document.querySelectorAll(".tabs button")) b.setAttribute("aria-selected", b.dataset.tab === state.tab);
  document.querySelector(".top").dataset.view = state.tab;
}
