"""Build the Russian narration for public, bundled tickets only (Python 3.12).
Requires torch, numpy, ffmpeg and the official Silero v5_6_ru.pt package.
Run from the root with python tools/narrate.py /path/to/v5_6_ru.pt.
"""

import argparse
import html
import json
import re
import subprocess
import time
import wave
from pathlib import Path

import numpy as np
import torch

RATE = 24000
OUT = Path("voice")
SPEAKER = "eugene"
LETTERS = dict(zip("abcdefghijklmnopqrstuvwxyz", "а бэ цэ дэ е эф жэ аш и джей ка эль эм эн о пэ ку эр эс тэ у вэ дубльвэ икс игрек зет".split()))
TERMS = dict(line.split(" ", 1) for line in """arg аргумент
sin синус
cos косинус
tg тангенс
ctg котангенс
arcsin арксинус
arccos арккосинус
arctg арктангенс
ln натуральный логарифм
log логарифм
det определитель
lim предел
const константа
min минимум
max максимум
diag диагональная матрица
Ox о икс
Oy о игрек
Oz о зет
Oxy о икс игрек
Re действительная часть
Im мнимая часть
Arg аргумент
CLR си эл ар
CTS си ти эс
CLI си эл ай
CLS си эл эс
FCL эф си эл
BCL би си эл
SDK эс ди кей
API эй пи ай
IDE ай ди и
GC джи си
JIT джит
AOT эй оу ти
CIL си ай эл
SQL эс кью эл
LINQ линк
C си
int инт
int32 инт тридцать два
bool бул
char чар
float флоут
double дабл
printf принт эф
scanf скан эф
void войд
main мэйн
if иф
else элс
for фор
switch свитч
case кейс
default дефолт
break брейк
return ретёрн
continue континью
class класс
string стринг
var вар
new нью
while уайл
null нал
true тру
false фолс
static статик
public паблик
private прайвет
protected протектед
using юзинг
namespace неймспейс
override оверрайд
this зис
base бэйс
enum ин+ам
ref рэф
out аут
in ин
async асинк
await эвэйт
sealed силд
abstract абстракт
virtual вёрчуал
readonly рид онли
foreach фор ич
get гет
set сет
value вэлью
interface интерфейс
struct стракт
object обджект
throw троу
catch кэтч
try трай
finally файнали""".splitlines())
TERMS.update(dict(line.split(" ",1) for line in """null нал
name нейм
size сайз
system систем
file файл
count каунт
task таск
length ленгс
animal энимал
student стьюдент
long лонг
malloc эм аллок
calloc си аллок
delete делит
print принт
model модел
include инклуд
goto гоу ту
number намбер
memblock мемблок
common коммон
library лайбрэри
dynamic дайнэмик
internal интёрнал
person пёрсон
json джейсон
school скул
studylib стади либ
arcctg арккотангенс
math мэс
stdio стандарт и о
short шорт
unsigned ансайнд
sizeof сайз оф
endl энд эл
random рэндом
free фри
realloc ри аллок
define дифайн
language лэнгвидж
framework фреймворк
dotnet дот нет
convert конвёрт
divisor дивайзор
start старт
getlength гет ленгс
params пэрамс
init инит
cache кэш
speak спик
shape шейп
readalltext рид ол текст
dispose диспоуз
calculator калькулятор
basic бэйсик
byte байт
camelcase кэмел кейс
pascalcase паскал кейс
code код
core кор
copy копи
directory директори
forms формс
global глобал
iostream ай оу стрим
jetbrains джет брэйнс
nuget ню гет
path пас
program программ
reference рэферэнс
rider райдер
runtime рантайм
signed сайнд
specification спецификейшн
studentrecord стьюдент рекорд
text текст
type тайп
unicode юникод
unity юнити
windows виндоус
visual вижуал
writealltext райт ол текст
when вен
whenall вен ол
fileinfo файл инфо
binaryreader байнери ридер
binarywriter байнери райтер
streamreader стрим ридер
streamwriter стрим райтер""".splitlines()))
SYMBOLS = {
    "π":"пи", "α":"альфа", "β":"бета", "γ":"гамма", "δ":"дельта", "Δ":"дельта",
    "φ":"фи", "θ":"тета", "ε":"эпсилон", "ω":"омега", "λ":"лямбда", "μ":"мю",
    "ℝ":"эр", "ℂ":"цэ", "ℤ":"зет", "ℕ":"эн", "∈":"принадлежит", "∉":"не принадлежит",
    "→":"стремится к", "∞":"бесконечность", "≥":"больше или равно", "≤":"меньше или равно",
    "≠":"не равно", "≡":"тождественно равно", "≈":"приблизительно равно", "=":"равно", ">":"больше", "<":"меньше",
    "±":"плюс минус", "+":"плюс", "−":"минус", "×":"на", "·":"умножить на", "⋅":"умножить на",
    "²":"в квадрате", "³":"в кубе", "√":"корень из", "∫":"интеграл", "∑":"сумма",
    "⇒":"следовательно", "⇔":"тогда и только тогда", "∃":"существует", "∀":"для любого",
    "⊂":"подмножество", "⊥":"перпендикулярно", "∥":"параллельно", "∅":"пустое множество",
    "∩":"пересечение", "∪":"объединение", "′":"штрих", "/":"делить на", "^":"в степени",
    "₀":"нулевое", "₁":"один", "₂":"два", "₃":"три", "₄":"четыре", "₅":"пять",
}
TABLE = str.maketrans({k:f" {v} " for k,v in SYMBOLS.items()})



