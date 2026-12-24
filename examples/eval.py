import json, sys, urllib.parse, urllib.request

API = sys.argv[1]
CASES = [
    ("¿cuántos resultados conviene traer por búsqueda?", "Recall y top-K"),
    ("mi agente no encuentra un código de error exacto", "Búsqueda híbrida"),
    ("qué significa que la distancia sea 0,4", "Distancia coseno"),
    ("cómo conecto esto a Claude Code", "MCP"),
    ("por qué no indexar el documento entero", "Chunking"),
    ("pedí 50 resultados y volvieron menos", "HNSW"),
    ("cómo sé si cambiar de modelo mejoró algo", "Evaluar un RAG"),
    ("ordenar de nuevo los candidatos con un modelo más preciso", "Reranking"),
    ("dónde se guardan los vectores", "pgvector"),
    ("bajar el modelo para correr local", "Ollama"),
]


def search(query, limit):
    url = f"{API}/search?" + urllib.parse.urlencode({"q": query, "limit": limit})
    return json.load(urllib.request.urlopen(url))


def rank_of(hits, expected):
    names = [hit["document"].rsplit("/", 1)[-1].removesuffix(".md") for hit in hits]
    return names.index(expected) + 1 if expected in names else None


for k in (1, 3, 5):
    ranks = [rank_of(search(q, 20), exp) for q, exp in CASES]
    hits = sum(1 for r in ranks if r and r <= k)
    print(f"Hit@{k}: {hits}/{len(CASES)}")
ranks = [rank_of(search(q, 20), exp) for q, exp in CASES]
print("MRR:", round(sum(1 / r for r in ranks if r) / len(CASES), 2))
for (q, exp), r in zip(CASES, ranks):
    print(f"  #{r}  {exp:18} ← {q}")
