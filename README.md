<p align="center">
  <img src="brand/logo.svg" width="96" alt="Rumia">
</p>

<h1 align="center">Rumia</h1>

<p align="center"><b>RAG local para agentes, que se ve.</b><br>
Tus notas en un grafo y en un cubo 3D, y cada búsqueda de tu agente animada en vivo.</p>

> **English:** Rumia is a local RAG backend (Postgres + pgvector + Ollama) with an MCP server for agents like Claude, plus an Obsidian-style desktop app that shows your notes as a graph and as a 3D vector space, and animates every search your agent makes in real time. You can change the recall (top-K, max distance) and watch what changes. The UI is in Spanish for now.

![Nota con sus chunks, grafo local y vector 3D](docs/screenshots/nota.jpg)

## Qué es

Rumia guarda tus documentos, los corta en chunks, los pasa a vectores con un modelo local y le da a tu agente los pedazos más parecidos a lo que pregunta. No responde preguntas: eso lo hace el agente que se conecta (Claude Code u otro cliente MCP).

Está pensada para **entender cómo funciona un RAG de verdad**:

- **Ves la búsqueda.** Cada vez que el agente busca, la pregunta aparece como una estrella en el cubo y salen rayos hacia los chunks que volvieron, con su distancia.
- **Tocás el recall.** Cambiás cuántos chunks devuelve cada búsqueda (de 1 a 100) y una distancia máxima, y lo probás ahí mismo. Podés forzar ese número aunque el agente pida otro.
- **Todo local.** Postgres, Ollama y la app corren en tu máquina. Nada sale de tu computadora.

| | |
|---|---|
| ![Grafo y vector lado a lado](docs/screenshots/grafo-y-vector.jpg) | ![Claude buscando en vivo](docs/screenshots/en-vivo.jpg) |
| **Grafo y vector:** los `[[links]]` de tus notas, el parecido entre documentos y la nube 3D, lado a lado. | **En vivo:** lo que pide el agente por MCP. Acá pidió 3 chunks y el recall forzado le dio 8. |

![Ajustes de recall](docs/screenshots/ajustes-recall.jpg)

## Instalarlo

