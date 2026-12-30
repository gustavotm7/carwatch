// The app in a phone-sized browser, on the site's current data: node tests/ui/app.test.js
// Photos and other outside addresses are answered here, so the tests need no internet.
const {chromium, devices} = require("playwright");
const assert = require("node:assert/strict"), fs = require("node:fs"), http = require("node:http"), path = require("node:path");
const SITE = path.join(__dirname, "../../site");
const TYPES = {".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png"};
const GIF = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
const data = f => JSON.parse(fs.readFileSync(path.join(SITE, "data", f), "utf8"));
const asked = [];                                 // the addresses the server saw
const srv = http.createServer((q, r) => {
  asked.push(q.url);
  let p = path.join(SITE, decodeURIComponent(q.url.split("?")[0]));
  if (p.endsWith(path.sep)) p += "index.html";
  fs.readFile(p, (e, b) => { r.writeHead(e ? 404 : 200, {"Content-Type": TYPES[path.extname(p)] || "text/plain"}); r.end(e ? "" : b); });
});
let browser, base;

// A phone. country: a returning user's store ("" = first visit); json: {file: fn(data)} changes a data file on its way;
// photo(url): false makes that photo fail
async function phone({country = "CA", json = {}, photo = () => true, sw = "block", url = "", store = {}, pub = false, ...ctxOpts} = {}) {
  const ctx = await browser.newContext({...devices["Pixel 7"], serviceWorkers: sw, timezoneId: "America/Toronto", locale: "en-CA", ...ctxOpts});
  await ctx.addInitScript(([c, s]) => {
    if (c && !localStorage.getItem("cw-country")) localStorage.setItem("cw-country", c);
    for (const k in s) if (!localStorage.getItem(k)) localStorage.setItem(k, s[k]);
    window.opened = []; window.open = u => { window.opened.push(u); };
  }, [country, store]);
  if (pub) await ctx.route(u => u.origin === base && u.pathname === "/",    // the page as tools/build_public.py marks it
    r => r.fulfill({contentType: "text/html", body: fs.readFileSync(path.join(SITE, "index.html"), "utf8").replace("<html", '<html data-app="public"')}));
  const p = await ctx.newPage();
  p.errors = [];
  p.setDefaultTimeout(8000);
  p.on("pageerror", e => p.errors.push(e.message));
  await ctx.route(u => u.origin !== base, r => r.request().resourceType() !== "image" ? r.abort()
    : photo(r.request().url()) ? r.fulfill({contentType: "image/gif", body: GIF}) : r.fulfill({status: 404, contentType: "application/xml", body: "<Error/>"}));
  for (const f in json) await ctx.route(u => u.pathname === "/data/" + f, r => { const d = fs.existsSync(path.join(SITE, "data", f)) ? data(f) : {}; r.fulfill({json: json[f](d) || d}); });
  await p.goto(base + "/" + url);
  await p.waitForSelector("#list .card, #list .empty");
  p.done = async () => { assert.deepEqual(p.errors, [], "page errors"); await ctx.close(); };
  return p;
}
const sheetText = p => p.locator("#sheet").innerText();
const settle = p => p.waitForTimeout(350);        // a sheet's slide in or out
async function drag(p, sel, dx, dy) {              // one finger, from the middle of an element
  const cdp = p.cdp ??= await p.context().newCDPSession(p), b = await p.locator(sel).first().boundingBox();
  const x = b.x + b.width / 2, y = b.y + b.height / 2, touch = (type, pts) => cdp.send("Input.dispatchTouchEvent", {type, touchPoints: pts});
  await touch("touchStart", [{x, y}]);
  for (let i = 1; i <= 10; i++) { await touch("touchMove", [{x: x + dx * i / 10, y: y + dy * i / 10}]); await p.waitForTimeout(16); }
  await touch("touchEnd", []);
  await p.waitForTimeout(700);
}
// A page of results as other sites build them: links, pictures, installments, badges, a menu and a footer around the ads
const brl = n => n.toLocaleString("pt-BR"), cad = n => n.toLocaleString("en-CA");
const olxAd = (c, id) => { const u = `https://sp.olx.com.br/regiao-de-sorocaba/autos-e-pecas/carros-vans-e-utilitarios/anuncio-${id}?lis=listing_1`;
  return `<section><div><a href="${u}"><img src="https://img.olx.com.br/thumbs/${id}.webp" alt="${c.title}"></a><span>1/12</span></div><div><a href="${u}"><h2>${c.title} ${c.year}</h2></a><div>${brl(c.km)} km</div><div>${c.year}</div>
    <div>Gasolina</div><div>${c.gear || "Manual"}</div></div><h3>R$ ${brl(c.price)}</h3>${c.old ? `<p>R$ ${brl(c.old)}</p>` : ""}<p>Parcelas a partir de</p><p>R$ 1.918</p><p>Sorocaba, Jardim Saira</p><p>15 de ago, 09:59</p><button>Chat</button></section>`; };
const olxPage = cars => `<header><a href="https://www.olx.com.br/">OLX</a><h1>Carros à venda</h1><p>1 - 50 de 1.204 resultados</p></header><main>${cars.map((c, i) => olxAd(c, 1300000000 + (c.id || i))).join("")}</main>
  <footer><a href="https://ajuda.olx.com.br/s/article/1234567">Ajuda</a><p>Honda Civic a partir de R$ 30.000</p></footer>`;
const paste = (p, html, text = "") => p.evaluate(([html, text]) => {
  const d = new DataTransfer(); if (html) d.setData("text/html", html); d.setData("text/plain", text);
  document.querySelector("#evPaste").dispatchEvent(new ClipboardEvent("paste", {clipboardData: d, bubbles: true, cancelable: true}));
}, [html, text]);
const rowsOf = p => p.locator("#pgList li").evaluateAll(l => l.map(x => x.querySelector(".pkr-t").innerText.replace(/\s+/g, " ")));

const galleryCar = f => { const m = data(f + "_photos.json"); return data(f + ".json").cars.find(c => (m[c.id] || "").split(" ").length > 3); };

