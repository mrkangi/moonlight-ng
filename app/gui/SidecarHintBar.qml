import QtQuick 2.9
import QtQuick.Layouts 1.3

Item {
    id: hintBar
    property var leftHints: []  // [{ key: "A", label: "Enter" }, ...]
    property var rightHints: [] // [{ key: "Menu", label: "Settings", pill: true }, ...]

    implicitHeight: 40
    height: 40

    RowLayout {
        anchors.fill: parent
        anchors.leftMargin: 48
        anchors.rightMargin: 48
        spacing: 20

        Row {
            spacing: 18
            Repeater {
                model: hintBar.leftHints
                Row {
                    spacing: 7
                    Rectangle {
                        width: modelData.pill ? (keyText.implicitWidth + 14) : 20
                        height: 20
                        radius: modelData.pill ? 6 : 10
                        color: modelData.pill ? "transparent" : "#E8EAF0"
                        border.width: modelData.pill ? 1 : 0
                        border.color: "#38FFFFFF"
                        anchors.verticalCenter: parent.verticalCenter

                        Text {
                            id: keyText
                            anchors.centerIn: parent
                            text: modelData.key
                            color: modelData.pill ? "#B8C0CE" : "#0A0C10"
                            font.pixelSize: 10
                            font.weight: Font.Bold
                        }
                    }
                    Text {
                        text: modelData.label
                        color: "#768092"
                        font.pixelSize: 12
                        font.weight: Font.Medium
                        anchors.verticalCenter: parent.verticalCenter
                    }
                }
            }
        }

        Item { Layout.fillWidth: true }

        Row {
            spacing: 18
            Repeater {
                model: hintBar.rightHints
                Row {
                    spacing: 7
                    Rectangle {
                        width: modelData.pill ? (rKeyText.implicitWidth + 14) : 20
                        height: 20
                        radius: modelData.pill ? 6 : 10
                        color: modelData.pill ? "transparent" : "#E8EAF0"
                        border.width: modelData.pill ? 1 : 0
                        border.color: "#38FFFFFF"
                        anchors.verticalCenter: parent.verticalCenter

                        Text {
                            id: rKeyText
                            anchors.centerIn: parent
                            text: modelData.key
                            color: modelData.pill ? "#B8C0CE" : "#0A0C10"
                            font.pixelSize: 10
                            font.weight: Font.Bold
                        }
                    }
                    Text {
                        text: modelData.label
                        color: "#768092"
                        font.pixelSize: 12
                        font.weight: Font.Medium
                        anchors.verticalCenter: parent.verticalCenter
                    }
                }
            }
        }
    }
}