1. Bajá el instalador de tu sistema desde [Releases](https://github.com/crtobias/rumia/releases).
2. Abrilo. No hace falta Docker, Python ni la terminal: la base de datos, la API y el MCP vienen adentro.
3. La primera vez, Rumia mira tu compu y te ofrece bajar lo que falta (Ollama y el modelo `bge-m3`). Con **Usar sin modelos** funciona igual, buscando por palabras.

| Sistema | Archivo |
|---|---|
| Mac con chip Apple (M1, M2…) | `Rumia_x.y.z_aarch64.dmg` |
| Mac con Intel | `Rumia_x.y.z_x64.dmg` |
| Windows 10 / 11 | `Rumia_x.y.z_x64-setup.exe` (o el `.msi`) |
| Linux | `.AppImage`, `.deb` o `.rpm` |

La app no tiene firma paga, así que el sistema avisa la primera vez:

- **Mac:** Ajustes del Sistema › Privacidad y seguridad › **Abrir igualmente**.
- **Windows:** en el cartel azul de SmartScreen, tocá **Más información › Ejecutar de todas formas**.
- **Linux (AppImage):** `chmod +x Rumia*.AppImage` y abrilo.

### Tu carpeta

La primera vez, Rumia crea `Rumia` en tu carpeta personal. Es una carpeta común: podés abrirla con Obsidian o con cualquier editor. En **Conexión › Usar otra carpeta** la apuntás a una que ya tengas, por ejemplo tu vault de Obsidian. No copia nada: lee tus archivos donde están y solo agrega `RUMIA.md`, la guía para agentes.

- La verdad son los archivos; la base de datos es un índice que se arma solo.
- Los cambios hechos desde afuera aparecen en segundos.
- Lo que borrás desde Rumia va a `.trash`, adentro de la carpeta.
- No lee archivos ni carpetas ocultas (`.git`, `.env`), ni `node_modules`.

### Quién hace el trabajo

En **Conexión** elegís:

- **Mixto (recomendado):** tu compu busca por significado y tu agente describe las imágenes.
- **Todo con modelos locales:** tu compu hace las dos cosas.
- **Solo tu agente:** sin modelos. Se busca por palabras y por el grafo.

### Requisitos mínimos por función

| Función | RAM | Placa de video | Descarga |
|---|---|---|---|
| Notas, grafo de links, agenda, búsqueda por palabras y MCP | La que pida tu sistema | No hace falta | Nada |
| Búsqueda por significado y mapa 3D (`bge-m3`) | 4 GB | No hace falta | 1,2 GB, más Ollama si no lo tenés |
| Leer imágenes (`qwen2.5vl:3b`) | 8 GB | Apple Silicon o NVIDIA de 6 GB | 3,2 GB |
| Leer imágenes sin placa | 16 GB | No hace falta, pero va lento | 3,2 GB |
| Leer imágenes con el modelo grande (`qwen2.5vl:7b`) | 24 GB | Apple Silicon o NVIDIA de 6 GB | 6 GB |

Con 6 GB de RAM y sin placa, Rumia deja activar solo la búsqueda por significado. Para bajar modelos necesitás libre el doble de la descarga, más 2 GB. Ollama pesa cerca de 1,8 GB en Windows y Linux, y 200 MB en Mac. Las placas AMD e Intel todavía no se detectan: cuentan como sin placa.

### Cómo arranca

```mermaid
flowchart TD
  A[Abrís Rumia] --> B[La app prepara su motor]
  B --> C[Base de datos, API y MCP locales]
  C --> D[Ya podés escribir, importar y buscar por palabras]
  D --> E{¿Querés buscar por significado?}
  E -- No --> D
  E -- Sí --> F{¿Hay un Ollama que sirva?}
  F -- Sí --> H
  F -- No o viejo --> G[Lo baja en su carpeta, sin tocar el tuyo]
  G --> H{¿Está bge-m3?}
  H -- No --> I[Lo baja: 1,2 GB]
  H -- Sí --> J[Suma los vectores a tus notas]
  I --> J
  J --> K[Mapa 3D y búsqueda por significado]
```

El agente puede usar Rumia por MCP mientras la app está abierta. La base y los archivos quedan en la carpeta de datos de la app (en Mac, `~/Library/Application Support/io.github.crtobias.rumia`).

### Con Docker (servidores)

Para tenerla siempre prendida en un servidor: instalá Ollama, corré `ollama pull bge-m3` y después `docker compose up -d --build`. Para pasar esa biblioteca a la app, con la app cerrada y Docker prendido:

```bash
uv run --group desktop python packaging/import_from_docker.py --data-dir "$HOME/Library/Application Support/io.github.crtobias.rumia/library" --vault "$HOME/Rumia importada"
```

### Armar el instalador vos

Con Node 22+, [uv](https://docs.astral.sh/uv/) y [Rust](https://rustup.rs):

```bash
uv run --group desktop python packaging/build_server.py
cd desktop && npm install && npm run bundle
```

Queda en `desktop/src-tauri/target/release/bundle/`. Cada sistema se arma en su propia máquina (en Linux hacen falta además `libwebkit2gtk-4.1-dev`, `libappindicator3-dev`, `librsvg2-dev` y `patchelf`).

Los instaladores de Releases los arma GitHub Actions (`.github/workflows/release.yml`) en Mac, Windows y Linux cada vez que se sube un tag `v*`, o a mano desde la pestaña **Actions**. Quedan como borrador de release hasta que se publica.

Para desarrollar: `cd desktop && npm install && npm run tauri dev`. Sin Rust también anda en el navegador: `npm run dev` y abrí http://localhost:1420.

## Probarlo

1. Importá la carpeta `examples/notes` con el botón de carpeta del explorador. Son 12 notas que explican RAG (chunking, embeddings, top-K, reranking…), así que mientras probás, aprendés.

2. Conectá tu agente. Para Claude Code, en una terminal:

   ```bash
   claude mcp add -s user -t http rumia http://localhost:8001/mcp
   ```

   Reiniciá Claude Code y pedile *"buscá en rumia qué es el reranking"*. Mirá la pestaña **En vivo**. En **Conexión** están los comandos para Claude Code, Codex, Gemini CLI y otros, con botón de copiar. El repo también trae un `.mcp.json` si abrís Claude Code en esta carpeta.

Rumia no trae un agente propio: busca con embeddings locales (Ollama) y el que razona es tu agente. En **Ajustes › Modelos locales** ves qué modelo usa cada cosa y si está instalado.

¿Solo querés el navegador? La API sirve una interfaz web simple en http://localhost:8000 y la documentación de endpoints en http://localhost:8000/docs.

## Cambiar el recall

1. Abrí **Ajustes** (engranaje abajo a la izquierda, o el botón `recall · top N` de la barra de abajo).
2. **Chunks por búsqueda (top-K):** cuántos chunks vuelven. Por defecto 5.
3. **Descartar los que estén lejos:** corta por distancia coseno (0 = idéntico, 1 = nada que ver).
4. **Usar este top-K aunque el agente pida otro número:** fuerza el valor también en las búsquedas por MCP.
5. **Probar el recall:** escribí una pregunta y mirá en qué puesto aparece la nota que esperabas.

Se guarda en el servidor (`GET/PUT /settings/recall`), así que vale para la app y para el agente.

## Inicio, widgets y temas

La pantalla **Inicio** es un tablero de widgets: Hoy, Calendario, Diario, Pomodoro, Claude y Año (y Reloj, de ejemplo). Con **Agregar widget** sumás, con la × quitás y arrastrando el título reordenás. El botón de la flechita saca un widget a su propia ventana en el escritorio; el pin la deja siempre arriba.

- **Hoy y Calendario** usan la agenda de Rumia (`/agenda`). Claude la maneja por MCP con `agenda_list`, `agenda_add` y `agenda_update`, y lo que agenda aparece al instante.
- **Diario** escribe en `Diario/AAAA-MM-DD.md`: se indexa como cualquier nota, así Claude lo puede buscar.
- **Temas:** en Ajustes › Apariencia elegís Oscuro, Claro o Negro y el color de acento.

### Widgets nativos del sistema

También hay widgets de escritorio de verdad que muestran la agenda: un plasmoid para **KDE Plasma** (Linux) y un widget del **panel de Windows 11**. El de **macOS** (WidgetKit) está en camino. Cómo instalarlos: [`widgets/README.md`](widgets/README.md).

### Hacer tu propio widget

Creá un archivo en `desktop/src/widgets/plugins/` (mirá `reloj.ts`) y llamá a `registerWidget({ id, title, description, icon, window, mount })`. `mount(host, context)` recibe el elemento donde dibujar y devuelve una función de limpieza. Se carga solo al compilar.

## Organizar notas

Clic derecho en el explorador (o los dos dedos en el trackpad): **Nueva nota**, **Nueva carpeta**, **Renombrar**, **Mover a…** y **Borrar**. También podés arrastrar notas y carpetas a otra carpeta. La nota nueva se abre lista para escribir. Las carpetas vacías viven en la app hasta que les metés una nota.

En **Grafo y vector › Filtros › Fuerzas** ajustás el grafo como en Obsidian: fuerza al centro, repulsión, fuerza y distancia de los links. Vale también para el grafo local.

## Editar una nota

En una nota de markdown o texto, tocá **Editar**, cambiá lo que quieras y guardá con **Guardar y reindexar** (o ⌘S / Ctrl+S). Rumia borra los chunks viejos, vuelve a cortar la nota y calcula los embeddings de nuevo, así que cambia su lugar en el cubo y en las búsquedas. Lo que editás es el archivo de tu carpeta. El agente puede hacer lo mismo con `edit_file`.

## Medir si mejoró

`examples/eval.py` corre 10 preguntas sobre las notas de ejemplo y te da Hit@1, Hit@3, Hit@5 y MRR:

```bash
python3 examples/eval.py http://localhost:8000
```

Con `bge-m3` da Hit@1 6/10, Hit@3 9/10 y Hit@5 10/10: con top-3 se pierde una nota, con top-5 aparecen todas. Cambiá el modelo, el chunking o las notas y volvé a medir.

## Cómo funciona

1. `POST /documents` guarda el archivo en el storage (S3) y crea un **job** `pending`. Responde enseguida.
2. Un **worker** toma el job con `FOR UPDATE SKIP LOCKED`: con varios workers, cada uno agarra uno distinto.
3. El worker **parsea** (PDF o texto), **corta en chunks** (por títulos en markdown, por párrafos en PDF), pide los **embeddings** a Ollama y guarda cada chunk con su vector.
4. `GET /search` y la tool MCP `search` pasan la pregunta a vector y devuelven los chunks más cercanos según el recall elegido.
5. Cada búsqueda queda en `events` y la app la recibe al instante por SSE (`/events/stream`).

| Capa | Dónde |
|---|---|
| Rutas HTTP | `src/modules/*/http.py` |
| Reglas | `src/modules/*/service.py` |
| SQL | `src/modules/*/repo.py` |
| Cola de jobs y worker | `src/modules/ingest/` |
| Recall | `src/modules/settings/` |
| Grafo y proyección 3D (PCA) | `src/modules/map/` |
| MCP para agentes | `src/mcp_server.py` |
| Tablas | `db/schema.sql` |
| App de escritorio (Tauri + three.js + d3-force) | `desktop/` |

### Tools MCP

- **Buscar:** `search` (por significado), `graph` (links y parecidas), `grep` (texto exacto), `list_files`.
- **Leer y guardar:** `read_file` (también muestra imágenes), `write_file`, `edit_file`, `save_file`, `describe_image`, `move`, `delete`.
- **Agenda:** `agenda_list`, `agenda_add`, `agenda_update`.
- **Guía:** `guide`. El agente recibe la misma guía al conectarse: es el `RUMIA.md` de tu carpeta y la podés editar.

Las rutas son relativas a la carpeta. El servidor está en `http://localhost:8001/mcp`.

### Endpoints

- Agenda: `GET /agenda?start&end` · `POST /agenda` · `PATCH /agenda/{id}` · `DELETE /agenda/{id}`
- Documentos: `POST /documents` · `POST /documents/text` · `GET /documents/find?name=` · `GET /documents/{id}/raw` · `PUT /documents/{id}/text` · `PATCH /documents/{id}` (renombrar/mover) · `POST /folders/move` · `GET /documents` · `GET /documents/{id}/chunks` · `POST /documents/{id}/reprocess` · `POST /documents/reprocess` · `DELETE /documents/{id}`
- Búsqueda y recall: `GET /search?q=` · `GET /settings/recall` · `PUT /settings/recall` · `GET /settings/models`
- Mapa: `GET /map` · `GET /map/version` · `GET /documents/{id}/similar`
- Carpeta y guía: `GET /vault` · `PUT /vault` · `POST /vault/open` · `GET /guide`
- Eventos: `GET /events` · `GET /events/stream`

## Configuración

Todo tiene un valor por defecto. Para cambiarlo, exportá la variable antes de `docker compose up` o ponela en un `.env` al lado del `docker-compose.yml`.

| Variable | Por defecto | Para qué |
|---|---|---|
| `EMBED_MODEL` | `bge-m3` | Modelo de embeddings en Ollama |
| `EMBED_URL` | `http://host.docker.internal:11434/v1` | Cualquier API de embeddings estilo OpenAI |
| `EMBED_API_KEY` | vacío | Si tu servicio de embeddings pide clave |
| `API_PORT` · `MCP_PORT` | `8000` · `8001` | Puertos de la API y del MCP |
| `DB_PORT` | `5433` | Puerto de Postgres en tu máquina |
| `STORAGE_PORT` · `STORAGE_CONSOLE_PORT` | `9000` · `9001` | Storage S3 (RustFS) |

La columna de vectores es `vector(1024)`, el tamaño de `bge-m3`. Si usás un modelo con otro tamaño, cambiala en `db/schema.sql` y reprocesá todo con `POST /documents/reprocess`. Si cambiás el puerto de la API, cambiá también la URL en **Ajustes → Conexión** de la app.

## Qué falta

- Búsqueda híbrida (full-text + vectores) y reranking.
- Imágenes con el modelo local (`qwen2.5vl:3b`): todavía no está probado a fondo.
- Interfaz en inglés.

## Licencia

[MIT](LICENSE)
