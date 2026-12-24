import QtQuick 2.9
import QtQuick.Controls 2.2

MenuItem {
    id: control
    enabled: visible
    implicitHeight: visible ? 44 : 0
    height: visible ? 44 : 0
    focusPolicy: visible ? Qt.TabFocus : Qt.NoFocus
    leftPadding: 16
    rightPadding: 16
    hoverEnabled: true

    background: Rectangle {
        radius: 11
        color: (control.highlighted || control.activeFocus || control.hovered) ? "#F5F6F8" : "transparent"
    }

    contentItem: Text {
        text: control.text
        font.pixelSize: 14
        font.weight: (control.highlighted || control.activeFocus || control.hovered) ? Font.DemiBold : Font.Medium
        color: (control.highlighted || control.activeFocus || control.hovered) ? "#0B0D12" : "#F5F6F8"
        verticalAlignment: Text.AlignVCenter
        elide: Text.ElideRight
    }

    onTriggered: {
        menu.close()
    }

    Keys.onReturnPressed: triggered()
    Keys.onEnterPressed: triggered()
    Keys.onEscapePressed: menu.close()
}
