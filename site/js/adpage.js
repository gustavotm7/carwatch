"use strict";
// ---------- one ad's own page, copied whole ----------
// Its labels and their values ("KM", then "24.500"), the seller's own words, the photos and its address, so that a pasted
// ad has what the ads CarWatch reads itself have. The similar cars further down, the FIPE value and the site's averages are
// other numbers: they are left alone.
const AD_LABELS = {
  km: /^(km|quilometragem|quilometros?( rodados)?|hodometro|kilomet(er|re)s|mileage|odometer|kilometrage)$/, year: /^(ano|ano ?\/ ?modelo|ano( do)? modelo|year|annee)$/,
  town: /^(cidade|municipio|localizacao|location|localisation|ville)$/, gear: /^(cambio|transmissao|tipo de cambio|transmission|gearbox|boite de vitesses)$/,
  body: /^(carroceria|tipo de (veiculo|carroceria)|body( type| style)?|carrosserie)$/, color: /^(cor|cor externa|(exterior )?colou?r|couleur( exterieure)?)$/,
  fuel: /^(combustivel|fuel( type)?|carburant)$/, plate: /^(final d[ae] placa|placa final)$/, model: /^(modelo|model|modele)$/};
const INLINE = /^(km|quilometragem|ano|cidade|municipio|cambio|transmissao|carroceria|cor|combustivel|final d[ae] placa|exterior colou?r|transmission|fuel type)(?: ?: ?| )(.{1,40})$/;
const TEXT_STARTS = /^(vehicle description|sobre (este|o) (carro|veiculo|anuncio)|descricao( do (vendedor|anuncio|veiculo))?|observac(ao|oes)( do vendedor)?|comentarios? do vendedor|(seller'?s )?description|description du vendeur)$/;
const TEXT_ENDS = /^(outros opcionais|itens (de|do) (veiculo|carro|serie)|itens$|opcionais|caracteristicas|ficha tecnica|localizacao|vendedor|dados do vendedor|informac\w+ (do|sobre o) vendedor|sobre o vendedor|fale com|entre em contato|enviar (mensagem|proposta)|ver (telefone|mais|menos)|denunciar|reportar|simul|financi|seguro|historico|compartilh|perguntas|publicidade|tabela fipe|preco medio|dicas|(veiculos|carros|anuncios|ofertas) (similares|semelhantes|parecid|relacionad|recomendad)|voce tambem|quem viu|seller (information|details)|about (this|the) (vehicle|seller)|similar|report|today'?s picks|sponsored|location is approximate|send( seller)?( a)? message|messages?$|safety|see (more|less|translation)|show (more|less)|vehicle (details|specs|history))\b|^(equipment|features|specifications|basic data|technical data|accident history|listed by|price analysis|contact|website|dealer|seller|finance|insurance)$/;
const AD_MARKS = /^(about this vehicle|driven [\d.,]+ ?k?m|seller information|caracteristicas( principais)?|(sobre o|informacoes do) vendedor|itens d[eo] (veiculo|carro)|denunciar|cod\.? ?(do anuncio)?:? ?\d{7,}|ad id \d+|publicado em \d|listed .{3,30} ago)/;      // lines only an ad's own page has
const OTHER_ADS = /^((veiculos|carros|anuncios|ofertas) (similares|semelhantes|parecid|relacionad|recomendad)|voce tambem|quem viu|similar|today'?s picks|more (cars|listings)|other (cars|listings))/;      // from here on, not this ad
const GLUED = /^(Quilometragem|Munic[ií]pio|C[âa]mbio|Ano|Cor|Final d[ae] placa|Combust[ií]vel|Modelo|Bairro|KM)(?=[A-ZÀ-Ú0-9])/;     // "Quilometragem146621": two boxes side by side, shared as text
const labelOf = s => plainLine(s).replace(/ ?[:?]$/, "");
const isLabel = s => { const p = labelOf(s); return Object.values(AD_LABELS).some(rx => rx.test(p)) || TEXT_STARTS.test(p); };
function factsIn(lines) {                       // -> {km: "24.500", town: "Itu - SP", ..., yes: ["Aceita troca", ...]}
  const out = {yes: []};
  lines.flatMap(l => l.replace(GLUED, "$1 ").split(/ [·•] /)).forEach((l, i, all) => {
    const p = labelOf(l), next = all[i + 1] || "", yes = l.match(/^(.{4,60}?)[ :?]+(sim|yes)$/i);
    if (yes) out.yes.push(yes[1].trim());
    else if (/^(sim|yes)$/i.test(next) && l.length < 61 && l.length > 3 && !isLabel(l)) out.yes.push(l.replace(/[ :?]+$/, ""));
    for (const k in AD_LABELS) if (!out[k] && AD_LABELS[k].test(p) && next && next.length < 60 && !isLabel(next) && !INLINE.test(plainLine(next)) && !/^(sim|yes|nao|não|no)$/i.test(next)) return void (out[k] = next);
    const m = plainLine(l).match(INLINE), k = m && Object.keys(AD_LABELS).find(k => AD_LABELS[k].test(m[1]));
    if (k && !out[k] && !yes && (k !== "km" || /^\d[\d.,]*( km)?$/.test(m[2])) && (k !== "year" || /^\d{4}\b/.test(m[2]))) out[k] = l.slice(-m[2].length);
  });
  out.yes = [...new Set(out.yes)].slice(0, 12);
  return out;
}
function sellerWords(lines) {                   // the text under "Sobre este carro", "Descrição" or "Seller's description", up to the next heading
  let best = "";
  lines.forEach((l, i) => {
    if (!TEXT_STARTS.test(labelOf(l))) return;
    let j = i + 1;
    while (j < lines.length && j < i + 90 && !TEXT_ENDS.test(plainLine(lines[j])) && !TEXT_STARTS.test(labelOf(lines[j]))) j++;
    while (j > i + 1 && townIn(lines[j - 1])) j--;
    const text = lines.slice(i + 1, j).join("\n");
    if (text.length > best.length) best = text;
  });
  return best.length > 14 ? best : "";
}
// "Santa Cruz, Guarapuava - PR", "2301 Place Transcanadienne, Dorval, QC, H9P 2X7": the town inside a longer address
function townInside(line, hint = "") {
  const plainOne = townIn(line, hint);
  if (plainOne || line.length > 140) return plainOne;
  const ufs = [...new Set(Object.values(REGIONS[COUNTRY]))].join("|"), m = [...line.matchAll(new RegExp(`(?:^|[,(] ?|- )(\\p{L}[\\p{L} .'’-]{1,40}?) ?(?:,|-|–|\\/) ?(${ufs})(?![\\p{L}])`, "gu"))].pop();
  return m ? townIn(m[1].replace(/^.*- /, "") + ", " + m[2]) : null;
}
function photosIn(el) {                         // every photo once, the largest copy of each, from the site's own picture server
  const seen = new Map(), hosts = {}, size = u => +(u.match(/[?&](?:w|width)=(\d+)/) || [])[1] || 0;
  const worth = u => /\/_fotos\/anunc|img\.olx\.com\.br\/images|mlstatic\.com\/D_|scontent[\w.-]*\.fbcdn/.test(u) ? 9 : /\.(png|gif)([?#]|$)/i.test(u) ? .2 : 1;      // drawings may outnumber the photos
  for (const u of picsIn(el)) {
    const k = u.replace(/[?#].*$/, "").replace(/\.\w{3,4}$/, ""), host = hostOf(u);
    if (!seen.has(k)) hosts[host] = (hosts[host] || 0) + worth(u);
    if (!seen.has(k) || size(u) > size(seen.get(k))) seen.set(k, u);
  }
  const main = Object.keys(hosts).sort((a, b) => hosts[b] - hosts[a])[0];
  return [...seen.values()].filter(u => hostOf(u) === main).slice(0, 24);
}
const MONTHS = ["jan", "fev|feb", "mar", "abr|apr", "mai|may", "jun", "jul", "ago|aug", "set|sep", "out|oct", "nov", "dez|dec"];
function postedIn(lines) {                      // "Publicado em 24/03", "Publicado há 20 dias", "Listed 3 weeks ago" -> the day, or ""
  const back = n => new Date(Date.now() - n * DAY).toISOString().slice(0, 10), now = new Date();
  for (const l of lines) {
    const p = plainLine(l), ago = p.match(/^(?:.{0,40}\b)?(?:publicado|anunciado|listed|posted) (?:ha |about |over )?(\d+|an?|uma?) (hora|dia|semana|mes|ano|minut\w*|hour|day|week|month|year)/), on = p.match(/\b(?:publicado|anunciado|inserido)(?: em)?:? (\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?/),
      name = p.match(/\b(?:publicado|anunciado)(?: em)?:? (\d{1,2}) de (\w{3})/);
    if (ago) return back((+ago[1] || 1) * ({d: 1, s: 7, w: 7, m: 30, a: 365, y: 365}[/^(hora|hour|minut)/.test(ago[2]) ? "" : ago[2][0]] || 0));
    const day = on ? +on[1] : name ? +name[1] : 0, month = on ? +on[2] : name ? MONTHS.findIndex(m => new RegExp("^(" + m + ")").test(name[2])) + 1 : 0;
    if (day && month) {
      const y = +(on?.[3] || now.getFullYear()), t = new Date(Date.UTC(y, month - 1, day));
      if (t > now) t.setUTCFullYear(y - 1);
      return t.toISOString().slice(0, 10);
    }
  }
  return "";
}
// The ad's address: the page's own (the bookmark and Chrome's Share send it), or the one inside its share buttons
function ownLink(doc) {
  for (const a of doc.querySelectorAll("a[href]")) {
    let h = a.getAttribute("href");
    if (!/whatsapp|wa\.me|sharer|share|twitter|telegram|t\.me|mailto/i.test(h)) continue;
    for (let n = 0; n < 2; n++) try { h = decodeURIComponent(h); } catch (e) { break; }
    const u = (h.slice(8).match(/https?:\/\/[^\s"'<>&]+/g) || []).find(adKey);
    if (u) return linkOf(u);
  }
  return "";
}
// {html, text, url} -> one ad with all its page says, or null when it isn't one ad's page
function readAd({html = "", text = "", url = ""}) {
  let own = [url, (text.match(/https?:\/\/[^\s"]+/g) || []).pop() || ""].find(adKey) || "", lines = tidyLines(text.replace(/https?:\/\/\S+/g, " ").split("\n")), photos = [], left = "", maybe = null, got = "text";         // got: how it came, to say why there are no photos
  if (html) {
    const doc = new DOMParser().parseFromString(html, "text/html"), whole = el => { const l = textLines(el); return !!sellerWords(l) || Object.keys(factsIn(l)).length > 3; };
    const page = doc.querySelector("meta[name=cw-page]")?.content || "";
    own ||= page; got = page ? "mark" : "page";
    const key = own && adKey(own);
    for (const {href, el, all, as} of adsByLink(doc)) {     // the other ads on the page go; a piece with the ad's own text and labels stays, and its link may be the ad's
      if (adKey(href) === key || whole(el)) { if (adKey(href) !== key) maybe ||= {href, price: pricesIn(textLines(loneAd(as[0]))).find(p => p.price)?.price}; continue; }
      for (const e of all) if (e !== doc.body && e !== doc.documentElement) e.remove();
    }
    own ||= ownLink(doc);
    lines = textLines(doc.body); photos = photosIn(doc.body); left = doc.body.innerHTML;
  }
  const facts = factsIn(lines), say = sellerWords(lines), marks = Object.keys(facts).length - 1 + facts.yes.length + lines.filter(l => AD_MARKS.test(plainLine(l))).length, known = adKey(own) ? linkOf(own) : "";
  const T = lines.map(namesCar), priced = pricesIn(lines, i => T[i]).filter(p => p.price), named = lines.filter((l, i) => T[i] && l.length < 90).length;
  if (!known && !say && (marks < 3 || priced.length > 3)) return null;
  // The title: a line naming a car, the closest above a price (the model alone is also in the page's menu)
  const near = priced.map(p => { let t = p.at; while (t >= 0 && !T[t]) t--; return {p, t, gap: t < 0 ? 99 : p.at - t}; }).sort((a, b) => (a.gap > 14) - (b.gap > 14) || a.p.at - b.p.at)[0];
  let t = near && near.t >= 0 ? near.t : T.indexOf(true);
  while (t > 0 && T[t - 1] && !identify(lines[t] + " " + (lines[t + 1] || ""), "", yearIn(facts.year || ""), "") && lines[t - 1].length > 5) t--;
  if (t < 0 && !known) return null;
  const digits = v => /^\d[\d.,]*$/.test(v || "") ? v + " km" : v, hint = (hostOf(known).match(/^([a-z]{2})\.olx\.com\.br$/) || [])[1]?.toUpperCase() || "";
  const after = near ? lines.slice(near.p.end + 1, near.p.end + 14).filter(l => !isLabel(l)) : [], from = Math.max(0, t), stop = lines.findIndex((l, i) => i > from && OTHER_ADS.test(plainLine(l))), around = lines.slice(from, stop < 0 ? from + 260 : stop);
  const card = readCard([lines[t] || "", lines[t + 1] || "", facts.year, digits(facts.km), facts.town, facts.gear, facts.body, ...after].filter(Boolean), {url: known, hint, title: lines[t] ? 0 : -1, about: say});
  const said = townsNamed(facts.town || "").filter((x, i, l) => x[1] === hint || l.length === 1)[0];        // "Município: Goiânia", the state in the address
  const town = townInside(facts.town || "", hint) || (said ? {name: said[0] + ", " + said[1], geo: [said[2], said[3]]} : card.town || around.map(l => townInside(l, hint)).find(Boolean)) || null;
  const gear = facts.gear ? CARD_MANUAL.test(plain(facts.gear)) ? "m" : CARD_AUTO.test(plain(facts.gear)) ? "a" : card.gear : card.gear;
  const extra = [facts.color && `${L("Colour", "Cor")}: ${facts.color}`, facts.fuel && `${L("Fuel", "Combustível")}: ${facts.fuel}`, facts.plate && `${L("Plate ends in", "Final de placa")}: ${facts.plate}`, ...facts.yes].filter(Boolean).join(". ");
  const flags = flagsOf([card.title, say, facts.yes.join(". ")].filter(Boolean).join(". "));
  const year = card.year || yearIn(facts.model || "") || yearIn(say.slice(0, 160)) || null, again = !card.year && year ? readCard([lines[t], String(year)], {url: known, hint, title: 0, about: say}) : card;      // "BMW E36 Z3M see ad": the year is in the text
  // The only link inside the ad's text may be another ad's ("see also"): it counts when its address names this car and year, and no other price stands by it
  const names = u => { const p = urlPath(u), y = yearIn(p), c = carNamed(pathWords(hostOf(u), p), y || year, ""); return !!c && c.name === again.name && (!y || y === year); };
  const link = known || (maybe && names(maybe.href) && [undefined, near?.p.price].includes(maybe.price) ? linkOf(maybe.href) : "");
  return {...card, name: again.name, version: again.version, body: again.body, year, town, gear, price: near?.p.price || null, site: link ? siteOf(hostOf(link)) : siteIn(html ? lines.join(" ") : text), host: hostOf(link), url: link, photo: photos[0] || "", photos, desc: [say.slice(0, 3000), extra && extra + "."].filter(Boolean).join("\n\n"),
    red: flags.red, green: flags.green, read: !!say, seller: /\b(particular|proprietario|private seller|for sale by owner)\b/.test(plain(facts.yes.join(" ") + " " + after.join(" "))) ? "p" : "",
    got, posted: postedIn(lines), numbers: [...new Set(left.match(/\b\d{7,10}\b/g) || [])].slice(0, 200)};
}
