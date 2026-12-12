"""Typeset the linear notation used in the math ticket sources as MathML."""

from dataclasses import dataclass
from html import escape
import re
from xml.etree import ElementTree as ET


SUPERSCRIPTS = "⁰¹²³⁴⁵⁶⁷⁸⁹ⁱⁿᵏᵐˣʸ⁺⁻⁽⁾"
SUBSCRIPTS = "₀₁₂₃₄₅₆₇₈₉ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ₊₋₍₎"
LETTERS = "A-Za-zΑ-Ωα-ωϕℓ"
TOKEN = re.compile(
    rf"[0-9]+(?:[,.][0-9]+)?|[{LETTERS}]+|[{SUPERSCRIPTS}]+|[{SUBSCRIPTS}]+|[′″‴!’]+|"
    r"[^\S\n]+|[\s\S]"
)
FUNCTION = re.compile(r"(?:arc)?(?:sin|cos|tg|ctg|tan|cot)|ln|log|det|adj")
GROUP_END = {"(": ")", "[": "]", "{": "}", "|": "|", "∣": "∣"}
INLINE = {"math", "sub", "sup"}
VARIABLE = rf"[{LETTERS}]+[{SUBSCRIPTS}]*"
LIMIT_CONDITION = (
    rf"{VARIABLE}(?:[ \t]*[−-][ \t]*{VARIABLE})?[ \t]*→[ \t]*"
    rf"[+−-]?[ \t]*(?:{VARIABLE}|[0-9]+|∞)[⁺⁻]?(?:[ \t]*[+−-][ \t]*0)?"
)
LINEAR_LIMIT = re.compile(
    rf"\blim(?:[ \t]*\((?P<paren>{LIMIT_CONDITION})\)|[ \t]+при[ \t]+(?P<prose>{LIMIT_CONDITION}))"
)


@dataclass
class Token:
    kind: str
    source: str
    html: str
    math: str = ""
    formatted: bool = False


def operator(symbol):
    return f"<mo>{escape(symbol)}</mo>"


def row(tokens):
    return "<mrow>" + "".join(token.math for token in tokens) + "</mrow>"


def grouped_content(token):
    if token.kind == "group" and token.source[:1] in {"(", "[", "{"}:
        opening, closing = operator(token.source[0]), operator(GROUP_END[token.source[0]])
        prefix, suffix = f"<mrow>{opening}", f"{closing}</mrow>"
        if token.math.startswith(prefix) and token.math.endswith(suffix):
            return token.math[len(prefix):-len(suffix)]
    return token.math


def fraction_part(tokens):
    return grouped_content(tokens[0]) if len(tokens) == 1 else row(tokens)


def plain_tokens(text):
    for symbol in TOKEN.findall(text or ""):
        html = escape(symbol, quote=False)
        if symbol.isspace():
            yield Token("space" if "\n" not in symbol and "\r" not in symbol else "break", symbol, html,
                        '<mspace width="0.22em"/>')
        elif symbol[0] in SUPERSCRIPTS:
            yield Token("suffix", symbol, html, f"<mtext>{html}</mtext>")
        elif symbol[0] in SUBSCRIPTS or symbol[0] in "′″‴!’":
            yield Token("suffix", symbol, html, f"<mtext>{html}</mtext>")
        elif re.fullmatch(rf"[{LETTERS}]+|[0-9]+(?:[,.][0-9]+)?|∞", symbol):
            tag = "mn" if symbol[0].isdigit() else "mi"
            yield Token("atom", symbol, html, f"<{tag}>{html}</{tag}>")
        else:
            yield Token(symbol, symbol, html, operator(symbol) if symbol in "+−-=<>·×,→" else f"<mtext>{html}</mtext>")


def tokenize(text):
    text = text or ""
    end = 0
    for match in LINEAR_LIMIT.finditer(text):
        yield from plain_tokens(text[end:match.start()])
        source = match[0]
        condition = row(plain_tokens(match["paren"] or match["prose"]))
        yield Token("limit", source, escape(source, quote=False),
                    f"<munder><mi>lim</mi>{condition}</munder>", True)
        end = match.end()
    yield from plain_tokens(text[end:])


