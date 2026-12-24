import QtQuick 2.9
import QtQuick.Controls 2.2
import QtQuick.Layouts 1.3
import QtQuick.Window 2.2
import QtQuick.Controls.Material 2.2

import ComputerManager 1.0
import AutoUpdateChecker 1.0
import StreamingPreferences 1.0
import SystemProperties 1.0
import SdlGamepadKeyNavigation 1.0

ApplicationWindow {
    property bool pollingActive: false

    // Set by SettingsView to force the back operation to pop all
    // pages except the initial view. This is required when doing
    // a retranslate() because AppView breaks for some reason.
    property bool clearOnBack: false

    // Shared monochrome design tokens (v0.2 · 16:9 PS5 × Apple tvOS)
    property QtObject uiTheme: QtObject {
        readonly property color bg: "#0A0C10"
        readonly property color bgWashTop: "#141B26"
        readonly property color surface: "#14171F"
        readonly property color surfaceHover: "#1E222D"
        readonly property color surfaceTrack: "#2A2F3B"
        readonly property color line: "#16FFFFFF"
        readonly property color lineSoft: "#0DFFFFFF"
        readonly property color ink: "#F5F6F8"
        readonly property color inkSecondary: "#9AA2B2"
        readonly property color inkTertiary: "#646C7E"
        readonly property color solid: "#F5F6F8"
        readonly property color solidInk: "#0B0D12"
        readonly property color sigGreen: "#34D399"
        readonly property color sigAmber: "#F59E0B"
        readonly property color sigRed: "#F43F5E"
    }

    id: window
    width: 1280
    height: 720
    color: uiTheme.bg

    // Apply clean monochrome Material 2 palette for any remaining Controls (e.g. SettingsView)
    Material.theme: Material.Dark
    Material.background: uiTheme.bg
    Material.foreground: uiTheme.ink
    Material.primary: "#F5F6F8"
    Material.accent: "#F5F6F8"

    // This function runs prior to creation of the initial StackView item
    function doEarlyInit() {
        Material.background = uiTheme.bg
        SdlGamepadKeyNavigation.enable()
    }

    // Seamless full-window obsidian silk atmospheric backdrop
    Rectangle {
        id: shellBackdrop
        anchors.fill: parent
        z: -10
        gradient: Gradient {
            GradientStop { position: 0.0; color: "#121722" }
            GradientStop { position: 0.45; color: "#0B0D12" }
            GradientStop { position: 1.0; color: "#08090D" }
        }
    }

    Component.onCompleted: {
        // Show the window according to the user's preferences
        if (SystemProperties.hasDesktopEnvironment) {
            if (StreamingPreferences.uiDisplayMode == StreamingPreferences.UI_MAXIMIZED) {
                window.showMaximized()
            }
            else if (StreamingPreferences.uiDisplayMode == StreamingPreferences.UI_FULLSCREEN) {
                window.showFullScreen()
            }
            else {
                window.show()
            }
        } else {
            window.showFullScreen()
        }

        if (isGuiLaunch) {
            if (StreamingPreferences.configurationWarnings) {
                if (SystemProperties.isWow64) {
                    wow64Dialog.open()
                }

                SystemProperties.hasHardwareAccelerationChanged.connect(hasHardwareAccelerationChanged)
                SystemProperties.unmappedGamepadsChanged.connect(hasUnmappedGamepadsChanged)
            }

            SystemProperties.startAsyncLoad()
        }
    }

    function hasHardwareAccelerationChanged() {
        if (!SystemProperties.hasHardwareAcceleration && StreamingPreferences.videoDecoderSelection !== StreamingPreferences.VDS_FORCE_SOFTWARE) {
            noHwDecoderDialog.open()
        }
    }

    function hasUnmappedGamepadsChanged() {
        if (SystemProperties.unmappedGamepads) {
            unmappedGamepadDialog.unmappedGamepads = SystemProperties.unmappedGamepads
            unmappedGamepadDialog.open()
        }
    }

    Text {
        id: tooltipTextLayoutHelper
        visible: false
        font: ToolTip.toolTip.font
        text: ToolTip.toolTip.text
    }

    ToolTip.toolTip.contentWidth: Math.min(tooltipTextLayoutHelper.width, 400)

    function goBack() {
        if (stackView.busy) {
            return
        }

        if (clearOnBack) {
            stackView.pop(null)
            clearOnBack = false
        }
        else {
            stackView.pop()
        }
    }

    StackView {
        id: stackView
        anchors.fill: parent
        focus: true

        Component.onCompleted: {
            doEarlyInit()
            push(initialView)
        }

        onCurrentItemChanged: {
            if (currentItem) {
                currentItem.forceActiveFocus()
            }
        }

        pushEnter: Transition {
            PropertyAnimation { property: "opacity"; from: 0.0; to: 1.0; duration: 180; easing.type: Easing.OutCubic }
        }
        pushExit: Transition {
            PropertyAnimation { property: "opacity"; from: 1.0; to: 0.0; duration: 140; easing.type: Easing.OutCubic }
        }
        popEnter: Transition {
            PropertyAnimation { property: "opacity"; from: 0.0; to: 1.0; duration: 180; easing.type: Easing.OutCubic }
        }
        popExit: Transition {
            PropertyAnimation { property: "opacity"; from: 1.0; to: 0.0; duration: 140; easing.type: Easing.OutCubic }
        }

        Keys.onEscapePressed: {
            if (!toolBar.visible || stackView.busy) {
                return
            }

            if (depth > 1) {
                goBack()
            }
            else {
                quitConfirmationDialog.open()
            }
        }

        Keys.onBackPressed: {
            if (!toolBar.visible || stackView.busy) {
                return
            }

            if (depth > 1) {
                goBack()
            }
            else {
                quitConfirmationDialog.open()
            }
        }

        Keys.onMenuPressed: {
            settingsButton.activate()
        }

        Keys.onHangupPressed: {
            settingsButton.activate()
        }
    }

    Timer {
        id: inactivityTimer
        interval: 5 * 60000
        onTriggered: {
            if (!active && pollingActive) {
                ComputerManager.stopPollingAsync()
                pollingActive = false
            }
        }
    }

    onVisibleChanged: {
        if (isGuiLaunch) {
            if (!visible) {
                inactivityTimer.stop()
                if (pollingActive) {
                    ComputerManager.stopPollingAsync()
                    pollingActive = false
                }
            }
            else if (active) {
                inactivityTimer.stop()
                if (!pollingActive) {
                    ComputerManager.startPolling()
                    pollingActive = true
                }
            }
        }
        SdlGamepadKeyNavigation.notifyWindowFocus(visible && active)
    }

    onActiveChanged: {
        if (isGuiLaunch) {
            if (active) {
                inactivityTimer.stop()
                if (!pollingActive) {
                    ComputerManager.startPolling()
                    pollingActive = true
                }
            }
            else {
                inactivityTimer.restart()
            }
        }
        SdlGamepadKeyNavigation.notifyWindowFocus(visible && active)
    }

    function navigateTo(url, objectType)
    {
        if (stackView.busy) {
            return
        }

        var existingItem = stackView.find(function(item, index) {
            return item instanceof objectType
        })

        if (existingItem !== null) {
            stackView.pop(existingItem)
        }
        else {
            stackView.push(url)
        }
    }

    // Minimal borderless 64dp Top Bar (PS5 × Apple tvOS)
    header: ToolBar {
        id: toolBar
        height: 64
        background: Rectangle {
            color: "transparent"
        }

        RowLayout {
            spacing: 14
            anchors.leftMargin: 48
            anchors.rightMargin: 48
            anchors.fill: parent

            // Back pill when inside AppView / SettingsView
            AbstractButton {
                id: backPillButton
                visible: stackView.depth > 1
                activeFocusOnTab: true
                implicitHeight: 36
                implicitWidth: backRow.implicitWidth + 24
                hoverEnabled: true

                background: Rectangle {
                    radius: 18
                    color: backPillButton.down ? "#2A303C" : ((backPillButton.hovered || backPillButton.activeFocus) ? "#222732" : "#151922")
                    border.width: backPillButton.activeFocus ? 2 : 1
                    border.color: backPillButton.activeFocus ? "#FFFFFF" : "#14FFFFFF"
                }

                contentItem: Row {
                    id: backRow
                    anchors.centerIn: parent
                    spacing: 4
                    Image {
                        source: "qrc:/res/arrow_left.svg"
                        sourceSize.width: 14
                        sourceSize.height: 14
                        width: 14
                        height: 14
                        anchors.verticalCenter: parent.verticalCenter
                    }
                    Text {
                        text: qsTr("Back")
                        color: "#F5F6F8"
                        font.pixelSize: 13
                        font.weight: Font.DemiBold
                        anchors.verticalCenter: parent.verticalCenter
                    }
                }

                onClicked: goBack()
                Keys.onReturnPressed: goBack()
                Keys.onEnterPressed: goBack()
                Keys.onDownPressed: {
                    if (stackView.currentItem) {
                        stackView.currentItem.forceActiveFocus(Qt.TabFocus)
                    }
                }
            }

            // On root view (PcView): calm system wordmarks ("Computers  Settings")
            Row {
                spacing: 28
                visible: stackView.depth === 1

                Text {
                    text: qsTr("Computers")
                    color: "#F5F6F8"
                    font.pixelSize: 17
                    font.weight: Font.DemiBold
                }

                Text {
                    text: qsTr("Settings")
                    color: settingsNavArea.containsMouse ? "#C5CCD8" : "#646C7E"
                    font.pixelSize: 17
                    font.weight: Font.Medium
                    MouseArea {
                        id: settingsNavArea
                        anchors.fill: parent
                        hoverEnabled: true
                        cursorShape: Qt.PointingHandCursor
                        onClicked: settingsButton.activate()
                    }
                }
            }

            // Inside AppView / SettingsView: clean breadcrumb title
            Text {
                visible: stackView.depth > 1
                text: stackView.currentItem ? stackView.currentItem.objectName : ""
                color: "#F5F6F8"
                font.pixelSize: 17
                font.weight: Font.DemiBold
                elide: Text.ElideRight
                Layout.maximumWidth: 520
            }

            Item { Layout.fillWidth: true }

            Label {
                id: versionLabel
                visible: stackView.currentItem instanceof SettingsView
                text: qsTr("Version %1").arg(SystemProperties.versionString)
                color: "#768092"
                font.pixelSize: 13
                verticalAlignment: Text.AlignVCenter
            }

            NavigableToolButton {
                id: discordButton
                visible: SystemProperties.hasBrowser &&
                         stackView.currentItem instanceof SettingsView

                iconSource: "qrc:/res/discord.svg"

                ToolTip.delay: 1000
                ToolTip.timeout: 3000
                ToolTip.visible: hovered
                ToolTip.text: qsTr("Join our community on Discord")

                onClicked: Qt.openUrlExternally("https://moonlight-stream.org/discord")

                Keys.onDownPressed: {
                    if (stackView.currentItem) stackView.currentItem.forceActiveFocus(Qt.TabFocus)
                }
            }

            NavigableToolButton {
                id: addPcButton
                visible: stackView.currentItem instanceof PcView

                iconSource: "qrc:/res/ic_add_to_queue_white_48px.svg"

                ToolTip.delay: 1000
                ToolTip.timeout: 3000
                ToolTip.visible: hovered
                ToolTip.text: qsTr("Add PC manually") + (newPcShortcut.nativeText ? (" ("+newPcShortcut.nativeText+")") : "")

                Shortcut {
                    id: newPcShortcut
                    enabled: addPcButton.visible && addPcButton.enabled
                    sequence: StandardKey.New
                    onActivated: addPcButton.activate()
                }

                onClicked: {
                    addPcDialog.open()
                }

                Keys.onDownPressed: {
                    if (stackView.currentItem) stackView.currentItem.forceActiveFocus(Qt.TabFocus)
                }
            }

            NavigableToolButton {
                property string browserUrl: ""

                id: updateButton
                iconSource: "qrc:/res/update.svg"

                ToolTip.delay: 1000
                ToolTip.timeout: 3000
                ToolTip.visible: hovered

                visible: false

                onClicked: {
                    if (SystemProperties.hasBrowser) {
                        Qt.openUrlExternally(browserUrl)
                    }
                }

                function updateAvailable(version, url)
                {
                    ToolTip.text = qsTr("Update available for Moonlight: Version %1").arg(version)
                    updateButton.browserUrl = url
                    updateButton.visible = true
                }

                Component.onCompleted: {
                    AutoUpdateChecker.onUpdateAvailable.connect(updateAvailable)
                    AutoUpdateChecker.start()
                }

                Keys.onDownPressed: {
                    if (stackView.currentItem) stackView.currentItem.forceActiveFocus(Qt.TabFocus)
                }
            }

            NavigableToolButton {
                id: helpButton
                visible: SystemProperties.hasBrowser

                iconSource: "qrc:/res/question_mark.svg"

                ToolTip.delay: 1000
                ToolTip.timeout: 3000
                ToolTip.visible: hovered
                ToolTip.text: qsTr("Help") + (helpShortcut.nativeText ? (" ("+helpShortcut.nativeText+")") : "")

                Shortcut {
                    id: helpShortcut
                    enabled: helpButton.visible && helpButton.enabled
                    sequence: StandardKey.HelpContents
                    onActivated: helpButton.activate()
                }

                onClicked: Qt.openUrlExternally("https://github.com/moonlight-stream/moonlight-docs/wiki/Setup-Guide")

                Keys.onDownPressed: {
                    if (stackView.currentItem) stackView.currentItem.forceActiveFocus(Qt.TabFocus)
                }
            }

            NavigableToolButton {
                visible: false
                iconSource: "qrc:/res/ic_videogame_asset_white_48px.svg"
                onClicked: navigateTo("qrc:/gui/GamepadMapper.qml", GamepadMapper)
            }

            NavigableToolButton {
                id: settingsButton

                iconSource: "qrc:/res/settings.svg"

                onClicked: navigateTo("qrc:/gui/SettingsView.qml", SettingsView)

                Keys.onDownPressed: {
                    if (stackView.currentItem) stackView.currentItem.forceActiveFocus(Qt.TabFocus)
                }

                Shortcut {
                    id: settingsShortcut
                    enabled: settingsButton.visible && settingsButton.enabled
                    sequence: StandardKey.Preferences
                    onActivated: settingsButton.activate()
                }

                ToolTip.delay: 1000
                ToolTip.timeout: 3000
                ToolTip.visible: hovered
                ToolTip.text: qsTr("Settings") + (settingsShortcut.nativeText ? (" ("+settingsShortcut.nativeText+")") : "")
            }
        }
    }

    // Persistent minimal bottom hint bar (auto-hides during streaming segue)
    footer: SidecarHintBar {
        visible: toolBar.visible
        leftHints: {
            if (stackView.currentItem instanceof PcView) {
                return [
                    { key: "A", label: qsTr("Enter") },
                    { key: "Y", label: qsTr("Options") }
                ]
            } else if (stackView.currentItem instanceof AppView) {
                return [
                    { key: "A", label: qsTr("Launch") },
                    { key: "B", label: qsTr("Back") },
                    { key: "Y", label: qsTr("Options") }
                ]
            }
            return [
                { key: "A", label: qsTr("Select") },
                { key: "B", label: qsTr("Back") }
            ]
        }
        rightHints: {
            if (stackView.currentItem instanceof PcView) {
                return [{ key: "Menu", label: qsTr("Settings"), pill: true }]
            } else if (stackView.currentItem instanceof AppView) {
                return [{ key: "Menu", label: qsTr("Options"), pill: true }]
            }
            return []
        }
    }

    ErrorMessageDialog {
        id: noHwDecoderDialog
        text: qsTr("No functioning hardware accelerated video decoder was detected by Moonlight. " +
                   "Your streaming performance may be severely degraded in this configuration.")
        helpText: qsTr("Click the Help button for more information on solving this problem.")
        helpUrl: "https://github.com/moonlight-stream/moonlight-docs/wiki/Fixing-Hardware-Decoding-Problems"
    }

    NavigableMessageDialog {
        id: wow64Dialog
        standardButtons: Dialog.Ok | Dialog.Cancel
        text: qsTr("This version of Moonlight isn't optimized for your PC. Please download the '%1' version of Moonlight for the best streaming performance.").arg(SystemProperties.friendlyNativeArchName)
        onAccepted: {
            Qt.openUrlExternally("https://github.com/moonlight-stream/moonlight-qt/releases")
        }
    }

    ErrorMessageDialog {
        id: unmappedGamepadDialog
        property string unmappedGamepads : ""
        text: qsTr("Moonlight detected gamepads without a mapping:") + "\n" + unmappedGamepads
        helpTextSeparator: "\n\n"
        helpText: qsTr("Click the Help button for information on how to map your gamepads.")
        helpUrl: "https://github.com/moonlight-stream/moonlight-docs/wiki/Gamepad-Mapping"
    }

    NavigableMessageDialog {
        id: quitConfirmationDialog
        standardButtons: Dialog.Yes | Dialog.No
        text: qsTr("Are you sure you want to quit?")
        onAccepted: Qt.quit()
    }

    ErrorMessageDialog {
        id: streamSegueErrorDialog
        property bool quitAfter: false
        onClosed: {
            if (quitAfter) {
                Qt.quit()
            }
            text = ""
        }
    }

    NavigableDialog {
        id: addPcDialog
        property string label: qsTr("Enter the IP address of your host PC:")

        standardButtons: Dialog.Ok | Dialog.Cancel

        onOpened: {
            editText.forceActiveFocus()
        }

        onClosed: {
            editText.clear()
        }

        onAccepted: {
            if (editText.text) {
                ComputerManager.addNewHostManually(editText.text.trim())
            }
        }

        ColumnLayout {
            spacing: 12
            width: 380

            Label {
                text: addPcDialog.label
                font.pixelSize: 16
                font.weight: Font.DemiBold
                color: "#F5F6F8"
                wrapMode: Text.Wrap
                Layout.fillWidth: true
            }

            TextField {
                id: editText
                Layout.fillWidth: true
                focus: true
                placeholderText: "192.168.x.x"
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

                Keys.onReturnPressed: {
                    addPcDialog.accept()
                }
                Keys.onEnterPressed: {
                    addPcDialog.accept()
                }
            }
        }
    }
}
