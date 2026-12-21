# -*- coding: utf-8 -*-
"""產生 docs/03_口頭報告簡報.pptx（17 頁、16:9 霓虹風格，每頁含備忘稿）。"""
import re
from pathlib import Path

from lxml import etree
from PIL import Image
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml.ns import qn
from pptx.util import Inches as I
from pptx.util import Pt

ROOT = Path(__file__).resolve().parents[2]
DOCS = ROOT / "docs"
SHOTS = ROOT / "screenshots"
ASSETS = DOCS / "assets"

FONT = "Microsoft JhengHei"
MONO = "Consolas"
TOTAL = 18

BG = "07061A"
PANEL = "0F0D2E"
PANEL2 = "17143F"
PANEL3 = "1D1A4D"
LINE = "2B2860"
CYAN = "5CF6FF"
PINK = "FF4FD8"
YELLOW = "FFE66D"
GREEN = "6DFFCF"
VIOLET = "8F8BFF"
ORANGE = "FFB347"
WHITE = "F2F6FF"
MUTED = "A9B2DC"
DIM = "7F88BC"
RED = "FF5B84"
DARK = "07061A"

SW, SH = 13.333, 7.5
ALIGN = {"left": PP_ALIGN.LEFT, "center": PP_ALIGN.CENTER, "right": PP_ALIGN.RIGHT}
ANCHOR = {"top": MSO_ANCHOR.TOP, "middle": MSO_ANCHOR.MIDDLE, "bottom": MSO_ANCHOR.BOTTOM}


def rgb(h):
    return RGBColor.from_string(h)


# ---------------------------------------------------------------- 低階工具
def style_run(run, size=14, color=WHITE, bold=False, font=FONT, spc=None):
    f = run.font
    f.size = Pt(size)
    f.bold = bold
    f.name = font
    f.color.rgb = rgb(color)
    rPr = run._r.get_or_add_rPr()
    if spc is not None:
        rPr.set("spc", str(int(spc * 100)))
    for tag in ("a:ea", "a:cs"):
        el = rPr.find(qn(tag))
        if el is None:
            el = etree.SubElement(rPr, qn(tag))
        el.set("typeface", font)


def R(text, size=14, color=WHITE, bold=False, font=FONT, spc=None):
    return (text, {"size": size, "color": color, "bold": bold, "font": font, "spc": spc})


def P(*runs, align="left", before=0, after=0, line=1.15):
    return {"runs": list(runs), "align": align, "before": before, "after": after, "line": line}


RICH_RE = re.compile(r"(\*\*.+?\*\*|`[^`]+`)")


def rich(text, size, color=WHITE, bold_color=None, code_color=YELLOW, bold=False):
    out = []
    bold_color = bold_color or WHITE
    for tok in RICH_RE.split(text):
        if not tok:
            continue
        if tok.startswith("**") and tok.endswith("**") and len(tok) > 4:
            out.append(R(tok[2:-2], size, bold_color, True))
        elif tok.startswith("`") and tok.endswith("`") and len(tok) > 2:
            out.append(R(tok[1:-1], size - 0.8, code_color, True, font=MONO))
        else:
            out.append(R(tok, size, color, bold))
    return out


def fill_solid(shape, color, alpha=None):
    shape.fill.solid()
    shape.fill.fore_color.rgb = rgb(color)
    if alpha is not None:
        srgb = shape._element.spPr.find(qn("a:solidFill")).find(qn("a:srgbClr"))
        a = etree.SubElement(srgb, qn("a:alpha"))
        a.set("val", str(int(alpha * 100000)))


def card(slide, x, y, w, h, fill=PANEL, line=LINE, radius=0.08, line_w=0.75, alpha=None, shape=MSO_SHAPE.ROUNDED_RECTANGLE):
    sh = slide.shapes.add_shape(shape, I(x), I(y), I(w), I(h))
    if shape == MSO_SHAPE.ROUNDED_RECTANGLE:
        sh.adjustments[0] = radius
    fill_solid(sh, fill, alpha=alpha)
    if line:
        sh.line.color.rgb = rgb(line)
        sh.line.width = Pt(line_w)
    else:
        sh.line.fill.background()
    sh.shadow.inherit = False
    return sh


def glow(slide, x, y, d, color, alpha=0.07):
    sh = slide.shapes.add_shape(MSO_SHAPE.OVAL, I(x), I(y), I(d), I(d))
    fill_solid(sh, color, alpha=alpha)
    sh.line.fill.background()
    sh.shadow.inherit = False
    return sh


def base(slide):
    fill = slide.background.fill
    fill.solid()
    fill.fore_color.rgb = rgb(BG)
    glow(slide, -1.8, -2.2, 6.6, CYAN, 0.07)
    glow(slide, 9.8, 4.5, 5.8, PINK, 0.06)
    glow(slide, 6.0, -2.9, 4.4, VIOLET, 0.05)


def bar(slide, x, y, w, h, color, alpha=None):
    sh = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, I(x), I(y), I(w), I(h))
    fill_solid(sh, color, alpha=alpha)
    sh.line.fill.background()
    sh.shadow.inherit = False
    return sh


def write_shape(shape, label, size=12, color=DARK, bold=True, font=FONT, align="center"):
    tf = shape.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_right = I(0.04)
    tf.margin_top = tf.margin_bottom = I(0.01)
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf.paragraphs[0]
    p.alignment = ALIGN[align]
    r = p.add_run()
    r.text = label
    style_run(r, size, color, bold, font)


def pill(slide, x, y, w, h, label, fill, text_color=DARK, size=11.5, bold=True, font=FONT,
         line=None, line_w=0.75, align="center", radius=0.5):
    sh = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, I(x), I(y), I(w), I(h))
    sh.adjustments[0] = radius
    fill_solid(sh, fill)
    if line:
        sh.line.color.rgb = rgb(line)
        sh.line.width = Pt(line_w)
    else:
        sh.line.fill.background()
    sh.shadow.inherit = False
    write_shape(sh, label, size, text_color, bold, font, align)
    return sh


def textbox(slide, x, y, w, h, paras, anchor="top", margins=(0, 0, 0, 0), wrap=True):
    tb = slide.shapes.add_textbox(I(x), I(y), I(w), I(h))
    tf = tb.text_frame
    tf.word_wrap = wrap
    tf.margin_left, tf.margin_right, tf.margin_top, tf.margin_bottom = [I(m) for m in margins]
    tf.vertical_anchor = ANCHOR[anchor]
    for i, para in enumerate(paras):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = ALIGN[para.get("align", "left")]
        p.space_before = Pt(para.get("before", 0))
        p.space_after = Pt(para.get("after", 0))
        p.line_spacing = para.get("line", 1.15)
        for text, opt in para["runs"]:
            r = p.add_run()
            r.text = text
            style_run(r, opt.get("size", 14), opt.get("color", WHITE), opt.get("bold", False),
                      opt.get("font", FONT), opt.get("spc"))
    return tb


def bullets(slide, x, y, w, h, items, size=15, color=WHITE, bullet_color=CYAN, glyph="▸",
            gap=8, line=1.3, bold_color=None):
    paras = []
    for it in items:
        runs = [R(glyph + "  ", size, bullet_color, True)] + rich(it, size, color, bold_color=bold_color or bullet_color)
        paras.append(P(*runs, after=gap, line=line))
    return textbox(slide, x, y, w, h, paras)


def header(slide, num, title):
    base(slide)
    pill(slide, 0.55, 0.43, 0.64, 0.34, f"{num:02d}", CYAN, DARK, size=12.5)
    textbox(slide, 1.34, 0.24, 11.4, 0.7, [P(R(title, 25, WHITE, True), line=1.0)], anchor="middle")
    bar(slide, 0.55, 1.03, 12.23, 0.014, "242250")
    bar(slide, 0.55, 1.015, 1.3, 0.036, CYAN)
    footer(slide, num)


def footer(slide, num):
    textbox(slide, 0.55, 7.08, 8.0, 0.28, [P(R("霓虹跑酷 NEON RUNNER ｜ Vibe Coding 期末專案", 9, DIM))])
    textbox(slide, 11.0, 7.08, 1.78, 0.28, [P(R(f"{num:02d} / {TOTAL}", 9, DIM), align="right")])


def notes(slide, text):
    slide.notes_slide.notes_text_frame.text = text


def label(slide, x, y, text, color=CYAN, size=12.5):
    return textbox(slide, x, y, 8.0, 0.32, [P(R(text, size, color, True))])


def pic(slide, path, x, y, w=None, h=None, frame=True, line="34316B"):
    iw, ih = Image.open(path).size
    if w is not None and h is None:
        h = w * ih / iw
    elif h is not None and w is None:
        w = h * iw / ih
    if frame:
        card(slide, x - 0.05, y - 0.05, w + 0.1, h + 0.1, fill="0B0A24", line=line, radius=0.03)
    p = slide.shapes.add_picture(str(path), I(x), I(y), I(w), I(h))
    p.line.color.rgb = rgb(line)
    p.line.width = Pt(0.75)
    return w, h


def code_card(slide, x, y, w, h, code, title=None, size=10.5, line_spacing=1.12, compact=False):
    card(slide, x, y, w, h, fill="0A0922", line=LINE, radius=0.04)
    ty = y + 0.16
    if title:
        if compact:
            textbox(slide, x + 0.24, y + 0.1, w - 0.4, 0.28, [P(R(title, 9.5, CYAN, True, font=MONO))])
            ty = y + 0.42
        else:
            pill(slide, x + 0.2, y + 0.16, min(w - 0.4, 0.14 + len(title) * 0.105 + 0.3), 0.32, title,
                 PANEL2, CYAN, size=10, font=FONT, line="2A3C6B")
            ty = y + 0.6
    lines = code.strip("\n").split("\n")
    paras = []
    for ln in lines:
        stripped = ln.strip()
        color = DIM if stripped.startswith("//") else ("B8C4F5" if stripped.startswith("#") else "DCE6FF")
        paras.append(P(R(ln if ln else " ", size, color, False, font=MONO), line=line_spacing))
    textbox(slide, x + 0.24, ty, w - 0.4, y + h - ty - 0.12, paras, wrap=False)


def stat_card(slide, x, y, w, h, lab, value, sub, accent, value_size=25):
    card(slide, x, y, w, h, fill=PANEL, line=LINE, radius=0.09)
    bar(slide, x, y + h - 0.055, w, 0.055, accent)
    textbox(slide, x + 0.16, y + 0.1, w - 0.3, 0.28, [P(R(lab, 11, MUTED, True))])
    textbox(slide, x + 0.15, y + 0.36, w - 0.28, 0.52, [P(R(value, value_size, accent, True), line=1.0)])
    textbox(slide, x + 0.16, y + 0.92, w - 0.28, 0.36, [P(R(sub, 10, DIM), line=1.1)])


def add_table(slide, x, y, col_widths, headers, rows, header_h=0.42, row_h=0.42,
              font=11.5, header_font=11, header_fill="1B1848", row_fills=("13002F", "181540"),
              header_color=CYAN, col_colors=None, bold_cols=None, center_cols=None, row_heights=None):
    nrows, ncols = len(rows) + 1, len(headers)
    widths = list(col_widths)
    row_heights = row_heights or [row_h] * len(rows)
    total_h = header_h + sum(row_heights)
    gf = slide.shapes.add_table(nrows, ncols, I(x), I(y), I(sum(widths)), I(total_h))
    table = gf.table
    tbl = gf._element.graphic.graphicData.tbl
    tblPr = tbl.tblPr
    tblPr.set("firstRow", "1")
    tblPr.set("bandRow", "0")
    sid = tblPr.find(qn("a:tableStyleId"))
    if sid is None:
        sid = etree.SubElement(tblPr, qn("a:tableStyleId"))
    sid.text = "{2D5ABB26-0587-4C30-8999-92F81FD0307C}"
    for j, cw in enumerate(widths):
        table.columns[j].width = I(cw)
    table.rows[0].height = I(header_h)
    for i in range(1, nrows):
        table.rows[i].height = I(row_heights[i - 1])
    bold_cols = bold_cols if bold_cols is not None else {0}
    center_cols = center_cols or set()

    def fill_cell(cell, text, size, color, bold, align, fill):
        cell.fill.solid()
        cell.fill.fore_color.rgb = rgb(fill)
        cell.margin_left = cell.margin_right = I(0.07)
        cell.margin_top = cell.margin_bottom = I(0.02)
        cell.vertical_anchor = MSO_ANCHOR.MIDDLE
        tf = cell.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.alignment = ALIGN[align]
        for text_run, opt in rich(str(text), size, color, bold_color=color, code_color=YELLOW, bold=bold):
            r = p.add_run()
            r.text = text_run
            style_run(r, opt["size"], opt["color"], opt["bold"], opt["font"])

    for j, hd in enumerate(headers):
        align = "center" if (j in center_cols or j == 0 or True) else "left"
        fill_cell(table.cell(0, j), hd, header_font, header_color, True, "center", header_fill)
    for i, row in enumerate(rows):
        fill = row_fills[i % len(row_fills)]
        for j, val in enumerate(row):
            color = (col_colors or {}).get(j, "E2E8FF")
            align = "center" if j in center_cols else "left"
            bold = j in bold_cols
            fill_cell(table.cell(i + 1, j), val, font, color, bold, align, fill)
    return gf


