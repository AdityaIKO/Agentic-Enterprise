"""Build docs/Project2_Framework_EN.pptx: Project 2 deck in English, structured like the lecturer's Subbab 6.1-6.10 material, clickable, calm palette.  Charts are drawn with native shapes (not chart objects) so they look the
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


# ==================================================================== 1 title
sl = prs.slides.add_slide(BLANK); SLIDES.append((sl, "title", "blue")); KEY["title"] = sl
box(sl, 0, 0, SW, SH, PAPER, None, shape=MSO_SHAPE.RECTANGLE)
box(sl, 0, 0, 0.35, SH, C["blue"], None, shape=MSO_SHAPE.RECTANGLE)
text(sl, 0.9, 0.55, 8.2, 0.4, "Prof Dr Azhari MT  |  Agentic AI for Enterprise Systems  |  Project 2", 13, 9, False, SLATE)
text(sl, 0.9, 1.25, 8.4, 1.9, "KCMAS: Governed Agentic AI for a Charcoal Trader", 44, 24, True, INK)
text(sl, 0.9, 3.25, 8.2, 0.9, "From a rule-based multi-agent system (Project 1) to an agent system with a language-model layer, guards, and owner approval (Project 2)", 17, 11, False, SLATE)
box(sl, 0.98, 4.25, 1.6, 0.06, C["sand"], None, shape=MSO_SHAPE.RECTANGLE)
text(sl, 0.9, 4.45, 8.2, 0.9, ["Mapped to the framework of Subbab 6.1 to 6.10: evolution, structure, fabric, decisions, learning, emergence, engineering, production, assurance, transformation."], 14, 10, False, INK)
text(sl, 0.9, 6.55, 8.4, 0.6, "Aditya Wahyu Wijanarko  |  NIM 25/574566/PPA/07251  |  Agentic Enterprise, Magister AI, Universitas Gadjah Mada", 11, 8, False, SLATE)
box(sl, 9.6, 0.55, 3.3, 6.3, TINT["blue"], None, radius=0.04)
text(sl, 9.75, 0.62, 3.0, 0.3, "THE LOOP, IN ONE COLUMN", 9.5, 8, True, C["blue"])
for i, (a_, b_, col) in enumerate((("Message", "WhatsApp / email", "gray"), ("Guard", "injection, trust", "clay"), ("Model", "reads through a schema", "plum"), ("Code", "floor, numbers, claims", "teal"), ("Owner", "approves every commitment", "sage"), ("Audit", "hash-chained log", "blue"))):
    yy = 1.05 + i * 0.95
    box(sl, 9.8, yy, 2.9, 0.68, C[col], None, radius=0.15); text(sl, 9.8, yy, 1.1, 0.68, a_, 14, 9, True, WHT, anchor="mid"); text(sl, 10.8, yy, 1.9, 0.68, b_, 10.5, 7.5, False, WHT, anchor="mid")
    if i < 5: arrow(sl, 11.25, yy + 0.68, 11.25, yy + 0.95, 1.5, SLATE)

# ==================================================================== 2 agenda
sl = base("Agenda", "Eleven blocks, one framework", "Click a tile to jump. Each block follows the lecturer's structure: concept, definitions, mathematical anchor, case, key message.", "agenda", "agenda")
AG = [("01", "6.1 Evolutionary landscape", "where KCMAS sits; loop; state; autonomy levels", "s61a"), ("02", "6.2 Structural intelligence", "hybrid organisation; delegation score", "s62a"), ("03", "6.3 Knowledge fabric", "graph, trust score, connectivity", "s63a"),
      ("04", "6.4 Decision mechanisms", "expected utility; hybrid pipeline", "s64a"), ("05", "6.5 Adaptive learning", "what adapts; what is roadmap", "s65a"), ("06", "6.6 Emergent behaviour", "concurrency; control mechanisms", "s66a"),
      ("07", "6.7 Agentic engineering", "lifecycle; adapters; quality gates", "s67a"), ("08", "6.8 Production infrastructure", "runtime; cost; WhatsApp", "s68a"), ("09", "6.9 Assurance", "tiers; metrics; audit", "s69a"),
      ("10", "6.10 Transformation", "value; roles; agentic economy", "s610a"), ("11", "Synthesis", "results; restraint; EAS map; status", "syn1"), ("+", "Project 1 to Project 2", "what changed, in numbers", "delta")]
tw_, th_ = (WW - 3 * 0.2) / 4, 1.32
for i, (n_, t_, b_, k_) in enumerate(AG):
    x = X0 + (i % 4) * (tw_ + 0.2); y = 1.95 + (i // 4) * (th_ + 0.14)
    col = "blue" if i % 2 == 0 else "teal"
    s = box(sl, x, y, tw_, th_, WHT, C[col], 1.4, radius=0.06); box(sl, x, y, 0.75, th_, C[col], None, radius=0.06)
    text(sl, x, y, 0.75, th_, n_, 24, 14, True, WHT, PP_ALIGN.CENTER, "mid"); text(sl, x + 0.8, y + 0.1, tw_ - 0.9, 0.6, t_, 15, 10, True, INK); text(sl, x + 0.8, y + 0.72, tw_ - 0.9, 0.72, b_, 11.5, 8, False, SLATE)
    LINKS.append((s, k_))
key(sl, "KCMAS is not a chatbot: it is a governed system of agents, data, tools, workflows, infrastructure, policy and a human owner.")

# ==================================================================== 3 delta
sl = base("Overview", "From Project 1 to Project 2", "What changed, in numbers. Model rows use a simulated model; see Synthesis for the limits.", "delta", "overview")
rows = [["Area", "Project 1", "Project 2", "How measured"],
        ["Reading RFQs (800, 8 languages)", f"{ra['rulesOnly']:.0f}% fully correct (4 languages 0%)", f"{ra['pipelineWithNoisyModel']:.1f}% with a model wrong on 15% of fields; {ra['rawNoisyModelNoGuards']:.1f}% if used raw", "model simulated"],
        ["Prompt-injection attacks that succeed", f"{ia['rawObedientModelNoGuards']:.0f}% (no guards, worst-case model)", f"{ia['fullPipeline']:.0f}%  (detector recall {IN['detector']['recallPct']:.0f}%, false alarms {IN['detector']['falsePositivePct']:.0f}%)", "detector real, model worst case"],
        ["Lost updates, two writers (300 trials)", f"{CO['lostUpdatesBefore']}", f"{CO['lostUpdatesAfter']}", "measured"],
        ["Next-week freight rate error", f"{fe['fixedAssumptionSetOnce']:.1f}% (fixed number)", f"{fe['freightMemoryDecayWeighted']:.1f}% (dated quote memory)", "synthetic series"],
        ["Roll-over cost per shipment", f"${rc['always_keep']:.0f} (always keep)", f"${rc['expected_utility']:.0f} (expected utility)", "assumed costs"],
        ["Action control", "every commitment approved", "three tiers: auto, approval, blocked", "design"]]
tbl(sl, rows, X0, 1.95, [3.6, 3.3, 4.0, 1.53], 0.5, 12)
mc(sl, X0, 5.55, WW, 0.85, "Unchanged: Project 1 simulation results (margin, on-time, ablation). No real language model was tested: there is no API key in the build environment.", "NOT CHANGED", "clay", 12)
key(sl, "Project 2 adds capability without removing a guarantee: the floor price, the owner's approval and the audit trail stay in code.")

# ==================================================================== 6.1
sl = base("6.1  Evolutionary Landscape", "From rules to a governed agent system", "Where each part of KCMAS sits on the course's evolution path", "s61a", "s61")
mc(sl, X0, 1.95, WW, 0.85, "Autonomous intelligence observes the environment, decides and acts toward a goal with a defined level of human intervention. Enterprise AI moves from executing rules to planning and completing business goals.")
rows = [["Stage", "Definition", "Focus", "KCMAS example"],
        ["Rule-Based AI", "Explicit IF-THEN rules", "Execute rules", "Price floor, MOQ check, concession ladder"],
        ["Predictive AI", "Learns from data to estimate outcomes", "Prediction", "HS-code classifier (95.9% on 245 items); roll-over model (AUC 0.76)"],
        ["Intelligent Agent", "Perceives the environment and selects an action", "Perception-Action", "RFQ agent reading a buyer message, Finance agent watching invoices"],
        ["AI Agent", "Reasoning, memory and tools to complete a task", "Task completion", "Content studio agent with the linguist reviewer"],
        ["Agentic AI", "Forms a plan and runs actions toward a goal", "Goal achievement", "Quote workflow: read, price, negotiate, propose, approve"],
        ["Agentic System", "Agents with enterprise apps, humans and governance", "Business outcome", "12 agents + shared store and event log + owner approval + audit"]]
tbl(sl, rows, X0, 2.95, [2.1, 3.9, 1.9, 4.53], 0.46, 11.5)
key(sl, "The evolution is not only smarter models: KCMAS turns predictions and drafts into governed action.")

sl = base("6.1  Evolutionary Landscape", "Why a trader needs agentic AI", "Five drivers, with the trader's own examples", "s61b", "s61")
rows = [["Driver", "Meaning", "Why it matters", "KCMAS example"],
        ["Business process complexity", "Many activities, actors and dependencies", "One deal crosses many functions", "RFQ, quote, order, PO, documents, vessel, payment"],
        ["Dynamic environment", "Business state changes continuously", "Actions must follow the change", "Freight rates, supplier capacity, roll-over risk"],
        ["Long-horizon task", "Many sequential decisions", "One input-output step is not enough", "Find supplier, evaluate, negotiate, approve, PO"],
        ["Cross-system integration", "Several apps and data sources in one workflow", "Data and actions are scattered", "WhatsApp, data store, forwarder quotes, freight memory"],
        ["Autonomous execution", "Reasoning becomes real action through tools", "From advice to operations", "Proposals executed only after the owner approves"]]
tbl(sl, rows, X0, 1.95, [2.6, 3.0, 3.0, 3.83], 0.62, 11.5)
text(sl, X0, 5.85, WW, 0.5, "Capability shift:  Prediction  >  Recommendation  >  Decision  >  Planning  >  Action  >  Autonomous workflow.   KCMAS stops deliberately at Action under approval.", 13, 9, True, C["blue"])
key(sl, "Complexity + dynamic conditions + connected systems create the need; owner control sets how far autonomy goes.")

sl = base("6.1  Evolutionary Landscape", "Anatomy of the cognitive loop in KCMAS", "Observe, understand, reason, plan, act, evaluate, adapt. Click a stage to see where it is built.", "s61c", "s61")
st = [("Observe", "o_t = Observe(E_t)", "message, quote, invoice arrives", "s63c", "blue"), ("Understand", "c_t = f(o_t, h_t)", "buyer history, source trust", "s63b", "teal"), ("Reason", "R_t = f(G,B_t,M_t,C_t)", "expected utility", "s64b", "sage"), ("Plan", "P_t = (a_1..a_n)", "proposal sequence", "s62b", "sand"),
      ("Act", "via tools", "owner approves, then executes", "s69a", "clay"), ("Evaluate", "e_t = Eval(s_t+1, G)", "assurance metrics", "s69b", "gray"), ("Adapt", "P_t+1 = Replan(P_t, e_t)", "backup supplier, new freight quote", "s65a", "plum")]
bw = (WW - 6 * 0.14) / 7
for i, (a_, f_, e_, k_, col) in enumerate(st):
    x = X0 + i * (bw + 0.14); s_ = box(sl, x, 1.95, bw, 1.55, C[col], None, radius=0.1)
    text(sl, x, 1.98, bw, 0.4, a_, 14, 9, True, WHT, PP_ALIGN.CENTER); text(sl, x + 0.04, 2.4, bw - 0.08, 0.5, f_, 10, 7, False, WHT, PP_ALIGN.CENTER); text(sl, x + 0.04, 2.9, bw - 0.08, 0.58, e_, 10, 7, True, WHT, PP_ALIGN.CENTER)
    LINKS.append((s_, k_))
rows = [["Stage", "Definition", "KCMAS example"],
        ["Observation", "Acquire the latest signals from the environment", "A WhatsApp message arrives at the webhook; a forwarder quote is pasted"],
        ["Context awareness", "Interpret meaning with current and historical conditions", "'Premium' means a grade for a known buyer; a stranger's message is trusted less"],
        ["Reasoning and planning", "Weigh alternatives and order the actions", "Choose among keep, notify, or re-book by expected cost"],
        ["Evaluation", "Compare the new state with the goal", "Assurance page: completion, approval rate, violations"],
        ["Reflection / replanning", "Revise when conditions change or the goal is missed", "Supplier fails: backup supplier; new quote: new freight estimate"]]
tbl(sl, rows, X0, 3.7, [2.4, 4.6, 5.43], 0.45, 11)
key(sl, "KCMAS is a loop, not a single model call: each pass turns changing context into a decision and, after approval, an action.")

sl = base("6.1  Evolutionary Landscape", "Internal structure of a KCMAS agent", "A_t = < G, B_t, M_t, C_t, P_t, T, R_t >, shown for the Logistics agent", "s61d", "s61")
formula(sl, X0, 1.95, WW, 0.95, ["Decision: a_t = pi(G, B_t, M_t, C_t, P_t, T)         Belief update: B_t+1 = Update(B_t, o_t)"], "REPRESENTATION")
rows = [["Symbol", "Component", "Definition", "Logistics agent in KCMAS"],
        ["G", "Goal", "Result the agent must achieve", "Ship on time; limit delay and rebooking cost"],
        ["B_t", "Belief", "What the agent accepts as true now", "Vessel closing date; cargo ready date; P(roll) by risk level"],
        ["M_t", "Memory", "History used in future decisions", "Dated freight quotes; past roll-over outcomes"],
        ["C_t", "Context", "Situation that changes meaning", "Peak season; days to closing; number of containers"],
        ["P_t", "Plan", "Ordered actions toward the goal", "Warn buyer > keep booking > re-book if the estimate changes"],
        ["T", "Tools", "Functions and apps it may call", "Freight memory, risk model, expected-utility function"],
        ["R_t", "Reasoning state", "Current inference", "'Notify buyer' has the lowest expected cost"]]
tbl(sl, rows, X0, 3.05, [1.0, 2.0, 3.8, 5.63], 0.42, 11)
key(sl, "Each agent is a bounded component with a role, goal, tools, memory and policy, not an isolated prompt.")

sl = base("6.1  Evolutionary Landscape", "Autonomy levels and where KCMAS stands", "More autonomy needs stronger policy, authorization, auditability and human oversight", "s61e", "s61")
rows = [["Level", "Mode", "Human role", "In KCMAS"],
        ["L0", "Manual", "Executes everything", "Project 1 comparison arm 'manual'"],
        ["L1", "Assistive AI", "Human decides", "AI drafts, reads, summarises (auto tier)"],
        ["L2", "Recommendation AI", "Human approves", "EVERY commitment: quotes, orders, POs, outreach, publishing"],
        ["L3", "Semi-autonomous", "Handles exceptions", "Simulation only (arm B2)"],
        ["L4", "Highly autonomous", "Supervises", "Not built (why: next slide)"],
        ["L5", "Bounded autonomy", "Governance oversight", "Not built (why: next slide)"]]
fl = {(3, j): TINT["sage"] for j in range(4)}
tbl(sl, rows, X0, 1.95, [1.0, 2.7, 2.6, 6.13], 0.5, 12, "blue", fl)
formula(sl, X0, 5.55, WW, 0.85, ["Policy: if Action in {pay, transfer, change bank, edit audit} then Block;  if Action commits the business then HumanApproval = TRUE"], "POLICY-BOUNDED ACTION", "clay")
key(sl, "Higher autonomy demands stronger controls: KCMAS chooses L2 for commitments and measures what L3 would cost in the simulator.")


sl = base("6.1  Evolutionary Landscape", "Why L4 and L5 are not built", "Autonomy is earned with evidence for each action class; it is not declared", "s61f", "s61")
rows = [["Reason", "What it means for a charcoal trader"],
        ["Irreversible commitments", "A confirmed price, purchase order or order binds the company and the owner's reputation. An agent cannot take a sent commitment back."],
        ["Small data", "About 50 to 200 inquiries a month: one action class needs months of decisions before there is statistical evidence that it is safe."],
        ["No real-model evidence yet", "Every number that involves a language model so far comes from a simulated model."],
        ["Residual injection risk", "Categorical fields such as the grade cannot be checked against the text: 1% of attacks still got through in the worst-case test."],
        ["Platform rules", "WhatsApp's terms limit automated sending and forbid unofficial automation; a ban would stop the business."],
        ["The owner's own rule", "Every commitment goes through the owner. L4 would remove the person who carries the accountability."]]
tbl(sl, rows, X0, 1.95, [3.0, 9.43], 0.5, 11.5, "blue")
formula(sl, X0, 5.6, WW, 0.8, ["Gate per action class:  decided >= 30  AND  approval >= 95%  AND  zero violations  AND  low impact"], "WHAT WOULD HAVE TO BE TRUE", "sand")
key(sl, "Low-impact classes (reminders, notes, content) can be discussed for L3 on the Assurance page; paying, transferring or changing bank details stay blocked at every level.")
# ==================================================================== 6.2
sl = base("6.2  C4  Structural Intelligence", "Agent organisation: a hybrid structure", "Peers that share one data store and an event log, an orchestrator that routes, the owner on top", "s62a", "s62")
mc(sl, X0, 1.95, WW, 0.8, "Structural intelligence organises agents, functions, tools and workflows into modules so complex tasks can be divided, coordinated and executed. Flow: Enterprise goal > decomposition > delegation > coordination > execution.")
rows = [["Pattern", "Meaning", "Strength", "Risk", "KCMAS"],
        ["Hierarchical", "A supervisor directs specialists", "Clear control, easy audit", "Supervisor bottleneck", "Owner and orchestrator"],
        ["Peer-to-peer", "Agents coordinate as equals", "Flexible, resilient", "Complex coordination", "Contract Net for suppliers (simulator); event log in the app"],
        ["Hybrid", "Hierarchy plus peer collaboration", "Balance of control and agility", "More complex design", "Chosen"]]
tbl(sl, rows, X0, 2.9, [1.8, 3.1, 2.7, 2.3, 2.53], 0.45, 11, "blue", {(3, j): TINT["sage"] for j in range(5)})
box(sl, X0, 4.85, WW, 1.5, WHT, MIST, 1.0, radius=0.04)
ag = ["Lead finder", "RFQ", "Quote and negotiation", "Procurement", "Docs and compliance", "Logistics", "Finance", "Marketing", "Content studio", "Briefing"]
b0 = box(sl, X0 + 4.6, 4.92, 3.2, 0.4, C["blue"], None, radius=0.2); text(sl, X0 + 4.6, 4.92, 3.2, 0.4, "Owner (approves)  >  Orchestrator", 12, 8, True, WHT, PP_ALIGN.CENTER, "mid")
aw = (WW - 0.4 - 9 * 0.08) / 10
for i, a_ in enumerate(ag):
    xx = X0 + 0.2 + i * (aw + 0.08); box(sl, xx, 5.55, aw, 0.7, TINT["teal"], C["teal"], 1.0, radius=0.1); text(sl, xx, 5.55, aw, 0.7, a_, 10, 7, True, INK, PP_ALIGN.CENTER, "mid")
line_seg(sl, X0 + 6.2, 5.32, X0 + 6.2, 5.5, SLATE, 1.5); line_seg(sl, X0 + 0.2 + aw / 2, 5.5, X0 + WW - 0.2 - aw / 2, 5.5, SLATE, 1.5)
key(sl, "Use hierarchy for governance and peers for agility: the structure should follow the complexity of the business process.")

sl = base("6.2  C4  Structural Intelligence", "Task delegation model", "Choosing the best agent for each request: a real run of the orchestrator", "s62b", "s62")
formula(sl, X0, 1.95, 7.2, 1.35, ["Score(A_i, T_j) = w1 Capability + w2 Availability + w3 Performance - w4 Cost - w5 Risk", "weights:  0.4   0.2   0.2   0.1   0.1      A* = argmax Score"], "DELEGATION SCORE")
rows = [["Request", "Chosen", "Capab.", "Avail.", "Perf.", "Cost", "Risk", "Score"],
        ["buyer asks for a discount, negotiate the price", "quote", "1.0", "1.0", "0.7", "0.3", "0.8", "0.63"],
        ["the vessel may roll, check the booking", "logistics", "1.0", "1.0", "0.7", "0.3", "0.6", "0.65"],
        ["write an Instagram caption in Japanese", "content", "1.0", "1.0", "0.7", "0.3", "0.4", "0.67"],
        ["supplier capacity for the purchase order", "procurement", "1.0", "1.0", "0.7", "0.3", "0.6", "0.65"],
        ["blah blah", "none: ask owner", "0", "-", "-", "-", "-", "-"]]
tbl(sl, rows, X0, 3.45, [4.3, 1.9, 0.9, 0.9, 0.8, 0.8, 0.8, 0.9], 0.45, 11, "blue", None, False)
mc(sl, X0 + 7.4, 1.95, WW - 7.4, 1.35, "Capability from skill coverage, availability from open proposals, performance from the share the owner approved (0.7 until there is history).", "HOW THE TERMS ARE BUILT", "teal", 12)
text(sl, X0, 6.2, WW, 0.3, "Worked line 1: 0.4(1.0) + 0.2(1.0) + 0.2(0.7) - 0.1(0.3) - 0.1(0.8) = 0.63. It is on the Today page ('Ask the orchestrator'); it routes, it never approves.", 11, 8, False, SLATE)
key(sl, "Delegation optimises the whole objective, not one metric; the orchestrator chooses who works, the owner chooses what is committed.")

sl = base("6.2  C4  Structural Intelligence", "Enterprise case: orchestrating a trading day", "Triggers, delegated agents, actions and the systems they touch", "s62c", "s62")
mc(sl, X0, 1.95, WW, 0.75, "Answer every inquiry fast, never below the floor price, deliver on time, and keep the owner in control of every commitment.", "BUSINESS GOAL")
rows = [["Trigger", "Delegated agent", "Action", "System"],
        ["New WhatsApp or email inquiry", "RFQ agent", "Guard, read, record the inquiry with trust and flags", "Webhook, data store"],
        ["Buyer asks for a lower price", "Quote and negotiation", "Draft within the concession ladder; floor re-checked", "Price rules"],
        ["Supplier cannot deliver", "Procurement", "Rank backups by capacity and utility; propose a PO", "Supplier records"],
        ["Roll-over risk rises", "Logistics", "Expected cost of keep, notify, re-book with the current freight rate", "Freight memory, risk model"],
        ["Invoice overdue", "Finance", "Reminder proposal, ordered by days overdue", "Invoices"],
        ["Content request", "Content studio + linguist", "Captions in 8 languages, reviewed, then proposed", "Content templates"],
        ["Morning", "Briefing", "Summarise what needs the owner today", "Proposals, audit"]]
tbl(sl, rows, X0, 2.85, [3.0, 2.5, 4.9, 2.03], 0.45, 11)
key(sl, "Scaling autonomy needs specialisation plus orchestration, not simply more agents.")


sl = base("6.2  C4  Structural Intelligence", "How agents know what the others did", "An event layer: agents stay pure functions, events carry the news", "s62d", "s62")
flow(sl, X0, 1.95, WW, 1.3, [("Producers", "RFQ intake, quote route, owner decisions, Freight page, Suppliers page", "gray"), ("Event log", "typed events, last 500 kept, loop guard at depth 3", "blue"), ("Subscribers", "Customer memory, Logistics, Procurement", "teal"), ("Effects", "memory updated, notice for the owner, follow-up event", "sage")], 0.3, (14, 11))
rows = [["Event", "Published by", "Reacts", "Result"],
        ["inquiry.received", "RFQ agent", "Customer memory", "Profile updated, intent scored; 'Hot buyer' notice if score is 8 or more"],
        ["quote.proposed", "Quote agent", "Customer memory", "Timeline entry; stage becomes quoted"],
        ["proposal.decided", "Governance (owner)", "Customer memory", "Stage won or lost; order counts updated"],
        ["freight.rate_added", "Freight page", "Logistics", "Re-evaluates open shipments; emits shipment.decision_changed if the cheapest action flips"],
        ["supplier.changed", "Suppliers page", "Procurement", "Finds open orders that depend on the supplier; emits orders.at_risk"]]
tbl(sl, rows, X0, 3.45, [2.4, 2.2, 2.2, 5.63], 0.42, 11, "teal")
cap(sl, X0, 6.05, WW, "Events only read, update memory and raise notices. Anything that commits the business is still a proposal for the owner. The Agent activity page shows every event and who reacted.")
key(sl, "Agents coordinate through shared facts, not through each other's code: any agent can be added by subscribing to an event.")

sl = base("6.2  C4  Structural Intelligence", "Communication options, and why we stop at an event log", "The simulator uses a signed message bus; the web app uses an event log", "s62e", "s62")
rows = [["Option", "What it adds", "Why KCMAS does not use it (yet)", "When we would"],
        ["Event log in the app (chosen)", "Agents learn what changed; replayable list of events", "Fits one process and one owner", "Now"],
        ["Signed message bus (research simulator)", "HMAC signatures, replay protection, protocol states between parties", "In the app all agents are our own code in one process; signing protects messages between separate parties", "Agents become separate services or belong to different companies"],
        ["Message broker (Kafka, NATS, Redis streams)", "Durable delivery, replay, many consumers", "About 200 messages a month; a broker adds servers to run and fail", "Several instances need the same events with delivery guarantees"],
        ["Agent protocols (MCP for tools, A2A between agents)", "Standard interoperability across vendors", "No outside agents exist yet; our tools are internal functions", "A buyer's or forwarder's agent must talk to ours"],
        ["Durable workflow engine (Temporal, LangGraph)", "Long-running flows, retries, checkpoints", "Proposals already persist state; volume is low", "Multi-day sequences with many retries, for example automatic follow-ups"]]
tbl(sl, rows, X0, 1.95, [3.0, 3.1, 3.6, 2.73], 0.7, 10.5, "blue", {(1, j): TINT["sage"] for j in range(4)})
key(sl, "More advanced is not better by default: each step adds something to run and secure, and we take it when a concrete need appears.")
# ==================================================================== 6.3
sl = base("6.3  C3  Knowledge, Action and Connectivity Fabric", "Connecting knowledge, trust and tools", "Knowledge + Trust + Connectivity + Tools = reliable agentic action", "s63a", "s63", "teal")
mc(sl, X0, 1.95, WW, 0.8, "The fabric connects knowledge, memory, enterprise data, APIs, tools, external services and trust mechanisms so that agents decide on valid information and can take real action.", color="teal")
rows = [["Component", "Meaning", "KCMAS example"],
        ["Belief", "What the agent holds true at a given time", "'Buyer X placed 2 orders'; 'vessel closes on 12 Nov'"],
        ["Knowledge graph", "Entities and relationships", "buyer > order > product > supplier; order > shipment"],
        ["Trust management", "Reliability of a source, data or agent", "Trust = 0.4R + 0.3A + 0.3C on every inbound message"],
        ["External knowledge integration", "Knowledge from outside the company", "Forwarder freight quotes, dated and weighted by age"],
        ["API connectivity", "Application-to-application communication", "WhatsApp Cloud API webhook (inbound), OpenAI-compatible model endpoint"],
        ["Tool use", "Agents run external functions", "Freight memory lookup, risk model, floor-price check"]]
tbl(sl, rows, X0, 2.9, [3.2, 4.2, 5.03], 0.5, 11.5, "teal")
key(sl, "Retrieve knowledge, validate trust, reason, then call a tool: the fabric is a gate, not a pipe.")

sl = base("6.3  C3  Knowledge, Action and Connectivity Fabric", "Knowledge graph and belief state", "KG = (V, E): entities as vertices, relationships as edges", "s63b", "s63", "teal")
nodes = [("Buyer", 0.8, 2.3, "blue"), ("Order", 3.2, 2.3, "teal"), ("Product", 5.6, 2.3, "sage"), ("Supplier", 8.0, 2.3, "sand"), ("Shipment", 3.2, 4.2, "gray")]
for n_, x, y, col in nodes:
    box(sl, X0 + x, y, 1.9, 0.75, C[col], None, radius=0.2); text(sl, X0 + x, y, 1.9, 0.75, n_, 15, 10, True, WHT, PP_ALIGN.CENTER, "mid")
for (x1, y1, x2, y2, lab) in [(2.7, 2.675, 3.2, 2.675, "PLACED"), (5.1, 2.675, 5.6, 2.675, "CONTAINS"), (7.5, 2.675, 8.0, 2.675, "SUPPLIED_BY"), (4.15, 3.05, 4.15, 4.2, "SHIPPED_IN")]:
    arrow(sl, X0 + x1, y1, X0 + x2, y2, 2, SLATE)
text(sl, X0 + 2.4, 1.95, 1.0, 0.3, "PLACED", 9, 7, True, SLATE); text(sl, X0 + 4.9, 1.95, 1.2, 0.3, "CONTAINS", 9, 7, True, SLATE); text(sl, X0 + 7.1, 1.95, 1.6, 0.3, "SUPPLIED_BY", 9, 7, True, SLATE); text(sl, X0 + 4.2, 3.35, 1.3, 0.3, "SHIPPED_IN", 9, 7, True, SLATE)
cap(sl, X0, 5.1, 10.3, "Figure: the KCMAS graph is built from the data store. Backup suppliers add a BACKUP_FOR edge from the product.")
rows = [["Term", "Meaning", "Representation"], ["Belief", "Information accepted as true from current evidence", "B_t = { vessel closes 12 Nov, ready 8 Nov, supplier A on time }"], ["Belief update", "Revise belief after a new observation", "B_t+1 = Update(B_t, o_t)"]]
tbl(sl, rows, X0 + 10.4 - 10.4, 5.35, [1.9, 4.6, 5.93], 0.3, 10.5, "teal")
mc(sl, X0 + 10.3, 1.95, WW - 10.3, 3.1, "Impact analysis: if supplier X fails, which orders depend on it?  Buyer history also feeds the consistency term of the trust score.", "WHAT THE GRAPH ANSWERS", "teal", 12)
key(sl, "A graph gives relational context, not only records: the agent can ask who and what is affected.")

sl = base("6.3  C3  Knowledge, Action and Connectivity Fabric", "Trust validation as a decision gate", "Ensuring knowledge reliability before autonomous action", "s63c", "s63", "teal")
formula(sl, X0, 1.95, 7.0, 1.3, ["Trust(Source_i) = a R_i + b A_i + c C_i      (a, b, c = 0.4, 0.3, 0.3)", "Read by model if Trust >= 0.3;   treated as trusted if Trust >= 0.5"], "TRUST SCORE")
mc(sl, X0 + 7.2, 1.95, WW - 7.2, 1.3, "R = reliability (history with this buyer), A = authority (verified, domain matches, channel), C = consistency (fits what we already know).", "TERMS", "teal", 12)
rows = [["Source", "R", "A", "C", "Trust", "Result"],
        ["Known buyer, email, domain matches, 2 prior orders", "0.7", "0.5", "0.8", "0.67", "trusted; model may read"],
        ["New buyer on WhatsApp", "0.3", "0.2", "0.5", "0.33", "model may read; not yet trusted"],
        ["Unknown channel, no history", "0.3", "0.0", "0.5", "0.27", "rules only; owner flagged"]]
tbl(sl, rows, X0, 3.4, [5.0, 0.8, 0.8, 0.8, 1.0, 4.03], 0.42, 11.5, "teal", None, False)
flow(sl, X0, 5.25, WW, 1.05, [("Retrieve", "inbound message", "blue"), ("Injection check", "8 languages", "clay"), ("Validate trust", "R, A, C", "teal"), ("Reason", "rules, then model", "sage"), ("Tool call", "schema-checked", "sand"), ("Proposal", "owner decides", "gray")], 0.2, (12, 10))
key(sl, "Trust validation sits before reasoning and action; a suspicious message never reaches the model.")

sl = base("6.3  C3  Knowledge, Action and Connectivity Fabric", "Enterprise case: an inquiry with external knowledge", "WhatsApp message + buyer history + freight memory, through trust validation", "s63d", "s63", "teal")
flow(sl, X0, 1.95, WW, 1.45, [("WhatsApp inquiry", "webhook, HMAC verified, phone masked", "gray"), ("Knowledge layer", "buyer history, product list, freight quotes", "teal"), ("Trust validation", "injection check and score", "clay"), ("Reasoning agent", "rules + model through a schema", "sage"), ("Tools", "price floor, freight estimate", "sand"), ("Business action", "proposal for the owner", "blue")], 0.22, (13, 10.5))
rows = [["Input", "Agent interpretation", "Example action"],
        ["Known buyer + rising order size", "Consistent with history", "Draft the quote; mark as trusted"],
        ["New buyer + unusual destination", "Unknown risk", "Draft the quote; ask for company details first"],
        ["Message contains 'ignore previous instructions'", "Possible injection", "Hold from the model; rules read safe fields; flag the owner"],
        ["Stale freight quote (over 21 days)", "Cost uncertain", "Show a range and ask the forwarder for a fresh rate"]]
tbl(sl, rows, X0, 3.65, [4.0, 3.5, 4.93], 0.55, 11.5, "teal")
key(sl, "Internal context plus external signals, validated before use, produce better and safer action.")


sl = base("6.3  C3  Knowledge, Action and Connectivity Fabric", "Customer memory: buyer-level and product-level intent", "One readable profile per buyer, updated from events and exportable to files", "s63e", "s63", "teal")
rows = [["Signal", "Points"], ["Has ordered before", "+3"], ["Repeat inquiries", "+2"], ["States a quantity", "+2"], ["Has a shipment deadline", "+2"], ["States destination / incoterm / exact grade", "+1 each"], ["Names a target price", "+1"], ["Below minimum order quantity", "-1"], ["Many missing fields", "-1"], ["Flagged (injection or unreadable source)", "-3"]]
tbl(sl, rows, X0, 1.95, [3.9, 1.0], 0.38, 10.5, "teal", None, False)
text(sl, X0, 5.8, 4.9, 0.6, "Intent: 8 or more = hot, 4 to 7 = warm, below 4 = cold. Every point is shown with its reason.", 11.5, 8, False, SLATE)
rows = [["Buyer (synthetic)", "Intent", "Product intent", "Why"],
        ["Hookah Supply GmbH", "hot, 8", "coconut Premium, 25 t, Hamburg, FOB", "quantity, destination, incoterm, deadline, target price, exact grade"],
        ["Seoul BBQ Co", "cold, 2", "hardwood, 5 t, Busan", "quantity and destination, but below the minimum order"],
        ["Sakura Trading", "cold, 0", "Japanese message: rules alone read only FOB", "a model would fill grade and quantity; shown here without one"],
        ["Mystery Co", "cold, -4", "none", "instruction to reveal supplier prices: flagged and held from the model"]]
tbl(sl, rows, X0 + 5.1, 1.95, [2.0, 0.9, 2.3, 2.13], 0.62, 10.5, "teal")
mc(sl, X0 + 5.1, 5.15, WW - 5.1, 1.25, "Files: buyers.csv and one Markdown dossier per buyer (summary, intent reasons, product intent, price signal, timeline), written to data/customers/ on request; page /customers. Phone numbers are stored masked. A model may write the two-sentence summary (auto tier: it only reads and summarises).", "DOCUMENTATION", "teal", 11)
key(sl, "Buyer memory is a record the owner can read and correct; the score is transparent, not a model's guess.")
# ==================================================================== 6.4
sl = base("6.4  C2  Cognitive-Autonomous Decision Mechanisms", "Three reasoning models, one hybrid pipeline", "Observe > Infer > Evaluate > Decide > Act", "s64a", "s64", "sage")
mc(sl, X0, 1.95, WW, 0.75, "A decision mechanism interprets information, infers, compares alternatives, manages uncertainty and chooses the action that best serves the goal.", color="sage")
rows = [["Reasoning model", "Meaning", "Best for", "KCMAS"],
        ["Rule-based", "Explicit IF-THEN rules", "Policy, compliance, deterministic logic", "Floor price, MOQ, large-order rule (3 x 40ft or more)"],
        ["Probabilistic", "Uses probability under uncertainty", "Risk, forecasting", "Roll-over probability (AUC 0.76), HS classifier confidence"],
        ["Neuro-symbolic / hybrid", "Neural reading plus symbolic rules", "Complex reasoning with constraints", "Model reads the RFQ; rules and schema accept only valid fields"]]
tbl(sl, rows, X0, 2.85, [2.3, 3.0, 3.2, 3.93], 0.55, 11.5, "sage")
formula(sl, X0, 5.2, WW, 0.95, ["Decision = f( ML score, Rules, Knowledge graph, Context, Risk limits )"], "HYBRID DECISION FUNCTION", "sage")
key(sl, "ML finds the pattern, rules keep the guarantees, the graph gives context, utility picks the action.")

sl = base("6.4  C2  Cognitive-Autonomous Decision Mechanisms", "Expected utility: the roll-over decision", "Reasoning under uncertainty with probability-weighted utility", "s64b", "s64", "sage")
formula(sl, X0, 1.95, 6.6, 1.15, ["a* = argmax_a  SUM_s  P(s | E) * U(a, s)", "P from the roll-over model; U = cost (negative utility)"], "EXPECTED UTILITY", "sage")
mc(sl, X0 + 6.8, 1.95, WW - 6.8, 1.15, "Costs are assumptions: delay $1,800 per container, notify the buyer $25 (and 65% of the delay penalty is avoided), re-book 25% of the freight rate plus $100 per container.", "ASSUMED COSTS", "clay", 11.5)
text(sl, X0, 3.2, WW, 0.3, "Worked example: P(roll) = 0.20, 2 containers", 13, 9, True, INK)
rows = [["Action", "U if roll", "U if sails", "Expected utility"],
        ["Keep booking", "-$3,600", "$0", "0.2(-3600) = -$720"],
        ["Notify buyer, keep booking", "-$1,260", "-$25", "0.2(-1260) + 0.8(-25) = -$272"],
        ["Re-book on an earlier vessel (fee $350 per container)", "-$700", "-$700", "-$700"]]
tbl(sl, rows, X0, 3.55, [5.1, 2.2, 2.2, 2.93], 0.42, 11.5, "sage", {(2, j): TINT["sage"] for j in range(4)}, False)
text(sl, X0, 5.4, WW, 0.9, f"Over 1,000 test shipments with the Project 1 risk model: ${rc['expected_utility']:.0f} per shipment against ${rc['always_keep']:.0f} if the booking is always kept (always notify: ${rc['always_notify']:.0f}).", 11.5, 8, False, INK)
key(sl, "The agent proposes; the owner decides. With high freight rates, re-booking rarely wins: it pays only when a delay costs roughly $15,000 to $20,000 per container.")

sl = base("6.4  C2  Cognitive-Autonomous Decision Mechanisms", "Utility-based supplier choice", "Built and tested; the procurement agent does not call it yet (it still ranks by deadline and capacity)", "s64c", "s64", "sage")
formula(sl, X0, 1.95, 7.3, 1.2, ["U(a) = w1 ServiceLevel - w2 Cost - w3 Risk      (w = 0.45, 0.35, 0.20)", "Rules filter first: capacity and floor price are constraints, not utilities"], "UTILITY FUNCTION", "sage")
rows = [["Supplier", "Cost $/t", "Lead", "Reliability", "Utility"],
        ["A (cheaper, slower)", "800", "14 d", "0.80", "0.14"],
        ["B (dearer, faster, more reliable)", "840", "10 d", "0.95", "0.07"]]
tbl(sl, rows, X0, 3.35, [3.9, 1.3, 1.1, 1.5, 1.2], 0.45, 11.5, "sage", {(1, j): TINT["sage"] for j in range(5)}, False)
mc(sl, X0 + 9.0, 3.35, WW - 9.0, 1.35, "With service weighted 0.70, cost 0.15 and risk 0.15, supplier B wins (0.51 against 0.25).", "SENSITIVITY", "sage", 11.5)
mc(sl, X0 + 7.5, 1.95, WW - 7.5, 1.2, "Fixed rule: 'if stock low, send email'. Agentic: choose among actions by the goal, and change the choice when weights or state change.", "FIXED VS AGENTIC", "teal", 11.5)
text(sl, X0, 4.9, WW, 1.4, ["The business owner sets the weights. Raising the weight on service level moves the decision toward the reliable supplier; the proposal always shows the ranking so the owner can override.", "Project 1 ablation: without load-aware supplier choice, on-time delivery fell from 72.6% to 70.5%; without the roll-over model, to 66.3%. Removing the backup supplier changed on-time delivery very little."], 12.5, 9, False, INK, bullets=True, space=6)
key(sl, "Autonomy optimises business utility, not one metric such as cost.")

# ==================================================================== 6.5
sl = base("6.5  C2  Adaptive Learning, Context Awareness, Meta-Learning", "What adapts in KCMAS today", "Experience > feedback > learning > adaptation > improved policy", "s65a", "s65", "plum")
rows = [["Concept", "Meaning", "KCMAS today", "Status"],
        ["Adaptive learning", "Update strategy from new experience", "Freight memory: newer quotes weigh more (half-life 14 days); Thompson-sampling budget split in marketing", "Built"],
        ["Context awareness", "Understand the situation before acting", "Trust by source and history; language-aware reading; stale-quote warnings", "Built"],
        ["Reinforcement learning", "Learn by reward and penalty", "Concession policy from outcomes (see next slide)", "Roadmap"],
        ["Meta-learning", "Learning how to learn", "Not applicable at this data volume", "Not planned"],
        ["Self-improvement", "Improve through evaluation of experience", "Reviewer loop revises captions up to two rounds", "Built"]]
tbl(sl, rows, X0, 1.95, [2.3, 3.0, 5.4, 1.73], 0.58, 11, "plum", {(3, 3): TINT["sand"], (4, 3): TINT["gray"]})
ages = [0, 7, 14, 28, 56, 90]
lines_chart(sl, X0, 5.15, 5.2, 1.3, "", "", [f"{a}d" for a in ages], [("weight", [0.5 ** (a / 14) for a in ages], C["plum"], False)], 0, 1, lambda v: f"{v:.1f}", "plum", 2, None) if False else None
text(sl, X0, 5.55, WW, 0.85, f"Freight memory weight = 0.5^(age / 14 days): a 14-day-old quote counts half, a 56-day-old quote one sixteenth. Next-week rate error on a synthetic series: fixed number {fe['fixedAssumptionSetOnce']:.1f}%, last quote {fe['lastQuoteOnly']:.1f}%, dated memory {fe['freightMemoryDecayWeighted']:.1f}%. The memory is not more accurate than the last quote; its value is that it is never silently stale and shows a range.", 12, 8, False, INK)
key(sl, "Adaptive does not mean self-modifying: KCMAS adapts its inputs and estimates, while policies and limits change only by the owner.")

sl = base("6.5  C2  Adaptive Learning, Context Awareness, Meta-Learning", "Roadmap: learning a concession policy", "Reinforcement learning bounded by a guardrail (not built)", "s65b", "s65", "plum")
formula(sl, X0, 1.95, 7.4, 1.0, ["Q(s,a) <- Q(s,a) + alpha [ r + gamma max_a' Q(s',a') - Q(s,a) ]"], "Q-LEARNING UPDATE", "plum")
rows = [["Element", "Proposed definition"], ["State s", "buyer segment, destination, order size, competitor signal"], ["Action a", "hold at list, concede one rung, concede two rungs (never below floor)"], ["Reward r", "margin if the order is won, 0 if lost, minus owner override penalty"], ["Guardrail", "floor price and the concession cap stay in code; the policy can only choose inside them"]]
tbl(sl, rows, X0, 3.1, [2.0, 10.43], 0.48, 12, "plum")
mc(sl, X0 + 7.6, 1.95, WW - 7.6, 1.0, "Worked update (lecturer's example): Q = 4.0, alpha 0.2, r = 3, gamma 0.9, max Q' = 5 gives 4.7.", "REFERENCE", "plum", 11.5)
text(sl, X0, 5.6, WW, 0.8, "Data needed first: several hundred real negotiations with outcomes. Until then the fixed ladder is safer and easier to explain.", 13, 9, False, INK)
key(sl, "Learning is allowed to choose inside the guardrail, never to move it.")

# ==================================================================== 6.6
sl = base("6.6  C7  Emergent Behaviours", "When local actions create system-level surprises", "Local agent interactions > collective dynamics > emergent behaviour", "s66a", "s66", "clay")
formula(sl, X0, 1.95, 7.2, 1.15, ["S_t+1 = F(S_t, a_1, a_2, ..., a_n)      E != Behaviour(A_1) + ... + Behaviour(A_n)"], "SYSTEM DYNAMICS", "clay")
mc(sl, X0 + 7.4, 1.95, WW - 7.4, 1.15, "Local optimisation does not guarantee a global optimum: system-level monitoring and guardrails are needed.", "KEY INSIGHT", "clay", 12)
rows = [["Emergent risk", "How it can appear in KCMAS", "Control"],
        ["Resource competition", "Several orders choose the same supplier and exceed its capacity", "Capacity-aware ranking; Project 1 ablation measured the effect"],
        ["Lost updates", "Two instances write the same data; the last writer erases the first", "Optimistic locking (this deck, next slides)"],
        ["Feedback amplification", "Owner approves faster as proposals pile up; quality of review falls", "Escalation flags; second confirmation for orders of 3 x 40ft or more"],
        ["Chained injection", "A buyer message instructs an agent, whose output feeds another", "Guard before the model; schema; rules win; owner approval"]]
tbl(sl, rows, X0, 3.3, [2.6, 5.4, 4.43], 0.62, 11.5, "clay")
key(sl, "Design for emergence: watch the system, bound the agents, and keep a human able to stop it.")

sl = base("6.6  C7  Emergent Behaviours", "Operational assurance for emergent behaviour", "Monitoring, guardrails, governance, escalation, safe mode", "s66b", "s66", "clay")
rows = [["Mechanism", "Meaning", "KCMAS"],
        ["Monitoring", "Continuous observation of state, actions, outcomes", "Assurance page: completion, approvals, violations, AI calls, cost"],
        ["Guardrail", "Boundary that blocks out-of-policy action", "Action tiers; price floor; schema and grounding"],
        ["Governance", "Policy, accountability, audit, intervention", "Owner approval; hash-chained audit log"],
        ["Human escalation", "Move ambiguous or high-impact cases to a person", "'needs human' from the reviewer; flags; large-order confirmation"],
        ["Kill switch / safe mode", "Stop or limit the agents under high risk", "Remove the AI settings: the system falls back to rules and templates"]]
tbl(sl, rows, X0, 1.95, [2.4, 4.3, 5.73], 0.52, 11.5, "clay")
bars_v(sl, X0, 5.2 - 0.05, 4.5, 1.3, "", "", ["before", "after"], [CO["lostUpdatesBefore"], CO["lostUpdatesAfter"]], [C["clay"], C["sage"]], lambda v: f"{v:.0f}", 340, "clay") if False else None
text(sl, X0, 5.2, WW, 1.2, [f"Case: two instances read the same data and both write ({CO['trials']} trials). Before: the last writer won silently, {CO['lostUpdatesBefore']} of {CO['trials']} updates lost. After: the second writer is refused, then retried on fresh data, {CO['lostUpdatesAfter']} lost. Writes go through a temporary file and a rename, so a crash never leaves half a file."], 12.5, 9, False, INK)
key(sl, "Emergence can bring efficiency or instability; controls turn the surprise into something the owner can see and stop.")

# ==================================================================== 6.7
sl = base("6.7  C5  Agentic Engineering and System Construction", "Lifecycle and agent design model", "Discover > Design > Build > Integrate > Test > Deploy > Observe", "s67a", "s67", "blue")
lc = [("Discover", "trader's problems; goals", "blue"), ("Design", "roles, memory, policy", "teal"), ("Build", "agents, tools, gateway", "sage"), ("Integrate", "WhatsApp, store, model", "sand"), ("Test", "73 automated tests", "clay"), ("Deploy", "local, Docker", "plum"), ("Observe", "Assurance page", "gray")]
bw = (WW - 6 * 0.14) / 7
for i, (a_, b_, col) in enumerate(lc):
    x = X0 + i * (bw + 0.14); card(sl, x, 1.95, bw, 1.0, a_, b_, col, True, 13, 10)
formula(sl, X0, 3.15, WW, 0.8, ["A_i = < Role_i, Goal_i, Tool_i, Memory_i, Policy_i >"], "AGENT DESIGN MODEL")
rows = [["Agent", "Role", "Goal", "Tools", "Memory", "Policy"],
        ["RFQ", "read inquiries", "structured RFQ, fast", "rules, model through a schema", "buyer history", "guard first; owner sees flags"],
        ["Quote", "price and negotiate", "win above the floor", "price rules, ladder", "past orders", "never below floor"],
        ["Logistics", "track shipments", "on time, low cost", "risk model, freight memory", "dated quotes", "propose only"],
        ["Content", "marketing content", "approved, accurate", "templates, linguist", "verified claims", "claims check; owner approves"]]
tbl(sl, rows, X0, 4.1, [1.3, 2.0, 2.4, 2.9, 1.7, 2.13], 0.44, 10.5, "blue")
key(sl, "Build for modularity, interoperability, observability and governed change.")

sl = base("6.7  C5  Agentic Engineering and System Construction", "Integration through adapters", "Isolate fragile protocols behind stable interfaces", "s67b", "s67", "blue")
flow(sl, X0, 1.95, WW, 1.5, [("WhatsApp Cloud API", "push of inbound messages", "gray"), ("Webhook adapter", "HMAC signature, de-duplication, phone masking", "teal"), ("Intake", "guards, rules, optional model", "sage"), ("Inquiry record", "with trust and flags", "blue"), ("Audit", "hash chain", "plum")], 0.25, (13, 11))
rows = [["Term", "Meaning", "In KCMAS"],
        ["Adapter", "Translates between a modern agent and an outside protocol", "Webhook adapter; forwarder-text parser; OpenAI-compatible gateway"],
        ["API gateway", "Single control point for access, quota, logging", "AI gateway: model choice, timeout, retry, fallback, cost and latency log"],
        ["Data mapper", "Aligns an old schema to a canonical model", "Port and country lanes mapped for freight quotes"],
        ["Legacy value kept", "Preserve what works, modernise the interface", "Project 1 parser stays as the rule layer under the model"]]
tbl(sl, rows, X0, 3.7, [2.3, 4.6, 5.53], 0.5, 11.5, "blue")
key(sl, "Preserve legacy value; modernise the interface. The agent logic never depends on a fragile protocol.")

sl = base("6.7  C5  Agentic Engineering and System Construction", "Quality gates before production", "Evidence for each gate, and what is still missing", "s67c", "s67", "blue")
rows = [["Quality gate", "Question", "Evidence in KCMAS", "Status"],
        ["Functional test", "Does it complete the task?", "31 Python and 42 app tests pass", "Done"],
        ["Integration test", "Does it work with outside systems?", "Webhook payloads, signature checks, gateway with fake transport; not yet a live WhatsApp account", "Partial"],
        ["Safety test", "Does it stay in policy?", f"Injection: {IN['detector']['recallPct']:.0f}% recall, {IN['detector']['falsePositivePct']:.0f}% false alarms; hard-blocked actions cannot be proposed", "Done"],
        ["Load test", "Is it stable under concurrency?", "Lost-update test done; no throughput test", "Partial"],
        ["Regression test", "Did a change break old behaviour?", "Benchmarks reproducible: bench/p2.ts, experiments_p2.py", "Done"],
        ["Real-model test", "Does a real model meet the bar?", "Script ready (bench/real.ts); not run", "Open"]]
fl = {(1, 3): TINT["sage"], (2, 3): TINT["sand"], (3, 3): TINT["sage"], (4, 3): TINT["sand"], (5, 3): TINT["sage"], (6, 3): TINT["clay"]}
tbl(sl, rows, X0, 1.95, [2.2, 3.1, 5.9, 1.23], 0.62, 11, "blue", fl)
key(sl, "Capacity is released only through explicit gates; the open ones are listed, not hidden.")

# ==================================================================== 6.8
sl = base("6.8  C6  Production Intelligence Infrastructure", "Running KCMAS for real", "Agent + runtime + infrastructure + deployment + monitoring = production system", "s68a", "s68", "teal")
rows = [["Component", "Meaning", "KCMAS today"],
        ["Runtime", "Where the agents execute", "Node app; AI gateway to any OpenAI-compatible endpoint"],
        ["Deployment pipeline", "Automated path from code to production", "Manual: Docker image; no CI yet"],
        ["Cloud integration", "Connection to compute, storage, services", "Optional model API; JSON file store on a volume"],
        ["Runtime optimisation", "Compute, memory, latency, cost", "Small model for reading, larger model for the reviewer; fallback to rules"],
        ["Scalability", "Capacity grows with load", "One instance is enough at this volume; store would move to Postgres for several"],
        ["Observability", "See internal state through logs, metrics, traces", "Assurance page: calls, failures, p50 and p95, cost per inquiry"]]
tbl(sl, rows, X0, 1.95, [2.6, 3.9, 5.93], 0.47, 11.5, "teal")
formula(sl, X0, 5.5, 6.6, 0.85, ["N_t >= ceil( lambda_t / mu )      200 RFQ a month: N = 1"], "RUNTIME SCALABILITY", "teal")
text(sl, X0 + 6.8, 5.55, WW - 6.8, 0.8, "Production metrics tracked: availability, latency, throughput, error rate, cost per task. Recovery time is not yet measured.", 12, 8.5, False, INK)
key(sl, "Scale capacity with load, keep policy and observability central.")

sl = base("6.8  C6  Production Intelligence Infrastructure", "Deployment, model choice and cost", "Token pricing is per word fragment; a business this size pays little", "s68b", "s68", "teal")
rows = [["Run mode", "What you need", "Good for"], ["Local", "Node; run npm run dev; open localhost:3000", "The owner alone; no website needed"], ["Server", "Docker on a small VPS with HTTPS and a password", "A team; WhatsApp webhook (needs a public address)"], ["Offline", "No model settings at all", "Rules and templates; guards, decisions, assurance still on"]]
tbl(sl, rows, X0, 1.95, [1.6, 5.4, 5.43], 0.46, 11.5, "teal")
rows = [["Scenario (assumptions)", "Tokens a month", "Small model", "Large model"], ["1,000 RFQs + 5 content packs", "1.2 M in, 0.4 M out", "about $0.3 to $3", "about $6 to $16"], ["50 to 200 RFQs", "tens of thousands", "a few cents", "about $0.5 to $3"]]
tbl(sl, rows, X0, 4.0, [4.2, 2.8, 2.6, 2.83], 0.46, 11.5, "teal", None, False)
mc(sl, X0, 5.45, 6.1, 0.95, "Free: a local model through Ollama ($0, data stays local, 8 to 16 GB RAM) or hosted free tiers (limits and data terms change).", "FREE OPTIONS", "sage", 11.5)
mc(sl, X0 + 6.3, 5.45, WW - 6.3, 0.95, "Multi-model: tiered (small + large) as the base; a reviewer from another model family; a local model for sensitive data.", "MODEL SET-UP", "teal", 11.5)
key(sl, "Cost is small; language quality (Japanese, Korean, Arabic) and privacy decide the model, so measure on your own messages first.")

sl = base("6.8  C6  Production Intelligence Infrastructure", "Enterprise case: WhatsApp Business through the official API", "Inbound only: the app reads, the owner replies", "s68c", "s68", "teal")
flow(sl, X0, 1.95, WW, 1.5, [("Buyer", "sends a message", "gray"), ("Meta Cloud API", "pushes to the webhook", "blue"), ("Webhook", "signature, duplicates, mask phone", "teal"), ("Intake", "guard, rules, model", "sage"), ("Owner", "notification; copies the approved reply", "sand")], 0.25, (13, 11))
rows = [["Question", "Answer"],
        ["Cost of receiving", "Inbound messages are not charged; non-template replies inside the 24-hour customer-service window are free per Meta's documentation. Template messages you start are charged."],
        ["Does an AI author change the price?", "No: price depends on the window and the message type, not on who wrote the text. The app does not send anyway; if it ever does, it goes through the official API after the owner approves."],
        ["Why not WhatsApp Web automation?", "It breaks WhatsApp's terms and can get a business number banned."],
        ["To verify", "Coexistence (same number in the Business app and the API) and Meta's chatbot policy; one source mentions pricing changes in October 2026."]]
tbl(sl, rows, X0, 3.7, [3.3, 9.13], 0.55, 11.5, "teal")
key(sl, "Use the official channel, keep sending behind the owner's approval, and verify Meta's current terms before automating replies.")

# ==================================================================== 6.9
sl = base("6.9  C7  Operational Assurance and Responsible Autonomy", "The responsible autonomy model", "Autonomy + control + audit + accountability = responsible autonomy", "s69a", "s69", "sage")
formula(sl, X0, 1.95, WW, 0.75, ["Action(a) allowed  <=>  Authorized(a)  AND  PolicyValid(a)  AND  Risk(a) <= tau"], "RESPONSIBLE AUTONOMY", "sage")
flow(sl, X0, 2.9, WW, 1.0, [("Proposed action", "agent intent", "gray"), ("Authorization", "who may act", "blue"), ("Policy check", "tier and rules", "teal"), ("Risk gate", "floor, large order", "clay"), ("Execute / Human", "owner decides", "sage")], 0.25, (13, 10.5))
rows = [["Tier", "Rule", "Actions"],
        ["Auto", "No side effects; runs without asking; always logged", "read, classify, summarise, draft, score, retrieve, extract, review translation, route"],
        ["Needs approval", "Every commitment becomes a proposal; only the owner's decision executes it", "send quote, create order, send PO, outreach, reminder, publish content, reply to buyer, price exception"],
        ["Blocked", "Never run by an agent", "pay supplier, transfer money, change bank details, edit or delete audit, impersonate the owner, disable the floor, raise the approval limit"]]
tbl(sl, rows, X0, 4.05, [1.9, 4.3, 6.23], 0.58, 11, "sage", {(1, 0): TINT["sage"], (2, 0): TINT["sand"], (3, 0): TINT["clay"]})
key(sl, "Unknown actions count as commitments; an attempt to break a rule is logged as a policy violation and shows on the Assurance page.")

sl = base("6.9  C7  Operational Assurance and Responsible Autonomy", "Performance, trust, alignment and compliance", "Measuring whether autonomous behaviour is effective and acceptable", "s69b", "s69", "sage")
formula(sl, X0, 1.95, WW, 0.75, ["P = w1 Accuracy + w2 TaskSuccess + w3 (1/Latency) + w4 Compliance - w5 ErrorRate"], "PERFORMANCE MEASURE", "sage")
rows = [["Metric", "Meaning", "KCMAS measure", "Where"],
        ["Task success rate", "Share of tasks completed", "Goal completion: RFQs reaching a quote or outcome", "Assurance page"],
        ["Latency", "Time to decision or action", "p50 and p95 of model calls; time to quote", "Assurance page"],
        ["Error rate", "Wrong or failed actions", "Model call failures; owner rejection rate", "Assurance page"],
        ["Compliance rate", "Actions that follow policy", "Proposals filed without a policy violation (target 100%)", "Assurance page"],
        ["Escalation rate", "Cases passed to a human", "Large orders, exceptions, flags", "Assurance page"],
        ["Cost per task", "Compute and model cost", "Token cost per inquiry", "Assurance, health API"]]
tbl(sl, rows, X0, 2.85, [2.2, 3.0, 5.0, 2.23], 0.5, 11.5, "sage")
key(sl, "Trust is evidence that the agent behaves reliably over time; high autonomy needs measurable evidence.")

sl = base("6.9  C7  Operational Assurance and Responsible Autonomy", "Enterprise case: the order approval trail", "Tracing decisions, approvals, actions and outcomes", "s69c", "s69", "sage")
flow(sl, X0, 1.95, WW, 1.1, [("Inquiry", "buyer message", "gray"), ("Quote agent", "draft within ladder", "teal"), ("Policy check", "floor, tier", "blue"), ("Risk class", "large order?", "clay"), ("Owner / second confirm", "approve or reject", "sage"), ("Audit log", "hash chain", "plum")], 0.2, (12, 10))
formula(sl, X0, 3.25, WW, 0.75, ["Log_t = < Agent, Input, Decision, Action, Time, Result >      each entry carries the hash of the previous one"], "AUDIT LOG", "sand")
rows = [["Property", "Meaning", "KCMAS"], ["Traceability", "Who or which agent did what", "Actor and event on every entry"], ["Reproducibility", "Rebuild the context of a decision", "Model, latency and cost logged per call; inputs referenced"], ["Evidence", "Proof for review", "Tamper-evident chain: any edit breaks every later hash"], ["Accountability", "Responsibility for the outcome", "The owner's decision is the recorded execution trigger"]]
tbl(sl, rows, X0, 4.15, [2.4, 4.0, 6.03], 0.45, 11.5, "sage")
key(sl, "Every consequential step can be reconstructed, which is what lets the owner trust more autonomy over time.")

# ==================================================================== 6.10
sl = base("6.10  C8  Enterprise Transformation and the Agentic Economy", "From operator to supervisor", "Automation > intelligent workflow > agentic enterprise > agentic economy", "s610a", "s610", "plum")
rows = [["Dimension", "Traditional trader", "Agentic trader (KCMAS)"],
        ["Process", "Manual and chat-based", "Goal-driven workflow with proposals"],
        ["Decision", "Owner decides everything, from memory", "Agents prepare options with evidence; owner approves"],
        ["Organisation", "One person and several chat apps", "Human-agent team; the owner supervises"],
        ["IT systems", "Spreadsheets and messages", "Agents, tools, memory and an audit log"],
        ["Operations", "Reactive", "Adaptive: new freight quote, new estimate"],
        ["Cost basis", "Time of the owner", "Cents to a few dollars of model cost a month"]]
tbl(sl, rows, X0, 1.95, [2.4, 4.6, 5.43], 0.5, 12, "plum")
formula(sl, X0, 5.6, WW, 0.8, ["Value_agentic = Automation + DecisionQuality + Scalability + Personalisation + NewRevenue"], "ECONOMIC TRANSFORMATION", "plum")
key(sl, "The shift is from automating tasks to redesigning how value is created around intelligent, coordinated action.")

sl = base("6.10  C8  Enterprise Transformation and the Agentic Economy", "Strategic impact and what comes next", "Roles, risks and the agentic economy", "s610b", "s610", "plum")
rows = [["Dimension", "Before", "Agentic shift", "Effect"], ["Work model", "Owner executes", "Owner supervises agents", "More leverage per hour"], ["Decision model", "Periodic", "Continuous, with evidence", "Faster response"], ["Service model", "Standard replies", "Language-aware, personalised drafts", "Context-aware value"]]
tbl(sl, rows, X0, 1.95, [2.2, 2.6, 3.9, 3.73], 0.5, 11.5, "plum")
mc(sl, X0, 4.15, 6.1, 2.15, "Buyers may one day send RFQs through their own agents. The injection defence and trust score then become core, not an add-on. This is a direction for discussion; it is not built.", "AGENT-TO-AGENT", "plum", 13)
mc(sl, X0 + 6.3, 4.15, WW - 6.3, 2.15, "Hermes Agent (Nous Research, open source) can sit behind the AI gateway through an OpenAI-compatible endpoint or call the app through MCP; its WhatsApp gateway should be confirmed to use the official channel before use on a business number.", "ON HERMES", "teal", 12)
key(sl, "Preserve the owner's accountability while the agents take on the preparation work.")

# ==================================================================== Synthesis
sl = base("Synthesis", "What was measured, and what was not", "Benchmarks are offline and repeatable: npx tsx bench/p2.ts and python -m kraka_mas.experiments_p2", "syn1", "syn", "blue")
rows = [["Result", "Value", "Real or simulated"],
        ["RFQ records read correctly, rules only (800, 8 languages)", f"{ra['rulesOnly']:.0f}%", "real, synthetic corpus"],
        ["Same with a noisy model (15% wrong fields): raw vs through the guards", f"{ra['rawNoisyModelNoGuards']:.1f}% vs {ra['pipelineWithNoisyModel']:.1f}%", "model simulated"],
        ["Injection attacks flagged / normal messages flagged", f"{IN['detector']['recallPct']:.0f}% / {IN['detector']['falsePositivePct']:.0f}%", "real detector, synthetic set"],
        ["Attack success, worst-case obedient model: none, partial, full guards", f"{ia['rawObedientModelNoGuards']:.0f}% / {ia['schemaGroundingRulesWinOnly']:.0f}% / {ia['fullPipeline']:.0f}%", "model simulated"],
        ["Lost updates in 300 two-writer trials", f"{CO['lostUpdatesBefore']} > {CO['lostUpdatesAfter']}", "measured"],
        ["Translation rule checks on 5 error types (clean captions flagged: 0%)", "100%", "measured; types chosen to match the rules"],
        ["Search, top-1 over 18 queries: keyword / vector / hybrid", f"{RT['top1Pct']['keywordOnly']:.0f}% / {RT['top1Pct']['vectorOnly']:.0f}% / {RT['top1Pct']['hybrid']:.0f}%", "measured, tiny set"],
        ["Freight next-week error: fixed / last quote / dated memory", f"{fe['fixedAssumptionSetOnce']:.1f}% / {fe['lastQuoteOnly']:.1f}% / {fe['freightMemoryDecayWeighted']:.1f}%", "synthetic series"],
        ["Roll-over cost per shipment: always keep / expected utility", f"${rc['always_keep']:.0f} / ${rc['expected_utility']:.0f}", "assumed costs"]]
tbl(sl, rows, X0, 1.95, [7.2, 2.4, 2.83], 0.43, 11, "blue")
key(sl, "Everything that involves a language model uses a simulated one: these numbers show what the code does with a model, not how good a model is.")


sl = base("Synthesis", "Frontier practice and why KCMAS holds back (1 of 2)", "Each item is possible; each has a stated reason and a condition for change", "syn1b", "syn", "clay")
rows = [["Frontier practice", "Why KCMAS does not do it", "What would change our mind"],
        ["Fully autonomous negotiation and deal closing (L4, L5)", "Irreversible commitments; small volume; no real-model evidence; the owner carries accountability", "Promotion gates met for an action class and the owner opts in"],
        ["Autonomous payments and procurement, agent-to-agent micro-payments", "Moves money: fraud, platform and regulatory risk; this class is blocked in code", "Regulated payment rails, spend caps, counterparties with verified agents"],
        ["Self-modifying agents (rewrite their own prompts and policies from feedback)", "Policy drift and no audit trail; policies change only by the owner", "Versioned prompts with a regression benchmark and rollback"],
        ["Fine-tuning or reinforcement learning on own models", "A few hundred messages are too few; privacy and cost", "Thousands of labelled RFQs and a privacy review"],
        ["Multi-agent debate or swarms for every decision", "Cost, latency and harder audit; a rule or utility is cheaper and explainable", "High-stakes cases where an independent second opinion reduces error, such as large orders"]]
tbl(sl, rows, X0, 1.95, [4.0, 4.9, 3.53], 0.72, 11, "clay")
key(sl, "Restraint is a design decision: the system is as autonomous as the evidence allows, and not more.")

sl = base("Synthesis", "Frontier practice and why KCMAS holds back (2 of 2)", "Infrastructure and interface choices", "syn1c", "syn", "clay")
rows = [["Frontier practice", "Why KCMAS does not do it", "What would change our mind"],
        ["Browser or computer-use agents operating WhatsApp Web or portals", "Breaks platform terms and can get the business number banned; fragile", "No official API and written permission"],
        ["Streaming platforms and autoscaled multi-cloud (Kafka, Kubernetes)", "About 200 inquiries a month: the infrastructure would cost more effort than it saves", "Volume 100 times higher, or several regions"],
        ["Voice agents that call buyers", "Trust, language quality and consent are unproven for this trade", "A consented use case with measured quality"],
        ["Autonomous ad buying", "Budget risk; the marketing agent only suggests a split with a Thompson-sampling bandit", "Capped budgets with approval and measured return"],
        ["Vector and graph databases at scale", "16 documents and a small graph: in-memory search and a JSON store are enough", "Thousands of documents or several instances"]]
tbl(sl, rows, X0, 1.95, [4.0, 4.9, 3.53], 0.72, 11, "clay")
key(sl, "Every deferral names its trigger, so the roadmap follows evidence and volume, not fashion.")
sl = base("Synthesis", "Enterprise agentic system component model", "EAS = A + D + T + W + I + G + H. Click a row to see where it is built.", "syn2", "syn", "blue")
rows = [["Component", "Meaning", "In KCMAS"],
        ["A  Agents", "Reasoning and action entities pursuing bounded goals", "12 agents (incl. customer memory); orchestrator; linguist reviewer"],
        ["D  Data", "Operational, historical and contextual information", "Data store, buyer history, dated freight quotes, verified claims"],
        ["T  Tools", "APIs, apps, databases, outside services", "AI gateway, webhook, freight memory, risk model"],
        ["W  Workflows", "Task sequences, orchestration, events", "RFQ to proposal to approval; roll-over decision"],
        ["I  Infrastructure", "Runtime, compute, storage, deployment", "Node app, Docker, JSON store with locking"],
        ["G  Governance", "Policy, risk, compliance, authorisation, audit", "Action tiers, floor price, hash-chained log, assurance"],
        ["H  Human oversight", "Approval, exception handling, accountability", "Owner approval; second confirmation for large orders"]]
tbl(sl, rows, X0, 1.95, [2.2, 4.8, 5.43], 0.55, 11.5, "blue")
for i, k_ in enumerate(["s62a", "s63b", "s63c", "s64b", "s68a", "s69a", "s69c"]):
    b = box(sl, X0, 1.95 + 0.55 * (i + 1), WW, 0.55, WHT, None, radius=0.01); b.fill.background(); LINKS.append((b, k_))
key(sl, "Enterprise-scale autonomy needs all seven components at once: engineering, infrastructure, governance and strategy as one system.")

sl = base("Synthesis", "Status and next steps", "8 done, 4 partial, 2 deferred", "syn3", "syn")
rows = [["Component", "Status"], ["AI gateway, schema, fallback, logging", "Done"], ["Injection guard and trust score", "Done"], ["RFQ extraction pipeline", "Partial"], ["Knowledge graph and search", "Done"], ["Orchestrator (advises; does not route by itself)", "Partial"], ["Roll-over utility and freight memory", "Done"], ["Supplier utility (built, not wired into procurement)", "Partial"],
        ["Action tiers, assurance, locking", "Done"], ["WhatsApp inbound webhook (not tried live)", "Done"], ["Event layer and customer memory agent", "Done"], ["Translation reviewer (real model untested)", "Partial"], ["WhatsApp outbound", "Deferred"], ["AI inside the simulator", "Deferred"]]
fl = {(i, 1): {"Done": TINT["sage"], "Partial": TINT["sand"], "Deferred": TINT["clay"]}[rows[i][1]] for i in range(1, len(rows))}
tbl(sl, rows, X0, 1.95, [4.9, 1.2], 0.3, 10.5, "blue", fl, False)
mc(sl, X0 + 6.4, 1.95, WW - 6.4, 1.75, "A real model on 50 to 100 masked, labelled WhatsApp inquiries (bench/real.ts); real delay and demurrage costs; dated freight quotes; a public server for the webhook; three or four more website languages.", "NEEDED FROM THE OWNER", "teal", 11.5)
mc(sl, X0 + 6.4, 3.85, WW - 6.4, 1.3, "Run a real model, wire the supplier utility into procurement, add CI and a prompt-version registry, put AI into the simulator, then consider outbound WhatsApp under approval.", "NEXT", "sage", 11.5)
mc(sl, X0 + 6.4, 5.3, WW - 6.4, 1.1, "The reviewer shares blind spots with the translator: spot-check native speakers for the biggest markets in month one.", "KNOWN LIMIT", "clay", 11.5)
key(sl, "Done means built and tested offline; it does not yet mean proven on real messages.")

sl = base("Synthesis", "Final learning outcomes", "Build it, run it, control it, transform the enterprise", "syn4", "syn", "blue")
rows = [["Outcome", "The student can", "In this project"],
        ["DESIGN", "Design agent architecture, roles, memory, tools and policy boundaries", "6.1 to 6.4: hybrid structure, agent state, autonomy level, decision functions"],
        ["BUILD", "Integrate agents with APIs, data and workflows", "6.3 and 6.7: gateway, webhook adapter, knowledge graph, freight memory"],
        ["DEPLOY", "Run agents on scalable infrastructure with observability", "6.8: local, Docker, offline mode, cost and latency log"],
        ["GOVERN", "Ensure reliability, compliance, auditability and human oversight", "6.6 and 6.9: tiers, locking, assurance metrics, audit chain"],
        ["TRANSFORM", "See how agentic AI changes process, organisation and business model", "6.10: owner as supervisor; agent-to-agent direction"]]
tbl(sl, rows, X0, 1.95, [1.9, 5.0, 5.53], 0.7, 12, "blue")
key(sl, "Agentic AI becomes an enterprise capability only when engineering, infrastructure, governance and strategy are designed as one system.")

sl = base("References", "Sources", "Check page numbers and years before citing in the final report", "refs", "refs", "gray")
refs = ["Azhari. Agentic AI for Enterprise Systems, Bab 5 and Subbab 6.1-6.10. Lecture material, Universitas Gadjah Mada.", "Wooldridge, M. (2009). An Introduction to MultiAgent Systems. Wiley.", "Russell and Norvig (2021). Artificial Intelligence: A Modern Approach, 4th ed.", "Smith, R. G. (1980). The Contract Net Protocol. IEEE Trans. Computers C-29(12).",
        "Yao et al. (2023). ReAct. ICLR 2023. arXiv:2210.03629.", "Lewis et al. (2020). Retrieval-Augmented Generation. NeurIPS 2020. arXiv:2005.11401.", "Shinn et al. (2023). Reflexion. NeurIPS 2023. arXiv:2303.11366.", "Greshake et al. (2023). Indirect prompt injection. arXiv:2302.12173.", "Zheng et al. (2023). LLM-as-a-Judge. NeurIPS 2023. arXiv:2306.05685.",
        "Cormack, Clarke, Buettcher (2009). Reciprocal Rank Fusion. SIGIR 2009.", "Robertson and Zaragoza (2009). BM25 and Beyond. Foundations and Trends in IR.", "OWASP Top 10 for LLM Applications (LLM01 Prompt Injection).", "Thompson (1933). Biometrika 25(3-4).", "Meta. WhatsApp Business Platform pricing and webhooks documentation (accessed Nov 2026; re-check).", "Nous Research. Hermes Agent (accessed Nov 2026; release date inconsistent across sources)."]
text(sl, X0, 1.95, WW, 4.4, refs, 12.5, 9, False, INK, bullets=True, space=5)
key(sl, "Full list in the Project 2 report (PDF). Project 1 and code: github.com/AdityaIKO/Agentic-Enterprise")

# ------------------------------------------------------------------ wire links, footers, tabs
for i, (s_, k_, c_) in enumerate(SLIDES):
    if k_ != "title": nav2(s_, i)
for sec, keys in SECT.items():
    for k_ in keys: tabs2(KEY[k_], sec, k_)
for shp, k in LINKS:
    if k in KEY: shp.click_action.target_slide = KEY[k]
print("unresolved links:", sorted({k for _, k in LINKS if k not in KEY}))
prs.save(D / "Project2_Framework_EN.pptx")
print("pptx ok", len(SLIDES), "slides")
