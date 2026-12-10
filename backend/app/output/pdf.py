"""Text-extractable PDF rendering with embedded Unicode fonts.

Each template names a bundled TrueType font (see app/output/fonts.py). Characters the font has
no glyph for are reported by the ATS check instead of being silently dropped; here they are
spelled out where there is a readable equivalent, otherwise replaced, so the PDF never shows
empty boxes.
"""

from __future__ import annotations

import io
import re
from collections.abc import Callable
from dataclasses import dataclass, replace
from datetime import date
from typing import Any
from xml.sax.saxutils import escape, quoteattr

from PIL import Image as PILImage
from PIL import ImageDraw, ImageOps
from pypdf import PdfReader
from reportlab.lib.colors import Color, HexColor, white
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import (
    BaseDocTemplate,
    Frame,
    FrameBreak,
    HRFlowable,
    Image,
    KeepTogether,
    NextPageTemplate,
    PageTemplate,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)
from reportlab.platypus.flowables import Flowable

from app.output import fonts
from app.output.order import section_order
from app.output.templates import HEADINGS, SIDEBAR_SECTIONS, Template, arrange
from app.resumes.content import Contact, ResumeContent

# Invisible characters that are dropped rather than reported.
_INVISIBLE = {"\u200b", "\u200c", "\u200d", "\ufeff"}

# Symbols with a readable spelling, used only when the font has no glyph for them.
_REPLACEMENTS = {"₹": "INR ", "→": "->", "≥": ">=", "≤": "<=", "✓": "-", "★": "*"}


def _coverage(template: Template) -> frozenset[int]:
    return fonts.coverage(template.font) & fonts.coverage(template.font_bold)


def unsupported_characters(text: str, template: Template) -> set[str]:
    """Characters in ``text`` the template's fonts cannot show (whitespace is always fine)."""
    covered = _coverage(template)
    return {
        ch
        for ch in set(text)
        if ord(ch) not in covered and not ch.isspace() and ch not in _INVISIBLE
    }


def _make_safe(template: Template) -> Callable[[str], str]:
    covered = _coverage(template)

    def safe(text: str) -> str:
        out: list[str] = []
        for ch in text:
            if ch in _INVISIBLE:
                continue
            if ord(ch) in covered or ch in "\n\t":
                out.append(ch)
            elif ch in _REPLACEMENTS:
                out.append(_REPLACEMENTS[ch])
            elif ch.isspace():
                out.append(" ")
            else:
                out.append("?")
        return "".join(out)

    return safe


def tint(hex_colour: str, amount: float = 0.12) -> Color:
    """``hex_colour`` mixed with white; ``amount`` is the share of the colour."""
    c = HexColor(hex_colour)
    return Color(*(1 - amount * (1 - v) for v in (c.red, c.green, c.blue)))


MUTED = "#4b5563"  # dates, places and other secondary text; 7:1 on white


def _href(text: str) -> str | None:
    """Where a contact detail or project link goes when clicked, or None for plain text."""
    if re.fullmatch(r"[^\s@/]+@[^\s@/]+\.[^\s@/]+", text):
        return f"mailto:{text}"
    if re.match(r"https?://\S+$", text, re.I):
        return text
    # "linkedin.com/in/name": a host with a dot, then an optional path.
    if re.fullmatch(r"(?:[a-z0-9-]+\.)+[a-z]{2,}(?:/\S*)?", text, re.I):
        return f"https://{text}"
    return None


def _linked(text: str, safe: Callable[[str], str]) -> str:
    href, shown = _href(text), escape(safe(text))
    return f"<link href={quoteattr(href)}>{shown}</link>" if href else shown


def _contact_line(
    parts: list[str], style: ParagraphStyle, width: float, safe: Callable[[str], str]
) -> Paragraph:
    """Contact details separated by bars, broken between details: never inside one, and never
    leaving a bar at the end of a line."""
    bar = "  |  "
    lines: list[list[str]] = []
    for part in parts:
        joined = bar.join([*lines[-1], part]) if lines else part
        if lines and stringWidth(safe(joined), style.fontName, style.fontSize) <= width:
            lines[-1].append(part)
        else:
            lines.append([part])
    return Paragraph(
        "<br/>".join("&nbsp; | &nbsp;".join(_linked(p, safe) for p in ln) for ln in lines), style
    )


