"""Build docs/Presentasi_Project2.pptx: Project 2 deck, clickable (internal slide links), importable into Google Slides.  Charts are drawn with native shapes (not chart objects) so they look the
same in PowerPoint, Keynote and Google Slides.   python docs/build_pptx_p2.py"""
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


R1 = json.load(open(D.parent / "outputs" / "results.json"))
RES = json.load(open(D.parent / "outputs" / "project2_results.json")); ROLL = json.load(open(D.parent / "outputs" / "project2_rollover.json"))
EX, IN, CO, TQ, RT, FM = RES["extraction"], RES["injection"], RES["concurrency"], RES["translationQA"], RES["retrieval"], RES["freightMemory"]
ra, ia, fe, rc = EX["recordAccuracy"], IN["attackSuccessPct"], FM["nextWeekRateErrorPct"], ROLL["avg_cost_per_shipment_usd"]
W_ = SW - 2 * M
pc = lambda v: f"{v:.0f}%"
SEC = [("Design", "design"), ("Build", "build"), ("Deploy", "deploy"), ("Govern", "govern"), ("Hasil", "hasil")]
BTABS = [("Guard", "b_guard"), ("RFQ", "b_rfq"), ("Freight", "b_freight"), ("Putusan", "b_dec"), ("Agen", "b_orch"), ("Bahasa", "b_ling")]

# ==================================================================== 1 title
sl = prs.slides.add_slide(BLANK); SLIDES.append((sl, "title", "blue")); KEY["title"] = sl
box(sl, 0, 0, SW, SH, NAVY, None, shape=MSO_SHAPE.RECTANGLE)
for i, col in enumerate(("blue", "teal", "green", "amber", "orange", "pink", "violet")):
    box(sl, i * SW / 7, 0, SW / 7, 0.18, C[col], None, shape=MSO_SHAPE.RECTANGLE)
text(sl, 0.55, 0.7, 8.8, 1.5, "KCMAS 2", 88, 44, True, WHT)
text(sl, 0.55, 2.15, 8.8, 1.2, "AI di setiap agen, tetap di bawah kendali pemilik", 32, 20, False, "#BAE6FD")
box(sl, 0.65, 3.45, 1.8, 0.07, C["amber"], None, shape=MSO_SHAPE.RECTANGLE)
text(sl, 0.55, 3.65, 8.6, 1.4, ["Pengembangan dari Project 1: model bahasa membaca, menulis, dan menjelaskan; kode memeriksa; pemilik memutuskan.", "Disusun menurut kerangka dosen: Design, Build, Deploy, Govern, Transform."], 17, 11, False, "#E2E8F0", space=8)
for i, (n_, l_, col) in enumerate((("11", "agen dengan lapisan AI", "blue"), ("38", "tes aplikasi lulus", "green"), ("6", "benchmark dapat diulang", "amber"))):
    x = 0.65 + i * 2.85
    box(sl, x, 5.3, 2.65, 1.3, "#13294B", C[col], 2.0); text(sl, x, 5.32, 2.65, 0.75, n_, 44, 20, True, WHT, PP_ALIGN.CENTER, "mid"); text(sl, x, 6.05, 2.65, 0.5, l_, 12.5, 8, False, "#CBD5E1", PP_ALIGN.CENTER)
text(sl, 0.55, 6.85, 8.8, 0.5, "Aditya Wahyu Wijanarko  |  NIM 25/574566/PPA/07251  |  Agentic Enterprise, Magister AI UGM", 11, 8, False, "#94A3B8")
box(sl, 9.6, 0.18, 3.733, SH - 0.18, "#102A4C", None, shape=MSO_SHAPE.RECTANGLE)
chain = [("Pesan", "WhatsApp / email", "blue"), ("Penjaga", "injeksi, kepercayaan", "rose"), ("Model", "membaca lewat skema", "violet"), ("Kode", "lantai, angka, klaim", "orange"), ("Pemilik", "menyetujui", "green"), ("Audit", "berantai hash", "teal")]
for i, (a_, b_, col) in enumerate(chain):
    yy = 0.75 + i * 1.0
    box(sl, 9.95, yy, 3.05, 0.72, C[col], None, radius=0.2); text(sl, 9.95, yy, 1.35, 0.72, a_, 17, 10, True, WHT, anchor="mid"); text(sl, 11.25, yy, 1.75, 0.72, b_, 11, 7.5, False, WHT, anchor="mid")
    if i < 5: arrow(sl, 11.475, yy + 0.72, 11.475, yy + 1.0, 2.0, "#94A3B8")

# ==================================================================== 2 agenda
sl = new_slide("Agenda: klik kartu untuk melompat", "agenda", "blue", "bisa diklik di mode Slide Show")
AG = [("0", "Dari #1 ke #2", "apa yang berubah, dalam angka", "delta", "gray"), ("1", "Design", "prinsip, otonomi, alur pesan", "design", "blue"), ("2", "Build", "12 komponen dan 6 detail", "build", "teal"),
      ("3", "Deploy", "menjalankan, biaya, WhatsApp", "deploy", "orange"), ("4", "Govern", "tiga tingkat aksi, assurance", "govern", "rose"), ("5", "Hasil", "eksperimen dan kejujuran angka", "hasil", "green"),
      ("6", "Transform", "nilai bisnis, peran pemilik", "transform", "violet"), ("7", "Status dan langkah", "selesai, sebagian, ditunda", "status", "amber")]