# ================================================================ 各頁
def slide_cover(prs):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    base(s)
    pill(s, 0.7, 0.58, 4.2, 0.38, "VIBE CODING 期末專案 ｜ 跑酷遊戲", PANEL2, CYAN, size=11.5, line="2A4A7A")
    textbox(s, 0.6, 1.08, 6.4, 1.32, [P(R("霓虹", 62, CYAN, True), R("跑酷", 62, PINK, True), line=1.0)])
    textbox(s, 0.7, 2.46, 6.2, 0.45, [P(R("N E O N   R U N N E R", 18, YELLOW, True, spc=1.0))])
    textbox(s, 0.7, 3.0, 5.95, 0.95, [
        P(R("六區機關＋環境陷阱、八種道具、金幣進化、角色時裝與天賦：", 13.4, "C9D6FF"), line=1.42),
        P(R("火山走天花板、雷雲待地面、金幣漲價，能換時裝與培育天賦！", 12.2, "C9D6FF"), line=1.45),
    ])
    bar(s, 0.7, 4.12, 1.35, 0.036, PINK)
    bar(s, 2.12, 4.135, 4.3, 0.012, LINE)
    textbox(s, 0.7, 4.34, 5.9, 1.85, [
        P(R("課程　", 11.5, DIM), R("Vibe Coding 程式設計實務", 13.5, WHITE, True), after=7),
        P(R("組員　", 11.5, DIM), R("李侑澂", 13.5, WHITE, True), R("　學號　", 11.5, DIM), R("411206120", 13.5, WHITE, True), after=7),
        P(R("指導老師　", 11.5, DIM), R("黃謝璋", 13.5, WHITE, True), after=7),
        P(R("2026 年 12 月　｜　第十二版（金幣漲價與天賦系統）｜　口頭報告約 12 分鐘", 10.4, MUTED)),
    ])
    # 遊戲 QR Code（連到 GitHub Pages 公開網址）
    card(s, 0.62, 5.64, 1.36, 1.36, fill="FFFFFF", line=CYAN, radius=0.06, line_w=1.5)
    pic(s, ASSETS / "qr-game.png", 0.70, 5.72, w=1.20, h=1.20, frame=False, line=CYAN)
    textbox(s, 2.18, 5.78, 4.15, 1.2, [
        P(R("掃 QR Code 馬上玩", 15.5, YELLOW, True), line=1.0, after=5),
        P(R("https://411206120.github.io/ParkourRunner/", 9.2, CYAN, True, font=MONO), line=1.0, after=4),
        P(R("手機掃描即可開啟遊戲　·　GitHub Pages 公開網址", 9.4, MUTED), line=1.1),
    ])
    pic(s, SHOTS / "03-harbor-swing-hook.png", 6.95, 1.5, w=5.85, frame=True, line="3A3770")
    textbox(s, 6.95, 5.5, 5.85, 0.34, [P(R("▲ 月夜港灣：擺盪吊鉤——六區專屬障礙、極限地形、金幣漲價與天賦系統", 10.0, DIM))])
    pill(s, 10.06, 6.1, 2.74, 0.42, "NEON RUNNER · v12", PANEL2, CYAN, size=10.5, line=LINE)
    notes(s, "開場（約 20 秒）：各位老師、同學好。我們的主題是跑酷遊戲，專案名稱是《霓虹跑酷 NEON RUNNER》。"
             "這是一款用原生 HTML5 Canvas 做出來的網頁跑酷遊戲：打開網址就能玩、不用安裝，所有畫面和音效都是程式即時產生的。"
             "畫面上也放了遊戲的 QR Code，手機掃描後就會開啟 GitHub Pages 的公開網址（https://411206120.github.io/ParkourRunner/），每個人都可以玩。"
             "第五版加入了與地圖連動的環境陷阱：沙塵暴只能按 ↑ 翻上天花板倒立通過，冰瀑隧道只能按 ↓ 壓扁鑽過，讓三顆鍵都有非用不可的時候。"
             "第六版把道具變成稀有但更有趣：間隔拉長到 3,600 到 5,600 像素，並新增彈簧鞋與雙倍金幣。"
             "第七版不只加道具，再新增三種玩法機制：吃到衝刺暴走就無敵向前衝、速度變 1.5 倍並撞碎一般障礙；連擊跨過 20 就觸發 6 秒金幣狂熱、每枚金幣再 ×2，可跟雙倍金幣疊成 ×4；在障礙邊緣 16 像素內擦身而過，還能拿極限閃避 +15。"
             "最新的第八版則替金幣加上用途：主選單新增金幣商店，可以用金幣買開局護盾、磁鐵強化和狂熱延長三種永久升級；在 GAME OVER 時也能花金幣原地復活，每局最多兩次，復活後 2.2 秒無敵。"
             "最新的第九版把地圖從四區擴充到六區：第五區「熔岩火山」地面全是岩漿，只能按 ↑ 走天花板；第六區「雷電雲海」則是相反設計，天花板布滿帶電雷雲，只能待在地面。另外新增第八種稀有道具「不死鳥之羽」，撿到後可以替你擋下一次致命一擊、原地重生。"
             "第十版讓金幣進化：不只有紅金色的誘惑金幣（+20 分，可能引誘你撞陷阱）、隨機金幣編隊、金幣雨和寶箱，還能穿過地面或天花板的發光地道口，騎進滿滿金幣與寶箱的「寶藏地道」，出口直接把你送到下一片地圖！"
             "第十一版則依回饋把金幣與地道減量：自由金幣只在部分空隙出現、地道口機率從 72% 降到 22%、寶藏地道變得更短更稀有；同時金幣商店新增四套只改外觀的角色時裝，可以用金幣兌換並按「穿上」立刻換色！"
             "最新的第十二版回應「金幣價格要提高、追加天賦系統、不然一把遊戲掉那麼多金幣根本沒地方用」：商店升級、時裝與復活全面漲價，商店改為天賦／永久升級／角色時裝三個分頁，並新增六種天賦各 5 級——聚寶磁場、點石成金、連擊大師、狂熱續航、幸運星、復活談判，全部升滿 24,000 金幣，而且只加能力與容錯、不破壞公平性！"
             "接下來我會依序說明動機、玩法、架構、核心技術、測試驗證、佈署，以及使用 Vibe Coding 與十一輪回饋改版的經驗。")


def slide_agenda(prs):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    header(s, 2, "報告大綱")
    items = [
        ("01", "背景與目標", "為什麼做跑酷遊戲？動機、目標與功能範圍", CYAN),
        ("02", "玩法與操作", "三顆鍵、六區專屬障礙＋環境陷阱＋八種道具＋三種技巧機制", PINK),
        ("03", "架構與核心技術", "模擬與渲染分離、40 種分區圖樣、火山／雷雲極限地形、公平性", VIOLET),
        ("04", "畫面與音效", "四區低飽和美術、環境陷阱、七種道具、飄浮文字與流線、Web Audio 合成", YELLOW),
        ("05", "測試與驗證", "145 個自動化測試、19 個公平性物理模擬、瀏覽器實測", GREEN),
        ("06", "佈署、回顧與展望", "零依賴靜態佈署、金幣商店與復活、Vibe Coding 經驗與展望", ORANGE),
    ]
    for i, (num, title, desc, color) in enumerate(items):
        col, row = i % 2, i // 2
        x = 0.55 + col * 6.28
        y = 1.3 + row * 1.78
        card(s, x, y, 5.98, 1.58, fill=PANEL, line=LINE, radius=0.08)
        bar(s, x, y + 0.22, 0.07, 1.14, color)
        textbox(s, x + 0.24, y + 0.22, 1.0, 1.1, [P(R(num, 32, color, True), line=1.0)], anchor="middle")
        textbox(s, x + 1.28, y + 0.28, 4.55, 0.42, [P(R(title, 19, WHITE, True))])
        textbox(s, x + 1.28, y + 0.76, 4.55, 0.7, [P(R(desc, 11.5, MUTED), line=1.28)])
    notes(s, "大綱（約 15 秒）：報告分成六個部分。先說明為什麼選跑酷，以及目標和範圍；接著介紹三顆鍵的玩法、六區專屬障礙、環境陷阱、火山與雷雲極限地形、八種稀有道具與三種技巧機制；"
             "第三部分是最核心的系統架構與技術，包括分區抽樣、動態機關、環境陷阱、火山與雷雲的極限地形、衝刺暴走、金幣狂熱與極限閃避；第四部分看畫面與音效；第五部分說明 145 個測試怎麼證明關卡一定過得了，也包含極限地形、金幣進化、地道與寶藏、金幣減量與時裝，以及第十二版天賦與漲價的測試；"
             "最後是佈署方式、Vibe Coding 的經驗，以及檢討與未來展望。")


def slide_background(prs):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    header(s, 3, "為什麼是跑酷遊戲？")
    label(s, 0.55, 1.24, "專案動機", CYAN)
    bullets(s, 0.55, 1.66, 5.75, 5.1, [
        "**遊戲簡單好上手**：單局 1–3 分鐘、以分數為目標，容易讓人上癮沉迷",
        "**五臟俱全的小專案**：涵蓋遊戲迴圈、物理、碰撞、生成、美術、音效、UI、存檔與佈署",
        "**很適合 Vibe Coding**：規則明確、回饋快速，八輪回饋就能快速改版",
        "**刻意不用遊戲引擎**：以原生 Canvas 練習底層，零依賴、免安裝，開網址就能玩",
    ], size=14.5, gap=11)
    label(s, 6.55, 1.24, "同類型作品", YELLOW)
    refs = [
        ("Temple Run（2011）", "3D 神廟逃亡，帶起手機跑酷的熱潮", PINK),
        ("Subway Surfers（2012）", "滑板、列車與高速節奏，長期穩居下載排行榜", YELLOW),
        ("Chrome Dino（2014）", "斷線小遊戲：單鍵跳躍、像素美術，證明「簡單也能上癮」", GREEN),
    ]
    for i, (name, desc, color) in enumerate(refs):
        y = 1.64 + i * 1.24
        card(s, 6.55, y, 6.23, 1.12, fill=PANEL, line=LINE, radius=0.08)
        bar(s, 6.55, y + 0.2, 0.07, 0.72, color)
        textbox(s, 6.8, y + 0.14, 5.8, 0.36, [P(R(name, 16, color, True))])
        textbox(s, 6.8, y + 0.55, 5.8, 0.48, [P(R(desc, 11.5, MUTED), line=1.25)])
    card(s, 6.55, 5.5, 6.23, 1.32, fill=PANEL2, line=YELLOW, radius=0.08)
    textbox(s, 6.8, 5.63, 5.8, 0.3, [P(R("本專案的命題", 11.5, YELLOW, True))])
    textbox(s, 6.8, 5.96, 5.8, 0.78, [P(R("把三顆鍵做出手感，每 1,200 公尺換一座有專屬危險的風景，關卡一定過得了，打開網址就能玩。", 14.5, WHITE, True), line=1.28)])
    notes(s, "背景與動機（約 40 秒）：跑酷遊戲的特色是遊戲簡單好上手、節奏快，容易讓人上癮沉迷。"
             "右邊三個代表作—Temple Run、Subway Surfers 和 Chrome Dino—都是這個類型的代表。"
             "我們選它不只是因為喜歡玩，更因為它麻雀雖小、五臟俱全：從遊戲迴圈、物理、碰撞、生成、平衡，到美術、音效、UI、存檔、佈署，一個小專案就能全部走一遍。"
             "而且它的回饋很快，非常適合用 Vibe Coding 的方式迭代：我們從只有跳躍和滑行，到天花板與壓扁，再到分區專屬障礙與動態機關、與地圖連動的環境陷阱，接著把道具稀有化並加入新道具，再來是衝刺暴走、金幣狂熱與極限閃避，接著是金幣商店與復活，最後是熔岩火山、雷電雲海與不死鳥之羽，總共改版八次。"
             "所以我們的命題是：把三顆鍵做出手感、每一區都有自己的危險、關卡一定過得了，而且打開網址就能玩。")