def _dates(start: str, end: str, current: bool = False) -> str:
    end_text = "Present" if current else end
    return " – ".join(p for p in (start, end_text) if p)


def circle_photo(data: bytes, px: int = 360) -> io.BytesIO:
    """The stored square photo as a round PNG (transparent corners), for the PDF."""
    with PILImage.open(io.BytesIO(data)) as im:
        square = ImageOps.fit(im.convert("RGB"), (px, px))
    mask = PILImage.new("L", (px, px), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, px - 1, px - 1), fill=255)
    square.putalpha(mask)
    out = io.BytesIO()
    square.save(out, format="PNG")
    out.seek(0)
    return out


@dataclass
class _Styles:
    base: ParagraphStyle
    name: ParagraphStyle
    headline: ParagraphStyle
    contact: ParagraphStyle
    heading: ParagraphStyle
    entry: ParagraphStyle
    meta: ParagraphStyle
    meta_right: ParagraphStyle
    bullet: ParagraphStyle
    skill: ParagraphStyle
    rule: Color


def _styles(
    t: Template, prefix: str, text: Color, heading_colour: Color, muted: Color, band: bool
) -> _Styles:
    base = ParagraphStyle(
        f"{prefix}body",
        fontName=t.font,
        fontSize=t.body_size,
        leading=t.body_size * t.line_height,
        textColor=text,
    )
    align = TA_CENTER if t.center_header else TA_LEFT
    return _Styles(
        base=base,
        name=ParagraphStyle(
            f"{prefix}name",
            parent=base,
            fontName=t.font_bold,
            fontSize=t.name_size,
            leading=t.name_size * 1.15,
            alignment=align,
        ),
        headline=ParagraphStyle(
            f"{prefix}headline",
            parent=base,
            fontSize=t.body_size + 1.5,
            leading=(t.body_size + 1.5) * 1.35,
            textColor=heading_colour,
            alignment=align,
        ),
        contact=ParagraphStyle(
            f"{prefix}contact",
            parent=base,
            fontSize=t.body_size - 0.5,
            textColor=muted,
            spaceBefore=2,
            alignment=align,
        ),
        heading=ParagraphStyle(
            f"{prefix}heading",
            parent=base,
            fontName=t.font_bold,
            fontSize=t.heading_size,
            leading=t.heading_size * 1.25,
            textColor=heading_colour,
            spaceBefore=t.body_size * (1.5 if band else 1.1),
            spaceAfter=6 if band else 2,
            backColor=tint(t.accent) if band else None,
            borderPadding=(2, 5, 3, 5) if band else 0,
            leftIndent=5 if band else 0,
            rightIndent=5 if band else 0,
            keepWithNext=1,  # never the last line of a page
        ),
        entry=ParagraphStyle(f"{prefix}entry", parent=base, fontName=t.font_bold, keepWithNext=1),
        meta=ParagraphStyle(f"{prefix}meta", parent=base, textColor=muted),
        # The body's size, so dates share the title's baseline.
        meta_right=ParagraphStyle(
            f"{prefix}metar", parent=base, textColor=muted, alignment=TA_RIGHT
        ),
        # reportlab starts the text 0.6 em after the bullet; a smaller indent than that plus
        # the bullet's width would push the first line right of the lines below it.
        bullet=ParagraphStyle(
            f"{prefix}bullet",
            parent=base,
            leftIndent=t.body_size * 1.2,
            bulletIndent=1,
            spaceBefore=1.5,
            bulletFontName=t.font,
            bulletFontSize=t.body_size,
        ),
        # Wrapped skills hang under their group, so each group's name stands out.
        skill=ParagraphStyle(
            f"{prefix}skill", parent=base, leftIndent=10, firstLineIndent=-10, spaceBefore=1
        ),
        rule=heading_colour,
    )


_PLAIN_TABLE = [
    ("LEFTPADDING", (0, 0), (-1, -1), 0),
    ("RIGHTPADDING", (0, 0), (-1, -1), 0),
    ("TOPPADDING", (0, 0), (-1, -1), 0),
    ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
    ("VALIGN", (0, 0), (-1, -1), "TOP"),
]


