"use strict";
// ---------- rendering ----------
// ---------- verdicts: price labels, suggested offers, buying guide ----------
const DEAL_TXT = {sus: ["Too good? Be careful", "Bom demais? Desconfie"], great: ["Great price", "Ótimo preço"],
                  good: ["Good price", "Bom preço"], fair: ["Fair price", "Preço justo"], high: ["High price", "Preço alto"],
                  over: ["Overpriced", "Caro"]};
const DEAL_SHORT = {sus: ["Be careful", "Desconfie"], great: ["Great", "Ótimo"], good: ["Good", "Bom"], fair: ["Fair", "Justo"],
                    high: ["High", "Alto"], over: ["Overpriced", "Caro"]};
const DEAL_ORDER = ["sus", "great", "good", "fair", "high", "over"];
const pctSmall = x => dec(Math.abs(x * 100), Math.abs(x) < .02 ? 1 : 0) + "%";   // "0.4%", "3%": the words say the direction
const DEAL_COL = {sus: "#9085e9", great: "#2f9c66", good: "#62b98a", fair: "#69717d", high: "#c98a45", over: "#d2645b"};
// What counts as good, great and too good to be true follows the model (the collector's deal_cuts): alike cars of some
// models all ask about the same, so 8% under is a lot; others are all over the place.
const famOf = mk => (DATA.score?.families || {})[mk] || {};
function dealCuts(mk) {
  const d = famOf(mk).deal;
  return d ? {good: d[0], great: d[1], sus: d[2]} : DATA.score?.deal || {good: .03, great: .08, sus: .15};
}
const pointOf = mk => famOf(mk).pp || DATA.score.pct_per_point;       // share under the fair price worth one point
const dealC = c => dealOf(vsOf(c), mkOfCar(c));   // this car's label
function dealOf(vs, mk) {                        // vs: fraction under the fair price (negative = over); mk: the model
  if (vs == null) return null;
  const D = dealCuts(mk);
  return vs >= D.sus ? "sus" : vs >= D.great ? "great" : vs >= D.good ? "good" : vs > -D.good ? "fair" : vs > -D.great ? "high" : "over";
}
const dealName = k => L(...DEAL_TXT[k]);
const mkOfCar = c => c.family + (c.trans === "a" ? "|auto" : "");
// How far the fair price typically misses: each car of the model priced from the median of the others (the
// collector measures it every run, leave one out). The whole list's figure for comparison.
function accuracyRow(c) {
  const e = DATA.score?.families?.[mkOfCar(c)]?.err, all = c.trans === "a" ? DATA.score?.err_auto : DATA.score?.err;
  if (e == null && all == null) return "";
  const pc = v => Math.round(v * 100) + "%";
  return `<dt>${L("Fair-price accuracy", "Precisão do preço justo")}</dt><dd>${e != null
    ? L(`Typically off by ${pc(e)} for this model`, `Costuma errar ${pc(e)} neste modelo`)
    : L("Too few cars of this model to measure", "Poucos carros deste modelo para medir")}${all != null
    ? L(` (${pc(all)} across all models)`, ` (${pc(all)} na média dos modelos)`) : ""}</dd>`;
}
const verOf = c => (c.trim || "").trim().toUpperCase() || null;
const verAdj = (mk, v) => ((DATA.score.versions || {})[mk] || {})[v]?.[0] || 0;
const stepOf = () => COUNTRY === "BR" ? 500 : 250;
const roundTo = (v, s = stepOf()) => Math.round(v / s) * s;
// The fair-price model (cw_price.py): level, per 10,000 km, per year, ads, convertible, curve, the curve's year. Log price.
const convOf = m => m[4] ?? DATA.b_conv ?? 0;
const logFair = (m, year, km, conv) => m[0] + m[1] * km / 1e4 + m[2] * (year - 2000) + (conv ? convOf(m) : 0) + (m[5] ? m[5] * ((year - m[6]) / 10) ** 2 : 0);
function fairAt(mk, year, km, ver, conv, lv = 0) {  // for any year, km and version
  const m = DATA.market?.[mk]?.model;
  return m ? Math.exp(logFair(m, year, km, conv) + verAdj(mk, ver) + lv) : null;
}
// What you would pay in cash: some Canadian ads show the price with the dealer's financing and state the other in the text
const payOf = c => c.facts?.cash || c.price;
function typicalKm(name, year) {
  const same = DATA.cars.filter(c => c.name === name && c.year === year && c.km).map(c => c.km);
  return same.length >= 5 ? medv(same) : medv(DATA.cars.filter(c => c.name === name && c.km).map(c => c.km));
}
const fairUsed = c => LOCAL && c._lf ? c._lf : c.fair;
function cutStats(cars) {                        // price cuts since tracking began
  const cut = cars.filter(c => c.hist && c.hist.some(([, p], i) => i && p < c.hist[i - 1][1]));
  return {n: cut.length, share: cars.length ? cut.length / cars.length : 0, med: cut.length ? medv(cut.map(c => 1 - c.price / c.hist[0][1])) : null};
}
function roomOf(name) {                          // typical negotiating room for this model: observed cuts, else 5%
  const s = cutStats(DATA.cars.filter(c => c.name === name));
  return s.n >= 5 && s.med ? Math.max(.03, Math.min(.10, s.med)) : .05;
}
function offerFor(c) {
  const F = fairUsed(c);
  if (!F || !c.price) return null;
  const mk = mkOfCar(c), D = dealCuts(mk), k = dealOf(1 - payOf(c) / F, mk);
  let room = roomOf(c.name);
  if (c.days_src !== "tracked" && c.days > 60) room += .02;              // older ads: sellers bend more
  const base = Math.min(payOf(c), F, c.facts?.says || Infinity);
  return {F, k, room, start: roundTo(base * (1 - room)), close: roundTo(base * (1 - room / 2)), max: roundTo(F * (1 + D.good))};
}
// no fair-price verdict when the price is hidden or the km can't be right (667,435 km on a Monza)
const NO_VERDICT = ["Price hidden", "Mileage looks wrong", "Down payment not in price", "Goes to auction"];
const noDeal = c => c.red.some(f => NO_VERDICT.includes(f));
function dealPill(c) {
  const vs = vsOf(c), k = dealC(c);
  if (!k || noDeal(c)) return "";
  const pct = Math.round(Math.abs(vs) * 100);
  return `<span class="deal dl-${k}">${L(...DEAL_SHORT[k])}${pct >= 1 && k !== "fair" ? ` <b>${vs > 0 ? "−" : "+"}${pct}%</b>` : ""}</span>`;
}
function dealScale(vs, mk, extra = []) {         // six equal bands, a marker for this price, ticks for other references
  const W = 340, n = DEAL_ORDER.length, w = (W - (n - 1) * 3) / n, D = dealCuts(mk), k = dealOf(vs, mk);
  const edges = {sus: [D.sus + .06, D.sus], great: [D.sus, D.great], good: [D.great, D.good], fair: [D.good, -D.good],
                 high: [-D.good, -D.great], over: [-D.great, -D.great - .06]};
  const xOf = v => {                             // position of a "fraction under fair" on the band scale
    for (let i = 0; i < n; i++) {
      const [a, b] = edges[DEAL_ORDER[i]];
      if ((v <= a && v >= b) || (i === 0 && v > a) || (i === n - 1 && v < b)) {
        const t = Math.max(0, Math.min(1, (a - v) / (a - b)));
        return i * (w + 3) + t * w;
      }
    }
    return W / 2;
  };
  const bands = DEAL_ORDER.map((d, i) => `<rect x="${(i * (w + 3)).toFixed(1)}" y="16" width="${w.toFixed(1)}" height="12" rx="4" fill="${DEAL_COL[d]}" opacity="${d === k ? 1 : .32}"/>
      <text x="${(i * (w + 3) + w / 2).toFixed(1)}" y="44" text-anchor="middle" class="${d === k ? "vl" : ""}">${L(...DEAL_SHORT[d])}</text>`).join("");
  const ticks = extra.map(([v, lab]) => `<line x1="${xOf(v).toFixed(1)}" x2="${xOf(v).toFixed(1)}" y1="12" y2="32" stroke="var(--text)" stroke-width="1.5" stroke-dasharray="2 2"/>
      <text x="${Math.min(W - 2, Math.max(2, xOf(v))).toFixed(1)}" y="58" text-anchor="middle">${lab}</text>`).join("");
  const x = xOf(vs);
  return `<svg class="viz" viewBox="0 0 ${W} ${extra.length ? 62 : 50}" role="img" aria-label="${dealName(k)}">${bands}
    <line x1="${xOf(0).toFixed(1)}" x2="${xOf(0).toFixed(1)}" y1="12" y2="32" stroke="var(--text)" stroke-width="2"/>${ticks}
    <path d="M${x.toFixed(1)} 13 l-6 -9 h12 z" fill="var(--text)"/></svg>`;
}
// What each warning means for the buyer, in plain words
const FLAG_TIP = {
  "Rebuilt title": ["Rebuilt title: it was written off once and repaired. Harder to insure and to sell again. Have it inspected on a lift.",
                    "Recuperado de sinistro: já teve perda total e foi reconstruído. Mais difícil de segurar e de revender. Só compre com laudo cautelar."],
  "Salvage title": ["Salvage or total loss: an insurer wrote it off. It may not be allowed on the road as it is. Check the title before anything else.",
                    "Perda total: a seguradora deu baixa no carro. Confira o documento antes de tudo."],
  "Accident mentioned": ["The ad mentions an accident or damage: ask for the CARFAX and photos from before the repair.",
                         "O anúncio cita leilão ou sinistro, o que explica parte de um preço baixo. Só compre com laudo cautelar aprovado; o seguro pode custar mais ou ser negado."],
  "Failed inspection": ["Its inspection report failed.", "O laudo cautelar foi reprovado: peça o laudo completo e mostre a um mecânico. O seguro pode ser negado."],
  "Theft record": ["It was stolen and recovered once: check the title and the VIN before paying.", "Tem registro de roubo ou furto: confira a baixa da ocorrência, o documento e o número do chassi antes de pagar."],
  "Engine trouble": ["The engine has a fault: this is a project, not a car to drive home. Get a repair quote first.", "O motor tem defeito: é um projeto, não um carro para sair andando. Orce o conserto antes."],
  "Needs work": ["Needs work: get a quote for the repairs and take it off the price.", "Precisa de reparos: faça um orçamento e desconte do preço."],
  "Sold as-is": ["Sold as-is: no warranty, and it may not pass a safety inspection. Take a mechanic with you.",
                 "Vendido como repasse ou no estado: sem garantia, qualquer defeito fica com você. Leve um mecânico e exija o laudo cautelar."],
  "Safety extra": ["Sold without a safety certificate: it costs extra, and without one you can't put it on the road.", "O certificado de segurança é cobrado à parte."],
  "Rust": ["The seller mentions rust: ask for photos of the underbody, the rocker panels and the wheel arches.", "O vendedor cita ferrugem: peça fotos do assoalho, das caixas de ar e das caixas de roda."],
  "Gas conversion": ["Converted to natural gas.", "Tem kit gás (GNV): peça o certificado do Inmetro. Costuma desvalorizar na revenda e ocupa o porta-malas."],
  "Modified": ["Modified: ask who did the work, for receipts, and whether the original parts come with it.", "Modificado: pergunte quem fez, peça notas e veja se as peças originais vão junto. Confira se está legalizado no documento."],
  "Needs a trade-in": ["This price only applies with a trade-in: ask for the cash price.", "Este preço só vale dando um usado na troca: pergunte o valor à vista."],
  "Gearbox problem": ["The seller mentions a gearbox problem: a rebuild can cost thousands.", "O vendedor cita problema no câmbio: o conserto pode custar caro. Orce antes."],
  "Clutch slipping": ["The clutch is worn: count a replacement in your offer.", "Embreagem no fim: desconte a troca na proposta."],
  "Old ad": ["The text is years old: ask if the car is still for sale before anything else.", "O texto é antigo: pergunte se o carro ainda está à venda antes de tudo."],
  "Version unconfirmed": ["The price fits an ordinary version better, and the text doesn't confirm this one: ask for a photo of the papers before going to see it.",
                          "O preço é de versão comum e o texto não confirma esta: lojas costumam escolher a versão errada no site. Peça foto do documento antes de ir ver."],
  "Odometer in miles": ["The ad gives its miles as km: converted here.", "O anúncio mostra milhas como km: convertido aqui."],
};
const condTxt = c => [...c.red, ...c.green].filter(f => DATA.score.cond?.[f]).map(flagTxt).join(", ");   // what sets this car's price apart
function verdictHTML(c) {
  const o = offerFor(c);
  if (c.red.includes("Down payment not in price")) return `<section class="verdict v-sus"><div class="v-head"><b>${L("Price incomplete", "Preço incompleto")}</b></div>
    <p class="warnline">${L("The price in this ad leaves out a down payment: the car costs more than it shows. Ask for the full cash price first.",
      "O valor do anúncio não inclui a entrada: o carro custa mais do que aparece. Pergunte primeiro o preço total à vista.")}</p>
    ${o ? `<p class="fine">${L("Fair price for a car like this", "Preço justo de um carro assim")}: ${money(o.F)}.</p>` : ""}</section>`;
  if (c.red.includes("Goes to auction")) return `<section class="verdict v-sus"><div class="v-head"><b>${L("Goes to a public auction", "Vai a leilão")}</b></div>
    <p class="warnline">${L("The price shown isn't what it will sell for: bidders decide. Read the auction house's terms and fees, and see the car before the sale: it is sold as it is.",
      "O preço mostrado não é o de venda: quem decide são os lances. Leia as regras e taxas do leiloeiro e veja o carro antes: ele é vendido como está.")}</p>
    ${o ? `<p class="fine">${L("Don't bid over the fair price for a car like this, fees included", "Não passe do preço justo de um carro assim, taxas incluídas")}: ${money(o.F)}.</p>` : ""}</section>`;
  if (!o || noDeal(c)) return "";
  const mk = mkOfCar(c), pay = payOf(c), vs = 1 - pay / o.F, k = dealOf(vs, mk), pct = Math.round(Math.abs(vs) * 100), D = dealCuts(mk);
  const where = LOCAL && c._lf ? L(` near ${esc(LOC.active.name)}`, ` perto de ${esc(LOC.active.name)}`) : "";
  const what = esc([c.name, c.year, verOf(c) || "", c.trans === "a" ? L("automatic", "automático") : ""].filter(Boolean).join(" "));
  const why = [];
  why.push(Math.abs(vs) < .01 ? L(`At the fair price${where} for a ${what} with ${kmFmt(c.km)}.`, `No preço justo${where} para um ${what} com ${kmFmt(c.km)}.`)
    : L(`${pct}% ${vs > 0 ? "under" : "over"} the fair price${where} (${money(o.F)}) for a ${what} with ${kmFmt(c.km)}.`,
        `${pct}% ${vs > 0 ? "abaixo" : "acima"} do preço justo${where} (${money(o.F)}) para um ${what} com ${kmFmt(c.km)}.`));
  const tk = c.year && c.km ? typicalKm(c.name, c.year) : null;
  if (tk && c.km < tk * .8) why.push(L(`Low km for a ${c.year} (typical: ${kmFmt(Math.round(tk))}).`, `Km baixa para um ${c.year} (típico: ${kmFmt(Math.round(tk))}).`)
    + (Math.abs(Math.exp(DATA.market?.[mk]?.model?.[1] || 0) - 1) < .005 ? L(" The market barely charges for it: an advantage for you.", " O mercado quase não cobra por isso: vantagem para você.") : ""));
  if (tk && c.km > tk * 1.25) why.push(L(`High km for a ${c.year} (typical: ${kmFmt(Math.round(tk))}): check maintenance records.`, `Km alta para um ${c.year} (típico: ${kmFmt(Math.round(tk))}): peça o histórico de revisões.`));
  if (!verOf(c) && DATA.score.versions?.[mk]) why.push(L("Version not identified: the fair price uses the average of the versions. Confirm it with the seller.", "Versão não identificada: o preço justo usa a média das versões. Confirme com o vendedor."));
  const tc = totalChange(c);
  if (tc && tc.diff < 0) why.push(L(`Price already cut by ${money(-tc.diff)} since ${fmtDate(tc.since)}: the seller is open to offers.`, `Já baixou ${money(-tc.diff)} desde ${fmtDate(tc.since)}: o vendedor está aberto a propostas.`));
  if (c.days_src !== "tracked" && c.days > 60) why.push(L(`Listed ${c.days_src === "about" ? "about " : ""}${c.days} days ago: more room to negotiate.`, `Anunciado há ${c.days_src === "about" ? "cerca de " : ""}${c.days} dias: mais margem para negociar.`));
  const F = c.facts || {};
  if (F.cash) why.push(L(`The price shown is only with the dealer's financing: <b>${money(F.cash)}</b> in cash. The verdict uses the cash price.`,
                         `O preço mostrado é só financiando com a loja: <b>${money(F.cash)}</b> à vista. A avaliação usa o preço à vista.`));
  else if (F.cash === 0) why.push(L("The price shown may be only with the dealer's financing: ask for the cash price.", "O preço pode valer só financiando com a loja: pergunte o valor à vista."));
  if (F.says) why.push(F.says < c.price ? L(`The seller's own text asks <b>${money(F.says)}</b>: start from that.`, `O texto do próprio anúncio pede <b>${money(F.says)}</b>: parta desse valor.`)
    : L(`The text still says ${money(F.says)}: confirm the price.`, `O texto fala em ${money(F.says)}: confirme o preço.`));
  if (F.trade) why.push(L(`With a trade-in the price is ${money(F.trade)}.`, `Dando um carro na troca, o preço é ${money(F.trade)}.`));
  if (F.cert) why.push(L(`The safety certificate costs ${money(F.cert)} more.`, `O certificado de segurança custa mais ${money(F.cert)}.`));
  if (c.cond) why.push(L(`Cars sold this way (${condTxt(c)}) ask about ${Math.round(Math.abs(c.cond) * 100)}% ${c.cond < 0 ? "less" : "more"}: the fair price already counts that.`,
                         `Carros assim (${condTxt(c)}) pedem cerca de ${Math.round(Math.abs(c.cond) * 100)}% a ${c.cond < 0 ? "menos" : "mais"}: o preço justo já considera isso.`));
  for (const f of c.red) if (FLAG_TIP[f]) why.push(`<b class="tip">${L("Watch out", "Atenção")}:</b> ${L(...FLAG_TIP[f])}`);
  if (["great", "sus"].includes(k) && c.days > 120) why.push(L(`At this price for ${c.days} days and still unsold: ask what is wrong with it.`, `Está há ${c.days} dias por este preço e não vendeu: pergunte qual é o problema.`));
  const P = c.days > 30 ? null : DATA.score.pace;                      // how soon ads with this label leave the market
  if (P?.[k] && P.fair && ["great", "good"].includes(k) && P[k] > P.fair + .04) why.push(L(`Prices like this go fast: ${Math.round(P[k] * 100)}% of these ads are gone within two weeks, against ${Math.round(P.fair * 100)}% at a fair price.`,
    `Preço assim sai rápido: ${Math.round(P[k] * 100)}% destes anúncios somem em duas semanas, contra ${Math.round(P.fair * 100)}% dos que pedem o preço justo.`));
  if (c.green.length) why.push(L(`Good signs: ${c.green.map(flagTxt).join(", ")}.`, `Pontos positivos: ${c.green.map(flagTxt).join(", ")}.`));
  if (c.trans === "u" || c.trans === "c") why.push(L("Confirm it really is a manual before visiting.", "Confirme que é mesmo manual antes de ir ver."));
  if ((c.conf ?? 1) < .6) why.push(L("Few cars of this model for sale: the fair price is rough.", "Poucos carros deste modelo à venda: o preço justo é aproximado."));
  const fipe = fipeOf(c);
  if (fipe) {
    const s = DATA.fipe?.series?.[c.fipe_k], mon = monShort(DATA.fipe?.month), d = pay / fipe - 1, p = Math.round(Math.abs(d) * 100);
    why.push(L(`FIPE table${mon ? ` (${mon})` : ""}${s ? ` for ${esc(s.name)}, ${c.year}` : ""}: ${money(fipe)}. ${p < 1 ? "This ad asks about the same." : `This ad asks ${p}% ${d > 0 ? "more" : "less"}.`}`,
               `Tabela FIPE${mon ? ` (${mon})` : ""}${s ? ` para ${esc(s.name)}, ${c.year}` : ""}: ${money(fipe)}. ${p < 1 ? "Este anúncio pede praticamente o mesmo." : `Este anúncio pede ${p}% ${d > 0 ? "a mais" : "a menos"}.`}`)
      + (d > .5 ? L(" FIPE rarely reflects rare or collectible cars.", " A FIPE raramente reflete carros raros ou de coleção.") : ""));
  }
  let offer;
  if (k === "sus") offer = `<p class="warnline">${L("This price is far below the market. Before any deposit: ask why, check the documents and get an inspection report. It is often a scam, an auction car, a write-off or a hidden fault.",
                                                    "Este preço está muito abaixo do mercado. Antes de qualquer sinal: pergunte o motivo, confira os documentos e faça o laudo cautelar. Costuma ser golpe, carro de leilão, sinistro ou defeito escondido.")}</p>`;
  else if (k === "high" || k === "over") offer = `<dl class="kv"><dt>${L("Worth it at", "Vale a pena por")}</dt><dd>${L("up to", "até")} ${money(o.max)}</dd>
      <dt>${L("Open with", "Proponha")}</dt><dd>${money(o.start)}</dd></dl><p class="fine">${L("Above that, similar cars cost less: compare before visiting.", "Acima disso, carros parecidos custam menos: compare antes de ir ver.")}</p>`;
  else offer = `<dl class="kv"><dt>${L("Open with", "Proponha")}</dt><dd>${money(o.start)}</dd><dt>${L("Good deal at", "Bom fechamento")}</dt><dd>${L("up to", "até")} ${money(Math.max(o.close, o.start))}</dd>
      <dt>${L("Don't pay over", "Não pague mais que")}</dt><dd>${money(Math.min(o.max, pay))}</dd></dl>`;
  const ticks = fipe ? [[1 - fipe / o.F, "FIPE"]] : [];
  return `<section class="verdict v-${k}">
    <div class="v-head"><b>${dealName(k)}</b><span>${money(pay)}${F.cash ? L(" cash", " à vista") : ""}${pct >= 1 ? `, ${pct}% ${vs > 0 ? L("under", "abaixo do") : L("over", "acima do")} ${L("fair", "justo")}` : ""}</span></div>
    ${dealScale(vs, mk, ticks)}
    <p class="fine" style="margin-top:2px">${L("Triangle: this ad. Line: fair price", "Triângulo: este anúncio. Linha: preço justo")} ${money(o.F)}${where}.</p>
    ${offer}
    <ul class="why">${why.map(x => `<li>${x}</li>`).join("")}</ul>
    <button class="linkbtn" type="button" data-checklist="${esc(c.name)}">${L("What to check before buying", "O que verificar antes de comprar")}</button>
    <p class="fine">${L("This judges the price, not the car's condition.", "Isto avalia o preço, não o estado do carro.")}</p>
  </section>`;
}