def combine(kind, tokens, math, formatted=False):
    return Token(kind, "".join(t.source for t in tokens), "".join(t.html for t in tokens),
                 math, formatted or any(t.formatted for t in tokens))


def math_html(token):
    source = escape(token.source, quote=True)
    return f'<math class="typeset-math" data-formula="{source}">{token.math}</math>'


def group_tokens(tokens):
    stack = []
    output = []
    for token in tokens:
        if stack and token.kind == GROUP_END[stack[-1][0].kind]:
            opening, outer = stack.pop()
            inside = format_tokens(output)
            parts = [opening, *inside, token]
            math = "<mrow>" + operator(opening.source) + row(inside) + operator(token.source) + "</mrow>"
            grouped = combine("group", parts, math)
            grouped.html = opening.html + render(inside) + token.html
            # A group alone stays as normal HTML. It can still be consumed as a MathML operand.
            grouped.formatted = False
            output = outer
            output.append(grouped)
        elif token.kind in GROUP_END:
            stack.append((token, output))
            output = []
        else:
            output.append(token)
    while stack:
        opening, outer = stack.pop()
        output = [*outer, opening, *output]
    return output


def merge_suffixes(tokens):
    result = []
    for token in tokens:
        if result and result[-1].kind in {"atom", "group", "root", "fraction", "function"} and token.kind in {"suffix", "sub", "sup"}:
            base = result.pop()
            if token.kind in {"sub", "sup"}:
                tag = "msub" if token.kind == "sub" else "msup"
                if base.source in {"lim", "∑", "Σ"} or base.kind == "limit":
                    tag = "munder" if token.kind == "sub" else "mover"
                    entry = combine("limit", [base, token], f"<{tag}>{base.math}{token.math}</{tag}>", True)
                    result.append(entry)
                    continue
                math = f"<{tag}>{base.math}{token.math}</{tag}>"
            else:
                math = row([base, token])
            result.append(combine(base.kind, [base, token], math))
        else:
            result.append(token)
    return result


def roots_and_powers(tokens):
    i = len(tokens) - 2
    while i >= 0:
        mark = tokens[i]
        operand = tokens[i + 1]
        if operand.kind in {"atom", "group", "root"} and mark.kind in {"√", "∛", "∜"}:
            left = i
            index = {"√": "", "∛": "3", "∜": "4"}[mark.kind]
            if mark.kind == "√" and i and tokens[i - 1].source in {"ⁿ", "³", "⁴"}:
                left -= 1
                index = {"ⁿ": "n", "³": "3", "⁴": "4"}[tokens[left].source]
            # A radicand surrounded by parentheses already has a root bar to group it.
            content = grouped_content(operand)
            index_tag = "mn" if index.isdigit() else "mi"
            math = f"<mroot>{content}<{index_tag}>{index}</{index_tag}></mroot>" if index else f"<msqrt>{content}</msqrt>"
            tokens[left:i + 2] = [combine("root", tokens[left:i + 2], math, True)]
            i = left - 1
            continue
        if (mark.kind == "^" and i and tokens[i - 1].kind in {"atom", "group"}
                and operand.kind in {"atom", "group"}):
            base = tokens[i - 1]
            power = grouped_content(operand)
            tokens[i - 1:i + 2] = [combine("atom", tokens[i - 1:i + 2], f"<msup>{base.math}{power}</msup>", True)]
            i -= 2
            continue
        i -= 1
    return tokens


def is_operand(token):
    return token.kind in {"atom", "group", "root", "function", "fraction"}


def left_operand(tokens, end):
    if end < 0 or not is_operand(tokens[end]):
        return end + 1
    start = end
    while start:
        previous = tokens[start - 1]
        if is_operand(previous):
            start -= 1
        elif previous.kind == "·" and start >= 2 and is_operand(tokens[start - 2]):
            start -= 2
        else:
            break
    return start