def _trim(section: list[Flowable]) -> list[Flowable]:
    """Without the gap after the last entry, so every section is the same distance apart."""
    return section[:-1] if isinstance(section[-1], Spacer) else section


def _glue(section: list[Flowable]) -> list[Flowable]:
    """A section's heading (and rule) kept on the same page as its first entry.

    keepWithNext alone can't do it when that entry is itself a KeepTogether, as roles and
    projects are, so the heading joins that group.
    """
    n = 0
    while n < len(section) and section[n].getKeepWithNext():
        n += 1
    if not n or n == len(section):
        return section
    head, first = section[:n], section[n]
    joined = [*head, *first._content] if isinstance(first, KeepTogether) else [*head, first]
    return [KeepTogether(joined), *section[n + 1 :]]


def _render(
    content: ResumeContent, template: Template, title: str = "Resume", photo: bytes | None = None
) -> bytes:
    """`photo` (the user's stored photo) is drawn only by templates with `photo=True`."""
    t = template
    fonts.register(t.font)
    fonts.register(t.font_bold)
    _safe = _make_safe(t)
    c = content

    def _p(text: str, style: ParagraphStyle) -> Paragraph:
        return Paragraph(escape(_safe(text)), style)

    def _lines(parts: list[str], style: ParagraphStyle) -> Paragraph:
        return Paragraph("<br/>".join(_linked(p, _safe) for p in parts), style)

    def _bold(text: str) -> str:
        return f'<font name="{t.font_bold}">{escape(_safe(text))}</font>'

    accent = HexColor(t.accent)
    black = HexColor("#111111")
    margin = t.margin_mm * mm
    top = min(margin, 15 * mm)  # wide side margins, without an empty band at the top
    full_w = A4[0] - 2 * margin
    sidebar = t.layout == "sidebar"
    side_w = full_w * 0.32 if sidebar else 0.0
    gap = 10 * mm if sidebar else 0.0
    main_w = full_w - side_w - gap
    main = _styles(t, "m", black, accent, HexColor(MUTED), t.heading_band)
    on_solid = sidebar and t.sidebar_fill == "solid"
    side = _styles(
        t,
        "s",
        white if on_solid else black,
        white if on_solid else accent,
        white if on_solid else HexColor(MUTED),
        False,
    )
    if t.header == "banner":
        main.name.textColor = main.headline.textColor = main.contact.textColor = white
    image = Image(circle_photo(photo), 26 * mm, 26 * mm, mask="auto") if t.photo and photo else None

    contact_parts = [
        p for p in (c.contact.email, c.contact.phone, c.contact.location, *c.contact.links) if p
    ]

    def table(rows: list[list[Any]], widths: list[float], extra: list[Any] | None = None) -> Table:
        tbl = Table(rows, colWidths=widths)
        tbl.setStyle(TableStyle(_PLAIN_TABLE + (extra or [])))
        return tbl

    # ---- header -------------------------------------------------------------------------
    banner_h = 0.0  # how far down page one the banner's colour reaches

    def header() -> list[Flowable]:
        nonlocal banner_h
        s = main
        beside = {"monogram": 21 * mm}.get(t.header, 32 * mm if image is not None else 0.0)
        name = _p(c.contact.full_name, s.name) if c.contact.full_name else None
        title = _p(c.contact.headline, s.headline) if c.contact.headline else None
        line = (
            _contact_line(contact_parts, s.contact, main_w - beside, _safe)
            if contact_parts
            else None
        )
        block = [f for f in (name, title, line) if f]
        if not block:
            return []
        if t.header == "banner":
            # `paint` draws the colour edge to edge behind this block, before the text.
            band = table([[block]], [main_w])
            banner_h = top + band.wrap(main_w, A4[1])[1] + 14
            return [band, Spacer(1, 18)]
        if t.header == "split" and name:
            right = _lines(contact_parts, s.meta_right) if contact_parts else ""
            left = [f for f in (name, title) if f]
            # As wide as the longest contact line (a long link would break mid-word), up to 60%.
            longest = max(
                (
                    stringWidth(_safe(x), s.meta_right.fontName, s.meta_right.fontSize)
                    for x in contact_parts
                ),
                default=0.0,
            )
            right_w = min(max(main_w * 0.4, longest + 4), main_w * 0.6)
            return [table([[left, right]], [main_w - right_w, right_w]), Spacer(1, 6)]
        if t.header == "monogram" and name:
            initials = "".join(w[0] for w in c.contact.full_name.split()[:2]).upper()
            mono_style = ParagraphStyle(
                "mono",
                parent=s.name,
                textColor=white,
                alignment=TA_CENTER,
                fontSize=t.name_size * 0.8,
                leading=t.name_size,
            )
            box = table(
                [[_p(initials, mono_style)]],
                [16 * mm],
                [
                    ("BACKGROUND", (0, 0), (-1, -1), accent),
                    ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                    ("TOPPADDING", (0, 0), (-1, -1), 8),
                    ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
                ],
            )
            return [table([[box, block]], [16 * mm + 5 * mm, main_w - 21 * mm]), Spacer(1, 6)]
        if image is not None:
            return [
                table(
                    [[image, block]],
                    [26 * mm + 6 * mm, main_w - 32 * mm],
                    [("VALIGN", (0, 0), (-1, -1), "MIDDLE")],
                ),
                Spacer(1, 6),
            ]
        return [*block, Spacer(1, 3)]

    # ---- sections -----------------------------------------------------------------------
    def heading(text: str, s: _Styles) -> list[Flowable]:
        out: list[Flowable] = [_p(text.upper() if t.upper_headings else text, s.heading)]
        if t.heading_rule:
            rule = HRFlowable(
                width="100%", thickness=0.7, color=s.rule, spaceBefore=0, spaceAfter=4
            )
            rule.keepWithNext = 1
            out.append(rule)
        return out

    def bullets(lines: list[str], s: _Styles) -> list[Flowable]:
        return [Paragraph(escape(_safe(b)), s.bullet, bulletText="•") for b in lines]

    def pair(left: str, right: str, s: _Styles, width: float) -> Flowable:
        """One line: `left` (markup), and `right` against the right margin."""
        if not right:
            return Paragraph(left, s.base)
        right_w = min(stringWidth(_safe(right), t.font, t.body_size) + 2, width * 0.5)
        return table(
            [[Paragraph(left, s.base), Paragraph(_linked(right, _safe), s.meta_right)]],
            [width - right_w - 8, right_w + 8],
        )

    def entry(
        title: str, org: str, when: str, place: str, s: _Styles, width: float
    ) -> list[Flowable]:
        """Title and organisation with the dates at the right margin, then the place."""
        head = " — ".join([_bold(title)] + ([escape(_safe(org))] if org else []))
        return [pair(head, when, s, width)] + ([_p(place, s.meta)] if place else [])

    def dated(
        when: str, head: list[Flowable], body: list[Flowable], s: _Styles, width: float
    ) -> list[Flowable]:
        """Timeline layout: dates in a left gutter, the entry right of an accent line."""
        gutter = 35 * mm  # one line for "Mar 2022 – Present"
        cell = [_p(when, s.meta_right)] if when else []
        # The title row also holds the first line below it, so a date that wraps to two lines
        # leaves no gap; every later line is its own row, since one row can't break across pages.
        lines = [head + body[:1], *([line] for line in body[1:])]
        rows = [[cell if i == 0 else [], line] for i, line in enumerate(lines)]
        return [
            table(
                rows,
                [gutter, width - gutter],
                [
                    ("LINEBEFORE", (1, 0), (1, -1), 1.2, tint(t.accent, 0.45)),
                    ("LEFTPADDING", (1, 0), (1, -1), 10),
                    ("RIGHTPADDING", (0, 0), (0, -1), 10),
                    ("BOTTOMPADDING", (0, -1), (-1, -1), 5),
                ],
            )
        ]

    def summary(s: _Styles, width: float) -> list[Flowable]:
        return heading(HEADINGS["summary"], s) + [_p(c.summary, s.base)] if c.summary else []

    def experience(s: _Styles, width: float) -> list[Flowable]:
        if not c.experience:
            return []
        out = heading(HEADINGS["experience"], s)
        for e in c.experience:
            title, org = (e.title, e.company) if e.title else (e.company or "Role", "")
            when = _dates(e.start_date, e.end_date, e.current)
            if t.layout == "timeline":
                top = entry(title, org, "", e.location, s, width)
                out += dated(when, top, bullets(e.bullets, s), s, width)
                continue
            block = entry(title, org, when, e.location, s, width)
            out.append(KeepTogether(block + bullets(e.bullets, s)[:1]))
            out += bullets(e.bullets, s)[1:] + [Spacer(1, 5)]
        return _trim(out)

    def education(s: _Styles, width: float) -> list[Flowable]:
        if not c.education:
            return []
        out = heading(HEADINGS["education"], s)
        for d in c.education:
            degree = " in ".join(p for p in (d.degree, d.field_of_study) if p)
            when = _dates(d.start_date, d.end_date)
            school = d.institution if degree else ""
            if t.layout == "timeline":
                top = entry(degree or d.institution, "", "", school, s, width)
                out += dated(when, top, bullets(d.details, s), s, width)
                continue
            block = entry(degree or d.institution, "", when, school, s, width)
            out.append(KeepTogether(block + bullets(d.details, s)))
            out.append(Spacer(1, 4))
        return _trim(out)

    def skills(s: _Styles, width: float) -> list[Flowable]:
        if not c.skills:
            return []
        out = heading(HEADINGS["skills"], s)
        groups: dict[str, list[str]] = {}
        for sk in c.skills:
            groups.setdefault(sk.category, []).append(sk.name)
        if t.skills_table and not (sidebar and s is side):  # a narrow sidebar keeps its list
            # Category | skills, one row each, reading in that order. Each row is its own table,
            # so the heading stays with the first row and the rest can go on to the next page.
            for category, names in groups.items():
                cells = (
                    [[_p(category, s.entry), _p(", ".join(names), s.base)]]
                    if category
                    else [[_p(", ".join(names), s.base), ""]]
                )
                row = Table(cells, colWidths=[width * 0.3, width * 0.7])
                row.setStyle(
                    TableStyle(
                        [
                            ("VALIGN", (0, 0), (-1, -1), "TOP"),
                            ("BOX", (0, 0), (-1, -1), 0.5, tint(t.accent, 0.35)),
                            ("LINEAFTER", (0, 0), (0, 0), 0.5, tint(t.accent, 0.35)),
                            ("BACKGROUND", (0, 0), (0, 0), tint(t.accent, 0.08)),
                            ("LEFTPADDING", (0, 0), (-1, -1), 5),
                            ("RIGHTPADDING", (0, 0), (-1, -1), 5),
                            ("TOPPADDING", (0, 0), (-1, -1), 3),
                            ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
                            *([] if category else [("SPAN", (0, 0), (1, 0))]),
                        ]
                    )
                )
                out.append(row)
            return out
        for category, names in groups.items():
            if sidebar and s is side:  # the category, then its skills wrapped below it
                out += [_p(category, s.entry)] if category else []
                out += [_p(", ".join(names), s.base), Spacer(1, 3)]
            elif t.skills_grid:
                out += [_p(category, s.entry)] if category else []
                cells = [Paragraph(escape(_safe(n)), s.bullet, bulletText="•") for n in names]
                rows = [
                    cells[i : i + 3] + [""] * (3 - len(cells[i : i + 3]))
                    for i in range(0, len(cells), 3)
                ]
                out.append(table(rows, [width / 3] * 3, [("BOTTOMPADDING", (0, 0), (-1, -1), 1)]))
            else:
                label = _bold(f"{category}: ") if category else ""
                out.append(Paragraph(label + escape(_safe(", ".join(names))), s.skill))
        return out

    def projects(s: _Styles, width: float) -> list[Flowable]:
        if not c.projects:
            return []
        out = heading(HEADINGS["projects"], s)
        for p in c.projects:
            head = _bold(p.name or "Project")
            if p.technologies:
                tech = escape(_safe(", ".join(p.technologies)))
                head += f' | <font color="{MUTED}">{tech}</font>'
            block: list[Flowable] = [pair(head, p.url, s, width)]
            if p.description:
                block.append(_p(p.description, s.base))
            out.append(KeepTogether(block + bullets(p.bullets, s)[:1]))
            out += bullets(p.bullets, s)[1:] + [Spacer(1, 4)]
        return _trim(out)

    def certifications(s: _Styles, width: float) -> list[Flowable]:
        if not c.certifications:
            return []
        out = heading(HEADINGS["certifications"], s)
        for x in c.certifications:
            if sidebar and s is side:
                out += [_p(x.name, s.entry)] + [_p(v, s.meta) for v in (x.issuer, x.date) if v]
            else:
                # One line: a year on its own would be lost when the PDF is imported again.
                rest = "".join(f" — {escape(_safe(v))}" for v in (x.issuer, x.date) if v)
                out.append(Paragraph(_bold(x.name) + rest, s.base))
        return out

    builders: dict[str, Callable[[_Styles, float], list[Flowable]]] = {
        "summary": summary,
        "experience": experience,
        "education": education,
        "skills": skills,
        "projects": projects,
        "certifications": certifications,
    }

    side_story: list[Flowable] = []
    main_story: list[Flowable] = []
    if sidebar:
        if image is not None:
            side_story += [image, Spacer(1, 6)]
        if c.contact.full_name:
            side_story.append(_p(c.contact.full_name, side.name))
        if c.contact.headline:
            side_story.append(_p(c.contact.headline, side.headline))
        side_story += [Spacer(1, 6)] + [_lines([x], side.meta) for x in contact_parts]
    else:
        main_story += header()
    height = A4[1] - top - margin
    order = arrange(t.order, section_order(c, t.kind))
    side_keys = [k for k in order if sidebar and k in SIDEBAR_SECTIONS]

    def tall(story: list[Flowable]) -> float:
        return float(
            sum(f.wrap(side_w, height)[1] + f.getSpaceBefore() + f.getSpaceAfter() for f in story)
        )

    # The sidebar is read first and fills page one only, so whatever doesn't fit there moves,
    # last section first, to the top of the main column: the reading order stays the same.
    while (
        side_keys
        and tall(side_story + [f for k in side_keys for f in builders[k](side, side_w)]) > height
    ):
        side_keys.pop()
    for key in order:
        in_side = key in side_keys
        target = side_story if in_side else main_story
        target += _glue(builders[key](side if in_side else main, side_w if in_side else main_w))
    for o in c.other:
        main_story += _glue(
            heading(o.heading or "Additional information", main) + bullets(o.lines, main)
        )

    out = io.BytesIO()
    meta_kw: dict[str, Any] = {
        "title": _safe(title),
        "author": _safe(c.contact.full_name),
        "creator": "CorCareer AI",
    }

    def paint(canvas: Canvas, doc: BaseDocTemplate) -> None:
        if t.header == "stripe":
            canvas.setFillColor(accent)
            canvas.rect(0, 0, 5 * mm, A4[1], stroke=0, fill=1)
        if banner_h and doc.page == 1:
            canvas.setFillColor(accent)
            canvas.rect(0, A4[1] - banner_h, A4[0], banner_h, stroke=0, fill=1)
        if sidebar:
            canvas.setFillColor(accent if on_solid else tint(t.accent, 0.1))
            canvas.rect(0, 0, margin + side_w + gap * 0.4, A4[1], stroke=0, fill=1)

    doc = BaseDocTemplate(
        out,
        pagesize=A4,
        leftMargin=margin,
        rightMargin=margin,
        topMargin=top,
        bottomMargin=margin,
        **meta_kw,
    )
    if not sidebar:
        page = Frame(margin, margin, main_w, height, 0, 0, 0, 0, id="main")
        doc.addPageTemplates([PageTemplate("page", frames=[page], onPage=paint)])
        doc.build(main_story or [_p(" ", main.base)])
        return out.getvalue()

    # Sidebar: page one has the sidebar frame (filled and read first), then the main frame;
    # later pages continue the main column only. Sections that don't fit the sidebar moved to
    # the main column above.
    main_x = margin + side_w + gap
    doc.addPageTemplates(
        [
            PageTemplate(
                "first",
                frames=[
                    Frame(margin, margin, side_w, height, 0, 0, 0, 0, id="side"),
                    Frame(main_x, margin, main_w, height, 0, 0, 0, 0, id="main"),
                ],
                onPage=paint,
            ),
            PageTemplate(
                "rest", frames=[Frame(main_x, margin, main_w, height, 0, 0, 0, 0)], onPage=paint
            ),
        ]
    )
    doc.build([NextPageTemplate("rest"), *side_story, FrameBreak(), *main_story])
    return out.getvalue()