// What to check: general steps for each country, then the model's own list (CHECKS, filled from data/guides.json)
let GUIDES = null;
const fipeOf = c => c.fipe || null;
const monShort = m => m ? String(m).replace(/^(\S{3})\S*(?: de |\/)(\d{4})$/, "$1/$2") : "";   // "novembro de 2026" -> "nov/2026"
function loadGuides() {
  if (GUIDES) return Promise.resolve(GUIDES);
  return fetch("data/guides.json").then(r => r.ok ? r.json() : {}).catch(() => ({})).then(g => (GUIDES = g || {}));
}
function checklistSheet(name) {
  loadGuides().then(G => {
    const fam = (allNames().find(n => n.name === name) || {}).family;
    const gen = (G.general || {})[COUNTRY] || [], mod = ((G.models || {})[fam] || {});
    const items = (mod.items || []).filter(it => !it.only || it.only === COUNTRY);       // some checks are one country's
    const item = it => `<li><b>${esc(PT() ? it.pt || it.en : it.en)}</b>${it.why_en ? `<br><span class="m">${esc(PT() ? it.why_pt || it.why_en : it.why_en)}</span>` : ""}
      ${it.src ? `<br><a href="${esc(it.src)}" target="_blank" rel="noopener" class="src-link">${L("Source", "Fonte")}: ${esc(new URL(it.src).hostname.replace(/^www\./, ""))}</a>` : ""}</li>`;
    openSheet(`<h2>${L("What to check", "O que verificar")}</h2>
      ${items.length ? `<h3>${esc(name)}</h3><p class="sub">${esc(PT() ? mod["intro_pt_" + COUNTRY] || mod.intro_pt || mod.intro_en || "" : mod["intro_en_" + COUNTRY] || mod.intro_en || "")}</p><ol class="checks">${items.map(item).join("")}</ol>` : ""}
      <h3>${L("Every used car", "Todo carro usado")}</h3><ol class="checks">${gen.map(item).join("")}</ol>
      <p class="fine">${L("A list to help you ask the right questions; it doesn't replace an inspection by a mechanic you trust.",
                          "Uma lista para ajudar a fazer as perguntas certas; não substitui a vistoria de um mecânico de confiança.")}</p>`,
      L("What to check", "O que verificar"));
  });
}

