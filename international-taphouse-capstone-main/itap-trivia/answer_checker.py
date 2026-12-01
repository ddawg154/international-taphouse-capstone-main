import re
import unicodedata

import config

UNITS = {
    "zero": 0, "oh": 0, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5,
    "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10, "eleven": 11,
    "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15,
    "sixteen": 16, "seventeen": 17, "eighteen": 18, "nineteen": 19,
}
TENS = {
    "twenty": 20, "thirty": 30, "forty": 40, "fourty": 40, "fifty": 50,
    "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90,
}
SCALES = {"thousand": 1_000, "million": 1_000_000, "billion": 1_000_000_000,
          "trillion": 1_000_000_000_000}

ORDINALS = {
    "first": "one", "second": "two", "third": "three", "fourth": "four",
    "fifth": "five", "sixth": "six", "seventh": "seven", "eighth": "eight",
    "ninth": "nine", "tenth": "ten", "eleventh": "eleven", "twelfth": "twelve",
    "thirteenth": "thirteen", "fourteenth": "fourteen", "fifteenth": "fifteen",
    "sixteenth": "sixteen", "seventeenth": "seventeen", "eighteenth": "eighteen",
    "nineteenth": "nineteen", "twentieth": "twenty", "thirtieth": "thirty",
    "fortieth": "forty", "fiftieth": "fifty", "sixtieth": "sixty",
    "seventieth": "seventy", "eightieth": "eighty", "ninetieth": "ninety",
    "hundredth": "hundred", "thousandth": "thousand", "millionth": "million",
}

NUMBER_WORDS = set(UNITS) | set(TENS) | set(SCALES) | {"hundred"}
STANDALONE_EXCLUDED = {"oh"}


def _words_to_number(words):
    total, current = 0, 0
    for w in words:
        if w in UNITS or w in TENS:
            val = UNITS.get(w, TENS.get(w))
            if 0 < current < 100 and (val >= 10 or w == "oh"):
                current = current * 100 + val
            else:
                current += val
        elif w == "hundred":
            current = (current or 1) * 100
        elif w in SCALES:
            total += (current or 1) * SCALES[w]
            current = 0
    return total + current


def _convert_number_words(tokens):
    out, run = [], []

    def flush():
        if run:
            if len(run) == 1 and run[0] in STANDALONE_EXCLUDED:
                out.append(run[0])
            else:
                out.append(str(_words_to_number(run)))
            run.clear()

    for i, tok in enumerate(tokens):
        nxt = tokens[i + 1] if i + 1 < len(tokens) else ""
        if tok in NUMBER_WORDS:
            run.append(tok)
        elif tok == "and" and run and nxt in NUMBER_WORDS:
            continue
        elif tok == "a" and not run and nxt in ({"hundred"} | set(SCALES)):
            run.append("one")
        else:
            flush()
            out.append(tok)
    flush()
    return out


def normalize(text):
    text = unicodedata.normalize("NFKD", str(text))
    text = "".join(c for c in text if not unicodedata.combining(c))
    text = text.lower().replace("&", " and ")
    text = re.sub(r"(?<=\d),(?=\d{3}\b)", "", text)
    text = re.sub(r"\b(\d+)(st|nd|rd|th)\b", r"\1", text)
    text = re.sub(r"(\d)\s*%", r"\1 percent", text)
    text = re.sub(r"(?<!\d)\.|\.(?!\d)", " ", text)
    text = re.sub(r"[^a-z0-9. ]+", " ", text)
    tokens = text.split()
    tokens = [ORDINALS.get(t, t) for t in tokens]
    tokens = _convert_number_words(tokens)
    clean = []
    for t in tokens:
        if re.fullmatch(r"\d+(\.\d+)?", t):
            t = t.rstrip("0").rstrip(".") if "." in t else str(int(t))
        clean.append(t)
    return clean


def _split(tokens):
    nums = [t for t in tokens if re.fullmatch(r"\d+(\.\d+)?", t)]
    words = [t for t in tokens if t not in nums]
    while words and words[0] in ("the", "a", "an"):
        words.pop(0)
    return nums, " ".join(words)


def levenshtein(a, b):
    if a == b:
        return 0
    if len(a) < len(b):
        a, b = b, a
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def allowed_typos(correct_text):
    tol = config.TYPO_TOLERANCE
    if config.SHORT_ANSWER_PROTECTION:
        n = len(correct_text.replace(" ", ""))
        tol = min(tol, 0 if n <= 2 else 1 if n <= 5 else 2 if n <= 7 else tol)
    return tol


def _matches_one(guess, correct):
    g_nums, g_words = _split(normalize(guess))
    c_nums, c_words = _split(normalize(correct))

    if c_nums:
        if sorted(g_nums) != sorted(c_nums):
            return False
        if not c_words:
            return True
    elif g_nums and not g_words:
        return False

    if not g_words:
        return False
    if g_words == c_words or g_words.replace(" ", "") == c_words.replace(" ", ""):
        return True
    if levenshtein(g_words, c_words) <= allowed_typos(c_words):
        return True
    g_list, c_list = g_words.split(), c_words.split()
    if len(c_words) >= 4 and len(g_list) - len(c_list) <= 2:
        tol = allowed_typos(c_words)
        for start in range(len(g_list) - len(c_list) + 1):
            window = " ".join(g_list[start:start + len(c_list)])
            if levenshtein(window, c_words) <= tol:
                return True
    return False


def accepted_answers(answer_field):
    items = answer_field if isinstance(answer_field, (list, tuple)) else [answer_field]
    out = []
    for item in items:
        out.extend(p.strip() for p in str(item).split("|") if p.strip())
    return out


def is_correct(guess, answer_field):
    if guess is None or not str(guess).strip():
        return False
    return any(_matches_one(guess, a) for a in accepted_answers(answer_field))
