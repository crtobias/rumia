from fastapi import APIRouter

from src.modules.search import service

router = APIRouter()


@router.get("/search")
def search(q: str, limit: int | None = None):
    return service.traced_search("app", "search", q, limit)
