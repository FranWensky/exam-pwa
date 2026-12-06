"""Import the C# exam answers from the supplied Word document."""

import argparse
from html import escape
import json
from pathlib import Path
import re
from xml.etree import ElementTree as ET
from zipfile import ZipFile


APP = Path(__file__).resolve().parents[1]
WORD = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
SUBJECT_ID = "4"
TICKET_COUNT = 35


def word_text(node):
    breaks = {WORD + "br": "\n", WORD + "cr": "\n", WORD + "tab": "\t"}
    return "".join(
        (part.text or "") if part.tag == WORD + "t" else breaks.get(part.tag, "")
        for part in node.iter()
    )


def inline_html(paragraph):
    parts = []
    for run in paragraph.iter(WORD + "r"):
        value = escape(word_text(run), quote=False).replace("\n", "<br>")
        if not value:
            continue
        properties = run.find(f"{WORD}rPr")
        if properties is not None:
            fonts = properties.find(f"{WORD}rFonts")
            if fonts is not None and fonts.get(f"{WORD}ascii") == "Consolas":
                value = f"<code>{value}</code>"
            for word_prop, tag in (("b", "strong"), ("i", "em")):
                flag = properties.find(f"{WORD}{word_prop}")
                if flag is not None and flag.get(f"{WORD}val") not in {"0", "false", "off"}:
                    value = f"<{tag}>{value}</{tag}>"
        parts.append(value)
    return "".join(parts)


def read_tickets(source):
    with ZipFile(source) as document:
        root = ET.fromstring(document.read("word/document.xml"))
    topics, bullets = [], []
    blocks = None
    for paragraph in root.findall(f"./{WORD}body/{WORD}p"):
        style_node = paragraph.find(f"./{WORD}pPr/{WORD}pStyle")
        style = style_node.get(f"{WORD}val") if style_node is not None else None
        value = word_text(paragraph)
        if style == "ListBullet" and blocks is not None:
            bullets.append(f"<li>{inline_html(paragraph)}</li>")
            continue
        if bullets:
            blocks.append({"kind": "rich", "html": "<ul>" + "".join(bullets) + "</ul>"})
            bullets.clear()
        if style == "Heading2":
            match = re.fullmatch(r"(\d+)\.\s+(.+)", value.strip())
            if match is None or int(match[1]) != len(topics) + 1:
                raise ValueError(f"Нарушена нумерация билетов: {value!r}")
            blocks = [{"kind": "heading", "text": "Ответ"}]
            topics.append({"id": f"okprog-ticket-{match[1]}", "section": None,
                           "title": f"Билет № {match[1]}. {match[2]}", "blocks": blocks, "cards": []})
        elif style == "Heading1":
            blocks = None
        elif blocks is not None and value.strip() and style != "Материалы":
            if style == "Примеркода":
                blocks.append({"kind": "code", "text": value})
            else:
                blocks.append({"kind": "rich", "html": f"<p>{inline_html(paragraph)}</p>"})
    if bullets:
        blocks.append({"kind": "rich", "html": "<ul>" + "".join(bullets) + "</ul>"})
    if len(topics) != TICKET_COUNT or any(len(topic["blocks"]) < 2 for topic in topics):
        raise ValueError(f"В документе ожидаются {TICKET_COUNT} билетов с ответами.")
    return topics


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="DOCX с экзаменационными вопросами и ответами по ОКПрог")
    args = parser.parse_args()
    topics = read_tickets(args.source)
    output = APP / "data.json"
    data = json.loads(output.read_text(encoding="utf-8"))
    data["subjects"] = [
        *[subject for subject in data["subjects"] if subject["id"] != SUBJECT_ID],
        {"id": SUBJECT_ID, "title": "ОКПрог — билеты", "sections": [], "topics": topics},
    ]
    output.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"Импортировано {len(topics)} билетов по ОКПрог.")


if __name__ == "__main__":
    main()
