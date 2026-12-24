from dataclasses import asdict, dataclass

from src.modules.settings import repo
from src.platform.db import connect

RECALL_KEY = "recall"
MAX_TOP_K = 100


@dataclass
class Recall:
    top_k: int = 5
    max_distance: float | None = None
    override_agent: bool = False

    def limit_for(self, requested: int | None) -> int:
        chosen = self.top_k if requested is None or self.override_agent else requested
        return max(1, min(MAX_TOP_K, chosen))

    def keep(self, distance: float) -> bool:
        return self.max_distance is None or distance <= self.max_distance


def ensure_table():
    with connect() as conn:
        repo.ensure_table(conn)


def clean(values: dict) -> Recall:
    distance = values.get("max_distance")
    return Recall(
        top_k=max(1, min(MAX_TOP_K, int(values.get("top_k", Recall.top_k)))),
        max_distance=None if distance in (None, "") else max(0.0, min(2.0, float(distance))),
        override_agent=bool(values.get("override_agent", False)),
    )


def recall() -> Recall:
    with connect() as conn:
        stored = repo.read(conn, RECALL_KEY)
    return clean(stored) if stored else Recall()


def save_recall(values: dict) -> dict:
    updated = clean({**asdict(recall()), **values})
    with connect() as conn:
        repo.write(conn, RECALL_KEY, asdict(updated))
    return asdict(updated)