// Year by year: how much each newer year costs, for the same km and version
function yearSteps(cars, mk) {
  const m = DATA.market?.[mk]?.model;
  if (!m) return null;
  const kmRef = medv(cars.filter(c => c.km).map(c => c.km));
  const g = {};
  cars.forEach(c => {
    if (!c.year || !c.km || !c.price) return;
    const p = c.price / (1 + (c.cond || 0)) * Math.exp(-m[1] * (c.km - kmRef) / 1e4 - verAdj(mk, verOf(c)) - (c.body === "conv" ? convOf(m) : 0));
    (g[c.year] = g[c.year] || []).push(p);
  });
  const ys = Object.keys(g).map(Number).filter(y => g[y].length >= 5).sort((a, b) => a - b);
  const med = Object.fromEntries(ys.map(y => [y, medv(g[y])]));
  const steps = ys.slice(1).map((y, i) => ({y, from: ys[i], step: ys[i] === y - 1 ? med[y] / med[ys[i]] - 1 : null})).filter(s => s.step != null);
  const pos = steps.filter(s => s.step > 0).map(s => s.step), avg = pos.length ? pos.reduce((a, b) => a + b, 0) / pos.length : 0;
  return {ys, med, n: Object.fromEntries(ys.map(y => [y, g[y].length])), steps, avg, kmRef,
          best: steps.filter(s => s.step <= Math.max(.01, avg * .4)), jumps: steps.filter(s => avg && s.step >= Math.max(.06, avg * 1.8))};
}

