# Contacts User Guide (Word and PDF)

The user guide is written in the Information Mapping style:
one map per page, labelled blocks, Step / Action / Result tables, numbered figures, a Table of Contents
and a List of Figures. It is **generated** from the files here, so it can be rebuilt whenever Contacts
changes. The built guide is **[Contacts-User-Guide.pdf](../Contacts-User-Guide.pdf)** (and `.docx`);
it ships with the app (Help → User Guide, F1). Its screenshots show made-up sample data only.

| File | What it is |
|---|---|
| `content.py` | The text of every map, in order: edit this to change the guide |
| `template.docx` | The Word formatting (styles, numbering) with no content |
| `docgen.py` | Builds the Word file from `content.py`, the template and the screenshots |
| `screenshots.mjs` | Takes the screenshots from Contacts running on the made-up data (refuses any other data) |
| `screenshots/` | The screenshots (256-colour PNG) |
| `build.py` | Builds the Word file and the PDF, with Table of Contents and List of Figures page numbers |
| `pagenums.py` | Used by `build.py` to find the page of each heading and figure |

## Building

Needs Node.js, Python 3 with Pillow, Chrome/Chromium/Edge (or `CHROME_PATH`), LibreOffice and
Poppler (`pdftotext`).

```bash
npm run user-guide
```

It creates the made-up data, starts Contacts on it in the browser, takes the screenshots, and writes
`docs/Contacts-User-Guide.docx` and `.pdf`. Commit the screenshots and both files. To rebuild only the
text (keeping the screenshots): `python3 docs/user-guide/build.py`. The version on the title page and
footer comes from `package.json`, so set the version first, then build the guide.

## Changing the guide

- Each map is `h1(...)` or `h2(...)` followed by `blocks([...])`: `(label, content)` pairs. Content is a
  sentence, or `('bullets', [...])`, `('numbered', [...])`, `('steps', [(action, result), ...])`,
  `('table', headers, rows, widths)`, `('figure', 'file.png', 'Caption', width)`. Inline: `**bold**`,
  `//italic//`, `[[anchor|link text]]`.
- `screen_page(caption, 'file.png', anchor)`: a numbered full-page figure (landscape) before the map that uses it.
- Keep each map to one page; check with the page list in the PDF (every page should start with a
  heading or a full-page figure). Keep figures inside blocks at 4.7 in wide or less.
