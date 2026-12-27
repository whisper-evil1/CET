#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""生成《阅栈 AI · 作品介绍文档》。

按提交要求的七项组织章节：项目详情与使用方式 / 亮点 / AI 落地与测试 /
关键技术 / 图片 / 发表获奖 / 是否基于他人项目。配图取自 shots/docx/，
由 scripts/shots-for-docx.mjs 在线上环境实拍。

排版：A4，正文宋体五号、1.6 倍行距、首行缩进两字；标题黑体；
表头深蓝底白字；图居中、图注小五号灰字。
"""
from __future__ import annotations

import os

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_LINE_SPACING
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "shots", "docx")
OUT = os.path.join(ROOT, "作品介绍文档.docx")

CN_BODY = "宋体"
CN_HEAD = "黑体"
EN_FONT = "Times New Roman"
INK = RGBColor(0x22, 0x22, 0x22)
DEEP = RGBColor(0x1F, 0x4E, 0x79)
ACCENT = RGBColor(0xC0, 0x50, 0x4D)
MUTED = RGBColor(0x6B, 0x6B, 0x6B)


def set_font(run, cn=CN_BODY, en=EN_FONT, size=10.5, bold=False, color=INK, italic=False):
    run.font.name = en
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.italic = italic
    run.font.color.rgb = color
    rpr = run._element.get_or_add_rPr()
    fonts = rpr.find(qn("w:rFonts"))
    if fonts is None:
        fonts = OxmlElement("w:rFonts")
        rpr.append(fonts)
    fonts.set(qn("w:ascii"), en)
    fonts.set(qn("w:hAnsi"), en)
    fonts.set(qn("w:eastAsia"), cn)


def shade(cell, hex_color):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), hex_color)
    tc_pr.append(shd)


def cell_margins(table, top=60, bottom=60, left=110, right=110):
    tbl_pr = table._tbl.tblPr
    mar = OxmlElement("w:tblCellMar")
    for side, value in (("top", top), ("left", left), ("bottom", bottom), ("right", right)):
        node = OxmlElement(f"w:{side}")
        node.set(qn("w:w"), str(value))
        node.set(qn("w:type"), "dxa")
        mar.append(node)
    tbl_pr.append(mar)


def border(paragraph, edge="bottom", size=6, color="D8D2C4", space=6):
    p_pr = paragraph._p.get_or_add_pPr()
    borders = p_pr.find(qn("w:pBdr"))
    if borders is None:
        borders = OxmlElement("w:pBdr")
        p_pr.append(borders)
    node = OxmlElement(f"w:{edge}")
    node.set(qn("w:val"), "single")
    node.set(qn("w:sz"), str(size))
    node.set(qn("w:space"), str(space))
    node.set(qn("w:color"), color)
    borders.append(node)


class Doc:
    def __init__(self):
        self.d = Document()
        self._page_setup()
        self._normal()
        self.figure_no = 0

    def _page_setup(self):
        s = self.d.sections[0]
        s.page_width, s.page_height = Cm(21), Cm(29.7)
        s.top_margin = Cm(2.5)
        s.bottom_margin = Cm(2.4)
        s.left_margin = Cm(2.5)
        s.right_margin = Cm(2.5)
        s.header_distance = Cm(1.4)
        s.footer_distance = Cm(1.3)

    def _normal(self):
        st = self.d.styles["Normal"]
        st.font.name = EN_FONT
        st.font.size = Pt(10.5)
        st.font.color.rgb = INK
        rpr = st.element.get_or_add_rPr()
        fonts = rpr.find(qn("w:rFonts"))
        if fonts is None:
            fonts = OxmlElement("w:rFonts")
            rpr.append(fonts)
        fonts.set(qn("w:ascii"), EN_FONT)
        fonts.set(qn("w:hAnsi"), EN_FONT)
        fonts.set(qn("w:eastAsia"), CN_BODY)
        st.paragraph_format.line_spacing = 1.6
        st.paragraph_format.space_after = Pt(4)

    # ---------- 版式元件 ----------

    def cover(self):
        p = self.d.add_paragraph()
        p.paragraph_format.space_before = Pt(48)
        p.paragraph_format.space_after = Pt(6)
        set_font(p.add_run("作品介绍文档"), cn=CN_HEAD, size=10, color=MUTED, bold=False)

        p = self.d.add_paragraph()
        p.paragraph_format.space_after = Pt(2)
        set_font(p.add_run("阅栈 AI"), cn=CN_HEAD, size=36, bold=True, color=DEEP)

        p = self.d.add_paragraph()
        p.paragraph_format.space_after = Pt(10)
        set_font(p.add_run("大学英语四六级学习平台"), cn=CN_HEAD, size=16, color=INK)

        p = self.d.add_paragraph()
        p.paragraph_format.space_after = Pt(18)
        border(p, "bottom", size=10, color="1F4E79")
        set_font(p.add_run("左边读原文，右边答题。背单词、听力、写作、创作，都围着这一屏展开。"),
                 cn=CN_BODY, size=11, color=MUTED)

        rows = [
            ("项目类型", "Web 应用，浏览器直接访问，无需安装"),
            ("线上地址", "https://cet-reading-02555.app.workbuddy.host/?sharecode=2AI33QQETY"
                         "（末尾 sharecode 即访问分享码，缺了打不开）"),
            ("作品包下载", "【待填：作品包上传百度/夸克/阿里云盘后，把分享链接与提取码填到这里】"),
            ("演示账号", "demo@cet.local / demo1234（登录页亦可一键「演示账号」）"),
            ("源码仓库", "https://github.com/whisper-evil1/CET"),
            ("题源规模", "2021.6—2026.6 四六级真题 66 套"),
            ("技术栈", "Next.js 15.5 + React 19 + TypeScript + Prisma + SQLite + NextAuth v5"),
            ("文档版本", "v4.0 · 2026 年 12 月 27 日"),
        ]
        t = self.d.add_table(rows=len(rows), cols=2)
        t.alignment = WD_TABLE_ALIGNMENT.LEFT
        t.autofit = False
        cell_margins(t, top=70, bottom=70)
        for i, (k, v) in enumerate(rows):
            c0, c1 = t.rows[i].cells
            c0.width, c1.width = Cm(3.1), Cm(12.9)
            p0 = c0.paragraphs[0]
            p0.paragraph_format.line_spacing = 1.2
            set_font(p0.add_run(k), cn=CN_HEAD, size=9.5, color=MUTED)
            p1 = c1.paragraphs[0]
            p1.paragraph_format.line_spacing = 1.2
            set_font(p1.add_run(v), cn=CN_BODY, size=9.5, color=INK)
            for c in (c0, c1):
                for side in ("top", "left", "bottom", "right"):
                    tc_pr = c._tc.get_or_add_tcPr()
                    borders = OxmlElement("w:tcBorders")
                    node = OxmlElement(f"w:{side}")
                    node.set(qn("w:val"), "nil")
                    borders.append(node)
                    tc_pr.append(borders)

        self.d.add_paragraph()
        p = self.d.add_paragraph()
        p.alignment = WD_ALIGN_PARAGRAPH.LEFT
        set_font(p.add_run("本文件用于作品提交，正文七节与提交要求的七项一一对应；后附技术信息表与说明，供核对使用。"),
                 cn=CN_BODY, size=10, color=MUTED, italic=True)
        self.pagebreak()

    def pagebreak(self):
        self.d.add_page_break()

    def toc(self):
        """目录页：插 TOC 域，按一级标题生成，页码由 Word 更新域时填入。"""
        p = self.d.add_paragraph()
        p.paragraph_format.space_before = Pt(4)
        p.paragraph_format.space_after = Pt(18)
        set_font(p.add_run("目　录"), cn=CN_HEAD, size=15, bold=True, color=DEEP)

        para = self.d.add_paragraph()
        para.paragraph_format.line_spacing = 2.0
        run = para.add_run()
        begin = OxmlElement("w:fldChar")
        begin.set(qn("w:fldCharType"), "begin")
        instr = OxmlElement("w:instrText")
        instr.set("{http://www.w3.org/XML/1998/namespace}space", "preserve")
        instr.text = ' TOC \\o "1-1" \\h \\z \\u '
        sep = OxmlElement("w:fldChar")
        sep.set(qn("w:fldCharType"), "separate")
        placeholder = OxmlElement("w:t")
        placeholder.text = "（打开文档后按 F9 更新域即可显示目录与页码）"
        end = OxmlElement("w:fldChar")
        end.set(qn("w:fldCharType"), "end")
        for node in (begin, instr, sep, placeholder, end):
            run._r.append(node)

        # 让 Word 打开时自动更新域，省掉手动按 F9
        update = OxmlElement("w:updateFields")
        update.set(qn("w:val"), "true")
        self.d.settings.element.append(update)

    def h1(self, text):
        # 挂 Heading 1 而不是纯手工格式：目录域与导航窗格都靠大纲级别抓标题
        p = self.d.add_paragraph(style="Heading 1")
        p.paragraph_format.space_before = Pt(20)
        p.paragraph_format.space_after = Pt(9)
        p.paragraph_format.keep_with_next = True
        p.paragraph_format.line_spacing = 1.4
        border(p, "bottom", size=6, color="E2DCCD")
        set_font(p.add_run(text), cn=CN_HEAD, size=16, bold=True, color=DEEP)

    def h2(self, text):
        p = self.d.add_paragraph(style="Heading 2")
        p.paragraph_format.space_before = Pt(13)
        p.paragraph_format.space_after = Pt(5)
        p.paragraph_format.keep_with_next = True
        p.paragraph_format.line_spacing = 1.4
        set_font(p.add_run(text), cn=CN_HEAD, size=12.5, bold=True, color=INK)

    def p(self, text, indent=True, space_after=4, color=INK, size=10.5, keep_next=False):
        para = self.d.add_paragraph()
        para.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
        fmt = para.paragraph_format
        fmt.first_line_indent = Pt(size * 2) if indent else Pt(0)
        fmt.space_after = Pt(space_after)
        fmt.line_spacing = 1.6
        fmt.keep_with_next = keep_next
        self._rich(para, text, size=size, color=color)
        return para

    def _rich(self, para, text, size=10.5, color=INK):
        """支持 **加粗** 标记的简易富文本。"""
        for i, chunk in enumerate(text.split("**")):
            if not chunk:
                continue
            run = para.add_run(chunk)
            set_font(run, cn=CN_BODY, size=size, bold=(i % 2 == 1), color=color)

    def bullet(self, text, size=10.5):
        para = self.d.add_paragraph()
        para.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
        fmt = para.paragraph_format
        fmt.left_indent = Cm(0.75)
        fmt.first_line_indent = Cm(-0.35)
        fmt.space_after = Pt(3)
        fmt.line_spacing = 1.55
        run = para.add_run("· ")
        set_font(run, cn=CN_BODY, size=size, color=DEEP, bold=True)
        self._rich(para, text, size=size)

    def num(self, idx, text, size=10.5):
        para = self.d.add_paragraph()
        para.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
        fmt = para.paragraph_format
        fmt.left_indent = Cm(0.85)
        fmt.first_line_indent = Cm(-0.85)
        fmt.space_after = Pt(3)
        fmt.line_spacing = 1.55
        set_font(para.add_run(f"{idx}. "), cn=CN_HEAD, size=size, bold=True, color=DEEP)
        self._rich(para, text, size=size)

    def table(self, headers, rows, widths, font=9.5, first_bold=None):
        t = self.d.add_table(rows=len(rows) + 1, cols=len(headers))
        t.alignment = WD_TABLE_ALIGNMENT.CENTER
        t.autofit = False
        t.style = "Table Grid"
        cell_margins(t)
        for j, h in enumerate(headers):
            c = t.rows[0].cells[j]
            c.width = Cm(widths[j])
            shade(c, "1F4E79")
            para = c.paragraphs[0]
            para.paragraph_format.line_spacing = 1.15
            para.paragraph_format.space_after = Pt(0)
            set_font(para.add_run(h), cn=CN_HEAD, size=font, bold=True,
                     color=RGBColor(0xFF, 0xFF, 0xFF))
        # 表头跨页重复，行内不断开：长表分页后才仍然读得懂
        header_tr = t.rows[0]._tr
        tr_pr = header_tr.get_or_add_trPr()
        th = OxmlElement("w:tblHeader")
        th.set(qn("w:val"), "true")
        tr_pr.append(th)
        for row in t.rows:
            tr_pr = row._tr.get_or_add_trPr()
            cant = OxmlElement("w:cantSplit")
            cant.set(qn("w:val"), "true")
            tr_pr.append(cant)
        for i, row in enumerate(rows):
            for j, val in enumerate(row):
                c = t.rows[i + 1].cells[j]
                c.width = Cm(widths[j])
                if i % 2 == 1:
                    shade(c, "F5F1E8")
                para = c.paragraphs[0]
                para.paragraph_format.line_spacing = 1.2
                para.paragraph_format.space_after = Pt(0)
                # 首列默认加粗（当“名词 → 说明”的键），纯文字型表格可关掉
                bold = (first_bold if first_bold is not None else (j == 0 and len(headers) > 2))
                set_font(para.add_run(val), cn=CN_BODY, size=font, bold=bold, color=INK)
        self.d.add_paragraph().paragraph_format.space_after = Pt(2)
        return t

    def code(self, lines):
        for line in lines:
            para = self.d.add_paragraph()
            fmt = para.paragraph_format
            fmt.left_indent = Cm(0.6)
            fmt.space_after = Pt(0)
            fmt.line_spacing = 1.25
            run = para.add_run(line)
            set_font(run, cn=CN_BODY, en="Consolas", size=9, color=RGBColor(0x33, 0x33, 0x33))
        self.d.add_paragraph().paragraph_format.space_after = Pt(2)

    def figure(self, filename, caption, width=15.2):
        path = os.path.join(SHOTS, filename)
        if not os.path.exists(path):
            raise SystemExit(f"缺图：{path}")
        self.figure_no += 1
        para = self.d.add_paragraph()
        para.alignment = WD_ALIGN_PARAGRAPH.CENTER
        para.paragraph_format.space_before = Pt(8)
        para.paragraph_format.space_after = Pt(3)
        para.paragraph_format.keep_with_next = True
        para.add_run().add_picture(path, width=Cm(width))
        cap = self.d.add_paragraph()
        cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
        cap.paragraph_format.space_after = Pt(12)
        set_font(cap.add_run(f"图 {self.figure_no}　{caption}"),
                 cn=CN_BODY, size=9, color=MUTED)

    def header_footer(self):
        s = self.d.sections[0]
        hp = s.header.paragraphs[0]
        hp.alignment = WD_ALIGN_PARAGRAPH.LEFT
        set_font(hp.add_run("阅栈 AI · 作品介绍文档"), cn=CN_BODY, size=8.5, color=MUTED)
        border(hp, "bottom", size=4, color="E2DCCD", space=4)

        fp = s.footer.paragraphs[0]
        fp.alignment = WD_ALIGN_PARAGRAPH.CENTER
        set_font(fp.add_run("— "), cn=CN_BODY, size=9, color=MUTED)
        run = fp.add_run()
        set_font(run, cn=CN_BODY, size=9, color=MUTED)
        fld = OxmlElement("w:fldSimple")
        fld.set(qn("w:instr"), "PAGE")
        r = OxmlElement("w:r")
        t = OxmlElement("w:t")
        t.text = "1"
        r.append(t)
        fld.append(r)
        fp._p.append(fld)
        set_font(fp.add_run(" —"), cn=CN_BODY, size=9, color=MUTED)

    def save(self, path):
        self.d.save(path)
        return path


def build():
    doc = Doc()
    doc.header_footer()
    doc.cover()
    doc.toc()
    doc.pagebreak()

    # ============ 一 初心与设计理念 ============
    doc.h1("一、网站初心与设计理念")
    doc.p("「阅栈 AI」是给四六级备考做的一个网站，浏览器打开就能用，不装客户端；没注册也能先读文章、先看题。"
          "做它的原因不复杂：四六级阅读这个题型，把读文章和答题目放在了两个位置，而多数工具只给一个位置。")

    doc.h2("（一）从一次来回滚动说起")
    doc.p("备考的时候，读完文章第一段，往下滚看第一题，选完再滚回去找依据；找到一半忘了题目问的是什么，"
          "又滚下去看一眼。一篇文章五道题，这个来回十几次。每滚一次都丢一次位置感：刚才读到哪一行、那道题的证据在哪一段，全得重新找。")
    doc.p("四六级这个题型把这件事放大了。仔细阅读单篇 300 到 400 词，长篇阅读更长，一屏放不下是常态；五道题连着出，依据句分散在不同段落，"
          "跳着看躲不掉。滚动本来是这个题型里最频繁的动作，而多数刷题应用把文章和题目排在同一列，于是最频繁的动作变成最费劲的那个。")
    doc.p("所以先定了一条规则，再谈界面：**左边永远是原文，右边永远是题目，两栏各自滚动，滚哪边另一边都不动**。"
          "栏宽怎么分、字号几档、段落高亮怎么做、手机窄屏怎么收，都从这条规则推出来。切到下一题时右栏换内容，"
          "左栏还停在刚才读的那一行——两个容器各自记自己的位置，切题不碰左栏。")
    doc.p("顺带解决了两处一直不满的地方。解析通常只给一个答案，错在哪、依据在哪都不写，可错题的价值恰恰在后半截，"
          "所以这里的解析固定给三段：正确答案、原文依据（具体到第几段第几句，把原句摘出来）、错项逐个说干扰点。"
          "查词要跳出阅读去翻词典，切回来节奏就断了，所以查词做在原地：点一下词，音标、释义、例句和这个词在本文里的那句原话一起出来，能直接听。")

    doc.h2("（二）四条设计原则")
    doc.p("上面那条规则不是孤例，它背后是四条原则。后来的每个功能都拿这四条过一遍，过不了就不做。", space_after=4)
    doc.p("**一屏只做一件事。**首页不铺功能，只说今天做哪三件事——复习到期单词、限时阅读 5 题、写一段或创作一次。"
          "练习页除了双栏对照，别的都收进抽屉。凡是需要同时看两样东西的地方，就给两个独立的栏，而不是让人来回切。")
    doc.p("**功能长在现场。**查词、看解析、问 AI、写笔记，都在读到那一句的位置打开，不跳页面。"
          "跳一次页面就断一次上下文，回来还得重新找位置——这件事在长文阅读里代价很大。")
    doc.p("**数据跟着人走。**账号做得轻：邮箱加密码就能注册，不要验证码，不绑手机。但数据全在服务端，"
          "作答、生词、笔记、收藏、打卡一样不落，换设备重新登录还在。")
    doc.p("**没有 AI 也要能用。**离线词典内置 14930 条，写作批改有本地规则，答疑有服务端演示流。"
          "AI 是加分项，不是能不能用的前提。")
    doc.figure("01-home.png", "首页：今日任务与三条学习线（背单词 / 阅读闯关 / 写作翻译）")

    # ============ 二 前置说明 ============
    doc.h1("二、前置说明：是否发表获奖、是否基于他人项目")
    doc.p("这两项放在功能之前说清楚，是因为它们决定后面所有内容怎么读：有没有对外发布过、是不是自己从零做的。")

    doc.h2("（一）之前是否发表过、是否获奖")
    doc.p("截至 2026 年 12 月，本项目**未公开发表、未参加任何评比、未获奖**。"
          "没有在期刊、会议、竞赛或应用商店上架，也没有以任何形式对外发布过。")

    doc.h2("（二）是否在其他项目基础上优化")
    doc.p("**不是**。项目从零开发，数据模型、页面组件、种子数据、验收脚本都是自己写的，"
          "没有套用现成模板，也没有拿别人的项目改。")
    doc.p("用到的只有通用开源依赖和公开词表，均在 package.json 里列明：Next.js、React、Prisma、NextAuth、"
          "Tailwind CSS、zustand、SWR、zod、msedge-tts、ffmpeg-static、puppeteer-core 等；"
          "离线词典基于开源 ECDICT 词表整理，词书按四六级词频筛选生成。这些是基础库与语料，不属于「在他人项目上优化」。")
    doc.p("如果要说演进，有三处属于本项目内部的版本推进：听力模块和闯关模块都是在阅读模块跑通之后加的，"
          "复用同一套题目数据和生词本，没有另起一套数据结构；创作中心是学习流程做完整之后往外延的一步，"
          "把「学」接到「用」上；拍照搜题是把答疑从「敲字提问」换成「拍张照片」。三处都是自己的迭代，不涉及外部项目。")

    doc.h2("（三）对外可见的三处入口")
    doc.p("目前对外可见的只有三处，都是为本次提交准备的：线上演示地址（带分享码访问）、百度网盘作品包（源码、"
          "文档、种子数据打包，见封面对应链接）和 GitHub 代码仓库。"
          "线上部署的是本仓库当前代码构建出的产物，评审可以直接打开试用，不必本地跑。")

    # ============ 三 项目详情及使用方法 ============
    doc.h1("三、项目详情及使用方法")

    doc.h2("（一）形态与入口")
    doc.p("一个 Web 应用，部署在公网，浏览器打开链接即用。桌面端按 16:10 摆两栏；手机端收成上下结构，"
          "顶栏允许折成两行，不会挤成一团。没有客户端，没有安装包，更新只影响刷新后的页面。"
          "另有一份同源的微信小程序版（原生小程序，9 个页面），读写同一套后端数据，适合手机上轻量刷词与作答。")
    doc.p("题源是 2021 年 6 月到 2026 年 6 月的 66 套四六级真题，按写作、听力、阅读、翻译四块拆开；阅读再分选词填空、"
          "长篇阅读匹配、仔细阅读一、仔细阅读二，和考场卷面结构对得上。全站九个一级入口：首页、闯关、创作、生词本、"
          "搜题、错题、收藏、排行、我的。", space_after=6)

    doc.h2("（二）能做什么")
    doc.table(
        ["模块", "具体能做什么"],
        [
            ["阅读刷题", "66 套真题；双栏对照独立滚动；选词填空、长篇匹配、仔细阅读分栏作答；交卷后逐题给原文依据句"],
            ["听力训练", "原文音频随题定位，点哪题跳到对应音频位置；听力与阅读同卷混排，按考场顺序练"],
            ["背单词", "内置三级词书（四级高频 1500、六级高频 1500、四六级必备核心 800），可自建词本、导入自定义词表"],
            ["生词本", "点词即收；三种复习方式：词表（搜索排序）、刷词（认识 / 不认识）、随身听（连播朗读）"],
            ["单词串故事", "勾 4—16 个词交给 AI 串成英文短篇，目标词加粗带中文释义；整篇可合成音频，熄屏继续听"],
            ["闯关", "14 个关卡：趣味背单词、词义消除、打地鼠、贪吃蛇、保卫战、翻牌配对、拼写、笨鸟先飞、听写、听音辨词、竞速、阅读、连词成句、写作"],
            ["写作与翻译", "按 CET 阅卷要求批改：给分、指到具体句子、给可替换表达；不配 AI 也有本地规则批改"],
            ["拍照搜题", "拍或传题目图片，识别题干 → 分步解答 → 标易错点；图不清楚会请你重拍，不硬猜"],
            ["创作中心", "小说英译（中文小说 → 海外读者读得懂的英文）、短视频出海（中文口播稿 → 带英文字幕与配音的成片）"],
            ["错题与收藏", "错题自动归集，按知识点给薄弱点分析；题目可收藏成自己的清单"],
            ["排行榜", "四级 / 六级分开，周榜与月榜；积分 = 答题数×2 + 答对数×3 + 打卡天数×10 + 生词数×1"],
            ["账号与数据", "邮箱注册登录，可绑定手机号；所有学习数据按用户隔离，私密内容只有本人能读"],
        ],
        widths=[3.0, 12.6],
    )

    doc.h2("（三）怎么用")
    doc.p("**先看效果**：登录页有一个「演示账号」按钮，点一下直接进，数据是预置的（74 道作答、65 个生词、4 个收藏、3 件创作作品），"
          "不必注册，适合评审时快速过一遍。想看空账号的完整流程，用邮箱注册一个新号即可。")
    doc.p("**自己用，五步**：", indent=False, space_after=3)
    doc.num(1, "打开链接（要带分享码）→ 首页点「开始刷题」，或点「背今天的词」先过一遍生词。")
    doc.num(2, "选一套卷子 → 顶栏切到「阅读」→ 选「仔细阅读一」，这是最典型的双栏对照场景。")
    doc.num(3, "左栏读原文，遇到不认识的词点一下；词卡给音标、释义和这句原文的语境，点「加入生词本」收走。")
    doc.num(4, "右栏选答案，交卷看解析；解析区里有「问 AI」，可以接着问「这题为什么选 D」，回答会引原文。")
    doc.num(5, "去生词本刷词，或去闯关用游戏把今天的词过一遍；两者共用同一份复习队列。")
    doc.p("**长期用**：首页今日任务每天刷新，三件事对应背、读、写三条线；错题本按知识点汇总薄弱项；"
          "排行榜按周、按月结算，四级和六级分开排，不跟不同级别的人比。", space_after=6)
    doc.figure("09-practice.png", "练习页：左边原文、右边题目，两栏各自滚动（仔细阅读一）")

    doc.h2("（四）本地跑起来")
    doc.code([
        "git clone https://github.com/whisper-evil1/CET.git && cd CET/cet-reader",
        "npm install",
        "npm run setup    # prisma generate + 建表 + 灌入 66 套卷与演示数据",
        "npm run dev      # http://localhost:3000",
    ])
    doc.p("演示账号由种子数据生成，密码在 npm run setup 的输出里打印。不配 AI Key 也能跑："
          "查词走离线词典，批改走本地规则，答疑走服务端演示流式。要接真模型，在 .env 里填 AI_API_KEY，"
          "走 OpenAI 兼容协议，DeepSeek、通义、智谱、Moonshot 都能直接用。", space_after=2)

    # ============ 四 项目亮点 ============
    doc.h1("四、项目亮点")

    doc.p("**1. 左边读原文，右边答题，滚哪边另一边都不动**", indent=False, space_after=2, keep_next=True)
    doc.p("两栏是两个独立的滚动容器，scrollTop 各自记。切题只替换右栏内容，左栏位置原样留着。"
          "手机屏幕窄，改成「文章 / 题目」两个 Tab，但两个容器都留在 DOM 里没有卸载，"
          "切回来位置还在——不是靠记变量再恢复，是根本没销毁过。", space_after=8)

    doc.p("**2. 查词不是「查一下」，是一条四级链路**", indent=False, space_after=2, keep_next=True)
    doc.p("点词之后依次找：内存缓存 → 内置词库 → 14930 词的离线词典 → AI 生成 → 空释义兜底。"
          "前三级命中就回写缓存，同一个词只真查一次。落空也不拦人：词先收进生词本，标一个待补释义，之后补齐。"
          "词形还原单独做了处理——「researchers」简单去掉 s 得到「researcher」还是查不到（词库只有 research），"
          "所以做递归后缀剥离和 CVC 双写辅音还原（admitted → admit），变形词才真能查到。", space_after=8)
    doc.figure("10-wordcard.png", "点词查词：词卡给音标、释义与这句话里的语境，可一键加入生词本")

    doc.p("**3. 背单词是三层结构：认、记、听**", indent=False, space_after=2, keep_next=True)
    doc.p("词表看全量，刷词做「认识 / 不认识」的快速判断，随身听连播朗读。三个入口读的是同一份复习队列，"
          "优先级由记忆曲线算（间隔、答对次数、最近接触时间加权），「认识 3 次」自动移出队列。"
          "在哪儿背都算数，不用怕换了个入口进度就不认了。", space_after=8)
    doc.figure("02-vocab.png", "生词本：复习队列、词表与刷词 / 随身听入口，右侧显示每个词的复习进度")

    doc.p("**4. 背单词做成闯关，但不另起一套进度**", indent=False, space_after=2, keep_next=True)
    doc.p("14 个关卡规则各不相同：词义消除考反应，听音辨词考耳朵，拼写和听写考手，连词成句考语序，"
          "写作关卡直接写到批改。所有成绩回写生词本和错题本，不单独攒一套游戏积分——"
          "玩游戏本身就是在背单词，不是玩够了再回去背。", space_after=8)
    doc.figure("03-arcade.png", "闯关：14 个关卡按词汇反应 / 听 / 读写分区，成绩回写生词本")

    doc.p("**5. 创作中心解决的是「学完用不上」**", indent=False, space_after=2, keep_next=True)
    doc.p("小说英译把中文小说翻成海外读者看得懂的英文，短视频出海把中文口播稿做成带英文字幕和英文配音的成片。"
          "配音是一句一句合成语音、按真实语音时长重排字幕时间码，再把字幕烧进画面；"
          "语音比片子长的时候会轻微加速塞进去，尽量不截断半句。", space_after=8)
    doc.figure("06-create.png", "创作中心：小说英译与短视频出海两条线，生成结果自动存进作品库")

    doc.p("**6. 答案是提交之后才换回来的**", indent=False, space_after=2, keep_next=True)
    doc.p("题干和选项先给，答案和解析要 POST 提交之后才由服务端返回。前端拿不到，翻源码也翻不出来。"
          "私密笔记的查询条件在服务端硬编码成「当前登录用户」，公开与否由服务端判，不听前端的。", space_after=8)

    doc.p("**7. 每个功能都配了自动化验收**", indent=False, space_after=2, keep_next=True)
    doc.p("93 个验收脚本、500 余条断言。能跑接口的跑接口，要看界面的用无头浏览器跑真页面。"
          "改完一处跑一遍，比肉眼点一遍可靠——尤其是只在窄屏才犯的排版问题，肉眼根本测不出来。", space_after=2)

    doc.p("**8. 学习 Agent 的建议能一键落到行动**", indent=False, space_after=2, keep_next=True)
    doc.p("学习 Agent 不止给建议。它先读当日作答、错题和生词数据，排出「今天该干什么」，"
          "再把每条建议映射成一个确定性动作：点一下就跳到对应错题直练、到生词本开刷、"
          "或者把学习报告导出成本地文件。建议清单里出现的每一项都有入口，不存在「说得对但不知道去哪做」。", space_after=8)

    doc.p("**9. AI 回答引原文，检索有重排，效果有对照**", indent=False, space_after=2, keep_next=True)
    doc.p("真题问答不是直接把问题丢给模型：先从 66 套卷 2142 题里做混合检索——BM25 词法一路、向量语义一路，"
          "融合后进重排层挑出最相关的段落，再连同题干交给模型，回答里带原文出处。"
          "检索准不准有 golden 用例回归（13 条，Recall@1 与 Recall@3 均为 100%）；"
          "功能好不好用则靠效果对照组：同一指标分实验组与对照组分开统计，看首答正确率、错题消化率这些能对账的数。", space_after=8)

    # ============ 五 AI ============
    doc.h1("五、AI 测试技术落地使用情况概述")
    doc.p("AI 在这个项目里做两件事：进产品，也进研发。前者是给学生用的能力，后者是让代码改得动、改完敢发。")

    doc.h2("（一）产品里的 AI 落在哪")
    doc.table(
        ["场景", "怎么做的", "没有 AI 时"],
        [
            ["阅读 / 听力答疑", "云模型流式作答；服务端拼好文章原文、题干、选项、我的作答再交给模型，答案引原文", "回退服务端演示流式，界面不白屏"],
            ["写作 / 翻译批改", "云模型按阅卷要求输出：分数、逐句问题、可替换表达", "本地规则批改：字数、句长、衔接词、中文标点、模板套话逐项检查，给分并指到具体句子"],
            ["拍照搜题", "视觉模型识别题干（只识别不解答，忽略个人信息）→ 脱敏 → 文本模型给分步解答", "走内置视觉通道；识别不清直接请你重拍，答案留空，不猜"],
            ["查词兜底", "词典都没命中时，OpenAI 兼容模型生成释义并回写缓存", "空释义兜底 + 待补标记，词照样能进生词本"],
            ["单词串故事", "按勾选顺序生成短篇，目标词加粗并紧跟中文释义", "提示重试，不影响已选词"],
            ["朗读与配音", "msedge-tts 合成单词、文章、故事音频；配音成片逐句合成后合成音轨", "静音降级，文字内容照常可读"],
        ],
        widths=[3.2, 7.4, 5.0],
        font=9,
    )
    doc.figure("11-ai.png", "问 AI：抽屉内流式作答，引原文分析选项，顶部标注「云模型已接入」")

    doc.h2("（二）三条不能让步的约束")
    doc.p("调用模型这件事看起来只是发个请求，实际上一半工作量在「失败怎么办」。写下来的是三条硬约束，"
          "每一条都对应一次踩过的坑。")
    doc.bullet("**免密钥**：走云服务的应用配额，终端用户不用自备 API Key。模型列表按可用性排序，flash 系优先；"
               "路由别名（auto / default）会返回 200 但不吐正文，直接排除，不让用户对着空气等。")
    doc.bullet("**上下文留在服务端**：单独开了 /api/questions/[id]/ai-context，鉴权后从库里取原文、题干、选项和本人作答，"
               "拼成系统提示词再交给前端。前端只拿这一段提示词去调模型，数据库读取不出服务端，"
               "避免前端自己拼 prompt 时把别人的数据带出去。这个接口按人 40 次 / 10 分钟限流。")
    doc.bullet("**降级要具体**：单个模型失败自动换下一个，但已经吐过字就不再换，否则前半段答案会被冲掉；"
               "流式迭代自带超时竞速，不赌 SDK 有没有把 AbortSignal 接到 socket 上。"
               "只回一句「系统繁忙」的降级，等于没降级。")

    doc.h2("（三）AI 参与研发与验收")
    doc.p("验收脚本一律判断「结果对不对」，不看「接口通没通」。接口返回 200 但内容是空的，这种情况太常见了。")
    doc.p("配音成片这条最典型：用 silencedetect 数人声段数（6 句字幕应当切出 7 段静音间隔），"
          "用 volumedetect 看平均音量（实测 −21.6 dB，说明音轨真的换成了人声，而不是一条静音轨混过了 200），"
          "再比对成片时长与原片的偏差。三条一起看，才敢说「片子出来了」。")
    doc.bullet("**界面类验收用互补判据，防止假阳性**。生词本那次，释义列被挤成逐字竖排，只在窄屏出现，"
               "只量宽度会误判。所以同时量释义列宽（≥180px）、渲染高度（不超过 3.5 倍行高）、"
               "行内 scrollWidth 是否大于 clientWidth，三条都过才算没竖排。")
    doc.bullet("**验收跑三档**：本地开发、本地生产构建、线上。三档都过才算完成——线上跑的是构建产物，"
               "和开发环境不是一回事，只在本地点一遍就发，等于没验。")
    doc.p("这里也有过一次误判。页面巡检最初拿「This page could not be found」当判据，结果把好页面判成了 404："
          "Next.js 会把 not-found 模板内联进 RSC 的飞行数据，正常页面的源码里也带着这行字。"
          "改成看页面标题与响应体特征之后才准。判据本身也会犯错，这是写脚本时才明白的事。")

    doc.h2("（四）AI 输出怎么测：三层质检与效果对照")
    doc.p("模型生成的东西不能直接信，也不该靠人工逐条看。这里用了三层，每层拦一类问题，也各自写清了为什么需要它。")
    doc.bullet("**确定性质检先过一遍**。小说英译的输出有一套固定规则检查：段落数、称谓保留、长度、"
               "有没有把中文标点漏进英文，过不了直接重生成，不把不合格的结果端给用户。"
               "对话侧另有安全审查：提示注入特征扫描、内部提示词泄露检测，23 题 golden 回归里注入拦截 9/9、泄露 0/23。"
               "生成内容不可控是常态，规则检查至少能把「结构性不合格」这一类挡在门外。")
    doc.bullet("**golden 用例锁住检索与回答**。RAG 检索有 13 条固定问答对，每次改索引或提示词就跑一遍，"
               "看 Recall@1、Recall@3 和原文引用率。模型升级最容易把「原来答得对的」悄悄改错，固定用例就是为了抓住这种回退。")
    doc.bullet("**效果对照组看数不看感觉**。「用完好像有进步」不算结论。正确率、错题消化率、7 日留存、"
               "分周趋势都做成口径纯函数（effect-metrics），实验组和对照组分开统计，"
               "连「首答对→改错→再改对不算消化」这种边界都有单测锁定。报表脚本一条命令出结果，可对账。")
    doc.bullet("**线上错答靠用户回流**。AI 回答底部有「举报 / 反馈」入口，标为错误的回答进 AiFeedback 表，"
               "管理端能按问题类型汇总。线上长尾问题靠测试脚本永远覆盖不全，用起来的人才知道哪里不对。")

    doc.h2("（五）边界与已知限制")
    doc.bullet("答疑与批改的质量取决于模型；超长文章会截断上下文，只保留与当前题相关的段落。")
    doc.bullet("配音是「英文字幕驱动」：替换的是音轨，画面里的中文界面不会自动本地化；单次最多 30 句字幕。")
    doc.bullet("拍照搜题要求图片清晰、题面完整；模糊或缺题的图会要求重拍，而不是给一个像样的错答案。")
    doc.bullet("云服务不可用时全部 AI 功能降级到本地，功能不断，但表达质量会下降。")
    doc.figure("08-solve.png", "拍照搜题：上传题目图片，右侧给分步解答与易错点，不清晰会要求重拍")

    # ============ 六 关键技术 ============
    doc.h1("六、项目中涉及的关键技术")
    doc.h2("（一）选型")
    doc.p("选型只有一条原则：让工具替人记住「改一处别漏另一处」。下面每一行都是照这条挑的，不是为了把技术栈写长。",
          space_after=5)
    doc.table(
        ["层", "选型", "为什么是它"],
        [
            ["应用框架", "Next.js 15.5（App Router）", "页面与服务端接口同仓库，接口直接读写数据库，不用另起一套后端"],
            ["前端", "React 19 + TypeScript（strict）+ Tailwind CSS v4", "strict 把空值与类型收窄问题挡在编译期；样式用设计令牌统一"],
            ["数据层", "Prisma 6.16 + SQLite，18 张表", "单机部署零运维；schema 不依赖 SQLite 方言，切 PostgreSQL 只改连接串"],
            ["认证", "NextAuth v5（Credentials）+ bcrypt + JWT Session", "服务端随时能拿到 userId，做行级数据隔离"],
            ["状态", "zustand（刷题页局部）+ SWR（服务端数据）", "双栏滚动这类高频局部状态不该进全局 store"],
            ["接口校验", "zod", "入参在一处定义，类型与运行时校验同源，不会两边写岔"],
            ["AI", "WorkBuddy cloud-service LLM（免密钥）+ OpenAI 兼容通道", "学生不用配 Key；服务端通道作为兜底，两条路都通"],
            ["语音", "msedge-tts", "纯 Node 实现，不依赖系统 TTS，也不用在服务器装 Python"],
            ["音视频", "ffmpeg-static", "时长量测、音轨合成、字幕烧录一条链走完"],
            ["测试", "puppeteer-core + 自写断言脚本", "按功能写针对性判据，比套通用框架更贴业务"],
            ["Agent 编排", "agent-planner + agent-actions（17 条白名单动作）", "建议只映射到确定性动作，不做任意执行，可控可审计"],
            ["RAG 重排", "BM25 + 向量 RRF 融合 + crossRerank", "双路召回互补，重排层再挑一遍，出处随回答给出"],
            ["工具协议", "Function Calling + MCP 双导出", "同一份工具注册表，两种协议都能接"],
        ],
        widths=[2.4, 6.0, 7.2],
        font=9,
    )
    doc.h2("（二）体量")
    doc.p("26 张数据表、87 个接口路由、46 个页面（含首页、各关游戏页、创作工作室与动态练习页）；内置 66 套真题；"
          "离线词库 14930 条约 2.3 MB，三级词书合计 3800 词（四级高频 1500、六级高频 1500、必备核心 800）；"
          "自动化脚本 149 个。")

    doc.h2("（三）环境给的三条硬限制")
    doc.p("这套东西跑在反向代理后面，有三条限制是环境定的，绕不开，只能顺着它设计。", space_after=4)
    doc.bullet("**分享码**：平台要求每个请求带 ?sharecode 或 __wb_rsc 这个 cookie，缺了直接返回 403 HTML「链接不完整」，"
               "请求根本到不了应用层。而那个 cookie 是 SameSite=None，隐私模式、App 内置浏览器、清缓存都会丢。"
               "做法是首次带码访问时把 sharecode 存进 sessionStorage，同源请求自动补参；真撞上 403 HTML 就引导回分享链接，"
               "而不是丢一个看不懂的错误页。")
    doc.bullet("**老内核**：Tailwind v4 的样式全部包在 @layer 里，Chrome 99 以下和部分安卓内置浏览器会把整层规则丢掉，"
               "页面退化成蓝色下划线的裸链接。head 最前面放一个 ES5 探针检测 CSSLayerBlockRule，缺了就挂 data-css-fallback 走降级样式；"
               "同时补上 Array.prototype.at、Object.hasOwn 这类 polyfill——Next 自己的运行时就在用，缺了连点击都没有反应。")
    doc.bullet("**容器里的 NextAuth**：signOut 会向 0.0.0.0:3000 发起内部请求，容器里经常 ECONNREFUSED 抛错；"
               "改走 server action 又被反代挡成 404。最后自建 POST /api/logout，把四个 session / callback cookie 置空立即过期，"
               "不依赖它的内部机制。")

    doc.h2("（四）跑起来之后才发现的坑")
    doc.p("下面这几条都不是设计阶段能想到的：有的只在特定浏览器出现，有的只在线上出现。列在这里，是因为它们比功能本身更花时间。",
          space_after=5)
    doc.table(
        ["现象", "根因", "怎么解决"],
        [
            ["加生词、交答案、发笔记偶尔弹「服务开小差了」",
             "内部跳转把 sharecode 丢了，请求被反代拦成 403 并返回 HTML 错误页，前端按 JSON 解析就崩",
             "提取并持久化 sharecode，请求自动携带；识别到 403 HTML 就引导回分享链接"],
            ["点「退出登录」白屏",
             "signOut 向容器内 0.0.0.0:3000 发请求常被拒，换 server action 又被反代 404",
             "自建 POST /api/logout，四个 cookie 一次清干净"],
            ["百度、迅雷内置浏览器点发音没声音",
             "这类内核没有可用语音引擎，speak() 既不抛错也不出声，旧实现静默返回",
             "顺序反过来：先播音频文件（两源依次试），再退 speechSynthesis，都不行就明说播不了"],
            ["老内核打开是蓝色下划线的裸页",
             "不支持 @layer，Tailwind v4 的样式整层失效",
             "特性探测 + 降级样式表；降级表刻意不用通配选择器，避免把自定义栅格一起改坏"],
            ["手机顶栏文字互相压",
             "窄屏一行放不下，又不允许换行",
             "允许换行，再用 order 把主入口留在第一行、次要项落到第二行"],
            ["同一邮箱重新注册被拒",
             "云端镜像表把 email 设成唯一键，本地库重建后 id 变了照样撞唯一约束",
             "唯一键换成 local_user_id，email 降为普通索引；判错误码前先剥掉 SDK 加的 DATABASE_ 前缀"],
            ["代码改完，线上还是旧版本",
             "发布时不重新构建，产物与源码对不上，人工确认永远会漏",
             "产物目录绑源码指纹，启动时比对，不一致就重建再起"],
        ],
        widths=[4.3, 5.7, 5.6],
        font=9,
        first_bold=False,
    )

    doc.h2("（五）实现细节")
    doc.p("几处值得记下来的写法：", indent=False, space_after=3)
    doc.bullet("**双栏滚动**：两个容器各自 overflow 独立，切题只替换右栏子树。移动端用 Tab 切换，但两个容器都保留在 DOM 中，"
               "滚动位置天然保留，不写一行恢复逻辑。")
    doc.bullet("**查词链路**：四级依次命中，每级命中都回写缓存；词形还原用递归后缀剥离加 CVC 双写辅音还原，"
               "把 researchers、admitted 这类变形词还原到词库里的原形。")
    doc.bullet("**配音时码**：先逐句合成 mp3，一次 ffmpeg 调用批量读出每句真实时长，再按语音时长比例分配字幕时间码，"
               "最后 adelay 定位、amix 合成、字幕烧录。语音总长超过片子时用 atempo 轻微加速（上限 2 倍）塞进去。")
    doc.p("另外，产物目录与源码指纹是绑定的，指纹对不上就自动重建。这条规则看起来不起眼，"
          "但「代码改了、线上还是旧的」这种问题最耗时间，靠人工确认永远会漏。")

    # ============ 七 图片索引 ============
    doc.pagebreak()
    doc.h1("七、项目相关的图片 / 照片")
    doc.p("八张截图都是在线上环境用演示账号实拍，未做后期修改。抓图用无头浏览器跑：登录、逐页打开、等数据加载完再截，"
          "换一版代码就重抓一次，不拿旧图充数。", space_after=5)
    doc.p("每张只截视口那一屏，不截整页——首页整页一万三千多像素，缩进 A4 只剩一条线，什么也看不清。"
          "图注写清这一屏在做什么，不看正文也能对上。为便于对照，图片已穿插在前五章相应位置，下表是索引。", space_after=8)
    doc.table(
        ["图号", "所在章节", "内容"],
        [
            ["图 1", "一、初心与设计理念", "登录后首页：今日任务与三条学习线"],
            ["图 2", "三、项目详情及使用方法", "练习页：双栏对照，两栏各自滚动"],
            ["图 3", "四、项目亮点", "点词查词：词卡与本文原句"],
            ["图 4", "四、项目亮点", "生词本：复习队列、词表、刷词与随身听"],
            ["图 5", "四、项目亮点", "闯关：14 个关卡分区"],
            ["图 6", "四、项目亮点", "创作中心：小说英译与短视频出海"],
            ["图 7", "五、AI 测试技术落地", "问 AI 抽屉：流式作答、引原文"],
            ["图 8", "五、AI 测试技术落地", "拍照搜题：分步解答与易错点"],
        ],
        widths=[1.8, 5.6, 8.6],
    )

    # ============ 附录 A ============
    doc.pagebreak()
    doc.h1("附录 A　技术信息")
    doc.h2("A.1 运行环境")
    doc.table(
        ["项", "值"],
        [
            ["运行方式", "Web 应用，服务端渲染，浏览器直接访问，免安装"],
            ["访问地址", "https://cet-reading-02555.app.workbuddy.host/?sharecode=2AI33QQETY"],
            ["演示账号", "demo@cet.local（登录页有「演示账号」按钮，可一键进入）"],
            ["作品包", "百度网盘永久链接，见封面信息表"],
            ["源码仓库", "https://github.com/whisper-evil1/CET"],
            ["支持平台", "Windows、macOS、Android、iOS 主流浏览器；含百度、迅雷等 App 内置浏览器"],
            ["数据存储", "服务端 SQLite 单文件；离线词库随应用分发，断网可查"],
        ],
        widths=[3.4, 12.6],
    )
    doc.h2("A.2 依赖与版本")
    doc.table(
        ["依赖", "版本"],
        [
            ["Next.js", "15.5.28"],
            ["React / React DOM", "19.1.0"],
            ["TypeScript", "5.x（strict）"],
            ["Tailwind CSS", "4.x"],
            ["Prisma / @prisma/client", "6.16.2"],
            ["NextAuth", "5.0.0-beta.32"],
            ["bcryptjs", "3.0.3"],
            ["zod", "4.6.7"],
            ["SWR", "2.5.1"],
            ["zustand", "5.0.16"],
            ["react-markdown / remark-gfm", "10.1.0 / 4.0.1"],
            ["msedge-tts", "2.1.1"],
            ["ffmpeg-static", "5.3.0"],
            ["puppeteer-core", "25.16.0"],
        ],
        widths=[6.2, 9.8],
    )
    doc.h2("A.3 体量数据")
    doc.table(
        ["项", "数量"],
        [
            ["数据表", "26 张"],
            ["接口路由", "87 个"],
            ["页面", "46 个（含动态练习页、各关游戏页、创作工作室、数据分析）"],
            ["一级入口", "9 个"],
            ["内置试卷", "66 套（2021.6—2026.6 四六级真题）"],
            ["词书", "3 级共 3800 词（1500 / 1500 / 800）"],
            ["离线词库", "14930 条，约 2.3 MB"],
            ["闯关关卡", "14 个"],
            ["验收脚本", "93 个，断言 500 余条"],
        ],
        widths=[3.4, 12.6],
    )
    doc.h2("A.4 云服务")
    doc.table(
        ["模块", "用途", "说明"],
        [
            ["Database", "账号凭据镜像 app_accounts", "行级策略：可写、不可读、不可改、不可删；查询策略写死 USING (false)"],
            ["Auth", "云侧身份能力", "云端不允许免验证密码注册，登录判定以本地 bcrypt 摘要为准"],
            ["LLM", "AI 答疑、批改、查词兜底", "免密钥调用，流式输出，模型列表按可用性排序，flash 系优先"],
            ["Storage", "静态资源", "按需使用"],
        ],
        widths=[2.6, 5.4, 8.0],
        font=9,
    )
    doc.h2("A.5 验收脚本")
    doc.table(
        ["脚本", "命令", "覆盖"],
        [
            ["接口回归", "npm run e2e:api", "注册、登录、读卷、答题、解析、查词、生词本、复习、收藏、笔记、打卡、排行、统计、AI 答疑、退出，含越权 401 与错误密码"],
            ["页面巡检", "npm run e2e:pages", "逐页拉取，判标题、响应体大小与内容类型，排除错误标记"],
            ["词书与生词本", "npm run e2e:vocab / e2e:vocab:ui", "词表、刷词、复习队列，以及释义列的排版判据"],
            ["云服务", "npm run verify:cloud", "凭据镜像四条边界与模型连通性"],
            ["类型与规范", "npm run typecheck / lint", "strict 类型检查与 ESLint"],
        ],
        widths=[3.0, 5.2, 7.8],
        font=9,
    )


    # ============ 附录 B ============
    doc.h1("附录 B　说明")
    doc.p("文中表数量、接口数、页面数、词库条数、词书词汇量、断言数，都是交付时从仓库源码与线上环境实测出来的，不是估算。"
          "八张截图均在线上环境用演示账号实拍，未做后期修改。")
    doc.p("文档本身也是生成出来的：正文由 scripts/build-intro-doc.py 用 python-docx 排出来，配图由 "
          "scripts/shots-for-docx.mjs 自动抓取。改内容就改脚本再重出，不手工调格式——"
          "手工排过的文档，下一轮改内容时格式一定会漂。")

    doc.p("本文件为作品提交说明材料，文中数据均来自演示环境，不含真实用户个人信息；"
          "涉及第三方服务与开源组件的地方已注明来源。", indent=True, color=MUTED, size=9.5)

    path = doc.save(OUT)
    print("saved:", path, "figures:", doc.figure_no)
    return path


if __name__ == "__main__":
    build()
