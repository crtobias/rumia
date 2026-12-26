from pathlib import Path

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from src.modules.agenda import service as agenda_service
from src.modules.agenda.http import router as agenda
from src.modules.documents import service as documents_service
from src.modules.documents.http import router as documents
from src.modules.events import service as events_service
from src.modules.events.http import router as events
from src.modules.guide.http import router as guide
from src.modules.map.http import router as map_router
from src.modules.search.http import router as search
from src.modules.settings import service as settings_service
from src.modules.settings.http import router as settings
from src.modules.setup.http import router as setup
from src.modules.vault.http import router as vault
from src.platform.config import ALLOWED_ORIGINS


def ensure_tables():
    events_service.ensure_table()
    documents_service.ensure_columns()
    settings_service.ensure_table()
    agenda_service.ensure_table()


@asynccontextmanager
async def lifespan(_):
    ensure_tables()
    yield


app = FastAPI(title="rumia", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=ALLOWED_ORIGINS or ["*"], allow_methods=["*"], allow_headers=["*"])
app.include_router(documents)
app.include_router(search)
app.include_router(events)
app.include_router(map_router)
app.include_router(settings)
app.include_router(agenda)
app.include_router(setup)
app.include_router(vault)
app.include_router(guide)


@app.middleware("http")
async def reject_foreign_pages(request: Request, call_next):
    origin = request.headers.get("origin")
    own = f"{request.url.scheme}://{request.url.netloc}"
    if ALLOWED_ORIGINS and origin and origin != own and origin not in ALLOWED_ORIGINS:
        return JSONResponse({"detail": "Origen no permitido"}, 403)
    return await call_next(request)


app.mount("/", StaticFiles(directory=Path(__file__).parent / "web", html=True), name="web")
