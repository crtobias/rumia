from dataclasses import asdict

from fastapi import APIRouter, HTTPException

from src.modules.settings import service
from src.modules.settings.models import models

router = APIRouter()


@router.get("/settings/recall")
def get_recall():
    return {**asdict(service.recall()), "max_top_k": service.MAX_TOP_K}


@router.put("/settings/recall")
def put_recall(values: dict):
    try:
        return {**service.save_recall(values), "max_top_k": service.MAX_TOP_K}
    except (TypeError, ValueError) as error:
        raise HTTPException(422, str(error))


@router.get("/settings/models")
def get_models():
    return models()
