"""Build docs/Shared helpers for the English Project 2 decks (calm palette, clickable).  Charts are drawn with native shapes (not chart objects) so they look the
same in PowerPoint, Keynote and Google Slides.   python docs/build_pptx_p2_en.py"""
import pathlib, sys
from PIL import Image as PILImage, ImageFont

D = pathlib.Path(__file__).parent
sys.path.insert(0, str(D))
import json
class K:  # constants shared with the report
    TITLE = 'KCMAS Project 2: AI di setiap agen'; NAMA = 'Aditya Wahyu Wijanarko'
from lxml import etree
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.dml import MSO_LINE_DASH_STYLE
from pptx.enum.shapes import MSO_SHAPE, MSO_CONNECTOR
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.util import Inches, Pt

# ------------------------------------------------------------------ palette
NAVY, INK, SLATE, MIST, PAPER, WHT = "#0B1F3A", "#1E293B", "#64748B", "#E2E8F0", "#F8FAFC", "#FFFFFF"
C = dict(blue="#2563EB", teal="#0D9488", orange="#EA580C", green="#059669", rose="#E11D48", violet="#7C3AED", sky="#0284C7", amber="#D97706", pink="#DB2777", gray="#475569")
TINT = dict(blue="#DBEAFE", teal="#CCFBF1", orange="#FFEDD5", green="#D1FAE5", rose="#FFE4E6", violet="#EDE9FE", sky="#E0F2FE", amber="#FEF3C7", pink="#FCE7F3", gray="#E2E8F0")
ARM = {"manual": "#94A3B8", "single": "#F59E0B", "b2": "#8B5CF6", "mas": "#10B981"}
ARM_NAME = {"manual": "Manual", "single": "Agen tunggal", "b2": "B2 (tanpa manusia)", "mas": "MAS (persetujuan)"}
SHORT = {"manual": "Manual", "single": "Tunggal", "b2": "B2", "mas": "MAS"}

FD = pathlib.Path("/usr/share/fonts/truetype/liberation")
_fonts = {}
def font(px, bold=False):
    k = (round(px * 4), bold)
    if k not in _fonts:
        _fonts[k] = ImageFont.truetype(str(FD / ("LiberationSans-Bold.ttf" if bold else "LiberationSans-Regular.ttf")), max(1, int(round(px * 4))))
    return _fonts[k]
def text_w(t, pt, bold=False): return font(pt, bold).getlength(t) / 4.0
def wrap_lines(t, pt, width_pt, bold=False):
    lines = 0
    for para in str(t).split("\n"):
        cur, n = "", 1
        for w in para.split(" "):
            trial = (cur + " " + w).strip()
            if text_w(trial, pt, bold) <= width_pt or not cur: cur = trial
            else: n += 1; cur = w
        lines += n
    return lines
rgb = lambda h: RGBColor.from_string(h.lstrip("#"))

prs = Presentation(); prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5)
BLANK = prs.slide_layouts[6]
SW, SH, M = 13.333, 7.5, 0.3
SLIDES, KEY = [], {}
LINKS = []                    # (shape, key) wired after all slides exist


def fit_pt(paras, w_in, h_in, max_pt, min_pt, bold=False, space=3, lead=1.2):
    pt = max_pt
    while pt > min_pt:
        tot = sum(wrap_lines(t, pt, (w_in - 0.2) * 72, bold) * pt * lead + space for t in paras)
        if tot <= (h_in - 0.08) * 72: break
        pt -= 0.5
    return pt


def text(sl, x, y, w, h, paras, max_pt=16, min_pt=8, bold=False, color=INK, align=None, anchor=None, bullets=False, space=3):
    paras = [paras] if isinstance(paras, str) else list(paras)
    shown = [("• " + p) if bullets else p for p in paras]
    pt = fit_pt(shown, w, h, max_pt, min_pt, bold, space)
    tb = sl.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h)); tf = tb.text_frame; tf.word_wrap = True
    tf.margin_left = tf.margin_right = Inches(0.1); tf.margin_top = tf.margin_bottom = Inches(0.03)
    if anchor == "mid": tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    elif anchor == "bot": tf.vertical_anchor = MSO_ANCHOR.BOTTOM
    for i, t in enumerate(shown):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.text = t; p.font.size = Pt(pt); p.font.bold = bold; p.font.color.rgb = rgb(color); p.font.name = "Arial"; p.space_after = Pt(space)
        if align: p.alignment = align
    return tb


def box(sl, x, y, w, h, fill=WHT, line=None, lw=1.0, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.08, dash=False):
    s = sl.shapes.add_shape(shape, Inches(x), Inches(y), Inches(w), Inches(h))
    s.fill.solid(); s.fill.fore_color.rgb = rgb(fill)
    if line: s.line.color.rgb = rgb(line); s.line.width = Pt(lw)
    else: s.line.fill.background()
    if dash: s.line.dash_style = MSO_LINE_DASH_STYLE.DASH
    if shape == MSO_SHAPE.ROUNDED_RECTANGLE: s.adjustments[0] = radius
    s.shadow.inherit = False
    return s


def card(sl, x, y, w, h, title, body="", color="blue", solid=False, tmax=15, bmax=12, link=None, tint=True):
    """Coloured card: a thick colour band on top, tinted body."""
    s = box(sl, x, y, w, h, C[color] if solid else (TINT[color] if tint else WHT), C[color], 1.25)
    fg = WHT if solid else INK
    pt = tmax
    while pt > 9 and wrap_lines(title, pt, (w - 0.22) * 72, True) > 2: pt -= 0.5
    th = min(wrap_lines(title, pt, (w - 0.22) * 72, True) * pt * 1.2 / 72 + 0.14, h * 0.62) if body else h
    text(sl, x, y + (0.02 if body else 0.0), w, th if body else h, title, pt, 8, True, WHT if solid else C[color], None, None if body else "mid")
    if body: text(sl, x, y + th, w, h - th - 0.02, body, bmax, 7.5, False, fg)
    if link: LINKS.append((s, link))
    return s


def arrow(sl, x1, y1, x2, y2, lw=2.0, color=SLATE, dash=False):
    c = sl.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Inches(x1), Inches(y1), Inches(x2), Inches(y2))
    c.line.color.rgb = rgb(color); c.line.width = Pt(lw)
    if dash: c.line.dash_style = MSO_LINE_DASH_STYLE.DASH
    ln = c.line._get_or_add_ln()
    tail = etree.SubElement(ln, "{http://schemas.openxmlformats.org/drawingml/2006/main}tailEnd"); tail.set("type", "triangle")
    return c


def line_seg(sl, x1, y1, x2, y2, color=MIST, lw=1.0, dash=False):
    c = sl.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Inches(x1), Inches(y1), Inches(x2), Inches(y2))
    c.line.color.rgb = rgb(color); c.line.width = Pt(lw)
    if dash: c.line.dash_style = MSO_LINE_DASH_STYLE.DASH
    return c