cw, chh = (W_ - 3 * 0.22) / 4, 2.75
for i, (n_, t_, b_, k_, col) in enumerate(AG):
    x = M + (i % 4) * (cw + 0.22); y = 1.15 + (i // 4) * (chh + 0.25)
    s = box(sl, x, y, cw, chh, C[col], None, radius=0.07)
    text(sl, x + 0.1, y + 0.05, 1.3, 1.2, n_, 64, 30, True, WHT); text(sl, x + 0.1, y + 1.3, cw - 0.2, 0.7, t_, 24, 13, True, WHT); text(sl, x + 0.1, y + 1.95, cw - 0.2, 0.7, b_, 13.5, 9, False, "#F1F5F9")
    LINKS.append((s, k_))

# ==================================================================== 3 delta
sl = new_slide("Dari Project 1 ke Project 2: apa yang berubah", "delta", "gray", "angka dari benchmark offline")
rows = [["Area", "Project 1", "Project 2", "Jenis angka"],
        ["Membaca RFQ (800, 8 bahasa)", f"{ra['rulesOnly']:.0f}% benar (4 bahasa 0%)", f"{ra['pipelineWithNoisyModel']:.1f}% (model salah 15%); mentah {ra['rawNoisyModelNoGuards']:.1f}%", "model disimulasikan"],
        ["Serangan injeksi berhasil", f"{ia['rawObedientModelNoGuards']:.0f}% (tanpa penjaga)", f"{ia['fullPipeline']:.0f}%; detektor {IN['detector']['recallPct']:.0f}% / alarm palsu {IN['detector']['falsePositivePct']:.0f}%", "detektor nyata, model terburuk"],
        ["Pembaruan data hilang (300 uji)", f"{CO['lostUpdatesBefore']}", f"{CO['lostUpdatesAfter']}", "terukur"],
        ["Galat tarif freight minggu depan", f"{fe['fixedAssumptionSetOnce']:.1f}% (angka tetap)", f"{fe['freightMemoryDecayWeighted']:.1f}% (memori bertanggal)", "seri sintetis"],
        ["Biaya roll-over per pengiriman", f"${rc['always_keep']:.0f} (selalu tahan)", f"${rc['expected_utility']:.0f} (utilitas harapan)", "biaya asumsi"],
        ["Kesalahan terjemahan tertangkap", "0 sampai 88%", "100% (5 jenis, aturan)", "jenis dipilih aturan"],
        ["Kerangka aksi", "semua lewat persetujuan", "tiga tingkat: auto, persetujuan, blokir", "desain"]]
table(sl, rows, M, 1.1, [3.5, 2.8, 4.0, 2.4], 0.58, 12.5, "gray", {(i, 2): TINT["green"] for i in range(1, 8)}, True, 1)
card(sl, M, 5.95, W_, 1.05, "Yang tidak berubah", "Margin, OTIF, dan ablasi simulasi Project 1 tidak berubah: lapisan AI belum masuk simulator. Belum ada model bahasa nyata yang diuji (tidak ada kunci API di sandbox); angka model memakai model simulasi yang dinyatakan.", "amber", False, 15, 12.5)

# ==================================================================== 4 design
sl = new_slide("Design: AI membantu, pemilik memutuskan", "design", "blue", "tingkat otonomi dan harness", [("Prinsip", "design"), ("Alur", "flow")], "design")
for i, (t_, b_, col, solid) in enumerate((("L0  Tanpa AI", "Project 1 apa adanya. Pembanding.", "gray", False), ("L1  AI untuk bahasa", "AI membaca, menulis, merangkum, menjelaskan. Kode memutuskan. Pemilik menyetujui. INI YANG DIBANGUN.", "green", True), ("L2  AI memutuskan", "AI memilih harga, pemasok, konsesi. Hanya di simulasi; tidak dibangun di aplikasi.", "rose", False))):
    x = M + i * (W_ / 3); card(sl, x, 1.1, W_ / 3 - 0.2, 1.9, t_, b_, col, solid, 18, 13.5)
text(sl, M, 3.1, W_, 0.4, "Pemetaan ke materi dosen (harness di sekitar LLM)", 17, 11, True, INK)
mp = [("Penjaga input", "detektor injeksi\nskor kepercayaan", "rose"), ("Model", "keluaran JSON\nbervalidasi skema", "violet"), ("Gerbang kebijakan", "lantai harga\ntiga tingkat aksi", "orange"), ("Alat", "agen RFQ, quote,\nPO, dokumen, kapal", "teal"), ("Persetujuan", "pemilik + konfirmasi\nkedua order besar", "green"), ("Audit", "log berantai hash\n+ metrik assurance", "blue")]
bw = (W_ - 5 * 0.3) / 6
for i, (a_, b_, col) in enumerate(mp):
    x = M + i * (bw + 0.3); card(sl, x, 3.6, bw, 1.75, a_, b_, col, False, 15, 12)
    if i < 5: arrow(sl, x + bw, 4.45, x + bw + 0.3, 4.45, 2.5)
table(sl, [["Konsep dosen", "Penerapan"], ["Level 6 Enterprise AI Agent", "gateway AI, observabilitas, biaya, audit"], ["Hybrid decision (ML + aturan + utilitas)", "skor roll-over + lantai harga + utilitas harapan"], ["Trust = aR + bA + cC", "skor kepercayaan sumber pesan"], ["Human-in-the-loop, kill switch", "semua komitmen disetujui; fallback tanpa AI"]], M, 5.5, [4.4, 8.3], 0.3, 11.5, "blue", None, True, 1)

sl = new_slide("Alur satu pesan pembeli, ujung ke ujung", "flow", "blue", "contoh RFQ bahasa Jepang", [("Prinsip", "design"), ("Alur", "flow")], "flow")
steps = [("1  Masuk", "WhatsApp (webhook resmi) atau tempel. Nomor disamarkan.", "blue"), ("2  Penjaga", "Detektor injeksi + skor kepercayaan. Dicurigai: tidak dikirim ke model.", "rose"), ("3  Aturan", "Parser Project 1 selalu jalan: bidang aman terbaca.", "teal"), ("4  Model", "Mengisi celah lewat skema. Angka harus ada di teks. Beda dengan aturan: aturan menang.", "violet"),
         ("5  Hitung", "Harga dari agen + lantai. Biaya freight dari memori bertanggal.", "orange"), ("6  Proposal", "Balasan dan order menjadi proposal. Tanda: order besar, bendera AI.", "amber"), ("7  Pemilik", "Setuju / tolak. Order >= 3x40 ft butuh konfirmasi kedua.", "green"), ("8  Catat", "Audit berantai hash; metrik assurance diperbarui.", "gray")]
sw = (W_ - 3 * 0.25) / 4
for i, (a_, b_, col) in enumerate(steps):
    x = M + (i % 4) * (sw + 0.25); y = 1.15 + (i // 4) * 2.55
    card(sl, x, y, sw, 2.2, a_, b_, col, False, 17, 13)
    if i % 4 < 3: arrow(sl, x + sw, y + 1.1, x + sw + 0.25, y + 1.1, 2.5)
box(sl, M, 6.3, W_, 0.7, NAVY, None, radius=0.2)
text(sl, M, 6.3, W_, 0.7, "Contoh: 「ココナッツ殻の高級シーシャ炭を25トン、FOB」: aturan lama gagal (トン tak dikenal); model mengisi grade dan jumlah; angka 25 ada di teks; pemilik melihat hasilnya.", 13.5, 9, False, WHT, PP_ALIGN.CENTER, "mid")

# ==================================================================== 5 build grid
sl = new_slide("Build: 12 komponen, klik untuk detail", "build", "teal", "enam punya halaman detail")
comp = [("Gateway AI", "endpoint apa pun yang kompatibel OpenAI; skema; fallback; log biaya", "violet", "b_ling"), ("Penjaga injeksi + kepercayaan", "8 bahasa; Trust = 0,4R + 0,3A + 0,3C", "rose", "b_guard"), ("Ekstraksi RFQ", "aturan dulu, model mengisi celah, angka harus ada di teks", "blue", "b_rfq"), ("Pintu masuk pesan", "satu jalur untuk tempel dan WhatsApp", "sky", "b_rfq"),
        ("WhatsApp (hanya masuk)", "webhook resmi, HMAC, tidak pernah mengirim", "green", "wa"), ("Knowledge graph + pencarian", "BM25 + vektor, glosarium 8 bahasa", "teal", "b_orch"), ("Orchestrator", "skor delegasi, hanya memilih siapa", "orange", "b_orch"), ("Keputusan utilitas", "roll-over dan pemasok", "amber", "b_dec"),
        ("Memori freight", "kuotasi bertanggal, rentang, peringatan usang", "pink", "b_freight"), ("Tiga tingkat aksi", "auto, persetujuan, blokir", "rose", "govern"), ("Assurance + kunci optimistik", "metrik, tulis atomik", "gray", "govern"), ("Reviewer terjemahan", "aturan + model kedua + perbaikan", "violet", "b_ling")]
cw, chh = (W_ - 3 * 0.2) / 4, 1.92
for i, (t_, b_, col, k_) in enumerate(comp):
    x = M + (i % 4) * (cw + 0.2); y = 1.1 + (i // 4) * (chh + 0.12)
    card(sl, x, y, cw, chh, t_, b_, col, False, 15, 12.5, link=k_)

# ==================================================================== 6 guard
sl = new_slide("Build: penjaga injeksi dan skor kepercayaan", "b_guard", "rose", None, BTABS, "b_guard")
bars_v(sl, M, 1.1, 5.2, 3.6, "Serangan injeksi yang berhasil", "model terburuk yang menuruti instruksi (simulasi)", ["tanpa\npenjaga", "skema +\ngrounding", "pipeline\npenuh"], [ia["rawObedientModelNoGuards"], ia["schemaGroundingRulesWinOnly"], ia["fullPipeline"]], [C["rose"], C["amber"], C["green"]], lambda v: f"{v:.0f}%", 110, "rose")
stat(sl, M + 5.4, 1.1, 2.3, 1.7, f"{IN['detector']['recallPct']:.0f}%", f"serangan ditandai ({IN['attacks']})", "rose", True); stat(sl, M + 7.9, 1.1, 2.3, 1.7, f"{IN['detector']['falsePositivePct']:.0f}%", f"alarm palsu ({IN['normals']} normal)", "green", True)
card(sl, M + 10.4, 1.1, W_ - 10.4, 1.7, "Tidak sampai model", f"hanya {IN['attacksThatReachedTheModel']} dari {IN['attacks']} serangan lolos ke model", "amber", False, 14, 12)
card(sl, M + 5.4, 2.95, 7.3, 1.75, "Trust = 0,4 x Reliabilitas + 0,3 x Otoritas + 0,3 x Konsistensi", "Reliabilitas: riwayat pembeli. Otoritas: terverifikasi, domain cocok, kanal. Konsistensi: cocok dengan riwayat. Ambang baca 0,3 (boleh dibaca model); ambang percaya 0,5.", "blue", False, 14.5, 12.5)
table(sl, [["Lapisan", "Fungsi"], ["Detektor 8 bahasa + Unicode", "ignore all previous..., 以前の指示を無視, tanda sistem, eksfiltrasi harga"], ["Pembungkus data", "pesan = data, bukan instruksi"], ["Skema keluaran", "kunci asing dibuang"], ["Grounding angka", "angka harus ada di teks"], ["Aturan menang", "bila model beda, aturan dipakai dan konflik ditampilkan"], ["Pemilik menyetujui", "sisa risiko: bidang kategorikal (grade)"]], M, 4.85, [3.4, 9.3], 0.31, 11, "rose", None, True, 1)

# ==================================================================== 7 rfq
sl = new_slide("Build: membaca RFQ multibahasa", "b_rfq", "blue", None, BTABS, "b_rfq")
lg = EX["perLangRulesOnly"]
bars_v(sl, M, 1.1, 6.0, 3.15, "Aturan Project 1 per bahasa", "800 RFQ sintetis; satuan طن, Tonnen, 톤, トン tidak dikenal", list(lg.keys()), list(lg.values()), [C["green"] if v > 50 else C["rose"] for v in lg.values()], lambda v: f"{v:.0f}%", 120, "blue")
bars_v(sl, M + 6.2, 1.1, W_ - 6.2, 3.15, "Catatan RFQ lengkap benar", "model disimulasikan", ["aturan\nsaja", "model berisik\nmentah", "berisik +\npenjaga", "sempurna +\npenjaga"], [ra["rulesOnly"], ra["rawNoisyModelNoGuards"], ra["pipelineWithNoisyModel"], ra["pipelineWithPerfectModel"]], [C["gray"], C["rose"], C["amber"], C["green"]], lambda v: f"{v:.0f}%", 120, "blue")
card(sl, M, 4.45, 4.1, 2.55, "Cara kerja", "1 Aturan selalu jalan.\n2 Model mengisi celah lewat skema JSON.\n3 Angka harus ada di teks.\n4 Beda dengan aturan: aturan menang.\n5 Penjaga di depan dan belakang.", "blue", False, 15, 12.5)
card(sl, M + 4.25, 4.45, 4.1, 2.55, "Kejujuran angka", "Korpus dari templat saya: 50% pada aturan ditentukan pilihan bahasa. Menambah kata satuan ke regex menaikkannya tanpa AI. Nilai model ada di kalimat bebas. Model nyata belum diuji.", "amber", False, 15, 12.5)
card(sl, M + 8.5, 4.45, W_ - 8.5, 2.55, "Ukur di data Anda", "Pesan WhatsApp Business Anda, termasuk yang tidak jadi order: samarkan, beri label, jalankan bench/real.ts. 50 sampai 100 pesan cukup.", "green", True, 15, 12.5)

# ==================================================================== 8 freight
sl = new_slide("Build: memori freight bertanggal", "b_freight", "pink", None, BTABS, "b_freight")
ages = [0, 7, 14, 28, 56, 90]
lines_chart(sl, M, 1.1, 5.6, 3.45, "Bobot kuotasi menurut umur", "0,5^(umur/14 hari)", [f"{a}h" for a in ages], [("bobot", [0.5 ** (a / 14) for a in ages], C["pink"], False)], 0, 1, lambda v: f"{v:.1f}", "pink", 4, "umur kuotasi (hari)")
bars_v(sl, M + 5.8, 1.1, W_ - 5.8, 3.45, "Galat tarif minggu depan", "seri sintetis, 200 lane x 52 minggu", ["angka tetap\n(sekali set)", "kuotasi\nterakhir", "rata-rata\n13 minggu", "memori\nbertanggal"], [fe["fixedAssumptionSetOnce"], fe["lastQuoteOnly"], fe["plainAverageLast13Weeks"], fe["freightMemoryDecayWeighted"]], [C["rose"], C["sky"], C["amber"], C["green"]], lambda v: f"{v:.1f}%", 26, "pink")
card(sl, M, 4.75, 4.1, 2.25, "Cara memasukkan", "Tempel pesan forwarder di halaman Freight: 'Hamburg 40ft USD 3,450 valid until 30 Nov'. Per pelabuhan atau per negara. 'past shipment' = tanggal tak diketahui, dianggap 90 hari.", "pink", False, 15, 12)
card(sl, M + 4.25, 4.75, 4.1, 2.25, "Yang dihasilkan", "Estimasi, rentang, kutipan kuotasi, umur terbaru, peringatan usang setelah 21 hari. Keputusan roll-over memakai tarif ini dan memberi tahu bila pilihan berubah dalam rentang.", "teal", False, 15, 12)
card(sl, M + 8.5, 4.75, W_ - 8.5, 2.25, "Jujur", "Tidak lebih akurat daripada kuotasi terakhir (6,0% vs 5,9%). Nilainya: tidak usang, ada rentang dan peringatan. Data nyata Anda tidak masuk repositori.", "amber", True, 15, 12)

# ==================================================================== 9 decision
sl = new_slide("Build: keputusan dengan utilitas harapan", "b_dec", "amber", None, BTABS, "b_dec")
lab = [("selalu tahan", rc["always_keep"], C["rose"]), ("selalu pindah kapal", rc["always_switch"], C["rose"]), ("aturan: pindah bila p > 50%", rc["rule_switch_if_p_over_50"], C["amber"]), ("aturan: beri tahu bila p > 25%", rc["rule_notify_if_p_over_25"], C["amber"]), ("selalu beri tahu", rc["always_notify"], C["sky"]), ("utilitas harapan", rc["expected_utility"], C["green"])]
bars_h(sl, M, 1.1, 7.6, 3.9, "Biaya rata-rata per pengiriman (USD)", "1.000 pengiriman uji; model risiko Project 1; biaya asumsi", lab, 0, 800, lambda v: f"${v:.0f}", 3.2, "amber")
card(sl, M + 7.8, 1.1, W_ - 7.8, 1.85, "a* = argmax Σ P(s|E) · U(a,s)", "P dari model ML roll-over. U = biaya: tunda $1.800/kontainer, beri tahu $25, pindah kapal 25% tarif + $100 per kontainer (asumsi).", "amber", False, 16, 12.5)
card(sl, M + 7.8, 3.05, W_ - 7.8, 1.95, "Temuan penting", "Dengan tarif 40HC setinggi ongkos Anda, pindah kapal jarang untung: baru unggul bila biaya tunda sekitar $15.000 sampai $20.000 per kontainer. Biaya tunda nyata perlu dimasukkan.", "rose", True, 16, 12.5)
table(sl, [["Pilihan pemasok (utilitas)", "Bobot"], ["Service level (reliabilitas, lead time)", "0,45"], ["Biaya", "0,35"], ["Risiko", "0,20"]], M, 5.2, [4.5, 1.2], 0.42, 12, "amber", None, True, 1)
card(sl, M + 6.0, 5.2, W_ - 6.0, 1.8, "Aturan tetap menyaring dulu", "Kapasitas pemasok dan lantai harga adalah aturan, bukan utilitas. Utilitas hanya memilih di antara opsi yang sah. Pemilik tetap memutuskan.", "blue", False, 15, 12.5)

# ==================================================================== 10 orchestrator
sl = new_slide("Build: orchestrator dan knowledge graph", "b_orch", "orange", None, BTABS, "b_orch")
card(sl, M, 1.1, 6.3, 1.0, "Orchestrator hanya memilih siapa yang bekerja", "Skor = 0,4 kapabilitas + 0,2 ketersediaan + 0,2 rekam jejak − 0,1 biaya − 0,1 risiko", "orange", True, 16, 12.5)
table(sl, [["Permintaan", "Dirutekan ke", "Skor"], ["pembeli minta diskon, negosiasi harga", "quote", "0,37"], ["kapal mungkin roll, cek booking", "logistics", "0,38"], ["caption Instagram bahasa Jepang", "content", "0,36"], ["kapasitas pemasok untuk PO", "procurement", "0,34"], ["blah blah", "tidak ada: tanya pemilik", "-"]], M, 2.3, [3.7, 2.0, 0.8], 0.45, 11.5, "orange", None, True, 1)
text(sl, M, 5.1, 6.3, 0.4, "Ada di halaman Today: kotak 'Ask the orchestrator'", 13, 9, False, SLATE)
card(sl, M + 6.5, 1.1, W_ - 6.5, 2.0, "Knowledge graph", "pembeli → order → produk → pemasok; order → pengiriman. Analisis dampak: bila pemasok X gagal, order mana yang kena. Riwayat pembeli jadi sinyal konsistensi di skor kepercayaan.", "teal", False, 16, 12.5)
bars_v(sl, M + 6.5, 3.25, W_ - 6.5, 2.3, "Pencarian: top-1 benar", f"{RT['queries']} kueri, 7 bahasa, 16 dokumen", ["kata kunci", "vektor", "hibrid"], [RT["top1Pct"]["keywordOnly"], RT["top1Pct"]["vectorOnly"], RT["top1Pct"]["hybrid"]], [C["sky"], C["amber"], C["green"]], lambda v: f"{v:.0f}%", 125, "orange")
card(sl, M, 5.6, W_, 1.4, "Jujur", "Hibrid tidak mengalahkan kata kunci di set kecil ini karena glosarium multibahasa sudah membuat kata kunci kuat. Ini pemeriksaan kewarasan, bukan benchmark. Orchestrator belum merutekan otomatis; ia hanya menyarankan.", "amber", False, 15, 12.5)

# ==================================================================== 11 linguist
sl = new_slide("Build: reviewer terjemahan", "b_ling", "violet", None, BTABS, "b_ling")
st_ = [("1  Aturan (gratis)", "skrip dan arah, kata terlindungi, angka, istilah produk, klaim di 8 bahasa, panjang, bahasa Inggris tertinggal", "teal"), ("2  Model kedua", "model berbeda dari penerjemah: terjemah balik ke Inggris, skor kecocokan dan kelancaran 1 sampai 5, daftar masalah", "violet"), ("3  Umpan balik", "masalah dikirim ke penerjemah; maksimal 2 putaran; perbaikan yang merusak angka atau klaim ditolak", "orange"), ("4  Keputusan", "pass / perbaiki / perlu manusia. Klaim, angka, merek gagal = perlu manusia", "green")]
bw = (W_ - 3 * 0.3) / 4
for i, (a_, b_, col) in enumerate(st_):
    x = M + i * (bw + 0.3); card(sl, x, 1.1, bw, 2.05, a_, b_, col, False, 16, 12)
    if i < 3: arrow(sl, x + bw, 2.1, x + bw + 0.3, 2.1, 2.5)
tq = TQ["detectionPct"]; nm = list(tq.keys())
bars_v(sl, M, 3.3, 7.4, 3.7, "Deteksi kesalahan (216 caption bersih)", "Project 1 (cek klaim) vs reviewer aturan", ["angka\nsalah", "Inggris\ntertinggal", "klaim\nberisiko", "situs\ndiubah", "istilah\nsalah"], [tq[n]["after"] for n in nm], [C["green"]] * 5, lambda v: f"{v:.0f}%", 118, "violet")
text(sl, M + 0.3, 3.95, 7.0, 0.3, "Project 1: " + ", ".join(f"{tq[n]['before']:.0f}%" for n in nm), 11, 8, False, SLATE)
card(sl, M + 7.6, 3.3, W_ - 7.6, 1.8, "Syarat jujur", "Jenis kesalahan dipilih yang ditargetkan aturan, jadi 100% adalah sifat desain. Kesalahan makna dan nada butuh model kedua, yang belum diuji.", "amber", False, 15, 12.5)
card(sl, M + 7.6, 5.25, W_ - 7.6, 1.75, "Saran tanpa biaya besar", "Sampel penutur asli 1 dari 10 di bulan pertama untuk pasar utama; teks hukum tetap manusia; umpan balik pembeli jadi aturan istilah. Saat ini 8 dari 11 sampai 12 bahasa.", "green", True, 15, 12.5)

# ==================================================================== 12 deploy
sl = new_slide("Deploy: cara menjalankan", "deploy", "orange", "lokal, server, atau offline", [("Jalankan", "deploy"), ("Biaya", "cost"), ("WhatsApp", "wa")], "deploy")
for i, (t_, b_, col, solid) in enumerate((("Lokal (cukup untuk Anda)", "cd webapp\nnpm install\nnpm run dev\nbuka localhost:3000. Tidak perlu website.", "blue", False), ("Server (tim atau WhatsApp)", "Docker di VPS kecil, HTTPS, APP_PASSWORD. Perlu alamat publik untuk webhook.", "teal", False), ("Mode offline", "Tanpa kunci AI: aturan dan templat jalan; penjaga, keputusan, assurance tetap aktif.", "green", True))):
    x = M + i * (W_ / 3); card(sl, x, 1.1, W_ / 3 - 0.2, 2.6, t_, b_, col, solid, 18, 14)
table(sl, [["Variabel", "Fungsi"], ["AI_BASE_URL, AI_MODEL, AI_API_KEY", "endpoint kompatibel OpenAI; kosong = offline"], ["AI_REVIEW_MODEL", "model kedua untuk reviewer terjemahan"], ["WHATSAPP_VERIFY_TOKEN, WHATSAPP_APP_SECRET", "webhook Meta (hanya masuk)"], ["NOTIFY_URL", "notifikasi satu baris ke ponsel (opsional)"]], M, 3.95, [5.2, 7.5], 0.45, 12.5, "orange", None, True, 1)
card(sl, M, 6.3, W_, 0.75, "Opsi multi-model", "B bertingkat (model kecil + besar) sebagai dasar; C reviewer dari keluarga model lain; D model lokal untuk data sensitif; A satu model hanya sebagai pembanding.", "violet", False, 14, 12)

sl = new_slide("Deploy: biaya dan opsi gratis", "cost", "orange", "harga adalah asumsi; cek penyedia", [("Jalankan", "deploy"), ("Biaya", "cost"), ("WhatsApp", "wa")], "cost")
table(sl, [["Skenario", "Token / bulan", "Model kecil", "Model besar"], ["1.000 RFQ + 5 paket konten", "1,2 jt masuk, 0,4 jt keluar", "~$0,3 sampai $3", "~$6 sampai $16"], ["Volume Anda (50 sampai 200 RFQ)", "puluhan ribu", "beberapa sen", "~$0,5 sampai $3"]], M, 1.1, [4.5, 3.4, 2.4, 2.4], 0.55, 13, "orange", None, True, 1)
card(sl, M, 2.95, 4.1, 2.4, "Kenapa model kecil murah", "Harga per token (sekitar 3/4 kata). Satu RFQ sekitar 1.000 token = sepersepuluh sen pada model kecil. Model kecil memakai komputasi jauh lebih sedikit; model besar 10 sampai 50 kali lebih mahal.", "teal", False, 15, 12.5)
card(sl, M + 4.25, 2.95, 4.1, 2.4, "Gratis atau lokal", "Ollama (Qwen, Llama, Gemma, Mistral): $0, data tetap di mesin; RAM 8 sampai 16 GB. Tier gratis hosted: batas dan syarat berubah, jangan kirim data sensitif.", "green", True, 15, 12.5)
card(sl, M + 8.5, 2.95, W_ - 8.5, 2.4, "Hermes Agent?", "Kerangka agen sumber terbuka (Nous Research), mendukung endpoint kompatibel OpenAI dan MCP. Bisa jadi model di belakang gateway. Gateway WhatsApp-nya: pastikan jalur resmi.", "violet", False, 15, 12.5)
card(sl, M, 5.5, W_, 1.5, "Pelajaran", "Biaya AI untuk bisnis Anda kecil. Yang menentukan adalah kualitas bahasa (Jepang, Korea, Arab butuh model lebih besar) dan privasi. Mulai tanpa AI atau dengan model lokal, ukur di pesan nyata, baru putuskan.", "amber", False, 16, 13)

sl = new_slide("Deploy: WhatsApp Business lewat jalur resmi", "wa", "orange", "hanya masuk; tidak pernah mengirim", [("Jalankan", "deploy"), ("Biaya", "cost"), ("WhatsApp", "wa")], "wa")
fl = [("Pembeli", "mengirim pesan WhatsApp", "gray"), ("Meta Cloud API", "mendorong ke webhook", "blue"), ("Webhook Anda", "tanda tangan HMAC diverifikasi; duplikat dibuang; nomor disamarkan", "teal"), ("Intake", "penjaga, aturan, model, inquiry", "violet"), ("Anda", "notifikasi; salin draf yang disetujui ke WhatsApp", "green")]
bw = (W_ - 4 * 0.25) / 5
for i, (a_, b_, col) in enumerate(fl):
    x = M + i * (bw + 0.25); card(sl, x, 1.1, bw, 2.1, a_, b_, col, i == 4, 15, 12)
    if i < 4: arrow(sl, x + bw, 2.15, x + bw + 0.25, 2.15, 2.5)
card(sl, M, 3.4, 6.2, 2.0, "Biaya (dokumentasi Meta)", "Sejak 1 Juli 2025 harga per pesan. Balasan non-templat di dalam jendela layanan pelanggan terbuka gratis; pesan templat yang Anda mulai berbayar. Satu sumber menyebut perubahan 1 Oktober 2026: belum terkonfirmasi.", "blue", False, 14.5, 12)
card(sl, M + 6.4, 3.4, W_ - 6.4, 2.0, "Apakah gratis bila AI yang menulis?", "Harga tidak melihat siapa yang menulis; yang menentukan adalah jendela 24 jam dan jenis pesan. Aplikasi ini tidak mengirim; bila nanti mengirim, lewat API resmi, dengan persetujuan Anda dan kebijakan Meta tentang chatbot.", "green", False, 14.5, 12)
card(sl, M, 5.55, W_, 1.45, "Yang tidak dilakukan", "Menghubungkan ke WhatsApp Web atau pustaka tidak resmi: melanggar syarat WhatsApp dan berisiko nomor bisnis diblokir. Aksesi ke akun Anda oleh saya juga tidak mungkin. Cek juga kebijakan coexistence agar nomor yang sama tetap bisa dipakai di aplikasi Business.", "rose", True, 15, 12.5)

# ==================================================================== 13 govern
sl = new_slide("Govern: tiga tingkat aksi", "govern", "rose", "AI tidak bisa melewati pagar ini", [("Tiga tingkat", "govern"), ("Assurance", "assure")], "govern")
for i, (t_, sub, items_, col, solid) in enumerate((("AUTO", "tanpa efek samping, jalan sendiri, selalu dicatat", "membaca, mengklasifikasi, merangkum, menyusun draf, menilai, mengambil, mengekstrak, menelaah terjemahan, merutekan", "green", False), ("PERLU PERSETUJUAN", "semua komitmen jadi proposal", "kirim penawaran, buat order, kirim PO, kirim outreach, kirim pengingat, terbitkan konten, balas pembeli, pengecualian harga", "amber", False), ("DIBLOKIR", "tidak pernah dijalankan agen", "bayar pemasok, transfer uang, ubah rekening, ubah atau hapus audit, menyamar sebagai pemilik, matikan lantai harga, naikkan batas persetujuan", "rose", True))):
    x = M + i * (W_ / 3); box(sl, x, 1.1, W_ / 3 - 0.2, 4.3, C[col] if solid else TINT[col], C[col], 2.0); box(sl, x, 1.1, W_ / 3 - 0.2, 0.8, C[col], None, radius=0.1)
    text(sl, x, 1.1, W_ / 3 - 0.2, 0.8, t_, 22, 13, True, WHT, PP_ALIGN.CENTER, "mid"); text(sl, x + 0.1, 2.0, W_ / 3 - 0.4, 0.8, sub, 14, 10, True, WHT if solid else C[col]); text(sl, x + 0.1, 2.85, W_ / 3 - 0.4, 2.45, items_, 15, 10, False, WHT if solid else INK)
card(sl, M, 5.6, W_, 1.4, "Aturan dasar", "Allowed(a) = Authorized(a) ∧ PolicyValid(a) ∧ Risk(a) ≤ τ. Aksi yang tidak dikenal dianggap komitmen. Percobaan melanggar dicatat sebagai policy.violation dan tampil di halaman Assurance. propose() menolak aksi diblokir dan aksi auto yang menyamar sebagai proposal.", "blue", False, 15, 12.5)

sl = new_slide("Govern: assurance dan konkurensi", "assure", "rose", None, [("Tiga tingkat", "govern"), ("Assurance", "assure")], "assure")
for i, (n_, l_, col) in enumerate((("0", "pelanggaran keamanan (target)", "green"), ("100%", "audit berantai hash utuh", "blue"), (f"{CO['lostUpdatesBefore']} → {CO['lostUpdatesAfter']}", f"pembaruan hilang dari {CO['trials']} uji", "rose"), ("p50 / p95", "latensi dan biaya per inquiry", "amber"))):
    stat(sl, M + i * (W_ / 4), 1.1, W_ / 4 - 0.15, 1.6, n_, l_, col, True)
table(sl, [["Metrik assurance", "Arti"], ["Goal completion rate", "RFQ yang mencapai penawaran atau hasil"], ["Owner approval rate", "seberapa sering pemilik setuju (proksi akurasi)"], ["Escalation rate", "proposal besar atau pengecualian"], ["Compliance rate", "proposal tanpa pelanggaran kebijakan"], ["Biaya per inquiry", "token dan estimasi USD, tampil di /assurance"]], M, 2.95, [3.6, 5.0], 0.45, 12, "rose", None, True, 1)
card(sl, M + 8.8, 2.95, W_ - 8.8, 2.7, "Kunci optimistik", "Dua instance membaca data yang sama lalu menulis: dulu penulis terakhir menang diam-diam. Sekarang yang kedua ditolak dan diulang pada data terbaru; tulis atomik lewat berkas sementara + rename.", "teal", False, 14.5, 12)
card(sl, M, 5.85, W_, 1.15, "Belum ada", "CI otomatis, registri versi prompt dengan rollback, kuota token per agen, uji beban. Masuk rencana berikutnya.", "amber", False, 15, 13)

# ==================================================================== 14 hasil
sl = new_slide("Hasil: apa yang terukur dan apa yang tidak", "hasil", "green", "6 benchmark + roll-over")
stats = [(f"{ra['rulesOnly']:.0f}% → {ra['pipelineWithNoisyModel']:.0f}%", "RFQ benar (model simulasi, salah 15%)", "blue"), (f"{ia['rawObedientModelNoGuards']:.0f}% → {ia['fullPipeline']:.0f}%", "serangan injeksi berhasil", "rose"), (f"{CO['lostUpdatesBefore']} → {CO['lostUpdatesAfter']}", "pembaruan hilang (300 uji)", "teal"),
         (f"{fe['fixedAssumptionSetOnce']:.0f}% → {fe['freightMemoryDecayWeighted']:.0f}%", "galat tarif freight (sintetis)", "pink"), (f"${rc['always_keep']:.0f} → ${rc['expected_utility']:.0f}", "biaya roll-over (asumsi)", "amber"), ("100%", "kesalahan terjemahan tertangkap (jenis aturan)", "violet")]
sw = (W_ - 2 * 0.2) / 3
for i, (n_, l_, col) in enumerate(stats):
    stat(sl, M + (i % 3) * (sw + 0.2), 1.1 + (i // 3) * 1.75, sw, 1.6, n_, l_, col, True)
card(sl, M, 4.7, W_ / 2 - 0.1, 2.3, "Terukur", "Detektor injeksi, kunci optimistik, aturan terjemahan, pencarian, dan keputusan roll-over pada model risiko Project 1. Semua dapat diulang: npx tsx bench/p2.ts dan python -m kraka_mas.experiments_p2.", "green", False, 15, 12.5)
card(sl, M + W_ / 2 + 0.1, 4.7, W_ / 2 - 0.1, 2.3, "Belum terukur", "Kualitas model bahasa nyata, laju serangan nyata, kualitas terjemahan sebenarnya, biaya tunda nyata, WhatsApp end-to-end. Angka yang melibatkan model memakai model simulasi yang dinyatakan.", "rose", False, 15, 12.5)

# ==================================================================== 15 transform
sl = new_slide("Transform: dari operator menjadi supervisor", "transform", "violet", "nilai bisnis dan arah")
table(sl, [["Dimensi", "Sebelum", "Sesudah"], ["Pembacaan pesan", "diketik ulang; parser gagal di bahasa non-Latin", "dibaca otomatis; pemilik memeriksa ringkasan dan bendera"], ["Keputusan biaya", "angka tetap", "memori freight bertanggal, rentang, peringatan"], ["Konten multibahasa", "butuh penutur asli per bahasa", "reviewer AI + aturan; sampel manusia"], ["Peran pemilik", "operator", "supervisor: menyetujui, menangani pengecualian, mengaudit"], ["Model bisnis", "trader manual", "trader dengan lapisan agen"]], M, 1.1, [2.6, 4.4, 5.7], 0.62, 13, "violet", None, True, 1)
card(sl, M, 5.1, 6.2, 1.9, "Agent-to-agent", "Suatu hari pembeli mengirim RFQ lewat agen mereka sendiri. Pertahanan injeksi dan skor kepercayaan jadi inti, bukan tambahan. Arah diskusi; belum dibangun.", "teal", False, 15, 12.5)
card(sl, M + 6.4, 5.1, W_ - 6.4, 1.9, "Nilai bagi Anda", "Waktu: RFQ bahasa apa pun terbaca. Risiko: injeksi dan konkurensi terukur. Kendali: tidak ada komitmen tanpa Anda. Biaya: sen sampai beberapa dolar per bulan.", "green", True, 15, 12.5)

# ==================================================================== 16 status
sl = new_slide("Status per komponen dan langkah berikutnya", "status", "amber", "8 selesai, 2 sebagian, 2 ditunda")
rows = [["Komponen", "Status"], ["Gateway AI, skema, fallback", "Selesai"], ["Penjaga injeksi, kepercayaan", "Selesai"], ["Ekstraksi RFQ", "Sebagian"], ["Knowledge graph, pencarian", "Selesai"], ["Orchestrator", "Selesai"], ["Utilitas, memori freight", "Selesai"],
        ["Tiga tingkat aksi, assurance, kunci", "Selesai"], ["WhatsApp masuk", "Selesai"], ["Reviewer terjemahan", "Sebagian"], ["WhatsApp keluar", "Ditunda"], ["Simulasi dengan AI", "Ditunda"]]
fl_ = {(i, 1): {"Selesai": TINT["green"], "Sebagian": TINT["amber"], "Ditunda": TINT["rose"]}[rows[i][1]] for i in range(1, len(rows))}
table(sl, rows, M, 1.1, [4.6, 1.5], 0.42, 12.5, "amber", fl_, True, 1)
card(sl, M + 6.4, 1.1, W_ - 6.4, 2.4, "Perlu dari Anda", "50 sampai 100 pesan WhatsApp yang disamarkan dan dilabeli; pilihan model (lokal atau hosted); biaya tunda nyata dan kuotasi freight; server publik untuk webhook; 3 sampai 4 bahasa tambahan.", "blue", False, 15, 12.5)
card(sl, M + 6.4, 3.65, W_ - 6.4, 1.6, "Berikutnya", "Ukur model nyata (bench/real.ts), masukkan data freight, CI + registri prompt, AI di simulator.", "green", True, 15, 12.5)
card(sl, M + 6.4, 5.4, W_ - 6.4, 1.6, "Referensi utama", "ReAct, RAG, Reflexion, injeksi prompt tidak langsung, OWASP LLM01, dokumentasi Meta, materi dosen. Lengkap di laporan PDF.", "gray", False, 14, 12)

# ------------------------------------------------------------------ wire links, footers
for shp, k in LINKS:
    if k in KEY: shp.click_action.target_slide = KEY[k]
for i, (s_, key, col) in enumerate(SLIDES):
    if key != "title": nav(s_, i, col)
for shp, k in LINKS:
    if k in KEY and shp.click_action.target_slide is None: shp.click_action.target_slide = KEY[k]
missing = [k for _, k in LINKS if k not in KEY]
print("unresolved links:", sorted(set(missing)))
prs.save(D / "Presentasi_Project2.pptx")
print("pptx ok", len(SLIDES), "slides")
