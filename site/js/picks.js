"use strict";
// ---------- Daily picks: the best 5 ads of the day in each category ----------
// Categories come from what enthusiasts say (forums, Reddit, Hagerty, Road & Track, Grassroots Motorsports)
// and from the data itself (new, price cuts, km, days listed, budget, distance). A car needs to pass the
// checks below to be picked: no serious title or accident flag, not "too good to be true", photos, a price.
const PICK_CATS = [
  {id: "track", grp: "type", en: ["Track-day starters", "Light, cheap to run and forgiving: the cars track-day regulars tell beginners to buy."],
   pt: ["Para começar na pista", "Leves, baratos de manter e fáceis de guiar: os carros que quem anda em track day indica para iniciantes."],
   src: "r/CarTrackDays, Grassroots Motorsports, Road & Track",
   fam: ["MX5_NA", "MX5_NB", "MX5_NB_MS", "MX5_NC", "ZN6", "ZC6", "S2K_AP1", "S2K_AP2", "FA5_SI", "FB_SI", "ITR_DC2", "RSX_S", "EP3", "FK8",
         "B986", "B986S", "B987", "B987S", "Z350", "E46_330", "C5", "M2_F87", "M2C_F87"]},
  {id: "drift", grp: "type", en: ["Drift-ready", "Rear-drive, easy to slide and backed by a big aftermarket: grassroots drift favourites."],
   pt: ["Prontos para drift", "Tração traseira, fáceis de sair de traseira e com muitas peças: os favoritos do drift amador."],
   src: "Drifted, Fast Car, CarGurus, HotCars",
   fam: ["S13", "S14", "S15", "S13_240", "S14_240", "RPS13", "Z350", "Z370", "AE86", "E46_330", "E46M3", "GC_BK1", "GC_BK2", "MX5_NA", "MX5_NB", "JZX100", "E36M3"]},
  {id: "revs", grp: "type", en: ["High-revving NA engines", "No turbo, all revs: the engines enthusiasts rank among the best ever made."],
   pt: ["Aspirados de giro alto", "Sem turbo e com muito giro: motores que os entusiastas colocam entre os melhores já feitos."],
   src: "Car and Driver, Goodwood, evo, S2Ki",
   fam: ["S2K_AP1", "S2K_AP2", "ITR_DC2", "EP3", "RSX_S", "E30M3", "E46M3", "Z4M_R", "Z4M_C", "E9XM3", "E60M5", "RX8", "NSX_NA1", "NSX_NA2", "NSX_NA2F"]},
  {id: "classic", grp: "type", en: ["Future classics", "Models whose values are rising, several on Hagerty's Bull Market lists."],
   pt: ["Clássicos do futuro", "Modelos que estão valorizando; vários estão nas listas de valorização da Hagerty."],
   src: "Hagerty Bull Market 2025 and 2026, Hagerty price guide",
   fam: ["S2K_AP1", "S2K_AP2", "ITR_DC2", "MX5_NB", "MX5_NB_MS", "GTR_R32", "GTR_R33", "GTR_R34", "E60M5", "C6Z06", "E46M3", "E9XM3",
         "NSX_NA1", "NSX_NA2", "NSX_NA2F", "Z4M_C", "A80_TT", "RX7_FD", "E82_1M", "M2CS_F87"]},
  {id: "sleeper", grp: "type", en: ["Sleepers", "Quick cars that look ordinary."], pt: ["Lobos em pele de cordeiro", "Carros rápidos com cara de carro comum."],
   src: "Road & Track, Hagerty, HotCars", fam: ["E39M5", "E9X_335", "JZX100", "E91"]},
  {id: "tuner", grp: "type", en: ["Tuner platforms", "Engines known to take big power with tuning and bolt-ons."],
   pt: ["Bases para preparação", "Motores conhecidos por aguentar muita potência com preparação."],
   src: "Bimmerpost, Spool Street, EvoM, NASIOC",
   fam: ["E9X_335", "E82_135", "EVO1", "EVO2", "EVO3", "EVO4", "EVO5", "EVO6", "EVO7", "EVO8", "EVO9", "EVO9W", "EVOX", "STI_GC", "STI_GD", "STI_GR", "STI_VA", "GC_BK1", "GC_BK2", "A80_TT", "Z32_TT", "MR2_SW20T", "VR4",
         "GTR_R32", "GTR_R33", "GTR_R34", "S13", "S14", "S15", "RPS13", "A70_TT"]},
  {id: "easy", grp: "type", en: ["Low-drama ownership", "Known for running for years on routine maintenance."],
   pt: ["Pouca dor de cabeça", "Conhecidos por durar anos só com manutenção básica."],
   src: "The Drive, S2Ki, Classic Motorsports, Road & Track",
   fam: ["MX5_NA", "MX5_NB", "MX5_NB_MS", "MX5_NC", "S2K_AP1", "S2K_AP2", "FA5", "FA5_SI", "FB", "FB_SI", "ITR_DC2", "RSX_S", "EP3",
         "ZN6", "ZC6", "C5", "YARIS_S"]},
  {id: "v8", grp: "type", en: ["Eight cylinders and up", "V8s, and the E60 M5's V10."], pt: ["Oito cilindros ou mais", "V8 e o V10 do M5 E60."],
   fam: ["S197_46", "S197_50", "S550", "CAM5_SS", "C5", "C5Z06", "C6", "C6Z06", "C6ZR1", "GTO_LS1", "GTO_LS2", "E9XM3", "E39M5", "E60M5"]},
  {id: "awd", grp: "type", en: ["Turbo all-wheel drive", "Rally heroes and Skylines: grip in any weather."], pt: ["Turbo com tração integral", "Heróis do rali e Skylines: aderência em qualquer tempo."],
   fam: ["EVO1", "EVO2", "EVO3", "EVO4", "EVO5", "EVO6", "EVO7", "EVO8", "EVO9", "EVO9W", "EVOX", "STI_GC", "STI_GD", "STI_GR", "STI_VA", "GTR_R32", "GTR_R33", "GTR_R34", "VR4"]},
  {id: "rotary", grp: "type", en: ["Rotary", "Wankel engines: RX-7 and RX-8."], pt: ["Motor rotativo", "Motores Wankel: RX-7 e RX-8."],
   fam: ["RX7_FB", "RX7_FC", "RX7_FC_T2", "RX7_FD", "RX8"]},
  {id: "jdm90", grp: "type", en: ["90s JDM heroes", "Japan's golden era, 1989 to 2002."], pt: ["Japoneses dos anos 90", "A era de ouro japonesa, de 1989 a 2002."],
   fam: ["A70", "A70_TT", "A80", "A80_TT", "GTR_R32", "GTR_R33", "GTR_R34", "RX7_FC", "RX7_FC_T2", "RX7_FD", "NSX_NA1", "NSX_NA2", "Z32", "Z32_TT",
         "S13", "S14", "S15", "S13_240", "S14_240", "RPS13", "JZX100", "ITR_DC2", "VR4", "MR2_SW20", "MR2_SW20T", "BB6", "BB6_SH", "MX5_NA", "MX5_NB", "EVO1", "EVO2", "EVO3", "EVO4", "EVO5", "EVO6", "EVO7", "STI_GC"],
   test: c => c.year >= 1989 && c.year <= 2002},
  {id: "old", grp: "type", en: ["Built before 1990", "Classics from the 70s and 80s."], pt: ["Antes de 1990", "Clássicos dos anos 70 e 80."], test: c => c.year && c.year < 1990},
  {id: "roof", grp: "type", en: ["Roadsters and convertibles", "Roof down, all of them."], pt: ["Roadsters e conversíveis", "Todos de capota aberta."], test: c => c.body === "conv"},
  {id: "doors", grp: "type", en: ["Fun with four doors", "Sedans, wagons and hatchbacks you can live with."], pt: ["Diversão com quatro portas", "Sedãs, peruas e hatches para o dia a dia."],
   test: c => ["sedan", "wagon", "hatch"].includes(c.body)},
  {id: "fresh", grp: "today", en: ["Just listed", "First seen in the last 3 days."], pt: ["Recém-anunciados", "Vistos pela primeira vez nos últimos 3 dias."], test: c => isNew(c)},
  {id: "drop", grp: "today", en: ["Price just dropped", "Biggest cuts since CarWatch first saw the ad."], pt: ["Preço acabou de cair", "Maiores reduções desde que o CarWatch viu o anúncio."],
   test: c => { const t = totalChange(c); return t && t.diff < 0 && -t.diff / t.from >= .02; },
   rank: c => { const t = totalChange(c); return -t.diff / t.from; }},
  {id: "near", grp: "today", en: ["Near you", "Within the distance you set."], pt: ["Perto de você", "Dentro da distância que você escolheu."], test: c => c._near},
  {id: "cheap", grp: "money", en: ["Under $15k", "The best cars at the lowest prices."], pt: ["Até R$ 60 mil", "Os melhores carros pelos menores preços."],
   test: c => c.price <= (COUNTRY === "BR" ? 60000 : 15000)},
  {id: "lowkm", grp: "money", en: ["Low km for the year", "Well under the usual distance for their age."], pt: ["Km baixa para o ano", "Bem abaixo da quilometragem normal para a idade."],
   test: c => c.km > 0 && c.year && c.km / Math.max(1, new Date().getFullYear() - c.year + .5) < 6000},
  {id: "deal", grp: "money", en: ["Room to negotiate", "Listed 60 days or more at a fair price or better: sellers may move."],
   pt: ["Espaço para negociar", "Anunciados há 60 dias ou mais por preço justo ou melhor: o vendedor pode ceder."],
   test: c => c.days >= 60 && ["great", "good", "fair"].includes(dealC(c)), rank: c => c.days},
];
PICK_CATS.push(
  {id: "hothatch", grp: "type", en: ["Hot hatches", "Practical hatchbacks with real performance."], pt: ["Hot hatches", "Hatches práticos com desempenho de verdade."],
   src: "What Car, PistonHeads, Auto Express, Grassroots Motorsports",
   fam: ["GTI_MK5", "GTI_MK6", "GTI_MK7", "GOLFR_MK7", "FOCUS_ST3", "FIESTA_ST", "MS3_BK", "MS3_BL", "VELO_N", "R53", "EP3", "FK8",
         "GOLF4_GTI", "GOL_GTI1", "GOL_GTI2", "GOL_GTI3", "GOL_GTS", "PUNTO_TJET", "SANDERO_RS", "DS3_THP", "P208_GT", "F500_ABARTH", "KA_SPORT", "UNO_TURBO", "XR3_MK3", "XR3_MK5", "KADETT_GSI"]},
  {id: "brclassic", grp: "type", en: ["Brazilian classics", "The Brazilian-built cars collectors chase, several up strongly on Fipe."],
   pt: ["Clássicos nacionais", "Os nacionais que os colecionadores procuram; vários valorizaram forte na Fipe."], src: "Fipe via NSC Total, AutoPapo, Autoo, Garagem 360",
   fam: ["GOL_GTI1", "GOL_GTI2", "GOL_GTI3", "GOL_GTS", "XR3_MK3", "XR3_MK5", "KADETT_GSI", "VECTRA_GSI", "OMEGA_A", "OPALA", "OPALA_SS", "PUMA_GT",
         "UNO_TURBO", "TEMPRA_TURBO", "MAREA_TURBO", "CHEVETTE"]},
  {id: "brturbo", grp: "type", en: ["Brazilian factory turbos", "From the 1994 Uno Turbo to the T-Jet."], pt: ["Turbos de fábrica nacionais", "Do Uno Turbo de 1994 ao T-Jet."],
   src: "AutoPapo, iCarros", fam: ["UNO_TURBO", "TEMPRA_TURBO", "MAREA_TURBO", "PUNTO_TJET", "GOLF4_GTI"]},
  {id: "dailyd", grp: "money", en: ["Daily drivers", "The sensible cars on the list."], pt: ["Carros do dia a dia", "Os carros sensatos da lista."], daily: true},
  {id: "paper", grp: "money", en: ["Paper trail", "Ads that mention service records, one owner or the big jobs already done."],
   pt: ["Com histórico", "Anúncios que citam revisões, único dono ou os serviços caros já feitos."],
   test: c => c.green.some(f => PAPER.includes(f)), rank: c => c.green.filter(f => PAPER.includes(f)).length * 10 + (scoreOf(c) ?? 0)},
  {id: "auction", grp: "money", en: ["Under auction prices", "Asking less than similar cars sold for on Bring a Trailer."],
   pt: ["Abaixo dos leilões", "Pedindo menos do que carros parecidos venderam no Bring a Trailer."],
   test: c => c.sold && c.sold.vs != null && c.sold.vs >= .1, rank: c => c.sold.vs},
  {id: "fipe", grp: "money", en: ["Under Fipe", "Asking at least 8% under the Fipe reference price."], pt: ["Abaixo da Fipe", "Pedindo pelo menos 8% abaixo do preço da tabela Fipe."],
   test: c => c.fipe && c.price < c.fipe * .92, rank: c => 1 - c.price / c.fipe});