def new_slide(title, key, color, sub=None, tabs=None, active=None):
    sl = prs.slides.add_slide(BLANK); SLIDES.append((sl, key, color)); KEY[key] = sl
    box(sl, 0, 0, SW, SH, PAPER, None, shape=MSO_SHAPE.RECTANGLE)
    box(sl, 0, 0, SW, 0.8, NAVY, None, shape=MSO_SHAPE.RECTANGLE)
    box(sl, 0, 0.8, SW, 0.07, C[color], None, shape=MSO_SHAPE.RECTANGLE)
    TW = (5.4 if len(tabs) > 4 else 4.4) if tabs else 0
    text(sl, M, 0.05, (SW - 2 * M - TW - 0.1) if tabs else 9.8, 0.72, title, 25, 14, True, WHT, anchor="mid")
    if sub and not tabs: text(sl, 9.6, 0.05, 3.45, 0.72, sub, 12, 8, False, "#CBD5E1", PP_ALIGN.RIGHT, "mid")
    if tabs:                                                    # clickable tab bar in the header
        tw = TW / len(tabs)
        for i, (lab, k) in enumerate(tabs):
            x = SW - M - TW + i * tw
            on = (k == active)
            b = box(sl, x + 0.03, 0.2, tw - 0.06, 0.42, C[color] if on else "#1E3A5F", None, radius=0.35)
            text(sl, x, 0.2, tw, 0.42, lab, 11, 7, True, WHT, PP_ALIGN.CENTER, "mid")
            if not on: LINKS.append((b, k))
    return sl


def nav(sl, idx, color):
    y, h = 7.17, 0.27
    b = box(sl, 0.3, y, 1.0, h, C[color], None, radius=0.4); text(sl, 0.3, y, 1.0, h, "Agenda", 10, 8, True, WHT, PP_ALIGN.CENTER, "mid"); LINKS.append((b, "agenda"))
    if idx > 0:
        b = box(sl, 1.4, y, 0.5, h, MIST, None, radius=0.4); text(sl, 1.4, y, 0.5, h, "<", 11, 8, True, INK, PP_ALIGN.CENTER, "mid"); LINKS.append((b, SLIDES[idx - 1][1]))
    if idx + 1 < len(SLIDES):
        b = box(sl, 1.98, y, 0.5, h, MIST, None, radius=0.4); text(sl, 1.98, y, 0.5, h, ">", 11, 8, True, INK, PP_ALIGN.CENTER, "mid"); LINKS.append((b, SLIDES[idx + 1][1]))
    text(sl, 2.7, y, 8.5, h, f"{K.TITLE}  |  {K.NAMA}", 9, 7, False, SLATE, anchor="mid")
    text(sl, 12.0, y, 1.0, h, str(idx + 1), 10, 8, True, SLATE, PP_ALIGN.RIGHT, "mid")


# ------------------------------------------------------------------ charts drawn with shapes
def panel(sl, x, y, w, h, title=None, sub=None, color="blue"):
    box(sl, x, y, w, h, WHT, MIST, 1.0)
    if title: text(sl, x + 0.05, y + 0.04, w - 0.1, 0.36, title, 14, 9, True, INK)
    if sub: text(sl, x + 0.05, y + 0.38, w - 0.1, 0.3, sub, 10.5, 7.5, False, SLATE)


def bars_v(sl, x, y, w, h, title, sub, cats, vals, colors, fmt, vmax=None, color="green", hi=None):
    """Vertical bars; `hi` highlights the best bar's label."""
    panel(sl, x, y, w, h, title, sub, color)
    top, bot = y + 0.78, y + h - 0.45; vmax = vmax or max(vals) * 1.18
    n = len(vals); bw = (w - 0.4) / n * 0.62; gap = (w - 0.4) / n
    line_seg(sl, x + 0.2, bot, x + w - 0.2, bot, SLATE, 1.25)
    for i, (c_, v, col) in enumerate(zip(cats, vals, colors)):
        bh = max(0.02, (bot - top) * v / vmax); bx = x + 0.2 + i * gap + (gap - bw) / 2
        box(sl, bx, bot - bh, bw, bh, col, None, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.1)
        text(sl, bx - 0.25, bot - bh - 0.36, bw + 0.5, 0.34, fmt(v), 14, 9, True, INK, PP_ALIGN.CENTER, "bot")
        text(sl, bx - 0.25, bot + 0.03, bw + 0.5, 0.34, c_, 11.5, 8, True, SLATE, PP_ALIGN.CENTER)


def bars_h(sl, x, y, w, h, title, sub, rows, vmin, vmax, fmt, label_w=3.0, color="blue", row_h=None):
    """Horizontal bars with a zero axis; rows = [(label, value, colour)] (negative values extend to the left)."""
    panel(sl, x, y, w, h, title, sub, color)
    top = y + 0.78; avail = h - 0.9; rh = row_h or avail / len(rows)
    ax0 = x + label_w + 0.2; aw = w - label_w - 0.5
    zero = ax0 + aw * (0 - vmin) / (vmax - vmin)
    line_seg(sl, zero, top - 0.05, zero, top + rh * len(rows), SLATE, 1.25)
    for i, (lab, v, col) in enumerate(rows):
        yy = top + i * rh
        text(sl, x + 0.05, yy, label_w, rh, lab, 11.5, 8, False, INK, PP_ALIGN.RIGHT, "mid")
        x0 = zero + aw * min(0, v) / (vmax - vmin); bw = max(0.03, aw * abs(v) / (vmax - vmin))
        box(sl, x0, yy + rh * 0.17, bw, rh * 0.66, col, None, radius=0.15)
        tx = (x0 - 1.05) if v < 0 else (x0 + bw + 0.02)
        text(sl, tx, yy, 1.03, rh, fmt(v), 11.5, 8, True, INK, PP_ALIGN.RIGHT if v < 0 else PP_ALIGN.LEFT, "mid")


def lines_chart(sl, x, y, w, h, title, sub, cats, series, ymin, ymax, yfmt, color="green", ticks=4, xlabel=None):
    """Line chart from freeform polylines. series = [(name, values, colour, dashed)]."""
    panel(sl, x, y, w, h, title, sub, color)
    px, py, pw, ph = x + 0.85, y + 0.95, w - 1.15, h - 1.75
    for i in range(ticks + 1):
        v = ymin + (ymax - ymin) * i / ticks; yy = py + ph - ph * i / ticks
        line_seg(sl, px, yy, px + pw, yy, MIST, 0.75)
        text(sl, x + 0.02, yy - 0.15, 0.8, 0.3, yfmt(v), 10, 7, False, SLATE, PP_ALIGN.RIGHT, "mid")
    n = len(cats); xs = [px + pw * (0.5 + i) / n for i in range(n)]
    for i, c_ in enumerate(cats): text(sl, xs[i] - 0.5, py + ph + 0.04, 1.0, 0.3, c_, 11, 8, True, SLATE, PP_ALIGN.CENTER)
    if xlabel: text(sl, x, py + ph + 0.34, w, 0.28, xlabel, 10, 7, False, SLATE, PP_ALIGN.CENTER)
    for name, vals, col, dashed in series:
        pts = [(xs[i], py + ph - ph * (v - ymin) / (ymax - ymin)) for i, v in enumerate(vals)]
        fb = sl.shapes.build_freeform(Inches(pts[0][0]), Inches(pts[0][1]), scale=1.0)
        fb.add_line_segments([(Inches(a), Inches(b)) for a, b in pts[1:]], close=False)
        shp = fb.convert_to_shape(); shp.fill.background(); shp.line.color.rgb = rgb(col); shp.line.width = Pt(3.2)
        if dashed: shp.line.dash_style = MSO_LINE_DASH_STYLE.DASH
        shp.shadow.inherit = False
        for a, b in pts:
            o = sl.shapes.add_shape(MSO_SHAPE.OVAL, Inches(a - 0.07), Inches(b - 0.07), Inches(0.14), Inches(0.14)); o.fill.solid(); o.fill.fore_color.rgb = rgb(WHT); o.line.color.rgb = rgb(col); o.line.width = Pt(2.2); o.shadow.inherit = False
    lx = x + 0.9
    for name, vals, col, dashed in series:                      # legend under the title
        line_seg(sl, lx, y + h - 0.2, lx + 0.4, y + h - 0.2, col, 3, dashed); text(sl, lx + 0.42, y + h - 0.36, 2.2, 0.3, name, 10.5, 7, False, INK, None, "mid"); lx += 0.5 + text_w(name, 10.5) / 72 + 0.25


