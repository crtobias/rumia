# Widgets nativos de Rumia

Widgets de escritorio del sistema que muestran la agenda de Rumia (las mismas tareas que ves en Inicio › Hoy y que Claude maneja por MCP). Hablan con la API local (`http://localhost:8000`), así que Rumia tiene que estar corriendo.

| Sistema | Tecnología | Carpeta |
|---|---|---|
| Linux (KDE Plasma 6) | Plasmoid en QML | `linux/` |
| Windows 11 | Panel de widgets: Windows App SDK + Adaptive Cards (C#) | `windows/` |
| macOS | WidgetKit en Swift | pendiente |
| Otros (GNOME, Windows 10) | Ventana flotante de la app: botón “Sacar al escritorio” en cada widget de Inicio | `desktop/src/widgets/` |

## Linux (KDE Plasma 6)

1. Ejecutá `./widgets/linux/install-kde.sh`.
2. Clic derecho en el escritorio o en el panel → **Agregar widgets** → **Rumia · Hoy**.
3. Si tu API no está en `localhost:8000`, cambiala en la configuración del widget.

Lo de adentro está en `AgendaView.qml` y solo usa QtQuick, así que se puede probar sin Plasma:

```
QT_QUICK_CONTROLS_STYLE=Fusion uvx --from pyside6 pyside6-qml widgets/linux/kde/io.github.crtobias.rumia.hoy/contents/ui/AgendaView.qml
```

## Windows 11

Requisitos: Windows 11, Visual Studio 2022 con “Desarrollo de aplicaciones de Windows” y modo desarrollador activado.

1. Abrí `widgets/windows/RumiaWidgets/RumiaWidgets.csproj` en Visual Studio.
2. Elegí la plataforma `x64` (o `ARM64`) y hacé **Deploy**: instala el paquete MSIX.
3. Abrí el panel de widgets (`Win + W`) → **+** → **Rumia · Hoy**.

Tocar una tarea la marca como hecha (o la desmarca). El campo de abajo agrega una tarea; si empieza con hora (`18:00 Llamar a Martín`) queda con esa hora. Para otra URL de API, definí la variable de entorno `RUMIA_API`.

Los tests de la lógica corren en cualquier sistema:

```
cd widgets/windows/RumiaWidgets.Tests && dotnet test
RUMIA_API=http://localhost:8000 dotnet test
```

## Hacer otro widget nativo

Los dos widgets leen `GET /agenda?start=AAAA-MM-DD&end=AAAA-MM-DD`, marcan con `PATCH /agenda/{id}` y agregan con `POST /agenda`. Para un widget nuevo copiá la carpeta del sistema, cambiá el id y la vista (QML en KDE, la plantilla `Templates/*.json` y `CardData` en Windows).
