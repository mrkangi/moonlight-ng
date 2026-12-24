import QtQuick 2.9
import QtQuick.Controls 2.2

Menu {
    property var initiator

    padding: 8

    background: Rectangle {
        implicitWidth: 232
        radius: 18
        color: "#181B23"
        border.width: 1
        border.color: "#1CFFFFFF"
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