function guideCard(name, cars, mk) {             // the plain-language buying guide for one model
  const D = dealCuts(mk), lv = localLv(mk), m = DATA.market?.[mk]?.model;
  if (!cars.length || !m) return "";
  const S = yearSteps(cars, mk) || {steps: [], best: [], jumps: [], ys: []};
  const buy = [];
  S.best.forEach(s => buy.push(s.step <= 0
    ? L(`<b>${s.y}</b> costs no more than ${s.from} (${pctTxt(s.step)} for the same km and version): the newer year is the better buy.`,
        `<b>${s.y}</b> não custa mais que ${s.from} (${pctTxt(s.step)} com a mesma km e versão): o ano mais novo é a melhor compra.`)
    : L(`<b>${s.y}</b> costs only ${pctSmall(s.step)} more than ${s.from}: good value for a newer car.`,
        `<b>${s.y}</b> custa só ${pctSmall(s.step)} a mais que ${s.from}: bom custo-benefício por um carro mais novo.`)));
  S.jumps.forEach(s => buy.push(L(`<b>${s.y}</b> costs ${pctAbs(s.step)} more than ${s.from}: a ${s.from} saves the most.`,
                                  `<b>${s.y}</b> custa ${pctAbs(s.step)} a mais que ${s.from}: um ${s.from} economiza mais.`)));
  const V = Object.entries((DATA.score.versions || {})[mk] || {}).filter(([, [, n]]) => n >= 3);      // one Hikari Edition says little
  if (V.length > 1) {
    const vs = V.sort((a, b) => a[1][0] - b[1][0]), lo = vs[0], hi = vs[vs.length - 1], top = vs.slice().sort((a, b) => b[1][1] - a[1][1])[0];
    buy.push(L(`Versions: <b>${esc(hi[0])}</b> costs about ${pctAbs(Math.exp(hi[1][0] - lo[1][0]) - 1)} more than <b>${esc(lo[0])}</b>; ${esc(top[0])} is the most common.`,
               `Versões: <b>${esc(hi[0])}</b> custa cerca de ${pctAbs(Math.exp(hi[1][0] - lo[1][0]) - 1)} a mais que <b>${esc(lo[0])}</b>; ${esc(top[0])} é a mais comum.`));
  }
  const kmEff = Math.exp(m[1]) - 1;
  buy.push(Math.abs(kmEff) < .005 ? L("Km barely changes the price here: for the same money, pick the lowest km.", "A km quase não muda o preço aqui: pelo mesmo valor, escolha a de km mais baixa.")
    : L(`Each 10,000 km more takes about ${pctSmall(kmEff)} off the price.`, `Cada 10 mil km a mais tira cerca de ${pctSmall(kmEff)} do preço.`));
  const byY = {};
  cars.forEach(c => { if (c.year) (byY[c.year] = byY[c.year] || []).push(c); });
  const pay = Object.entries(byY).sort((a, b) => b[1].length - a[1].length).slice(0, 3).sort((a, b) => a[0] - b[0]).map(([y, cs]) => {
    const vc = {}; cs.forEach(c => { const v = verOf(c); if (v) vc[v] = (vc[v] || 0) + 1; });
    const ver = Object.entries(vc).sort((a, b) => b[1] - a[1])[0]?.[0] || null, km = medv(cs.filter(c => c.km).map(c => c.km)) || S.kmRef;
    const F = fairAt(mk, +y, km, ver, cs.filter(c => c.body === "conv").length > cs.length / 2, lv);
    return F ? `<li><b>${y}${ver ? " " + esc(ver) : ""}</b>, ~${kmFmt(Math.round(km / 1000) * 1000)}: ${kShort(F * (1 - D.good))} – ${kShort(F * (1 + D.good))}</li>` : "";
  }).join("");
  const neg = [], cs = cutStats(cars);
  if (cs.n >= 5) neg.push(L(`${Math.round(cs.share * 100)}% of sellers have already cut their price, by a median ${pctSmall(cs.med)}.`,
                            `${Math.round(cs.share * 100)}% dos vendedores já baixaram o preço, em mediana ${pctSmall(cs.med)}.`));
  const dated = cars.filter(c => c.days_src !== "tracked" && c.vs_fair != null);
  const fresh = dated.filter(c => c.days <= 30).map(c => -c.vs_fair), stale = dated.filter(c => c.days > 60).map(c => -c.vs_fair);
  if (fresh.length >= 5 && stale.length >= 5 && medv(stale) - medv(fresh) > .015)
    neg.push(L(`Ads listed over 60 days ask ${pctAbs(medv(stale) - medv(fresh))} more than new ones: push harder on those.`,
               `Anúncios com mais de 60 dias pedem ${pctAbs(medv(stale) - medv(fresh))} a mais que os novos: negocie mais forte neles.`));
  neg.push(L(`Open around ${Math.round(roomOf(name) * 100)}% below the fair price and justify it with what the car needs (tyres, service, km).`,
             `Comece cerca de ${Math.round(roomOf(name) * 100)}% abaixo do preço justo e justifique com o que o carro precisa (pneus, revisões, km).`));
  neg.push(L(`Don't pay over the top of the fair range unless the car is exceptional (full records, one owner, low km).`,
             `Não passe do topo da faixa justa, a não ser que o carro seja excepcional (revisões completas, único dono, km baixa).`));
  const sus = cars.filter(c => dealC(c) === "sus").length;
  const warn = [L(`Prices ${Math.round(D.sus * 100)}%+ under fair${sus ? ` (${sus} ${sus === 1 ? "ad" : "ads"} now)` : ""}: often a scam, an auction car, a write-off or a hidden fault. Ask why before anything else.`,
                  `Preço ${Math.round(D.sus * 100)}%+ abaixo do justo${sus ? ` (${sus} ${sus === 1 ? "anúncio" : "anúncios"} agora)` : ""}: costuma ser golpe, leilão, sinistro ou defeito escondido. Pergunte o motivo antes de tudo.`),
                L("Never pay a deposit before seeing the car and its documents in person.", "Nunca pague sinal antes de ver o carro e os documentos pessoalmente.")];
  const counts = {};
  cars.forEach(c => { const k = dealC(c); if (k) counts[k] = (counts[k] || 0) + 1; });
  const mix = ["great", "good", "fair", "high", "over"].map(k => counts[k] ? `<span class="deal dl-${k}">${L(...DEAL_SHORT[k])} <b>${counts[k]}</b></span>` : "").join("");
  const sec = (t, body) => body ? `<h3>${t}</h3>${body}` : "";
  return `<section class="ana guide"><h2>${L("Buying guide", "Guia de compra")}</h2>
    <p class="sub">${L(`From ${nf(cars.length)} ads${LOCAL ? ` near ${esc(LOC.active.name)}` : ""}, comparing like with like. It judges prices, not each car's condition.`,
                       `A partir de ${nf(cars.length)} anúncios${LOCAL ? ` perto de ${esc(LOC.active.name)}` : ""}, comparando carros equivalentes. Avalia preços, não o estado de cada carro.`)}</p>
    <div class="mix">${mix}</div>
    ${sec(L("Which to buy", "Qual comprar"), `<ul class="facts-list">${buy.map(x => `<li>${x}</li>`).join("")}</ul>`)}
    ${sec(L("What to pay", "Quanto pagar") + (LOCAL ? L(" here", " aqui") : ""), pay ? `<ul class="facts-list">${pay}</ul><p class="fine">${L("Fair range for the most common version and km of the years with most ads.", "Faixa justa para a versão e a km mais comuns dos anos com mais anúncios.")}</p>` : "")}
    ${sec(L("How to negotiate", "Como negociar"), `<ul class="facts-list">${neg.map(x => `<li>${x}</li>`).join("")}</ul>`)}
    ${sec(L("Warning signs", "Sinais de alerta"), `<ul class="facts-list">${warn.map(x => `<li>${x}</li>`).join("")}</ul>`)}
    <button class="linkbtn" type="button" data-checklist="${esc(name)}">${L("What to check before buying", "O que verificar antes de comprar")}</button>
  </section>`;
}
function guideOverview(cars) {                   // "All": where the good prices are, and the general steps
  const by = DATA.names.map(n => {
    const cs = cars.filter(c => c.name === n.name), k = cs.map(dealC);
    return {n, all: cs.length, great: k.filter(x => x === "great").length, good: k.filter(x => x === "good").length};
  }).filter(x => x.great + x.good).sort((a, b) => b.great - a.great || b.good - a.good);
  const rows = by.slice(0, 12).map(({n, all, great, good}) => `<li><button type="button" data-ana="${esc(n.name)}"><span class="dot" style="--c:${n.color}"></span><b>${esc(n.name)}</b>
    <span class="m">${[great ? L(`${great} great`, `${great} ${great === 1 ? "ótimo" : "ótimos"}`) : "", good ? L(`${good} good`, `${good} ${good === 1 ? "bom" : "bons"}`) : ""].filter(Boolean).join(", ")} ${L("of", "de")} ${nf(all)}</span></button></li>`).join("");
  return `<section class="ana guide"><h2>${L("Buying guide", "Guia de compra")}</h2>
    <p class="sub">${L("Pick a model above for advice on years, versions, prices and negotiating.", "Escolha um modelo acima para ver conselhos de ano, versão, preço e negociação.")}</p>
    <h3>${L("Good prices right now", "Bons preços agora")}${LOCAL ? L(" here", " aqui") : ""}</h3>${rows ? `<ul class="goodby">${rows}</ul>` : `<p class="none">${L("None right now.", "Nenhum agora.")}</p>`}
    <button class="linkbtn" type="button" data-checklist="">${L("What to check before buying any used car", "O que verificar antes de comprar qualquer usado")}</button></section>`;
}
