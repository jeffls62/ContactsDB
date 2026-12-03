# Builds the Contacts User Guide in the Information Mapping style.
# The template (template.docx) is the original guide's Word file with its content removed: its
# styles, numbering and settings are kept, and this script writes the body from content.py.
#
#   python3 docgen.py <template.docx> <screenshots folder> <output.docx> [pages.json]
#
# Usually run through build.py. pages.json (heading -> page) fills in the table of contents.
import re, sys, os, shutil, zipfile, json
from xml.sax.saxutils import escape
from PIL import Image
import datetime

# The guide shows the version in package.json (the one in the About box and installer names).
VERSION = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'package.json'), encoding='utf-8'))['version']
EDITION = datetime.date.today().strftime('%B %Y')

ORIG = sys.argv[1]          # template .docx
SHOTS = sys.argv[2]         # folder of screenshots
OUT = sys.argv[3]           # output .docx
PAGES = json.load(open(sys.argv[4])) if len(sys.argv) > 4 and os.path.exists(sys.argv[4]) else {}

LABEL_W, TEXT_W = 2178, 7182          # block label / block text columns (dxa), as in the original
EMU_PER_DXA = 635

body = []          # body XML chunks
images = []        # (rId, filename)
toc_entries = []   # (level, number, title, anchor)
fig_entries = []   # (number, caption, anchor)
nav_entries = []   # headings and figures in document order, for finding their pages: (key, text to find)
counters = [0, 0]
bm_id = [100]
docpr = [5000]
num_instances = []  # extra <w:num> for restarting step numbering

# ------------------------------------------------------------------ inline text ----
def runs(text, base_rpr=''):
    """Mini markup: **bold**, //italic//, [[anchor|text]] internal link."""
    out = []
    pos = 0
    for m in re.finditer(r'\*\*(.+?)\*\*|//(.+?)//|\[\[([^|\]]+)\|([^\]]+)\]\]', text):
        if m.start() > pos:
            out.append(run(text[pos:m.start()], base_rpr))
        if m.group(1) is not None:
            out.append(run(m.group(1), base_rpr + '<w:b/>'))
        elif m.group(2) is not None:
            out.append(run(m.group(2), base_rpr + '<w:i/>'))
        else:
            out.append(f'<w:hyperlink w:anchor="{m.group(3)}" w:history="1">{run(m.group(4), "<w:rStyle w:val=\"Hyperlink\"/>" + base_rpr)}</w:hyperlink>')
        pos = m.end()
    if pos < len(text):
        out.append(run(text[pos:], base_rpr))
    return ''.join(out)

def run(t, rpr=''):
    r = f'<w:rPr>{rpr}</w:rPr>' if rpr else ''
    return f'<w:r>{r}<w:t xml:space="preserve">{escape(t)}</w:t></w:r>'

def ptext(text, extra_ppr='', style='ParagraphText', before=60):
    sp = f'<w:spacing w:before="{before}"/>' if before is not None else ''
    return f'<w:p><w:pPr><w:pStyle w:val="{style}"/>{extra_ppr}{sp}<w:ind w:right="144"/></w:pPr>{runs(text)}</w:p>'

def bullets(items, level=0):
    return ''.join(
        f'<w:p><w:pPr><w:pStyle w:val="ParagraphText"/><w:numPr><w:ilvl w:val="{level}"/><w:numId w:val="2"/></w:numPr><w:spacing w:before="60"/><w:ind w:right="144"/></w:pPr>{runs(i)}</w:p>'
        for i in items)

def new_num():
    nid = 200 + len(num_instances)
    num_instances.append(f'<w:num w:numId="{nid}"><w:abstractNumId w:val="21"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="1"/></w:lvlOverride></w:num>')
    return nid

def numbered(items):
    nid = new_num()
    return ''.join(
        f'<w:p><w:pPr><w:pStyle w:val="ParagraphText"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="{nid}"/></w:numPr><w:spacing w:before="60"/><w:ind w:left="360" w:right="144" w:hanging="360"/></w:pPr>{runs(i)}</w:p>'
        for i in items)