SMALL = "ноль один два три четыре пять шесть семь восемь девять десять одиннадцать двенадцать тринадцать четырнадцать пятнадцать шестнадцать семнадцать восемнадцать девятнадцать".split()
TENS = ["",""]+"двадцать тридцать сорок пятьдесят шестьдесят семьдесят восемьдесят девяносто".split()
HUNDREDS = [""]+"сто двести триста четыреста пятьсот шестьсот семьсот восемьсот девятьсот".split()


def number(digits):
    if len(digits)>3 or len(digits)>1 and digits.startswith("0"):
        return " ".join(SMALL[int(d)] for d in digits)
    n=int(digits)
    if n<20:
        return SMALL[n]
    step=100 if n>=100 else 10
    head=(HUNDREDS if n>=100 else TENS)[n//step]
    return head+(" "+number(str(n%step)) if n%step else "")


def verbalize(text):
    text=re.sub(r"(?<=\d)[.,](?=\d)"," запятая ",text)
    text=re.sub(r"\d+",lambda m:" "+number(m[0])+" ",text)
    text=re.sub(r"\s+([,.:;?!])",r"\1",text)
    return re.sub(r"\s+"," ",text).strip()


def plain(block):
    if block["kind"]=="figure":
        return "Иллюстрация. " + block.get("caption",block.get("alt",""))
    if block["kind"]=="code":
        return "Пример кода приведён в тексте билета."
    if "text" in block:
        return block["text"]
    s=block.get("html","")
    s=re.sub(r'<math[^>]*data-formula="([^"]*)"[^>]*>.*?</math>',r" \1 ",s,flags=re.S)
    s=re.sub(r"<mtable\b.*?</mtable>"," матрица на экране ",s,flags=re.S)
    s=re.sub(r"</(?:td|th)>", ", ", s)
    s=re.sub(r"</(?:p|li|div|tr)>|<br\s*/?>","\n",s)
    s=re.sub(r"<sup>2</sup>","²",s)
    s=re.sub(r"<sup>3</sup>","³",s)
    s=s.replace("<sup>","^").replace("<sub>","_")
    return html.unescape(re.sub(r"<[^>]*>","",s))


def pronounce(text,math,vectors=False):
    if vectors:
        text=re.sub(r'([a-zA-Z0-9]{1,2})→',r' вектор \1 ',text)
    def latin(m):
        word=m[0]
        if word in TERMS and (len(word)>1 or not math):
            return " "+TERMS[word]+" "
        if len(word)>1 and word.lower() in TERMS:
            return " "+TERMS[word.lower()]+" "
        if len(word)<=3 or (math and len(word)<=5):
            return " "+" ".join(LETTERS[c] for c in word.lower())+" "
        return " "+word+" "
    if math:
        text = text.replace("Опр.", "Определение.")
        for abbr, name, letters in [("БМП", "бесконечно малая последовательность", "бэ эм пэ"), ("ББП", "бесконечно большая последовательность", "бэ бэ пэ"),
                                    ("БМФ", "бесконечно малая функция", "бэ эм эф"), ("ББФ", "бесконечно большая функция", "бэ бэ эф")]:
            text = text.replace("Определение. " + abbr, "Определение. " + name).replace(abbr, letters)
        # Read the direction of one-sided limits even when written as a superscript.
        text = re.sub(r"→\s*([a-zA-Z]+|[0-9]+)\s*(?:⁻|−\s*0\b)", r"→ \1 слева ", text)
        text = re.sub(r"→\s*([a-zA-Z]+|[0-9]+)\s*(?:⁺|\+\s*0\b)", r"→ \1 справа ", text)
        text = text.replace("″", " двойной штрих ").replace("∼", " эквивалентно ")
        text = text.replace("√[n]", " корень степени эн из ").replace("!", " факториал ")
        text = re.sub(r"(?<=\w)_(?=[a-zA-Z0-9])([a-zA-Z0-9])", r" с индексом \1 ", text)
        text = text.replace("∑", " сумма ").replace("∃", " существует ").replace("∀", " для любого ")
        text = re.sub(r"lim\(x\s*→\s*([^)]*)\)", r"предел при икс, стремящемся к \1, ", text)
        text = text.replace("→", " стремится к ")
        text = re.sub(r"\bк\s+([±+−]?)∞", r"к \1 бесконечности", text)
        cases = {"0": "нулю", "1": "единице", "2": "двум"}
        text = re.sub(r"\bк\s+([012])(?!\w|[.,]\d|[/²³])", lambda m: "к " + cases[m[1]], text)
    s=text.replace("№"," номер ").replace("x, y ∈ ℝ","икс и игрек — действительные числа").replace(" iy"," и умножить на игрек ").replace("•"," ").replace("…"," и так далее ")
    s=re.sub(r"[CС]#"," си шарп ",s)
    s=re.sub(r"[CС]\+\+"," си плюс плюс ",s)
    s=s.replace(".NET"," дот нет ").replace("Visual Studio","вижуал студио")
    s=s.replace("т. е.","то есть").replace("т.е.","то есть").replace("т. д.","так далее")
    s=s.replace("!=","≠").replace("<=","≤").replace(">=","≥").replace("=="," равно ")
    s=re.sub(r"\|([a-zA-Z])\|",r" модуль \1 ",s)
    s=s.replace("ₙ"," с индексом эн ").replace("Σ"," сумма ").replace("⁰"," в нулевой степени ").replace("⅓"," одна треть ").replace("⁻"," минус ").replace("¹"," один ")
    s=s.replace("z̄","сопряжённое зет").replace("⃗","").replace("∂"," дэ ")
    s=re.sub(r"(?<=[a-zA-Z\d)])\s*-\s*(?=[a-zA-Z\d(])"," минус ",s)
    s=re.sub(r"(?<!\w)-(?=\d)"," минус ",s)
    s=re.sub(r"([a-zA-Z])_(\w{1,2})\b",r"\1 с индексом \2 ",s)
    s=re.sub(r"(?<=[a-zA-Z])'"," штрих ",s)
    s=re.sub(r"[a-zA-Z]+",latin,s)
    s=s.translate(TABLE)
    s=re.sub(r"[^а-яА-ЯёЁa-zA-Z0-9 ,:;?!.\-—]"," ",s)
    s=re.sub(r"\s+([,.:;?!])",r"\1",s)
    s=re.sub(r"([,.;:])[,.;:]+",r"\1",s)
    s=re.sub(r"\s+"," ",s).strip(" ,;:")
    return verbalize(s)


# Speak grouped powers and factorials explicitly in the Maclaurin table.
REMAINDERS = {
    "o(xⁿ)": "о малое от икс в степени эн",
    "o(x²ⁿ⁺²)": "о малое от икс в степени два эн плюс два",
    "o(x²ⁿ⁺¹)": "о малое от икс в степени два эн плюс один",
    "e^(θx)": "е в степени тета икс, умножить на икс в степени эн плюс один и разделить на факториал числа эн плюс один",
    "x²ⁿ⁺³/": "минус единица в степени эн плюс один, умножить на косинус тета икс и на икс в степени два эн плюс три. Всё делится на факториал числа два эн плюс три",
    "x²ⁿ⁺²/": "минус единица в степени эн плюс один, умножить на косинус тета икс и на икс в степени два эн плюс два. Всё делится на факториал числа два эн плюс два",
    "α(α − 1)": "произведение от альфа до альфа минус эн с шагом минус один, делённое на факториал числа эн плюс один. Умножаем на сумму единицы и тета икс в степени альфа минус эн минус один, затем на икс в степени эн плюс один",
    "(−1)ⁿxⁿ⁺¹/": "в числителе минус единица в степени эн, умноженная на икс в степени эн плюс один. В знаменателе эн плюс один, умноженное на сумму единицы и тета икс в степени эн плюс один",
}


def segments(topic,math):
    vectors=topic['id'].startswith('la-ticket-') and int(topic['id'].split('-')[-1])>=17
    say=lambda line:pronounce(line,math,vectors)
    result=[]
    for block in [{"text":topic["title"],"kind":"title"},*topic["blocks"]]:
        if block["kind"]=="heading" and block.get("text") in ["Полная теория","Ответ"]:
            continue
        text=plain(block)
        for line in re.split(r"[\n\r]+",text):
            line=re.sub(r"\s+"," ",line).strip(" •")
            if topic["id"]=="ma-ticket-27" and line.startswith(("Форма Пеано Rₙ", "Форма Лагранжа Rₙ")):
                phrase=next((v for k,v in REMAINDERS.items() if k in line),None)
                if phrase:
                    result.append((line,line.split(" Rₙ")[0]+". Эр с индексом эн от икс равно "+phrase+"."))
                    continue
            while line:
                end=len(line)
                if end>185 or len(say(line))>420:
                    end=min(185,end)
                    while end>30 and len(say(line[:end]))>410:
                        end-=12
                    pauses=[m.end() for m in re.finditer(r"[.!?;,]\s+",line[:end])]
                    if pauses and pauses[-1]>=end//3:
                        end=pauses[-1]
                    elif line.rfind(" ",0,end)>10:
                        end=line.rfind(" ",0,end)
                piece,line=line[:end].strip(),line[end:].strip()
                spoken=say(piece)
                if not re.search(r"\w",spoken):
                    continue
                if spoken[-1] not in ".?!":
                    spoken=spoken.rstrip(",:;")+"."
                result.append((piece,spoken))
    return result


def narrate(model, phrase):
    with torch.inference_mode():
        audio=model.apply_tts(text=phrase, speaker=SPEAKER, sample_rate=RATE)
    samples=audio.detach().numpy().reshape(-1).copy()
    if not samples.size or not np.isfinite(samples).all():
        raise ValueError(phrase)
    voiced=np.flatnonzero(abs(samples)>0.004)
    if len(voiced):
        samples=samples[max(0, voiced[0]-900):voiced[-1]+1600]
    return np.int16(np.clip(samples,-1,1)*31700)


def render(model,topic,math,output):
    import tempfile
    cues=[]
    length=0
    data=segments(topic,math)
    with tempfile.TemporaryDirectory() as work:
        source=Path(work)/"narration.wav"
        with wave.open(str(source),"wb") as track:
            track.setparams((1,2,RATE,0,"NONE",""))
            for i,(piece,phrase) in enumerate(data):
                audio=narrate(model,phrase)
                cues.append([round(length/RATE,3),piece])
                pause = (0.89 if i == 0 else
                         0.67 if len(piece) < 55 and not piece.endswith(('.', ',', ';')) else
                         0.62 if any(char in piece for char in '=∑∫≠⇒→≤≥') else
                         0.49 if piece.endswith(('.', '?', '!', ':')) else 0.34)
                gap=round(RATE*pause)
                track.writeframes(audio.tobytes())
                track.writeframes(bytes(gap*2))
                length+=len(audio)+gap
        subprocess.run(["ffmpeg","-v","error","-y","-i",str(source),"-c:a","aac","-b:a","48k",
                        "-movflags","+faststart",str(output)],check=True)
    return {"pace":2,"duration": round(length/RATE,3),"cues":cues}


def tickets():
    # The guide contains labelled supplements for any remaining empty answers.
    source=json.loads(Path("data.json").read_text(encoding="utf-8-sig"))
    extra=json.loads(subprocess.check_output(["node","--input-type=module","-e",
      """import {makeGuide} from './guide.js';
      import data from './data.json' with {type:'json'};
      const g=makeGuide(data.subjects);
      console.log(JSON.stringify(Object.fromEntries(data.subjects.flatMap(s=>s.topics)
        .filter(t=>!t.blocks.length).map(t=>[t.id,g.byId.get(t.id).parts.map(p=>p.text).join(' ')]))));"""],encoding="utf8"))
    for s in source["subjects"]:
        for t in s["topics"]:
            if not t["blocks"] and extra.get(t["id"]):
                t["blocks"]=[{"kind":"text","text":extra[t["id"]]}]
            if t["blocks"]:
                yield t,s["id"] in {"1","2"}


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("model",type=Path)
    parser.add_argument("--threads",type=int,default=4)
    parser.add_argument("--worker",type=int,default=0)
    parser.add_argument("--workers",type=int,default=1)
    parser.add_argument("--limit",type=int)
    parser.add_argument("--force",action="store_true")
    parser.add_argument("--only",type=str,help="Comma-separated ticket IDs to re-record")
    args=parser.parse_args()
    torch.set_num_threads(args.threads)
    torch.set_num_interop_threads(1)
    model=torch.package.PackageImporter(str(args.model)).load_pickle("tts_models","model")
    OUT.mkdir(exist_ok=True)
    start=time.monotonic()
    for i,(t,math) in enumerate(tickets()):
        if args.limit and i>=args.limit: break
        if i%args.workers!=args.worker: continue
        key=t["id"]
        output=OUT/(key+".m4a")
        meta=OUT/(key+".json")
        if args.only:
            if key not in args.only.split(","): continue
        elif not args.force and output.exists() and meta.exists(): continue
        info=render(model,t,math,output)
        meta.write_text(json.dumps(info,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
        print(i,key,info["duration"],round(time.monotonic()-start,1),flush=True)


if __name__=="__main__":
    main()
