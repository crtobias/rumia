import json
from urllib.parse import quote

from fastapi import APIRouter, Form, HTTPException, Response, UploadFile
from pydantic import BaseModel

from src.modules.documents import service
from src.modules.ingest.chunker import STRATEGIES

router = APIRouter()


class TextDocument(BaseModel):
    name: str
    text: str
    chunking: dict | None = None


class EditedText(BaseModel):
    text: str


class NewName(BaseModel):
    name: str


class FolderMove(BaseModel):
    source: str
    target: str


class Reprocess(BaseModel):
    chunking: dict | None = None


def parse_chunking(raw: str | None) -> dict | None:
    if not raw:
        return None
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        raise HTTPException(422, "chunking tiene que ser JSON")


def checked(action):
    try:
        return action()
    except ValueError as error:
        raise HTTPException(422, str(error))


@router.get("/chunking/strategies")
def strategies():
    return STRATEGIES


@router.post("/chunking/preview")
async def preview(file: UploadFile, chunking: str | None = Form(None)):
    content = await file.read()
    return checked(lambda: service.preview(file.filename, content, file.content_type, parse_chunking(chunking)))


@router.post("/documents", status_code=202)
async def upload(file: UploadFile, chunking: str | None = Form(None), path: str | None = Form(None)):
    content = await file.read()
    return checked(lambda: service.upload(path or file.filename, content, file.content_type, parse_chunking(chunking)))


@router.post("/documents/text", status_code=202)
def upload_text(body: TextDocument):
    return checked(lambda: service.upload(body.name, body.text.encode(), None, body.chunking))


@router.get("/documents/{document_id}/raw")
def raw_text(document_id: int):
    return checked(lambda: service.raw_text(document_id)) or not_found()


@router.put("/documents/{document_id}/text", status_code=202)
def update_text(document_id: int, body: EditedText):
    return checked(lambda: service.update_text(document_id, body.text)) or not_found()


@router.patch("/documents/{document_id}")
def rename(document_id: int, body: NewName):
    return checked(lambda: service.rename(document_id, body.name)) or not_found()


@router.post("/folders/move")
def move_folder(body: FolderMove):
    return checked(lambda: service.move_folder(body.source, body.target))


@router.post("/documents/reprocess", status_code=202)
def reprocess_all():
    return {"queued": service.reprocess_all()}


@router.post("/documents/{document_id}/reprocess", status_code=202)
def reprocess(document_id: int, body: Reprocess | None = None):
    return checked(lambda: service.reprocess(document_id, body.chunking if body else None)) or not_found()


@router.delete("/documents/{document_id}", status_code=204)
def delete(document_id: int):
    if not service.delete(document_id):
        not_found()


@router.get("/documents")
def list_documents():
    return service.list_documents()


@router.get("/documents/find")
def find_document(name: str):
    return service.find_by_name(name) or not_found()


@router.get("/documents/{document_id}")
def get_document(document_id: int):
    return service.get_document(document_id) or not_found()


@router.get("/documents/{document_id}/file")
def download(document_id: int):
    found = service.read_file(document_id) or not_found()
    disposition = f"inline; filename*=UTF-8''{quote(found['name'])}"
    return Response(found["file"], media_type=found["mime"], headers={"Content-Disposition": disposition})


@router.get("/documents/{document_id}/text")
def read_text(document_id: int, max_chars: int = 20000):
    return service.read_text(document_id, max_chars) or not_found()


@router.get("/documents/{document_id}/preview")
def preview_document(document_id: int, chunking: str | None = None):
    return checked(lambda: service.preview_document(document_id, parse_chunking(chunking))) or not_found()


@router.get("/documents/{document_id}/chunks")
def list_chunks(document_id: int):
    return service.list_chunks(document_id)


@router.get("/jobs")
def list_jobs():
    return service.list_jobs()


def not_found():
    raise HTTPException(404, "Documento no encontrado")