# ------------------------------------------------------------------ tables ----
BORDERS = '<w:tblBorders>' + ''.join(f'<w:{s} w:val="single" w:sz="4" w:space="0" w:color="000000"/>' for s in ('top', 'left', 'bottom', 'right', 'insideH', 'insideV')) + '</w:tblBorders>'
CELLMAR = '<w:tblCellMar><w:top w:w="14" w:type="dxa"/><w:left w:w="115" w:type="dxa"/><w:bottom w:w="14" w:type="dxa"/><w:right w:w="115" w:type="dxa"/></w:tblCellMar>'
HEAD_RPR = '<w:b/><w:color w:val="4F81BD"/>'

def cell_paras(content):
    if isinstance(content, list):
        return ''.join(item_xml(c, inner=True) for c in content)
    return ptext(content, before=None)

def head_cell(w, text):
    return f'<w:tc><w:tcPr><w:tcW w:w="{w}" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr><w:p><w:pPr><w:pStyle w:val="ParagraphText"/><w:keepNext/><w:ind w:right="144"/><w:jc w:val="center"/><w:rPr>{HEAD_RPR}</w:rPr></w:pPr>{run(text, HEAD_RPR)}</w:p></w:tc>'

def grid_table(headers, rows, widths):
    total = sum(widths)
    x = f'<w:tbl><w:tblPr><w:tblW w:w="{total}" w:type="dxa"/>{BORDERS}<w:tblLayout w:type="fixed"/>{CELLMAR}<w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="1" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr><w:tblGrid>'
    x += ''.join(f'<w:gridCol w:w="{w}"/>' for w in widths) + '</w:tblGrid>'
    x += '<w:tr><w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>' + ''.join(head_cell(w, h) for w, h in zip(widths, headers)) + '</w:tr>'
    for r in rows:
        x += '<w:tr><w:trPr><w:cantSplit/></w:trPr>' + ''.join(f'<w:tc><w:tcPr><w:tcW w:w="{w}" w:type="dxa"/></w:tcPr>{cell_paras(c)}</w:tc>' for w, c in zip(widths, r)) + '</w:tr>'
    return x + '</w:tbl>' + '<w:p><w:pPr><w:pStyle w:val="ParagraphText"/><w:spacing w:before="0" w:after="0"/></w:pPr></w:p>'

def step_table(steps):
    """Step | Action | Result, auto-numbered steps restarting at 1 (as in the original)."""
    nid = new_num()
    widths = [860, 3400, 2680]
    total = sum(widths)
    x = f'<w:tbl><w:tblPr><w:tblW w:w="{total}" w:type="dxa"/>{BORDERS}<w:tblLayout w:type="fixed"/>{CELLMAR}<w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="1" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr><w:tblGrid>'
    x += ''.join(f'<w:gridCol w:w="{w}"/>' for w in widths) + '</w:tblGrid>'
    x += '<w:tr><w:trPr><w:cantSplit/><w:tblHeader/></w:trPr>' + ''.join(head_cell(w, h) for w, h in zip(widths, ['Step', 'Action', 'Result'])) + '</w:tr>'
    for action, result in steps:
        x += '<w:tr><w:trPr><w:cantSplit/></w:trPr>'
        x += f'<w:tc><w:tcPr><w:tcW w:w="{widths[0]}" w:type="dxa"/></w:tcPr><w:p><w:pPr><w:pStyle w:val="ParagraphText"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="{nid}"/></w:numPr><w:ind w:left="360" w:right="0" w:hanging="360"/></w:pPr></w:p></w:tc>'
        x += f'<w:tc><w:tcPr><w:tcW w:w="{widths[1]}" w:type="dxa"/></w:tcPr>{cell_paras(action)}</w:tc>'
        x += f'<w:tc><w:tcPr><w:tcW w:w="{widths[2]}" w:type="dxa"/></w:tcPr>{cell_paras(result)}</w:tc></w:tr>'
    return x + '</w:tbl><w:p><w:pPr><w:pStyle w:val="ParagraphText"/><w:spacing w:before="0" w:after="0"/></w:pPr></w:p>'

# ------------------------------------------------------------------ images ----
def add_image(name):
    rid = f'rIdImg{len(images) + 1}'
    images.append((rid, name))
    return rid

