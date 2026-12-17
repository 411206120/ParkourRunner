# -*- coding: utf-8 -*-
"""python-docx 排版工具：建立一致、好看的企劃書／報告樣式。"""
import re
from pathlib import Path

from docx import Document
from docx.enum.table import WD_ALIGN_VERTICAL, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

FONT = "Microsoft JhengHei"
MONO = "Consolas"

NAVY = "1B1650"
ACCENT = "5A2BD0"
PINK = "D6248A"
CYAN = "0A8F9E"
TEXT = "222438"
MUTED = "6E6D8C"
LIGHT = "F5F3FC"

TEXT_W = 16.6  # cm（A4 21cm - 左右邊界 2.2cm*2）

PPR_ORDER = [qn("w:" + t) for t in [
    "pStyle", "keepNext", "keepLines", "pageBreakBefore", "framePr", "widowControl",
    "numPr", "suppressLineNumbers", "pBdr", "shd", "tabs", "suppressAutoHyphens",
    "kinsoku", "wordWrap", "overflowPunct", "topLinePunct", "autoSpaceDE",
    "autoSpaceDN", "bidi", "adjustRightInd", "snapToGrid", "spacing", "ind",
    "contextualSpacing", "mirrorIndents", "suppressOverlap", "jc", "textDirection",
    "textAlignment", "textboxTightWrap", "outlineLvl", "divId", "cnfStyle", "rPr",
    "sectPr", "pPrChange",
]]

TCPR_ORDER = [qn("w:" + t) for t in [
    "cnfStyle", "tcW", "gridSpan", "hMerge", "vMerge", "tcBorders", "shd", "noWrap",
    "tcMar", "textDirection", "tcFitText", "vAlign", "hideMark", "headers",
    "cellIns", "cellDel", "cellMerge", "tcPrChange",
]]

TBLPR_ORDER = [qn("w:" + t) for t in [
    "tblStyle", "tblpPr", "tblOverlap", "bidiVisual", "tblStyleRowBandSize",
    "tblStyleColBandSize", "tblW", "jc", "tblCellSpacing", "tblInd", "tblBorders",
    "shd", "tblLayout", "tblCellMar", "tblLook", "tblCaption", "tblDescription",
]]

TRPR_ORDER = [qn("w:" + t) for t in [
    "cnfStyle", "divId", "gridBefore", "gridAfter", "wBefore", "wAfter",
    "cantSplit", "trHeight", "tblHeader", "tblCellSpacing", "jc", "hidden",
]]

TOKEN_RE = re.compile(r"(\*\*.+?\*\*|`[^`]+`)")


def insert_ordered(parent, child, order):
    """依 OOXML 規定的子元素順序插入，避免 Word 開啟時顯示檔案損毀。"""
    for existing in parent.findall(child.tag):
        parent.remove(existing)
    try:
        target = order.index(child.tag)
    except ValueError:
        parent.append(child)
        return child
    for sib in list(parent):
        if sib.tag in order and order.index(sib.tag) > target:
            sib.addprevious(child)
            return child
    parent.append(child)
    return child


