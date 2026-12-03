# Finds the page of every heading and figure caption in a PDF of the guide, for the table of contents and
# the list of figures.
#   python3 pagenums.py <guide.pdf> <guide.docx.toc.json> <pages.json>
# The contents pages list the same headings and captions, so the search starts after them (the last
# page near the front with dotted leader lines).
import json, re, subprocess, sys
pdf, entries = sys.argv[1], json.load(open(sys.argv[2]))
n = int(re.search(r'Pages:\s+(\d+)', subprocess.run(['pdfinfo', pdf], capture_output=True, text=True).stdout).group(1))
pages = [subprocess.run(['pdftotext', '-f', str(i), '-l', str(i), '-layout', pdf, '-'], capture_output=True, text=True).stdout for i in range(1, n + 1)]
norm = lambda s: re.sub(r'\s+', ' ', s).strip()
front = 0
for i in range(min(n, 12)):
    if re.search(r'\.{6,}|…{3,}', pages[i]):
        front = i
out, start, missing = {}, front + 1, []
for anchor, text in entries:
    want = re.compile(r'^\s*' + re.escape(norm(text)[:36]), re.M)
    for i in range(start, n):
        if want.search('\n'.join(norm(l) for l in pages[i].splitlines())):
            out[anchor] = i + 1
            start = i
            break
    else:
        missing.append(text)
# The contents headings themselves are on the front pages
for anchor, text in entries:
    if anchor not in out:
        for i in range(0, front + 1):
            if re.search(r'^\s*' + re.escape(norm(text)[:36]), '\n'.join(norm(l) for l in pages[i].splitlines()), re.M):
                out[anchor] = i + 1
                missing.remove(text)
                break
json.dump(out, open(sys.argv[3], 'w'))
print(len(out), 'found; missing:', missing)
