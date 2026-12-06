"""Replace the old math subjects with tickets from the supplied LAiAG HTML."""

import argparse
import base64
import json
import re
import struct
from pathlib import Path
from xml.etree import ElementTree as ET

from ticket_supplements import SUPPLEMENTS


APP = Path(__file__).resolve().parents[1]
TICKET_COUNT = 52
ARTICLES = re.compile(r'<article\b[^>]*\bdata-number="(\d+)"[^>]*>(.*?)</article>', re.S)
FORMATTING = {"p", "strong", "em", "ul", "ol", "li", "sub", "sup", "div"}
MATH = {"math", "mrow", "mover", "mi", "mo", "mn", "mtable", "mtr", "mtd", "mtext"}


def sanitize(node):
    """Copy only the formatting and MathML used in the supplied theory."""
    if node.tag not in FORMATTING | MATH:
        raise ValueError(f"Неподдерживаемый тег теории: {node.tag}")
    permitted = {"mover": "accent", "mo": "stretchy"}
    attribute = permitted.get(node.tag)
    attributes = {attribute: node.get(attribute)} if attribute and node.get(attribute) in {"true", "false"} else {}
    output = ET.Element(node.tag, attributes)
    output.text, output.tail = node.text, node.tail
    for child in node:
        output.append(sanitize(child))
    return output


def text(node):
    return " ".join("".join(node.itertext()).split())


def figure(node, name, images):
    image, caption = node.find("img"), node.find("figcaption")
    prefix = "data:image/png;base64,"
    if image is None or caption is None or not image.get("src", "").startswith(prefix):
        raise ValueError(f"Не распознан рисунок {name}")
    data = base64.b64decode(image.get("src")[len(prefix):], validate=True)
    if len(data) < 24 or data[:16] != b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR":
        raise ValueError(f"Ожидается PNG для рисунка {name}")
    width, height = struct.unpack(">II", data[16:24])
    images[name] = data
    return {"kind": "figure", "src": f"./figures/{name}", "width": width, "height": height,
            "caption": text(caption), "alt": image.attrib["alt"]}


def supplement(number):
    paragraphs = []
    for line in SUPPLEMENTS[number]:
        p = ET.Element("p")
        p.text = line
        paragraphs.append({"kind": "rich", "html": ET.tostring(p, encoding="unicode")})
    return paragraphs


def theory(section, number, images):
    blocks = []
    for node in section:
        if node.get("class") == "gap":
            continue
        if node.tag in {"h4", "h5"}:
            kind = "heading" if node.tag == "h4" else "subheading"
            blocks.append({"kind": kind, "text": text(node).capitalize() if node.tag == "h4" else text(node)})
        elif node.tag == "figure":
            name = f"ticket-{number:02}-{len(images) + 1:02}.png"
            blocks.append(figure(node, name, images))
        else:
            kind = "math-block" if node.tag == "div" and node.get("class") == "formula" else "rich"
            blocks.append({"kind": kind, "html": ET.tostring(sanitize(node), encoding="unicode").strip()})
    return blocks


def read_tickets(source):
    topics, images = [], {}
    articles = ARTICLES.findall(source)
    numbers = [int(number) for number, _ in articles if int(number) <= TICKET_COUNT]
    if numbers != list(range(1, TICKET_COUNT + 1)):
        raise ValueError(f"Ожидаются пронумерованные билеты 1–{TICKET_COUNT} по порядку.")
    for label, html in articles:
        number = int(label)
        if number > TICKET_COUNT:
            continue
        fragment = re.sub(r"<img\b[^>]*>", lambda m: m[0][:-1] + "/>", html)
        article = ET.fromstring(f"<article>{fragment}</article>")
        question = text(article.find("./h3/span[@class='prompt']"))
        full = article.find("./section[@class='full']")
        recap = article.find("./section[@class='recap']")
        blocks = theory(full, number, images)
        if full.find("./p[@class='gap']") is not None:
            blocks.extend(supplement(number))
        if len(blocks) < 2:
            raise ValueError(f"Нет теории для билета {number}.")
        short = theory(recap, number, images)
        if number == 47:
            short.extend(supplement(number)[:1])
        if len(short) > 1:
            blocks.extend(short)
        topics.append({"id": f"la-ticket-{number}", "section": None,
                       "title": f"Билет № {number}. {question}", "blocks": blocks, "cards": []})
    return topics, images


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="HTML с теоретическими вопросами ЛАиАГ")
    args = parser.parse_args()
    output = APP / "data.json"
    data = json.loads(output.read_text(encoding="utf-8"))
    other_subjects = [subject for subject in data["subjects"] if subject["id"] not in {"1", "2"}]
    topics, images = read_tickets(args.source.read_text(encoding="utf-8-sig"))
    data["subjects"] = [
        {"id": "2", "title": "ЛАиАГ — билеты", "sections": [], "topics": topics},
        *other_subjects,
    ]
    directory = APP / "figures"
    directory.mkdir(exist_ok=True)
    for name, image in images.items():
        (directory / name).write_bytes(image)
    output.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"Импортировано {len(topics)} билетов и {len(images)} рисунков.")


if __name__ == "__main__":
    main()