def drawing(name, width_in):
    path = os.path.join(SHOTS, name)
    w, h = Image.open(path).size
    cx = int(width_in * 914400)
    cy = int(cx * h / w)
    rid = add_image(name)
    docpr[0] += 1
    i = docpr[0]
    return (f'<w:r><w:rPr><w:noProof/></w:rPr><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="{cx}" cy="{cy}"/>'
            f'<wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="{i}" name="Picture {i}" descr="{escape(name)}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>'
            f'<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">'
            f'<pic:nvPicPr><pic:cNvPr id="{i}" name="{escape(name)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="{rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>'
            f'<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{cx}" cy="{cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:ln w="6350"><a:solidFill><a:srgbClr val="A6A6A6"/></a:solidFill></a:ln></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>')

def image_para(name, width_in, center=False):
    jc = '<w:jc w:val="center"/>' if center else ''
    return f'<w:p><w:pPr><w:pStyle w:val="ParagraphText"/><w:keepNext/><w:spacing w:before="80" w:after="80"/>{jc}</w:pPr>{drawing(name, width_in)}</w:p>'

def caption_para(caption, center=False):
    """'Figure N: caption' under a picture; listed in the List of Figures."""
    n = len(fig_entries) + 1
    anchor = f'fig{n}'
    fig_entries.append((n, caption, anchor))
    nav_entries.append((anchor, f'Figure {n}: {caption}'))
    jc = '<w:jc w:val="center"/>' if center else ''
    rpr = '<w:i/><w:sz w:val="18"/><w:color w:val="404040"/>'
    return (f'<w:p><w:pPr><w:pStyle w:val="ParagraphText"/><w:spacing w:before="0" w:after="80"/>{jc}</w:pPr>'
            f'{bookmark(anchor, run(f"Figure {n}: {caption}", rpr))}</w:p>')

# ------------------------------------------------------------------ block content ----
def item_xml(item, inner=False):
    if isinstance(item, str):
        return ptext(item, before=None if inner else 60)
    kind = item[0]
    if kind == 'bullets':
        return bullets(item[1])
    if kind == 'numbered':
        return numbered(item[1])
    if kind == 'steps':
        return step_table(item[1])
    if kind == 'table':
        headers, rows, widths = item[1], item[2], item[3]
        return grid_table(headers, rows, widths)
    if kind == 'image':
        return image_para(item[1], item[2] if len(item) > 2 else 4.6)
    if kind == 'figure':  # ('figure', 'file.png', 'Caption', width)
        return image_para(item[1], item[3] if len(item) > 3 else 4.6) + caption_para(item[2])
    if kind == 'link':
        return ptext(item[1])
    raise ValueError(kind)

def blocks(bl):
    x = f'<w:tbl><w:tblPr><w:tblW w:w="{LABEL_W + TEXT_W}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblLook w:val="0000" w:firstRow="0" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="0" w:noVBand="0"/></w:tblPr><w:tblGrid><w:gridCol w:w="{LABEL_W}"/><w:gridCol w:w="{TEXT_W}"/></w:tblGrid>'
    for i, (label, content) in enumerate(bl):
        top = '<w:top w:val="single" w:sz="4" w:space="0" w:color="000000"/>' if i == 0 else ''
        items = content if isinstance(content, list) else [content]
        inner = ''.join(item_xml(c) for c in items)
        if not inner.rstrip().endswith('</w:p>'):
            inner += '<w:p/>'
        x += (f'<w:tr><w:tc><w:tcPr><w:tcW w:w="{LABEL_W}" w:type="dxa"/></w:tcPr><w:p><w:pPr><w:pStyle w:val="ParagraphHeading"/><w:ind w:right="144"/></w:pPr>{runs(label)}</w:p></w:tc>'
              f'<w:tc><w:tcPr><w:tcW w:w="{TEXT_W}" w:type="dxa"/><w:tcBorders>{top}<w:bottom w:val="single" w:sz="4" w:space="0" w:color="auto"/></w:tcBorders></w:tcPr>{inner}<w:p><w:pPr><w:pStyle w:val="ParagraphText"/><w:spacing w:before="0" w:after="40"/></w:pPr></w:p></w:tc></w:tr>')
    body.append(x + '</w:tbl>')