def slide_goals(prs):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    header(s, 4, "專案目標與功能範圍")
    label(s, 0.55, 1.24, "三大目標", CYAN)
    goals = [
        ("可玩的完整循環", "主選單 → 遊玩 → 暫停 → GAME OVER → 再挑戰", CYAN),
        ("可測試的品質", "145 個自動化測試＋19 個公平性物理模擬，全部通過", VIOLET),
        ("可分享的成品", "零依賴靜態網站，GitHub Pages／Netlify 一鍵佈署", GREEN),
    ]
    for i, (title, desc, color) in enumerate(goals):
        y = 1.66 + i * 1.6
        card(s, 0.55, y, 5.95, 1.4, fill=PANEL, line=LINE, radius=0.08)
        bar(s, 0.55, y + 0.22, 0.07, 0.96, color)
        textbox(s, 0.82, y + 0.2, 5.5, 0.4, [P(R(title, 18, color, True))])
        textbox(s, 0.82, y + 0.68, 5.45, 0.6, [P(R(desc, 12.5, MUTED), line=1.25)])
    textbox(s, 0.55, 6.5, 5.95, 0.35, [P(R("驗收原則：做得到、測得過、說得清楚", 11.5, DIM))])

    label(s, 6.78, 1.24, "MoSCoW 功能範圍", YELLOW)
    quads = [
        ("Must", CYAN, "本次必做", ["三顆鍵＋40 種分區圖樣", "四種動態機關＋四種環境陷阱", "火山／雷雲極限地形（相反設計）", "八種道具＋金幣商店／復活", "金幣漲價＋四套角色時裝＋六種天賦＋34 種音效"]),
        ("Should", VIOLET, "體驗加分", ["低飽和六區風景（每區 1,200m）", "翻轉／壓扁動畫、護盾泡泡", "操作說明卡與六區圖例", "16:9 響應式＋觸控按鈕"]),
        ("Could", YELLOW, "未來延伸", ["更多時裝與主動天賦（已有六種）", "難度選擇、每日挑戰", "線上排行榜、成就系統", "PWA 離線與更多區域"]),
        ("Won't", PINK, "本次不做", ["多人連線", "後端資料庫與帳號", "內購與原生 App", "（先聚焦單機完整體驗）"]),
    ]
    for i, (name, color, sub, items) in enumerate(quads):
        col, row = i % 2, i // 2
        x = 6.78 + col * 3.12
        y = 1.66 + row * 2.5
        card(s, x, y, 2.99, 2.34, fill=PANEL, line=LINE, radius=0.08)
        pill(s, x + 0.16, y + 0.14, 0.92, 0.3, name, color, DARK, size=10.5)
        textbox(s, x + 1.14, y + 0.15, 1.75, 0.3, [P(R(sub, 10, DIM, True))], anchor="middle")
        bullets(s, x + 0.14, y + 0.56, 2.72, 1.7, items, size=10.2, color="D6DDF8", bullet_color=color,
                glyph="•", gap=3.5, line=1.2, bold_color=color)
    notes(s, "目標與範圍（約 35 秒）：專案有三個目標：可玩的完整循環、可測試的品質、可分享的成品。"
             "為了避免範圍失控，我們用 MoSCoW 分級：Must 是三顆鍵動作、六區 40 種分區圖樣、四種動態機關與四種環境陷阱、火山與雷雲兩種極限地形（相反設計）、八種稀有道具（不死鳥之羽）與三種技巧機制、連擊、金幣商店（三種永久升級）、局內復活、第十版的隨機金幣編隊／誘惑金幣／金幣雨／寶箱／地道與寶藏地道／S～D 評價、第十一版的金幣與地道減量＋只改外觀的角色時裝、第十二版的金幣漲價＋六種天賦 × 5 級、流程與存檔、34 種音效；"
             "Should 是低飽和六區背景與天花板場景、翻轉與壓扁動畫、響應式與觸控；Could 是更多時裝與主動天賦、難度選擇、排行榜與 PWA；Won't 則明確排除多人連線與後端資料庫。"
             "這樣的好處是先把單機體驗做完整，再談擴充。")


def slide_gameplay(prs):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    header(s, 5, "怎麼玩？三顆鍵、六區專屬障礙、極限地形與八種道具")
    pic(s, SHOTS / "02-harbor-run.png", 0.55, 1.3, w=5.98, frame=True, line="3A3770")
    textbox(s, 0.55, 5.42, 6.0, 0.32, [P(R("▲ 月夜港灣：每 1,200 公尺換一區（六區一輪 7,200 公尺），六區各有專屬障礙、環境陷阱與極限地形", 9.6, DIM))])
    pill(s, 0.55, 5.86, 3.12, 0.46, "分數 = 距離 + 金幣×10 + 連擊/粉碎", PANEL2, YELLOW, size=10.2, line=LINE)
    pill(s, 3.79, 5.86, 2.74, 0.46, "速度 500→780；難度來自障礙", PANEL2, CYAN, size=10.2, line=LINE)
    textbox(s, 0.55, 6.46, 6.0, 0.4, [P(R("三條路線：地面站立（72px）／地面壓扁（30px）／天花板倒立（72px）", 11, "C4CEF2"))])
    rows = [
        ("Space", CYAN, "跳躍（長按更高）", "空中再按＝二段跳（約 378px）；倒立時往地板方向彈開再吸回"),
        ("↑ ／ W", VIOLET, "翻上天花板倒立", "倒立、反向重力；躲開地面障礙，但天花板有自己的危險"),
        ("↓ ／ S", YELLOW, "落地壓扁（30px）", "回到地面並壓扁，持續有效；穿過離地 58px 的障礙，按跳躍解除"),
        ("月夜港灣", CYAN, "吊鉤尖刺・貨櫃・擺盪吊鉤・輸送帶", "低空輸送帶需離地 401px：↓ 壓扁或 ↑ 天花板，跳不過"),
        ("暮色沙丘", ORANGE, "流沙坑・沙暴噴柱・岩壁・沙塵暴", "沙塵暴只能 ↑ 倒立，跳不過；噴柱休眠可過、噴發跳過"),
        ("霧之森林", GREEN, "滾木・荊棘・樹冠缺口・林間泥沼", "泥沼比流沙坑寬：長按跳過或 ↑；滾木要跳，疊荊棘跳更高"),
        ("極光雪原", VIOLET, "雷射閘・冰柱・夾層・冰瀑隧道", "冰瀑只能 ↓ 壓扁；冰柱落地後跳過，雙冰柱用二段跳"),
        ("熔岩火山", ORANGE, "火成岩尖刺・天花板裂縫・岩柱・熔岩吊鉤", "第五區：地面是岩漿，只能 ↑ 走天花板；專屬 6 種全是天花板圖樣"),
        ("雷電雲海", PINK, "高壓電閘・雷坑・蒸氣噴柱・避雷高塔・帶電藤蔓", "第六區（相反設計）：天花板帶電，只能待地面；↓ 壓扁鑽過電閘"),
    ]
    x, w = 6.78, 6.0
    for i, (key, color, title, desc) in enumerate(rows):
        y = 1.24 + i * 0.625
        card(s, x, y, w, 0.58, fill=PANEL, line=LINE, radius=0.1)
        pill(s, x + 0.14, y + 0.11, 1.78, 0.36, key, PANEL2, color, size=9.2, font=FONT, line="3A3770")
        textbox(s, x + 2.04, y + 0.02, 3.9, 0.28, [P(R(title, 11.4, WHITE, True))])
        textbox(s, x + 2.04, y + 0.28, 3.92, 0.3, [P(R(desc, 8.7, MUTED), line=1.05)])
    notes(s, "玩法與操作（約 60 秒）：操作只有三顆鍵。空白鍵是跳躍，長按跳更高，空中再按是二段跳，合計約 378 像素；"
             "↑ 是翻上天花板倒立，這時重力和跳躍方向相反，按跳會往地板方向彈開再吸回天花板；↓ 是回到地面並壓扁，高度只剩 30 像素，可以穿過離地 58 像素的障礙，按跳躍站起來解除；↑ 和 ↓ 共用 0.22 秒冷卻，空中也能直接切換。"
             "第五版最大的改變是每區多了一種與地形連動的環境陷阱：港灣的低空輸送帶離地 58 像素，只能 ↓ 壓扁鑽過或 ↑ 走天花板；暮色沙丘的沙塵暴從地面湧到 200 像素高，二段跳也碰不到頂，只能 ↑ 翻上天花板倒立，這就是「倒立」最派得上用場的地方；霧之森林的林間泥沼比流沙坑更寬，要長按跳過或走天花板；極光雪原的冰瀑隧道從天花板垂到離地 58 像素，只能 ↓ 壓扁。"
             "四種環境陷阱都不可粉碎，無敵星只能保護、不能撞碎。"
             "第六版把道具改成稀有但更有趣：第一個道具在 1,600 像素後出現，之後每 3,600 到 5,600 像素才出現一個，共八種——護盾擋一次；彈簧鞋 8 秒內可以三段跳；磁鐵 7 秒吸金幣；沙漏 6 秒減速；雙倍金幣 8 秒內每枚金幣算 2 枚；衝刺暴走 4 秒無敵向前衝；無敵星 6 秒撞碎一般障礙；不死鳥之羽替你擋一次死亡。連續吃金幣每 5 枚還有連擊加分。"
             "第七版再加三種玩法機制：第七種道具是衝刺暴走——吃到後四秒無敵向前衝，速度變 1.5 倍、一般障礙直接撞碎加 20 分、金幣自動吸過來；連擊數每跨過 20 就觸發六秒金幣狂熱，每枚金幣再算兩枚，跟雙倍金幣一起就是四倍；在障礙邊緣 16 像素內擦身而過但沒撞到，還能拿極限閃避加 15 分。"
             "第八版則替金幣加上用途：主選單的金幣商店用 120、150、180 金幣買開局護盾、磁鐵加 3 秒、狂熱加 2 秒三種永久升級，每項限購一次；死亡時可花 50 或 100 金幣復活同一局，最多兩次，復活後 2.2 秒無敵。"
             "第九版再把地圖擴充到六區：第五區熔岩火山地面全是岩漿，只能按 ↑ 走天花板；第六區雷電雲海是相反設計，天花板帶電，只能待在地面；兩區入口都有約 1 秒緩衝，看到提示再切換車道。"
             "第十版把金幣變成冒險：自由金幣改成隨機編隊；紅金色的誘惑金幣 +20 分、一半是障礙上方要冒險跳過的技巧餌、一半是貼著危險的陷阱餌；還有隨機降下的金幣雨、要小跳的寶箱；看到發光拱門就站對車道鑽進去——會騎進滿滿金幣與寶箱的寶藏地道，出口直達下一片地圖！"
             "第十一版再把節奏收斂：自由金幣只在 62% 的空隙出現 3 到 5 枚，誘惑金幣、金幣雨、寶箱與地道都變得更稀有，地道口機率只剩 22%；金幣商店新增四套只改外觀的角色時裝，讓金幣多了不影響公平性的去處。"
             "第十二版則把金幣的購買力下修、並給金幣一個長期目標：升級、時裝與復活全部漲價，商店改為天賦／永久升級／角色時裝三個分頁；六種天賦各 5 級——聚寶磁場、點石成金、連擊大師、狂熱續航、幸運星、復活談判——升級價 200 到 1,600 金幣，升滿要 24,000 金幣。天賦只增加能力與容錯，不改碰撞、跳躍或關卡結構。")


def slide_architecture(prs):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    header(s, 6, "系統架構：模擬與渲染分離")
    pic(s, ASSETS / "architecture.png", 1.42, 1.2, w=10.5, frame=True, line=LINE)
    textbox(s, 0.55, 6.52, 12.23, 0.4, [P(R("模擬層不碰 DOM／Canvas，可直接在 Node.js 以固定步長測試；事件驅動讓音效、粒子、HUD 與存檔彼此解耦。", 12, "C4CEF2"), align="center")])
    notes(s, "系統架構（約 50 秒）：這是整個專案最重要的設計決定—模擬與渲染分離。"
             "左邊是輸入層，把 Space、↑、↓ 和觸控按鈕轉成每幀的控制狀態；中間是純邏輯的模擬層，World、Player、Spawner 不碰任何 DOM 或 Canvas，只回傳事件，包含第三版新增的 flipCeiling 和 flatten；"
             "第四版在 World 多了動態機關的更新，在 Spawner 改成只抽目前背景的專屬圖樣；第五版再於 World 加入環境陷阱的碰撞（泥沼視同坑洞、三種標記為不可粉碎），Renderer 也多了四種環境陷阱的繪製；第六版再把道具首次等待改為 1,600 像素、間隔拉長到 3,600 到 5,600 像素；第七版則在 World 加上衝刺暴走的速度倍率、金幣狂熱的計時與門檻、極限閃避的 16 像素判定；第八版在 storage 加上金幣錢包與永久升級交易、在 World 加上 setUpgrades 與 revive，main.js 多了商店面板與復活按鈕；第九版在 World 加上 _zoneHazard 與 _resolveHit 處理火山岩漿與雷雲帶電，Player 的 takeHit() 多了不死鳥之羽的重生分支；第十版在 Spawner 多隨機金幣編隊、誘惑金幣、寶箱與地道口生成，World 多寶藏地道狀態機（_enterTunnel／_exitTunnel、出口傳送下一區）、誘惑金幣加成、金幣雨、寶箱與 rankFor() 評價，Player 完全沒有改動；第十一版更只改 config 的減量常數、Spawner 的機率條件、storage 的 buySkin／equipSkin、World 的 setSkin 與 Renderer 的時裝調色盤，Player 與碰撞依然一行都沒改；第十二版甚至只加資料驅動的規則：config 多 TALENT／TALENTS 與 reviveCostFor、storage 多 buyTalent 與 talents 清洗、Spawner 多一個 powerupScale 乘數、World 多 setTalents 與四段小公式（分數、連擊計時、狂熱時間、磁場半徑）、main.js 多三個分頁與復活折扣；碰撞與物理依舊一行未動。右邊 main.js 收到事件後，再分派給 Renderer 畫粒子、機關動畫、角色光環、金幣種類、寶箱、地道與飄浮文字、Audio 播音效、UI 更新 HUD，並在遊戲結束時呼叫 Storage 存檔。"
             "這樣做的好處是：遊戲規則可以直接在 Node.js 裡用固定步長測試，不需要開瀏覽器，也不用為了測試去改程式。")


