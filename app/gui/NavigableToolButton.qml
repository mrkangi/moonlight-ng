import QtQuick 2.9
import QtQuick.Controls 2.2
import QtQuick.Layouts 1.3

ToolButton {
    id: btn
    property string iconSource

    activeFocusOnTab: true
    implicitWidth: 38
    implicitHeight: 38
    Layout.preferredWidth: 38
    Layout.preferredHeight: 38
    hoverEnabled: true

    icon.source: iconSource
    icon.width: 18
    icon.height: 18
    icon.color: (activeFocus || hovered) ? "#F5F6F8" : "#A0A8B8"

    background: Rectangle {
        radius: height / 2
        color: btn.down ? "#2B313E" : ((btn.hovered || btn.activeFocus) ? "#1F242F" : "transparent")
        border.width: btn.activeFocus ? 2 : 0
        border.color: "#FFFFFF"
    }

    function activate() {
        if (visible && enabled) {
            clicked()
        }
    }

    Keys.onReturnPressed: {
        activate()
    }

    Keys.onEnterPressed: {
        activate()
    }

    Keys.onRightPressed: {
        nextItemInFocusChain(true).forceActiveFocus(Qt.TabFocus)
    }

    Keys.onLeftPressed: {
        nextItemInFocusChain(false).forceActiveFocus(Qt.TabFocus)
    }
}