# ------------------------------------------------------------------ headings and pages ----
def bookmark(anchor, inner):
    bm_id[0] += 1
    return f'<w:bookmarkStart w:id="{bm_id[0]}" w:name="{anchor}"/>{inner}<w:bookmarkEnd w:id="{bm_id[0]}"/>'

def h1(title, anchor):
    counters[0] += 1
    counters[1] = 0
    num = str(counters[0])
    toc_entries.append((1, num, title, anchor))
    nav_entries.append((anchor, f'{num} {title}'))
    body.append(f'<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr>{bookmark(anchor, run(title))}</w:p>'
                '<w:p><w:pPr><w:pStyle w:val="BodyText"/><w:spacing w:after="0"/></w:pPr></w:p>')

def front(title, anchor):
    """An unnumbered heading for the front matter (Table of Contents, List of Figures)."""
    toc_entries.append((1, '', title, anchor))
    nav_entries.append((anchor, title))
    body.append(f'<w:p><w:pPr><w:pStyle w:val="Heading1"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="0"/></w:numPr></w:pPr>{bookmark(anchor, run(title))}</w:p>'
                '<w:p><w:pPr><w:pStyle w:val="BodyText"/><w:spacing w:after="0"/></w:pPr></w:p>')

def h2(title, anchor, new_page=True):
    counters[1] += 1
    num = f'{counters[0]}.{counters[1]}'
    toc_entries.append((2, num, title, anchor))
    nav_entries.append((anchor, f'{num} {title}'))
    pb = '<w:pageBreakBefore/>' if new_page else ''
    body.append(f'<w:p><w:pPr><w:pStyle w:val="Heading2"/>{pb}</w:pPr>{bookmark(anchor, run(title))}</w:p>'
                '<w:p><w:pPr><w:pStyle w:val="BodyText"/><w:spacing w:after="0"/></w:pPr></w:p>')

def sect(landscape):
    footer = '<w:footerReference w:type="default" r:id="rIdGuideFooter"/>'
    if landscape:
        return f'<w:sectPr>{footer}<w:pgSz w:w="15840" w:h="12240" w:orient="landscape"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720" w:header="360" w:footer="360" w:gutter="0"/><w:cols w:space="720"/><w:docGrid w:linePitch="360"/></w:sectPr>'
    return f'<w:sectPr>{footer}<w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/><w:cols w:space="720"/><w:docGrid w:linePitch="360"/></w:sectPr>'

first_section = [True]
def end_portrait_section():
    s = sect(False)
    if first_section[0]:
        s = s.replace('<w:docGrid', '<w:titlePg/><w:docGrid')  # no footer on the title page
        first_section[0] = False
    body.append(f'<w:p><w:pPr><w:spacing w:after="0"/>{s}</w:pPr></w:p>')

def screen_page(caption, image, anchor):
    """A full landscape page with a screenshot, like the original 'Main Order Management Screen' page."""
    end_portrait_section()
    body.append(f'<w:p><w:pPr><w:spacing w:after="120"/><w:jc w:val="center"/><w:rPr><w:rStyle w:val="BookTitle"/></w:rPr></w:pPr>{bookmark(anchor, run(caption, "<w:rStyle w:val=\"BookTitle\"/>"))}</w:p>')
    w, h = Image.open(os.path.join(SHOTS, image)).size
    width_in = min(9.6, 6.6 * w / h)   # fit 9.6in wide x 6.6in tall
    body.append(image_para(image, width_in, center=True))
    body.append(caption_para(caption, center=True))
    body.append(f'<w:p><w:pPr><w:spacing w:after="0"/>{sect(True)}</w:pPr></w:p>')

