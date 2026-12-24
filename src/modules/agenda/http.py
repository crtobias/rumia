from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from src.modules.agenda import service

router = APIRouter()


class NewItem(BaseModel):
    title: str
    day: str | None = None
    time: str | None = None


def checked(action):
    try:
        return action()
    except ValueError as error:
        raise HTTPException(422, str(error))


@router.get("/agenda")
def list_items(start: str | None = None, end: str | None = None):
    return checked(lambda: service.items(start, end))


@router.post("/agenda", status_code=201)
def add_item(item: NewItem):
    return checked(lambda: service.add(item.title, item.day, item.time, "app"))


@router.patch("/agenda/{item_id}")
def change_item(item_id: int, values: dict):
    updated = checked(lambda: service.change(item_id, values))
    if not updated:
        raise HTTPException(404, "No existe")
    return updated


@router.delete("/agenda/{item_id}", status_code=204)
def delete_item(item_id: int):
    if not service.remove(item_id):
        raise HTTPException(404, "No existe")
