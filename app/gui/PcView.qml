import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import QtQuick.Effects

import ComputerModel 1.0
import ComputerManager 1.0
import StreamingPreferences 1.0
import SystemProperties 1.0
import SdlGamepadKeyNavigation 1.0

Item {
    id: pcView
    objectName: qsTr("Computers")
    focus: true
    activeFocusOnTab: true

    property ComputerModel computerModel: createModel()
    property alias pcGrid: hostRail

    // Selected host metadata for lower-left PS5-style hero readout
    property int selectedIndex: hostRail.currentIndex
    property bool hasSelection: hostRail.count > 0 && hostRail.currentIndex >= 0 && hostRail.currentItem !== null

    function createModel() {
        var model = Qt.createQmlObject('import ComputerModel 1.0; ComputerModel {}', pcView, '')
        model.initialize(ComputerManager)
        model.pairingCompleted.connect(pairingComplete)
        model.connectionTestCompleted.connect(testConnectionDialog.connectionTestComplete)
        return model
    }

    Component.onCompleted: {
        hostRail.currentIndex = -1
    }

    StackView.onActivated: {
        ComputerManager.computerAddCompleted.connect(addComplete)
        if (hostRail.count > 0 && hostRail.currentIndex === -1) {
            hostRail.currentIndex = 0
        }
        hostRail.forceActiveFocus(Qt.TabFocus)
    }

    StackView.onDeactivating: {
        ComputerManager.computerAddCompleted.disconnect(addComplete)
    }

    onActiveFocusChanged: {
        if (activeFocus) {
            hostRail.forceActiveFocus(Qt.TabFocus)
        }
    }

    function pairingComplete(error) {
        if (!pairDialog.pairingInProgress) {
            return
        }
        pairDialog.close()
        if (error !== undefined) {
            errorDialog.text = error
            errorDialog.helpText = ""
            errorDialog.open()
        }
    }

    function addComplete(success, detectedPortBlocking) {
        if (!success) {
            errorDialog.text = qsTr("Unable to connect to the specified PC.")
            if (detectedPortBlocking) {
                errorDialog.text += "\n\n" + qsTr("This PC's Internet connection is blocking Moonlight. Streaming over the Internet may not work while connected to this network.")
                errorDialog.helpText = ""
            } else {
                errorDialog.helpText = qsTr("Click the Help button for possible solutions.")
            }
            errorDialog.open()
        }
    }

    // Soft ambient status glow inspired by PS5 atmospheric lighting
    Rectangle {
        id: ambientGlowSrc
        width: 620
        height: 360
        radius: 180
        x: 340
        y: -110
        z: -5
        visible: false
        layer.enabled: true
        color: {
            if (!hostRail.currentItem || hostRail.currentItem.hostUnknown) return "#334155"
            if (!hostRail.currentItem.hostOnline) return "#334155"
            return hostRail.currentItem.hostPaired ? "#254E6B" : "#5A4424"
        }
        Behavior on color {
            ColorAnimation { duration: 400 }
        }
    }

    MultiEffect {
        anchors.fill: ambientGlowSrc
        z: -4
        source: ambientGlowSrc
        blurEnabled: true
        blur: 1.0
        blurMax: 64
        blurMultiplier: 1.5
        opacity: 0.28
        autoPaddingEnabled: true
        visible: hostRail.count > 0
    }

    // Whisper-subtle oversized monitor watermark (PS5 atmospheric depth)
    Image {
        anchors.right: parent.right
        anchors.bottom: parent.bottom
        anchors.rightMargin: 86
        anchors.bottomMargin: 52
        source: "qrc:/res/desktop_windows-48px.svg"
        sourceSize.width: 240
        sourceSize.height: 240
        width: 240
        height: 240
        opacity: 0.035
        visible: hostRail.count > 0
    }

    // Empty / Scanning state
    Column {
        anchors.centerIn: parent
        spacing: 16
        visible: hostRail.count === 0

        BusyIndicator {
            id: searchSpinner
            anchors.horizontalCenter: parent.horizontalCenter
            visible: StreamingPreferences.enableMdns
            running: visible
        }

        Text {
            width: Math.min(pcView.width - 120, 620)
            horizontalAlignment: Text.AlignHCenter
            wrapMode: Text.Wrap
            color: "#9AA2B2"
            font.pixelSize: 18
            font.weight: Font.Medium
            text: StreamingPreferences.enableMdns
                  ? qsTr("Searching for compatible hosts on your local network...")
                  : qsTr("Automatic PC discovery is disabled. Add your PC manually.")
        }

        SidecarButton {
            anchors.horizontalCenter: parent.horizontalCenter
            text: qsTr("Add PC manually")
            variant: "solid"
            onClicked: addPcDialog.open()
        }
    }

    // Upper Horizontal Host Tile Rail (PS5 × Apple tvOS)
    ListView {
        id: hostRail
        anchors.top: parent.top
        anchors.topMargin: 30
        anchors.left: parent.left
        anchors.leftMargin: 44
        anchors.right: parent.right
        anchors.rightMargin: 44
        height: 204
        orientation: ListView.Horizontal
        spacing: 22
        clip: false
        focus: true
        activeFocusOnTab: true
        boundsBehavior: Flickable.StopAtBounds
        cacheBuffer: 400
        model: computerModel

        onCountChanged: {
            if (count > 0 && currentIndex === -1) {
                currentIndex = 0
            } else if (currentIndex >= count) {
                currentIndex = count - 1
            }
        }

        Keys.onUpPressed: {
            if (addPcButton.visible && addPcButton.enabled) {
                addPcButton.forceActiveFocus(Qt.TabFocus)
            } else {
                settingsButton.forceActiveFocus(Qt.TabFocus)
            }
        }
        Keys.onDownPressed: {
            if (primaryHostBtn.visible && primaryHostBtn.enabled) {
                primaryHostBtn.forceActiveFocus(Qt.TabFocus)
            }
        }

        delegate: Item {
            id: hostDelegate
            width: 152
            height: 196

            property bool isFocused: hostRail.currentIndex === index
            property string hostName: model.name
            property bool hostOnline: model.online
            property bool hostPaired: model.paired
            property bool hostWakeable: model.wakeable
            property bool hostUnknown: model.statusUnknown
            property bool hostSupported: model.serverSupported
            property string hostUuid: model.uuid
            property string hostDetails: model.details
            property alias pcContextMenu: pcContextMenuLoader.item

            function activateHost() {
                if (pcView.StackView.status !== StackView.Active) {
                    return
                }
                if (model.online) {
                    if (!model.serverSupported) {
                        errorDialog.text = qsTr("The version of GeForce Experience on %1 is not supported by this build of Moonlight. You must update Moonlight to stream from %1.").arg(model.name)
                        errorDialog.helpText = ""
                        errorDialog.open()
                    } else if (model.paired) {
                        var component = Qt.createComponent("AppView.qml")
                        stackView.push(component, {"computerUuid": model.uuid, "objectName": model.name})
                    } else if (!pairDialog.pairingInProgress) {
                        var pin = computerModel.generatePinString()
                        computerModel.pairComputer(index, pin)
                        pairDialog.targetHostName = model.name
                        pairDialog.pin = pin
                        pairDialog.open()
                    }
                } else {
                    if (pcContextMenu) pcContextMenu.open()
                }
            }

            function openOptions() {
                if (pcContextMenu) pcContextMenu.open()
            }

            // Sleek square rounded host tile (148 × 148, radius 26)
            Item {
                id: tileBox
                width: 148
                height: 148
                anchors.top: parent.top
                anchors.topMargin: 6
                anchors.horizontalCenter: parent.horizontalCenter

                scale: hostDelegate.isFocused ? 1.055 : 1.0
                Behavior on scale {
                    NumberAnimation { duration: 150; easing.type: Easing.OutCubic }
                }

                // Separated 2px pure white PS5/tvOS focus ring
                Rectangle {
                    anchors.fill: parent
                    anchors.margins: -5
                    radius: 31
                    color: "transparent"
                    border.width: 2
                    border.color: "#FFFFFF"
                    visible: hostDelegate.isFocused && hostRail.activeFocus
                }

                // Soft diffused elevation shadow behind tile
                Rectangle {
                    id: tileBase
                    anchors.fill: parent
                    radius: 26
                    visible: false
                    layer.enabled: true
                    gradient: Gradient {
                        GradientStop { position: 0.0; color: model.online ? (model.paired ? "#27323E" : "#322F3C") : "#23252C" }
                        GradientStop { position: 1.0; color: model.online ? (model.paired ? "#141A22" : "#17161E") : "#121317" }
                    }
                }

                MultiEffect {
                    anchors.fill: tileBase
                    source: tileBase
                    autoPaddingEnabled: true
                    shadowEnabled: true
                    shadowColor: hostDelegate.isFocused ? "#CC000000" : "#80000000"
                    shadowBlur: hostDelegate.isFocused ? 1.0 : 0.6
                    shadowVerticalOffset: hostDelegate.isFocused ? 14 : 8
                    shadowHorizontalOffset: 0
                    blurMax: 36
                    opacity: model.online ? 1.0 : 0.65
                }

                Rectangle {
                    anchors.fill: parent
                    radius: 26
                    color: "transparent"
                    border.width: 1
                    border.color: hostDelegate.isFocused ? "#33FFFFFF" : "#1AFFFFFF"

                    // Minimal top-right 8px status dot (NO giant warning icon over the monitor!)
                    Rectangle {
                        width: 8
                        height: 8
                        radius: 4
                        anchors.top: parent.top
                        anchors.right: parent.right
                        anchors.topMargin: 15
                        anchors.rightMargin: 15
                        visible: !model.statusUnknown
                        color: model.online ? (model.paired ? "#34D399" : "#F59E0B") : "#646C7E"
                    }

                    Image {
                        anchors.centerIn: parent
                        source: (model.online && !model.paired)
                                ? "qrc:/res/baseline-lock-24px.svg"
                                : "qrc:/res/desktop_windows-48px.svg"
                        sourceSize.width: 46
                        sourceSize.height: 46
                        width: 46
                        height: 46
                        visible: !model.statusUnknown
                        opacity: model.online ? 0.92 : 0.62
                    }

                    BusyIndicator {
                        anchors.centerIn: parent
                        width: 34
                        height: 34
                        visible: model.statusUnknown
                        running: visible
                    }
                }
            }

            // Quiet host label underneath
            Text {
                anchors.top: tileBox.bottom
                anchors.topMargin: 16
                width: parent.width
                text: model.name
                horizontalAlignment: Text.AlignHCenter
                elide: Text.ElideRight
                font.pixelSize: 13
                font.weight: hostDelegate.isFocused ? Font.DemiBold : Font.Medium
                color: hostDelegate.isFocused ? "#F5F6F8" : "#768092"
            }

            MouseArea {
                anchors.fill: parent
                acceptedButtons: Qt.LeftButton | Qt.RightButton
                onClicked: {
                    if (mouse.button === Qt.RightButton) {
                        hostRail.currentIndex = index
                        openOptions()
                    } else if (hostRail.currentIndex === index) {
                        activateHost()
                    } else {
                        hostRail.currentIndex = index
                        hostRail.forceActiveFocus()
                    }
                }
                onPressAndHold: {
                    hostRail.currentIndex = index
                    if (pcContextMenu && pcContextMenu.popup) pcContextMenu.popup()
                    else openOptions()
                }
            }

            Keys.onReturnPressed: activateHost()
            Keys.onEnterPressed: activateHost()
            Keys.onMenuPressed: openOptions()
            Keys.onDeletePressed: {
                deletePcDialog.pcUuid = model.uuid
                deletePcDialog.pcName = model.name
                deletePcDialog.open()
            }

            Loader {
                id: pcContextMenuLoader
                asynchronous: true
                sourceComponent: NavigableMenu {
                    id: pcContextMenu
                    initiator: hostDelegate

                    NavigableMenuItem {
                        text: qsTr("View All Apps")
                        visible: model.online && model.paired
                        onTriggered: {
                            if (pcView.StackView.status !== StackView.Active) return
                            var component = Qt.createComponent("AppView.qml")
                            stackView.push(component, {"computerUuid": model.uuid, "objectName": model.name, "showHiddenGames": true})
                        }
                    }
                    NavigableMenuItem {
                        text: qsTr("Wake PC")
                        visible: !model.online && model.wakeable
                        onTriggered: computerModel.wakeComputer(index)
                    }
                    NavigableMenuItem {
                        text: qsTr("Test Network")
                        onTriggered: {
                            computerModel.testConnectionForComputer(index)
                            testConnectionDialog.open()
                        }
                    }
                    NavigableMenuItem {
                        text: qsTr("Rename PC")
                        onTriggered: {
                            renamePcDialog.pcUuid = model.uuid
                            renamePcDialog.originalName = model.name
                            renamePcDialog.open()
                        }
                    }
                    NavigableMenuItem {
                        text: qsTr("View Details")
                        onTriggered: {
                            showPcDetailsDialog.pcDetails = model.details
                            showPcDetailsDialog.open()
                        }
                    }
                    NavigableMenuItem {
                        text: qsTr("Delete PC")
                        onTriggered: {
                            deletePcDialog.pcUuid = model.uuid
                            deletePcDialog.pcName = model.name
                            deletePcDialog.open()
                        }
                    }
                }
            }
        }
    }

    // Lower-left monumental PS5 hero area (40%+ open negative space)
    Column {
        anchors.left: parent.left
        anchors.leftMargin: 52
        anchors.bottom: parent.bottom
        anchors.bottomMargin: 54
        spacing: 12
        width: 620
        visible: pcView.hasSelection

        Row {
            spacing: 8
            Rectangle {
                width: 7
                height: 7
                radius: 3.5
                anchors.verticalCenter: parent.verticalCenter
                color: {
                    if (!hostRail.currentItem || hostRail.currentItem.hostUnknown) return "#646C7E"
                    if (hostRail.currentItem.hostOnline) {
                        return hostRail.currentItem.hostPaired ? "#34D399" : "#F59E0B"
                    }
                    return "#646C7E"
                }
            }
            Text {
                font.pixelSize: 13.5
                font.weight: Font.Medium
                color: "#9AA2B2"
                text: {
                    if (!hostRail.currentItem) return ""
                    if (hostRail.currentItem.hostUnknown) return qsTr("Checking status...")
                    if (!hostRail.currentItem.hostOnline) return qsTr("Offline")
                    return hostRail.currentItem.hostPaired ? qsTr("Online") : qsTr("Unpaired")
                }
            }
        }

        Text {
            width: parent.width
            elide: Text.ElideRight
            color: "#F5F6F8"
            font.pixelSize: 48
            font.weight: Font.Bold
            text: hostRail.currentItem ? hostRail.currentItem.hostName : ""
        }

        Text {
            width: parent.width
            elide: Text.ElideRight
            color: "#9AA2B2"
            font.pixelSize: 15
            text: {
                if (!hostRail.currentItem) return ""
                if (hostRail.currentItem.hostOnline && hostRail.currentItem.hostPaired) {
                    return qsTr("Ready to stream")
                }
                if (hostRail.currentItem.hostOnline && !hostRail.currentItem.hostPaired) {
                    return qsTr("Pair with host to view apps")
                }
                return hostRail.currentItem.hostWakeable ? qsTr("Wake-on-LAN available") : qsTr("Host unreachable")
            }
        }

        Row {
            spacing: 14
            topPadding: 14

            SidecarButton {
                id: primaryHostBtn
                variant: "solid"
                pillHeight: 48
                text: {
                    if (!hostRail.currentItem) return qsTr("Open")
                    if (!hostRail.currentItem.hostOnline) {
                        return hostRail.currentItem.hostWakeable ? qsTr("Wake PC") : qsTr("Options")
                    }
                    return hostRail.currentItem.hostPaired ? qsTr("Open") : qsTr("Pair")
                }
                onClicked: {
                    if (!hostRail.currentItem) return
                    if (!hostRail.currentItem.hostOnline && hostRail.currentItem.hostWakeable) {
                        computerModel.wakeComputer(hostRail.currentIndex)
                    } else {
                        hostRail.currentItem.activateHost()
                    }
                }
                Keys.onUpPressed: hostRail.forceActiveFocus(Qt.TabFocus)
                Keys.onRightPressed: optionsHostBtn.forceActiveFocus(Qt.TabFocus)
            }

            SidecarButton {
                id: optionsHostBtn
                variant: "glass"
                pillHeight: 48
                text: qsTr("Options")
                onClicked: {
                    if (hostRail.currentItem) hostRail.currentItem.openOptions()
                }
                Keys.onUpPressed: hostRail.forceActiveFocus(Qt.TabFocus)
                Keys.onLeftPressed: primaryHostBtn.forceActiveFocus(Qt.TabFocus)
            }
        }
    }

    // Dialogs (styled cleanly in obsidian minimal aesthetic)
    ErrorMessageDialog {
        id: errorDialog
        helpUrl: "https://github.com/moonlight-stream/moonlight-docs/wiki/Setup-Guide"
    }

    // Iconic 4-digit boxed PIN Pair Dialog
    NavigableDialog {
        id: pairDialog
        closePolicy: Popup.CloseOnEscape
        property string targetHostName: ""
        property string pin: "0000"
        property bool pairingInProgress: false
        standardButtons: Dialog.Cancel

        onAboutToShow: {
            pairingInProgress = true
        }
        onAboutToHide: {
            pairingInProgress = false
        }

        ColumnLayout {
            spacing: 14
            width: 440

            Text {
                Layout.alignment: Qt.AlignHCenter
                text: pairDialog.targetHostName ? pairDialog.targetHostName : qsTr("Pairing")
                color: "#768092"
                font.pixelSize: 13
                font.weight: Font.Medium
            }

            Text {
                Layout.alignment: Qt.AlignHCenter
                text: qsTr("Enter PIN on host PC")
                color: "#F5F6F8"
                font.pixelSize: 22
                font.weight: Font.Bold
            }

            Text {
                Layout.fillWidth: true
                horizontalAlignment: Text.AlignHCenter
                wrapMode: Text.Wrap
                color: "#9AA2B2"
                font.pixelSize: 13
                text: qsTr("If your host PC is running Sunshine, navigate to the Sunshine web UI to enter the PIN.")
            }

            Row {
                Layout.alignment: Qt.AlignHCenter
                topPadding: 10
                bottomPadding: 6
                spacing: 14
                Repeater {
                    model: 4
                    Item {
                        width: 68
                        height: 82

                        Rectangle {
                            id: pinBoxSrc
                            anchors.fill: parent
                            radius: 16
                            color: "#1B1F29"
                            border.width: 1
                            border.color: "#1EFFFFFF"
                            visible: false
                            layer.enabled: true
                        }

                        MultiEffect {
                            anchors.fill: pinBoxSrc
                            source: pinBoxSrc
                            autoPaddingEnabled: true
                            shadowEnabled: true
                            shadowColor: "#80000000"
                            shadowBlur: 0.65
                            shadowVerticalOffset: 8
                            shadowHorizontalOffset: 0
                            blurMax: 24
                        }

                        Text {
                            anchors.centerIn: parent
                            text: pairDialog.pin.length > index ? pairDialog.pin.charAt(index) : "0"
                            color: "#F5F6F8"
                            font.pixelSize: 42
                            font.weight: Font.DemiBold
                        }
                    }
                }
            }

            Row {
                Layout.alignment: Qt.AlignHCenter
                spacing: 8
                BusyIndicator {
                    width: 16
                    height: 16
                    running: pairDialog.visible
                }
                Text {
                    anchors.verticalCenter: parent.verticalCenter
                    text: qsTr("Waiting for host confirmation...")
                    color: "#768092"
                    font.pixelSize: 12
                }
            }
        }
    }

    NavigableMessageDialog {
        id: deletePcDialog
        property string pcUuid: ""
        property string pcName: ""
        text: qsTr("Are you sure you want to remove '%1'?").arg(pcName)
        standardButtons: Dialog.Yes | Dialog.No
        onAccepted: {
            computerModel.deleteComputer(pcUuid)
        }
    }

    NavigableMessageDialog {
        id: testConnectionDialog
        closePolicy: Popup.CloseOnEscape
        standardButtons: Dialog.Ok

        onAboutToShow: {
            testConnectionDialog.text = qsTr("Moonlight is testing your network connection to determine if any required ports are blocked.") + "\n\n" + qsTr("This may take a few seconds…")
            showSpinner = true
        }

        function connectionTestComplete(result, blockedPorts) {
            if (result === -1) {
                text = qsTr("The network test could not be performed because none of Moonlight's connection testing servers were reachable from this PC. Check your Internet connection or try again later.")
                imageSrc = "qrc:/res/baseline-warning-24px.svg"
            } else if (result === 0) {
                text = qsTr("This network does not appear to be blocking Moonlight. If you still have trouble connecting, check your PC's firewall settings.") + "\n\n" + qsTr("If you are trying to stream over the Internet, install the Moonlight Internet Hosting Tool on your gaming PC and run the included Internet Streaming Tester to check your gaming PC's Internet connection.")
                imageSrc = "qrc:/res/baseline-check_circle_outline-24px.svg"
            } else {
                text = qsTr("Your PC's current network connection seems to be blocking Moonlight. Streaming over the Internet may not work while connected to this network.") + "\n\n" + qsTr("The following network ports were blocked:") + "\n" + blockedPorts
                imageSrc = "qrc:/res/baseline-error_outline-24px.svg"
            }
            showSpinner = false
        }
    }

    NavigableDialog {
        id: renamePcDialog
        property string label: qsTr("Enter the new name for this PC:")
        property string originalName
        property string pcUuid: ""
        standardButtons: Dialog.Ok | Dialog.Cancel

        onOpened: editText.forceActiveFocus()
        onClosed: editText.clear()
        onAccepted: {
            if (editText.text) {
                computerModel.renameComputer(pcUuid, editText.text)
            }
        }

        ColumnLayout {
            spacing: 12
            width: 380

            Label {
                text: renamePcDialog.label
                font.pixelSize: 16
                font.weight: Font.DemiBold
                color: "#F5F6F8"
                wrapMode: Text.Wrap
                Layout.fillWidth: true
            }

            TextField {
                id: editText
                placeholderText: renamePcDialog.originalName
                Layout.fillWidth: true
                focus: true
                font.pixelSize: 15
                color: "#F5F6F8"
                leftPadding: 14
                rightPadding: 14
                implicitHeight: 46

                background: Rectangle {
                    radius: 12
                    color: "#1B1F29"
                    border.width: editText.activeFocus ? 2 : 1
                    border.color: editText.activeFocus ? "#FFFFFF" : "#1FFFFFFF"
                }

                Keys.onReturnPressed: renamePcDialog.accept()
                Keys.onEnterPressed: renamePcDialog.accept()
            }
        }
    }

    NavigableMessageDialog {
        id: showPcDetailsDialog
        property string pcDetails: ""
        text: showPcDetailsDialog.pcDetails
        imageSrc: "qrc:/res/baseline-help_outline-24px.svg"
        standardButtons: Dialog.Ok
    }
}