# ------------------------------------------------------------------ title page and TOC ----
def title_page():
    body.append('<w:p><w:pPr><w:pStyle w:val="CompanyName"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="0"/></w:numPr><w:jc w:val="center"/><w:rPr><w:sz w:val="72"/></w:rPr></w:pPr>' + run('Customer Contact List', '<w:sz w:val="72"/>') + '</w:p>')
    body.append('<w:p><w:pPr><w:pStyle w:val="Title"/><w:rPr><w:sz w:val="60"/></w:rPr></w:pPr></w:p>')
    body.append('<w:p><w:pPr><w:pStyle w:val="Title"/><w:rPr><w:sz w:val="60"/></w:rPr></w:pPr>' + run('Contacts', '<w:sz w:val="60"/>') + '</w:p>')
    body.append('<w:p><w:pPr><w:pStyle w:val="Subtitle"/><w:spacing w:before="240"/></w:pPr>' + run('User Guide', '<w:sz w:val="32"/>') + '</w:p>')
    body.append('<w:p><w:pPr><w:pStyle w:val="Subtitle"/></w:pPr>' + run(f'Version {VERSION}  ·  {EDITION}') + '</w:p>')
    body.append('<w:p/><w:p/><w:p/><w:p/>')
    body.append('<w:p><w:pPr><w:pStyle w:val="Subtitle"/><w:rPr><w:b/><w:bCs/></w:rPr></w:pPr>' + run('Prepared By: Jeffrey Sue', '<w:b/><w:bCs/>') + '</w:p>')
    body.append('<w:p><w:pPr><w:pStyle w:val="Subtitle"/></w:pPr>' + run('Copyright © 2026 Jeffrey Sue') + '</w:p>')
    end_portrait_section()

def toc_xml():
    x = ('<w:p><w:pPr><w:pStyle w:val="TOC1"/></w:pPr><w:r><w:fldChar w:fldCharType="begin" w:dirty="true"/></w:r>'
         '<w:r><w:instrText xml:space="preserve"> TOC \\o "1-2" \\h \\z \\u </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r></w:p>')
    for level, num, title, anchor in toc_entries:
        page = str(PAGES.get(anchor, ''))
        if level == 1:
            ppr = '<w:pStyle w:val="TOC1"/><w:tabs><w:tab w:val="clear" w:pos="8630"/><w:tab w:val="left" w:pos="480"/><w:tab w:val="right" w:leader="dot" w:pos="9350"/></w:tabs><w:spacing w:before="120" w:beforeAutospacing="0" w:after="0"/>'
        else:
            ppr = '<w:pStyle w:val="TOC2"/><w:tabs><w:tab w:val="left" w:pos="960"/><w:tab w:val="right" w:leader="dot" w:pos="9350"/></w:tabs><w:spacing w:after="0"/><w:ind w:left="240"/><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="20"/></w:rPr>'
        rpr = '' if level == 1 else '<w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="20"/>'
        x += (f'<w:p><w:pPr>{ppr}</w:pPr><w:hyperlink w:anchor="{anchor}" w:history="1">'
              f'{run(num, rpr)}<w:r><w:rPr>{rpr}</w:rPr><w:tab/></w:r>{run(title, rpr)}<w:r><w:rPr>{rpr}</w:rPr><w:tab/></w:r>{run(page, rpr)}</w:hyperlink></w:p>')
    x += '<w:p><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>'
    return x

def lof_xml():
    """List of Figures: 'Figure N: caption ..... page', each linked to its figure."""
    ppr = '<w:pStyle w:val="TOC2"/><w:tabs><w:tab w:val="right" w:leader="dot" w:pos="9350"/></w:tabs><w:spacing w:before="60" w:after="0"/><w:ind w:left="0"/>'
    rpr = '<w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="20"/>'
    x = ''
    for n, caption, anchor in fig_entries:
        page = str(PAGES.get(anchor, ''))
        x += (f'<w:p><w:pPr>{ppr}</w:pPr><w:hyperlink w:anchor="{anchor}" w:history="1">'
              f'{run(f"Figure {n}: {caption}", rpr)}<w:r><w:rPr>{rpr}</w:rPr><w:tab/></w:r>{run(page, rpr)}</w:hyperlink></w:p>')
    return x

# =================================================================== CONTENT ====
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'content.py'), encoding='utf-8').read())

# ------------------------------------------------------------------ assemble ----
toc_index = body.index('__TOC__')
body[toc_index] = toc_xml()
if '__LOF__' in body:
    body[body.index('__LOF__')] = lof_xml()

with zipfile.ZipFile(ORIG) as z:
    files = {n: z.read(n) for n in z.namelist()}

doc = files['word/document.xml'].decode('utf-8')
head = doc[:doc.index('<w:body>') + len('<w:body>')]
final_sect = sect(False)
files['word/document.xml'] = (head + ''.join(body) + final_sect + '</w:body></w:document>').encode('utf-8')

