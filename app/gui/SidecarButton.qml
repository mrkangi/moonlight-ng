import QtQuick
import QtQuick.Controls
import QtQuick.Effects

AbstractButton {
    id: control

    property string variant: "glass" // "solid" | "glass" | "danger" | "dangerText"
    property int pillHeight: 46
    property int horizontalPaddingValue: 26
    property bool highlighted: false
    property bool showFocusRing: activeFocus || highlighted

    implicitHeight: pillHeight
    implicitWidth: Math.max(88, labelItem.implicitWidth + horizontalPaddingValue * 2)
    focusPolicy: Qt.TabFocus
    activeFocusOnTab: true
    hoverEnabled: true

    property color bgColor: {
        if (variant === "solid") return "#F5F6F8"
        if (variant === "danger") return "#F43F5E"
        if (variant === "dangerText") return "transparent"
        return (hovered || down) ? "#242833" : "#1A1E27"
    }

    property color fgColor: {
        if (variant === "solid") return "#0B0D12"
        if (variant === "danger") return "#FFFFFF"
        if (variant === "dangerText") return "#FB7185"
        return "#F5F6F8"
    }

    scale: down ? 0.96 : (showFocusRing ? 1.03 : 1.0)
    Behavior on scale {
        NumberAnimation { duration: 140; easing.type: Easing.OutCubic }
    }

    background: Item {
        // Subtle GPU elevation shadow for focused solid primary CTA
        Rectangle {
            id: solidShadowSrc
            anchors.fill: parent
            radius: control.pillHeight / 2
            color: "#000000"
            visible: false
            layer.enabled: control.enabled && !control.down && control.variant === "solid" && control.showFocusRing
        }

        MultiEffect {
            anchors.fill: solidShadowSrc
            source: solidShadowSrc
            autoPaddingEnabled: true
            shadowEnabled: true
            shadowColor: "#99000000"
            shadowBlur: 0.85
            shadowVerticalOffset: 10
            shadowHorizontalOffset: 0
            blurMax: 28
            visible: control.enabled && !control.down && control.variant === "solid" && control.showFocusRing
        }

        // Separated PS5 / tvOS white focus ring (2px gap + 2px crisp white border)
        Rectangle {
            anchors.fill: parent
            anchors.margins: -4
            radius: (control.pillHeight + 8) / 2
            color: "transparent"
            border.width: 2
            border.color: "#FFFFFF"
            visible: control.showFocusRing
        }

        Rectangle {
            anchors.fill: parent
            radius: control.pillHeight / 2
            color: control.bgColor
            opacity: control.enabled ? (control.down ? 0.88 : 1.0) : 0.42
            border.width: control.variant === "glass" ? 1 : 0
            border.color: "#18FFFFFF"
            Behavior on color {
                ColorAnimation { duration: 140 }
            }
        }
    }

    contentItem: Text {
        id: labelItem
        text: control.text
        font.pixelSize: 15
        font.weight: Font.DemiBold
        color: control.fgColor
        horizontalAlignment: Text.AlignHCenter
        verticalAlignment: Text.AlignVCenter
        opacity: control.enabled ? 1.0 : 0.5
    }

    Keys.onReturnPressed: {
        if (enabled && visible) clicked()
    }
    Keys.onEnterPressed: {
        if (enabled && visible) clicked()
    }
}