def slide_loop(prs):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    header(s, 7, "核心技術①　雙車道物理與跳躍手感")
    code_card(s, 0.55, 1.28, 6.35, 3.72, """// 車道切換：↑ 天花板、↓ 落地壓扁（共用 0.22s 冷卻）
if (upPressed && (lane === 'ground' || !onGround)) {
  lane = 'ceiling'; y = CEILING_Y; vy = 0; onGround = true;
} else if (downPressed && (lane === 'ceiling' || !flat)) {
  lane = 'ground'; flat = true; y = GROUND_Y; vy = 0; onGround = true;
}
// 跳躍永遠「遠離目前表面」：地面往上、天花板往地板
this.vy = isCeiling ? -PLAYER.jumpVelocity : PLAYER.jumpVelocity;
// 重力方向反號：地面向下（+g）、天花板向上（−g）
this.vy += PLAYER.gravity * (isCeiling ? -1 : 1) * dt;
// 可變跳躍高度：放開跳躍鍵 → 截斷「遠離表面」的速度
if (!jumpHeld) this.vy = cut(this.vy);""",
              title="player.js（節錄）", size=9.9)
    tips = ["↑／↓ 共用 0.22 秒冷卻", "空中也能直接切換車道", "碰撞箱內縮：擦邊不算撞到", "壓扁持續有效，按跳解除"]
    for i, t in enumerate(tips):
        x = 0.55 + (i % 2) * 3.22
        y = 5.16 + (i // 2) * 0.82
        card(s, x, y, 3.13, 0.7, fill=PANEL, line=LINE, radius=0.12)
        textbox(s, x + 0.1, y + 0.08, 2.95, 0.54, [P(R(t, 11, "D6DDF8", True), align="center", line=1.1)], anchor="middle")

    stat_card(s, 7.15, 1.28, 2.78, 1.36, "單跳最高（地面＝天花板）", "212 px", "v² ÷ 2g = 1050² ÷ 5200", CYAN, value_size=24)
    stat_card(s, 10.1, 1.28, 2.68, 1.36, "二段跳合計", "約 378 px", "空中再跳一次，多 +166 px", VIOLET)
    stat_card(s, 7.15, 2.8, 2.78, 1.36, "落地壓扁", "30 px", "站立 72px；可穿過離地 58px 障礙", YELLOW, value_size=24)
    stat_card(s, 10.1, 2.8, 2.68, 1.36, "重力", "2,600", "px/s²；地面向下、天花板向上", PINK)
    bullets(s, 7.15, 4.38, 5.63, 2.5, [
        "**短按小跳、長按大跳**：放開跳躍鍵會把「遠離表面」的速度截斷到 420 px/s",
        "**二段跳只能在空中用一次**，落地或吸附天花板後重置",
        "**土狼時間 0.08 秒**、**跳躍緩衝 0.1 秒**：離開表面與落地前一刻都算數",
        "**天花板沿用同一套數值**，只是速度與重力反號；倒立單跳 212px、二段跳 378px",
    ], size=12, gap=5, line=1.24)
    notes(s, "雙車道物理與手感（約 55 秒）：主迴圈每幀先限制 dt，再依序消耗輸入、更新 World、處理事件、渲染；World 內再把 dt 夾在 1/30 秒避免穿牆。"
             "右邊是跳躍的數學：單跳初速 1050、重力 2600，最高就是 212px；空中再跳一次初速 930，可再多約 166px，合計約 378px。"
             "第三版最重要的設計，是把地面與天花板做成同一個 Player 的兩個車道：按 ↑ 就把 lane 設成 ceiling、腳底放到 y=120；按 ↓ 就回到地面並壓扁成 30px。"
             "跳躍方向永遠遠離目前表面，重力方向由車道決定，所以天花板跳躍的位移和地面完全對稱。"
             "手感上還有放開截斷、土狼時間 0.08 秒、跳躍緩衝 0.1 秒，以及 0.22 秒的車道切換冷卻；這些都只有幾行程式，也都有測試。第四版與第五版都沒有改動這套物理——沙塵暴需要離地 397 像素、低空輸送帶需要 401 像素，都大於二段跳的 378 像素，所以玩家必須改用倒立或壓扁。第六版的彈簧鞋也只是把空中跳躍條件由 jumpsUsed 小於 2 放寬為小於 3，沒有改動任何物理常數，所以三段跳最高約 544 像素。第七版的衝刺暴走同樣沒有改動物裡：只是把捲動速度乘上 1.5，並沿用無敵星的撞碎分支，玩家會覺得自己突然變快、變強，但物理手感前後一致。第八版的商店升級與復活也一樣：只是記下升級旗標與把玩家設回存活並給 2.2 秒無敵，沒有改動任何物理常數。第九版的極限地形與不死鳥之羽也沒有改動物理：只是在 World 每幀多一個車道危害判定，以及 Player 的 takeHit() 多一個羽毛重生分支。")


def slide_spawner(prs):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    header(s, 8, "核心技術②　分區圖樣、環境陷阱、極限地形與溫和難度曲線")
    label(s, 0.55, 1.2, "六區專屬＋3 種通用尖刺 = 40 種圖樣（18 種障礙、4 種環境陷阱、2 種極限地形）", YELLOW)
    add_table(s, 0.55, 1.58,
              [1.22, 3.62, 1.48],
              ["區域", "專屬圖樣（六區 7／7／6／5／6／6 種）", "環境陷阱／極限地形"],
              [
                  ["月夜港灣", "drone、wall、ceilingSpike×2、gate、swingHook、gantry", "低空輸送帶（↓／↑）"],
                  ["暮色沙丘", "pit、geyser×2、ceilingWall、trapPit、splitSpike、sandstorm", "沙塵暴（只能 ↑）"],
                  ["霧之森林", "vines、log、logJam、logVines、ceilingPit、bog", "林間泥沼（跳／↑）"],
                  ["極光雪原", "laserGate、icicle×2、squeeze、icefall", "冰瀑隧道（只能 ↓）"],
                  ["熔岩火山", "lavaArch／Twin／Fissure／Hook／Spire／SpikeRun", "地面岩漿！只能走天花板"],
                  ["雷電雲海", "stormLaser／Pit／Geyser／Tower／Logs／Vines", "天花板帶電！只能待地面"],
              ],
              header_h=0.32, row_h=0.34, font=7.9, header_font=8.6,
              col_colors={0: CYAN, 2: PINK}, center_cols={0, 2})
    bullets(s, 0.55, 4.12, 6.25, 2.8, [
        "**分區抽樣**：allowedPatterns 只回傳「目前背景 zone」且難度足夠的圖樣；通用尖刺六區都有；環境陷阱門檻 0.18／0.08／0.10／0.08，最早出現",
        "**每區 1,200 公尺**：六區循環（港灣→沙丘→森林→雪原→熔岩火山→雷電雲海，一輪 7,200 公尺）；新圖樣依門檻解鎖（d = 0 時只有單／雙尖刺）",
        "**生成間隔**：1.02–1.52 秒（前期）→ 0.84–1.18 秒（後期）；寬度 ＞ 160px 的圖樣再補（寬度 − 160）px：沙塵暴 +220px、輸送帶 +200px、冰瀑 +180px、泥沼 +100px",
        "**機關、地形與道具**：吊鉤 ±70px／2.8s；噴柱 0.6s→0.9s／2.6s；冰柱 0.42s 落地；四環境陷阱不可粉碎；八種稀有道具（首個 1,600px、間隔 3,600–5,600px）",
        "**極限地形（第九版）**：火山 6 種天花板圖樣、雷雲 6 種地面圖樣，全部只靠對應車道完成，入口 600px 緩衝",
        "**金幣進化與寶藏地道（第十版）**：隨機金幣編隊、紅金色誘惑金幣（+20 分）、金幣雨、寶箱、地面／天花板地道與 S～D 評價",
        "**金幣與地道減量（第十一版）**：自由編隊只補 62% 空隙、3–5 枚；誘惑金幣 2,600–4,200px；金幣雨 9,000–14,000px／2.6 秒；寶箱 12 金幣；地道口機率 0.22、寶藏地道 4,200px、40 金幣＋1 寶箱（第十二版不變）",
        "**金幣漲價與天賦（第十二版）**：升級 500／650／800、時裝 900–1,800、復活 200／400；六種天賦 × 5 級（200–1,600／級、升滿 24,000）：聚寶磁場、點石成金、連擊大師、狂熱續航、幸運星（道具間隔 −6%／級）、復活談判（−8%／級）；只加能力與容錯",
    ], size=8.5, gap=1.7, line=1.1)
    pic(s, ASSETS / "speed_curve.png", 7.15, 1.22, w=5.63, frame=True, line=LINE)
    small = [("500 → 780", "速度（px/s），1,800m 封頂", CYAN), ("d 到 3,600 m", "障礙難度獨立持續變難", YELLOW), ("1,200 m", "每個背景停留的距離", PINK)]
    for i, (v, lab, color) in enumerate(small):
        x = 7.15 + i * 1.91
        card(s, x, 4.36, 1.81, 0.96, fill=PANEL, line=LINE, radius=0.1)
        textbox(s, x + 0.06, 4.44, 1.7, 0.4, [P(R(v, 14.5, color, True), align="center")])
        textbox(s, x + 0.08, 4.86, 1.68, 0.34, [P(R(lab, 9.3, MUTED), align="center", line=1.05)])
    bullets(s, 7.15, 5.5, 5.63, 1.45, [
        "**速度只溫和提升 +56%**（第三版是 +179%）：1,800 公尺後封頂在 780 px/s",
        "**障礙難度 d 分開計算**：3,600 公尺才到 1，速度封頂後圖樣仍越來越難；沙漏讓實際捲動速度 ×0.78",
    ], size=10.8, gap=4, line=1.2)
    notes(s, "分區圖樣與難度曲線（約 55 秒）：第四輪回饋說可以新增和地圖連動的陷阱，比方沙漠的沙塵暴強迫玩家倒立走。"
             "所以第五版把圖樣從 24 種增加到 28 種，18 種障礙型別裡有 4 種是與地形連動的環境陷阱：港灣的低空輸送帶、沙丘的沙塵暴、森林的林間泥沼、雪原的冰瀑隧道。"
             "到了第九版，地圖從四區擴充到六區，圖樣從 28 種增加到 40 種：只有三種尖刺是六區通用，其餘 37 種都是各區專屬；左邊表格列出六區的專屬清單、環境陷阱與極限地形。"
             "第五區熔岩火山與第六區雷電雲海是相反設計：火山地面全是岩漿，六種圖樣全是天花板尖刺、裂縫、吊鉤與岩柱，只能走天花板完成；雷雲則是天花板帶電，六種圖樣全是地面可解的電閘、雷坑、蒸氣噴柱、避雷高塔、焦木與帶電藤蔓，只能待在地面完成。"
             "速度仍維持 500 到 780 px/s、1,800 公尺封頂；障礙難度 d 獨立升到 3,600 公尺才到 1。第五版還替超寬的圖樣加寬生成間距：寬度超過 160 像素的圖樣，會再補上寬度減 160 像素的反應距離，最多是沙塵暴的 220 像素。"
             "四種環境陷阱的門檻是 0.18、0.08、0.10、0.08，都比同區其他特殊圖樣早，讓玩家一進新區域就感受到地形壓力。"
             "第六版再把道具稀有化：第一個道具延後到 1,600 像素、間隔拉長到 3,600 到 5,600 像素；第九版道具增加到八種，仍分三階段解鎖——第 0 區是護盾和彈簧鞋，1,200 公尺起加入磁鐵、沙漏、雙倍金幣和衝刺暴走，2,400 公尺起加入無敵星與不死鳥之羽；同一種效果還在身上時不會再抽到同一種。"
             "第十版把金幣生成變得不可預測，第十一版再把數量收斂：自由編隊只在 62% 的空隙補上 3 到 5 枚；紅金色誘惑金幣 +20 分、每 2,600 到 4,200 像素一枚；金幣雨每 9,000 到 14,000 像素掉 2.6 秒；寶箱要小跳、給 12 金幣；地道口只有 22% 機率出現，站對車道穿過拱門就是 4,200 像素、40 枚金幣加 1 個寶箱的寶藏地道，出口直達下一片地圖。"
             "第十二版不動圖樣與生成機率，只加了「幸運星」天賦：每級把道具生成間隔縮短 6%，Lv.5 是 0.7 倍，道具更快出現；另外五種天賦則是吸金幣、金幣加分、延長連擊與狂熱、以及復活折扣，全部只增加能力，不影響圖樣抽樣與障礙。")


def slide_fairness(prs):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    header(s, 9, "核心技術③　動態機關、環境陷阱與公平性")
    code_card(s, 0.55, 1.28, 6.05, 1.86, """swing : x = anchorCx + amp × sin(2πt / period + phase)
geyser: 預警 0.6s → 噴發 0.9s → 休眠；只有 active 才有碰撞
icicle: 玩家接近（速度 × 0.52s）→ 掉落 0.42s → 落地停留 1s → 碎裂
// _hitsPlayer：pit 與 bog 只看地面、ceilingPit 只看天花板、休眠噴柱無碰撞
// 無敵星：坑洞、泥沼與 indestructible 環境陷阱只保護、不 smash""",
              title="動態機關與環境陷阱（world.js 節錄）", size=9.2)
    label(s, 0.55, 3.28, "碰撞與道具規則", CYAN)
    bullets(s, 0.55, 3.66, 6.05, 3.3, [
        "玩家碰撞箱內縮：寬 34px、高度少 4px；障礙物碰撞箱每邊再內縮 3px",
        "**坑洞類**：流沙坑與林間泥沼只判定地面、天花板缺口只判定天花板，貼著表面且水平重疊才算命中；休眠噴柱無碰撞",
        "**環境陷阱不可粉碎**：低空輸送帶、沙塵暴、冰瀑隧道是一般 AABB 但標記 indestructible；無敵星只保護、不給分",
        "**護盾**擋一次 → 1.2 秒無敵；**磁鐵**半徑 300px 吸金幣；**沙漏** effectiveSpeed × 0.78",
        "**無敵星**：撞碎一般障礙（含天花板尖刺、岩壁、低樑與噴發中的噴柱），每個 +20 分；坑洞與環境陷阱無效",
        "**第七版機制**：衝刺暴走沿用無敵星分支（star > 0 || dash > 0）並以 1.5 倍速捲動；連擊跨過 20 → 6 秒 FEVER（金幣再 ×2）；碰撞後 `_checkGraze` 檢查外擴 16px 擦身",
        "**第八版商店與復活**：升級只增加能力（開局護盾、磁鐵 7→10 秒、狂熱 6→8 秒）；復活給 2.2 秒無敵並保留分數與距離，不改變任何關卡解法",
        "**第九版極限地形**：火山地面岩漿（走天花板）、雷雲天花板帶電（待地面）；入口 600px 緩衝、無敵／衝刺免疫、護盾可擋一次；不死鳥之羽擋下一次致命一擊",
    ], size=9.8, gap=3, line=1.16)
    label(s, 6.85, 1.22, "為什麼一定過得了？", GREEN)
    cards = [
        ("低空輸送帶（港灣）", CYAN, "需離地 401px ＞ 二段跳 378px，跳不過；↓ 壓扁鑽過並吃 6 枚貼地金幣，↑ 天花板也可從上方通過"),
        ("沙塵暴（沙丘）", ORANGE, "需離地 397px ＞ 378px：站著、壓扁、單跳、二段跳全被捲走；只能 ↑ 倒立，直接吃 5 枚天花板金幣"),
        ("林間泥沼（森林）", GREEN, "比流沙坑寬（260px）：站著與壓扁都會陷落；長按跳躍越過吃弧線金幣，或 ↑ 走天花板"),
        ("擺盪吊鉤・沙暴噴柱・滾木・冰柱", VIOLET, "吊鉤站地面安全、倒立跳開；噴柱休眠可過、噴發跳過；滾木要跳；冰柱留天花板或落地後跳過"),
        ("冰瀑隧道（雪原）", PINK, "上方直達天花板、底部離地 58px：站著、倒立、跳躍都撞到；只能 ↓ 壓扁鑽過並吃 5 枚貼地金幣"),
        ("熔岩火山 ↔ 雷電雲海（第九版）", ORANGE, "火山 6 種全是天花板圖樣、雷雲 6 種全是地面圖樣：路線完全配合地形，沒有要求玩家踩岩漿或碰雷雲的圖樣"),
    ]
    for i, (title, color, desc) in enumerate(cards):
        y = 1.5 + i * 0.73
        card(s, 6.85, y, 5.93, 0.69, fill=PANEL, line=LINE, radius=0.08)
        bar(s, 6.85, y + 0.12, 0.07, 0.45, color)
        textbox(s, 7.1, y + 0.03, 5.55, 0.28, [P(R(title, 11.6, color, True))])
        textbox(s, 7.1, y + 0.31, 5.55, 0.38, [P(R(desc, 8.9, "CDD7F7"), line=1.1)])
    card(s, 6.85, 5.98, 5.93, 0.9, fill=PANEL2, line=GREEN, radius=0.08)
    textbox(s, 7.08, 6.04, 5.5, 0.32, [P(R("公平性 = 物理模擬 × 暴力搜尋", 13, GREEN, True))])
    textbox(s, 7.08, 6.39, 5.55, 0.44, [P(R("19 個公平性測試＋岩石／雷雲與不死鳥測試：機關與陷阱都有「正確解法」與「錯誤操作」對照；第六至十一版的道具、機制、商店與時裝只增加能力或外觀，不改變可行解法。", 9.3, "CDD7F7"), line=1.1)])
    notes(s, "動態機關、環境陷阱與公平性（約 55 秒）：碰撞用 AABB 四行寫完；第四版多了擺盪吊鉤、沙暴噴柱、冰柱三種需要更新的動態機關，第五版則加了四種環境陷阱。"
             "環境陷阱的程式很簡單：gantry、sandstorm、icefall 就是標記 indestructible 的靜態 AABB；bog 則和流沙坑共用同一條地面坑洞規則；無敵星分支只要看到坑洞或 indestructible 就跳過、不粉碎。"
             "右邊是公平性的數字證據：低空輸送帶需要離地 401 像素、沙塵暴需要 397 像素，都大於二段跳的 378 像素，所以站著、壓扁、單跳、二段跳全部失敗；"
             "沙塵暴只能按 ↑ 倒立，倒立時身體在 124 到 192 像素之間，剛好在沙牆上方，還能直接吃天花板金幣；冰瀑隧道剛好相反，只能按 ↓ 壓扁。泥沼三種速度都有可行的長按跳躍時機。"
             "加上原本吊鉤、噴柱、滾木、冰柱的保底解法與時機解法，全部都是物理模擬，不是憑感覺。第六版新增的 3 個測試驗證彈簧鞋三段跳、雙倍金幣加倍與道具稀有化間距；第七版再以 4 個測試驗證衝刺暴走、金幣狂熱與極限閃避；第八版新增 5 個測試驗證錢包收支、商店購買、復活與商店升級效果；第九版再以 6 個測試驗證火山岩漿、雷雲帶電、緩衝區、免疫與護盾、不死鳥之羽重生，以及 40 種圖樣中火山全是天花板路線、雷雲全是地面路線；第十版再以 9 個測試驗證隨機金幣編隊、誘惑金幣、寶箱、金幣雨、地道只認對應車道、寶藏地道無致命障礙且出口直達下一片地圖，以及 S～D 評價；第十一版再以六個測試驗證金幣與地道減量、時裝購買／穿上／存檔，以及時裝不影響模擬；第十二版再以九個測試驗證天賦逐級扣款、清洗、五種天賦效果、幸運星倍率、漲價與復活折扣——天賦只加能力與容錯，不改碰撞、跳躍或關卡結構；公平性測試的 19 項全數沿用。")


def slide_art(prs):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    header(s, 10, "核心技術④　護眼美術、機制回饋與音效")
    label(s, 0.55, 1.2, "零圖片：Canvas 2D 即時繪製", CYAN)
    bullets(s, 0.55, 1.52, 6.05, 2.2, [
        "**6 個背景區域**（每區 1,200 m 淡出淡入）：月夜港灣、暮色沙丘、霧之森林、極光雪原、熔岩火山、雷電雲海，各有專屬色系的天花板厚板",
        "**材質化的分區障礙與環境陷阱**：港灣貨櫃與鋼纜輸送帶、沙丘暖棕岩壁與流動沙牆、森林滾木年輪與蘆葦泥沼、雪原冰藍冰柱與半透明冰瀑",
        "**機制回饋**：衝刺暴走的橘色火焰尾流＋高速流線、金幣狂熱的金色光環、極限閃避與狂熱的飄浮文字（「險過 +15」「FEVER!」「×2／×4」）",
        "**第十一版時裝與第十二版天賦分頁**：商店三顆分頁按鈕（天賦／永久升級／角色時裝）、五套時裝配色；六張天賦卡（圓形圖示、Lv.N／5、五格進度、目前 → 下一級效果與價格）",
        "**第九版極限地形與不死鳥**：火山岩漿上漲、火山錐與火星；雷雲天花板電弧與落雷；不死鳥之羽暖橘光環與重生火焰",
        "**第十版金幣與地道**：紅金誘惑金幣＋紅色虛線圈與菱形警示；寶箱；地道拱門漩渦；金窟地圖「寶藏地道」（水晶、拱肋、金脈地板、出口光門、進度條）；S～D 評價徽章",
    ], size=9.6, gap=2.2, line=1.14)
    label(s, 0.55, 4.12, "零音檔：Web Audio 即時合成", PINK)
    bullets(s, 0.55, 4.46, 6.05, 1.5, [
        "34 種音效：跳躍、金幣、連擊、護盾、彈簧鞋、雙倍金幣、衝刺暴走、金幣狂熱、極限閃避、撞碎、商店購買、復活、岩漿、觸電、不死鳥重生…",
        "112 BPM 背景音樂：三角波低音＋方波琶音＋hi-hat，排程器預排 0.3 秒",
        "首次互動才解鎖音訊；一鍵靜音並記入存檔",
    ], size=10.2, gap=2.4, line=1.15)
    chips = ["0 張圖片", "0 個音檔", "0 個套件", "34 種合成音效"]
    for i, c in enumerate(chips):
        pill(s, 0.55 + i * 1.53, 6.04, 1.45, 0.46, c, PANEL2, YELLOW if i == 3 else GREEN, size=10.5, line=LINE)
    pic(s, SHOTS / "22-dash-rush.png", 6.78, 1.3, w=6.0, frame=True, line="3A3770")
    textbox(s, 6.78, 5.42, 6.0, 0.34, [P(R("▲ 霧之森林的衝刺暴走：橘色火焰尾流、高速流線與「衝刺暴走！」飄字，無敵向前衝", 10.3, DIM))])
    textbox(s, 6.78, 5.86, 6.0, 1.0, [P(R("設計原則：不載入任何外部素材，", 11.3, MUTED), R("所有畫面與聲音都是程式的一部分", 11.3, CYAN, True), R("；低飽和配色＋柔和光暈＋少量粒子，18 種障礙、六區風景、八種道具、光環與飄浮文字全部以向量圖形即時繪製，長時間遊玩更舒適。", 11.0, MUTED), line=1.3)])
    notes(s, "畫面與音效（約 40 秒）：這個專案沒有任何圖片檔和音檔。背景是 Canvas 畫的六個區域，每 1,200 公尺用淡出、淡入的方式切換；第三版在頂部加上天花板厚板；第四版再讓每個區域的專屬障礙擁有自己的材質與顏色。"
             "例如港灣的貨櫃是紫藍色加瓦楞線、沙丘的天花板岩壁是暖棕色帶裂縫、森林的滾木有年輪和青苔、雪原的冰柱是冰藍色結晶；沙暴噴柱有噴口、預警冒泡和噴發沙柱三個狀態，擺盪吊鉤則有滑軌、吊鏈和吊鉤球。"
             "第五版把四種環境陷阱也畫成地景的一部分：低空輸送帶是起重鋼纜吊著的瓦楞貨櫃、沙塵暴是邊緣波動的沙牆加流動沙紋、林間泥沼有蘆葦香蒲和沼氣泡泡、冰瀑隧道是半透明冰壁加冰柱鋸齒。"
             "第六版則為六種道具設計專屬圖示：護盾、彈簧鞋、磁鐵、沙漏、雙倍金幣（寫著 ×2）、無敵星；第七版再為新機制加上視覺——右邊這張是衝刺暴走：角色拖著橘色火焰尾流、外圍有橘色虛線光環，畫面出現柔和的高速流線與「衝刺暴走！」飄字，一般障礙直接撞碎、金幣自動吸過來；金幣狂熱是金色脈動光環與上升火星、跳出「FEVER!」，極限閃避則跳出「險過 +15」。"
             "第九版加入兩個極限地形區：熔岩火山是暗紅天空、火山錐與流動岩漿，進入後前 600 像素岩漿會從地面下慢慢上漲；雷電雲海則是深藍天空、天花板厚板疊上帶電雷雲、游走電弧與每 3 秒一次的落雷。第八種道具不死鳥之羽是暖橘色羽毛圖示，角色身邊有三枚環繞的小羽毛火星；把岩漿、觸電、不死鳥重生與撿取羽毛加入後，總共 34 種音效。"
             "聲音全部用 Web Audio 合成，共 34 種音效加背景音樂——第七版新增衝刺暴走的噴射掃頻、金幣狂熱的上行五聲音階與極限閃避的短「咻」聲，第八版加入商店購買的「叮噹」收銀音與復活的上行大三和弦，第九版加入岩漿、觸電、不死鳥重生與羽毛四種，第十版再加入誘惑金幣的紅金雙音、金幣雨的七連叮咚、寶箱的開蓋和弦、地道進入的滑音與出口的明亮掃頻，首次互動才解鎖，也可以一鍵靜音；第十一版沒有新增音效，仍維持 34 種，但商店下半部多出「角色時裝」色票卡，角色跑裝、圍巾、面罩與護目鏡會依時裝調色盤換色，只改外觀、不影響能力。第十二版再把商店改為三個分頁：天賦分頁有六張卡片（圓形圖示、等級、五格進度與效果文字），金幣不足或滿級時按鈕轉灰；主選單統計也多了「天賦等級 N／30」。")


def slide_coin(prs):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    header(s, 11, "金幣的用途：天賦 × 商店漲價 × 角色時裝 × 局內復活（第十二版）")
    pic(s, SHOTS / "39-talents.png", 0.72, 1.44, w=5.72, frame=True, line="3A3770")
    textbox(s, 0.72, 5.36, 5.9, 0.34, [P(R("▲ 天賦分頁（第十二版）：六種天賦 × 5 級、進度格、目前 → 下一級效果與價格", 10.0, DIM))])
    pic(s, SHOTS / "40-gameover-revive-talent.png", 6.9, 1.44, w=5.72, frame=True, line="3A3770")
    textbox(s, 6.9, 5.36, 5.9, 0.34, [P(R("▲ 復活談判：第 1 次復活 200 → 170 金幣，說明列顯示「天賦折扣 −16%」", 10.0, DIM))])
    facts = [
        ("天賦系統：六種 × 5 級（升滿 24,000）", "聚寶磁場（吸引 36px／級）｜點石成金（每枚金幣 +2 分／級）｜連擊大師（連擊 +0.25 秒／級）｜狂熱續航（+0.5 秒／級）｜幸運星（道具間隔 −6%／級）｜復活談判（復活費用 −8%／級）；升級價 200／400／700／1,100／1,600 金幣", YELLOW),
        ("金幣漲價：升級・時裝・復活都變貴", "升級：開局護盾 500｜磁鐵強化 650｜狂熱延長 800 金幣；時裝：熾焰鳳凰 900｜極光精靈 1,100｜午夜忍者 1,300｜黃金傳說 1,800；復活：第 1 次 200、第 2 次 400 金幣（復活談判最高 −40%）", PINK),
        ("公平與存檔", "天賦只加能力與容錯、時裝只改配色｜不改碰撞、跳躍、速度或關卡結構｜存檔新增 talents、buyTalent 逐級扣款｜19 項公平性模擬與預設天賦壓力模擬結果不變", CYAN),
    ]
    for i, (title, desc, color) in enumerate(facts):
        x = 0.55 + i * 4.12
        card(s, x, 5.86, 3.98, 1.06, fill=PANEL, line=LINE, radius=0.08)
        bar(s, x, 5.86, 3.98, 0.055, color)
        textbox(s, x + 0.18, 5.92, 3.66, 0.3, [P(R(title, 11.4, color, True))])
        textbox(s, x + 0.18, 6.22, 3.64, 0.66, [P(R(desc, 8.4, "CDD7F7"), line=1.16)])
    notes(s, "金幣的用途（約 50 秒）：第七輪回饋說「加個金幣的用途，進商店或是復活」，第八版做了金幣商店與局內復活；第十一版加入只改外觀的角色時裝；但第十一輪回饋指出金幣太多、根本沒地方用，所以第十二版同時做了漲價與天賦。"
             "左邊是天賦分頁：三顆分頁按鈕（天賦／永久升級／角色時裝），六張天賦卡各 5 級，升級價 200、400、700、1,100、1,600 金幣，升滿一項 4,000、全部 24,000。聚寶磁場是被動吸引 36 乘等級像素內的金幣；點石成金讓每枚金幣多 2 分乘等級；連擊大師讓連擊維持多 0.25 秒乘等級；狂熱續航讓金幣狂熱多 0.5 秒乘等級；幸運星讓道具間隔縮短 6% 乘等級；復活談判讓復活費用打 8% 乘等級的折扣。"
             "右邊是復活談判：復活費用從 200／400 漲價後，Lv.2 的天賦讓第 1 次變成 170 金幣、說明列顯示天賦折扣 −16%，按鈕按下真的扣 170。"
             "同時永久升級漲到 500／650／800，角色時裝漲到 900／1,100／1,300／1,800。公平性方面，天賦只增加能力與容錯，不改變碰撞、跳躍、速度或關卡結構，所以 19 項公平性模擬與預設天賦的 300 秒壓力模擬結果完全不變；存檔新增 talents，主選單多了天賦等級。")


def slide_gallery(prs):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    header(s, 12, "遊戲畫面展示：天賦系統、金幣漲價與復活談判（第十二版）")
    items = [
        ("39-talents.png", "天賦分頁：六種天賦 × 5 級", "商店三個分頁（天賦／永久升級／角色時裝）；六張天賦卡顯示圖示、Lv.N／5、五格進度、目前 → 下一級效果與價格；升滿一項 4,000、全部 24,000 金幣", YELLOW),
        ("40-gameover-revive-talent.png", "復活談判：200 降為 170", "復活談判 Lv.2（−16%）：第 1 次復活 200 → 170、第 2 次 400 → 340 金幣；說明列顯示「天賦折扣 −16%」，實際扣款 1,618 → 1,448", PINK),
        ("37-shop-skins.png", "角色時裝分頁（漲價後）", "熾焰鳳凰 900、極光精靈 1,100、午夜忍者 1,300、黃金傳說 1,800 金幣；永久升級也漲為 500／650／800；時裝仍只換配色、不影響能力", ORANGE),
        ("01-menu.png", "主選單：天賦等級 13／30", "統計新增第五格「天賦等級 N／30」與「目前時裝」；操作說明加入六種天賦名稱與金幣用途；背景是換上熾焰鳳凰的跑者", CYAN),
    ]
    for i, (fn, title, desc, color) in enumerate(items):
        col, row = i % 2, i // 2
        x = 0.55 + col * 6.23
        y = 1.28 + row * 2.82
        card(s, x, y, 5.98, 2.68, fill=PANEL, line=LINE, radius=0.06)
        s.shapes.add_picture(str(SHOTS / fn), I(x + 0.1), I(y + 0.12), width=I(3.45))
        bar(s, x + 0.1, y + 2.5, 3.45, 0.04, color)
        textbox(s, x + 3.72, y + 0.26, 2.14, 0.4, [P(R(title, 12.6, color, True), line=1.1)])
        textbox(s, x + 3.72, y + 0.76, 2.14, 1.7, [P(R(desc, 10.0, MUTED), line=1.32)])
    notes(s, "畫面展示（約 30 秒）：這四張是第十二版的金幣漲價與天賦系統。左上是天賦分頁：六張卡片各有圖示、等級、五格進度與目前 → 下一級效果，聚寶磁場、點石成金、連擊大師已升到 Lv.3，狀態訊息顯示剛升上點石成金 Lv.3。"
             "右上是復活談判：GAME OVER 第 1 次復活原本 200 金幣，Lv.2 天賦打 84 折後是 170 金幣，說明列也標出天賦折扣 −16%。"
             "左下是漲價後的角色時裝分頁：熾焰鳳凰 900、極光精靈 1,100、午夜忍者 1,300、黃金傳說 1,800 金幣，永久升級則漲到 500、650、800。"
             "右下是主選單：統計多了天賦等級 13／30，操作說明也寫出六種天賦與金幣的用途。")


def slide_testing(prs):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    header(s, 13, "測試與驗證：145 個測試全部通過")
    card(s, 0.55, 1.26, 6.35, 1.0, fill=PANEL2, line=GREEN, radius=0.08)
    textbox(s, 0.78, 1.34, 2.9, 0.62, [P(R("145 / 145", 30, GREEN, True), line=1.0)], anchor="middle")
    textbox(s, 3.55, 1.36, 3.25, 0.35, [P(R("PASS · 0 FAIL", 13, WHITE, True))])
    textbox(s, 3.55, 1.72, 3.25, 0.4, [P(R("node:test ｜ 約 0.4 秒 ｜ 零測試套件", 10.5, MUTED))], anchor="middle")
    add_table(s, 0.55, 2.46, [2.05, 0.75, 3.55],
              ["測試檔", "數量", "驗證重點"],
              [
                  ["math.test.js", "5", "clamp、lerp、AABB、可重現 RNG"],
                  ["player.test.js", "22", "跳躍、天花板、壓扁、冷卻、三段跳、衝刺、不死鳥"],
                  ["spawner.test.js", "24", "40 種圖樣、火山／雷雲、誘惑餌／地道、十一版減量、十二版幸運星倍率"],
                  ["storage.test.js", "17", "存檔清洗、錢包收支、商店購買、時裝 buySkin／equipSkin、十二版 buyTalent／talents 清洗"],
                  ["world.test.js", "58", "碰撞、機關、陷阱、復活、岩漿／雷雲、地道、評價、setSkin、十二版六種天賦與漲價／復活折扣"],
                  ["feasibility.test.js", "19", "公平性：靜態障礙、動態機關、環境陷阱、金幣弧線"],
              ],
              header_h=0.38, row_h=0.37, font=10.0, header_font=10,
              col_colors={0: CYAN}, center_cols={1})
    textbox(s, 0.55, 5.42, 6.35, 0.4, [P(R("三層測試：單元 → 模擬（120Hz 固定步長）→ 公平性；另有 300 秒壓力模擬", 10.3, "C4CEF2"))])
    pill(s, 0.55, 5.95, 3.05, 0.46, "npm test → 145 pass / 0 fail", PANEL2, GREEN, size=11, line=LINE, font=MONO)
    pill(s, 3.72, 5.95, 3.18, 0.46, "瀏覽器實測 · Console 0 錯誤", PANEL2, CYAN, size=11, line=LINE)
    label(s, 7.15, 1.22, "公平性驗證（19 個物理模擬）", YELLOW)
    checks = [
        ("分區專屬", "37 種非尖刺圖樣（含火山／雷雲各 6 種）只出現在自己的背景；第 1 區 d = 0 只有單尖刺與雙尖刺", CYAN),
        ("靜態與動態障礙", "三連尖刺可跳過；高牆窮舉 31 種起跳距離單跳全失敗；吊鉤站地面安全、噴柱休眠可過、冰柱留天花板或落地跳過", VIOLET),
        ("環境陷阱（第五版）", "沙塵暴只能 ↑ 倒立、冰瀑只能 ↓ 壓扁、輸送帶 ↓ 或 ↑、泥沼跳或 ↑；單跳與二段跳（378px）都跳不過 401／397px", GREEN),
        ("第七～十二版機制、金幣、時裝與天賦", "衝刺暴走、狂熱 ×2、險過 +15；商店升級／復活；火山／雷雲、不死鳥；誘惑金幣、金幣雨、寶箱、地道與寶藏地道；金幣減量與時裝只改外觀；第十二版天賦只加能力與容錯、漲價與復活談判折扣不影響關卡", YELLOW),
    ]
    for i, (title, desc, color) in enumerate(checks):
        y = 1.62 + i * 1.13
        card(s, 7.15, y, 5.63, 1.03, fill=PANEL, line=LINE, radius=0.08)
        bar(s, 7.15, y + 0.18, 0.07, 0.67, color)
        textbox(s, 7.38, y + 0.08, 5.25, 0.32, [P(R(title, 13.5, color, True))])
        textbox(s, 7.38, y + 0.42, 5.28, 0.56, [P(R(desc, 9.8, "CDD7F7"), line=1.18)])
    card(s, 7.15, 6.2, 5.63, 0.6, fill=PANEL2, line=GREEN, radius=0.12)
    textbox(s, 7.3, 6.26, 5.35, 0.48, [P(R("結論：40 種圖樣、環境陷阱、極限地形、金幣進化、地道、時裝與天賦全部測過", 10.4, GREEN, True), align="center", line=1.1)], anchor="middle")
    notes(s, "測試與驗證（約 65 秒）：全專案有 145 個自動化測試，全部通過，執行時間約 0.4 秒，而且只用 Node 內建測試框架，沒有安裝任何測試套件。"
             "左邊是各檔案的分佈：math 5 個、player 22 個、spawner 24 個、storage 17 個、world 58 個；最後 feasibility 19 個是公平性驗證。"
             "右邊是我們最想強調的：37 種非尖刺圖樣只出現在自己的背景；靜態障礙像高牆，窮舉 31 種起跳距離證明單跳全部失敗；動態機關有保底解法與時機解法；"
             "第五版的重點是環境陷阱：沙塵暴只能倒立、冰瀑只能壓扁、輸送帶可以壓扁或走天花板、泥沼要跳過或走天花板，所有錯誤操作都會失敗，而且 401 與 397 像素的需求都大於二段跳的 378 像素。"
             "第六版新增三個測試驗證彈簧鞋三段跳、雙倍金幣加倍與道具稀有化；第七版再新增四個測試：衝刺暴走期間無敵且速度乘 1.5、撞碎一般障礙、坑洞與環境陷阱安全通過、自動吸金幣；金幣狂熱在連擊 20 觸發 6 秒、金幣乘 2、與雙倍金幣疊成乘 4、可再次觸發；極限閃避在 16 像素內擦身加 15 分、同一個障礙只算一次、高飛與無敵時不算。金幣弧線共 42 加 12 加 9 組全部 5/5。"
             "第八版再新增五個測試：storage 有三個，驗證金幣入帳與扣款、商店購買與存檔保留，以及復活後再次結算不重複計算遊玩次數；world 有兩個，驗證復活與商店升級效果。"
             "第九版再新增六個測試：player 新增不死鳥之羽重生；spawner 驗證 40 種圖樣與六區分區專屬；world 新增火山岩漿、雷雲帶電、緩衝區、免疫與護盾、不死鳥之羽重生五個測試。"
             "第十版新增九個測試，驗證隨機金幣編隊、誘惑金幣、金幣雨、寶箱、地道只認對應車道、寶藏地道安全與出口直達下一區、S～D 評價門檻；第十一版新增六個測試，驗證金幣與地道減量、時裝購買、穿上、存檔清洗與 setSkin 不影響模擬。"
             "第十二版再新增九個測試：spawner 一個驗證幸運星的道具間隔倍率；storage 三個驗證 buyTalent 逐級扣款、已達上限、金幣不足或非法 id 不扣款、talents 清洗與舊存檔相容、reset 全部清空；world 五個驗證 setTalents 0 到 5 級與幸運星倍率、點石成金、連擊大師、狂熱續航、聚寶磁場、價格調漲與復活談判折扣。"
             "另外還有 300 秒、36,000 幀的壓力模擬：第十二版以預設天賦重跑，結果與第十一版完全相同——跨 20 個區域層級、24,633 公尺，40 種圖樣全部出現，完成 6 次寶藏地道、4 個寶箱、14 枚誘惑金幣、17 場金幣雨、62 次狂熱、1,483 枚金幣、45,823 分 S 級；六項天賦全滿的模擬則跑到 23,808 公尺、3,286 枚金幣、100,657 分 S 級，沒有拋錯或數值異常。這些測試回答了跑酷遊戲最重要的問題：這個關卡真的過得了嗎？")


def slide_vibe(prs):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    header(s, 14, "開發過程：Vibe Coding 怎麼協作？")
    steps = [("需求規格", CYAN), ("模擬＋測試", VIOLET), ("渲染＋音效", PINK), ("實測回饋", YELLOW), ("文件交付", GREEN)]
    for i, (txt, color) in enumerate(steps):
        x = 0.5 + i * 2.42
        sh = s.shapes.add_shape(MSO_SHAPE.CHEVRON, I(x), I(1.24), I(2.52), I(0.62))
        fill_solid(sh, color)
        sh.line.fill.background()
        sh.shadow.inherit = False
        write_shape(sh, txt, 12, DARK, True)
    code_card(s, 0.55, 2.08, 6.2, 4.6, """請用原生 JS 實作跑酷的「純模擬層」，
不要碰 DOM 或 Canvas，讓它可在 Node 測試。
- 三顆鍵：Space 跳／↑ 天花板倒立／↓ 落地壓扁
- 每 12,000px（1,200 公尺）換一區，六區共 40 種圖樣：
  通用 spike／doubleSpike／tripleSpike；
  港灣 swingHook／gate／wall／drone／ceilingSpike／gantry；
  沙丘 pit／geyser／geyserRun／ceilingWall／trapPit／splitSpike／sandstorm；
  森林 vines／log／logJam／logVines／ceilingPit／bog；
  雪原 laserGate／icicle／iciclePair／squeeze／icefall；
  火山 lavaArch／Twin／Fissure／Hook／Spire／SpikeRun（地面岩漿 → 只能走天花板）；
  雷雲 stormLaser／Pit／Geyser／Tower／Logs／Vines（天花板帶電 → 只能待地面）
- 速度溫和：500→780 px/s（18,000px 封頂）；障礙難度 d 獨立，36,000px 才到 1
- 動態機關：swing 正弦擺盪、geyser 預警→噴發→休眠、icicle 接近時掉落；
  環境陷阱不可粉碎；八種稀有道具：spring 8s 三段跳、double 8s ×2、
  dash 4s 無敵向前衝 ×1.5、feather 不死鳥之羽（致命一擊重生 1.6s）、
  護盾／磁鐵／沙漏／無敵星；連擊 20 → FEVER 6s ×2（可疊 ×4）、
  障礙 16px 擦身 → GRAZE +15；金幣商店 3 種永久升級（120／150／180）與
  局內復活（50／100、每局 2 次、2.2 秒無敵）；錢包與升級寫入 localStorage；
  公平性用物理模擬＋暴搜驗證，每項都要有「通過」與「死亡」對照；
  失敗調參數，不放寬斷言。""",
              title="代表性 Prompt（節錄）", size=8.2, line_spacing=1.1)
    bar(s, 0.8, 6.04, 5.7, 0.012, LINE)
    textbox(s, 0.8, 6.14, 5.75, 0.38, [P(R("好 Prompt 的三要素：", 12, YELLOW, True), R("目的 ＋ 限制 ＋ 驗收標準", 12.5, WHITE, True))])

    blocks = [
        ("AI 負責", CYAN, 2.08, 2.2, [
            "產生程式初版、重構與補齊邊界條件",
            "撰寫單元測試、物理模擬與暴搜腳本",
            "分析失敗原因、提出修正；產出文件草稿",
        ]),
        ("我負責", PINK, 4.43, 2.25, [
            "選定主題與玩法：三顆鍵、分區障礙與機關、火山／雷雲極限地形、八種道具、三種技巧機制、金幣商店與復活，以及八輪回饋改版",
            "定義驗收標準，審視測試是否真的驗證需求",
            "在瀏覽器實際操作驗收、決定美術方向（障礙材質、道具與光環、火山岩漿與雷雲電弧、商店與復活按鈕）",
            "核對文件數字與事實、做最終取捨與交付",
        ]),
    ]
    for title, color, y, h, items in blocks:
        card(s, 6.98, y, 5.8, h, fill=PANEL, line=LINE, radius=0.08)
        bar(s, 6.98, y + 0.2, 0.07, 0.4, color)
        textbox(s, 7.2, y + 0.14, 3.0, 0.38, [P(R(title, 16, color, True))])
        bullets(s, 7.14, y + 0.58, 5.45, h - 0.66, items, size=11.2, color="D6DDF8", bullet_color=color,
                glyph="•", gap=4, line=1.22, bold_color=color)
    notes(s, "Vibe Coding 協作（約 55 秒）：我們的流程是五步：先寫需求規格，接著做模擬層與測試，再做渲染和音效，然後在瀏覽器實測回饋，最後產出文件。"
             "左邊是給 AI 的 Prompt 節錄：先講清楚要做純模擬層、不碰 DOM 或 Canvas，接著把三顆鍵、六區 40 種專屬圖樣清單、火山只能走天花板與雷雲只能待地面的規則、動態機關的公式與時序、溫和速度曲線與獨立的障礙難度列成具體數字，"
             "最後要求公平性測試每項都要有通過與死亡的對照，失敗時要調整參數，不能放寬斷言。"
             "右邊是分工：AI 負責產生程式初版、撰寫測試與文件草稿；我負責選主題、定義規格與驗收、實際操作、決定美術方向，以及最後核對事實。"
             "八輪使用者回饋都變成新的需求，重點是——AI 會犯錯，所以我們用測試和模擬當安全網。")


def slide_fixes(prs):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    header(s, 15, "修正紀錄：從回饋到可驗證的改版")
    fixes = [
        ("回饋 02｜不要只加速＋分區專屬＋更長＋特殊玩法", CYAN, "回饋：速度太快、障礙要依背景不同、每區停留久一點、多點特殊玩法。"),
        ("回饋 03｜沙塵暴強迫倒立＋四區環境陷阱", YELLOW, "回饋：新增和地圖連動的陷阱，像沙漠的沙塵暴強迫玩家倒立走，不然倒立好像沒什麼用。"),
        ("回饋 04｜道具太頻繁＋想多點有趣的內容", VIOLET, "回饋：道具出現的太頻繁了，可以再新增一些有趣的內容。"),
        ("回饋 05｜不要只有道具＋多點玩法機制", PINK, "回饋：不要只有道具，多新增一些玩法機制，你也幫我想。"),
        ("回饋 06｜金幣要有用途：進商店或復活", ORANGE, "回饋：加個金幣的用途，進商店或是復活。"),
        ("回饋 07｜多點創意：火山只能走天花板＋相反設計", GREEN, "回饋：可以多一點創意，例如火山地圖下面全是岩漿、只能走天花板，也可以有相反的設計。"),
        ("回饋 08｜金幣太規律＋想誘導陷阱＋地道直通金幣房", ORANGE, "回饋：金幣生成更隨機、可能誘導撞陷阱；多點地道或天花板地道直通另一片都是金幣的地圖。"),
        ("回饋 09｜金幣與地洞減量＋商店換時裝", GREEN, "回饋：遊戲中金幣出現減少、增加金幣商店可以兌換時裝、地洞機率也要減低。"),
        ("回饋 10｜金幣漲價＋追加天賦系統＋商店分頁", CYAN, "回饋：金幣價格要提高、追加天賦系統、金幣可以去升級天賦，不然一把遊戲掉那麼多金幣根本沒地方用。"),
    ]
    details = [
        "改版：速度 500→780（1,800m 封頂）、障礙難度 d 到 3,600m；每區 1,200m；24 種分區圖樣＋4 種動態機關；測試 87 → 98。",
        "改版：四區各加一種不可粉碎的環境陷阱；沙塵暴只能 ↑ 倒立、冰瀑只能 ↓ 壓扁；測試 98 → 103。",
        "改版：道具間隔拉到 3,600–5,600px、首個 1,600px；新增彈簧鞋三段跳與雙倍金幣 ×2；測試 103 → 106。",
        "改版：衝刺暴走（無敵向前衝 ×1.5、撞碎障礙、自動吸幣）、金幣狂熱（20 連擊 → ×2、疊 ×4）、極限閃避（16px +15）；測試 106 → 110。",
        "改版：金幣商店 3 種永久升級＋局內復活（每局 2 次、2.2 秒無敵）；測試 110 → 115。",
        "改版：第五區熔岩火山（地面岩漿、只能走天花板）、第六區雷電雲海（天花板帶電、只能待地面）＋不死鳥之羽；40 種圖樣；測試 115 → 121。",
        "改版：隨機金幣編隊、誘惑金幣、金幣雨、寶箱、地道與寶藏地道、S～D 評價、34 種音效；測試 121 → 130。",
        "改版：自由編隊只補 62% 空隙、地道機率 0.22、寶藏地道 4,200px／40 金幣；四套角色時裝（只改外觀）；測試 130 → 136。",
        "改版：升級 500／650／800、時裝 900–1,800、復活 200／400 金幣；六種天賦 × 5 級（升滿 24,000）；商店三分頁與主選單天賦等級；測試 136 → 145。",
    ]
    for i, ((title, color, cause), fix) in enumerate(zip(fixes, details)):
        col, row = i % 3, i // 3
        x = 0.55 + col * 4.12
        y = 1.1 + row * 1.5
        card(s, x, y, 3.98, 1.42, fill=PANEL, line=LINE, radius=0.08)
        pill(s, x + 0.14, y + 0.08, min(3.7, 0.28 + len(title) * 0.105), 0.27, title, PANEL2, color, size=8.0, line=color, font=FONT)
        textbox(s, x + 0.16, y + 0.39, 3.66, 0.46, [P(R(cause, 8.3, "CDD7F7"), line=1.04)])
        textbox(s, x + 0.16, y + 0.86, 3.66, 0.54, [P(R(fix, 7.9, MUTED), line=1.06)])
    card(s, 0.55, 5.72, 12.23, 0.8, fill=PANEL2, line=YELLOW, radius=0.1)
    textbox(s, 0.75, 5.8, 11.85, 0.66, [P(R("品質不是「看起來可以」，而是「測試與模擬證明可以」", 18, YELLOW, True), align="center")], anchor="middle")
    notes(s, "修正紀錄（約 50 秒）：九項回饋對應九次改版。第二輪「不要只追求加速、障礙要依背景不同、每區久一點、多一點特殊玩法」→ 第四版：速度 500 到 780、每區 1,200 公尺、24 種分區圖樣與四種動態機關，測試 98 個。"
             "第三輪「倒立好像沒什麼用」→ 第五版四區各加一種環境陷阱，測試 103 個。"
             "第四輪「道具太頻繁、想多點有趣內容」→ 第六版道具間隔拉長到 3,600 到 5,600 像素、新增彈簧鞋與雙倍金幣，測試 106 個。"
             "第五輪「不要只有道具、多點玩法機制」→ 第七版衝刺暴走、金幣狂熱與極限閃避，測試 110 個。"
             "第六輪「加個金幣的用途，進商店或是復活」→ 第八版金幣商店三種永久升級與局內復活，測試 115 個。"
             "第七輪「多一點創意，例如火山只能走天花板、也可以有相反的設計」→ 第九版熔岩火山與雷電雲海、不死鳥之羽，測試 121 個。"
             "第八輪「金幣生成太規律、想引誘人撞陷阱、多點地道」→ 第十版隨機金幣編隊、誘惑金幣、金幣雨、寶箱、地道與寶藏地道、S～D 評價，音效 34 種，測試 130 個。"
             "第九輪「金幣減少、商店兌換時裝、地洞機率減低」→ 第十一版金幣與地道減量、四套只改外觀的角色時裝，測試 136 個。"
             "最新的第十輪「金幣價格要提高、追加天賦系統、金幣可以去升級天賦」→ 第十二版把升級、時裝與復活全面漲價，並新增六種天賦各 5 級（升滿 24,000 金幣）、商店三分頁與主選單天賦等級；測試從 136 增加到 145 個。"
             "我們的結論是：品質不是「看起來可以」，而是「測試與模擬證明可以」。")


def slide_deploy(prs):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    header(s, 16, "佈署：零依賴靜態網站，推送即上線")
    steps = [
        ("① npm test", "145 / 145 通過；CI 第一步就擋錯", GREEN),
        ("② npm run build", "dist/：index.html、css/、src/（純複製）", CYAN),
        ("③ GitHub Pages", "已推送到 411206120/ParkourRunner，main 分支根目錄發佈", VIOLET),
        ("④ 公開網址", "https://411206120.github.io/ParkourRunner/", YELLOW),
    ]
    for i, (cmd, desc, color) in enumerate(steps):
        y = 1.3 + i * 0.83
        card(s, 0.55, y, 6.25, 0.72, fill=PANEL, line=LINE, radius=0.1)
        bar(s, 0.55, y + 0.14, 0.07, 0.44, color)
        textbox(s, 0.78, y + 0.1, 2.3, 0.5, [P(R(cmd, 13.5, color, True, font=MONO if i < 2 else FONT))], anchor="middle")
        dsize = 9.4 if i == 3 else (9.6 if i == 2 else 10.5)
        textbox(s, 3.15, y + 0.1, 3.55, 0.52, [P(R(desc, dsize, "CDD7F7"), line=1.12)], anchor="middle")
    code_card(s, 0.55, 4.66, 6.25, 2.24, """on:
  push: { branches: [main] }
jobs:
  deploy:
    steps:
      - run: npm test
      - run: npm run build
      - uses: actions/upload-pages-artifact@v3
        with: { path: dist }
      - uses: actions/deploy-pages@v4""",
              title=".github/workflows/deploy.yml（專案內附）", size=9.0, line_spacing=1.05, compact=True)
    label(s, 7.05, 1.22, "三種佈署方式", YELLOW)
    ways = [
        ("GitHub Pages（已上線）", "推送 main → Pages 由根目錄發佈；專案內附 Actions 工作流程", CYAN),
        ("Netlify Drop", "npm run build 後，把 dist/ 資料夾拖到 app.netlify.com/drop", PINK),
        ("本機／區網展示", "PORT=8080 HOST=0.0.0.0 npm start，同網段手機可連線", GREEN),
    ]
    for i, (title, desc, color) in enumerate(ways):
        y = 1.62 + i * 1.18
        card(s, 7.05, y, 5.73, 1.06, fill=PANEL, line=LINE, radius=0.08)
        bar(s, 7.05, y + 0.18, 0.07, 0.7, color)
        textbox(s, 7.28, y + 0.11, 5.3, 0.34, [P(R(title, 14.5, color, True))])
        textbox(s, 7.28, y + 0.48, 5.32, 0.52, [P(R(desc, 10.5, "CDD7F7"), line=1.2)])
    card(s, 7.05, 5.28, 5.73, 1.6, fill=PANEL2, line=GREEN, radius=0.08)
    textbox(s, 7.28, 5.38, 5.3, 0.32, [P(R("佈署前檢查清單", 12, GREEN, True))])
    checks = ["145 tests 全數通過", "dist/ 零外部請求", "響應式＋三顆觸控按鈕", "Console 0 錯誤", "CI 設定完成", "公開網址已上線"]
    for i, t in enumerate(checks):
        col, row = i % 2, i // 2
        mark = "✓"
        color = GREEN
        textbox(s, 7.28 + col * 2.72, 5.75 + row * 0.34, 2.65, 0.3, [P(R(mark + " ", 11, color, True), R(t, 10.5, "D6DDF8"))])
    notes(s, "佈署（約 35 秒）：專案是純靜態網站，建置只是把 index.html、css 和 src 複製到 dist。"
             "專案已經推送到 GitHub 的 411206120/ParkourRunner，並啟用 GitHub Pages 從 main 分支根目錄發佈；網址是 https://411206120.github.io/ParkourRunner/ ，簡報第 1 頁的 QR Code 就是連到這裡。專案內也附了 GitHub Actions 工作流程，推送時會先跑 npm test，145 個測試沒過就不會部署。"
             "也可以用 Netlify Drop 把 dist 拖上去最快；課堂展示則可以用 npm start，甚至設 HOST=0.0.0.0 讓同網段手機連進來。"
             "因為沒有後端和資料庫，佈署後沒有維運成本；玩家紀錄存在各自瀏覽器的 localStorage。任何人都可以掃描封面 QR Code 或打開公開網址直接玩。")


def slide_review(prs):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    header(s, 17, "檢討與未來展望")
    cols = [
        ("已完成", GREEN, [
            "完整循環：六區 40 種圖樣、每區 1,200 公尺",
            "模擬與渲染分離、事件驅動的架構",
            "145 個測試全過（含 19 個公平性模擬）",
            "四種動態機關＋四種環境陷阱",
            "火山只能走天花板、雷雲只能待地面",
            "八種道具、金幣商店、復活、四套時裝與六種天賦",
            "34 種合成音效、零依賴 dist 與 CI",
        ]),
        ("限制", YELLOW, [
            "圖樣 40 種、道具 8 種，機制可再更多樣",
            "時裝只改配色、天賦偏被動加成，尚無特效動畫與成就系統",
            "背景音樂只有一段循環",
            "尚無難度選擇或輔助模式",
            "未在實體 iOS／Android 完整測試",
            "沒有色盲模式或減少動態選項",
        ]),
        ("下一步", CYAN, [
            "新機制：暴走能量條、彈跳墊、移動平台",
            "更多環境陷阱：會移動的沙塵暴、漲潮泥沼",
            "更多稀有道具：彈簧鞋強化版、護盾 ×2",
            "難度選擇與每日挑戰（固定種子）",
            "商店擴充：更多時裝特效、主動天賦與金幣加成",
            "全球排行榜與成就系統、PWA 與端對端測試",
        ]),
    ]
    for i, (title, color, items) in enumerate(cols):
        x = 0.55 + i * 4.17
        card(s, x, 1.28, 3.89, 3.98, fill=PANEL, line=LINE, radius=0.06)
        bar(s, x, 1.28, 3.89, 0.07, color)
        textbox(s, x + 0.24, 1.46, 3.4, 0.42, [P(R(title, 19, color, True))])
        bullets(s, x + 0.2, 2.0, 3.5, 3.15, items, size=12.2, color="D6DDF8", bullet_color=color,
                glyph="•", gap=6, line=1.24, bold_color=color)
    card(s, 0.55, 5.45, 12.23, 1.24, fill=PANEL2, line=YELLOW, radius=0.08)
    textbox(s, 0.85, 5.56, 11.6, 0.3, [P(R("核心心得", 11.5, YELLOW, True))])
    textbox(s, 0.85, 5.88, 11.6, 0.66, [P(R("Vibe Coding 讓我很快看到成品；但真正讓作品變好的，是把設計意圖——包括使用者的回饋——變成可執行的測試與模擬。", 16.5, WHITE, True), align="center", line=1.25)], anchor="middle")
    notes(s, "檢討與展望（約 35 秒）：已完成的是完整遊戲、六區 40 種分區圖樣各 1,200 公尺、天花板與地面雙車道、三顆鍵操作、四種動態機關、四種與地圖連動的環境陷阱、火山與雷雲兩種相反設計的極限地形、八種稀有道具（含不死鳥之羽）、三種技巧機制、金幣商店三種永久升級與局內復活、第十一版的四套角色時裝、金幣與地道減量、誘惑金幣／金幣雨／寶箱／地道與寶藏地道／S～D 評價、第十二版的金幣漲價與六種天賦 × 5 級、34 種音效，145 個測試全部通過，以及全部文件與 CI 設定。"
             "限制方面，寶藏地道目前只有一種金窟主題、獎勵固定（4,200 像素、40 枚金幣、1 個寶箱）；誘惑金幣的陷阱餌對新手可能像惡意設計，只能靠紅金虛線圈辨識；時裝只改配色、天賦偏被動能力加成，還沒有特效動畫、主動技能與成就系統；音樂只有一段；還沒有難度選擇；實體手機與 Safari、Firefox 還沒完整驗證，也還沒有無障礙選項。"
             "下一步可以做更多誘惑金幣型態與寶藏地道主題、分支路線，讓環境陷阱動起來，加入更多時裝造型與特效、更多稀有道具如護盾 ×2、彈簧鞋強化版，再增加更多圖樣與區域、難度選擇與每日挑戰、做成 PWA，並補上端對端測試與無障礙設計。")


def slide_thanks(prs):
    s = prs.slides.add_slide(prs.slide_layouts[6])
    base(s)
    glow(s, 3.6, -1.2, 6.4, CYAN, 0.07)
    glow(s, 5.2, 4.2, 5.8, PINK, 0.06)
    pill(s, 5.62, 1.05, 2.1, 0.38, "CONCLUSION", PANEL2, CYAN, size=11, line=LINE, font=MONO)
    textbox(s, 0.8, 1.68, 11.73, 1.05, [P(R("謝謝聆聽", 50, WHITE, True), R("　Q&A", 50, CYAN, True), align="center", line=1.0)])
    textbox(s, 0.8, 2.92, 11.73, 0.42, [P(R("霓虹跑酷 NEON RUNNER ｜ 跑酷遊戲期末專案", 16, MUTED), align="center")])
    takes = [
        ("模擬與渲染分離", "遊戲規則可在 Node.js 直接測試，145 個測試全過。", CYAN),
        ("用證據做設計", "物理模擬與暴搜，證明 40 種圖樣、動態機關、陷阱與地道都過得了。", PINK),
        ("六區地形、金幣進化、時裝與天賦", "火山走天花板、雷雲待地面、不死鳥擋死；金幣漲價後能培育六種天賦 × 5 級、換四套時裝，復活還能打折！", YELLOW),
    ]
    for i, (title, desc, color) in enumerate(takes):
        x = 0.85 + i * 3.97
        card(s, x, 3.82, 3.7, 1.55, fill=PANEL, line=LINE, radius=0.08)
        bar(s, x + 0.24, 4.04, 0.07, 0.42, color)
        textbox(s, x + 0.42, 3.98, 3.1, 0.42, [P(R(title, 15.5, color, True))])
        textbox(s, x + 0.24, 4.5, 3.22, 0.85, [P(R(desc, 10.6, "CDD7F7"), line=1.3)])
    textbox(s, 0.8, 5.85, 11.73, 0.4, [P(R("敬請指教 · 歡迎提問", 15, WHITE, True), align="center")])
    textbox(s, 0.8, 6.3, 11.73, 0.34, [P(R("2026 年 12 月 ｜ Vibe Coding 期末專案", 11, DIM), align="center")])
    footer(s, TOTAL)
    notes(s, "結論與 Q&A（約 20 秒）：最後用三句話總結：第一，模擬與渲染分離讓遊戲規則可以被測試，145 個測試全部通過；"
             "第二，我們用物理模擬與暴力搜尋證明 40 種圖樣、四種動態機關、四種環境陷阱與火山／雷雲都過得了，第十版至第十二版再用測試證明隨機金幣、誘惑金幣、地道與寶藏地道都安全，金幣與地道減量、時裝只改外觀、六種天賦只加能力與容錯，都不影響公平性；第三，每 1,200 公尺換一個背景，六區各有專屬障礙與環境陷阱，還有八種稀有道具、三種技巧機制、金幣商店升級、四套時裝與六種天賦、局內復活，以及可以騎進滿滿金幣的寶藏地道、出口直達下一片地圖——金幣不只是分數，還是冒險、成長、外觀與救命的本錢；成品零依賴、可佈署，所有文件都已交付。"
             "我的報告到這裡結束，謝謝大家聆聽，歡迎提問。")


def build():
    prs = Presentation()
    prs.slide_width = I(SW)
    prs.slide_height = I(SH)
    prs.core_properties.title = "霓虹跑酷 NEON RUNNER｜口頭報告簡報"
    prs.core_properties.author = "霓虹跑酷專案"

    slide_cover(prs)
    slide_agenda(prs)
    slide_background(prs)
    slide_goals(prs)
    slide_gameplay(prs)
    slide_architecture(prs)
    slide_loop(prs)
    slide_spawner(prs)
    slide_fairness(prs)
    slide_art(prs)
    slide_coin(prs)
    slide_gallery(prs)
    slide_testing(prs)
    slide_vibe(prs)
    slide_fixes(prs)
    slide_deploy(prs)
    slide_review(prs)
    slide_thanks(prs)

    out = DOCS / "03_口頭報告簡報.pptx"
    prs.save(str(out))
    print("saved", out, "slides=", len(prs.slides))


if __name__ == "__main__":
    build()
