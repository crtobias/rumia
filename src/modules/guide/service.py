from pathlib import Path

from src.platform import vault

NAME = "RUMIA.md"
TEMPLATE = Path(__file__).parent / NAME
POINTERS = {"AGENTS.md": f"Leé `{NAME}` antes de empezar.\n", "CLAUDE.md": f"@{NAME}\n", "GEMINI.md": f"@{NAME}\n"}


def place(folder: Path, for_every_agent: bool):
    guide = folder / NAME
    if not guide.exists():
        guide.write_text(TEMPLATE.read_text(encoding="utf-8"), encoding="utf-8")
    if for_every_agent:
        for name, text in POINTERS.items():
            if not (folder / name).exists():
                (folder / name).write_text(text, encoding="utf-8")


def read() -> str:
    personal = vault.root() / NAME if vault.is_active() else None
    try:
        return (personal or TEMPLATE).read_text(encoding="utf-8")
    except OSError:
        return TEMPLATE.read_text(encoding="utf-8")