def pic(sl, path, x, y, w, h, frame=True, color="blue"):
    iw, ih = PILImage.open(path).size
    sc = min(w / iw, h / ih); pw, ph = iw * sc, ih * sc
    if frame: box(sl, x, y, w, h, WHT, C[color], 1.5, shape=MSO_SHAPE.RECTANGLE)
    sl.shapes.add_picture(str(path), Inches(x + (w - pw) / 2), Inches(y + (h - ph) / 2), width=Inches(pw), height=Inches(ph))


def crop(src, name, x0, y0, x1, y1):
    out = D / "webapp_screens" / "_crops"; out.mkdir(exist_ok=True)
    im = PILImage.open(D / "webapp_screens" / src); x1 = min(x1, im.width); y1 = min(y1, im.height)
    p = out / name; im.crop((x0, y0, x1, y1)).save(p); return p


def table(sl, rows, x, y, widths, row_h, size=11, hdr="blue", fills=None, bold_first=True, center_from=1):
    shp = sl.shapes.add_table(len(rows), len(rows[0]), Inches(x), Inches(y), Inches(sum(widths)), Inches(row_h * len(rows)))
    t = shp.table; tblPr = shp._element.graphic.graphicData.tbl.tblPr; tblPr.set("firstRow", "0"); tblPr.set("bandRow", "0")
    for j, w_ in enumerate(widths): t.columns[j].width = Inches(w_)
    for i, r in enumerate(rows):
        t.rows[i].height = Inches(row_h)
        for j, v in enumerate(r):
            c = t.cell(i, j); c.text = str(v); c.vertical_anchor = MSO_ANCHOR.MIDDLE
            c.margin_left = c.margin_right = Inches(0.07); c.margin_top = c.margin_bottom = Inches(0.02)
            for p in c.text_frame.paragraphs:
                p.font.size = Pt(size); p.font.name = "Arial"; p.font.bold = (i == 0) or (bold_first and j == 0)
                p.font.color.rgb = rgb(WHT if i == 0 else INK)
                if j >= center_from: p.alignment = PP_ALIGN.CENTER
            c.fill.solid(); c.fill.fore_color.rgb = rgb(C[hdr] if i == 0 else ((fills or {}).get((i, j)) or (WHT if i % 2 else PAPER)))
    return shp


def stat(sl, x, y, w, h, num, label, color="blue", solid=False):
    box(sl, x, y, w, h, C[color] if solid else TINT[color], C[color], 1.25)
    pt = 40
    while pt > 12 and text_w(num, pt, True) > (w - 0.3) * 72: pt -= 1
    text(sl, x, y + 0.02, w, h * 0.52, num, pt, pt, True, WHT if solid else C[color], PP_ALIGN.CENTER, "mid")
    text(sl, x, y + h * 0.52, w, h * 0.46, label, 12, 8, False, WHT if solid else INK, PP_ALIGN.CENTER)


# ------------------------------------------------------------------ calm palette (overrides the colourful one from the helper section)
NAVY, INK, SLATE, MIST, PAPER, WHT = "#2F4858", "#25343F", "#6B7A86", "#DAD6CC", "#F7F5F0", "#FFFFFF"
C = dict(blue="#3F6079", teal="#5E8C8A", sage="#7D9B76", sand="#B9A36F", clay="#A9694F", gray="#6B7A86", plum="#756B8C")
TINT = dict(blue="#E3EAEF", teal="#E1ECEB", sage="#E8EEE4", sand="#F1EBDD", clay="#F3E5DD", gray="#E8E8E4", plum="#ECE9F0")
R1 = json.load(open(D.parent / "outputs" / "results.json"))
RES = json.load(open(D.parent / "outputs" / "project2_results.json")); ROLL = json.load(open(D.parent / "outputs" / "project2_rollover.json"))
EX, IN, CO, TQ, RT, FM = RES["extraction"], RES["injection"], RES["concurrency"], RES["translationQA"], RES["retrieval"], RES["freightMemory"]
ra, ia, fe, rc = EX["recordAccuracy"], IN["attackSuccessPct"], FM["nextWeekRateErrorPct"], ROLL["avg_cost_per_shipment_usd"]
X0 = 0.45; WW = SW - 2 * X0
SECT = {}                                   # section id -> [slide keys]
FOOT = "KCMAS Project 2  |  framework mapped to Subbab 6.1-6.10  |  Aditya Wahyu Wijanarko"


def base(tag, title, sub, key, sec, color="blue"):
    sl = prs.slides.add_slide(BLANK); SLIDES.append((sl, key, color)); KEY[key] = sl; SECT.setdefault(sec, []).append(key)
    box(sl, 0, 0, SW, SH, PAPER, None, shape=MSO_SHAPE.RECTANGLE)
    box(sl, X0, 0.3, 0.2 + 0.095 * len(tag), 0.3, PAPER, C[color], 1.0, radius=0.5)
    text(sl, X0, 0.3, 0.2 + 0.095 * len(tag), 0.3, tag, 10, 7, True, C[color], PP_ALIGN.CENTER, "mid")
    text(sl, X0, 0.66, 9.6, 0.7, title, 28, 15, True, INK, anchor="mid")
    if sub: text(sl, X0, 1.34, 11.0, 0.4, sub, 14, 10, False, SLATE)
    return sl


def mc(sl, x, y, w, h, body, label="MAIN CONCEPT", color="blue", bmax=13):
    box(sl, x, y, w, h, TINT[color], None, radius=0.05); box(sl, x, y, 0.08, h, C[color], None, shape=MSO_SHAPE.RECTANGLE)
    text(sl, x + 0.15, y + 0.04, w - 0.25, 0.28, label, 9.5, 8, True, C[color])
    text(sl, x + 0.15, y + 0.3, w - 0.25, h - 0.34, body, bmax, 8, False, INK)


def key(sl, msg):
    box(sl, X0, 6.5, WW, 0.54, NAVY, None, radius=0.18)
    text(sl, X0 + 0.12, 6.5, 1.5, 0.54, "KEY MESSAGE", 10, 8, True, "#D9C9A0", None, "mid")
    text(sl, X0 + 1.55, 6.5, WW - 1.7, 0.54, msg, 13, 8.5, False, WHT, None, "mid")


def formula(sl, x, y, w, h, lines, label="MATHEMATICAL ANCHOR", color="sand"):
    box(sl, x, y, w, h, WHT, C[color], 1.5, radius=0.05)
    text(sl, x + 0.12, y + 0.04, w - 0.2, 0.26, label, 9.5, 8, True, C[color])
    text(sl, x + 0.12, y + 0.3, w - 0.24, h - 0.34, lines, 15, 9, True, INK, space=4)


