#!/usr/bin/env python3
"""Builds the Contacts User Guide (Word and PDF) from content.py, the template and the screenshots.

    python3 docs/user-guide/build.py     (or  npm run user-guide  to retake the screenshots first)

Needs: Python 3 with Pillow (pip install pillow). With LibreOffice (soffice) it also makes the PDF,
and with LibreOffice and pdftotext (Poppler) the table of contents gets its page numbers; without
them the Word file is still built, and Word fills in the page numbers when the file is opened.

Output: docs/Contacts-User-Guide.docx and docs/Contacts-User-Guide.pdf (committed: the screenshots show
made-up sample data only).
"""
import os
import shutil
import subprocess
import sys
import tempfile

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.join(HERE, 'screenshots')
OUT_DIR = os.path.dirname(HERE)
TEMPLATE = os.path.join(HERE, 'template.docx')
OUT = os.path.join(OUT_DIR, 'Contacts-User-Guide.docx')
OUT_PDF = os.path.join(OUT_DIR, 'Contacts-User-Guide.pdf')
MAX_WIDTH = 2100


def prepare_images():
    for f in os.listdir(SHOTS):
        if f.endswith('.png'):
            path = os.path.join(SHOTS, f)
            im = Image.open(path)
            if im.width <= MAX_WIDTH and im.mode == 'P':
                continue  # already prepared
            if im.width > MAX_WIDTH:
                im = im.resize((MAX_WIDTH, int(im.height * MAX_WIDTH / im.width)), Image.LANCZOS)
            # 256 colours look the same for screen pictures and keep the files (and git) about 3x smaller
            im.convert('RGB').quantize(256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).save(path, optimize=True)


def gen(out, pages=None):
    args = [sys.executable, os.path.join(HERE, 'docgen.py'), TEMPLATE, SHOTS, out] + ([pages] if pages else [])
    subprocess.run(args, check=True)


def to_pdf(docx, folder):
    soffice = shutil.which('soffice') or shutil.which('libreoffice')
    if not soffice:
        return None
    subprocess.run([soffice, '--headless', '--convert-to', 'pdf', '--outdir', folder, docx], check=True, capture_output=True)
    pdf = os.path.splitext(docx)[0] + '.pdf'
    return pdf if os.path.exists(pdf) else None


def main():
    if not os.path.isdir(SHOTS) or not os.path.exists(os.path.join(SHOTS, 'main.png')):
        sys.exit('No screenshots yet: run  npm run user-guide  instead (see README.md).')
    os.makedirs(OUT_DIR, exist_ok=True)
    prepare_images()
    with tempfile.TemporaryDirectory() as tmp:
        draft = os.path.join(tmp, 'draft.docx')
        gen(draft)
        pdf = to_pdf(draft, tmp) if shutil.which('pdftotext') else None
        if pdf:
            pages = os.path.join(tmp, 'pages.json')
            subprocess.run([sys.executable, os.path.join(HERE, 'pagenums.py'), pdf, draft + '.toc.json', pages], check=True)
            gen(OUT, pages)
            print('Table of contents page numbers filled in.')
        else:
            gen(OUT)
            print('LibreOffice or pdftotext not found: Word will fill in the table of contents page numbers when the file is opened.')
    for extra in [OUT + '.toc.json']:
        if os.path.exists(extra):
            os.remove(extra)
    print('Built:', OUT)
    with tempfile.TemporaryDirectory() as tmp:
        copy = os.path.join(tmp, os.path.basename(OUT))
        shutil.copy(OUT, copy)
        pdf = to_pdf(copy, tmp)
        if pdf:
            shutil.copy(pdf, OUT_PDF)
            print('Built:', OUT_PDF)
        else:
            print('LibreOffice not found: no PDF made.')


if __name__ == '__main__':
    main()
