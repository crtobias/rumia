from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from src.modules.setup import service

router = APIRouter()


class NewChoice(BaseModel):
    semantic: bool
    vision: bool = False


@router.get("/setup")
def get_status():
    return service.status()


@router.put("/setup")
def choose(body: NewChoice):
    if service.ollama is None:
        raise HTTPException(409, "Este servidor se configura con variables de entorno")
    return service.choose(body.semantic, body.vision)
