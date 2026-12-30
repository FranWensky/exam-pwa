"""Import the 54-question HTML edition without mixing in older supplements."""
import argparse
import base64
import json
import re
import struct
from html import escape, unescape
from pathlib import Path
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
ARTICLE = re.compile(r'<article id="b(\d+)" data-status="(full|partial|missing)">(.*?)</article>', re.S)
SUMMARY = re.compile(r'<summary><span class="num">(\d+)</span><span>([^<]+)</span></summary>')


def picture(node, name, images):
    img = node.find("img")
    prefix = "data:image/png;base64,"
    if img is None or not img.get("src", "").startswith(prefix):
        raise ValueError(f"Expected embedded PNG in {name}")
    data = base64.b64decode(img.get("src")[len(prefix):], validate=True)
    if data[:16] != b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR":
        raise ValueError(name)
    width, height = struct.unpack(">II", data[16:24])
    caption = node.findtext("figcaption") or img.attrib["alt"]
    images[name] = data
    return dict(kind="figure", src="./figures/"+name, width=width, height=height,
                caption=caption, alt=img.get("alt", caption))


def read_edition(source, existing):
    records = ARTICLE.findall(source)
    if [int(n) for n, _, _ in records] != list(range(1, 55)):
        raise ValueError("Ожидались все 54 билета по порядку.")
    old = {t["id"]: t for t in existing}
    topics, images = [], {}
    for number, status, body in records:
        head = SUMMARY.search(body)
        if not head or head[1] != number:
            raise ValueError(f"Заголовок билета {number}")
        section = re.search(r"<section>.*?</section>", body, re.S)[0]
        nodes = ET.fromstring(re.sub(r"<img\b[^>]*(?<!/)>", lambda m: m[0][:-1]+"/>", section))
        blocks = []
        figure_no = 0
        for node in nodes:
            value = "".join(node.itertext())
            if node.tag == "a" and node.get("class") == "back":
                continue
            if node.tag == "figure":
                figure_no += 1
                block = picture(node, f"la54-{int(number):02}-{figure_no:02}.png", images)
            elif node.tag == "h3":
                block = dict(kind="subheading", text=value)
            elif node.tag == "pre":
                # Unicode matrices rely on spaces, line breaks and fixed-width glyphs.
                block = dict(kind="rich", html="<pre>"+escape(value, quote=False)+"</pre>")
            elif node.tag == "aside" and node.get("class") == "fix":
                title = node.findtext("strong")
                block = dict(kind="rich", html="<p><strong>"+escape(title)+"</strong></p><p>"+
                             escape(value.removeprefix(title))+"</p>")
            elif node.tag in ("p", "aside"):
                block = dict(kind="paragraph", html=escape(value, quote=False))
            else:
                raise ValueError(node.tag)
            blocks.append(block)
        key = "la-ticket-" + number
        topic = {**old.get(key, dict(id=key, section=None, cards=[])),
                 "title": f"Билет № {number}. {unescape(head[2])}", "blocks": blocks}
        for field in ("answerStatus", "answerNote"):
            topic.pop(field, None)
        if status != "full":
            topic["answerStatus"] = status
        topics.append(topic)
    if set(old) - {t["id"] for t in topics}:
        raise ValueError("Проверьте дополнительные идентификаторы.")
    return topics, images


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    args = parser.parse_args()
    file = ROOT / "data.json"
    data = json.loads(file.read_text(encoding="utf-8"))
    subject = next(s for s in data["subjects"] if s["id"] == "2")
    topics, figures = read_edition(args.source.read_text(encoding="utf-8-sig"), subject["topics"])
    subject["topics"] = topics
    for name, image in figures.items():
        (ROOT / "figures" / name).write_bytes(image)
    file.write_bytes((json.dumps(data, ensure_ascii=False, separators=(",", ":"))+"\n").encode())
    print(len(topics), "tickets,", len(figures), "figures")
