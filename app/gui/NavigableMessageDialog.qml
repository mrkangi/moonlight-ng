import QtQuick 2.9
import QtQuick.Controls 2.2
import QtQuick.Layouts 1.2

NavigableDialog {
    id: dialog

    property alias text: dialogLabel.dialogText
    property alias showSpinner: dialogSpinner.visible
    property alias imageSrc: dialogImage.source

    property string helpText
    property string helpUrl: "https://github.com/moonlight-stream/moonlight-docs/wiki/Troubleshooting"
    property string helpTextSeparator: " "

    onOpened: {
        if (dialogButtonBox.count > 0) {
            dialogButtonBox.itemAt(dialogButtonBox.count - 1).forceActiveFocus(Qt.TabFocus)
        }
    }

    RowLayout {
        spacing: 16

        BusyIndicator {
            id: dialogSpinner
            visible: false
            running: visible
            Layout.preferredWidth: 36
            Layout.preferredHeight: 36
        }

        Image {
            id: dialogImage
            source: (standardButtons & Dialog.Yes) ?
                        "qrc:/res/baseline-help_outline-24px.svg" :
                        "qrc:/res/baseline-error_outline-24px.svg"
            sourceSize.width: 36
            sourceSize.height: 36
            width: 36
            height: 36
            opacity: 0.85
            visible: !showSpinner
        }

        Label {
            property string dialogText

            id: dialogLabel
            text: dialogText + ((helpText && (standardButtons & Dialog.Help)) ? (helpTextSeparator + helpText) : "")
            wrapMode: Text.Wrap
            elide: Label.ElideRight
            color: "#D8DDE8"
            font.pixelSize: 14.5
            lineHeight: 1.35

            Layout.maximumWidth: 420
            Layout.maximumHeight: 380
        }
    }

    footer: DialogButtonBox {
        id: dialogButtonBox
        standardButtons: dialog.standardButtons
        padding: 20
        topPadding: 8
        spacing: 10
        background: Item {}

        delegate: Button {
            id: dlgBtn
            implicitHeight: 40
            implicitWidth: Math.max(88, dlgBtnLabel.implicitWidth + 36)
            font.pixelSize: 13.5
            font.weight: Font.DemiBold
            hoverEnabled: true

            background: Item {
                Rectangle {
                    anchors.fill: parent
                    anchors.margins: -3
                    radius: 23
                    color: "transparent"
                    border.width: 2
                    border.color: "#FFFFFF"
                    visible: dlgBtn.activeFocus
                }
                Rectangle {
                    anchors.fill: parent
                    radius: 20
                    color: dlgBtn.activeFocus ? "#F5F6F8" : (dlgBtn.hovered ? "#252A36" : "#1C202A")
                    border.width: 1
                    border.color: "#16FFFFFF"
                }
            }

            contentItem: Text {
                id: dlgBtnLabel
                text: dlgBtn.text
                font: dlgBtn.font
                color: dlgBtn.activeFocus ? "#0B0D12" : "#F5F6F8"
                horizontalAlignment: Text.AlignHCenter
                verticalAlignment: Text.AlignVCenter
            }

            Keys.onReturnPressed: clicked()
            Keys.onEnterPressed: clicked()
            Keys.onRightPressed: nextItemInFocusChain(true).forceActiveFocus(Qt.TabFocus)
            Keys.onLeftPressed: nextItemInFocusChain(false).forceActiveFocus(Qt.TabFocus)
        }

        onHelpRequested: {
            Qt.openUrlExternally(helpUrl)
            close()
        }
    }
}