const tests = {
  async "first visit: the country is guessed, asked once, and the app is explained"() {
    const p = await phone({country: "", timezoneId: "America/Fortaleza", locale: "pt-BR"});
    await settle(p);
    assert.match(await sheetText(p), /Onde você está procurando/);
    await p.click("[data-where=CA]");
    await p.waitForFunction("COUNTRY === 'CA' && DATA");
    assert.match(await sheetText(p), /Where are you looking/);
    await p.click("#sheet .primary"); await settle(p);
    await p.reload(); await p.waitForSelector("#list .card"); await settle(p);
    assert.equal(await p.locator("#layer").isHidden(), true, "asked again on the second visit");
    assert.equal(await p.evaluate("COUNTRY"), "CA");
    await p.done();
  },
  async "a returning user keeps the country, filters and towns, and is not asked anything"() {
    const p = await phone({country: "BR", store: {"cw-state-BR": JSON.stringify({maxPrice: 60000, ext: true, tab: "list"})}});
    await settle(p);
    assert.equal(await p.locator("#layer").isHidden(), true);
    assert.equal(await p.locator("#fCount").innerText(), "1");
    assert.match(await p.locator(".locrow").innerText(), /São Paulo/);
    await p.done();
  },
  async "the first car is on the first screen, and what you tap is big enough"() {
    for (const country of ["CA", "BR"]) {
      const p = await phone({country});
      const top = (await p.locator("#list .card").first().boundingBox()).y;
      assert.ok(top < 290, `${country}: first card at ${top}px`);
      const small = await p.evaluate(() => [...document.querySelectorAll(".top button,.tabs button,#list button")].filter(e => e.offsetParent && !e.matches(".gnav"))
        .map(e => [e.id || e.className || e.textContent, e.getBoundingClientRect()]).filter(([, r]) => r.height < 36 || r.width < 40).map(([n]) => n));
      assert.deepEqual(small, []);
      await p.done();
    }
  },
  async "tapping a car opens its details in the app; the ad is one more tap; Back closes them"() {
    const p = await phone();
    await p.locator("#list .card .name").first().waitFor();
    await p.locator("#list .card .price").first().click(); await settle(p);
    assert.match(await sheetText(p), /fair price/i);
    assert.deepEqual(await p.evaluate("opened"), []);
    assert.match(await p.locator("#sheet .dbar .primary").getAttribute("href"), /^https:\/\//);
    await p.goBack(); await settle(p);
    assert.equal(await p.locator("#layer").isHidden(), true);
    assert.equal(new URL(p.url()).pathname, "/");
    await p.done();
  },
  async "a saved ad stays after closing the app, shows its price cut, and says when it is gone"() {
    const [a, b] = data("cars.json").cars.filter(c => c.score > 8).slice(0, 2);
    const mk = c => ({id: c.id, at: "2026-12-01", name: c.name, year: c.year, price: c.price + 1500, km: c.km, trans: c.trans, photo: "", url: c.url});
    const p = await phone({json: {"cars.json": d => { d.cars = d.cars.filter(c => c.id !== b.id); }}, store: {"cw-saved-CA": JSON.stringify([mk(a), mk(b)])}});
    await p.click("#tabSaved");
    assert.match(await p.locator("#list .card").innerText(), /▼ \$1,500 since you saved it/);
    assert.match(await p.locator(".gonead").innerText(), /No longer listed/);
    await p.click(".gonead [data-save]");
    assert.equal(await p.locator(".gonead").count(), 0);
    await p.click("#list .card [data-save]");
    assert.match(await p.locator("#list").innerText(), /No saved ads yet/);
    await p.click("#list [data-tab=list]");
    const id = await p.locator("#list .card").first().getAttribute("data-id");
    await p.locator("#list .card .save").first().click();
    assert.match(await p.locator("#toast").innerText(), /Saved/);
    await p.reload(); await p.waitForSelector("#list .card"); await p.click("#tabSaved");
    assert.equal(await p.locator("#list .card").getAttribute("data-id"), id);
    await p.done();
  },
  async "an ad pasted or shared is told by the collector's rules, however each site words it"() {
    const ads = {BR: [
      ["Vw - Volkswagen Gol GTI 2.0 1994", "Olha o que encontrei na OLX: https://sp.olx.com.br/regiao-de-campinas/autos-e-pecas/carros-vans-e-utilitarios/volkswagen-gol-gti-2-0-1994-1234567890", "", ["G1 Gol GTI", 1994, null, null, "m"]],
      ["", "Gol GTI 1994 com peças originais\nR$ 139.900\n1994\n98.000 km\nManual\nCampinas - SP", "", ["G1 Gol GTI", 1994, 139900, 98000, "m"]],
      ["", "Chevrolet\nOpala\n4.1 Diplomata SE 12V\n1989/1990 • 87.000 km\nR$ 89.900\nAr condicionado automático\nChevette 1990 R$ 20.000", "", ["Opala", 1990, 89900, 87000, "m"]],
      ["", "https://www.webmotors.com.br/comprar/chevrolet/omega/41-sfi-cd-12v-gasolina-4p-manual/4-portas/1994-1995/82100001", "", ["Omega A (6 cyl)", 1995, null, null, "m"]],
      ["", "https://www.webmotors.com.br/comprar/chevrolet/omega/20-mpfi-gls-8v-gasolina-4p-manual/4-portas/1994-1995/82100002", "", ["", 1995, null, null, "m"]],     // a four-cylinder: not the car
      ["Honda Civic 2.0 SI 16V", "R$ 74.900 · 2008 · 120 mil km", "https://www.facebook.com/marketplace/item/1234567890/", ["FA5 Civic Si", 2008, 74900, 120000, "m"]],
      ["Mini Cooper 1.6 S 2012 automático", "R$ 79,9 mil", "", ["R56 Cooper S", 2012, 79900, null, "a"]],
      ["", "Ford Maverick GT V8 302 1974 R$ 185.000", "", ["Maverick", 1974, 185000, null, "m"]], ["Fiat Toro 2022", "R$ 120.000", "", ["", 2022, 120000, null, "m"]]],
    CA: [["", "2008 BMW M3 6-speed manual $38,900 145,000 km https://www.kijiji.ca/v-cars-trucks/ottawa-on/2008-bmw-m3-e92/1700000000", "", ["E92 M3", 2008, 38900, 145000, "m"]],
      ["", "https://www.craigslist.org/view/d/kitchener-1988-bmw-m3/3NE6cX1sW5dF3udxuLs9bA", "", ["E30 M3", 1988, null, null, "m"]],
      ["2006 Honda S2000", "CA$32.5k · 98,000 km", "https://www.facebook.com/marketplace/item/99887766/", ["AP2 S2000", 2006, 32500, 98000, "m"]]]};
    for (const country in ads) {
      const p = await phone({country});
      await p.waitForFunction("RULES");
      for (const [title, text, url, want] of ads[country])
        assert.deepEqual(await p.evaluate(a => { const r = parseAd(...a); return [r.name, r.year, r.price, r.km, r.gear]; }, [title, text, url]), want, title || text);
      await p.done();
    }
  },
  async "an ad shared from another app opens with its car, price and verdict filled in"() {
    const q = new URLSearchParams({title: "Chevrolet Opala Comodoro 1988", text: "R$ 45.000 90.000 km https://www.webmotors.com.br/comprar/chevrolet/opala/41-comodoro-sle-12v-gasolina-4p-manual/4-portas/1988/46587433"});
    const p = await phone({country: "BR", url: "?" + q});
    await p.waitForSelector("#evOut .verdict, #evOut > *"); await settle(p);
    assert.deepEqual(await p.evaluate(() => [EV.name, EV.year, EV.price, EV.km, EV.site]), ["Opala", 1988, 45000, 90000, "webmotors"]);
    assert.match(await p.locator("#evOut").innerText(), /Proponha|Preço justo|justo/i);
    await p.done();
  },
  async "a page of results pasted from another site: each ad priced by its own link, kept with a heart, and what is new the next time"() {
    const cars = [{title: "Honda Civic Sedan SI 2.0 16V 192cv 4P", year: 2008, km: 121300, price: 79000, old: 85000}, {title: "Volkswagen Golf GTI 1.8 Turbo 4p", year: 2004, km: 155200, price: 99000},
      {title: "Fiat Uno Mille 1.0 Fire", year: 2010, km: 98000, price: 19900}, {title: "Honda Civic Sedan SI 2.0 16V 192cv 4P", year: 2009, km: 140100, price: 9900},
      {title: "BMW M3 4.0 V8 32V", year: 2011, km: 60200, price: 299000, gear: "Automático"}];
    const p = await phone({country: "BR"});
    await p.click("#evalBtn"); await settle(p);
    await paste(p, olxPage(cars)); await p.waitForSelector("#pgList li");
    const [first, second, ...rest] = await rowsOf(p);
    assert.equal(rest.length, 0);
    assert.match(first, /^2008 FA5 Civic Si R\$\s79\.000, 121 mil km, Sorocaba, SP/);
    assert.match(second, /^2004 Mk4 Golf GTI R\$\s99\.000, 155 mil km/);
    assert.match(await sheetText(p), /OLX: 5 anúncios lidos[^]*Ficaram de fora: 1 é de carro que o CarWatch não acompanha; 1 é automático; 1 pede pouco demais/);
    await p.locator("[data-pg]").first().click(); await settle(p);
    assert.match(await sheetText(p), /2008 FA5 Civic Si[^]*(Proponha|Vale a pena por)/);
    assert.equal(await p.locator("#sheet .sub a").getAttribute("href"), "https://sp.olx.com.br/regiao-de-sorocaba/autos-e-pecas/carros-vans-e-utilitarios/anuncio-1300000000");
    await p.click("#evBack"); await settle(p);
    await p.locator("[data-pgsave]").first().click();
    assert.equal(await p.locator("[data-pgsave]").first().getAttribute("aria-pressed"), "true");
    await p.click("#sheet [data-close]"); await settle(p);
    await p.click("#tabSaved");
    assert.match(await p.locator("#list .card").innerText(), /FA5 Civic Si[^]*OLX/);
    assert.match(await p.locator("#list .card img").first().getAttribute("src"), /^https:\/\/img\.olx\.com\.br\/thumbs\/1300000000/);
    await p.evaluate(() => { const k = "cw-page-seen-BR", s = JSON.parse(localStorage.getItem(k)); for (const x in s) s[x][0] = "2026-12-01"; localStorage.setItem(k, JSON.stringify(s)); });       // the same search, weeks later
    await p.evaluate("evalSheet()"); await settle(p);
    await paste(p, olxPage([{...cars[0], price: 74000, old: 0}, {...cars[1]}, {...cars[0], id: 77, year: 2010, km: 88400, price: 92000}])); await p.waitForFunction(() => document.querySelectorAll("#pgList li").length === 3);
    const again = (await rowsOf(p)).join("\n");
    assert.match(again, /2010 FA5 Civic Si[^\n]*Novo/); assert.match(again, /2008 FA5 Civic Si[^\n]*▼ R\$\s5\.000/); assert.doesNotMatch(again, /Golf GTI[^\n]*(Novo|▼)/);
    await p.done();
  },
  async "a page shared from Chrome keeps each price with its car, whichever comes first, and says so when it can't tell"() {
    const ads = [["2006 Honda S2000", 34500, 98, "Toronto, ON"], ["2012 Toyota Corolla LE", 9900, 160, "Ottawa, ON"], ["2004 Mazda RX-8", 6500, 0, "Hamilton, ON"], ["2017 Subaru WRX STI", 31000, 88, "Laval, QC"], ["2013 Ford F-150", 22000, 190, "London, ON"], ["2002 Honda S2000", 27000, 120, "Barrie, ON"]];
    const cards = ads.map(([t, price, km, town]) => [`CA$${cad(price)}`, t, town, km ? km + "K km" : ""].filter(Boolean).join("\n")).join("\n");
    const got = p => p.evaluate(() => Object.fromEntries(judgeAds(lastPage().ads).rows.map(r => [r.c.year + " " + r.c.name, r.c.price])));
    const p = await phone({country: "CA", url: "?" + new URLSearchParams({text: `"Marketplace\nHonda S2000 for sale\nFilters\n${cards}\nSee more"\n https://www.facebook.com/marketplace/toronto/search/?query=honda%20s2000#:~:text=Marketplace,more`})});
    await p.waitForSelector("#pgList li"); await settle(p);
    assert.deepEqual(await got(p), {"2006 AP2 S2000": 34500, "2004 SE3P RX-8": 6500, "2017 VA WRX STI": 31000, "2002 AP1 S2000": 27000});
    assert.equal(await p.evaluate("location.search"), "");
    await p.locator("[data-pg]").first().click(); await settle(p);
    assert.match(await p.locator("#sheet .sub a").getAttribute("href"), /^https:\/\/www\.facebook\.com\/marketplace\/toronto\/search\/\?query=honda%20s2000#:~:text=[\d%C]+$/);
    await p.done();
    // Webmotors: the price closes each ad, right above the next one's title
    const wm = [["HONDA CIVIC", "2.0 SI 16V GASOLINA 4P MANUAL", "2007/2008 • 163.000 Km", "Guarulhos (SP)", "R$ 85.000"], ["FIAT UNO", "1.0 MILLE FIRE", "2009/2010 • 90.000 Km", "Osasco (SP)", "R$ 21.900"],
      ["VOLKSWAGEN GOLF", "1.8 GTI 20V TURBO GASOLINA 4P MANUAL", "2004/2004 • 151.000 Km", "Santos (SP)", "R$ 58.000"], ["CHEVROLET OPALA", "4.1 DIPLOMATA SE 12V GASOLINA 4P MANUAL", "1989/1990 • 87.000 Km", "Curitiba (PR)", "R$ 89.900"]];
    const q = await phone({country: "BR", url: "?" + new URLSearchParams({text: `"Webmotors\nCarros usados\n${wm.map(a => a.join("\n") + "\nAbaixo da FIPE\nValor estimado\nR$ 2.554,89/mês").join("\n")}\nAjuda"\n https://www.webmotors.com.br/carros-usados/estoque`})});
    await q.waitForSelector("#pgList li"); await settle(q);
    assert.deepEqual(await got(q), {"2008 FA5 Civic Si": 85000, "2004 Mk4 Golf GTI": 58000, "1990 Opala": 89900});
    // a piece cut out of the middle, no site named: the same lines would fit both orders
    await q.evaluate("localStorage.removeItem('cw-page-BR'); PAGE = null; evalSheet()"); await settle(q);
    await paste(q, "", ["Osasco (SP)", "R$ 40.000", ...Array.from({length: 4}, (_, i) => ["HYUNDAI HB20", "1.0 COMFORT", `2015/2016 • ${90 + i}.000 Km`, "Santos (SP)", `R$ 4${i}.900`]).flat()].join("\n"));
    await q.waitForFunction(() => /pedaço da página/.test(document.querySelector("#evSaid")?.textContent));
    assert.equal(await q.locator("#pgList").count(), 0);
    await q.done();
  },
  async "a Brazilian page pasted in the Canadian store opens in Brazil, and the bookmark brings an open page here"() {
    const cars = [{title: "Honda Civic Sedan SI 2.0 16V 192cv 4P", year: 2008, km: 121300, price: 79000}, {title: "Fiat Uno Mille 1.0 Fire", year: 2010, km: 98000, price: 19900}];
    const p = await phone({country: "CA"});
    await p.evaluate("evalSheet()"); await settle(p);
    await paste(p, olxPage(cars)); await p.waitForSelector("#pgList li");
    assert.equal(await p.evaluate("COUNTRY"), "BR");
    assert.match((await rowsOf(p))[0], /^2008 FA5 Civic Si/);
    const code = await p.evaluate("bookmarkCode()");
    assert.ok(code.startsWith("javascript:(function sendPage(app)") && !code.includes("\n"));
    await p.evaluate("localStorage.removeItem('cw-page-BR')");
    await p.goto(base + "/privacy.html"); await p.evaluate(h => { document.body.innerHTML = h; }, olxPage(cars));       // another site's page
    await p.evaluate(js => { (0, eval)(js.replace("javascript:", "")); }, code).catch(() => {});
    await p.waitForSelector("#pgList li");
    assert.match((await rowsOf(p))[0], /^2008 FA5 Civic Si R\$\s79\.000/);
    assert.equal(await p.evaluate("location.hash"), "");
    assert.match(await p.evaluate("lastPage().ads[0].url"), /anuncio-1300000000$/);
    await p.done();
  },
  async "the Paste button reads the clipboard, and a long page shared to the app never reaches the server"() {
    const cars = [{title: "Honda Civic Sedan SI 2.0 16V 192cv 4P", year: 2008, km: 121300, price: 79000}, {title: "Fiat Uno Mille 1.0 Fire", year: 2010, km: 98000, price: 19900}];
    const p = await phone({country: "BR", sw: "allow", permissions: ["clipboard-read", "clipboard-write"]});
    await p.evaluate("evalSheet()"); await settle(p);
    await p.evaluate(h => navigator.clipboard.write([new ClipboardItem({"text/html": new Blob([h], {type: "text/html"}), "text/plain": new Blob(["x"], {type: "text/plain"})})]), olxPage(cars));
    assert.equal(await p.locator("#evRead").innerText(), "Colar");
    await p.click("#evRead"); await p.waitForSelector("#pgList li");
    assert.match((await rowsOf(p))[0], /^2008 FA5 Civic Si/);
    await p.evaluate("navigator.serviceWorker.ready"); await p.reload(); await p.waitForSelector("#list .card"); await p.waitForTimeout(500);
    const text = "Mercado Livre\n" + Array.from({length: 48}, (_, i) => `Honda Civic 2.0 Si 16v Gasolina 4p Manual\nPlaca e chassi verificados\nHonda Civic 2.0 Si 16v Gasolina 4p Manual\nR$${brl(70000 + i * 500)}\n2008\n${brl(80000 + i * 1711)} Km\nBelo Horizonte - Minas Gerais`).join("\n");
    asked.length = 0;
    await p.goto(base + "/?" + new URLSearchParams({title: "", text: `"${text}"`})); await p.waitForSelector("#pgList li");
    assert.equal(await p.locator("#pgList li").count(), 48);
    assert.ok(asked.length && Math.max(...asked.map(u => u.length)) < 200, "the shared text went to the server");
    await p.done();
  },
  async "Paste in the top bar: how to do it at first, then straight to the cars, with nothing left from an earlier one"() {
    const p = await phone({country: "CA"}), paste = () => p.click("#pasteBtn").then(() => settle(p)), close = () => p.click("#sheet [data-close]").then(() => settle(p));
    const copy = text => p.evaluate(t => navigator.clipboard.writeText(t), text);
    for (const width of [360, 412]) {              // one line of buttons a finger can hit, on narrow phones too
      await p.setViewportSize({width, height: 800}); await settle(p);
      const at = await p.evaluate(() => ["#chips .gmode", "#chips .pick", "#pasteBtn", "#filtersBtn"].map(s => { const r = document.querySelector(s).getBoundingClientRect(); return [Math.round(r.top), r.width >= 44 && r.height >= 44 && r.right <= innerWidth]; }));
      assert.ok(at.every(([top, ok]) => top === at[0][0] && ok), width + ": " + JSON.stringify(at));
    }
    await paste();
    assert.match(await sheetText(p), /Check ads[^]*Paste[^]*Select all[^]*Copy/);
    await close();
    await p.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await copy(["Marketplace", "CA$34,500", "2006 Honda S2000", "Toronto, ON", "98K km", "CA$9,900", "2012 Toyota Corolla LE", "Ottawa, ON", "160K km", "CA$31,000", "2017 Subaru WRX STI", "Laval, QC", "88K km"].join("\n"));
    await paste(); await p.waitForSelector("#pgList li");
    assert.equal(await p.locator("#pgList li").count(), 2);
    await p.locator("[data-pg]").first().click(); await settle(p); await close();
    await copy("2004 Mazda RX-8 $6,500 https://www.facebook.com/marketplace/item/1234567890/");       // one ad, without km or town
    await paste(); await p.waitForFunction(() => EV.name === "SE3P RX-8");
    assert.deepEqual(await p.evaluate(() => [EV.price, EV.km || 0, EV.town, EV.page]), [6500, 0, null, false]);
    await close();
    await copy("see you at eight"); await paste();
    assert.match(await p.locator("#evSaid").innerText(), /No ad in what was pasted/);
    await close();
    await p.evaluate(() => { state.names = ["AP2 S2000", "VA WRX STI", "E92 M3"]; render(); });      // the cars picked get a line of their own
    const row = await p.evaluate(() => { const r = document.querySelector("#picked").getBoundingClientRect(), under = document.querySelector("#pasteBtn").getBoundingClientRect().bottom;
      return {tops: new Set([...document.querySelectorAll("#picked .chip")].map(x => x.offsetTop)).size, full: r.width > innerWidth - 40, below: r.top >= under, said: document.querySelector("#picked").innerText}; });
    assert.deepEqual([row.tops, row.full, row.below], [1, true, true]); assert.match(row.said, /S2000[^]*(M3|more)/);
    await p.click("#tabPicks"); assert.ok(await p.locator("#pasteBtn").isVisible());
    await p.done();
  },
  async "a Webmotors ad's page becomes an ad of the list, with a price that doesn't update by itself, and goes when it leaves the daily list"() {
    const ad = data("cars_br_index.json").ads.find(a => a.name === "Opala" && a.trans === "m"), wm = "https://www.webmotors.com.br/comprar/";
    let up = {read: "2026-12-26", days: {"2026-10-20": "1 2 " + ad.id}};
    const page = (price, link = "") => `<meta name="cw-page" content="${link}"><header>Webmotors</header><nav><a>Chevrolet</a><a>Opala</a></nav><div>${[1, 2, 3, 4].map(i => `<img src="https://image.webmotors.com.br/_fotos/${i}.jpg?s=fill&w=1920">`).join("")}</div>
      <h1>CHEVROLET OPALA<br><span>4.1 DIPLOMATA SE 12V GASOLINA 4P MANUAL</span></h1><strong>R$ ${price}</strong><p>Abaixo da FIPE</p><div>Simule a sua parcela</div><div>R$ 2.050,00/mês</div>
      <ul><li><h2>Cidade</h2><strong>Itu - SP</strong></li><li><h2>Ano</h2><strong>${ad.year - 1}/${ad.year}</strong></li><li><h2>KM</h2><strong>98.500</strong></li><li><h2>Câmbio</h2><strong>Manual</strong></li><li><h2>Final de placa</h2><strong>8</strong></li><li><h2>Aceita troca</h2><strong>Sim</strong></li></ul>
      <h2>Sobre este carro</h2><p>Segundo dono, sem batida. Carro de repasse, vendo no estado.</p><p>Outros Opcionais: MP3 Player</p><h2>Tabela FIPE</h2><p>R$ 41.000</p><h2>Histórico</h2><p>Consulte passagem por leilão</p>
      <h2>Veículos similares</h2>${[7, 8, 9].map(n => `<div><a href="${wm}chevrolet/opala/x/4-portas/1988/9000000${n}"><img src="https://image.webmotors.com.br/${n}.jpg"><h3>CHEVROLET OPALA 1988</h3><b>R$ 1${n}.900</b><p>50.000 km</p></a></div>`).join("")}`;
    const p = await phone({country: "BR", json: {"cars_br.json": d => { d.up_file = "cars_br_up.json"; }, "cars_br_up.json": () => up}});
    const put = async html => { await p.evaluate("evalSheet()"); await settle(p); await paste(p, html); await settle(p); };
    await p.waitForFunction("INDEX");
    await put(page("59.900")); await p.waitForSelector("#sheet .evphoto");
    const seen = await sheetText(p);
    assert.match(seen, new RegExp(`${ad.year} Opala`)); assert.match(seen, /R\$\s59\.900, 99 mil km, Itu, SP/); assert.match(seen, /Falta o link/);
    assert.match(seen, /Sem batida ou leilão/); assert.match(seen, /Vendido no estado|Repasse|no estado/i); assert.doesNotMatch(seen, /41\.000|1[789]\.900/);
    assert.equal(await p.locator("#sheet .gal img").count(), 4);
    await p.click("#evFix summary"); await p.fill("#evLink", wm + ad.path + "?pos=1"); await p.locator("#evLink").blur(); await settle(p);        // its link, typed or pasted
    await p.click("#evSave"); await p.waitForSelector("#sheet #kSame"); await settle(p);
    const live = await sheetText(p);
    assert.match(live, /Preço de 26 de dez\. Não atualiza sozinho|Preço de \d+ de \S+ Não atualiza sozinho/); assert.match(live, /No ar no Webmotors em 26 de dez\./); assert.match(live, /Anunciado em 20 de out\. de 2026 \(Webmotors\)/);
    assert.equal(await p.locator("#sheet .dbar a.primary").getAttribute("href"), wm + ad.path);
    await p.evaluate(() => { const k = mineAds(); Object.assign(k[0], {price_on: "2026-12-01", hist: [["2026-12-01", 59900]]}); keepAll(k); render(); sharedCars(); openCar(k[0].id); }); await settle(p);      // weeks later
    assert.match(await sheetText(p), /Preço de 1 de dez\./);
    await p.click("#kNew"); await p.fill("#kPrice", "57.500"); await p.click("#kForm button"); await settle(p); await settle(p);      // the price typed in
    assert.match(await p.locator("#toast").innerText(), /agora R\$\s57\.500, era R\$\s59\.900/);
    await p.click("#sheet [data-close]"); await settle(p);
    await p.evaluate(() => { state.names = ["Opala"]; render(); });
    const card = p.locator(".card:has(.pnote)");
    assert.match(await card.innerText(), /Webmotors[^]*Adicionado[^]*▼ R\$\s2\.400[^]*R\$\s57\.500[^]*Preço de \d+ de [^]*não atualiza sozinho/);
    await put(page("54.900", wm + ad.path)); await p.waitForSelector("#sheet #kSame");                         // the ad pasted again
    assert.match(await sheetText(p), /R\$\s54\.900/); assert.equal(await p.evaluate("mineAds().length"), 1); assert.deepEqual(await p.evaluate("mineAds()[0].hist.map(h => h[1])"), [59900, 54900]);
    up = {read: "2026-12-28", days: {"2026-10-20": "1 2"}}; await p.reload(); await p.waitForSelector("#list .visit");
    assert.match(await p.locator("#list .visit").innerText(), /Opala saiu do Webmotors: provavelmente vendido/);
    assert.equal(await p.locator(".card:has(.pnote)").count(), 0);
    await p.click("#list .visit button"); assert.match(await p.locator("#list .gonead").innerText(), /Saiu do Webmotors em 28 de dez\./);
    up = {read: "2026-12-29", days: {"2026-10-20": "1 2 " + ad.id}}; await p.reload(); await p.waitForSelector("#list .card:has(.pnote)");       // it was only paused
    assert.equal(await p.locator("#list .gonead").count(), 0);
    await p.done();
  },
  async "a search with one result opens that ad, and an ad's page never takes another ad's link"() {
    const p = await phone({country: "BR"}), wm = "https://www.webmotors.com.br/comprar/", form = () => p.evaluate(() => [EV.name, EV.year, EV.price, EV.km, EV.url]);
    const put = async html => { await p.evaluate("evalSheet()"); await settle(p); await paste(p, html); await settle(p); await settle(p); };
    const card = (path, title, version, year, km, price) => `<div class="card"><a href="${wm}${path}?pos=a"><img src="https://image.webmotors.com.br/1.jpg"><h2>${title}</h2><h3>${version}</h3><div>${year - 1}/${year} • ${km} Km</div><div>Itu (SP)</div><strong>R$ ${price}</strong></a></div>`;
    const si = card("honda/civic/20-si-16v-gasolina-4p-manual/4-portas/2007-2008/83000001", "HONDA CIVIC", "2.0 SI 16V GASOLINA 4P MANUAL", 2008, "163.000", "85.000");
    await put(`<header>Webmotors</header><h1>Honda Civic usados</h1><main>${si}</main><footer>Webmotors S.A.</footer>`);                 // the page's only ad: its piece is the whole page
    assert.deepEqual(await form(), ["FA5 Civic Si", 2008, 85000, 163000, wm + "honda/civic/20-si-16v-gasolina-4p-manual/4-portas/2007-2008/83000001"]);
    const own = (more, path = "") => `<header>Webmotors</header><h1>HONDA CIVIC<br><span>2.0 SI 16V GASOLINA 4P MANUAL</span></h1><strong>R$ 79.900</strong><ul><li><h2>Cidade</h2><strong>Itu - SP</strong></li><li><h2>Ano</h2><strong>2008/2009</strong></li><li><h2>KM</h2><strong>151.000</strong></li></ul>
      <h2>Sobre este carro</h2><p>Carro revisado, manual e chave reserva.</p>${path ? `<a href="${wm}${path}">Denunciar anúncio</a>` : ""}${more}`;
    await put(own(`<h2>Veja também</h2>${si}`));                                             // one other ad on it: a 2008, not this one
    assert.deepEqual(await form(), ["FA5 Civic Si", 2009, 79900, 151000, ""]);
    await put(own("", "honda/civic/20-si-16v-gasolina-4p-manual/4-portas/2008-2009/83000002"));      // its own link, in its report button
    assert.deepEqual(await form(), ["FA5 Civic Si", 2009, 79900, 151000, wm + "honda/civic/20-si-16v-gasolina-4p-manual/4-portas/2008-2009/83000002"]);
    await p.done();
  },
  async "a Webmotors ad its daily list never had: the details say it can't be followed"() {
    const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
    let up = {read: day(0), days: {"2026-10-20": "1 2"}};
    const p = await phone({country: "BR", json: {"cars_br.json": d => { d.up_file = "cars_br_up.json"; }, "cars_br_up.json": () => up}});
    const box = async () => { await p.evaluate(() => { sharedCars(); openCar(mineAds()[0].id); }); await settle(p); return p.locator("#sheet .kept:not(#phAsk)").innerText(); };
    await p.evaluate(() => { addKept({site: "webmotors", url: "https://www.webmotors.com.br/comprar/honda/civic/20-si-16v-gasolina-4p-manual/4-portas/2007-2008/83000001", name: "FA5 Civic Si", year: 2008, km: 163000, price: 85000, gear: "m"}); return checkUp(); });
    assert.match(await box(), /O CarWatch procura este anúncio na lista diária/);            // newer than today's list, perhaps
    up = {read: day(1), days: {"2026-10-20": "1 2"}}; await p.reload(); await p.waitForSelector("#list .card"); await p.evaluate("checkUp()");
    assert.match(await box(), /O CarWatch procura este anúncio na lista diária/);            // read early, that list may still be the day before's
    up = {read: day(2), days: {"2026-10-20": "1 2"}}; await p.reload(); await p.waitForSelector("#list .card"); await p.evaluate("checkUp()");
    assert.match(await box(), /Não está na lista do Webmotors de/); assert.equal(await p.evaluate("goneKept().length"), 0);
    up = {read: day(3), days: {"2026-10-20": "1 2 83000001"}}; await p.reload(); await p.waitForSelector("#list .card"); await p.evaluate("checkUp()");
    assert.match(await box(), /No ar no Webmotors em/);
    up = {read: day(4), days: {"2026-10-20": "1 2"}}; await p.reload(); await p.waitForSelector("#list .visit");
    assert.equal(await p.evaluate("goneKept().length"), 1);
    await p.done();
  },
  async "an ad added without photos says so, and the bookmark brings all of them from the open page"() {
    const link = "https://www.webmotors.com.br/comprar/mini/cooper/16-16v-gasolina-2p-automatico/2-portas/2011-2012/75000001", dir = "https://image.webmotors.com.br/_fotos/anunciousados/gigante/";
    const own = n => `2026/202608/20260820/mini-cooper-1.6-16v-120cv-gasolina-2p-automatico-wmimagem1010${n}.jpg`, words = ["MINI COOPER", "1.6 16V GASOLINA 2P AUTOMÁTICO", "R$ 56.900", "Cidade", "São Paulo - SP", "Ano", "2011/2012", "KM", "89.000", "Câmbio", "Automática"];
    const p = await phone({country: "BR"});
    await p.evaluate("evalSheet()"); await settle(p);
    await paste(p, "", ["Webmotors", ...words, "Sobre este carro", "Carro revisado, segundo dono, manual e chave reserva."].join("\n") + "\n " + link);       // shared: only its text
    await p.waitForSelector("#evSave"); await settle(p); await p.click("#evSave"); await p.waitForSelector("#phAsk"); await settle(p);
    assert.match(await p.locator("#phAsk").innerText(), /Veio sem fotos/);
    await p.click("#phMark"); await settle(p); assert.match(await sheetText(p), /O favorito do CarWatch[^]*Num anúncio ou numa página de resultados/);
    const code = await p.evaluate("bookmarkCode()");
    // the ad's page: a swipe gallery nobody can select, two photos loaded, the other four only named in the page's data
    const gallery = `<div style="user-select:none;width:360px">${[1, 2].map(n => `<img src="${dir + own(n)}?s=fill&w=552" width="360" height="270">`).join("")}</div>`, data1 = JSON.stringify({props: {photos: [1, 2, 3, 4, 5, 6].map(n => ({PhotoPath: own(n).replace(/\//g, "\\")}))}});
    const other = `<div><a href="https://www.webmotors.com.br/comprar/mini/cooper/16-16v-gasolina-2p-automatico/2-portas/2012-2013/75000009"><img src="${dir}2026/202612/20261201/mini-cooper-1.6-16v-122cv-gasolina-2p-automatico-wmimagem2020.jpg" width="200" height="150"><h3>MINI COOPER 2013</h3><b>R$ 61.900</b><p>70.000 km</p></a></div>`;
    await p.context().route(link, r => r.fulfill({contentType: "text/html", body: `<!DOCTYPE html><meta charset="utf-8"><header><img src="https://www.webmotors.com.br/assets/logo.png" width="120">Webmotors</header><p>Itens 100% conferidos: ar & "som", <b>50%23</b> à vista</p><a href="${link}?galeria=1">${gallery}<h1>${words[0]}<br><span>${words[1]}</span></h1><strong>${words[2]}</strong></a>
      <ul>${[3, 5, 7, 9].map(i => `<li><h2>${words[i]}</h2><strong>${words[i + 1]}</strong></li>`).join("")}</ul><h2>Sobre este carro</h2><p>Carro revisado, segundo dono, manual e chave reserva.</p><h2>Veículos similares</h2>${other}${other.replace("75000009", "75000008")}<script type="application/json">${data1}</script>`}));
    const tap = js => p.evaluate(js => { const a = document.createElement("a"); a.href = js; document.body.append(a); a.click(); a.remove(); }, js).catch(() => {});      // as the browser runs a bookmark: an address, decoded
    await p.goto(link); await p.waitForTimeout(200); await tap(code);
    await p.waitForSelector("#sheet .dphoto"); await settle(p);
    assert.match(await p.locator("#toast").innerText(), /6 fotos adicionadas/); assert.match(await p.locator("#sheet .dphoto .pcount").innerText(), /1\/6/);
    assert.deepEqual(await p.evaluate(() => mineAds().map(k => [k.price, k.photos.map(u => u.replace(/^.*wmimagem/, ""))])), [[56900, [1, 2, 3, 4, 5, 6].map(n => `1010${n}.jpg?s=fill&w=552`)]]);
    assert.equal(await p.locator("#phAsk").count(), 0); assert.equal(await p.evaluate("lsGet('cw-mark')"), 2);
    // a bookmark from before: the photos it can't see are missing, and the app says to set it up again
    await p.evaluate(() => { const [k] = mineAds(); keepAll([{...k, photos: [], got: "mark"}]); lsSet("cw-mark", 1); render(); sharedCars(); openCar(k.id); }); await settle(p);
    assert.match(await p.locator("#phAsk").innerText(), /versão antiga: configure de novo[^]*Configurar o favorito/);
    await p.done();
  },
  async "photos of a pasted page: wherever it keeps them, and never its logos, maps or trackers"() {
    const p = await phone({country: "BR"}), u = n => `https://img.olx.com.br/images/4${n}/47${n}5491234567.jpg`, ad = pics => `<h1>Honda Civic Si 2008</h1><h2>R$ 85.000</h2>${pics}<div><span>Ano</span><a>2008</a></div><div><span>Quilometragem</span><span>146621</span></div><div><span>Câmbio</span><span>Manual</span></div><h2>Descrição</h2><p>Carro revisado, segundo dono, sem detalhes.</p>`;
    const ways = {img: n => `<img src="${u(n)}">`, lazy: n => `<img src="data:image/gif;base64,AAAA" data-src="${u(n)}">`, sizes: n => `<img srcset="${u(n)}?w=320 320w, ${u(n)}?w=1080 1080w">`, picture: n => `<picture><source srcset="${u(n)}?w=640"><img src="data:image/gif;base64,AAAA"></picture>`,
      background: n => `<div style="width: 300px; background-image: url(&quot;${u(n)}&quot;)"></div>`, shrunk: n => `<img src="https://www.olx.com.br/_next/image?url=${encodeURIComponent(u(n))}&w=640&q=75">`};
    const junk = `<img src="https://www.olx.com.br/assets/logo.png"><img src="https://ad.doubleclick.net/ddm/activity/src=1;type=x" style="width: 1px; height: 1px"><img src="https://static.olx.com.br/map-bg.jpg"><img src="https://static.olx.com.br/a.png"><img src="https://static.olx.com.br/b.png"><img src="https://static.olx.com.br/c.png"><img src="https://static.olx.com.br/d.png">`;
    for (const [how, f] of Object.entries(ways)) assert.deepEqual((await p.evaluate(h => readAd({html: h})?.photos, ad(junk + [1, 2, 3].map(f).join("")))).map(x => x.replace(/\?.*/, "")), [1, 2, 3].map(u), how);
    assert.deepEqual(await p.evaluate(h => readAd({html: h}).photos, ad(junk.replace(/<img src="https:\/\/static[^>]*>/g, ""))), []);
    await p.done();
  },
  async "an ad's link alone asks for its page, and the page then keeps the link"() {
    const p = await phone({country: "BR", permissions: ["clipboard-read", "clipboard-write"]}), link = "https://www.webmotors.com.br/comprar/honda/civic/20-si-16v-gasolina-4p-manual/4-portas/2007-2008/83000001";
    await p.evaluate("evalSheet()"); await settle(p); await paste(p, "", link); await p.waitForSelector("#evPage");
    assert.deepEqual(await p.evaluate(() => [EV.name, EV.year, EV.price || 0]), ["FA5 Civic Si", 2008, 0]);
    await p.evaluate(() => navigator.clipboard.writeText("HONDA CIVIC\n2.0 SI 16V GASOLINA 4P MANUAL\nR$ 85.000\nCidade\nGuarulhos - SP\nAno\n2007/2008\nKM\n163.000\nCâmbio\nManual\nSobre este carro\nCarro revisado, único dono, manual e chave reserva."));
    await p.click("#evPage"); await p.waitForFunction("EV.price === 85000");
    assert.deepEqual(await p.evaluate(() => [EV.url, EV.km, EV.town.name, EV.green]), [link, 163000, "Guarulhos, SP", ["Service records", "One owner"]]);
    // kept, then seen again on a results page: a new price, and what its own page said stays
    await p.click("#evSave"); await p.waitForSelector("#kSame"); await settle(p);
    await p.evaluate("evalSheet()"); await settle(p);
    await paste(p, "", ["Webmotors", "HONDA CIVIC", "2.0 SI 16V GASOLINA 4P MANUAL", "2007/2008 • 163.000 Km", "Guarulhos (SP)", "R$ 82.000", "FIAT UNO", "1.0 MILLE FIRE", "2009/2010 • 90.000 Km", "Osasco (SP)", "R$ 21.900", "VOLKSWAGEN GOL", "1.0 MI", "2004/2004 • 151.000 Km", "Santos (SP)", "R$ 18.000"].join("\n"));
    await p.waitForSelector("#pgList li"); await settle(p); await settle(p);
    assert.match(await p.locator("#toast").innerText(), /agora R\$\s82\.000, era R\$\s85\.000/);
    assert.deepEqual(await p.evaluate(() => mineAds().map(k => [k.price, k.read, k.green, k.url === "https://www.webmotors.com.br/comprar/honda/civic/20-si-16v-gasolina-4p-manual/4-portas/2007-2008/83000001"])), [[82000, true, ["Service records", "One owner"], true]]);
    assert.equal(await p.locator("[data-pgsave]").first().getAttribute("aria-pressed"), "true");
    await p.done();
    // one ad's page through Android's Share: its text, with the address Chrome adds
    const q = await phone({country: "BR", url: "?" + new URLSearchParams({text: `"Webmotors\nHONDA CIVIC\n2.0 SI 16V GASOLINA 4P MANUAL\nR$ 85.000\nCidade\nGuarulhos - SP\nAno\n2007/2008\nKM\n163.000\nCâmbio\nManual\nSobre este carro\nPassagem por leilão, vendido no estado.\nItens de veículo\nAirbag"\n ${link}#:~:text=Webmotors,Airbag`})});
    await q.waitForSelector("#evSave"); await settle(q);
    assert.deepEqual(await q.evaluate(() => [EV.full, EV.url, EV.price, EV.km, EV.red]), [true, link, 85000, 163000, ["Accident mentioned", "Sold as-is"]]);
    await q.done();
  },
  async "a car on four sites: a short label on its card, every ad in its details"() {
    let id;
    const p = await phone({country: "BR", json: {"cars_br.json": d => {
      const c = d.cars.find(c => c.source === "napista" && !c.also); id = c.id;
      d.cars = [c]; c.also = ["mobiauto", "chavesnamao", "socarrao"].map((s, i) => ({id: s + ":1", source: s, url: "https://x.test/" + s, price: c.price + 100 * i}));
    }}});
    assert.match(await p.locator("#list .card .src").innerText(), /^NaPista \+ 3 sites$/);
    await p.evaluate(i => openCar(i), id); await settle(p);
    assert.deepEqual(await p.locator("#sheet a.secondary").evaluateAll(l => l.map(a => a.textContent)), ["Mesmo carro no Mobiauto", "Mesmo carro no Chaves na Mão", "Mesmo carro no SóCarrão"]);
    await p.done();
  },
  async "Webmotors' cars are counted for the car in view and open in a sheet, new ones first"() {
    const [a, b] = data("cars_br.json").names.map(n => n.name), ad = (id, name, year, first, updated, trans = "m") =>
      ({id, name, family: "X", year, version: "4.1 SS " + id, trans, path: "x/" + id, updated, first});
    const p = await phone({country: "BR", json: {"cars_br.json": d => { d.index_file = "cars_br_index.json"; }, "cars_br_index.json": () =>
      ({read: "2026-12-26", since: "2026-12-24", base: "https://www.webmotors.com.br/comprar/", ads: [ad("1", a, 1990, "", "2026-12-20"), ad("2", a, 1988, "2026-12-26", "2026-12-26"),
        ad("3", b, 1995, "", "2026-07-01"), ad("4", b, 2012, "", "2026-12-25", "a")]})}});
    await p.waitForSelector(".wm");
    assert.match(await p.locator(".wm").innerText(), /3 carros no Webmotors, 1 novo\. O preço está no anúncio/);
    await p.evaluate(n => { state.names = [n]; render(); }, a);
    assert.match(await p.locator(".wm").innerText(), new RegExp("2 .+ no Webmotors"));
    await p.click("#indexBtn"); await settle(p);
    const links = p.locator("#sheet .idx a");
    assert.deepEqual(await links.evaluateAll(l => l.map(x => x.href)), ["2", "1"].map(i => "https://www.webmotors.com.br/comprar/x/" + i));
    assert.match(await links.first().innerText(), /1988[\s\S]*4\.1 SS 2[\s\S]*novo[\s\S]*hoje/);
    assert.match(await links.last().innerText(), /há 6 dias/);
    assert.ok((await links.first().boundingBox()).height >= 44);
    await p.click("#sheet [data-close]"); await settle(p);
    await p.evaluate(() => { state.names = []; state.yearFrom = 1994; render(); });
    assert.match(await p.locator(".wm").innerText(), /^1 /);
    await p.done();
  },
  async "a saved automatic shows and opens from the manual list"() {
    const c = data("cars_br_auto.json").cars[5];
    const p = await phone({country: "BR", store: {"cw-saved-BR": JSON.stringify([{id: c.id, name: c.name, year: c.year, price: c.price, km: c.km, trans: "a", url: c.url}])}});
    await p.click("#tabSaved"); await p.waitForSelector("#list .card");
    await p.locator("#list .card .price").click(); await settle(p);
    assert.match(await sheetText(p), /Preço justo/);
    await p.done();
  },
  async "a car posted again keeps its real time on sale, and a saved ad follows it to the new one"() {
    let c;
    const p = await phone({country: "BR", store: {"cw-saved-BR": JSON.stringify([{id: "napista-old", name: "x", year: 2010, price: 70000, km: 1, trans: "m", url: ""}])},
      json: {"cars_br.json": d => { c = d.cars[0]; Object.assign(c, {price: 68000, since: "2026-10-09", since_on: "napista", again: "2026-12-21", listed: "2026-12-21", first_seen: "2026-11-23",
        days: 73, days_src: "site", was: ["napista-old"], hist: [["2026-11-23", 70000], ["2026-12-21", 68000]]}); }}});
    await p.click("#tabSaved");
    assert.equal(await p.locator(".gonead").count(), 0);
    assert.match(await p.locator("#list .card").innerText(), /73 dias[^]*▼ R\$\s2\.000 desde que você salvou/);
    assert.equal(await p.locator("#list .card [data-save]").getAttribute("aria-pressed"), "true");
    await p.locator("#list .card .price").click(); await settle(p);
    assert.match(await sheetText(p), /À venda desde 9 de out\. de 2026: 73 dias[^]*Saiu do ar e foi anunciado de novo: este anúncio é de 21 de dez/);
    await p.click("#sheet .dbar [data-save]");       // unsaving works on the new ad
    await p.goBack(); await settle(p);
    assert.match(await p.locator("#list").innerText(), /Nenhum anúncio salvo/);
    await p.done();
  },
  async "a shared link opens that ad in its country, automatic or not, and says when it is gone"() {
    const c = data("cars_br_auto.json").cars[3];
    let p = await phone({country: "CA", url: `?c=BR&car=${encodeURIComponent(c.id)}`});
    await p.waitForSelector("#sheet .dbar"); await settle(p);
    assert.equal(await p.evaluate("COUNTRY + AUTO"), "BRtrue");
    assert.equal(await p.locator("#sheet .share").getAttribute("data-share"), c.id);
    await p.done();
    p = await phone({url: "?c=CA&car=gone-1"});
    await p.waitForSelector("#toast.on");
    assert.match(await p.locator("#toast").innerText(), /no longer listed/);
    await p.done();
  },
  async "photos: a sideways swipe turns them, a vertical one scrolls the page"() {
    const c = galleryCar("cars");
    const p = await phone({json: {"cars.json": d => { d.cars = [c, ...d.cars.filter(x => x.name !== c.name)]; }}, store: {"cw-state": JSON.stringify({names: [c.name]})}});
    await p.waitForSelector(".pcount");
    const count = () => p.locator("#list .pcount").first().innerText(), n = (await count()).split("/")[1];
    assert.equal(await count(), `1/${n}`);
    await drag(p, "#list .gal", -220, 6);
    assert.equal(await count(), `2/${n}`);
    const p2 = await phone(), s = "#list .gal";
    await drag(p2, s, 20, -120);
    assert.ok(await p2.evaluate("scrollY") > 60, "the page did not scroll");
    assert.equal(await p2.locator(s).first().evaluate(g => g.scrollLeft), 0);
    await p.done(); await p2.done();
  },
  async "photos that fail say so, without a black box or 0/0"() {
    const p = await phone({country: "BR", photo: u => /google/.test(u)});
    await p.waitForFunction(() => [...document.querySelectorAll("#list .card")].slice(0, 4).every(c => !c.querySelector(".gal img")));
    const c = await p.evaluate(() => [...document.querySelectorAll("#list .card")].slice(0, 4).map(c => [c.dataset.id, c.querySelector(".nophoto").hidden, c.querySelector(".nophoto").textContent, !!c.querySelector(".pcount")]));
    for (const [id, hidden, txt, count] of c) { assert.equal(hidden, false); assert.equal(count, false); assert.match(txt, id.startsWith("mobiauto") ? /bloqueia/ : /Sem foto/); }
    await p.done();
  },
  async "sort, filters and the gearbox button change the list"() {
    const p = await phone(), prices = () => p.evaluate(() => LIST.slice(0, 20).map(c => c.price));
    await p.click("[data-sort=price]");
    let v = await prices(); assert.deepEqual(v, [...v].sort((a, b) => a - b));
    await p.click("[data-sort=price]");
    v = await prices(); assert.deepEqual(v, [...v].sort((a, b) => b - a));
    await p.click("#filtersBtn"); await settle(p);
    await p.click("[data-g=body][data-v=conv]"); await p.click("#fApply"); await settle(p);
    assert.ok(await p.evaluate("LIST.length && LIST.every(c => c.body === 'conv')"));
    await p.click("#chips [data-pick]"); await settle(p);
    assert.match(await sheetText(p), /Choose cars/);
    await p.keyboard.press("Escape"); await settle(p);
    await p.click("#chips [data-gm]"); await p.waitForFunction("AUTO");
    assert.ok(await p.evaluate("DATA.cars.every(c => c.trans === 'a')"));
    await p.done();
  },
  async "every screen opens in both countries"() {
    for (const country of ["CA", "BR"]) {
      const p = await phone({country});
      const fits = async what => assert.ok(await p.evaluate("document.documentElement.scrollWidth <= innerWidth && innerWidth <= screen.width"), `${country} ${what} is wider than the phone`);
      await p.evaluate("for (const m of [...modelsHere().values()].slice(0, 6)) togglePin(m.key); state.names = LIST.slice(0, 30).map(c => c.name); render();");
      await fits("list");
      for (const t of ["tabPicks", "tabPrices", "tabSaved", "tabList"]) { await p.click("#" + t); assert.ok((await p.locator("#list").innerText()).length > 60, t); await fits(t); }
      for (const fn of ["menuSheet()", "pickerSheet()", "evalSheet()", "alertsSheet()", "locSheet()", "linksSheet()", "aboutSheet()", "groupSheet()", "filterSheet()", "bookmarkSheet()", "pageSheet()", "evalSheet({}, true)"])
        if (fn !== "linksSheet()" || country === "BR") { await p.evaluate(fn); assert.ok((await sheetText(p)).length > 40, fn); }
      const wide = await p.evaluate(`DATA.names.filter(n => { state.tab = 'prices'; state.ana = n.name; state.brand = brandOf(n.name); render();
        return document.documentElement.scrollWidth > innerWidth; }).map(n => n.name)`);
      assert.deepEqual(wide, [], "market pages wider than the phone");
      await p.done();
    }
  },
  async "a message for the seller: in their language, with what the ad leaves open, ready to copy or send"() {
    const brz = d => { const c = d.cars.find(c => c.family === "ZC6" && c.trans === "m" && c.km && c.fair && c.photos.length);
      Object.assign(c, {year: 2014, place: "Laval, QC", seller: "d", trim: "Sport-tech", red: ["Modified"], green: [], score: 8, price: 11480, fair: 12400, vs_fair: .074, km: 107769, days: 5}); delete c.facts; delete c.doubt; return c; };
    const id = brz(data("cars.json")).id;
    const p = await phone({json: {"cars.json": d => { const c = brz(d); d.cars = [c, ...d.cars.filter(x => x !== c)]; }, "cars_desc.json": d => ({...d, [id]: "Super propre. Appelez Marc au (514) 555-0148."})}, permissions: ["clipboard-read", "clipboard-write"]});
    await p.evaluate(i => openCar(i), id); await settle(p);
    await p.click("#sheet [data-msg]"); await settle(p);
    const text = () => p.locator("#msgTxt").inputValue();
    assert.match(await text(), /^Bonjour! Votre Subaru BRZ Sport-tech 2014 \(107\s769 km, 11\s480 \$\) est-elle toujours à vendre\?/);
    assert.match(await text(), /Le prix de 11\s480 \$ comprend-il tous les frais[^]*CARFAX[^]*Quelles pièces ne sont pas d'origine/);
    await p.click("[data-msglang=en]");
    assert.match(await text(), /^Hi! Is your 2014 Subaru BRZ Sport-tech \(107,769 km, \$11,480\) still for sale\?/);
    assert.match(await text(), /tracked or drifted[^]*Which parts are aftermarket/);                  // the BRZ's own question, and this ad's
    const first = p.locator("[data-ask]").first(), q = await first.innerText();
    await first.click();
    assert.ok(!(await text()).includes(q), "a question taken off stays in the message");
    await p.click("[data-ask=offer]");
    assert.match(await text(), /would you take \$1\d,\d{3}\?/);
    await p.locator("#msgTxt").evaluate(t => { t.value += " PS: evenings are best."; });
    await p.waitForSelector("#msgSend");                                                              // the number came from the ad's text
    assert.match(await p.locator("#msgSend").innerText(), /514-555-0148/);
    await p.evaluate(() => document.querySelector("#msgSend").addEventListener("click", e => { window.sent = e.currentTarget.href; e.preventDefault(); }));
    await p.click("#msgSend");
    assert.match(decodeURIComponent(await p.evaluate("sent")), /^sms:\+15145550148\?body=Hi! Is your 2014[^]*PS: evenings are best\.$/);
    await p.click("#msgCopy");
    assert.match(await p.evaluate("navigator.clipboard.readText()"), /PS: evenings are best\.$/);
    await p.done();

    const b = await phone({country: "BR", json: {"cars_br.json": d => { const c = d.cars.find(c => c.family === "PUNTO_TJET" && c.fair); Object.assign(c, {id: "napista:x1", desc: "Aceito troca. Zap (21) 96895-0237", red: ["Needs a trade-in"], green: []}); d.cars = [c, ...d.cars.filter(x => x !== c)]; }}});
    await b.evaluate(() => sellerSheet(carById("napista:x1"))); await settle(b);
    const t = await b.locator("#msgTxt").inputValue();
    assert.match(t, /^Olá! O Fiat Punto T-Jet \d{4} \([\d.]+ km, R\$\s[\d.]+\) ainda está à venda\?[^]*valor total à vista, sem troca[^]*laudo cautelar[^]*turbina[^]*quando posso ir ver\?/);
    await b.waitForFunction(() => /96895-0237/.test(document.querySelector("#msgSend")?.textContent || ""));
    await b.evaluate(() => document.querySelector("#msgSend").addEventListener("click", e => { window.sent = e.currentTarget.href; e.preventDefault(); }));
    await b.click("#msgSend");
    assert.match(await b.evaluate("sent"), /^https:\/\/wa\.me\/5521968950237\?text=Ol%C3%A1/);
    await b.done();
  },
  async "every tracked model has a question of its own for the seller, and a name the seller knows"() {
    for (const [country, langs, none] of [["CA", ["en", "fr"], ["YARIS_S"]], ["BR", ["pt"], ["YARIS_S", "ELISE_S2"]]]) {
      const p = await phone({country});
      const {bare, odd} = await p.evaluate(([langs, none]) => {
        const all = [...new Map(allNames().map(n => [n.family, n])).values()], years = n => Array.from({length: n.years[1] - n.years[0] + 1}, (_, i) => n.years[0] + i);
        return {bare: all.filter(n => !none.includes(n.family) && langs.some(l => !years(n).some(year => modelAsks({family: n.family, year, trans: "m"}, l).length))).map(n => n.name),
          odd: allNames().map(n => carWords({name: n.name, trim: ""})).filter(w => /\b(?:E\d\d|F\d\d|Mk\d|9[89]\d|S197|S550|Z[CDN]\d|A[78]0|gen|undefined)\b|\(|\//.test(w) || /^(\S+) \1\b/.test(w))};
      }, [langs, none]);
      assert.deepEqual(bare, [], `${country}: no question`);
      if (country === "CA") assert.deepEqual(await p.evaluate(() => [["Modified"], []].map(red => questionsFor({...DATA.cars[0], family: "WRX_VA", trans: "m", red, green: []}, "en").filter(x => /stock|aftermarket/.test(x.q)).length)), [1, 1]);   // asked once, not twice
      assert.deepEqual(odd, [], `${country}: odd names`);
      await p.done();
    }
  },
  async "saved cars side by side: the best numbers marked, cars swapped in and out"() {
    const cars = data("cars.json").cars.filter(c => c.km && c.fair && !c.red.length).slice(0, 5);
    const p = await phone({store: {"cw-saved-CA": JSON.stringify(cars.map(c => ({id: c.id, at: "2026-12-01", name: c.name, year: c.year, price: c.price, km: c.km, trans: c.trans, photo: "", url: c.url})))}});
    await p.click("#tabSaved"); await p.click("[data-compare]"); await settle(p);
    assert.equal(await p.locator(".cmp thead th").count(), 4);
    assert.equal(await p.locator(".cmp-pick .chip").count(), 5);
    const price = await p.locator(".cmp tbody tr").first().locator("td.best").innerText();
    const four = cars.slice(0, 4).map(c => c.facts?.cash || c.price);
    assert.equal(+price.replace(/\D/g, ""), Math.min(...four));
    await p.locator(".cmp-pick .chip").nth(4).click();                      // a fifth takes the oldest pick's place
    assert.equal(await p.locator(".cmp thead th").count(), 4);
    assert.deepEqual(await p.evaluate("CMP"), cars.slice(1).map(c => c.id));
    for (let i = 1; i <= 3; i++) await p.locator(".cmp-pick .chip").nth(i).click();
    assert.equal(await p.locator(".cmp thead th").count(), 2, "never fewer than two");
    await p.locator(".cmp thead button").first().click(); await settle(p);
    assert.match(await sheetText(p), /fair price/i);
    await p.done();
  },
  async "prices by province: a commuter and an enthusiast car each use their own local level"() {
    const lv = (qc, on) => ({k: 10, uf: {QC: [qc, 90], ON: [on, 300], BC: [-qc, 60], NL: [0, 3]}, reg: {QC: [qc, 90], ON: [on, 300]}, region_of: {QC: "QC", ON: "ON", BC: "W", NL: "AT"}, towns: [[45.5, -73.6, 80, 80 * qc]]});
    const p = await phone({json: {"cars.json": d => { d.areas = {fun: lv(-.04, .01), daily: lv(-.15, 0)}; d.cars.forEach(c => { c.geo = [45.5, -73.6]; c.place = "Laval, QC"; }); }},
      store: {"cw-loc-CA": JSON.stringify({favs: [{name: "Montréal, QC", geo: [45.509, -73.588]}], active: {name: "Montréal, QC", geo: [45.509, -73.588]}, radius: 50})}});
    assert.match((await p.locator(".lvl").innerText()).replace(/\s+/g, " "), /enthusiast cars 4% below the national average .*; commuters 14% below the national average/);
    const off = await p.evaluate(() => ["fun", "daily"].map(k => { const c = DATA.cars.find(c => c.fair > 9000 && kindOf(c.family) === k); return Math.round((c._lf / c.fair - 1) * 100); }));
    assert.deepEqual(off, [-4, -14]);
    await p.click("#tabPrices"); await p.waitForSelector("#tiles");
    const best = await p.locator(".goodby li").first().innerText();                    // the models with most great prices lead, and open
    assert.match(best.replace(/\s+/g, " "), /\d+ (?:great|good).* of \d+/);
    const greats = (await p.locator(".goodby .m").allInnerTexts()).map(t => +(/(\d+) great/.exec(t) || [0, 0])[1]);
    assert.deepEqual(greats, [...greats].sort((x, y) => y - x));
    assert.equal(await p.locator("#tiles [data-tile]").count(), 13);
    assert.match(await p.locator("#tiles [data-tile=QC]").innerHTML(), /−4%/);
    await p.click("[data-tilekind=daily]");
    assert.match(await p.locator("#tiles [data-tile=QC]").innerHTML(), /−14%/);
    await p.click("#tiles [data-tile=NL]");
    assert.match(await p.locator("#tileOut").innerText(), /leans on the average of the Atlantic provinces/);
    await p.done();
  },
  async "cars near a Canadian town: picked from the list, with the distance on each card"() {
    const p = await phone({json: {"cars.json": d => { d.cars.forEach((c, i) => { c.geo = i < 3 ? [45.42 + i / 10, -75.7] : [49.26, -123.1]; }); }}});
    await p.click("#locEdit"); await p.waitForFunction(() => document.querySelectorAll("#townList option").length > 2000);
    await p.fill("#townIn", "ottawa, on"); await p.click("#townAdd"); await settle(p);
    await p.click("#sheet [data-close]"); await settle(p);
    assert.match(await p.locator(".listbar .count").innerText(), /^3 of [\d,]+ cars within 100 km of Ottawa, ON$/);
    assert.match(await p.locator("#list .card").first().innerText(), /\d+ km/);
    await p.reload(); await p.waitForSelector("#list .card");
    assert.match(await p.locator(".locrow").innerText(), /Ottawa, ON/);
    await p.done();
  },
  async "the owner's tools are not in everyone's menu"() {
    for (const [url, there] of [["", false], ["?owner=1", true]]) {
      const p = await phone({url});
      await p.click("#menuBtn"); await settle(p);
      assert.equal(/Update now/.test(await sheetText(p)), there);
      assert.equal(await p.locator("#health").count(), there ? 1 : 0);
      await p.done();
    }
  },
  async "the public version starts in Brazil with the enthusiast cars, commuters one tap away, and has no test tools"() {
    const p = await phone({pub: true, country: "CA", url: "?owner=1", store: {"cw-owner": "1"}});   // the owner's own things don't leak in
    await settle(p);
    assert.match(await sheetText(p), /Onde você está procurando/);
    await p.click("#sheet .primary"); await settle(p);
    const kinds = () => p.evaluate(() => [...new Set(LIST.map(c => isDaily(c)))]);
    assert.deepEqual(await kinds(), [false]);
    const n = await p.evaluate("LIST.length");
    await p.click("[data-daily='1']"); assert.deepEqual(await kinds(), [true]);
    assert.equal(n + await p.evaluate("LIST.length"), await p.evaluate("DATA.cars.length"));
    await p.evaluate("state.names = [DATA.names.find(n => n.daily).name]; state.daily = false; render()");
    assert.deepEqual(await kinds(), [true], "a commuter picked by name shows");
    await p.evaluate("state.names = []; togglePin([...modelsHere().keys()][0]); render()");
    assert.equal(await p.locator("[data-alerts]").count(), 0);
    await p.click("#menuBtn"); await settle(p);
    assert.doesNotMatch(await sheetText(p), /Atualizar agora|Grupo/);
    await p.click("#menuAbout"); await settle(p);
    assert.equal(await p.locator("#sheet a[href='privacy.html']").count(), 1);
    assert.equal(await p.evaluate("localStorage.getItem('cw-country') + localStorage.getItem('pub-cw-country')"), 'CA"BR"'.replace(/"/g, ""));
    await p.done();
    const own = await phone({country: "BR"});
    assert.equal(await own.locator("[data-daily]").count(), 0);
    await own.done();
  },
  async "offline, the last list still opens; a list that can't load offers another try"() {
    const p = await phone({sw: "allow"});
    await p.evaluate("navigator.serviceWorker.ready"); await p.reload(); await p.waitForSelector("#list .card"); await p.waitForTimeout(500);
    await p.context().setOffline(true);
    await p.reload(); await p.waitForSelector("#list .card");
    await p.context().close();
    let fail = true;
    const q = await phone({json: {}, store: {}}).catch(() => null);
    await q.context().route(u => u.pathname === "/data/cars.json", r => fail ? r.fulfill({status: 500}) : r.fallback());
    await q.reload(); await q.waitForSelector("[data-retry]");
    fail = false; await q.click("[data-retry]"); await q.waitForSelector("#list .card");
    await q.done();
  },
};

(async () => {
  await new Promise(r => srv.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${srv.address().port}`;
  browser = await chromium.launch();
  const queue = Object.entries(tests).filter(([n]) => !process.argv[2] || n.includes(process.argv[2]));
  let failed = 0;
  await Promise.all(Array.from({length: 4}, async () => {
    for (let t; (t = queue.shift());) {
      const at = Date.now();
      try { await t[1](); console.log(`ok    ${t[0]} (${((Date.now() - at) / 1000).toFixed(1)} s)`); }
      catch (e) {
        if (!t.again) { t.again = true; console.log(`again ${t[0]}: ${String(e.message || e).split("\n")[0]}`); queue.push(t); continue; }
        failed++; console.log(`FAIL  ${t[0]}\n      ${String(e.stack || e).split("\n").slice(0, 7).join("\n      ")}`);
      }
    }
  }));
  await browser.close(); srv.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
})();
