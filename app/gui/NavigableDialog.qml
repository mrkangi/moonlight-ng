import QtQuick
import QtQuick.Controls
import QtQuick.Effects

Dialog {
    modal: true
    anchors.centerIn: Overlay.overlay
    padding: 28

    background: Item {
        Rectangle {
            id: dlgSurface
            anchors.fill: parent
            radius: 24
            color: "#151820"
            border.width: 1
            border.color: "#1FFFFFFF"
            visible: false
            layer.enabled: true
        }

        MultiEffect {
            anchors.fill: dlgSurface
            source: dlgSurface
            autoPaddingEnabled: true
            shadowEnabled: true
            shadowColor: "#CC000000"
            shadowBlur: 1.0
            shadowVerticalOffset: 16
            shadowHorizontalOffset: 0
            blurMax: 48
        }
    }

    Overlay.modal: Rectangle {
        color: "#A806070A"
    }

    onClosed: {
        stackView.forceActiveFocus()
    }
}
