from fastapi import APIRouter

from src.modules.guide import service

router = APIRouter()


@router.get("/guide")
def get_guide():
    return {"name": service.NAME, "text": service.read()}
