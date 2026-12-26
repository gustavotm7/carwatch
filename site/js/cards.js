"use strict";
// Photo gallery on the card (photos asked for without a Referer: some image hosts refuse other sites' pages): the
// first photo comes with the list; the others from data/<list>_photos.json, loaded
// once the list shows. Swipe sideways through them (a CSS scroll-snap strip: the browser picks one direction per
// gesture, so scrolling the page down never moves the photos); a small "1/12" under the photo counts them.
const MORE = {};                                 // photos file -> {car id: [addresses]}, filled when it loads
const unpackPhotos = p => {                      // '<prefix>{}<suffix> tok tok' (the collector's pack_photos)
  if (!p || !p.includes(" ")) return [];
  const [tpl, ...toks] = p.split(" "), i = tpl.indexOf("{}");
  return toks.filter(Boolean).map(t => tpl.slice(0, i) + t + tpl.slice(i + 2));
};
const morePhotos = c => c.more || (MORE[DATA?.photos_file] || {})[c.id] || [];      // c.more: an ad you added brings its own
const photosKnown = c => !!c.more?.length || !!(MORE[DATA?.photos_file] || {})[c.id];   // the collector has read the ad's whole set
function galHTML(c) {
  const more = morePhotos(c);
  return `<div class="gal">` +
    `<img class="pic" src="${esc(c.photos[0])}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-alt="${esc(c.photos[1] || "")}">` +
    more.map(u => `<img class="pic more" src="${esc(u)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`).join("") + `</div>` +
    (more.length ? `<button class="gnav prev" type="button" aria-label="${L("Previous photo", "Foto anterior")}" hidden>‹</button>` +
      `<button class="gnav next" type="button" aria-label="${L("Next photo", "Próxima foto")}">›</button>` : "");
}
// "1/12", or "1/1" for an ad known to have one photo; nothing while the ad's photos have not been read yet
const countHTML = c => c.photos.length && photosKnown(c) ? `<span class="pcount">1/${morePhotos(c).length + 1}</span>` : "";
function loadMorePhotos() {                      // after the list shows: fetch the gallery file, then add the photos in place
  const file = DATA?.photos_file;
  if (!file || MORE[file]) return;
  MORE[file] = {};
  fetch("data/" + file + "?" + String(DATA.updated || "").slice(0, 16), {cache: "no-cache"})
    .then(r => r.ok ? r.json() : {}).catch(() => ({})).then(m => {
      for (const id in m) MORE[file][id] = unpackPhotos(m[id]);
      if (DATA?.photos_file !== file) return;
      document.querySelectorAll("#list .card[data-id]").forEach(el => {
        const c = carById(el.dataset.id), gal = el.querySelector(".gal");
        if (!c || !gal || gal.children.length > 1 || !photosKnown(c) || el.querySelector(".pcount")) return;
        const extra = document.createElement("div");
        extra.innerHTML = galHTML(c);                 // the first photo stays as it is (already loaded or fallen back)
        gal.append(...[...extra.querySelector(".gal").children].slice(1));
        gal.after(...[...extra.children].filter(x => x.classList.contains("gnav")));
        if (gal.children.length) el.querySelector(".nophoto")?.setAttribute("hidden", "");   // first photo had failed
        if (gal.children.length) el.querySelector(".body").insertAdjacentHTML("afterbegin", `<span class="pcount">1/${gal.children.length}</span>`);
      });
    });
}
function galMoved(g) {                           // keep "n/total" and the arrows in step with the strip
  if (!g.children.length) return;
  const n = g.children.length, i = Math.min(n - 1, Math.round(g.scrollLeft / Math.max(1, g.clientWidth)));
  const card = g.closest("[data-id]");
  const pc = card?.querySelector(".pcount");
  if (pc) pc.textContent = `${i + 1}/${n}`;
  const pv = card?.querySelector(".gnav.prev"), nx = card?.querySelector(".gnav.next");
  if (pv) pv.hidden = i === 0;
  if (nx) nx.hidden = i >= n - 1;
}
document.addEventListener("scroll", e => { if (e.target instanceof Element && e.target.classList.contains("gal")) galMoved(e.target); },
  {capture: true, passive: true});