const PAPER = ["Service records", "One owner", "Clutch done", "Rod bearings done", "VANOS/timing done", "Gearbox serviced"];
const PICK_MORE4 = {                             // batch 4
  track: ["GRC", "DE_INT", "DE_INTS", "CL9", "CU2", "ELISE_S2"], revs: ["CL9", "CU2", "ELISE_S2"], easy: ["CL9", "CU2", "DE_INT"],
  classic: ["ELISE_S2", "D32A", "MAVERICK", "DART_BR", "SP2", "CORSA_GSI"], sleeper: ["B6_S4", "B7_S4", "B8_S4"],
  tuner: ["GRC", "D32A", "B5_S4", "B8_S4", "BRAVO_TJET"], v8: ["LC_CHAL", "B6_S4", "B7_S4", "MAVERICK", "DART_BR"],
  awd: ["GRC", "D32A", "B5_S4", "B6_S4", "B7_S4", "B8_S4"], hothatch: ["GRC", "DE_INTS", "CORSA_GSI", "BRAVO_TJET", "R56_S", "R56_JCW"],
  brclassic: ["MAVERICK", "DART_BR", "SP2", "MONZA", "CORSA_GSI"], brturbo: ["BRAVO_TJET"],
};
const PICK_MORE = {                              // the new cars in the categories they belong to
  track: ["MX5_ND", "ZN8", "ZD8", "FG2_SI", "FG4_SI", "FC3_SI", "GTI_MK5", "GTI_MK6", "GTI_MK7", "FOCUS_ST3", "FIESTA_ST", "C987", "C987S", "C981", "C981S", "SANDERO_RS"],
  drift: ["E36_3", "IS300_XE10", "CHEVETTE", "OPALA", "OPALA_SS", "ZN8", "ZD8"],
  revs: ["FG2_SI", "B986S", "P996", "P997", "P997S", "C987S", "C981S"],
  classic: ["GOL_GTI1", "GOL_GTI2", "XR3_MK3", "VECTRA_GSI", "OMEGA_A", "OPALA_SS", "UNO_TURBO", "S130", "S130_T", "BA4", "BB1", "R53", "TT_8N"],
  sleeper: ["E39_540", "CHEVY_SS", "G8_GXP", "CTSV2", "OMEGA_A", "MAREA_TURBO"],
  tuner: ["GTI_MK5", "GTI_MK6", "GTI_MK7", "GOLFR_MK7", "FOCUS_ST3", "MS3_BK", "MS3_BL", "VELO_N", "ELAN_N", "WRX_GD", "WRX_GR", "WRX_VA", "S130_T",
          "GOLF4_GTI", "PUNTO_TJET", "MAREA_TURBO", "TT_8N"],
  easy: ["MX5_ND", "ZN8", "ZD8", "FG2_SI", "FG4_SI", "IS300_XE10"],
  v8: ["CHEVY_SS", "G8_GXP", "CTSV2", "E39_540"],
  awd: ["WRX_GD", "WRX_GR", "WRX_VA", "GOLFR_MK7", "TT_8N"],
  jdm90: ["BA4", "BB1"],
};
for (const k of PICK_CATS) if (PICK_MORE[k.id]) k.fam = [...k.fam, ...PICK_MORE[k.id]];
for (const k of PICK_CATS) if (PICK_MORE4[k.id] && k.fam) k.fam = [...k.fam, ...PICK_MORE4[k.id]];
const PICK_GROUPS = [["today", "Today", "Hoje"], ["type", "By kind of car", "Por tipo de carro"], ["money", "Price and condition", "Preço e estado"]];
let PICK_OPEN = new Set(["garage"]);
function pickable(c) {
  return c.price > 0 && (c.photos || []).length && !noDeal(c) && dealC(c) !== "sus" && !c.red.some(f => HARD().includes(f));
}
function topFive(cars, rank) {                   // best first, at most 2 of the same model
  const by = (rank || (c => scoreOf(c) ?? -1)), out = [], per = {};
  for (const c of cars.slice().sort((a, b) => by(b) - by(a) || a.price - b.price)) {
    const n = allNames().find(x => x.name === c.name), k = n ? mKey(n) : c.name;
    if ((per[k] || 0) >= 2) continue;
    per[k] = (per[k] || 0) + 1; out.push(c);
    if (out.length === 5) break;
  }
  return out;
}
function pickWhy(c) {                            // up to three short reasons
  const r = [], vs = vsOf(c), d = dealC(c), t = totalChange(c);
  if (d === "great" || d === "good") r.push(dealTxt(vs));
  if (isNew(c)) r.push(L("new", "novo"));
  if (t && t.diff < 0) r.push(`${L("down", "baixou")} ${money(-t.diff)}`);
  if (c.km > 0 && c.year && c.km / Math.max(1, new Date().getFullYear() - c.year + .5) < 6000) r.push(L("low km", "km baixa"));
  if (c.days >= 60) r.push(`${c.days} ${L("days listed", "dias anunciado")}`);
  if (c._dist != null && LOC.active) r.push(`${Math.round(c._dist)} km`);
  return r.slice(0, 3).join(", ");
}
function picksView() {
  const near = LOC.active ? applyLoc(DATA.cars.slice()) : (LOCAL = null);
  const nearIds = new Set((near || []).map(c => c.id));
  const dailyNames = new Set([...(DATA.names || []), ...(DATA.names_all || [])].filter(n => n.daily).map(n => n.name));
  const pool = DATA.cars.filter(pickable);
  for (const c of pool) c._near = nearIds.has(c.id);
  const M = modelsHere(), cats = [];
  const gNames = new Set(garageList().flatMap(e => { const m = M.get(e.k); return m ? garageGens(m).map(g => g.name) : []; }));
  if (gNames.size) cats.push({id: "garage", grp: "today", en: [L("Your garage", "Sua garagem"), ""], pt: ["Sua garagem", ""], cars: topFive(pool.filter(c => gNames.has(c.name)))});
  for (const k of PICK_CATS) {
    const fam = k.fam ? new Set(k.fam) : null;
    const cs = pool.filter(c => (!!k.daily === dailyNames.has(c.name)) && (!fam || fam.has(c.family)) && (!k.test || k.test(c)));
    if (cs.length >= 3) cats.push({...k, cars: topFive(cs, k.rank)});
  }
  // what's new since the last data day this phone saw, and what dropped out (sold or taken down)
  const day = String(DATA.updated || "").slice(0, 10), seenKey = "cw-picks-" + COUNTRY + (AUTO ? "-a" : "");
  const all = [...new Map(cats.flatMap(k => k.cars).map(c => [c.id, c])).values()];
  let seen = lsGet(seenKey, null);
  if (!seen || seen.day !== day) {
    seen = {day, ids: all.map(c => c.id), prev: seen ? seen.ids : [], prevInfo: seen ? seen.info || {} : {},
            info: Object.fromEntries(all.map(c => [c.id, `${c.year || ""} ${c.name}, ${money(c.price)}`]))};
    lsSet(seenKey, seen);
  }
  const prev = new Set(seen.prev || []), live = new Set(DATA.cars.map(c => c.id));
  const gone = (seen.prev || []).filter(id => !live.has(id)).map(id => (seen.prevInfo || {})[id]).filter(Boolean);
  const row = (c, i) => `<li><button type="button" class="pkr" data-car="${esc(c.id)}">
      <span class="pkr-n">${i + 1}</span>
      <span class="pkr-ph">${(c.photos || [])[0] ? `<img class="mph" src="${esc(c.photos[0])}" alt="" loading="lazy" decoding="async">` : ""}</span>
      <span class="pkr-t"><b>${esc(`${c.year || ""} ${c.name}`)}</b><span>${money(c.price)}, ${kmFmt(c.km)}${c.place ? `, ${esc(c.place)}` : ""}</span>
        <span class="pkr-w">${esc(pickWhy(c))}${prev.size && !prev.has(c.id) ? ` <i>${L("New pick", "Nova escolha")}</i>` : ""}</span></span>
      <span class="pkr-s" style="color:${scoreColor(scoreOf(c))}">${scoreTxt(scoreOf(c))}</span></button></li>`;
  let html = `<section class="picks"><header class="picks-h"><h2>${L("Today's picks", "Escolhas do dia")}</h2>
    <p>${L("The 5 best ads in each category, by score. At most 2 of the same model; no serious title or accident flags, no prices too good to be true.",
           "Os 5 melhores anúncios de cada categoria, pela nota. No máximo 2 do mesmo modelo; sem alertas graves e sem preços bons demais para ser verdade.")}</p></header>`;
  for (const [g, en, pt] of PICK_GROUPS) {
    const ks = cats.filter(k => k.grp === g);
    if (!ks.length) continue;
    html += `<h3 class="picks-g">${L(en, pt)}</h3>`;
    for (const k of ks) {
      const [title, why] = PT() ? k.pt : k.en, open = PICK_OPEN.has(k.id), top = k.cars[0];
      html += `<div class="pkc"><button class="pkc-h" type="button" data-pcat="${k.id}" aria-expanded="${open}">
          <span class="t"><b>${esc(k.id === "garage" ? L("Your garage", "Sua garagem") : title)}</b>
          <small>${open && why ? esc(why) : top ? esc(`1. ${top.year || ""} ${top.name}, ${money(top.price)}`) : ""}</small></span>
          <svg class="chev" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg></button>
        ${open ? `<ol class="pkl">${k.cars.map(row).join("")}</ol>${k.src ? `<p class="pkc-src">${L("Based on", "Com base em")}: ${esc(k.src)}</p>` : ""}` : ""}</div>`;
    }
  }
  if (gone.length) html += `<h3 class="picks-g">${L("Gone since your last visit", "Saíram desde a última visita")}</h3><p class="pkc-gone">${gone.map(esc).join("<br>")}</p>`;
  return html + `</section>`;
}