class DocxKit:
    def __init__(self, header_text="", footer_prefix="", title="文件"):
        self.doc = Document()
        self.fig_no = 0
        self.table_no = 0
        self.title = title
        self._setup_page()
        self._setup_styles()
        self._setup_header_footer(header_text, footer_prefix)

    # ------------------------------------------------------------------ 設定
    def _setup_page(self):
        sec = self.doc.sections[0]
        sec.page_width = Cm(21.0)
        sec.page_height = Cm(29.7)
        sec.left_margin = Cm(2.2)
        sec.right_margin = Cm(2.2)
        sec.top_margin = Cm(2.2)
        sec.bottom_margin = Cm(2.0)
        sec.header_distance = Cm(1.1)
        sec.footer_distance = Cm(1.0)

    def _style_font(self, style, size=None, bold=None, color=None, name=FONT):
        style.font.name = name
        rpr = style.element.get_or_add_rPr()
        rfonts = rpr.rFonts
        if rfonts is None:
            rfonts = OxmlElement("w:rFonts")
            rpr.insert(0, rfonts)
        for attr in ("w:ascii", "w:hAnsi", "w:eastAsia", "w:cs"):
            rfonts.set(qn(attr), name)
        if size is not None:
            style.font.size = Pt(size)
        if bold is not None:
            style.font.bold = bold
        if color is not None:
            style.font.color.rgb = RGBColor.from_string(color)

    def _setup_styles(self):
        styles = self.doc.styles
        normal = styles["Normal"]
        self._style_font(normal, size=10.5, color=TEXT)
        normal.paragraph_format.line_spacing = 1.45
        normal.paragraph_format.space_after = Pt(4)
        for sname in ("List Bullet", "List Bullet 2", "List Bullet 3", "Heading 1", "Heading 2", "Heading 3"):
            try:
                st = styles[sname]
            except KeyError:
                continue
            self._style_font(st, color=TEXT)
        # 文件屬性
        self.doc.core_properties.title = self.title
        self.doc.core_properties.author = "霓虹跑酷專案"

    def _add_field(self, par, instr, placeholder="1", size=8.5, color="8B89A8"):
        run = par.add_run()
        run.font.name = FONT
        run.font.size = Pt(size)
        run.font.color.rgb = RGBColor.from_string(color)
        b = OxmlElement("w:fldChar"); b.set(qn("w:fldCharType"), "begin")
        it = OxmlElement("w:instrText"); it.set(qn("xml:space"), "preserve"); it.text = f" {instr} "
        s = OxmlElement("w:fldChar"); s.set(qn("w:fldCharType"), "separate")
        t = OxmlElement("w:t"); t.text = placeholder
        e = OxmlElement("w:fldChar"); e.set(qn("w:fldCharType"), "end")
        for el in (b, it, s, t, e):
            run._r.append(el)

    def _setup_header_footer(self, header_text, footer_prefix):
        sec = self.doc.sections[0]
        sec.different_first_page_header_footer = True
        hp = sec.header.paragraphs[0]
        hp.alignment = WD_ALIGN_PARAGRAPH.RIGHT
        hp.paragraph_format.space_after = Pt(0)
        if header_text:
            self._run(hp, header_text, size=8.5, color="8B89A8")
            self._p_bottom_border(hp, "DAD6F0", sz=4, space=3)
        fp = sec.footer.paragraphs[0]
        fp.alignment = WD_ALIGN_PARAGRAPH.CENTER
        fp.paragraph_format.space_before = Pt(0)
        if footer_prefix:
            self._run(fp, footer_prefix + "　第 ", size=8.5, color="8B89A8")
        else:
            self._run(fp, "第 ", size=8.5, color="8B89A8")
        self._add_field(fp, "PAGE")
        self._run(fp, " 頁", size=8.5, color="8B89A8")

    # ------------------------------------------------------------------ 低階
    def _run(self, par, text, size=10.5, bold=False, color=TEXT, font=FONT, italic=False, ea=None):
        r = par.add_run(text)
        r.font.name = font
        r._element.rPr.rFonts.set(qn("w:eastAsia"), ea or (FONT if font == MONO else font))
        r.font.size = Pt(size)
        r.font.bold = bold
        r.font.italic = italic
        r.font.color.rgb = RGBColor.from_string(color)
        return r

    def _rich(self, par, text, size=10.5, color=TEXT, bold_color=None, code_color="A3246B", bold=False):
        bold_color = bold_color or ACCENT
        for tok in TOKEN_RE.split(text):
            if not tok:
                continue
            if tok.startswith("**") and tok.endswith("**") and len(tok) > 4:
                self._run(par, tok[2:-2], size=size, bold=True, color=bold_color)
            elif tok.startswith("`") and tok.endswith("`") and len(tok) > 2:
                self._run(par, tok[1:-1], size=size - 0.8, bold=bold, color=code_color, font=MONO)
            else:
                self._run(par, tok, size=size, bold=bold, color=color)

    def _p_bottom_border(self, par, color="C9C2F0", sz=8, space=4):
        pPr = par._p.get_or_add_pPr()
        pBdr = OxmlElement("w:pBdr")
        bottom = OxmlElement("w:bottom")
        bottom.set(qn("w:val"), "single")
        bottom.set(qn("w:sz"), str(sz))
        bottom.set(qn("w:space"), str(space))
        bottom.set(qn("w:color"), color)
        pBdr.append(bottom)
        insert_ordered(pPr, pBdr, PPR_ORDER)

    def _shade_cell(self, cell, fill):
        tcPr = cell._tc.get_or_add_tcPr()
        shd = OxmlElement("w:shd")
        shd.set(qn("w:val"), "clear")
        shd.set(qn("w:color"), "auto")
        shd.set(qn("w:fill"), fill)
        insert_ordered(tcPr, shd, TCPR_ORDER)

    def _cell_borders(self, cell, left=None, fill=None):
        tcPr = cell._tc.get_or_add_tcPr()
        borders = OxmlElement("w:tcBorders")
        for edge in ("top", "left", "bottom", "right"):
            el = OxmlElement(f"w:{edge}")
            spec = left if edge == "left" and left else None
            if spec:
                el.set(qn("w:val"), "single")
                el.set(qn("w:sz"), str(spec.get("sz", 24)))
                el.set(qn("w:space"), "0")
                el.set(qn("w:color"), spec.get("color", ACCENT))
            else:
                el.set(qn("w:val"), "nil")
            borders.append(el)
        insert_ordered(tcPr, borders, TCPR_ORDER)
        if fill:
            self._shade_cell(cell, fill)

    def _table_borders(self, table, color="D6D1EE", sz=4, none=False):
        tblPr = table._tbl.tblPr
        borders = OxmlElement("w:tblBorders")
        for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
            el = OxmlElement(f"w:{edge}")
            if none:
                el.set(qn("w:val"), "nil")
            else:
                el.set(qn("w:val"), "single")
                el.set(qn("w:sz"), str(sz))
                el.set(qn("w:space"), "0")
                el.set(qn("w:color"), color)
            borders.append(el)
        insert_ordered(tblPr, borders, TBLPR_ORDER)

    def _table_cell_margins(self, table, top=55, left=100, bottom=55, right=100):
        tblPr = table._tbl.tblPr
        mar = OxmlElement("w:tblCellMar")
        for edge, val in (("top", top), ("left", left), ("bottom", bottom), ("right", right)):
            el = OxmlElement(f"w:{edge}")
            el.set(qn("w:w"), str(val))
            el.set(qn("w:type"), "dxa")
            mar.append(el)
        insert_ordered(tblPr, mar, TBLPR_ORDER)

    def _table_layout(self, table, widths):
        table.autofit = False
        table.alignment = WD_TABLE_ALIGNMENT.CENTER
        for j, w in enumerate(widths):
            table.columns[j].width = Cm(w)
        for row in table.rows:
            for j, cell in enumerate(row.cells):
                cell.width = Cm(widths[j])

    def _tr_set(self, row, tag):
        trPr = row._tr.get_or_add_trPr()
        el = OxmlElement(f"w:{tag}")
        el.set(qn("w:val"), "true")
        insert_ordered(trPr, el, TRPR_ORDER)

    # ------------------------------------------------------------------ 內容
    def spacer(self, pts=4):
        par = self.doc.add_paragraph()
        par.paragraph_format.space_before = Pt(0)
        par.paragraph_format.space_after = Pt(0)
        par.paragraph_format.line_spacing = 1.0
        r = par.add_run("")
        r.font.size = Pt(pts)
        return par

    def p(self, text="", size=10.5, color=TEXT, align="justify", space_before=0, space_after=5,
          line_spacing=1.38, indent=None, bold=False, rich=True, keep_with_next=False):
        par = self.doc.add_paragraph()
        self._apply_pending_break(par)
        pf = par.paragraph_format
        pf.space_before = Pt(space_before)
        pf.space_after = Pt(space_after)
        pf.line_spacing = line_spacing
        pf.keep_with_next = keep_with_next
        if indent is not None:
            pf.left_indent = Cm(indent)
        align_map = {
            "left": WD_ALIGN_PARAGRAPH.LEFT,
            "center": WD_ALIGN_PARAGRAPH.CENTER,
            "right": WD_ALIGN_PARAGRAPH.RIGHT,
            "justify": WD_ALIGN_PARAGRAPH.JUSTIFY,
        }
        par.alignment = align_map.get(align, WD_ALIGN_PARAGRAPH.JUSTIFY)
        if rich:
            self._rich(par, text, size=size, color=color, bold=bold)
        else:
            self._run(par, text, size=size, color=color, bold=bold)
        return par

    def h1(self, text, page_break=False, number=None):
        par = self.doc.add_paragraph(style="Heading 1")
        if page_break:
            par.paragraph_format.page_break_before = True
        else:
            self._apply_pending_break(par)
        pf = par.paragraph_format
        pf.space_before = Pt(4 if page_break else 18)
        pf.space_after = Pt(10)
        pf.keep_with_next = True
        pf.line_spacing = 1.2
        self._run(par, "▍", size=20, bold=True, color=PINK)
        self._run(par, text, size=18, bold=True, color=NAVY)
        self._p_bottom_border(par, "C9C2F0", sz=8, space=6)
        return par

    def h2(self, text):
        par = self.doc.add_paragraph(style="Heading 2")
        pf = par.paragraph_format
        pf.space_before = Pt(12)
        pf.space_after = Pt(4)
        pf.keep_with_next = True
        pf.line_spacing = 1.25
        self._run(par, "▍ ", size=12.5, bold=True, color=ACCENT)
        self._run(par, text, size=13, bold=True, color=NAVY)
        return par

    def h3(self, text):
        par = self.doc.add_paragraph(style="Heading 3")
        pf = par.paragraph_format
        pf.space_before = Pt(8)
        pf.space_after = Pt(2)
        pf.keep_with_next = True
        pf.line_spacing = 1.25
        self._run(par, "• ", size=11.5, bold=True, color=PINK)
        self._run(par, text, size=11, bold=True, color=NAVY)
        return par

    def bullet(self, text, level=0, size=10.5, space_after=2):
        style = "List Bullet" if level == 0 else ("List Bullet 2" if level == 1 else "List Bullet 3")
        try:
            par = self.doc.add_paragraph(style=style)
        except KeyError:
            par = self.doc.add_paragraph(style="List Bullet")
        pf = par.paragraph_format
        pf.space_after = Pt(space_after)
        pf.line_spacing = 1.4
        pf.space_before = Pt(0)
        self._rich(par, text, size=size)
        return par

    def num(self, n, text, size=10.5, indent=0.72):
        par = self.doc.add_paragraph()
        pf = par.paragraph_format
        pf.left_indent = Cm(indent)
        pf.first_line_indent = Cm(-indent)
        pf.space_after = Pt(3)
        pf.line_spacing = 1.42
        self._run(par, f"{n}.", size=size, bold=True, color=ACCENT)
        self._run(par, "\t", size=size)
        self._rich(par, text, size=size)
        # 設定定位點讓文字對齊
        pPr = par._p.get_or_add_pPr()
        tabs = OxmlElement("w:tabs")
        tab = OxmlElement("w:tab")
        tab.set(qn("w:val"), "left")
        tab.set(qn("w:pos"), str(int(indent * 567)))
        tabs.append(tab)
        insert_ordered(pPr, tabs, PPR_ORDER)
        return par

    def _cell_write(self, cell, text, fill=None, color=TEXT, size=9.5, bold=False,
                    align="left", header=False, rich=True, bold_color=None):
        cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        if fill:
            self._shade_cell(cell, fill)
        par = cell.paragraphs[0]
        pf = par.paragraph_format
        pf.space_before = Pt(1.5)
        pf.space_after = Pt(1.5)
        pf.line_spacing = 1.28
        align_map = {"left": WD_ALIGN_PARAGRAPH.LEFT, "center": WD_ALIGN_PARAGRAPH.CENTER, "right": WD_ALIGN_PARAGRAPH.RIGHT}
        par.alignment = align_map.get(align, WD_ALIGN_PARAGRAPH.LEFT)
        if header:
            self._run(par, text, size=size, bold=True, color=color)
        elif rich:
            self._rich(par, text, size=size, color=color, bold=bold, bold_color=bold_color or color)
        else:
            self._run(par, text, size=size, color=color, bold=bold)

    def table(self, headers, rows, widths, caption=None, font_size=9.3, header_fill=NAVY,
              header_color="FFFFFF", zebra="F6F4FC", center_cols=None, first_col_bold=False,
              caption_extra=None, label=None):
        if caption is not None:
            self.table_no += 1
            cap = self.doc.add_paragraph()
            cap.alignment = WD_ALIGN_PARAGRAPH.LEFT
            pf = cap.paragraph_format
            pf.space_before = Pt(6)
            pf.space_after = Pt(3)
            pf.keep_with_next = True
            prefix = label if label else f"表 {self.table_no}"
            self._run(cap, prefix + "　", size=9, bold=True, color=PINK)
            self._run(cap, caption, size=9.3, bold=True, color=NAVY)
            if caption_extra:
                self._run(cap, "　" + caption_extra, size=8.2, color=MUTED)
        center_cols = center_cols or set()
        t = self.doc.add_table(rows=1 + len(rows), cols=len(headers))
        self._table_borders(t, "D6D1EE", sz=4)
        self._table_cell_margins(t)
        self._table_layout(t, widths)

        # 表頭
        for j, h in enumerate(headers):
            self._cell_write(t.rows[0].cells[j], h, fill=header_fill, color=header_color,
                             size=font_size, align="center", header=True)
        self._tr_set(t.rows[0], "tblHeader")
        self._tr_set(t.rows[0], "cantSplit")

        for i, row in enumerate(rows):
            fill = zebra if i % 2 == 1 else "FFFFFF"
            for j, val in enumerate(row):
                text = "" if val is None else str(val)
                align = "center" if j in center_cols else "left"
                bold = first_col_bold and j == 0
                self._cell_write(t.rows[i + 1].cells[j], text, fill=fill, color=TEXT, size=font_size,
                                 bold=bold, align=align, rich=True, bold_color=NAVY)
            self._tr_set(t.rows[i + 1], "cantSplit")
        # 小表盡量整張留在同一頁；大表允許跨頁但表頭與第一列在一起（表頭會自動重複）
        if len(rows) <= 9:
            for r_idx in range(len(rows)):
                for cell in t.rows[r_idx].cells:
                    for par in cell.paragraphs:
                        par.paragraph_format.keep_with_next = True
        else:
            for cell in t.rows[0].cells:
                for par in cell.paragraphs:
                    par.paragraph_format.keep_with_next = True
        self.spacer(5)
        return t

    def code_block(self, code, size=8.4, fill="F6F4FC", label=None):
        t = self.doc.add_table(rows=1, cols=1)
        self._table_borders(t, none=True)
        self._table_cell_margins(t, top=90, left=150, bottom=90, right=130)
        self._table_layout(t, [TEXT_W])
        cell = t.rows[0].cells[0]
        self._shade_cell(cell, fill)
        self._cell_borders(cell, left={"sz": 24, "color": ACCENT})
        lines = code.strip("\n").split("\n")
        if label:
            lp = cell.paragraphs[0]
            lp.paragraph_format.space_after = Pt(2)
            self._run(lp, label, size=size - 1.2, bold=True, color=ACCENT, font=FONT)
            first = False
        else:
            first = True
        for line in lines:
            par = cell.paragraphs[0] if first else cell.add_paragraph()
            first = False
            pf = par.paragraph_format
            pf.space_before = Pt(0)
            pf.space_after = Pt(0)
            pf.line_spacing = 1.18
            self._run(par, line if line else " ", size=size, color="2A2452", font=MONO)
        self.spacer(5)
        return t

    def callout(self, title, text, fill="EEF3FF", bar="5A2BD0", title_color=None, size=10):
        t = self.doc.add_table(rows=1, cols=1)
        self._table_borders(t, none=True)
        self._table_cell_margins(t, top=100, left=170, bottom=100, right=140)
        self._table_layout(t, [TEXT_W])
        cell = t.rows[0].cells[0]
        self._cell_borders(cell, left={"sz": 28, "color": bar}, fill=fill)
        par = cell.paragraphs[0]
        pf = par.paragraph_format
        pf.space_after = Pt(2)
        pf.line_spacing = 1.25
        self._run(par, "▎ " + title, size=size, bold=True, color=title_color or bar)
        if text:
            p2 = cell.add_paragraph()
            pf2 = p2.paragraph_format
            pf2.space_before = Pt(1)
            pf2.space_after = Pt(0)
            pf2.line_spacing = 1.42
            self._rich(p2, text, size=size - 0.3, bold_color=title_color or bar, code_color="A3246B")
        self.spacer(5)
        return t

    def figure(self, path, width_cm, caption, space_before=4, label=None):
        par = self.doc.add_paragraph()
        par.alignment = WD_ALIGN_PARAGRAPH.CENTER
        pf = par.paragraph_format
        pf.space_before = Pt(space_before)
        pf.space_after = Pt(2)
        pf.keep_with_next = True
        run = par.add_run()
        run.add_picture(str(path), width=Cm(width_cm))
        self.fig_no += 1
        cap = self.doc.add_paragraph()
        cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
        cap.paragraph_format.space_after = Pt(8)
        prefix = label if label else f"圖 {self.fig_no}"
        self._run(cap, prefix + "　", size=8.8, bold=True, color=PINK)
        self._run(cap, caption, size=8.8, color=MUTED)
        return par

    def add_image_inline_para(self, path, width_cm, align="center", space_after=4, caption=None):
        par = self.doc.add_paragraph()
        par.alignment = WD_ALIGN_PARAGRAPH.CENTER if align == "center" else WD_ALIGN_PARAGRAPH.LEFT
        par.paragraph_format.space_before = Pt(2)
        par.paragraph_format.space_after = Pt(space_after)
        par.paragraph_format.keep_with_next = bool(caption)
        run = par.add_run()
        run.add_picture(str(path), width=Cm(width_cm))
        if caption:
            cap = self.doc.add_paragraph()
            cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
            cap.paragraph_format.space_after = Pt(8)
            self._run(cap, caption, size=8.8, color=MUTED)
        return par

    # ------------------------------------------------------------------ 封面/目錄
    def cover(self, eyebrow, title_left, title_right, subtitle, tagline, image_path, meta_rows,
              date_line, image_width=14.2):
        doc = self.doc
        sp = doc.add_paragraph()
        sp.paragraph_format.space_after = Pt(0)
        sp.paragraph_format.space_before = Pt(2)
        sp.paragraph_format.line_spacing = 1.0
        r = sp.add_run("")
        r.font.size = Pt(4)

        p1 = doc.add_paragraph()
        p1.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p1.paragraph_format.space_after = Pt(4)
        self._run(p1, eyebrow, size=10.5, bold=True, color=ACCENT)

        p2 = doc.add_paragraph()
        p2.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p2.paragraph_format.space_before = Pt(0)
        p2.paragraph_format.space_after = Pt(0)
        p2.paragraph_format.line_spacing = 1.0
        self._run(p2, title_left, size=34, bold=True, color=NAVY)
        self._run(p2, title_right, size=34, bold=True, color=PINK)

        p3 = doc.add_paragraph()
        p3.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p3.paragraph_format.space_before = Pt(2)
        p3.paragraph_format.space_after = Pt(2)
        self._run(p3, subtitle, size=14, bold=True, color=ACCENT)

        p4 = doc.add_paragraph()
        p4.alignment = WD_ALIGN_PARAGRAPH.CENTER
        p4.paragraph_format.space_after = Pt(6)
        self._run(p4, tagline, size=10.5, color=MUTED)

        rule = doc.add_paragraph()
        rule.paragraph_format.space_before = Pt(0)
        rule.paragraph_format.space_after = Pt(6)
        rule.paragraph_format.line_spacing = 1.0
        self._run(rule, " ", size=2)
        self._p_bottom_border(rule, PINK, sz=12, space=1)

        img_p = doc.add_paragraph()
        img_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        img_p.paragraph_format.space_before = Pt(0)
        img_p.paragraph_format.space_after = Pt(8)
        img_p.paragraph_format.keep_with_next = True
        img_p.add_run().add_picture(str(image_path), width=Cm(image_width))

        # 資訊表（無框線）
        t = doc.add_table(rows=len(meta_rows), cols=2)
        self._table_borders(t, none=True)
        self._table_cell_margins(t, top=30, left=140, bottom=30, right=120)
        self._table_layout(t, [3.6, 12.4])
        for i, (label, value) in enumerate(meta_rows):
            c0, c1 = t.rows[i].cells[0], t.rows[i].cells[1]
            self._shade_cell(c0, NAVY)
            self._shade_cell(c1, "F5F3FC")
            par0 = c0.paragraphs[0]
            par0.alignment = WD_ALIGN_PARAGRAPH.CENTER
            par0.paragraph_format.space_before = Pt(2)
            par0.paragraph_format.space_after = Pt(2)
            self._run(par0, label, size=9.5, bold=True, color="FFFFFF")
            c0.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
            par1 = c1.paragraphs[0]
            par1.paragraph_format.space_before = Pt(2)
            par1.paragraph_format.space_after = Pt(2)
            self._run(par1, value, size=10, color=TEXT)
            c1.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
            self._tr_set(t.rows[i], "cantSplit")

        pd = doc.add_paragraph()
        pd.alignment = WD_ALIGN_PARAGRAPH.CENTER
        pd.paragraph_format.space_before = Pt(10)
        self._run(pd, date_line, size=10, color=MUTED)

    def toc(self, entries, title="目　錄"):
        p = self.doc.add_paragraph()
        self._apply_pending_break(p)
        p.alignment = WD_ALIGN_PARAGRAPH.LEFT
        p.paragraph_format.space_before = Pt(4)
        p.paragraph_format.space_after = Pt(12)
        self._run(p, "▍", size=22, bold=True, color=PINK)
        self._run(p, title, size=20, bold=True, color=NAVY)
        self._p_bottom_border(p, "C9C2F0", sz=8, space=6)
        self._toc_top_count = 0
        for level, text in entries:
            par = self.doc.add_paragraph()
            pf = par.paragraph_format
            pf.space_before = Pt(5 if level == 0 else 0)
            pf.space_after = Pt(0)
            pf.line_spacing = 1.12
            if level == 0:
                pf.left_indent = Cm(0)
                if self._toc_top_count > 0:
                    pf.space_before = Pt(5)
                self._toc_top_count += 1
                self._run(par, text, size=11, bold=True, color=NAVY)
            elif level == 1:
                pf.left_indent = Cm(0.9)
                self._run(par, text, size=9.6, color=TEXT)
            else:
                pf.left_indent = Cm(1.8)
                self._run(par, text, size=9.2, color=MUTED)

    def _apply_pending_break(self, par):
        # 把「下一段從新頁開始」設在段落屬性上，而不是插入一個只含分頁符的空段落，
        # 避免前一段剛好填滿頁面時多出一張空白頁。
        if getattr(self, "_pending_break", False):
            par.paragraph_format.page_break_before = True
            self._pending_break = False
        return par

    def page_break(self):
        self._pending_break = True

    def save(self, path):
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        self.doc.save(str(path))
        return path
