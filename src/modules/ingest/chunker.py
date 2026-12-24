import re

STRATEGIES = {
    "fixed": {
        "label": "Tamaño fijo",
        "help": "Cortes de N letras que se pisan un poco. Sirve para cualquier cosa.",
        "params": {"size": [800, 100, 4000], "overlap": [150, 0, 1000]},
    },
    "paragraph": {
        "label": "Por párrafo",
        "help": "Junta párrafos enteros hasta llegar al máximo. No corta ideas a la mitad.",
        "params": {"max_size": [1200, 200, 6000]},
    },
    "sentences": {
        "label": "Por oraciones",
        "help": "N oraciones por chunk, pisando algunas con el anterior.",
        "params": {"per_chunk": [5, 1, 40], "overlap": [1, 0, 10]},
    },
    "markdown": {
        "label": "Por títulos (md)",
        "help": "Un chunk por sección del markdown, con su ruta de títulos.",
        "params": {"level": [2, 1, 6], "max_size": [2000, 200, 8000]},
    },
    "page": {
        "label": "Por página (pdf)",
        "help": "Una página del PDF = un chunk.",
        "params": {},
    },
    "whole": {
        "label": "Archivo entero",
        "help": "Todo el archivo en un solo chunk. Para notas cortas.",
        "params": {},
    },
}

DEFAULT = {"strategy": "fixed", "size": 800, "overlap": 150}


def normalize(chunking: dict | None) -> dict:
    chunking = chunking or DEFAULT
    strategy = chunking.get("strategy", "fixed")
    if strategy not in STRATEGIES:
        raise ValueError(f"Estrategia desconocida: {strategy}")
    params = {
        name: clamp(int(chunking.get(name, default)), low, high)
        for name, (default, low, high) in STRATEGIES[strategy]["params"].items()
    }
    if strategy == "fixed":
        params["overlap"] = min(params["overlap"], params["size"] - 1)
    return {"strategy": strategy, **params}


def clamp(value: int, low: int, high: int) -> int:
    return max(low, min(high, value))


def split(sections: list[dict], chunking: dict | None = None) -> list[dict]:
    chunking = normalize(chunking)
    strategy = chunking.pop("strategy")
    if strategy == "whole":
        return whole(sections)
    return [
        {"text": piece["text"], "location": location(section, piece)}
        for section in sections
        for piece in SPLITTERS[strategy](section["text"], **chunking)
        if piece["text"].strip()
    ]


def location(section: dict, piece: dict) -> dict:
    found = {key: value for key, value in piece.items() if key != "text"}
    if section["page"]:
        found["page"] = section["page"]
    return found


def whole(sections: list[dict]) -> list[dict]:
    text = "\n\n".join(section["text"] for section in sections).strip()
    return [{"text": text, "location": {}}] if text else []


def fixed(text: str, size: int, overlap: int) -> list[dict]:
    step = size - overlap
    return [
        {"text": " ".join(text[start:start + size].split()), "start": start, "end": min(start + size, len(text))}
        for start in range(0, len(text), step)
        if start == 0 or start + overlap < len(text)
    ]


def paragraph(text: str, max_size: int) -> list[dict]:
    pieces, current, start = [], "", 0
    for match in re.finditer(r"\S(?:.|\n(?!\s*\n))*", text):
        if current and len(current) + len(match.group()) > max_size:
            pieces.append({"text": current, "start": start, "end": match.start()})
            current = ""
        if not current:
            start = match.start()
        current = f"{current}\n\n{match.group()}" if current else match.group()
    if current:
        pieces.append({"text": current, "start": start, "end": len(text)})
    return pieces


def sentences(text: str, per_chunk: int, overlap: int) -> list[dict]:
    found = [match for match in re.finditer(r"[^.!?\n]+(?:[.!?]+|\n|$)", text) if match.group().strip()]
    step = max(1, per_chunk - min(overlap, per_chunk - 1))
    return [
        {
            "text": " ".join(" ".join(match.group().split()) for match in found[first:first + per_chunk]),
            "start": found[first].start(),
            "end": found[min(first + per_chunk, len(found)) - 1].end(),
        }
        for first in range(0, len(found), step)
        if first == 0 or first + overlap < len(found)
    ]


def markdown(text: str, level: int, max_size: int) -> list[dict]:
    pieces = []
    for section in markdown_sections(text, level):
        body = text[section["start"]:section["end"]]
        parts = [{"text": body.strip(), "start": 0, "end": len(body)}] if len(body) <= max_size else fixed(body, max_size, 100)
        for part in parts:
            pieces.append({
                "text": part["text"],
                "heading": section["heading"],
                "start": section["start"] + part["start"],
                "end": section["start"] + part["end"],
            })
    return pieces


def markdown_sections(text: str, level: int) -> list[dict]:
    headings = list(re.finditer(rf"^(#{{1,{level}}})\s+(.+)$", text, re.MULTILINE))
    sections, path = [], []
    if not headings or headings[0].start() > 0:
        sections.append({"heading": "", "start": 0, "end": headings[0].start() if headings else len(text)})
    for index, heading in enumerate(headings):
        depth = len(heading.group(1))
        path = path[:depth - 1] + [heading.group(2).strip()]
        end = headings[index + 1].start() if index + 1 < len(headings) else len(text)
        sections.append({"heading": " › ".join(path), "start": heading.start(), "end": end})
    return sections


def page(text: str) -> list[dict]:
    return [{"text": text.strip()}]


SPLITTERS = {"fixed": fixed, "paragraph": paragraph, "sentences": sentences, "markdown": markdown, "page": page}
