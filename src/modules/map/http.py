from fastapi import APIRouter

from src.modules.map import service

router = APIRouter()


@router.get("/map")
def get_map():
    return service.build_map()


@router.get("/map/version")
def get_version():
    return service.version()


@router.get("/documents/{document_id}/similar")
def similar(document_id: int, limit: int = 6):
    return service.similar(document_id, limit)
