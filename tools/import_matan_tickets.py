"""Import mathematical analysis answers against the official numbered list."""

import argparse
from html import escape
from itertools import count
import json
import re
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from import_okprog import WORD, word_text
from import_tickets import APP, ARTICLES, figure, parse_article, sanitize, text
from math_notation import typeset


SVG_URI = "http://www.w3.org/2000/svg"
SVG = f"{{{SVG_URI}}}"
SVG_TAGS = {"svg", "title", "defs", "marker", "g", "line", "circle", "text", "path", "rect"}
SVG_ATTRS = set(
    "viewBox role aria-labelledby id markerHeight markerWidth orient refX refY d fill stroke "
    "stroke-width stroke-dasharray stroke-linecap stroke-linejoin font-family font-size "
    "width height rx x y x1 y1 x2 y2 cx cy r text-anchor marker-start marker-end".split()
)
ET.register_namespace("", SVG_URI)

# The Word list stores these formulas as equation pictures.
QUESTION_FORMULAS = {
    24: "0/0 и ∞/∞",
    25: "∞−∞, 0·∞, ∞⁰, 0⁰ и 1^∞",
}
# Omit optional exercises from this edition. Each span is tied to both
# surrounding passages and its length so later editions can still be imported.
OPTIONAL_EXAMPLES = {
    1: [
        ("1. Уравнение x² + 25 = 0", "4. Найти модуль и аргумент", 3),
    ],
    2: [
        ("6. Умножение и деление z₁", "КРАТКАЯ ТЕОРИЯ", 6),
    ],
    3: [
        ("7. Возвести z = 1 − i в десятую степень", "8. Найти ∛(−8)", 3),
    ],
    5: [
        ("Примеры БМП", "Свойства БМП", 1),
        ("Примеры ББП", "Свойства ББП", 1),
    ],
    6: [
        ("Пример 2 lim(n → ∞) [(7n²", "Пример 4 lim(n → ∞)", 5),
        ("Факториал n!", "Пример 6 lim(n → ∞)", 5),
        ("Примеры xₙ = n", "Теорема Вейерштрасса", 1),
    ],
    7: [
        ("Пример. Разложение (x + a)³", "Число e. Второй замечательный предел", 3),
        ("Пример 1 lim(n → ∞)", "Пример 2 lim(n → ∞)", 1),
    ],
    8: [
        ("Пример", "Односторонние пределы", 3),
        ("Пример. lim(x → ∞) [(3x²", "2. Неопределённость", 1),
        ("Пример. lim(x → 3) [(x²", "3. Неопределённость", 2),
        ("Пример. lim(x → 2) [(√(4x", "КРАТКАЯ ТЕОРИЯ", 2),
    ],
    9: [
        ("Примеры БМФ", "Свойства БМФ", 1),
        ("Пример", "Бесконечно большая функция", 2),
        ("Примеры ББФ", "Свойства ББФ", 1),
        ("Пример 1. lim(x → 0)", "Пример 2. lim(x → 0)", 1),
        ("Пример 4. lim(x → 0)", "2. Второй замечательный предел", 6),
    ],
    10: [
        ("Пример. При x → ∞ функции f(x)", "Сравнение бесконечно малых функций", 2),
        ("1. α(x) = 7x³", "5. α(x) = x · sin", 4),
        ("Пример записи из конспекта", "Примеры вычисления пределов", 3),
        ("2. Найти lim(x → 0) [3(tg(2x))", "3. Найти lim(x → 0) (sin x − tg x)", 5),
    ],
    11: [
        ("Пример. Доказать непрерывность y = x²", "Непрерывность на интервале", 3),
        ("Пример. Доказать непрерывность y = x²", "5.2. Свойства функций", 3),
    ],
    13: [
        ("Пример. Найти точки разрыва и определить их род", "КРАТКАЯ ТЕОРИЯ", 6),
    ],
    15: [
        ("Пример. Найти производную y = sin x", "Теорема о связи дифференцируемости", 5),
        ("Пример. Найти уравнения касательной и нормали", "КРАТКАЯ ТЕОРИЯ", 4),
    ],
    16: [
        ("Пример. Найти производную y = 3∛(x²)", "КРАТКАЯ ТЕОРИЯ", 3),
    ],
    17: [
        ("Пример 3. y = ln(cos² x)", "Теорема о производной обратной функции", 4),
    ],
    18: [
        ("Пример 2. Найти производную", "Производные функций, заданных неявно", 11),
        ("Например,", "При дифференцировании таких соотношений", 2),
    ],
    19: [
        ("Пример. Найти дифференциал y = tg √x", "Правила вычисления дифференциалов", 6),
    ],
    21: [
        ("Пример. Найти y″, если y = ln(x² + 1)", "10.1. Формула Лейбница", 3),
        ("Пример 1. Найти пятую производную", "Пример 2. Найти y⁽²⁰⁾", 25),
    ],
    23: [
        ("Пример к теореме Коши", "КРАТКАЯ ТЕОРИЯ", 38),
    ],
}


def questions_from_word(source):
    with ZipFile(source) as doc:
        root = ET.fromstring(doc.read("word/document.xml"))
    questions = []
    for paragraph in root.findall(f"./{WORD}body/{WORD}p"):
        if paragraph.find(f"./{WORD}pPr/{WORD}numPr") is None:
            continue
        question = " ".join(word_text(paragraph).split())
        number = len(questions) + 1
        if number in QUESTION_FORMULAS and question.endswith("вида ."):
            question = question[:-1] + QUESTION_FORMULAS[number] + "."
        questions.append(question)
    if len(questions) != 30 or not all(questions):
        raise ValueError("Ожидаются 30 пронумерованных вопросов по матанализу.")
    return questions