def right_operand(tokens, start):
    if start >= len(tokens) or not is_operand(tokens[start]):
        return start
    end = start + 1
    if tokens[start].kind in {"group", "root", "function"}:
        return end
    while end < len(tokens) and is_operand(tokens[end]):
        end += 1
    return end


def bind_functions(tokens):
    result = []
    i = 0
    while i < len(tokens):
        token = tokens[i]
        name = token.source.rstrip(SUPERSCRIPTS + SUBSCRIPTS)
        if token.kind == "atom" and FUNCTION.fullmatch(name):
            argument = i + 1
            if argument < len(tokens) and tokens[argument].kind == "space":
                argument += 1
            if argument < len(tokens) and is_operand(tokens[argument]):
                end = argument + 1
                parts = tokens[i:end]
                result.append(combine("function", parts, row(parts)))
                i = end
                continue
        result.append(token)
        i += 1
    return result


def skip_space(tokens, index, step):
    if 0 <= index < len(tokens) and tokens[index].kind == "space":
        return index + step
    return index


def format_tokens(tokens):
    tokens = bind_functions(roots_and_powers(merge_suffixes(tokens)))
    i = 0
    while i < len(tokens):
        if tokens[i].kind != "/":
            i += 1
            continue
        left, right = skip_space(tokens, i - 1, -1), skip_space(tokens, i + 1, 1)
        start = left_operand(tokens, left)
        argument = right
        if right < len(tokens) and tokens[right].kind == "limit":
            # A quotient of two explicit limits takes each operator with its operand.
            argument = skip_space(tokens, right + 1, 1)
            preceding = skip_space(tokens, start - 1, -1)
            if start <= left and preceding >= 0 and tokens[preceding].kind == "limit":
                start = preceding
        end = right_operand(tokens, argument)
        if start > left or end <= argument:
            i += 1
            continue
        numerator, denominator = fraction_part(tokens[start:left + 1]), fraction_part(tokens[right:end])
        math = f"<mfrac>{numerator}{denominator}</mfrac>"
        tokens[start:end] = [combine("fraction", tokens[start:end], math, True)]
        i = start + 1
    return tokens


def render(tokens):
    return "".join(math_html(token) if token.formatted else token.html for token in tokens)


def without_tail(node):
    tail, node.tail = node.tail, None
    try:
        return ET.tostring(node, encoding="unicode")
    finally:
        node.tail = tail


def inline_token(node):
    markup = without_tail(node)
    if node.tag == "math":
        source = node.get("data-formula", "".join(node.itertext()))
        math = "<mrow>" + "".join(ET.tostring(child, encoding="unicode") for child in node) + "</mrow>"
        return Token("atom", source, markup, math)
    source = "".join(node.itertext())
    if "/" in source or any(mark in source for mark in ("√", "∛", "∜", "^")):
        tokens = format_tokens(group_tokens(list(tokenize(source))))
        contents = render(tokens)
        if "<math " in contents:
            return Token(node.tag, source, f"<{node.tag}>{contents}</{node.tag}>", row(tokens), True)
    return Token(node.tag, source, markup, row(list(tokenize(source))))


def format_node(node):
    tokens = list(tokenize(node.text))
    for child in node:
        if child.tag in INLINE:
            tokens.append(inline_token(child))
        else:
            markup = without_tail(child) if child.tag in {"code", "pre", "br"} else format_node(child)
            tokens.append(Token("boundary", "", markup))
        tokens.extend(tokenize(child.tail))
    children = render(format_tokens(group_tokens(tokens)))
    attributes = "".join(f' {name}="{escape(value, quote=True)}"' for name, value in node.attrib.items())
    if node.tag == "content":
        return children
    return f"<{node.tag}{attributes}>{children}</{node.tag}>"


def typeset(html):
    if "lim" not in html and not re.search(r"[/√∛∜^]|(?:∑|Σ)<sub>", re.sub(r"</[^>]+>", "", html)):
        return html
    source = re.sub(r"<br\s*>", "<br />", html)
    return format_node(ET.fromstring(f"<content>{source}</content>"))
