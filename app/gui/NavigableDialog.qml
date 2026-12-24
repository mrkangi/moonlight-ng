import QtQuick 2.9
import QtQuick.Controls 2.5

Dialog {
    modal: true
    anchors.centerIn: Overlay.overlay
    padding: 28

    background: Rectangle {
        radius: 24
        color: "#151820"
        border.width: 1
        border.color: "#1AFFFFFF"
    }

    Overlay.modal: Rectangle {
        color: "#A806070A"
    }

    onClosed: {
        stackView.forceActiveFocus()
    }
}
