"""The Excel workbook (cars_data.xlsx) that CarWatch.xlsm loads.

Part of car_collector.py, split out to keep that file readable. It shares the collector's state as
cc.<name>, and car_collector.py star-imports it at its end, so import car_collector, not this file."""
from __future__ import annotations

import datetime as dt
import math
import os

from openpyxl import Workbook
from openpyxl.chart import Reference, ScatterChart, Series
from openpyxl.formatting.rule import CellIsRule, ColorScaleRule, DataBarRule, FormulaRule
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.workbook.properties import CalcProperties
from openpyxl.worksheet.formula import ArrayFormula
from openpyxl.worksheet.properties import PageSetupProperties

import car_collector as cc

# --------------------------------------------------------------------------------------------
# Excel
# --------------------------------------------------------------------------------------------
FONT = "Arial"
BODY_STYLE = {   # body -> (label, fill, text)
    "sedan": ("\u25AC Sedan", "E1E5EA", "2B3440"), "coupe": ("\u25D7 Coupe", "DDD8F2", "2F2A5C"),
    "conv": ("\u2600 Convertible", "FCE9C8", "6B4A00"), "wagon": ("\u25AD Wagon", "E8DCC8", "5A4326"),
    "hatch": ("\u25E3 Hatchback", "D9EFE7", "1F5A45"),
    "unk": ("? Not stated", "EDEDED", "666666"),
}
TRANS_STYLE = {   # trans -> (label, fill, text)
    "m": ("\u2714 Manual", "CDEFD9", "0B5E2A"), "c": ("\u26A0 Conflict", "FDE7B0", "7A4B00"),
    "u": ("? Unconfirmed", "E4E4E4", "555555"),
}
TIERS = [("under $15k", "7ED6B6", "0B3B2E"), ("$15k - 25k", "3FBF94", "0B3B2E"), ("$25k - 35k", "1D9E75", "FFFFFF"),
         ("$35k - 50k", "0F7A60", "FFFFFF"), ("$50k and up", "0B5E49", "FFFFFF")]
HEADERS = ["Photo", "Car", "Trim", "Score", "Year", "Body", "Gearbox", "Price (CAD)", "Fair price",
           "vs fair", "Km", "Location", "Red flags", "Good signs", "Ad detail", "Prev price", "Price change",
           "First seen", "New?", "Last seen", "Verified", "Source", "Link", "Family key", "Rank key", "URL"]
COL = {h: i + 1 for i, h in enumerate(HEADERS)}
L = {h: get_column_letter(i + 1) for i, h in enumerate(HEADERS)}
SRC_LABEL = {"autotrader": "Autotrader", "kijiji": "Kijiji", "carpages": "CarPages", "cargurus": "CarGurus"}
NOT_READ = "not read yet"
PX = 9525                                              # EMU per pixel


def _f(bold=False, color="000000", size=10, italic=False, underline=None):
    return Font(name=FONT, bold=bold, color=color, size=size, italic=italic, underline=underline)


def _fill(hexc):
    return PatternFill("solid", start_color=hexc, end_color=hexc)




def embed_photo(ws, path, row_idx):
    """Picture inside cell A<row>, set to move and size with the cell (so filters hide it with the row)."""
    from openpyxl.drawing.image import Image as XLImage
    from openpyxl.drawing.spreadsheet_drawing import AnchorMarker, TwoCellAnchor
    img = XLImage(path)
    w, h = img.width, img.height
    scale = min(124 / w, 92 / h)
    w, h = int(w * scale), int(h * scale)
    img.width, img.height = w, h
    x0, y0 = (136 - w) // 2, (101 - h) // 2
    img.anchor = TwoCellAnchor(editAs="twoCell",
                               _from=AnchorMarker(col=0, colOff=x0 * PX, row=row_idx - 1, rowOff=y0 * PX),
                               to=AnchorMarker(col=0, colOff=(x0 + w) * PX, row=row_idx - 1, rowOff=(y0 + h) * PX))
    ws.add_image(img)


