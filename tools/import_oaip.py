"""Update the existing OAIP tickets from the theory-only Telegram export."""
import argparse
import json
import re
from pathlib import Path

from bot_html import parse_html
from import_materials import APP, theory_blocks

TITLE = re.compile(r"^<b>(Билет №\s*(\d+)\. [^\n<>]+)</b>[ \t]*$", re.M)


def import_oaip(data, source):
    topics = next(s["topics"] for s in data["subjects"] if s["id"] == "3")
    headers = list(TITLE.finditer(source))
    numbers = [int(h[2]) for h in headers]
    if numbers != list(range(1, len(topics) + 1)) or source[:headers[0].start()].strip():
        raise ValueError("Ожидается полный набор билетов ОАиП по порядку, без повторов.")
    for i, (topic, head) in enumerate(zip(topics, headers)):
        if not topic["title"].startswith(f"Билет № {i+1}. "):
            raise ValueError("Проверьте соответствие номеров билетов в data.json.")
        end = headers[i+1].start() if i+1 < len(headers) else len(source)
        body = source[head.end():end].strip()
        # Isolate single-line headings, keeping white space inside <pre> intact.
        markup = re.sub(r"(?m)^(<b>[^<\n]+</b>)$", r"\n\n\1\n\n", body)
        blocks = theory_blocks(markup, 3)
        for block in blocks:
            if block["kind"] == "heading":
                block["kind"] = "subheading"
        visible = " ".join(b["text"] if "text" in b else parse_html(b["html"])[0] for b in blocks)
        code = [b["text"] for b in blocks if b["kind"] == "code"]
        original = [parse_html(m)[0].strip("\n") for m in re.findall(r"<pre>(.*?)</pre>", body, re.S)]
        if not blocks or visible.split() != parse_html(body)[0].split() or code != original:
            raise ValueError(f"Ошибка переноса текста или кода в билете {i+1}.")
        # Existing IDs are referenced by progress, bookmarks, notes and recordings.
        topic.update(title=head[1], blocks=blocks)
    return topics


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("--data", type=Path, default=APP / "data.json")
    args = parser.parse_args()
    data = json.loads(args.data.read_text(encoding="utf-8"))
    topics = import_oaip(data, args.source.read_text(encoding="utf-8-sig"))
    args.data.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(len(topics), "tickets,", sum(b["kind"] == "code" for t in topics for b in t["blocks"]), "code blocks")