def tbl(sl, rows, x, y, widths, row_h, size=11, hdr="blue", fills=None, left=True):
    return table(sl, rows, x, y, widths, row_h, size, hdr, fills, True, 99 if left else 1)


def flow(sl, x, y, w, h, items, gap=0.28, size=(14, 11.5)):
    n = len(items); bw = (w - (n - 1) * gap) / n
    for i, (t_, b_, col) in enumerate(items):
        xx = x + i * (bw + gap); card(sl, xx, y, bw, h, t_, b_, col, False, size[0], size[1])
        if i < n - 1: arrow(sl, xx + bw, y + h / 2, xx + bw + gap, y + h / 2, 2.0, SLATE)


def cap(sl, x, y, w, t): text(sl, x, y, w, 0.28, t, 10, 8, False, SLATE)


def nav2(sl, idx):
    y, h = 7.14, 0.27
    b = box(sl, X0, y, 0.95, h, C["blue"], None, radius=0.4); text(sl, X0, y, 0.95, h, "Agenda", 10, 8, True, WHT, PP_ALIGN.CENTER, "mid"); LINKS.append((b, "agenda"))
    if idx > 0:
        b = box(sl, X0 + 1.05, y, 0.5, h, MIST, None, radius=0.4); text(sl, X0 + 1.05, y, 0.5, h, "<", 11, 8, True, INK, PP_ALIGN.CENTER, "mid"); LINKS.append((b, SLIDES[idx - 1][1]))
    if idx + 1 < len(SLIDES):
        b = box(sl, X0 + 1.63, y, 0.5, h, MIST, None, radius=0.4); text(sl, X0 + 1.63, y, 0.5, h, ">", 11, 8, True, INK, PP_ALIGN.CENTER, "mid"); LINKS.append((b, SLIDES[idx + 1][1]))
    text(sl, X0 + 2.4, y, 8.5, h, FOOT, 9, 7, False, SLATE, anchor="mid"); text(sl, SW - X0 - 1.0, y, 1.0, h, str(idx + 1), 10, 8, True, SLATE, PP_ALIGN.RIGHT, "mid")


def tabs2(sl, sec, cur):
    keys = SECT[sec]
    if len(keys) < 2: return
    tw = 0.5; x = SW - X0 - tw * len(keys)
    for i, k in enumerate(keys):
        on = (k == cur)
        b = box(sl, x + i * tw + 0.04, 0.3, tw - 0.08, 0.3, C["blue"] if on else MIST, None, radius=0.5)
        text(sl, x + i * tw, 0.3, tw, 0.3, str(i + 1), 10, 8, True, WHT if on else INK, PP_ALIGN.CENTER, "mid")
        if not on: LINKS.append((b, k))
    text(sl, x - 1.3, 0.3, 1.25, 0.3, "in this section", 9, 7, False, SLATE, PP_ALIGN.RIGHT, "mid")


FOOT = "KCMAS Project 2  |  how the agents work, connect and use AI  |  Aditya Wahyu Wijanarko"
PH = {"title": None}

def chip(sl, x, y, w, label, on, txt):
    box(sl, x, y, 0.95, 0.34, C["sage"] if on == "yes" else (C["sand"] if on == "opt" else MIST), None, radius=0.5)
    text(sl, x, y, 0.95, 0.34, label, 10, 8, True, WHT if on in ("yes", "opt") else SLATE, PP_ALIGN.CENTER, "mid")
    text(sl, x + 1.0, y - 0.04, w - 1.0, 0.45, txt, 10.5, 7.5, False, INK, anchor="mid")

def agent(kid, name, tag, color, role, inputs, outputs, how, example, rules, ml, model, events, tier, msg):
    sl = base(tag, name, role, kid, "agents", color)
    mc(sl, X0, 1.95, 4.0, 1.5, inputs, "READS FROM", color, 11.5)
    mc(sl, X0, 3.55, 4.0, 1.25, outputs, "WRITES / PRODUCES", color, 11.5)
    mc(sl, X0, 4.9, 4.0, 1.45, example, "EXAMPLE", "gray", 11)
    mc(sl, X0 + 4.15, 1.95, 4.2, 4.4, how, "HOW IT WORKS", color, 12)
    box(sl, X0 + 8.5, 1.95, WW - 8.5, 2.55, WHT, MIST, 1.0, radius=0.04)
    text(sl, X0 + 8.62, 1.99, 3.0, 0.28, "AI USAGE", 9.5, 8, True, C[color])
    chip(sl, X0 + 8.62, 2.35, WW - 8.75, "Rules", rules[0], rules[1]); chip(sl, X0 + 8.62, 3.0, WW - 8.75, "ML", ml[0], ml[1]); chip(sl, X0 + 8.62, 3.65, WW - 8.75, "Model", model[0], model[1])
    mc(sl, X0 + 8.5, 4.6, WW - 8.5, 0.95, events, "EVENTS", color, 10.5)
    mc(sl, X0 + 8.5, 5.65, WW - 8.5, 0.7, tier, "ACTION TIER", color, 10.5)
    key(sl, msg)
    return sl

# ==================================================================== title
sl = prs.slides.add_slide(BLANK); SLIDES.append((sl, "title", "blue")); KEY["title"] = sl
box(sl, 0, 0, SW, SH, PAPER, None, shape=MSO_SHAPE.RECTANGLE); box(sl, 0, 0, 0.35, SH, C["blue"], None, shape=MSO_SHAPE.RECTANGLE)
text(sl, 0.9, 0.55, 8.2, 0.4, "Prof Dr Azhari MT  |  Agentic AI for Enterprise Systems  |  Project 2", 13, 9, False, SLATE)
text(sl, 0.9, 1.25, 8.6, 1.9, "How the KCMAS agents work, connect and use AI", 44, 24, True, INK)
text(sl, 0.9, 3.25, 8.4, 0.9, "Twelve agents, one orchestrator, an event layer, a shared store and an owner who approves every commitment", 17, 11, False, SLATE)
box(sl, 0.98, 4.25, 1.6, 0.06, C["sand"], None, shape=MSO_SHAPE.RECTANGLE)
text(sl, 0.9, 4.45, 8.4, 0.9, "For each agent: what it reads, what it produces, how it works, where AI is used (rules, ML, language model), which events it publishes or reacts to, and what it may do.", 14, 10, False, INK)
text(sl, 0.9, 6.55, 8.6, 0.6, "Aditya Wahyu Wijanarko  |  NIM 25/574566/PPA/07251  |  Agentic Enterprise, Magister AI, Universitas Gadjah Mada", 11, 8, False, SLATE)
box(sl, 9.8, 0.55, 3.1, 6.3, TINT["blue"], None, radius=0.04)
text(sl, 9.95, 0.62, 2.8, 0.3, "THREE KINDS OF AI", 9.5, 8, True, C["blue"])
for i, (a_, b_, col) in enumerate((("Rules", "floors, MOQ, intent score, routing", "sage"), ("ML", "risk model, bandit", "teal"), ("Model", "reads and writes language; never decides", "sand"), ("Guards", "injection, trust, schema, claims", "clay"), ("Owner", "approves every commitment", "blue"))):
    yy = 1.1 + i * 1.1; box(sl, 10.0, yy, 2.7, 0.85, C[col], None, radius=0.15); text(sl, 10.0, yy, 1.0, 0.85, a_, 14, 9, True, WHT, PP_ALIGN.CENTER, "mid"); text(sl, 10.95, yy, 1.7, 0.85, b_, 10.5, 7.5, False, WHT, anchor="mid")

