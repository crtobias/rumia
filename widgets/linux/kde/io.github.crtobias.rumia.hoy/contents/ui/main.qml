import QtQuick
import QtQuick.Layouts
import org.kde.plasma.plasmoid

PlasmoidItem {
    id: root

    preferredRepresentation: fullRepresentation
    toolTipMainText: "Rumia · Hoy"

    fullRepresentation: AgendaView {
        id: agenda
        apiUrl: Plasmoid.configuration.apiUrl
        Layout.minimumWidth: 260
        Layout.minimumHeight: 220
        Layout.preferredWidth: 340
        Layout.preferredHeight: 380
    }
}