# relationships: keep the non-image parts; add our images and footer
rels = files['word/_rels/document.xml.rels'].decode()
keep = [r for r in re.findall(r'<Relationship [^>]*/>', rels) if not re.search(r'/(image|customXml|header|footer)"', r)]
keep += [f'<Relationship Id="{rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/guide-{name}"/>' for rid, name in images]
keep.append('<Relationship Id="rIdGuideFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer_guide.xml"/>')
files['word/_rels/document.xml.rels'] = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + ''.join(keep) + '</Relationships>').encode()

# drop the old pictures, ink and unused template header/footer parts
for n in list(files):
    if n.startswith('word/media/') or n.startswith('word/ink/') or re.match(r'word/(header|footer)\d+\.xml$', n) or re.match(r'word/_rels/(header|footer)\d+\.xml\.rels$', n):
        del files[n]
for rid, name in images:
    files[f'word/media/guide-{name}'] = open(os.path.join(SHOTS, name), 'rb').read()

ns = re.search(r'<w:document ([^>]*)>', doc).group(1)
files['word/footer_guide.xml'] = (
    f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:ftr {ns}>'
    '<w:p><w:pPr><w:pStyle w:val="Footer"/><w:pBdr><w:top w:val="single" w:sz="4" w:space="4" w:color="808080"/></w:pBdr><w:tabs><w:tab w:val="clear" w:pos="4320"/><w:tab w:val="clear" w:pos="4680"/><w:tab w:val="clear" w:pos="8640"/><w:tab w:val="right" w:pos="9360"/></w:tabs></w:pPr>'
    '<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="16"/><w:color w:val="595959"/></w:rPr><w:t xml:space="preserve">Contacts User Guide · Version ' + VERSION + '</w:t></w:r>'
    '<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="16"/><w:color w:val="595959"/></w:rPr><w:ptab w:relativeTo="margin" w:alignment="right" w:leader="none"/><w:t xml:space="preserve">Page </w:t></w:r>'
    '<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="16"/><w:color w:val="595959"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r>'
    '<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="16"/><w:color w:val="595959"/></w:rPr><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>'
    '<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="16"/><w:color w:val="595959"/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r>'
    '<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="16"/><w:color w:val="595959"/></w:rPr><w:t>1</w:t></w:r>'
    '<w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/><w:sz w:val="16"/><w:color w:val="595959"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>').encode()

ct = files['[Content_Types].xml'].decode()
ct = re.sub(r'<Override PartName="/word/(header|footer)\d+\.xml"[^>]*/>', '', ct)
ct = re.sub(r'<Override PartName="/customXml/[^"]*"[^>]*/>', '', ct)
ct = ct.replace('</Types>', '<Override PartName="/word/footer_guide.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>')
files['[Content_Types].xml'] = ct.encode()
for n in list(files):
    if n.startswith('customXml/'):
        del files[n]

# numbering: add the restart instances for step tables and numbered lists
numx = files['word/numbering.xml'].decode()
last = numx.rindex('</w:num>') + len('</w:num>')
numx = numx[:last] + ''.join(num_instances) + numx[last:]
files['word/numbering.xml'] = numx.encode()

# settings: ask Word to refresh the table of contents (page numbers) when the file is opened
st = files['word/settings.xml'].decode()
if '<w:updateFields' not in st:
    m = re.search(r'<w:(hdrShapeDefaults|footnotePr|endnotePr|compat)\b', st)
    st = st[:m.start()] + '<w:updateFields w:val="true"/>' + st[m.start():]
files['word/settings.xml'] = st.encode()

# document properties
if 'docProps/core.xml' in files:
    core = files['docProps/core.xml'].decode()
    core = re.sub(r'<dc:title>.*?</dc:title>', '<dc:title>Contacts User Guide</dc:title>', core)
    files['docProps/core.xml'] = core.encode()

with zipfile.ZipFile(OUT, 'w', zipfile.ZIP_DEFLATED) as z:
    for n in ['[Content_Types].xml'] + [n for n in files if n != '[Content_Types].xml']:
        z.writestr(n, files[n])

json.dump(nav_entries, open(OUT + '.toc.json', 'w'))
print('written', OUT, len(images), 'images', len(toc_entries), 'headings', len(fig_entries), 'figures')
