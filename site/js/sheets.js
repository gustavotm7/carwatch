"use strict";
// ---------- sheets ----------
let SHEET_OPEN = false, SHEET_HIST = 0;           // SHEET_HIST: 1 = our history entry is on top, 2 = going back from it
function openSheet(html, label, cls = "") {
  $("#sheet").className = "sheet" + (cls ? " " + cls : "");
  $("#sheet").innerHTML = `<div class="grab"></div><button class="icon-btn close" data-close aria-label="${L("Close", "Fechar")}">
    <svg width="18" height="18" viewBox="0 0 18 18" stroke="currentColor" stroke-width="1.8"><path d="M4 4l10 10M14 4 4 14"/></svg></button>` + html;
  $("#sheet").setAttribute("aria-label", label);
  $("#layer").hidden = false;
  SHEET_OPEN = true;
  $("#toast").classList.remove("on");
  if (!SHEET_HIST) { try { history.pushState({cwSheet: 1}, ""); SHEET_HIST = 1; } catch (e) {} }   // the phone's Back closes it
  requestAnimationFrame(() => requestAnimationFrame(() => $("#layer").classList.add("open")));
  $("#sheet").querySelector("[data-close]").focus({preventScroll: true});
}
function hideSheet() {
  SHEET_OPEN = false;
  $("#layer").classList.remove("open");
  setTimeout(() => { if (!SHEET_OPEN) $("#layer").hidden = true; }, 220);
}
function closeSheet() {
  if (SHEET_HIST === 1) { SHEET_HIST = 2; history.back(); }
  hideSheet();
}
window.addEventListener("popstate", () => {
  if (SHEET_HIST === 2) {                         // our own step back; a sheet opened meanwhile gets a new entry
    SHEET_HIST = 0;
    if (SHEET_OPEN) { try { history.pushState({cwSheet: 1}, ""); SHEET_HIST = 1; } catch (e) {} }
  } else if (SHEET_HIST === 1) { SHEET_HIST = 0; hideSheet(); }
});