# ==================================================================== agenda
sl = base("Agenda", "Where to look", "Click a tile. The twelve agent slides share one layout: reads, produces, how, AI usage, events, tier.", "agenda", "agenda")
AG = [("01", "System map", "channels, guards, agents, owner", "map"), ("02", "How agents connect", "store, events, orchestrator, proposals", "connect"), ("03", "Orchestration", "one inquiry from message to cash", "orch"), ("04", "The twelve agents", "start with the RFQ agent", "a_rfq"),
      ("05", "AI usage matrix", "rules, ML, model, guards per agent", "matrix"), ("06", "Model boundaries", "where the model may and may not act", "bounds"), ("07", "Example run", "a synthetic inquiry end to end", "example"), ("08", "Not connected yet", "honest gaps", "gaps")]
tw_, th_ = (WW - 3 * 0.2) / 4, 2.0
for i, (n_, t_, b_, k_) in enumerate(AG):
    x = X0 + (i % 4) * (tw_ + 0.2); y = 1.95 + (i // 4) * (th_ + 0.2); col = "blue" if i % 2 == 0 else "teal"
    s_ = box(sl, x, y, tw_, th_, WHT, C[col], 1.4, radius=0.06); box(sl, x, y, 0.8, th_, C[col], None, radius=0.06)
    text(sl, x, y, 0.8, th_, n_, 24, 14, True, WHT, PP_ALIGN.CENTER, "mid"); text(sl, x + 0.85, y + 0.2, tw_ - 0.95, 0.7, t_, 16, 11, True, INK); text(sl, x + 0.85, y + 0.95, tw_ - 0.95, 0.95, b_, 12, 8, False, SLATE); LINKS.append((s_, k_))
key(sl, "Agents are specialists; what makes them a system is the shared store, the event layer, the orchestrator and the owner's approval.")

# ==================================================================== system map
sl = base("01  System map", "Channels, guards, agents, owner", "Click an agent to open its slide", "map", "m1")
cols = [("Channels", [("WhatsApp (official API, inbound)", "gray"), ("Email / pasted message", "gray"), ("Forwarder text", "gray"), ("Owner's requests", "gray")], 1.9), ("Guards", [("Signature, de-duplication, phone mask", "clay"), ("Injection detector", "clay"), ("Trust score", "clay"), ("AI gateway: schema, fallback, log", "clay")], 1.9)]
x = X0
for ttl, items, w in cols:
    text(sl, x, 1.9, w, 0.3, ttl.upper(), 10, 8, True, SLATE)
    for j, (t_, col) in enumerate(items): box(sl, x, 2.2 + j * 0.62, w, 0.52, TINT[col], C[col], 1.0, radius=0.1); text(sl, x, 2.2 + j * 0.62, w, 0.52, t_, 10, 7, False, INK, PP_ALIGN.CENTER, "mid")
    x += w + 0.25
text(sl, x, 1.9, 5.2, 0.3, "AGENTS", 10, 8, True, SLATE)
AW = 1.04
GR = [("Intake", [("RFQ", "a_rfq"), ("Customer memory", "a_mem"), ("Orchestrator", "a_orch")], "blue"), ("Sell", [("Quote", "a_quote"), ("Lead finder", "a_leads"), ("Marketing", "a_mkt"), ("Content", "a_content")], "teal"), ("Supply and ship", [("Procurement", "a_proc"), ("Docs", "a_docs"), ("Logistics", "a_log")], "sage"), ("Money and brief", [("Finance", "a_fin"), ("Briefing", "a_brief")], "sand")]
yy = 2.2
for ttl, ags, col in GR:
    text(sl, x, yy, 1.1, 0.5, ttl, 10, 8, True, C[col], anchor="mid")
    for k, (nm, key_) in enumerate(ags):
        b = box(sl, x + 1.1 + k * (AW + 0.06), yy, AW, 0.5, C[col], None, radius=0.15); text(sl, x + 1.1 + k * (AW + 0.06), yy, AW, 0.5, nm, 9.5, 7, True, WHT, PP_ALIGN.CENTER, "mid"); LINKS.append((b, key_))
    yy += 0.6
box(sl, x, yy + 0.1, 5.4, 0.45, TINT["gray"], MIST, 1.0, radius=0.1); text(sl, x, yy + 0.1, 5.4, 0.45, "Shared store: orders, inquiries, buyers, freight, events, audit", 10.5, 8, True, INK, PP_ALIGN.CENTER, "mid")
x2 = x + 5.65
text(sl, x2, 1.9, 1.9, 0.3, "COMMITMENT PATH", 10, 8, True, SLATE)
for j, (t_, col) in enumerate((("Proposal", "sand"), ("Owner decides", "sage"), ("Execution + audit", "blue"))): box(sl, x2, 2.2 + j * 0.95, 1.8, 0.7, C[col], None, radius=0.15); text(sl, x2, 2.2 + j * 0.95, 1.8, 0.7, t_, 11.5, 8, True, WHT, PP_ALIGN.CENTER, "mid")
arrow(sl, X0 + 1.9, 3.4, X0 + 2.15, 3.4, 2, SLATE); arrow(sl, X0 + 4.05, 3.4, X0 + 4.3, 3.4, 2, SLATE); arrow(sl, x + 5.4, 3.4, x2, 3.4, 2, SLATE)
box(sl, X0, 5.55, WW, 0.8, WHT, MIST, 1.0, radius=0.05)
text(sl, X0 + 0.1, 5.57, WW - 0.2, 0.78, "Events connect the agents sideways (an inquiry updates buyer memory, a new freight quote re-checks shipments). The orchestrator advises which agent should handle a request. Nothing in the middle can commit the business: only the owner's decision does.", 12, 8.5, False, INK, anchor="mid")
key(sl, "Left to right: messages are guarded, specialists work on the shared store, and only the owner's approval turns a proposal into an action.")

# ==================================================================== how agents connect
sl = base("02  How agents connect", "Four ways agents work together", "Each way has a different job; none lets an agent act alone", "connect", "m2")
rows = [["Mechanism", "What it is", "What it is for", "Who uses it"],
        ["Shared store", "One data file: orders, inquiries, buyers, freight quotes, events, audit; agents are functions over it", "Common facts; no copying between agents", "All agents"],
        ["Event layer", "Typed events with subscribers; stored; loop guard at depth 3", "Agents learn what others did without calling each other", "RFQ, Quote, Governance, Freight page publish; Customer memory, Logistics, Procurement react"],
        ["Orchestrator", "Delegation score over capability, availability, track record, cost and risk", "Pick who should handle a free-text request", "Owner through the Today page"],
        ["Proposals and approval", "Every commitment becomes a proposal; the owner's decision executes it", "The only path to action", "Quote, Procurement, Finance, Lead finder, Marketing, Content"]]
tbl(sl, rows, X0, 1.95, [2.2, 4.3, 3.1, 2.83], 0.76, 11.5, "blue")
text(sl, X0, 6.0, WW, 0.4, "In the research simulator the same agents talk over a signed message bus (HMAC, replay protection, protocol states); the web app does not need one because all agents run in one process.", 11.5, 8, False, SLATE)
key(sl, "Coordination happens through shared facts and events; control happens through proposals.")

sl = base("02  How agents connect", "Who publishes and who reacts", "The event matrix", "events", "m2")
rows = [["Event", "Published by", "Reacts", "Effect"],
        ["inquiry.received", "RFQ agent", "Customer memory", "Buyer profile updated, intent scored; 'Hot buyer' notice at 8 or more"],
        ["quote.proposed", "Quote agent", "Customer memory", "Timeline; stage quoted"],
        ["proposal.decided", "Governance (owner)", "Customer memory", "Stage won or lost; order counts"],
        ["freight.rate_added", "Freight page", "Logistics", "Re-checks open shipments; emits shipment.decision_changed if the cheapest action flips"],
        ["shipment.decision_changed", "Logistics", "Briefing (as a notice)", "Owner sees the change on the Today page"],
        ["supplier.changed", "Suppliers page", "Procurement", "Open orders that depend on the supplier; emits orders.at_risk"],
        ["orders.at_risk", "Procurement", "Briefing (as a notice)", "Owner is told which orders to check"]]
tbl(sl, rows, X0, 1.95, [2.7, 2.2, 2.4, 5.13], 0.55, 11.5, "teal")
key(sl, "A handler that fails is logged and skipped; it never blocks the others or the owner's work.")

# ==================================================================== orchestration
sl = base("03  Orchestration", "One inquiry, from message to cash", "Which agent acts, whether AI is used, and where the owner decides", "orch", "m3")
rows = [["Step", "Agent", "AI used", "Guard", "Owner gate"],
        ["1 Message arrives", "RFQ agent (webhook)", "none", "signature, de-duplication, phone mask", "-"],
        ["2 Read and record", "RFQ agent", "rules; model fills gaps if admitted", "injection check, trust score, schema, grounding", "sees flags"],
        ["3 Buyer memory", "Customer memory", "intent rules; optional summary", "masked contact", "sees hot buyer notice"],
        ["4 Price and reply", "Quote and negotiation", "rules; optional polish", "floor re-check, claims check", "approves quote"],
        ["5 Order", "Sales action", "none", "large order: second confirmation", "approves order"],
        ["6 Supplier and PO", "Procurement", "rules", "capacity and deadline", "approves PO"],
        ["7 Documents", "Docs and compliance", "rules", "-", "reviews drafts"],
        ["8 Ship", "Logistics", "expected utility; freight memory", "advice only", "decides on delay"],
        ["9 Get paid", "Finance", "rules", "-", "approves reminders"],
        ["10 Record", "Governance", "none", "hash-chained audit", "-"]]
tbl(sl, rows, X0, 1.95, [2.2, 2.4, 3.0, 3.2, 1.63], 0.4, 10.5, "blue")
key(sl, "AI appears at steps 2, 3, 4 and 8, always behind a guard, and always followed by an owner gate before anything is committed.")

# ==================================================================== agent slides
agent("a_rfq", "RFQ agent", "04  Agent 1 of 12", "blue", "Turns a buyer's message into a structured, recorded inquiry",
      "A pasted message or a WhatsApp webhook push; buyer history from the knowledge graph; the product list.", "An inquiry record with parsed fields, missing fields, warnings, AI flags and a trust score. Event inquiry.received.",
      ["1  Verify and mask: webhook signature, de-duplicate, mask the phone number.", "2  Guard: injection detector and trust score. A suspicious message never reaches the model.", "3  Rules always run: grade, quantity, container, incoterm, port, target price, packaging, deadline, sign-off.", "4  If admitted, the model fills gaps through a JSON schema. Numbers must occur in the text. If it disagrees with the rules, the rules win and the conflict is shown.", "5  Record the inquiry and emit the event."],
      "Japanese message: rules read only 'FOB'. A model would add grade and 25 t; the number 25 must appear in the text.",
      ("yes", "regex parser, MOQ and container checks"), ("no", "none (the HS classifier is separate)"), ("opt", "fills gaps; schema and grounding"), "Publishes inquiry.received", "Auto: read and extract. No commitments.",
      "The model is a second reader, not the decision maker: the rules and the guards have the last word.")
agent("a_mem", "Customer memory agent", "04  Agent 2 of 12", "teal", "Keeps one readable profile per buyer, with buyer-level and product-level intent",
      "Events: inquiry.received, quote.proposed, proposal.decided. Orders and inquiries already in the store.", "Buyer profile (languages, products, volumes, destinations, price signal, stage, timeline, flags), intent score with reasons, buyers.csv and one Markdown dossier per buyer. Notices.",
      ["1  Identify the buyer from the sign-off or the masked phone; otherwise an anonymous id.", "2  Add products, grades, volumes, destinations, terms and target price versus list.", "3  Score intent with stated reasons: hot 8 or more, warm 4 to 7, cold below.", "4  Update stage (engaged, quoted, won, lost, repeat) from quote and order decisions.", "5  Export on request: CSV, Markdown dossiers, page /customers."],
      "Hookah Supply GmbH, synthetic: hot, 8. Quantity, destination, incoterm, deadline, target price and exact grade each add points.",
      ("yes", "transparent intent score"), ("no", "none"), ("opt", "two-sentence summary (reads only)"), "Reacts to inquiry.received, quote.proposed, proposal.decided; raises 'Hot buyer'", "Auto: read, summarise, update memory.",
      "A record the owner can read and correct, with every score point explained.")
agent("a_quote", "Quote and negotiation agent", "04  Agent 3 of 12", "sage", "Prices an inquiry and drafts the reply, never below the floor",
      "The parsed inquiry; product list and supplier prices; the owner's settings (minimum markup, concession cap).", "A quote verdict, a counter within the concession ladder, a reply draft. A send_quote proposal. Event quote.proposed.",
      ["1  Floor = the higher of cost plus minimum markup and list minus the maximum concession.", "2  Negotiation: hold at list, concede at most one third of the room per round, never below the floor.", "3  Reply drafted from a template; a model may polish it only if every number survives unchanged.", "4  Claims check; the floor is checked again when the proposal is filed.", "5  Owner approves, rejects, or approves an exception below the floor as a separate decision."],
      "Buyer wants 4% below list: the ladder offers a smaller step and shows the floor; a price under the floor is refused.",
      ("yes", "core pricing logic"), ("no", "none (Q-learning is roadmap)"), ("opt", "polish only; numbers checked"), "Publishes quote.proposed", "Approval: send_quote.",
      "Price is a rule, not a prediction: the language model can change wording, never numbers.")
agent("a_proc", "Procurement agent", "04  Agent 4 of 12", "teal", "Chooses the supplier for an order and drafts the purchase order",
      "The order; the product's primary and backup supplier; capacity, lead times, reliability, payment terms; open orders.", "A procurement plan with risks and a draft PO. A send_po proposal.",
      ["1  Take the primary supplier; switch to the backup if the primary cannot meet the deadline or the monthly capacity.", "2  Check lead time plus packing against the latest shipment date.", "3  Add risks: capacity, deadline, reliability under 85%, missing payment terms.", "4  Draft the PO. The owner approves it.", "5  When a supplier changes, find the open orders that depend on it through the graph."],
      "Supplier goes inactive: the agent lists the open orders that depend on it and suggests checking the backup.",
      ("yes", "feasibility rules, capacity"), ("no", "utility function built, not wired in"), ("no", "none"), "Reacts to supplier.changed; publishes orders.at_risk", "Approval: send_po.",
      "Supplier choice is a feasibility rule today; the utility function is the next step to wire.")
agent("a_docs", "Docs and compliance agent", "04  Agent 5 of 12", "sage", "Prepares the export document set for the destination",
      "The order, its destination country, product category and incoterm.", "A checklist of documents with owners (you, lab, forwarder, buyer), invoice and packing list drafts, the HS code for the category.",
      ["1  Build the checklist from the destination and category.", "2  Draft the commercial invoice and the packing list from the order.", "3  Show what each document needs and who provides it.", "4  Logistics compares open documents with closing dates."],
      "Order to a Gulf country: the checklist adds the documents that destination asks for.",
      ("yes", "checklists, HS map by category"), ("res", "HS classifier (95.9%) lives in the research code"), ("no", "none"), "No events yet", "Auto: drafts only.",
      "Documents are rules and templates; the owner reviews and sends them.")
agent("a_log", "Logistics agent", "04  Agent 6 of 12", "blue", "Watches shipments and advises on roll-over risk",
      "Shipments, orders, ready dates, closing dates, open documents; dated freight quotes.", "A risk level, reasons, and the expected cost of keeping, warning the buyer, or re-booking, with the freight range.",
      ["1  Risk from the slack between ready date and closing, and open documents.", "2  P(roll) by level: low 5%, medium 20%, high 50% (set from the Project 1 risk model).", "3  Expected cost of each action; re-booking cost follows the current freight estimate.", "4  Say when the best action changes inside the freight range.", "5  On a new freight quote, recheck all open shipments."],
      "A new, much dearer quote makes re-booking more expensive: the cheapest action flips and the owner gets a notice.",
      ("yes", "risk rules, expected utility"), ("res", "risk model is in the research code; constants here"), ("no", "none"), "Reacts to freight.rate_added; publishes shipment.decision_changed", "Auto: advice only.",
      "The agent prices the options; the owner chooses and acts.")
agent("a_fin", "Finance agent", "04  Agent 7 of 12", "sand", "Tracks money owed and drafts payment reminders",
      "Invoices, orders, due dates and payments.", "Receivables with status (overdue, due soon, later), cash gap, reminder drafts. A send_reminder proposal.",
      ["1  Compute days to due for each invoice.", "2  Rank overdue first.", "3  Estimate the cash gap from receivables and costs.", "4  Draft a reminder; the owner approves before it is sent."],
      "An invoice 6 days overdue becomes the first line of the morning briefing.",
      ("yes", "date and amount logic"), ("no", "none"), ("no", "none"), "No events yet", "Approval: send_reminder.",
      "Simple and reliable: a low-impact class is the first candidate for more autonomy.")
agent("a_leads", "Lead finder", "04  Agent 8 of 12", "teal", "Finds and scores importers worth contacting",
      "Pasted lead lists, public web search (if configured), GLEIF registry, a website scan.", "Scored leads with reasons and flags; a three-step outreach draft. A send_outreach proposal.",
      ["1  Parse leads and remove duplicates.", "2  Verify the company in GLEIF and scan its public website.", "3  Score A, B or C with stated reasons and flags.", "4  Draft outreach (steps on day 0, 4, 10) with a claims check.", "5  Owner approves each step. LinkedIn pages are never scraped."],
      "A trading company found in GLEIF with a coal-related website scores higher than an unverified name.",
      ("yes", "scoring and checks"), ("no", "none"), ("no", "none"), "No events yet", "Approval: send_outreach.",
      "Public data only, drafts only, claims checked.")
agent("a_mkt", "Marketing and Ads agent", "04  Agent 9 of 12", "sage", "Suggests where to spend the ad budget and drafts copy",
      "Channel results (spend, qualified RFQs), the verified claims list.", "A weekly budget split, copy drafts for LinkedIn, email and search ads. A publish_content proposal.",
      ["1  Thompson sampling over channels: shift budget toward channels that produce qualified RFQs, keep exploring.", "2  Draft copy from verified claims.", "3  A model may polish the copy; numbers must survive.", "4  Claims check; the owner approves."],
      "A channel with few results still gets a small share so the agent keeps learning.",
      ("yes", "copy templates, claims check"), ("yes", "bandit (Thompson sampling), exploratory"), ("opt", "polish only"), "No events yet", "Approval: publish_content. Autonomous ad buying is not built.",
      "The bandit suggests a split; it never spends money by itself.")
agent("a_content", "Content studio and linguist reviewer", "04  Agent 10 of 12", "blue", "Makes images, videos and captions for 12 platforms in 8 languages",
      "The product, the platform sizes and safe zones, verified claims, per-language packs.", "Images (SVG), a short video rendered in the browser, captions with a review report. A publish_content proposal.",
      ["1  Build captions from verified templates; lay out each platform's size and safe zone.", "2  Linguist reviewer, rules: script and direction, protected words, numbers, product terms, claims in 8 languages, length.", "3  Optional second model: back-translate, score 1 to 5, list issues.", "4  Up to two revise rounds; a fix that breaks numbers or claims is rejected.", "5  Pass, fix, or 'needs human'; the owner sees the findings."],
      "A caption with a changed number or an added '100% organic' is caught and marked 'needs human'.",
      ("yes", "templates, reviewer rules"), ("no", "none"), ("opt", "reviewer and reviser (different model)"), "No events yet", "Approval: publish_content.",
      "Reduces the need for native speakers; does not remove it for high-stakes text.")
agent("a_brief", "Briefing agent", "04  Agent 11 of 12", "gray", "Tells the owner what needs attention today",
      "Every other agent's findings: proposals, invoices, shipments, orders without POs, budget, and notices from events.", "A short list sorted by urgency, each line linking to the place to act.",
      ["1  Collect lines from the agents.", "2  Add notices raised by events (hot buyer, decision changed, orders at risk).", "3  Sort by priority: urgent, soon, info.", "4  Show on the Today page."],
      "Morning: 3 proposals waiting, one invoice overdue, one shipment with high roll-over risk, one hot buyer.",
      ("yes", "aggregation and priority"), ("no", "none"), ("no", "summary by a model is a possible next step"), "Reads notices from the event log", "Auto: read and summarise.",
      "It reduces cognitive load: the owner sees what changed, not everything.")
agent("a_orch", "Orchestrator", "04  Agent 12 of 12", "plum", "Chooses which agent should handle a request",
      "A free-text request from the owner (Today page) and each agent's open proposals and track record.", "A ranked list of agents, the chosen one, and a link to it.",
      ["1  Capability: how many of an agent's skills the request mentions.", "2  Availability: fewer open proposals is better.", "3  Performance: share of its proposals the owner approved (0.7 until there is history).", "4  Score = 0.4 capability + 0.2 availability + 0.2 performance - 0.1 cost - 0.1 risk.", "5  No match: ask the owner."],
      "'Buyer asks for a discount' routes to the quote agent (0.63); 'blah blah' routes nowhere.",
      ("yes", "delegation score"), ("no", "none"), ("no", "none"), "No events yet; logged as an auto action", "Auto: route. It advises; it does not trigger agents by itself.",
      "It chooses who works, never what is committed.")

# ==================================================================== AI usage matrix
sl = base("05  AI usage", "Where each kind of AI is used", "Rules, machine learning, language model, and the guard in front", "matrix", "m5")
Y, O, N, Rr = "Yes", "Optional", "No", "Research only"
rows = [["Agent", "Rules", "ML", "Language model", "Guard"],
        ["RFQ", Y, N, O + ": fills gaps", "injection, trust, schema, grounding"], ["Customer memory", Y, N, O + ": summary", "masked contact"], ["Quote and negotiation", Y, N, O + ": polish", "floor, claims"], ["Procurement", Y, N + " (utility built)", N, "capacity, deadline"],
        ["Docs and compliance", Y, Rr + " (HS)", N, "-"], ["Logistics", Y, Rr + " (risk)", N, "advice only"], ["Finance", Y, N, N, "proposals"], ["Lead finder", Y, N, N, "claims, public data"],
        ["Marketing and Ads", Y, "Yes: bandit", O + ": polish", "claims"], ["Content and linguist", Y, N, O + ": reviewer, reviser", "claims, linguist"], ["Briefing", Y, N, N, "-"], ["Orchestrator", Y, N, N, "routes only"]]
fl = {}
for i in range(1, len(rows)):
    for j in (1, 2, 3):
        v = rows[i][j]; fl[(i, j)] = TINT["sage"] if v.startswith("Yes") else TINT["sand"] if v.startswith("Optional") or v.startswith("Research") else PAPER
tbl(sl, rows, X0, 1.95, [3.0, 1.4, 2.6, 2.9, 2.53], 0.33, 11, "blue", fl, False)
key(sl, "Most of the system is rules, on purpose. The language model is optional everywhere and never touches a price, a floor or an approval.")

sl = base("06  Model boundaries", "Where the language model may and may not act", "A boundary enforced by code, not by a polite prompt", "bounds", "m6")
mc(sl, X0, 1.95, 6.1, 1.95, "Read free-form messages into a typed RFQ. Draft and polish replies and captions. Summarise a buyer profile. Review and revise translations. Each output must pass a schema; unknown fields are dropped; numbers must occur in the source; on failure the rule-based result is used.", "THE MODEL MAY", "sage", 13)
mc(sl, X0 + 6.3, 1.95, WW - 6.3, 1.95, "Set or change a price, a floor or a concession. Approve, send or commit anything. Pay, transfer or change bank details. Edit the audit log. Make a claim that is not in the verified list. See a message the injection detector holds back.", "THE MODEL MAY NOT", "clay", 13)
rows = [["Guard", "Where", "What it stops"], ["Injection detector, 8 languages", "Before the model", "Override and exfiltration instructions"], ["Trust score", "Before the model", "Unreadable or unknown sources"], ["JSON schema", "After the model", "Extra fields and invalid values"], ["Number grounding, rules win", "After the model", "Invented numbers; conflicts with the rules"], ["Floor and claims checks", "At the proposal", "Under-floor prices and unverified claims"], ["Action tiers", "At propose()", "Blocked actions and auto actions posing as proposals"]]
tbl(sl, rows, X0, 4.05, [3.6, 2.6, 6.23], 0.3, 10, "blue")
key(sl, "If every model setting is removed, the system keeps working on rules and templates: the model adds convenience, not control.")

# ==================================================================== example
sl = base("07  Example run", "A synthetic inquiry through the system", "No real buyer: message and names are invented", "example", "m7")
flow(sl, X0, 1.95, WW, 1.25, [("WhatsApp", "'Quote 25 MT coconut Premium FOB Hamburg, target $1000/MT. Regards, Hookah Supply GmbH'", "gray"), ("Guard", "signature ok, phone masked, no injection", "clay"), ("RFQ agent", "rules read grade, quantity, port, FOB, target price", "blue"), ("Customer memory", "profile created: hot, 8", "teal"), ("Quote agent", "price from list, floor checked, reply drafted", "sage")], 0.2, (12.5, 10))
rows = [["Event or record", "What happened"],
        ["inquiry.received", "RFQ agent published; Customer memory reacted; notice 'Hot buyer' raised for the briefing"],
        ["Inquiry record", "category coconut, grade Premium, 25 t, Germany, FOB, deadline end of next month, target price named"],
        ["Intent reasons", "+2 quantity, +1 destination, +1 incoterm, +2 deadline, +1 target price, +1 exact grade = 8"],
        ["quote.proposed", "Quote agent published; buyer stage becomes 'quoted'; a send_quote proposal waits for the owner"],
        ["proposal.decided", "Owner approves; stage and counts update; the audit chain records every step"]]
tbl(sl, rows, X0, 3.4, [3.0, 9.43], 0.5, 11.5, "blue")
key(sl, "From message to proposal in seconds; from proposal to action only when the owner says so.")

# ==================================================================== gaps
sl = base("08  Not connected yet", "Honest gaps between the design and the code", "What the slides could be mistaken for, and what is true", "gaps", "m8", "clay")
rows = [["Gap", "True state", "Next step"],
        ["Orchestrator does not trigger agents", "It advises on the Today page; the owner opens the agent", "Let it route inbound messages to a first-draft step, still behind approval"],
        ["Supplier utility not wired", "Procurement uses feasibility rules; the utility function is built and tested", "Call it when both suppliers are feasible"],
        ["ML models are in the research code", "The app uses constants from the risk model; the HS classifier is not in the app", "Serve the models to the app or port them"],
        ["No real language model tested", "Gateway, guards and reviewer tested with simulated models", "Run bench/real.ts on masked, labelled WhatsApp messages"],
        ["WhatsApp not tried live", "Webhook, signature and parsing are tested with sample payloads", "Register the webhook on a public server"],
        ["No automatic follow-ups", "Nothing is sent by itself; the owner copies approved drafts", "Outbound only through the official API, under approval"]]
tbl(sl, rows, X0, 1.95, [3.4, 4.8, 4.23], 0.66, 11, "clay")
key(sl, "Naming the gaps keeps the design honest: what is built is tested; what is planned is labelled planned.")

# ------------------------------------------------------------------ wire
for i, (s_, k_, c_) in enumerate(SLIDES):
    if k_ != "title": nav2(s_, i)
for sec, keys in SECT.items():
    if sec == "agents": continue
    for k_ in keys: tabs2(KEY[k_], sec, k_)
# agents: prev/next buttons inside the agents section; tab pills would be too many, so show a numbered strip
ag_keys = SECT["agents"]
for k_ in ag_keys:
    sl = KEY[k_]
    w = 0.34; x = SW - X0 - w * len(ag_keys)
    for i, kk in enumerate(ag_keys):
        on = kk == k_; b = box(sl, x + i * w + 0.02, 0.3, w - 0.04, 0.3, C["blue"] if on else MIST, None, radius=0.5)
        text(sl, x + i * w, 0.3, w, 0.3, str(i + 1), 9, 7, True, WHT if on else INK, PP_ALIGN.CENTER, "mid")
        if not on: LINKS.append((b, kk))
for shp, k in LINKS:
    if k in KEY: shp.click_action.target_slide = KEY[k]
print("unresolved links:", sorted({k for _, k in LINKS if k not in KEY}))
prs.save(D / "Project2_Agents_EN.pptx")
print("pptx ok", len(SLIDES), "slides")
