from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from src.modules.vault import service
from src.platform import vault

router = APIRouter()


class NewFolder(BaseModel):
    path: str


def require_vault():
    if not vault.is_active():
        raise HTTPException(409, "Este servidor guarda los archivos en su storage, no en una carpeta")


@router.get("/vault")
def get_vault():
    return service.describe()


@router.put("/vault")
def change_vault(body: NewFolder):
    require_vault()
    try:
        return service.change(body.path)
    except ValueError as error:
        raise HTTPException(422, str(error))


@router.post("/vault/open", status_code=204)
def open_vault():
    require_vault()
    service.open_in_system()
