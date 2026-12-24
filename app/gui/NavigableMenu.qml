import QtQuick
import QtQuick.Controls
import QtQuick.Effects

Menu {
    property var initiator

    padding: 8

    background: Item {
        implicitWidth: 232

        Rectangle {
            id: menuSurface
            anchors.fill: parent
            radius: 18
            color: "#181B23"
            border.width: 1
            border.color: "#22FFFFFF"
            visible: false
            layer.enabled: true
        }

        MultiEffect {
            anchors.fill: menuSurface
            source: menuSurface
            autoPaddingEnabled: true
            shadowEnabled: true
            shadowColor: "#CC000000"
            shadowBlur: 1.0
            shadowVerticalOffset: 12
            shadowHorizontalOffset: 0
            blurMax: 40
        }
    }

    onOpened: {
        if (initiator && initiator.focus) {
            for (var i = 0; i < count; i++) {
                var item = itemAt(i)
                if (item.visible && item.enabled) {
                    item.forceActiveFocus(Qt.TabFocusReason)
                    break
                }
            }
        }
    }
}
