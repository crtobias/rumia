import QtQuick
import QtQuick.Controls
import QtQuick.Layouts

Item {
    id: view

    property string apiUrl: "http://localhost:8000"
    property var items: []
    property bool connected: true
    property string today: isoDay(new Date())
    readonly property int pending: items.filter(item => !item.done).length
    readonly property string summary: !connected ? "Sin conexión con Rumia" : pending === 0 ? "Todo hecho" : pending + (pending === 1 ? " pendiente" : " pendientes")
    readonly property var timePrefix: /^([01]?\d|2[0-3])[:.]([0-5]\d)\s+(.+)$/

    SystemPalette { id: colors; colorGroup: SystemPalette.Active }

    function pad(value) {
        return value < 10 ? "0" + value : "" + value
    }

    function isoDay(date) {
        return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate())
    }

    function longDate(date) {
        const text = date.toLocaleDateString(Qt.locale(), "dddd d MMMM")
        return text.charAt(0).toUpperCase() + text.slice(1)
    }

    function request(method, path, body, done) {
        const xhr = new XMLHttpRequest()
        xhr.onreadystatechange = function () {
            if (xhr.readyState === XMLHttpRequest.DONE) done(xhr.status, xhr.responseText)
        }
        xhr.open(method, apiUrl.replace(/\/$/, "") + path)
        if (body) xhr.setRequestHeader("Content-Type", "application/json")
        xhr.send(body ? JSON.stringify(body) : null)
    }

    function load() {
        today = isoDay(new Date())
        request("GET", "/agenda?start=" + today + "&end=" + today, null, function (status, text) {
            connected = status === 200
            if (connected) items = JSON.parse(text)
        })
    }

    function toggle(item) {
        request("PATCH", "/agenda/" + item.id, { done: !item.done }, load)
    }

    function remove(item) {
        request("DELETE", "/agenda/" + item.id, null, load)
    }

    function parseEntry(text) {
        const match = text.trim().match(timePrefix)
        if (!match) return { title: text.trim(), time: null, day: today }
        return { title: match[3], time: pad(Number(match[1])) + ":" + match[2], day: today }
    }

    function add(text) {
        const entry = parseEntry(text)
        if (!entry.title) return
        request("POST", "/agenda", entry, function (status) {
            if (status === 201) {
                input.text = ""
                load()
            }
        })
    }

    Timer {
        interval: 30000
        running: true
        repeat: true
        triggeredOnStart: true
        onTriggered: view.load()
    }

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 12
        spacing: 8

        RowLayout {
            Layout.fillWidth: true
            Label { text: "Hoy"; font.bold: true; font.pixelSize: 17; color: colors.windowText }
            Item { Layout.fillWidth: true }
            Label { text: view.summary; color: colors.windowText; opacity: 0.65 }
        }

        Label {
            text: view.longDate(new Date())
            color: colors.windowText
            opacity: 0.65
            Layout.fillWidth: true
            elide: Text.ElideRight
        }

        ListView {
            id: list
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            spacing: 2
            model: view.items

            delegate: RowLayout {
                required property var modelData
                width: ListView.view.width
                spacing: 6

                CheckBox {
                    checked: modelData.done
                    onToggled: view.toggle(modelData)
                    Accessible.name: modelData.title
                }
                Label {
                    visible: !!modelData.time
                    text: modelData.time || ""
                    font.family: "monospace"
                    color: colors.highlight
                }
                Label {
                    Layout.fillWidth: true
                    text: modelData.title
                    elide: Text.ElideRight
                    font.strikeout: modelData.done
                    color: colors.windowText
                    opacity: modelData.done ? 0.5 : 1
                }
                Label {
                    visible: modelData.created_by === "claude"
                    text: "Claude"
                    font.pixelSize: 10
                    color: "#e0623f"
                }
                ToolButton {
                    text: "×"
                    onClicked: view.remove(modelData)
                    Accessible.name: "Borrar " + modelData.title
                }
            }

            Label {
                anchors.centerIn: parent
                width: parent.width - 24
                visible: list.count === 0
                horizontalAlignment: Text.AlignHCenter
                wrapMode: Text.WordWrap
                color: colors.windowText
                opacity: 0.6
                text: view.connected ? "Nada para hoy. Escribí abajo o pedíselo a Claude." : "No encuentro Rumia en " + view.apiUrl + ". ¿Está corriendo?"
            }
        }

        TextField {
            id: input
            Layout.fillWidth: true
            placeholderText: "Agregar… (18:00 Llamar a Martín)"
            onAccepted: view.add(text)
        }
    }
}