def svg_figure(node, name, images):
    svg = node.find(f"{SVG}svg")
    caption = text(node.find("figcaption"))
    for shape in svg.iter():
        if not shape.tag.startswith(SVG) or shape.tag[len(SVG):] not in SVG_TAGS:
            raise ValueError(f"Недопустимый элемент в рисунке {name}: {shape.tag}")
        for key, value in shape.attrib.items():
            if key not in SVG_ATTRS or ("url(" in value.lower() and not re.fullmatch(r"url\(#[\w-]+\)", value)):
                raise ValueError(f"Недопустимый атрибут в рисунке {name}: {key}")
    _, _, width, height = (int(value) for value in svg.get("viewBox").split())
    svg.set("width", str(width))
    svg.set("height", str(height))
    images[name] = ET.tostring(svg, encoding="utf-8")
    return {"kind": "figure", "src": f"./figures/{name}", "width": width, "height": height,
            "caption": caption, "alt": text(svg.find(f"{SVG}title"))}


def answer_nodes(article, number):
    # Unwrap source layout containers so the app can render their headings and figures.
    nodes = [child for section in article.findall("section") for node in section
             for child in (list(node) if node.get("class") in {"figure-pair", "source-text"} else [node])
             if child.get("class") != "ref"]
    if number not in OPTIONAL_EXAMPLES:
        return nodes

    captions = [text(node) for node in nodes]
    omitted = set()
    for start, end, size in OPTIONAL_EXAMPLES[number]:
        for index in range(len(nodes) - size):
            if captions[index].startswith(start) and captions[index + size].startswith(end):
                omitted.update(range(index, index + size))
    return [node for index, node in enumerate(nodes) if index not in omitted]


def answer_blocks(article, number, images, figure_numbers):
    blocks = []
    for node in answer_nodes(article, number):
        if node.tag in {"h3", "h4"}:
            caption = text(node)
            if node.tag == "h3":
                block = {"kind": "heading", "text": caption.capitalize()}
            else:
                block = {"kind": "subheading", "text": caption}
                formatted = typeset(escape(caption, quote=False))
                if "<math " in formatted:
                    block["html"] = formatted
        elif node.tag == "figure":
            # Keep the existing paths of later figures when this one is hidden.
            ordinal = next(figure_numbers)
            if "hidden" in node.attrib:
                continue
            name = f"matan-ticket-{number:02}-{ordinal:02}"
            block = (figure(node, name + ".png", images) if node.find("img") is not None
                     else svg_figure(node, name + ".svg", images))
        else:
            kind = "math-block" if node.get("class") == "equation" else "rich"
            html = ET.tostring(sanitize(node), encoding="unicode").strip()
            block = {"kind": kind, "html": typeset(html)}
        blocks.append(block)
    return blocks


def complete_ticket_30(article):
    """Keep the original extrema section between the two site-authored parts."""
    template = ET.parse(Path(__file__).with_name("ma_ticket_30.xml")).getroot()
    for part in template.findall("section"):
        section = article.find(f"section[@class='{part.get('class')}']")
        if section is None or len(section) < 2 or section[0].tag != "h3":
            raise ValueError("Проверьте структуру полной и краткой теории билета № 30.")
        body = text(section).lower()
        if "асимптот" in body or "схема исследования" in body:
            if "асимптот" in body and "схема исследования" in body:
                continue
            raise ValueError("Сверьте новые разделы билета № 30 с ma_ticket_30.xml.")
        slot = list(part).index(part.find("original"))
        section[1:] = part[:slot] + section[1:] + part[slot + 1:]


def read_tickets(answers, questions):
    articles = {}
    for attributes, html in ARTICLES.findall(answers):
        match = re.search(r'\bid="vopros-(\d+)"', attributes)
        if match:
            number = int(match[1])
            if number in articles or not 1 <= number <= len(questions):
                raise ValueError(f"Лишний или повторный ответ на вопрос {number}.")
            articles[number] = parse_article(attributes, html)

    topics, images = [], {}
    figure_numbers = count(1)
    for number, question in enumerate(questions, 1):
        article = articles.get(number)
        if number == 30 and article is not None:
            complete_ticket_30(article)
        blocks = answer_blocks(article, number, images, figure_numbers) if article is not None else []
        if article is not None and not any(block["kind"] in {"rich", "math-block"} for block in blocks):
            raise ValueError(f"Не удалось извлечь ответ на вопрос {number}.")
        topic = {"id": f"ma-ticket-{number}", "section": None,
                 "title": f"Билет № {number}. {question}", "blocks": blocks, "cards": []}
        if not blocks:
            topic["answerStatus"] = "missing"
        topics.append(topic)
    return topics, images


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("answers", type=Path, help="HTML с ответами по матанализу")
    parser.add_argument("questions", type=Path, help="DOCX с исходным списком вопросов")
    args = parser.parse_args()
    topics, images = read_tickets(args.answers.read_text(encoding="utf-8-sig"), questions_from_word(args.questions))
    output = APP / "data.json"
    data = json.loads(output.read_text(encoding="utf-8"))
    subject = {"id": "1", "title": "Математический анализ — билеты", "sections": [], "topics": topics}
    data["subjects"] = [subject, *[existing for existing in data["subjects"] if existing["id"] != "1"]]
    directory = APP / "figures"
    directory.mkdir(exist_ok=True)
    for name, image in images.items():
        (directory / name).write_bytes(image)
    output.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"Импортировано {len(topics)} билетов по матанализу и {len(images)} рисунков.")


if __name__ == "__main__":
    main()
