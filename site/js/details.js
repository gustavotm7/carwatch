"use strict";
function priceChart(c) {                      // step chart of asking price since CarWatch first saw the ad
  const pts = (c.hist || []).map(([d, p]) => [asDate(d).getTime(), p]);
  if (pts.length < 2) return "";
  const x0 = pts[0][0], x1 = Math.max(Date.now(), x0 + 7 * DAY);
  const ps = pts.map(p => p[1]);
  let lo = Math.min(...ps), hi = Math.max(...ps);
  const pad = Math.max((hi - lo) * .2, hi * .02); lo -= pad; hi += pad;
  const W = 320, H = 118, PL = 6, R = 6, T = 22, B = 20;
  const X = v => PL + (v - x0) / (x1 - x0) * (W - PL - R), Y = p => T + (hi - p) / (hi - lo) * (H - T - B);
  let path = `M${X(pts[0][0]).toFixed(1)},${Y(pts[0][1]).toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) path += `H${X(pts[i][0]).toFixed(1)}V${Y(pts[i][1]).toFixed(1)}`;
  path += `H${X(x1).toFixed(1)}`;
  const dots = pts.map(([x, p], i) => {
    const col = i === 0 ? "#8d97a5" : p < pts[i - 1][1] ? "#3ccf8e" : "#f2675c";
    return `<circle cx="${X(x).toFixed(1)}" cy="${Y(p).toFixed(1)}" r="3.6" fill="${col}" stroke="#171c23" stroke-width="1.5"/>`;
  }).join("");
  const first = pts[0], last = pts[pts.length - 1];
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${L(`Price went from ${money(first[1])} to ${money(last[1])}`, `O preço foi de ${money(first[1])} para ${money(last[1])}`)}">
    <line x1="${PL}" x2="${W - R}" y1="${H - B + 4}" y2="${H - B + 4}" stroke="#29313c"/>
    <path d="${path}" fill="none" stroke="#cfd6df" stroke-width="2" stroke-linejoin="round"/>${dots}
    <text class="lab" x="${X(first[0])}" y="${Y(first[1]) - 9}">${kShort(first[1])}</text>
    <text class="lab" x="${W - R}" y="${Y(last[1]) - 9}" text-anchor="end">${kShort(last[1])}</text>
    <text x="${PL}" y="${H - 3}">${fmtDate(c.hist[0][0], false)}</text>
    <text x="${W - R}" y="${H - 3}" text-anchor="end">${L("Today", "Hoje")}</text></svg>`;
}
function historySection(c) {
  const site = SITES[c.source] || {label: c.source};
  const others = DATA.cars.filter(x => x.days != null).map(x => x.days);
  const longer = c.days != null && others.length > 4 ? Math.round(others.filter(v => v < c.days).length / others.length * 100) : null;
  const more = longer != null && longer >= 50;
  const first = c.since && (SITES[c.since_on] || {label: c.since_on}).label;    // posted before, under another ad
  const when = first ? L(
      `<p>On sale since ${fmtDate(c.since)}: <b>${c.days} days</b>${more ? `, longer than ${longer}% of the cars here` : ""}. ${c.again
        ? `It was taken down and posted again: this ad is from ${fmtDate(c.again)}.` : `It appeared first in another ad (${esc(first)}).`}</p>`,
      `<p>À venda desde ${fmtDate(c.since)}: <b>${c.days} ${c.days === 1 ? "dia" : "dias"}</b>${more ? `, mais que ${longer}% dos carros aqui` : ""}. ${c.again
        ? `Saiu do ar e foi anunciado de novo: este anúncio é de ${fmtDate(c.again)}.` : `Apareceu primeiro em outro anúncio (${esc(first)}).`}</p>`)
    : c.days_src === "about"
    ? L(`<p>On ${esc(site.label)} for about <b>${c.days} days</b>${more ? `, longer than ${longer}% of the cars here` : ""}. The exact day follows once CarWatch opens the ad.</p>`,
        `<p>No ${esc(site.label)} há cerca de <b>${c.days} ${c.days === 1 ? "dia" : "dias"}</b>${more ? `, mais que ${longer}% dos carros aqui` : ""}. A data exata vem quando o CarWatch abrir o anúncio.</p>`)
    : c.days_src === "site"
    ? L(`<p>Listed on ${esc(site.label)} ${fmtDate(c.listed)}: <b>${c.days} days</b> on the market${more ? `, longer than ${longer}% of the cars here` : ""}.</p>`,
        `<p>Anunciado em ${fmtDate(c.listed)} (${esc(site.label)}): <b>${c.days} ${c.days === 1 ? "dia" : "dias"}</b> à venda${more ? `, mais que ${longer}% dos carros aqui` : ""}.</p>`)
    : L(`<p>On CarWatch since ${fmtDate(c.first_seen)}${c.days != null ? ` (${c.days} days)` : ""}. ${esc(site.label)} doesn't show when the ad went up.</p>`,
        `<p>No CarWatch desde ${fmtDate(c.first_seen)}${c.days != null ? ` (${c.days} ${c.days === 1 ? "dia" : "dias"})` : ""}. ${esc(site.label)}: o site não mostra quando o anúncio foi publicado.</p>`);
  const tc = totalChange(c);
  let body = "";
  if (c.hist && c.hist.length > 1) {
    const rows = c.hist.map(([d, p], i) => {
      const diff = i ? p - c.hist[i - 1][1] : 0;
      return `<li><span>${fmtDate(d)}</span><span>${money(p)}${diff ? ` <span class="${diff < 0 ? "dn" : "up"}">(${diff < 0 ? "−" : "+"}${money(Math.abs(diff))})</span>` : ""}</span></li>`;
    }).join("");
    const pct = Math.round(Math.abs(tc.diff) / tc.from * 100);
    const n = c.hist.length - 1;
    body = `${priceChart(c)}<p>${L(`${tc.diff < 0 ? `Down ${money(-tc.diff)} (${pct}%)` : tc.diff > 0 ? `Up ${money(tc.diff)} (${pct}%)` : "Back to the first price"}
      since ${fmtDate(tc.since)}, in ${n} change${n > 1 ? "s" : ""}.`,
      `${tc.diff < 0 ? `Caiu ${money(-tc.diff)} (${pct}%)` : tc.diff > 0 ? `Subiu ${money(tc.diff)} (${pct}%)` : "Voltou ao primeiro preço"}
      desde ${fmtDate(tc.since)}, em ${n} ${n > 1 ? "mudanças" : "mudança"}.`)}</p><ul class="steps">${rows}</ul>`;
  } else {
    const since = fmtDate(c.hist?.[0]?.[0] || c.first_seen);
    body = `<p class="none">${L(`Same price since CarWatch first saw it on ${since}.`, `Mesmo preço desde que o CarWatch o viu pela primeira vez, em ${since}.`)}</p>`;
  }
  return `<h3>${L("Price history", "Histórico de preço")}</h3>${when}${body}`;
}
function soldSection(c) {
  const s = c.sold;
  const conv = c.body === "conv";
  const band = DATA.sold_bands?.[`${c.family}|${conv ? "conv" : "fixed"}`];
  const fam = (DATA.families.find(f => f.family === c.family) || {}).label || c.name;
  const gone = (DATA.gone || []).filter(g => g.family === c.family && g.id !== c.id && g.trans !== "a" &&
      (g.body === "conv") === conv && Math.abs(+g.year - (c.year || 0)) <= 2).slice(0, 4);
  if (!s && !band && !gone.length) return "";
  let html = `<h3>${s || band ? "Sold prices" : L("Similar ads that left (often sold)", "Anúncios parecidos que saíram (muitas vezes vendidos)")}</h3>`;
  if (s && s.est) {
    const vs = s.vs;
    const pill = vs > .02 ? `<span class="deal under">ask ${Math.round(vs * 100)}% under</span>`
               : vs < -.02 ? `<span class="deal over">ask ${Math.round(-vs * 100)}% over</span>` : `<span class="deal">ask about the same</span>`;
    html += `<div class="est"><b>${money(s.est)}</b>${pill}</div>
      <p class="none">Median of ${s.refs.length} similar manual cars sold on Bring a Trailer (US), each adjusted to this car's km and year.</p>`;
  } else if (s && s.refs.length) {
    html += `<p class="none">Only ${s.refs.length} close sale${s.refs.length > 1 ? "s" : ""} on Bring a Trailer: too few for an estimate.</p>`;
  }
  if (s && s.refs.length) {
    html += `<ul class="comps">${s.refs.map(([i, adj]) => {
      const x = DATA.comps[i];
      return `<li><a href="${esc(x.url)}" target="_blank" rel="noopener">
        <span class="t">${esc(x.t)}</span><span class="p">${money(x.cad)}</span>
        <span class="m">${fmtDate(x.sold)}, ${x.km != null ? x.km.toLocaleString("en-CA") + " km" : "km not stated"}</span>
        <span class="a">${money(adj)} for this car</span></a></li>`;
    }).join("")}</ul>`;
  }
  if (band) html += `<p style="margin-top:10px">All manual ${esc(fam)} sales there in the last 2 years (${conv ? "convertibles only" : "no convertibles"}):
      half went for ${money(band.p25)} to ${money(band.p75)}, median ${money(band.med)}, ${band.n} sales.</p>`;
  if (gone.length) html += `${s || band ? `<p style="margin:12px 0 4px">${L("Similar ads that left CarWatch (often sold):", "Anúncios parecidos que saíram do CarWatch (muitas vezes vendidos):")}</p>` : ""}<ul class="steps">${gone.map(g =>
      `<li><span>${esc(g.year)}, ${kmFmt(g.km ? +g.km : null)}</span><span><a href="${esc(g.url)}" target="_blank" rel="noopener" style="color:var(--text)">${L("asked", "pedia")} ${money(+g.price)}</a>,
        ${goneTxt(g)}</span></li>`).join("")}</ul>`;
  if (s || band) html += `<p class="fine">US auction prices in Canadian dollars at the Bank of Canada rate of the sale day. They are hammer prices: the buyer also pays a 5% fee, and importing adds duty, tax and fees.</p>`;
  return html;
}
function goneTxt(g) {                         // "gone Nov 3 after 20 days"
  const d = fmtDate(g.last_seen, false);
  return g.days ? L(`gone ${d} after ${g.days} days`, `saiu em ${d}, após ${g.days} ${g.days === 1 ? "dia" : "dias"}`) : L(`gone ${d}`, `saiu em ${d}`);
}
// Ad texts live in their own file (data/<list>_desc.json), fetched the first time a car's details open.
const DESC = {};
const MUTE = () => L("The seller wrote nothing about the car: ask about accidents, repairs and papers.", "O vendedor não escreveu nada sobre o carro: pergunte sobre batidas, leilão, revisões e documentos.");
const descHTML = t => `<div class="desc">${esc(t)}${t.length >= 690 ? "…" : ""}</div>`;
function descOf(c) {                             // a promise of the ad's text
  const file = DATA.desc_file;
  if (c.desc || !file) return Promise.resolve(c.desc || "");
  DESC[file] ??= fetch("data/" + file + "?" + String(DATA.updated || "").slice(0, 16), {cache: "no-cache"})
    .then(r => r.ok ? r.json() : {}).catch(() => { delete DESC[file]; return {}; });
  return DESC[file].then(m => m[c.id] || "");
}
function descInto(c) {
  const box = () => document.getElementById("descBox");
  if (box()) descOf(c).then(t => { const el = box(); if (el && el.dataset.car === c.id && t) el.outerHTML = descHTML(t); });
}
function detailSheet(c) {
  const g = GB()[c.trans] || GB().u, site = SITES[c.source] || {label: c.source}, ext = c.mine || c.shared;
  const sc = DATA.score, gearPts = sc.gearbox[{m: "✔ Manual", c: "⚠ Conflict", u: "? Unconfirmed"}[c.trans]] ?? 0;
  const redPts = c.red.reduce((a, f) => a + (sc.red[f] || 0), 0);
  const greenPts = Math.min(sc.green_cap, c.green.reduce((a, f) => a + (sc.green[f] || 0), 0));
  const shown = scoreOf(c), loc = LOCAL && c._lf;
  const valuePts = shown == null ? 0 : shown - sc.base - gearPts - redPts - greenPts;
  const pts = v => (v > 0 ? "+" : "") + dec(v);
  openSheet(`
    ${c.photos.length ? `<div class="photo dphoto" data-id="${esc(c.id)}">${galHTML(c)}<span class="nophoto" hidden>${L("No photo", "Sem foto")}</span>${countHTML(c)}</div>` : ""}
    <h2 class="dh">${c.year ?? ""} ${esc(brandOf(c.name))} <span class="pill">${esc(c.name)}</span></h2>
    <p class="sub"><b class="dp">${money(c.price)}</b> ${esc([c.km != null ? kmFull(c.km) : "", c.trim, BD()[c.body], g.label, placeTxt(c.place)].filter(Boolean).join(" · "))}</p>
    ${c.mine ? keptBox(c) : ""}
    ${verdictHTML(c)}
    ${c.red.includes("Goes to auction") ? "" : `<button type="button" class="secondary" data-msg="${esc(c.id)}">${L("Write to the seller", "Escrever para o vendedor")}</button>`}
    ${compareStrip(c)}
    ${ext ? `<p class="extnote">${c.shared ? L(`Shared with the group on ${fmtDate(c.first_seen)}.`, `Compartilhado no grupo em ${fmtDate(c.first_seen)}.`)
      : L(`Saved on this phone on ${fmtDate(c.first_seen)}.`, `Salvo neste aparelho em ${fmtDate(c.first_seen)}.`)}${c.km_guess ? " " + L("Km not given: the typical km for the year is used.", "Km não informada: usada a km típica do ano.") : ""}</p>` : ""}
    <h3>${L("Ad details", "Detalhes do anúncio")}</h3>
    <p>${esc(c.note)}</p>
    ${c.desc ? descHTML(c.desc) : !ext && DATA.desc_file ? `<div id="descBox" data-car="${esc(c.id)}"></div>` : ""}
    ${ext && !c.flags_read ? `<h3>${L("Red flags", "Alertas")}</h3>${c.red.length ? `<div class="flags">${c.red.map(f => `<span class="flag${HARD().includes(f) ? " hard" : ""}">${flagTxt(f)}</span>`).join("")}</div>` : ""}<p class="none">${c.mine
      ? L("The seller's text wasn't pasted, so it wasn't checked for warnings. Open the ad, copy its whole page and paste it here: its photos and text come along.",
          "O texto do vendedor não foi colado, então não foi conferido. Abra o anúncio, copie a página inteira e cole aqui: as fotos e o texto vêm junto.")
      : L("CarWatch can't read ads from this site, so there are no automatic flags: read the ad carefully.",
          "O CarWatch não lê anúncios deste site, então não há alertas automáticos: leia o anúncio com atenção.")}</p>` : `
    <h3>${L("Red flags", "Alertas")}</h3>
    ${c.red.length ? `<div class="flags">${c.red.map(f => `<span class="flag${HARD().includes(f) ? " hard" : ""}">${flagTxt(f)}</span>`).join("")}</div>`
                   : `<p class="none">${c.mute ? MUTE() : c.flags_read ? L("None found in the ad text.", "Nenhum no texto do anúncio.") : L("Ad text not read yet.", "Texto do anúncio ainda não lido.")}</p>`}
    <h3>${L("Good signs", "Pontos positivos")}</h3>
    ${c.green.length ? `<div class="good-list">${c.green.map(f => `<span class="plus">${flagTxt(f)}</span>`).join("")}</div>`
                     : `<p class="none">${c.flags_read ? L("None mentioned.", "Nenhum mencionado.") : L("Ad text not read yet.", "Texto do anúncio ainda não lido.")}</p>`}
    `}
    <h3>${L("Price and score", "Preço e nota")}</h3>
    <dl class="kv">
      <dt>${L("Listed", "Pedido")}</dt><dd>${money(c.price)}${c.prev_price && c.prev_price !== c.price ? ` (${L("was", "era")} ${money(c.prev_price)})` : ""}${c.red.includes("Price hidden")
        ? `<br><span class="none">${L("The ad now shows no real price (often $1): this is the last price it showed. Often means a sale is pending.",
            "O anúncio não mostra mais um preço real (muitas vezes R$ 1): este é o último preço que mostrou. Costuma indicar venda em andamento.")}</span>` : ""}</dd>
      <dt>${DATA.areas ? L("Fair price, national", "Preço justo no Brasil") : L("Fair price", "Preço justo")}</dt><dd>${c.fair ? money(c.fair) + L(" for this car, km and year", " para este carro, km e ano") : L("Not enough cars to estimate", "Poucos carros para estimar")}${loc ? ` (${c.vs_fair > .005 ? Math.round(c.vs_fair * 100) + L("% under", "% abaixo") : c.vs_fair < -.005 ? Math.round(-c.vs_fair * 100) + L("% over", "% acima") : L("about the same", "igual")})` : ""}</dd>
      ${loc ? `<dt>${L("Local fair price", "Preço justo local")}</dt><dd>${money(c._lf)} ${L("near", "perto de")} ${esc(LOC.active.name)} (${L("prices there", "preços na área")}: ${levelTxt(localLv(c.family))}, ${basisTxt(LOCAL[kindOf(c.family)])})</dd>` : ""}
      <dt>${L("Score", "Nota")}</dt><dd><b style="color:${scoreColor(shown)}">${scoreTxt(shown)}</b> ${L("of", "de")} 10${loc ? L(" (local price)", " (preço local)") : ""}:
        ${L("price", "preço")} ${pts(valuePts)}, ${c.trans === "a" ? L("gearbox: automatic, no deduction", "câmbio: automático, sem desconto") : `${L("gearbox", "câmbio")} ${pts(gearPts)}`}, ${L("flags", "alertas e pontos positivos")} ${pts(redPts + greenPts)}</dd>
      <dt>${L("Confidence", "Confiança")}</dt><dd>${c.conf != null ? Math.round(c.conf * 100) + L("% (fewer cars of this model = less weight on price)", "% (menos carros deste modelo = menos peso no preço)") : L("n/a", "n/d")}</dd>
      ${accuracyRow(c)}
    </dl>
    ${fairBreakdown(c)}
    ${ext && !c.hist && !c.listed ? "" : historySection(c)}
    ${soldSection(c)}
    <h3>${L("The car", "O carro")}</h3>
    <dl class="kv">
      <dt>${L("Gearbox", "Câmbio")}</dt><dd>${esc(g.long)}</dd>
      <dt>Km</dt><dd>${c.km != null ? kmFull(c.km) : L("n/a", "n/d")}</dd>
      <dt>${L("Body", "Carroceria")}</dt><dd>${BD()[c.body] || L("n/a", "n/d")}</dd>
      <dt>${L("Location", "Localização")}</dt><dd>${esc(placeTxt(c.place) || L("n/a", "n/d"))}</dd>
      ${c.seller ? `<dt>${L("Seller", "Vendedor")}</dt><dd>${c.seller === "p" ? L("Private", "Particular") : L("Dealer", "Loja")}</dd>` : ""}
      <dt>${L("Listed on", "Site")}</dt><dd>${esc(site.label)}${c.listed ? `, ${fmtDate(c.listed)}` : ""}${(c.also || []).map(a =>
        `<br>${L("Also on", "Também no")} ${esc((SITES[a.source] || {label: a.source}).label)}: ${money(a.price)}${a.price === c.price ? "" : a.price > c.price
          ? L(` (${money(a.price - c.price)} more)`, ` (${money(a.price - c.price)} a mais)`) : ""}`).join("")}</dd>
      ${ext ? `<dt>${c.shared ? L("Shared", "Compartilhado em") : L("Saved", "Salvo em")}</dt><dd>${fmtDate(c.first_seen)}</dd>` : `
      <dt>${L("First seen", "Visto pela 1ª vez")}</dt><dd>${fmtDate(c.first_seen)}</dd>
      <dt>${L("Last checked", "Última verificação")}</dt><dd>${fmtDate(c.verified || c.last_seen)}</dd>`}
    </dl>
    ${(c.also || []).map(a => `<a class="secondary" href="${esc(a.url)}" target="_blank" rel="noopener">${L(`Same car on ${esc((SITES[a.source] || {label: a.source}).label)}`, `Mesmo carro no ${esc((SITES[a.source] || {label: a.source}).label)}`)}</a>`).join("")}
    ${ext ? extActions(c) : ""}
    <div class="dbar">${saveBtn(c)}${ext ? "" : `<button class="save share" type="button" data-share="${esc(c.id)}" aria-label="${L("Share", "Compartilhar")}">${ICON.share}</button>`}
      ${c.url ? `<a class="primary" href="${esc(c.url)}" target="_blank" rel="noopener">${site.label ? L(`See the ad on ${esc(site.label)}`, `Ver anúncio: ${esc(site.label)}`) : L("See the ad", "Ver o anúncio")}</a>` : ""}</div>`, L("Car details", "Detalhes do carro"), "details");
  if (ext) bindExt(c);
  else descInto(c);
}
