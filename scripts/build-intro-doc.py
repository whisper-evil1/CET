#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""生成《左文右题 · 作品介绍文档》。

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
        set_font(p.add_run("左文右题"), cn=CN_HEAD, size=36, bold=True, color=DEEP)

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
            ("线上地址", "https://cet-reading-82947.app.workbuddy.host/?sharecode=XRRLK7HGZP"
                         "（末尾 sharecode 即访问分享码，缺了打不开）"),
            ("作品包下载", "https://pan.baidu.com/s/1GfAe7YCJOHL_KKadEOpCTA　提取码 5uw2（永久有效）"),
            ("演示账号", "demo@cet.local / demo1234（登录页亦可一键「演示账号」）"),
            ("源码仓库", "https://github.com/whisper-evil1/CET"),
            ("题源规模", "2021.6—2026.6 四六级真题 66 套"),
            ("技术栈", "Next.js 15.5 + React 19 + TypeScript + Prisma + SQLite + NextAuth v5"),
            ("文档版本", "v2.1 · 2026 年 11 月 17 日"),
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
        set_font(p.add_run("本文件用于作品提交，共七节，与提交要求的七项一一对应。"),
                 cn=CN_BODY, size=10, color=MUTED, italic=True)
        self.pagebreak()

    def pagebreak(self):
        self.d.add_page_break()

    def h1(self, text):
        p = self.d.add_paragraph()
        p.paragraph_format.space_before = Pt(20)
        p.paragraph_format.space_after = Pt(9)
        p.paragraph_format.keep_with_next = True
        border(p, "bottom", size=6, color="E2DCCD")
        set_font(p.add_run(text), cn=CN_HEAD, size=16, bold=True, color=DEEP)

    def h2(self, text):
        p = self.d.add_paragraph()
        p.paragraph_format.space_before = Pt(13)
        p.paragraph_format.space_after = Pt(5)
        p.paragraph_format.keep_with_next = True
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

    def table(self, headers, rows, widths, font=9.5):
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
                bold = j == 0 and len(headers) > 2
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
        set_font(hp.add_run("左文右题 · 作品介绍文档"), cn=CN_BODY, size=8.5, color=MUTED)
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

    # ============ 一 ============
    doc.h1("一、项目详情及使用方式")

    doc.p("「左文右题」是给四六级备考做的一个网站，打开就能做题，不用装客户端，也不用先注册才能看内容。")

    doc.p("它要解决的问题很具体。四六级阅读的题目在文章后面，多数刷题产品把文章和题目排在同一栏：读完第二段往下滚去答题，"
          "答完再滚回来找依据。一个 section 五道题，光来回滚动就要十几次，注意力全耗在这上面。"
          "这个站把文章放左边、题目放右边，**两栏各自滚动，滚哪边另一边都不动**；切到下一题，左栏还停在你刚才读的那一行。"
          "其余功能都从这一屏延伸出来：读到的生词点一下就有释义，答错的题自动进错题本，答完还能就着原文追问 AI。")

    doc.p("题源是 2021 年 6 月到 2026 年 6 月的 66 套四六级真题，按写作、听力、阅读、翻译四块拆开；"
          "阅读下面再分选词填空、长篇阅读匹配、仔细阅读一、仔细阅读二，和考场卷面的结构对得上。"
          "全站九个一级入口：首页、闯关、创作、生词本、搜题、错题、收藏、排行、我的。"
          "首页不堆功能，只说今天做哪三件事——复习到期单词、限时阅读 5 题、写一段或创作一次，三件做完进度条走满。")

    doc.h2("1.1 功能清单")
    doc.table(
        ["模块", "具体能做什么"],
        [
            ["阅读刷题", "66 套真题；左文右题双栏独立滚动；选词填空、长篇匹配、仔细阅读分栏作答；交卷后逐题给原文依据句"],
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

    doc.h2("1.2 使用方式")
    doc.p("**先看效果**：登录页有一个「演示账号」按钮，点一下直接进，数据是预置的（27 道作答、51 个生词、20 道错题），"
          "不必注册，适合评审时快速过一遍。想看空账号的完整流程，用邮箱注册一个新号即可。")
    doc.p("**自己用，五步**：", indent=False, space_after=3)
    doc.num(1, "打开链接（要带分享码）→ 首页点「开始刷题」，或点「背今天的词」先过一遍生词。")
    doc.num(2, "选一套卷子 → 顶栏切到「阅读」→ 选「仔细阅读一」，这是最典型的左文右题场景。")
    doc.num(3, "左栏读原文，遇到不认识的词点一下；词卡给音标、释义和这句原文的语境，点「加入生词本」收走。")
    doc.num(4, "右栏选答案，交卷看解析；解析区里有「问 AI」，可以接着问「这题为什么选 D」，回答会引原文。")
    doc.num(5, "去生词本刷词，或去闯关用游戏把今天的词过一遍；两者共用同一份复习队列。")
    doc.p("**长期用**：首页今日任务每天刷新，三件事对应背、读、写三条线；错题本按知识点汇总薄弱项；"
          "排行榜按周、按月结算，四级和六级分开排，不跟不同级别的人比。", space_after=6)

    doc.h2("1.3 本地运行")
    doc.code([
        "git clone https://github.com/whisper-evil1/CET.git && cd CET/cet-reader",
        "npm install",
        "npm run setup    # prisma generate + 建表 + 灌入 66 套卷与演示数据",
        "npm run dev      # http://localhost:3000",
    ])
    doc.p("演示账号 demo@cet.local / demo1234，由种子数据生成。不配 AI Key 也能跑："
          "查词走离线词典，批改走本地规则，答疑走服务端演示流式。要接真模型，在 .env 里填 AI_API_KEY，"
          "走 OpenAI 兼容协议，DeepSeek、通义、智谱、Moonshot 都能直接用。", space_after=2)

    # ============ 二 ============
    doc.h1("二、项目亮点")

    doc.p("**1. 左边读原文，右边答题，滚哪边另一边都不动**", indent=False, space_after=2, keep_next=True)
    doc.p("两栏是两个独立的滚动容器，scrollTop 各自记。切题只替换右栏内容，左栏位置原样留着。"
          "手机屏幕窄，改成「文章 / 题目」两个 Tab，但两个容器都留在 DOM 里没有卸载，"
          "切回来位置还在——不是靠记变量再恢复，是根本没销毁过。", space_after=8)

    doc.p("**2. 查词不是「查一下」，是一条四级链路**", indent=False, space_after=2, keep_next=True)
    doc.p("点词之后依次找：内存缓存 → 内置词库 → 14930 词的离线词典 → AI 生成 → 空释义兜底。"
          "前三级命中就回写缓存，同一个词只真查一次。落空也不拦人：词先收进生词本，标一个待补释义，之后补齐。"
          "词形还原单独做了处理——「researchers」简单去掉 s 得到「researcher」还是查不到（词库只有 research），"
          "所以做递归后缀剥离和 CVC 双写辅音还原（admitted → admit），变形词才真能查到。", space_after=8)

    doc.p("**3. 背单词是三层结构：认、记、听**", indent=False, space_after=2, keep_next=True)
    doc.p("词表看全量，刷词做「认识 / 不认识」的快速判断，随身听连播朗读。三个入口读的是同一份复习队列，"
          "优先级由记忆曲线算（间隔、答对次数、最近接触时间加权），「认识 3 次」自动移出队列。"
          "在哪儿背都算数，不用怕换了个入口进度就不认了。", space_after=8)

    doc.p("**4. 背单词做成闯关，但不另起一套进度**", indent=False, space_after=2, keep_next=True)
    doc.p("14 个关卡规则各不相同：词义消除考反应，听音辨词考耳朵，拼写和听写考手，连词成句考语序，"
          "写作关卡直接写到批改。所有成绩回写生词本和错题本，不单独攒一套游戏积分——"
          "玩游戏本身就是在背单词，不是玩够了再回去背。", space_after=8)

    doc.p("**5. 创作中心解决的是「学完用不上」**", indent=False, space_after=2, keep_next=True)
    doc.p("小说英译把中文小说翻成海外读者看得懂的英文，短视频出海把中文口播稿做成带英文字幕和英文配音的成片。"
          "配音是一句一句合成语音、按真实语音时长重排字幕时间码，再把字幕烧进画面；"
          "语音比片子长的时候会轻微加速塞进去，尽量不截断半句。", space_after=8)

    doc.p("**6. 答案是提交之后才换回来的**", indent=False, space_after=2, keep_next=True)
    doc.p("题干和选项先给，答案和解析要 POST 提交之后才由服务端返回。前端拿不到，翻源码也翻不出来。"
          "私密笔记的查询条件在服务端硬编码成「当前登录用户」，公开与否由服务端判，不听前端的。", space_after=8)

    doc.p("**7. 每个功能都配了自动化验收**", indent=False, space_after=2, keep_next=True)
    doc.p("43 个验收脚本、450 多条断言。能跑接口的跑接口，要看界面的用无头浏览器跑真页面。"
          "改完一处跑一遍，比肉眼点一遍可靠——尤其是只在窄屏才犯的排版问题，肉眼根本测不出来。", space_after=2)

    # ============ 三 ============
    doc.h1("三、AI 测试技术落地使用情况概述")
    doc.p("AI 在这个项目里做两件事：进产品，也进研发。前者是给学生用的能力，后者是让代码改得动、改完敢发。")

    doc.h2("3.1 产品里的 AI 落在哪")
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

    doc.h2("3.2 三条不能让步的约束")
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

    doc.h2("3.3 AI 参与研发与验收")
    doc.p("验收脚本一律判断「结果对不对」，不看「接口通没通」。接口返回 200 但内容是空的，这种情况太常见了。")
    doc.p("配音成片这条最典型：用 silencedetect 数人声段数（6 句字幕应当切出 7 段静音间隔），"
          "用 volumedetect 看平均音量（实测 −21.6 dB，说明音轨真的换成了人声，而不是一条静音轨混过了 200），"
          "再比对成片时长与原片的偏差。三条一起看，才敢说「片子出来了」。")
    doc.bullet("**界面类验收用互补判据，防止假阳性**。生词本那次，释义列被挤成逐字竖排，只在窄屏出现，"
               "只量宽度会误判。所以同时量释义列宽（≥180px）、渲染高度（不超过 3.5 倍行高）、"
               "行内 scrollWidth 是否大于 clientWidth，三条都过才算没竖排。")
    doc.bullet("**验收跑三档**：本地开发、本地生产构建、线上。三档都过才算完成——线上跑的是构建产物，"
               "和开发环境不是一回事，只在本地点一遍就发，等于没验。")

    doc.h2("3.4 边界与已知限制")
    doc.bullet("答疑与批改的质量取决于模型；超长文章会截断上下文，只保留与当前题相关的段落。")
    doc.bullet("配音是「英文字幕驱动」：替换的是音轨，画面里的中文界面不会自动本地化；单次最多 30 句字幕。")
    doc.bullet("拍照搜题要求图片清晰、题面完整；模糊或缺题的图会要求重拍，而不是给一个像样的错答案。")
    doc.bullet("云服务不可用时全部 AI 功能降级到本地，功能不断，但表达质量会下降。")

    # ============ 四 ============
    doc.h1("四、项目中涉及的关键技术")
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
        ],
        widths=[2.4, 6.0, 7.2],
        font=9,
    )
    doc.p("实现上有几处值得记下来：", indent=False, space_after=3)
    doc.bullet("**双栏滚动**：两个容器各自 overflow 独立，切题只替换右栏子树。移动端用 Tab 切换，但两个容器都保留在 DOM 中，"
               "滚动位置天然保留，不写一行恢复逻辑。")
    doc.bullet("**查词链路**：四级依次命中，每级命中都回写缓存；词形还原用递归后缀剥离加 CVC 双写辅音还原，"
               "把 researchers、admitted 这类变形词还原到词库里的原形。")
    doc.bullet("**配音时码**：先逐句合成 mp3，一次 ffmpeg 调用批量读出每句真实时长，再按语音时长比例分配字幕时间码，"
               "最后 adelay 定位、amix 合成、字幕烧录。语音总长超过片子时用 atempo 轻微加速（上限 2 倍）塞进去。")
    doc.p("另外，产物目录与源码指纹是绑定的，指纹对不上就自动重建。这条规则看起来不起眼，"
          "但「代码改了、线上还是旧的」这种问题最耗时间，靠人工确认永远会漏。")

    # ============ 五 ============
    doc.pagebreak()
    doc.h1("五、项目相关的图片 / 照片")
    doc.p("以下截图均在线上环境用演示账号实拍，未做后期修改；图注说明每一屏在做什么。")
    doc.figure("01-home.png", "首页：今日任务与三条学习线（背单词 / 阅读闯关 / 写作翻译）")
    doc.figure("09-practice.png", "练习页：左边原文、右边题目，两栏各自滚动（仔细阅读一）")
    doc.figure("10-wordcard.png", "点词查词：词卡给音标、释义与这句话里的语境，可一键加入生词本")
    doc.figure("11-ai.png", "问 AI：抽屉内流式作答，引原文分析选项，顶部标注「云模型已接入」")
    doc.figure("02-vocab.png", "生词本：复习队列、词表与刷词 / 随身听入口，右侧显示每个词的复习进度")
    doc.figure("03-arcade.png", "闯关：14 个关卡按词汇反应 / 听 / 读写分区，成绩回写生词本")
    doc.figure("06-create.png", "创作中心：小说英译与短视频出海两条线，生成结果自动存进作品库")
    doc.figure("08-solve.png", "拍照搜题：上传题目图片，右侧给分步解答与易错点，不清晰会要求重拍")

    # ============ 六 ============
    doc.h1("六、项目之前是否发表过或获奖")
    doc.p("截至 2026 年 11 月，本项目**未公开发表、未参加任何评比、未获奖**。"
          "没有在期刊、会议、竞赛或应用商店上架，也没有以任何形式对外发布过。")
    doc.p("目前对外可见的只有三处，都是为本次提交准备的：线上演示地址（带分享码访问）、百度网盘作品包（源码、"
          "文档、种子数据打包，见封面对应链接）和 GitHub 代码仓库。"
          "线上部署的是本仓库当前代码构建出的产物，评审可以直接打开试用，不必本地跑。")

    # ============ 七 ============
    doc.h1("七、若项目是在其他项目基础上优化，请说明优化部分")
    doc.p("**不是**。项目从零开发，数据模型、页面组件、种子数据、验收脚本都是自己写的，"
          "没有套用现成模板，也没有拿别人的项目改。")
    doc.p("用到的只有通用开源依赖和公开词表，均在 package.json 里列明：Next.js、React、Prisma、NextAuth、"
          "Tailwind CSS、zustand、SWR、zod、msedge-tts、ffmpeg-static、puppeteer-core 等；"
          "离线词典基于开源 ECDICT 词表整理，词书按四六级词频筛选生成。这些是基础库与语料，不属于「在他人项目上优化」。")
    doc.p("如果要说演进，有两处属于本项目内部的版本推进：听力模块和闯关模块都是在阅读模块跑通之后加的，"
          "复用同一套题目数据和生词本，没有另起一套数据结构；创作中心是学习流程做完整之后往外延的一步，"
          "把「学」接到「用」上。两边都是自己的迭代，不涉及外部项目。")

    doc.p("本文件为作品提交说明材料，文中数据均来自演示环境，不含真实用户个人信息；"
          "涉及第三方服务与开源组件的地方已注明来源。", indent=True, color=MUTED, size=9.5)

    path = doc.save(OUT)
    print("saved:", path, "figures:", doc.figure_no)
    return path


if __name__ == "__main__":
    build()
