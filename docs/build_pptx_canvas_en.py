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


FOOT = "KCMAS Project 2  |  business model canvas (refined)  |  Aditya Wahyu Wijanarko"

def block(sl, x, y, w, h, title, items, color="blue", size=10.5):
    box(sl, x, y, w, h, WHT, C[color], 1.3, radius=0.03); box(sl, x, y, w, 0.34, C[color], None, radius=0.03)
    text(sl, x + 0.05, y, w - 0.1, 0.34, title, 11.5, 8.5, True, WHT, anchor="mid")
    text(sl, x + 0.05, y + 0.38, w - 0.1, h - 0.42, items, size, 7.5, False, INK, bullets=True, space=3)

# ==================================================================== canvas
sl = base("Business Model Canvas", "KCMAS: the refined Project 2", "A governed agent system for small commodity traders. First customer: KrakaCoal. Revenue lines are hypotheses to test, not facts.", "canvas", "bm")
cw = (WW - 4 * 0.1) / 5; top, th = 1.9, 3.55
xs = [X0 + i * (cw + 0.1) for i in range(5)]
block(sl, xs[0], top, cw, th, "Key Partners", ["Model providers or local open-weight models", "Meta WhatsApp Business Platform (official API)", "Freight forwarders and lines: rate quotes", "Suppliers: capacity and lead times", "Hosting provider (small VPS)", "Native-speaker reviewers (sampling)", "GLEIF and public registries"], "blue")
block(sl, xs[1], top, cw, th / 2 - 0.05, "Key Activities", ["Build and maintain agents and guards", "Red-team the injection set", "Test models on the customer's own messages", "Set price floors and rules with the owner", "Monthly assurance review"], "teal", 10)
block(sl, xs[1], top + th / 2 + 0.05, cw, th / 2 - 0.05, "Key Resources", ["Code: agents, gateway, guards, benchmarks", "Rule sets: floors, MOQ, action tiers", "Customer memory and freight memory (private)", "Domain knowledge of the trade"], "teal", 10)
block(sl, xs[2], top, cw, th, "Value Propositions", ["Inquiries in any language read and recorded in minutes", "Never below the floor price; every commitment approved by the owner", "Shipping advice with fresh freight quotes", "Buyer memory: intent and history", "Multilingual content, reviewed before use", "Full audit trail", "Cents to a few dollars of AI cost a month; works offline"], "sage")
block(sl, xs[3], top, cw, th / 2 - 0.05, "Customer Relationships", ["Owner as supervisor: approves, corrects, audits", "Assisted onboarding and rule setup", "Monthly assurance report"], "teal", 10)
block(sl, xs[3], top + th / 2 + 0.05, cw, th / 2 - 0.05, "Channels", ["WhatsApp Business (inbound)", "Email and pasted messages", "Web app: local or small server", "Approved posts on social media", "Exporter and trader communities"], "teal", 10)
block(sl, xs[4], top, cw, th, "Customer Segments", ["Small commodity exporters and traders with multilingual buyers", "First user: KrakaCoal (charcoal)", "Next: other Indonesian export SMEs (coconut products, spices, wood)", "Adjacent: small importers who handle many RFQs"], "blue")
hw = (WW - 0.1) / 2
block(sl, X0, 5.55, hw, 1.45, "Cost Structure", ["Model tokens: about $0.3 to $16 a month at 1,000 RFQs (assumption), $0 with a local model", "Hosting; WhatsApp template messages if used (inbound is not charged)", "Development and maintenance time (the largest cost); native-speaker sampling; data protection effort"], "clay", 10)
block(sl, X0 + hw + 0.1, 5.55, hw, 1.45, "Revenue Streams (hypotheses)", ["Monthly subscription per trader; one-time setup and rule configuration", "Possible pay-per-outcome (per accepted quote); premium: more languages, outbound messaging under approval", "In this course project: no revenue; value = owner time saved and fewer errors"], "sand", 10)

# ==================================================================== AI-specific
sl = base("Business Model Canvas", "The parts a plain canvas leaves out", "Data, models, autonomy, risk and measures for an AI product", "ai", "bm")
rows = [["Block", "KCMAS answer", "Evidence or status"],
        ["Data", "Inquiries, buyer profiles, dated freight quotes, audit log; phone numbers masked; private files stay out of the repository", "Built; real WhatsApp data not yet collected"],
        ["Model", "Any OpenAI-compatible endpoint; a local model is free; a second model reviews translations; offline mode needs none", "Built; no real model tested"],
        ["Autonomy", "Three tiers; the owner approves every commitment; promotion gates shown on the Assurance page", "Built; levels 4 and 5 deliberately not built"],
        ["Risks and answers", "Prompt injection: detector, schema, grounding. Meta policy change: official API only. Model drift: reviewer and benchmarks. Language errors: sampling by native speakers", "Detector 92% recall; others partly measured"],
        ["Moat", "Owner-specific rules and memory (floors, buyer history, freight quotes), accumulated over time; the audit trail", "Hypothesis"],
        ["North-star measures", "Time to quote; owner approval rate without edits; cost per inquiry; policy violations (target zero)", "Defined; not yet measured on real use"]]
tbl(sl, rows, X0, 1.95, [2.2, 7.3, 2.93], 0.66, 11, "blue")
key(sl, "The canvas is only as good as its assumptions: the next page lists what must be tested before any claim about revenue.")

sl = base("Business Model Canvas", "Assumptions to validate", "Targets are proposals to agree with the owner, not results", "valid", "bm")
rows = [["Hypothesis", "How to test", "Measure", "Proposed target"],
        ["The owner spends less time per inquiry", "Time 20 real inquiries before and with KCMAS", "Median minutes to a ready quote", "Agree with the owner; for example half"],
        ["Drafts are acceptable", "Track approvals over a month", "Share approved without edits", "At least 80%"],
        ["AI cost stays small", "Read it on the Assurance page", "Cost per inquiry", "Below 1 US cent with a small model"],
        ["The system stays safe", "Run the detector on the owner's real spam and odd messages", "Policy violations; injection misses", "Zero violations; misses reviewed weekly"],
        ["Translation review reduces native-speaker work", "Native speakers check a sample in the biggest markets", "Critical errors per 100 captions", "Below 2"],
        ["Other traders would pay", "Interview five traders; test two price points", "Stated willingness to pay; pilots signed", "Unknown: this is the largest open question"]]
tbl(sl, rows, X0, 1.95, [3.3, 3.5, 2.9, 2.73], 0.6, 10.5, "clay")
key(sl, "Until these are tested, the revenue streams are ideas; what is already shown is that the system is safe to operate and cheap to run.")

for i, (s_, k_, c_) in enumerate(SLIDES):
    nav2(s_, i)
for sec, keys in SECT.items():
    for k_ in keys: tabs2(KEY[k_], sec, k_)
for shp, k in LINKS:
    if k in KEY: shp.click_action.target_slide = KEY[k]
# the canvas is the first slide: the 'Agenda' button has no target, point it to the canvas
for shp, k in LINKS:
    if k == "agenda" and shp.click_action.target_slide is None: shp.click_action.target_slide = KEY["canvas"]
print("pptx", len(SLIDES))
prs.save(D / "Project2_Business_Canvas.pptx")