def render_pdf(
    content: ResumeContent, template: Template, title: str = "Resume", photo: bytes | None = None
) -> bytes:
    """`photo` (the user's stored photo) is drawn only by templates with `photo=True`."""
    pdf = _render(content, template, title, photo)
    t = template
    # One-page templates step the type and spacing down until it fits, never below 7.5 pt.
    while t.fit_one_page and len(PdfReader(io.BytesIO(pdf)).pages) > 1 and t.body_size > 7.5:
        t = replace(
            t,
            body_size=round(t.body_size - 0.3, 2),
            heading_size=round(t.heading_size - 0.3, 2),
            name_size=max(14.0, t.name_size - 0.5),
            margin_mm=max(9.0, t.margin_mm - 0.5),
            line_height=max(1.12, round(t.line_height - 0.02, 2)),
        )
        pdf = _render(content, t, title, photo)
    return pdf


def render_letter(
    contact: Contact,
    recipient: str,
    company: str,
    body: str,
    template: Template,
    when: date,
    title: str = "Cover letter",
) -> bytes:
    """A one-column cover letter in the template's fonts and colour, header matching the resume."""
    t = template
    fonts.register(t.font)
    fonts.register(t.font_bold)
    _safe = _make_safe(t)

    def _p(text: str, style: ParagraphStyle) -> Paragraph:
        return Paragraph(escape(_safe(text)), style)

    accent = HexColor(t.accent)
    base = ParagraphStyle(
        "body", fontName=t.font, fontSize=t.body_size + 0.5, leading=(t.body_size + 0.5) * 1.45
    )
    align = TA_CENTER if t.center_header else TA_LEFT
    name_style = ParagraphStyle(
        "name", parent=base, fontName=t.font_bold, fontSize=t.name_size, leading=t.name_size * 1.2,
        textColor=accent, alignment=align,
    )  # fmt: skip
    small = ParagraphStyle("contact", parent=base, fontSize=t.body_size, alignment=align)
    para = ParagraphStyle("para", parent=base, spaceAfter=t.body_size * 0.9)

    story: list[Flowable] = []
    if contact.full_name:
        story.append(_p(contact.full_name, name_style))
    parts = [p for p in (contact.email, contact.phone, contact.location, *contact.links) if p]
    if parts:
        # SimpleDocTemplate pads its frame by 6 pt on each side.
        width = A4[0] - 2 * (t.margin_mm + 4) * mm - 12
        story.append(_contact_line(parts, small, width, _safe))
    if t.heading_rule:
        story.append(HRFlowable(width="100%", thickness=0.6, color=accent, spaceBefore=6))
    story.append(Spacer(1, 14))
    story.append(_p(f"{when.day} {when.strftime('%B %Y')}", para))
    for part in (recipient, company):
        if part.strip():
            story.append(_p(part, base))
    story.append(Spacer(1, 10))
    story.append(_p(f"Dear {recipient.strip() or 'Hiring Manager'},", para))
    for chunk in [c.strip() for c in body.split("\n\n") if c.strip()]:
        story.append(_p(" ".join(chunk.split()), para))
    story.append(_p("Sincerely,", base))
    story.append(Spacer(1, 4))
    story.append(
        _p(contact.full_name or " ", ParagraphStyle("sign", parent=base, fontName=t.font_bold))
    )

    out = io.BytesIO()
    margin = (t.margin_mm + 4) * mm
    doc = SimpleDocTemplate(
        out, pagesize=A4, leftMargin=margin, rightMargin=margin, topMargin=margin,
        bottomMargin=margin, title=_safe(title), author=_safe(contact.full_name),
        creator="CorCareer AI",
    )  # fmt: skip
    doc.build(story)
    return out.getvalue()