def build_xlsx(rows, path, today, run_info=None):
    active = sorted((r for r in rows if r["status"] == "active" and r["price"]), key=lambda r: int(r["price"]))
    gone = sorted((r for r in rows if r["status"] == "gone"), key=lambda r: r["last_seen"], reverse=True)
    firsts = [cc.d(r["first_seen"]) for r in rows if cc.d(r["first_seen"]) and r["status"] != "skip"]
    baseline = min(firsts) if firsts else today
    model = cc.fit_prices(cc.fair_rows(active, today))   # (the workbook keeps one convertible effect for all models)
    b_conv, sd = 0.0, 0.2
    fams = [f for f in cc.FAMILY_STYLE if any(r["family"] == f for r in active)]
    pct_per_point = max(0.03, round(2 * sd / 5, 2))

    wb = Workbook()
    wb.calculation = CalcProperties(fullCalcOnLoad=True)
    ws = wb.active
    ws.title = "Cars"
    sm = wb.create_sheet("Summary")
    thin = Side(style="thin", color="D9D9D9")
    first, last = 5, 4 + max(1, len(active))
    rng = lambda col: f"{L[col]}{first}:{L[col]}{last}"
    absr = lambda col: f"Cars!${L[col]}${first}:${L[col]}${last}"

    # ================= Summary layout (built first: the Cars formulas point at these cells) =================
    sm.sheet_view.showGridLines = False
    for col, w in zip("ABCDEFGHIJKLMNO", [20, 11, 10, 11, 11, 11, 16, 11, 3, 12, 11, 12, 12, 6, 11]):
        sm.column_dimensions[col].width = w
    sm["A1"] = "Summary"
    sm["A1"].font = _f(True, "1F2937", 14)
    sm["A2"] = (f"As of {today:%Y-%m-%d}. The tables follow the Cars tab; the fair-price model (grey, right) and the "
                f"score settings (blue) are refreshed by car_collector.py on every run.")
    sm["A2"].font = _f(italic=True, color="666666", size=9)

    def header(row, col0, names, fill="1F2937", size=10):
        for i, h in enumerate(names):
            c = sm.cell(row=row, column=col0 + i, value=h)
            c.font, c.fill = _f(True, "FFFFFF", size), _fill(fill)
            c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

    header(4, 1, ["Model", "Listings", "Manual \u2714", "Lowest", "Median", "Highest", "Median km", "Best score"])
    header(4, 10, ["Family key", "Level (ln $)", "per 10,000 km", "per model year", "n", "Confidence"], "6B7280", 9)
    sm.row_dimensions[4].height = 26
    m0 = 5
    m1 = m0 + max(1, len(fams)) - 1
    tot = m1 + 1
    for k, f in enumerate(fams):
        x = m0 + k
        fill, txt, short, _ = cc.FAMILY_STYLE[f]
        key = f"$J{x}"
        vals = [short, f"=COUNTIF({absr('Family key')},{key})",
                f'=COUNTIFS({absr("Family key")},{key},{absr("Gearbox")},"\u2714 Manual")',
                f"=_xlfn.MINIFS({absr('Price (CAD)')},{absr('Family key')},{key})", None,
                f"=_xlfn.MAXIFS({absr('Price (CAD)')},{absr('Family key')},{key})", None,
                f"=_xlfn.MAXIFS({absr('Score')},{absr('Family key')},{key})"]
        for col, val in enumerate(vals, 1):
            c = sm.cell(row=x, column=col, value=val)
            c.font, c.border = _f(), Border(bottom=thin)
            c.alignment = Alignment(horizontal="center")
        sm[f"E{x}"] = ArrayFormula(f"E{x}", f"=MEDIAN(IF({absr('Family key')}={key},{absr('Price (CAD)')}))")
        sm[f"G{x}"] = ArrayFormula(f"G{x}", f"=MEDIAN(IF({absr('Family key')}={key},{absr('Km')}))")
        c = sm.cell(row=x, column=1)
        c.font, c.fill = _f(True, txt), _fill(fill)
        for col, fmt in ((4, "$#,##0"), (5, "$#,##0"), (6, "$#,##0"), (7, "#,##0"), (8, "0.0")):
            sm.cell(row=x, column=col).number_format = fmt
        a, bk, by, n = model.get(f, (math.log(20000), 0.0, 0.0, 0))
        for col, val in zip(range(10, 15), (f, round(a, 5), round(bk, 5), round(by, 5), n)):
            sm.cell(row=x, column=col, value=val).font = _f(color="0000FF", size=9)
        c = sm.cell(row=x, column=15, value=f"=N{x}/(N{x}+5)")
        c.font, c.number_format = _f(size=9), "0%"
    vals = ["All", f"=SUM(B{m0}:B{m1})", f"=SUM(C{m0}:C{m1})", f"=MIN({absr('Price (CAD)')})",
            f"=MEDIAN({absr('Price (CAD)')})", f"=MAX({absr('Price (CAD)')})", f"=MEDIAN({absr('Km')})",
            f"=MAX({absr('Score')})"]
    for col, val in enumerate(vals, 1):
        c = sm.cell(row=tot, column=col, value=val)
        c.font, c.alignment = _f(True), Alignment(horizontal="center")
    for col, fmt in ((4, "$#,##0"), (5, "$#,##0"), (6, "$#,##0"), (7, "#,##0"), (8, "0.0")):
        sm.cell(row=tot, column=col).number_format = fmt
    sm.cell(row=tot, column=10, value="Convertible").font = _f(size=9)
    sm.cell(row=tot, column=11, value=round(b_conv, 5)).font = _f(color="0000FF", size=9)
    CONV = f"Summary!$K${tot}"
    c = sm.cell(row=tot + 1, column=10, value=f"Fitted {today:%Y-%m-%d} from these listings; typical error \u00b1{sd * 100:.0f}%. How it works: Legend tab.")
    c.font = _f(italic=True, color="666666", size=8)

    # -- top 10 by score (A:H, under the model table)
    T0 = tot + 3
    sm.cell(row=T0, column=1, value="Top 10 by score").font = _f(True, "1F2937", 12)
    header(T0 + 1, 1, ["#", "Car", "Year", "Price", "Score", "vs fair", "Location", "Link"])
    for k in range(min(10, len(active))):
        x = T0 + 2 + k
        idx = f"MATCH(LARGE({absr('Rank key')},{k + 1}),{absr('Rank key')},0)"
        vals = [k + 1, f"=INDEX({absr('Car')},{idx})", f"=INDEX({absr('Year')},{idx})",
                f"=INDEX({absr('Price (CAD)')},{idx})", f"=INDEX({absr('Score')},{idx})",
                f"=INDEX({absr('vs fair')},{idx})", f"=INDEX({absr('Location')},{idx})",
                f'=HYPERLINK(INDEX({absr("URL")},{idx}),"Open ad \u2197")']
        for col, val in enumerate(vals, 1):
            c = sm.cell(row=x, column=col, value=val)
            c.font = _f(color="0563C1", underline="single") if col == 8 else _f(bold=(col == 5))
            c.alignment = Alignment(horizontal="center", vertical="center")
            c.border = Border(bottom=thin)
        sm.cell(row=x, column=4).number_format = "$#,##0"
        sm.cell(row=x, column=5).number_format = "0.0"
        sm.cell(row=x, column=6).number_format = '+0%;-0%;0%'
    sm.conditional_formatting.add(f"F{T0 + 2}:F{T0 + 11}", FormulaRule(
        formula=[f"AND(ISNUMBER(F{T0 + 2}),F{T0 + 2}>0)"], font=Font(name=FONT, color="0B7A3E")))
    sm.conditional_formatting.add(f"F{T0 + 2}:F{T0 + 11}", FormulaRule(
        formula=[f"AND(ISNUMBER(F{T0 + 2}),F{T0 + 2}<0)"], font=Font(name=FONT, color="C00000")))
    sm.conditional_formatting.add(f"E{T0 + 2}:E{T0 + 11}", ColorScaleRule(
        start_type="num", start_value=0, start_color="F8696B", mid_type="num", mid_value=5, mid_color="FFEB84",
        end_type="num", end_value=10, end_color="63BE7B"))

    # -- score settings (A:B, under the top 10)
    S0 = T0 + 14
    sm.cell(row=S0, column=1, value="Score settings").font = _f(True, "1F2937", 12)
    sm.cell(row=S0 + 1, column=1, value=(
        "Score = base + (% under fair \u00f7 % per point) x model confidence + gearbox + red flags + good signs (capped), 0-10. "
        "Edits here last until the next daily run; change SCORE in car_collector.py to keep them.")).font = _f(italic=True, color="666666", size=8)
    settings = [("Score at fair price", cc.SCORE["base"], "0.0"),
                ("% under fair per point", pct_per_point, "0%"),
                ("Good-signs cap", cc.SCORE["green_cap"], "0.0")]
    for i, (k, val, fmt) in enumerate(settings):
        sm.cell(row=S0 + 2 + i, column=1, value=k).font = _f()
        c = sm.cell(row=S0 + 2 + i, column=2, value=val)
        c.font, c.number_format = _f(color="0000FF"), fmt
    sm.cell(row=S0 + 3, column=3, value=f"\u00b1{2 * sd * 100:.0f}% from fair \u2248 \u00b15 points").font = _f(italic=True, color="666666", size=8)
    BASE, PPP, CAP = f"Summary!$B${S0 + 2}", f"Summary!$B${S0 + 3}", f"Summary!$B${S0 + 4}"
    rowp = S0 + 6
    ranges = {}
    for title, items in (("Gearbox", cc.SCORE["gearbox"]), ("Red flag", cc.SCORE["red"]), ("Good sign", cc.SCORE["green"])):
        header(rowp, 1, [title, "Points"], "6B7280", 9)
        for i, (k, val) in enumerate(items.items()):
            sm.cell(row=rowp + 1 + i, column=1, value=k).font = _f(size=9)
            c = sm.cell(row=rowp + 1 + i, column=2, value=val)
            c.font, c.number_format = _f(color="0000FF", size=9), "+0.0;-0.0;0"
        ranges[title] = (f"Summary!$A${rowp + 1}:$A${rowp + len(items)}", f"Summary!$B${rowp + 1}:$B${rowp + len(items)}")
        rowp += len(items) + 2
    GB_N, GB_P = ranges["Gearbox"]
    RED_N, RED_P = ranges["Red flag"]
    GRN_N, GRN_P = ranges["Good sign"]
    LR = rowp + 1                                      # "Last run" block goes here

    # ================= Cars =================
    ws.sheet_view.showGridLines = False
    ws.sheet_properties.pageSetUpPr = PageSetupProperties(fitToPage=True)
    ws["A1"] = "Used cars in Canada \u2013 manual BMW M / E46 / E91 and Nissan Z, sorted by price"
    ws["A1"].font = _f(True, "1F2937", 14)
    ws["A2"], ws["B2"], ws["C2"], ws["D2"] = "As of", today, "Baseline", baseline
    for c in ("A2", "C2"):
        ws[c].font = _f(True, "555555")
    for c in ("B2", "D2"):
        ws[c].number_format = "yyyy-mm-dd"
        ws[c].font = _f(color="0000FF")
        ws[c].alignment = Alignment(horizontal="left")
    ws["F2"] = f'="Showing "&SUBTOTAL(103,B{first}:B{last})&" of "&COUNTA(B{first}:B{last})&" verified listings"'
    ws["F2"].font = _f(True, "1F2937")
    ws["A3"] = ("Sorted by price; sort by Score with the filter arrow. Score 0-10: price vs fair price for that model, "
                "km and year, plus gearbox and flags (Summary tab). Colours and symbols: Legend tab.")
    ws["A3"].font = _f(italic=True, color="666666", size=9)

    for i, h in enumerate(HEADERS, 1):
        c = ws.cell(row=4, column=i, value=h)
        c.font = _f(True, "FFFFFF", 10)
        c.fill = _fill("1F2937")
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    ws.row_dimensions[4].height = 30

    n_embedded = n_formula = 0
    for n, r in enumerate(active):
        x = first + n
        ws.row_dimensions[x].height = 76
        fam_fill, fam_txt = cc.FAMILY_STYLE.get(r["family"], ("666666", "FFFFFF", "", ""))[:2]
        body_lab, bf, bt = BODY_STYLE.get(r["body"], BODY_STYLE["unk"])
        tr_lab, tf, tt = TRANS_STYLE.get(r["trans"], TRANS_STYLE["u"])
        read = bool(r.get("flags_read"))
        v = {
            "Car": r["name"], "Trim": r.get("trim", ""), "Year": int(r["year"]) if r["year"] else None,
            "Body": body_lab, "Gearbox": tr_lab, "Price (CAD)": int(r["price"]),
            "Km": int(r["km"]) if r["km"] else None, "Location": r["place"],
            "Red flags": (r.get("red_flags") or "") if read else NOT_READ,
            "Good signs": (r.get("green_flags") or "") if read else NOT_READ,
            "Ad detail": r["note"], "Prev price": int(r["prev_price"]) if r["prev_price"] else None,
            "First seen": cc.d(r["first_seen"]), "Last seen": cc.d(r["last_seen"]), "Verified": cc.d(r["verified"]),
            "Source": SRC_LABEL.get(r["source"], r["source"]), "Link": "Open ad \u2197",
            "Family key": r["family"], "URL": r["url"],
        }
        X = lambda h: f"{L[h]}{x}"
        mrow = f"MATCH({X('Family key')},Summary!$J${m0}:$J${m1},0)"
        v["Fair price"] = (f"=IFERROR(ROUND(EXP(INDEX(Summary!$K${m0}:$K${m1},{mrow})"
                           f"+INDEX(Summary!$L${m0}:$L${m1},{mrow})*{X('Km')}/10000"
                           f"+INDEX(Summary!$M${m0}:$M${m1},{mrow})*({X('Year')}-2000)"
                           f"+{CONV}*ISNUMBER(SEARCH(\"Convertible\",{X('Body')}))),-2),\"\")")
        v["vs fair"] = f'=IF({X("Fair price")}="","",1-{X("Price (CAD)")}/{X("Fair price")})'
        v["Score"] = (f"=ROUND(MAX(0,MIN(10,{BASE}+IF({X('vs fair')}=\"\",0,{X('vs fair')}/{PPP}"
                      f"*INDEX(Summary!$O${m0}:$O${m1},{mrow}))"
                      f"+IFERROR(INDEX({GB_P},MATCH({X('Gearbox')},{GB_N},0)),0)"
                      f"+SUMPRODUCT(ISNUMBER(SEARCH({RED_N},{X('Red flags')}))*{RED_P})"
                      f"+MIN({CAP},SUMPRODUCT(ISNUMBER(SEARCH({GRN_N},{X('Good signs')}))*{GRN_P})))),1)")
        v["Price change"] = f'=IF({X("Prev price")}="","",{X("Price (CAD)")}-{X("Prev price")})'
        v["New?"] = f'=IF(AND({X("First seen")}>$D$2,{X("First seen")}>=$B$2-2),"NEW","")'
        v["Rank key"] = f"={X('Score')}+(100000-ROW())/1000000"
        pic = cc.local_photo(r)
        if pic and cc.PILImage is not None:
            try:
                embed_photo(ws, pic, x)
                n_embedded += 1
            except Exception:
                pic = None
        if not pic:
            pf = cc.photo_formula(r)
            if pf:
                v["Photo"] = pf
                n_formula += 1
        for h, val in v.items():
            c = ws.cell(row=x, column=COL[h], value=val)
            c.font = _f()
            c.alignment = Alignment(vertical="center", horizontal="center",
                                    wrap_text=h in ("Location", "Ad detail", "Red flags", "Good signs", "Trim"))
        for col in range(1, len(HEADERS) + 1):
            ws.cell(row=x, column=col).border = Border(bottom=thin)
        c = ws.cell(row=x, column=COL["Car"])
        c.fill, c.font = _fill(fam_fill), _f(True, fam_txt, 11)
        c = ws.cell(row=x, column=COL["Trim"])
        c.font = _f(size=9, color="333333")
        c = ws.cell(row=x, column=COL["Body"])
        c.fill, c.font = _fill(bf), _f(True, bt, 9)
        c = ws.cell(row=x, column=COL["Gearbox"])
        c.fill, c.font = _fill(tf), _f(True, tt, 9)
        ws.cell(row=x, column=COL["Year"]).font = _f(True)
        c = ws.cell(row=x, column=COL["Score"])
        c.number_format, c.font = "0.0", _f(True, size=13)
        c = ws.cell(row=x, column=COL["Price (CAD)"])
        c.number_format, c.font = "$#,##0", _f(True, size=11)
        ws.cell(row=x, column=COL["Fair price"]).number_format = "$#,##0"
        ws.cell(row=x, column=COL["Fair price"]).font = _f(color="555555")
        c = ws.cell(row=x, column=COL["vs fair"])
        c.number_format, c.font = '+0%" under";-0%" over";"at fair"', _f(True)
        c = ws.cell(row=x, column=COL["Km"])
        c.number_format, c.alignment = "#,##0", Alignment(vertical="center", horizontal="right")
        for h, colr, fill in (("Red flags", "9C0006", "FFE1E1"), ("Good signs", "0B5E2A", "E3F4E8")):
            c = ws.cell(row=x, column=COL[h])
            if c.value == NOT_READ:
                c.font = _f(italic=True, color="999999", size=8)
            elif c.value:
                c.font, c.fill = _f(True, colr, 9), _fill(fill)
        ws.cell(row=x, column=COL["Prev price"]).number_format = "$#,##0"
        ws.cell(row=x, column=COL["Price change"]).number_format = '\u25B2 $#,##0;\u25BC $#,##0;"-"'
        for h in ("First seen", "Last seen", "Verified"):
            ws.cell(row=x, column=COL[h]).number_format = "yyyy-mm-dd"
        c = ws.cell(row=x, column=COL["Ad detail"])
        c.font, c.alignment = _f(color="666666", size=9), Alignment(vertical="center", wrap_text=True)
        ws.cell(row=x, column=COL["New?"]).font = _f(True, "0B7A3E")
        c = ws.cell(row=x, column=COL["Link"])
        c.hyperlink, c.font = r["url"], _f(color="0563C1", underline="single")

    ws.conditional_formatting.add(rng("Year"), ColorScaleRule(start_type="min", start_color="F2F2F2",
                                                              end_type="max", end_color="A6A6A6"))
    ws.conditional_formatting.add(rng("Km"), DataBarRule(start_type="num", start_value=0, end_type="num",
                                                         end_value=250000, color="E8A33D", showValue=True))
    ws.conditional_formatting.add(rng("Score"), ColorScaleRule(start_type="num", start_value=0, start_color="F8696B",
                                                               mid_type="num", mid_value=5, mid_color="FFEB84",
                                                               end_type="num", end_value=10, end_color="63BE7B"))
    bounds = [("lessThan", ["15000"]), ("between", ["15000", "24999"]), ("between", ["25000", "34999"]),
              ("between", ["35000", "49999"]), ("greaterThanOrEqual", ["50000"])]
    for (op, fm), (_, fill, txt) in zip(bounds, TIERS):
        ws.conditional_formatting.add(rng("Price (CAD)"), CellIsRule(operator=op, formula=fm, fill=_fill(fill),
                                                                     font=Font(name=FONT, bold=True, color=txt, size=11)))
    GREEN_F, RED_F = Font(name=FONT, bold=True, color="0B7A3E"), Font(name=FONT, bold=True, color="C00000")
    for h, sign in (("vs fair", 1), ("Price change", -1)):
        c0 = f"{L[h]}{first}"
        ws.conditional_formatting.add(rng(h), FormulaRule(formula=[f"AND(ISNUMBER({c0}),{c0}*{sign}>0)"], font=GREEN_F))
        ws.conditional_formatting.add(rng(h), FormulaRule(formula=[f"AND(ISNUMBER({c0}),{c0}*{sign}<0)"], font=RED_F))
    ws.conditional_formatting.add(rng("Verified"), FormulaRule(formula=[f"${L['Verified']}{first}<$B$2-3"],
                                                               font=Font(name=FONT, color="C00000", italic=True)))
    widths = {"Photo": 18.5, "Car": 12, "Trim": 12, "Score": 10.5, "Year": 7, "Body": 14, "Gearbox": 14,
              "Price (CAD)": 12, "Fair price": 11, "vs fair": 11, "Km": 15, "Location": 18, "Red flags": 17,
              "Good signs": 19, "Ad detail": 34, "Prev price": 10, "Price change": 11, "First seen": 11,
              "New?": 6, "Last seen": 11, "Verified": 11, "Source": 11, "Link": 10, "Family key": 10,
              "Rank key": 10, "URL": 30}
    for h, w in widths.items():
        ws.column_dimensions[L[h]].width = w
    for h in ("Family key", "Rank key", "URL"):
        ws.column_dimensions[L[h]].hidden = True
    ws.freeze_panes = "C5"
    ws.page_setup.orientation = "landscape"
    ws.page_setup.fitToWidth, ws.page_setup.fitToHeight = 1, 0
    ws.print_title_rows = "4:4"
    if active:
        ws.auto_filter.ref = f"A4:{get_column_letter(len(HEADERS))}{last}"

    # chart data on a hidden sheet: one km/price column pair per family (values, rewritten every run)
    cd = wb.create_sheet("ChartData")
    pts = {f: [(int(r["km"]), int(r["price"])) for r in active if r["family"] == f and r["km"]] for f in fams}
    for i, f in enumerate(fams):
        cd.cell(row=1, column=2 * i + 1, value=f"{cc.FAMILY_STYLE[f][2]} km")
        cd.cell(row=1, column=2 * i + 2, value=cc.FAMILY_STYLE[f][2])
        for n, (km, pr) in enumerate(pts[f]):
            cd.cell(row=2 + n, column=2 * i + 1, value=km)
            cd.cell(row=2 + n, column=2 * i + 2, value=pr)
    cd.sheet_state = "hidden"
    if active:
        ch = ScatterChart()
        prices = sorted(int(r["price"]) for r in active)
        cap = 120000
        above = sum(1 for p in prices if p > cap)
        if above > 3:
            cap, above = int(prices[-1] * 1.05), 0
        ch.title = "Price vs km" + (f" ({above} car{'s' if above > 1 else ''} above ${cap // 1000}k not shown)" if above else "")
        ch.style = 13
        ch.x_axis.title = "Km"
        ch.y_axis.title = "Price (CAD)"
        ch.y_axis.scaling.min = 0
        ch.y_axis.scaling.max = cap
        ch.y_axis.majorUnit = 20000 if cap <= 160000 else 50000
        ch.x_axis.scaling.min = 0
        ch.y_axis.number_format = "$#,##0"
        ch.x_axis.number_format = "#,##0"
        for i, f in enumerate(fams):
            xs = Reference(cd, min_col=2 * i + 1, min_row=2, max_row=1 + max(1, len(pts[f])))
            ys = Reference(cd, min_col=2 * i + 2, min_row=1, max_row=1 + max(1, len(pts[f])))
            s = Series(ys, xs, title_from_data=True)
            s.marker.symbol = "circle"
            s.marker.size = 7
            s.marker.graphicalProperties.solidFill = cc.FAMILY_STYLE[f][0]
            s.marker.graphicalProperties.line.solidFill = cc.FAMILY_STYLE[f][0]
            s.graphicalProperties.line.noFill = True
            ch.series.append(s)
        ch.roundedCorners = False
        ch.legend.position = "r"
        ch.legend.overlay = False
        ch.title.overlay = False
        ch.x_axis.title.overlay = False
        ch.y_axis.title.overlay = False
        ch.x_axis.delete = False
        ch.y_axis.delete = False
        ch.width, ch.height = 19, 11
        sm.add_chart(ch, f"J{T0}")

    # last run
    lr = LR
    sm.cell(row=lr, column=1, value="Last run").font = _f(True, "1F2937", 12)
    lines = [f"Workbook built {dt.datetime.now():%Y-%m-%d %H:%M}"]
    if run_info:
        lines += run_info
    lines.append(f"Photos: {n_embedded} embedded, {n_formula} as IMAGE() formulas (need internet + Microsoft 365)")
    for i, txt in enumerate(lines):
        c = sm.cell(row=lr + 1 + i, column=1, value=txt)
        c.font = _f(size=9)

    # ================= Legend =================
    lg = wb.create_sheet("Legend")
    lg.sheet_view.showGridLines = False
    lg.column_dimensions["A"].width = 24
    lg.column_dimensions["B"].width = 90
    r = 1
    lg.cell(row=r, column=1, value="How to read the Cars tab").font = _f(True, "1F2937", 14)
    r += 2

    def head(txt):
        nonlocal r
        lg.cell(row=r, column=1, value=txt).font = _f(True, "1F2937", 11)
        r += 1

    def swatch(label, fill, txt, note):
        nonlocal r
        c = lg.cell(row=r, column=1, value=label)
        if fill:
            c.fill = _fill(fill)
        c.font = _f(True, txt, 10)
        c.alignment = Alignment(horizontal="center")
        lg.cell(row=r, column=2, value=note).font = _f(size=10)
        lg.cell(row=r, column=2).alignment = Alignment(wrap_text=True, vertical="center")
        r += 1

    head("Score (0-10)")
    swatch("8.0", "63BE7B", "000000", "Priced well under the fair price for that model, km and year, with no red flags")
    swatch("5.0", "FFEB84", "000000", "About the fair price, nothing special either way")
    swatch("2.0", "F8696B", "000000", "Over-priced and/or red flags (rebuilt title, needs work, gearbox doubt)")
    swatch("Fair price", "", "555555", "What the model expects for that car (family, km, year, convertible or not). "
           "Estimated from these listings only, so it is a guide to compare cars, not a valuation")
    swatch("vs fair", "", "0B7A3E", "+12% under = listed 12% below the fair price; -8% over = 8% above")
    swatch("Confidence", "", "555555", "How much the price part of the score counts: n/(n+5) for a family of n cars "
           "(3 cars = 38%, 26 cars = 84%). Few cars = rough fair price, so it moves the score less")
    swatch("How it is fitted", "", "555555", "ln(price) = family level + km slope + year slope + convertible effect. "
           "Slopes are shared across families (own slopes for families with 12+ cars); the family level is the "
           "median, so one collector-grade car does not drag the rest. Rebuilt/salvage titles are left out")
    r += 1
    head("Flags (read from the ad text)")
    swatch("Red flags", "FFE1E1", "9C0006", "Rebuilt / salvage title, accident mentioned, sold as-is (not safetied), needs work, modified")
    swatch("Good signs", "E3F4E8", "0B5E2A", "Rod bearings, subframe, VANOS/timing or clutch done, service records, no accidents stated, one owner, winter stored")
    swatch(NOT_READ, "", "999999", "The ad text has not been read yet; the next daily run fills it in. Counts as no flags in the score")
    swatch("(blank)", "", "000000", "Ad was read and none of the phrases were found. Flags only catch what the seller wrote - always ask")
    r += 1
    head("Car (generation + model, one colour per family)")
    for fam, (fill, txt, short, desc) in cc.FAMILY_STYLE.items():
        swatch(short, fill, txt, desc)
    r += 1
    head("Body")
    for k in ("sedan", "coupe", "conv", "wagon", "hatch"):
        lab, fill, txt = BODY_STYLE[k]
        swatch(lab, fill, txt, "")
    r += 1
    head("Gearbox")
    swatch(TRANS_STYLE["m"][0], TRANS_STYLE["m"][1], TRANS_STYLE["m"][2], "Manual confirmed by the listing's data and its text")
    swatch(TRANS_STYLE["c"][0], TRANS_STYLE["c"][1], TRANS_STYLE["c"][2],
           "The data field and the seller's text disagree (SMG/auto vs manual). Ask the seller before you drive out")
    swatch(TRANS_STYLE["u"][0], TRANS_STYLE["u"][1], TRANS_STYLE["u"][2],
           "Field says manual but the text never confirms it (common on E46/E60/E9X M cars that also came with SMG/DCT)")
    r += 1
    head("Price tiers (colour of the price cell)")
    for lab, fill, txt in TIERS:
        swatch(lab, fill, txt, "")
    r += 1
    head("Other cues")
    for k, v in (("Year", "Grey ramp: lighter = older, darker = newer"),
                 ("Km", "Orange bar: full width = 250,000 km"),
                 ("Price change", "Green \u25BC = price dropped since the previous check, red \u25B2 = went up"),
                 ("New?", "NEW = first seen in the last 3 days (not shown for the baseline day)"),
                 ("Verified", "Last day the ad's own page was opened and matched. Red italics = older than 3 days"),
                 ("Photo", "Embedded picture once the daily script has downloaded it; before that an IMAGE() formula "
                           "(Microsoft 365, needs internet)")):
        lg.cell(row=r, column=1, value=k).font = _f(True)
        lg.cell(row=r, column=2, value=v).font = _f()
        r += 1

    # ================= Gone =================
    gs = wb.create_sheet("Gone")
    gs.sheet_view.showGridLines = False
    gh = ["Car", "Year", "Last price", "Km", "Location", "First seen", "Last seen", "Days listed", "Link"]
    for i, h in enumerate(gh, 1):
        c = gs.cell(row=1, column=i, value=h)
        c.font, c.fill = _f(True, "FFFFFF"), _fill("1F2937")
        c.alignment = Alignment(horizontal="center")
    for n, rr in enumerate(gone):
        x = 2 + n
        vals = [rr["name"], int(rr["year"]) if rr["year"] else None, int(rr["price"]) if rr["price"] else None,
                int(rr["km"]) if rr["km"] else None, rr["place"], cc.d(rr["first_seen"]), cc.d(rr["last_seen"]),
                f"=G{x}-F{x}+1", "Open ad \u2197"]
        for i, val in enumerate(vals, 1):
            gs.cell(row=x, column=i, value=val).font = _f()
        gs.cell(row=x, column=3).number_format = "$#,##0"
        gs.cell(row=x, column=4).number_format = "#,##0"
        gs.cell(row=x, column=6).number_format = gs.cell(row=x, column=7).number_format = "yyyy-mm-dd"
        gs.cell(row=x, column=9).hyperlink = rr["url"]
        gs.cell(row=x, column=9).font = _f(color="0563C1", underline="single")
    if not gone:
        gs.cell(row=3, column=1, value="Nothing yet. Listings the daily run finds sold or removed are moved here.").font = _f(italic=True, color="666666")
    for i, w in enumerate([14, 7, 11, 10, 22, 11, 11, 11, 10], 1):
        gs.column_dimensions[get_column_letter(i)].width = w

    # ================= README =================
    rd = wb.create_sheet("README")
    rd.sheet_view.showGridLines = False
    rd.column_dimensions["A"].width = 110
    lines = [
        ("How this workbook stays up to date", True),
        ("Click 'Update now' at the top of the Cars tab. It runs car_collector.py in the background (5-15 min, a minimised window shows progress) and reloads the tabs when it finishes. You can keep working meanwhile.", False),
        ("'Test sites' opens a window that shows what the script can read from each site (the old --selftest).", False),
        ("If a scheduled daily run has produced newer data, CarWatch.xlsm loads it automatically when you open it.", False),
        ("The script writes cars_data.xlsx and a dated CSV snapshot (car_listings_YYYYMMDD.csv) in the same folder; CarWatch.xlsm copies the tabs from cars_data.xlsx.", False),
        ("Missing Python packages (requests, openpyxl, pillow) are installed automatically on the first run.", False),
        ("Photos: downloaded into the photos folder and embedded, so they show in any Excel or phone preview. Cars without a downloaded photo use IMAGE() (Microsoft 365 + internet).", False),
        ("", False),
        ("Optional: daily run without opening Excel (Command Prompt)", True),
        ("schtasks /Create /SC DAILY /ST 07:30 /TN CarWatch /TR \"python C:\\CarWatch\\car_collector.py\"", False),
        ("", False),
        ("Rules the daily run follows", True),
        ("Searches Autotrader, Kijiji and CarPages (list at the top of the script). A listing is added only if its own page opened and showed a matching car with a manual (or conflicting) gearbox.", False),
        ("Ads it rejects (automatic, other models) are remembered so the daily budget goes to ads it has not seen.", False),
        ("A listing is marked gone only on a clear signal (404/410, redirect to another listing, different odometer, 'no longer available'). A page it cannot read is kept as it was.", False),
        ("If more than about a third of the checks look gone at once, nothing is marked gone (likely a block page or a site change).", False),
        ("Flags and trim are re-read from each ad every day. The score settings live in SCORE at the top of the script.", False),
        ("", False),
        ("Known limits", True),
        ("The live-page parsing has not been tested against autotrader.ca, Kijiji or CarPages from where this was built. Run --selftest first; the Summary tab's 'Last run' lists how many ads each search returned.", False),
        ("Flags come from the seller's own words, so a missing red flag is not a clean history. Get a Carfax and an inspection.", False),
        ("The fair price is a statistical estimate from these listings, not an appraisal; families with fewer than 5 cars are rough.", False),
        ("Check each site's terms of use before automating requests. The script waits 2 seconds between page requests.", False),
        ("Prices are as listed (before tax). Km and CAD throughout.", False),
    ]
    for i, (txt, bold) in enumerate(lines, 1):
        c = rd.cell(row=i, column=1, value=txt)
        c.font = _f(bold, "1F2937" if bold else "000000", 12 if bold else 10)
        c.alignment = Alignment(wrap_text=True, vertical="top")

    wb.save(path)
    return len(active), len(gone), n_embedded, n_formula


def write_workbook(rows, today, run_info=None):
    path = os.path.join(cc.DATA_DIR, cc.XLSX_NAME)
    try:
        return path, build_xlsx(rows, path, today, run_info)
    except PermissionError:
        alt = os.path.join(cc.DATA_DIR, f"cars_data_{today:%Y%m%d}.xlsx")
        print(f"!! {cc.XLSX_NAME} is open in Excel - wrote {os.path.basename(alt)} instead")
        return alt, build_xlsx(rows, alt, today, run_info)


__all__ = ["BODY_STYLE", "COL", "FONT", "HEADERS", "L", "NOT_READ", "PX", "SRC_LABEL", "TIERS", "TRANS_STYLE", "_f", "_fill", "build_xlsx", "embed_photo", "write_workbook"]