function card(c, note = "") {
  const site = SITES[c.source] || {label: c.source || L("Saved", "Salvo"), domain: ""};
  const g = GB()[c.trans] || GB().u;
  const deal = dealPill(c);                     // price label against the local fair price while a town is selected
  const tc = totalChange(c);
  const change = tc && tc.diff
      ? `<span class="tag ${tc.diff < 0 ? "drop" : "rise"}">${tc.diff < 0 ? "▼" : "▲"} ${money(Math.abs(tc.diff))}</span>` : "";
  const km = c.km ?? 0, kmW = Math.min(100, km / 250000 * 100);
  const flags = c.red.map(f => `<span class="flag${HARD().includes(f) ? " hard" : ""}">${flagTxt(f)}</span>`).join("");
  return `<article class="card${(c.mine || c.shared) && !c.photos.length ? " ext" : ""}" tabindex="0" data-id="${esc(c.id)}" aria-label="${esc(c.year + " " + c.name + ", " + money(c.price))}">
    <div class="photo">
      ${c.photos.length ? galHTML(c) : ""}
      <span class="nophoto"${c.photos.length ? " hidden" : ""}>${L("No photo", "Sem foto")}</span>
      <span class="name"><small>${esc(brandOf(c.name))}</small>${esc(c.name)}</span>
      ${gauge(scoreOf(c))}
      <span class="src">${site.domain ? `<img src="https://www.google.com/s2/favicons?domain=${site.domain}&sz=64" alt="" loading="lazy">` : ""}${esc(site.label)}${c.also?.length > 1 ? ` + ${c.also.length} ${L("sites", "sites")}` : (c.also || []).map(a => " + " + esc((SITES[a.source] || {label: a.source}).label)).join("")}</span>
      <span class="tags">${c.shared ? `<span class="tag grp">${L("Group", "Grupo")}</span>` : c.mine ? `<span class="tag grp">${L("Added", "Adicionado")}</span>`
        : isNew(c) ? `<span class="tag new">${L("New", "Novo")}</span>` : ""}${change}${daysTag(c)}</span>
    </div>
    <div class="body">
      <div class="row1"><span class="price">${money(c.price)}</span>${deal}
        ${saveBtn(c)}</div>
      ${note}${priceNote(c)}
      ${countHTML(c)}
      ${flags ? `<div class="flags">${flags}</div>` : ""}
      <div class="facts">
        <span class="fact year" style="${yearShade(c.year)}">${c.year ?? ""}</span>
        <span class="fact km">${kmFmt(c.km)}<i style="width:${kmW}%"></i></span>
        <span class="fact ${g.cls}">${g.label}</span>
        <span class="fact body-${esc(c.body)}">${BD()[c.body] || BD().unk}</span>
        ${c.trim ? `<span class="fact trim">${esc(c.trim)}</span>` : ""}
      </div>
      ${c.place ? `<div class="place"><svg width="12" height="14" viewBox="0 0 12 14" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M6 13s4.5-4.2 4.5-7.5a4.5 4.5 0 0 0-9 0C1.5 8.8 6 13 6 13Z"/><circle cx="6" cy="5.5" r="1.6"/></svg>${esc(placeTxt(c.place))}${LOC.active && c._dist != null ? `<span class="dist">${c._dist < 1 ? L("in town", "na cidade") : Math.round(c._dist) + " km"}</span>` : ""}</div>` : ""}
    </div></article>`;
}
const ICON = {
  share: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="19" r="2.6"/><path d="m8.3 10.7 7.4-4.3M8.3 13.3l7.4 4.3"/></svg>',
  search: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="7" cy="7" r="4.6"/><path d="m10.5 10.5 3.5 3.5"/></svg>',
  x: '<svg class="x" width="12" height="12" viewBox="0 0 12 12" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 3l6 6M9 3 3 9"/></svg>',
  check: '<svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="#10151c" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 7.4 2.7 2.6L11 4.4"/></svg>',
  bell: '<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M5 14V9a5 5 0 0 1 10 0v5l1.5 2h-13zM8 17.5a2 2 0 0 0 4 0"/></svg>',
  star: '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2.6l2.3 4.8 5.2.7-3.8 3.6.9 5.2L10 14.4l-4.6 2.5.9-5.2-3.8-3.6 5.2-.7z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
};
