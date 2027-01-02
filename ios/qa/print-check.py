# python ios/qa/print-check.py print.pdf
# 앱이 만든 인쇄용 PDF에서 답안지 네 모서리 표시가 A4의 제자리(가장자리에서 5mm, 한 변 5mm)에 있는지 잰다.
import sys
import fitz

doc = fitz.open(sys.argv[1])
found, problems = [], []
for number, page in enumerate(doc, 1):
    pix = page.get_pixmap(dpi=254, colorspace=fitz.csGRAY)  # 1mm = 10px
    dark = [(x, y) for y in range(0, pix.height, 2) for x in range(0, pix.width, 2) if pix.pixel(x, y)[0] < 100]
    boxes = []
    for right in (False, True):
        for low in (False, True):
            part = [p for p in dark if (p[0] > pix.width / 2) == right and (p[1] > pix.height / 2) == low]
            box = [round(v / 10, 1) for v in (min(p[0] for p in part), min(p[1] for p in part), max(p[0] for p in part), max(p[1] for p in part))] if part else None
            boxes.append(box)
    found.append(boxes)
    want = [[5, 5, 10, 10], [5, 286, 10, 291], [200, 5, 205, 10], [200, 286, 205, 291]]
    if any(b is None or any(abs(a - w) > 1 for a, w in zip(b, box)) for b, box in zip(boxes, want)):
        problems.append(number)
print("::notice title=print::%d pages %s" % (len(doc), found))
if len(doc) != 2 or problems:
    print("::error title=print::expected 2 pages with marks in place, got %d pages, wrong: %s %s" % (len(doc), problems, found))
    sys.exit(1)
