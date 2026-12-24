#!/usr/bin/env sh
set -e
package="$(dirname "$0")/kde/io.github.crtobias.rumia.hoy"
kpackagetool6 --type Plasma/Applet --upgrade "$package" 2>/dev/null || kpackagetool6 --type Plasma/Applet --install "$package"
echo "Listo. Clic derecho en el escritorio o el panel → Agregar widgets → Rumia · Hoy"
