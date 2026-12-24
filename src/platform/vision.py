import base64

import httpx

from src.platform.config import EMBED_API_KEY, VISION_MODEL, VISION_URL

PROMPT = (
    "Describí esta imagen en español para que se pueda encontrar con una búsqueda. "
    "Si tiene texto, copialo. Si es un diagrama, grafo o gráfico, explicá sus nodos, flechas, ejes y datos. "
    "Sé concreto, sin introducciones."
)


def describe(image: bytes, mime: str) -> str:
    data_url = f"data:{mime};base64,{base64.b64encode(image).decode()}"
    response = httpx.post(
        f"{VISION_URL}/chat/completions",
        json={
            "model": VISION_MODEL,
            "messages": [{"role": "user", "content": [
                {"type": "text", "text": PROMPT},
                {"type": "image_url", "image_url": {"url": data_url}},
            ]}],
        },
        headers={"Authorization": f"Bearer {EMBED_API_KEY}"} if EMBED_API_KEY else {},
        timeout=600,
    )
    response.raise_for_status()
    return response.json()["choices"][0]["message"]["content"].strip()
