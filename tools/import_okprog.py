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


def inline_html(paragraph, links=None):
    parts = []
    for run in paragraph:
        if run.tag == WORD + "hyperlink":
            ref = run.get("{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id")
            url = (links or {}).get(ref, "")
            label = inline_html(run)
            if url.startswith("https://learn.microsoft.com/"):
                label = f'<a href="{escape(url)}" target="_blank" rel="noopener noreferrer">{label}</a>'
            parts.append(label)
            continue
        if run.tag != WORD + "r":
            continue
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
        relations = ET.fromstring(document.read("word/_rels/document.xml.rels"))
        links = {item.get("Id"): item.get("Target", "") for item in relations
                 if item.get("Type", "").endswith("/hyperlink")}
    topics, bullets = [], []
    blocks = None
    for paragraph in root.findall(f"./{WORD}body/{WORD}p"):
        style_node = paragraph.find(f"./{WORD}pPr/{WORD}pStyle")
        style = style_node.get(f"{WORD}val") if style_node is not None else None
        value = word_text(paragraph)
        if style == "ListBullet" and blocks is not None:
            bullets.append(f"<li>{inline_html(paragraph, links)}</li>")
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
        elif blocks is not None and value.strip():
            if style == "Материалы":
                blocks.append({"kind": "subheading", "text": "Материалы для повторения"})
            if style == "Примеркода":
                blocks.append({"kind": "code", "text": value})
            else:
                blocks.append({"kind": "rich", "html": f"<p>{inline_html(paragraph, links)}</p>"})
    if bullets:
        blocks.append({"kind": "rich", "html": "<ul>" + "".join(bullets) + "</ul>"})
    if len(topics) != TICKET_COUNT or any(len(topic["blocks"]) < 2 for topic in topics):
        raise ValueError(f"В документе ожидаются {TICKET_COUNT} билетов с ответами.")
    # Keep the explanation of a code sample inside its example panel.
    for topic in topics:
        blocks = topic["blocks"]
        for index, block in enumerate(blocks[:-1]):
            if block["kind"] == "code" and blocks[index+1]["kind"] == "rich":
                after = blocks[index+1]
                plain_text = re.sub("<[^>]+>", "", after["html"])
                if "В примере" in plain_text or plain_text.startswith((
                    "После создания двух объектов", "При создании new Student", "Команда animal.Speak()",
                    "При сборке появится", "У массива new int[2, 3]", "В объявлении value и factor",
                )):
                    after["exampleContinuation"] = True
    return topics


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="DOCX с экзаменационными вопросами и ответами по ОКПрог")
    args = parser.parse_args()
    topics = read_tickets(args.source)
    output = APP / "data.json"
    data = json.loads(output.read_text(encoding="utf-8"))
    subject = next(s for s in data["subjects"] if s["id"] == SUBJECT_ID)
    if [t["id"] for t in subject["topics"]] != [t["id"] for t in topics]:
        raise ValueError("Различаются идентификаторы билетов. Проверьте соответствие.")
    for previous, topic in zip(subject["topics"], topics):
        previous.update(title=topic["title"], blocks=topic["blocks"])
    output.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"Импортировано {len(topics)} билетов по ОКПрог.")


if __name__ == "__main__":
    main()
