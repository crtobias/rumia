import asyncio
import json

from fastapi import APIRouter, Request
from fastapi.encoders import jsonable_encoder
from fastapi.responses import StreamingResponse

from src.modules.events import service

router = APIRouter()
POLL_SECONDS = 0.4


@router.get("/events")
def list_events(after: int = 0, limit: int = 50):
    return service.after(after, limit) if after else service.latest(limit)


@router.get("/events/stream")
async def stream(request: Request, after: int = 0):
    async def publish():
        last = after
        while not await request.is_disconnected():
            for event in await asyncio.to_thread(service.after, last):
                last = event["id"]
                yield f"data: {json.dumps(jsonable_encoder(event))}\n\n"
            await asyncio.sleep(POLL_SECONDS)
    return StreamingResponse(publish(), media_type="text/event-stream", headers={"Cache-Control": "no-cache"})
