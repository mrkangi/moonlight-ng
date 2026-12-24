import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import QtQuick.Effects

import AppModel 1.0
import ComputerManager 1.0
import SdlGamepadKeyNavigation 1.0

Item {
    id: appView
    property string computerUuid
    property AppModel appModel: createModel()
    property bool showHiddenGames: false
    property bool showGames: false

    focus: true
    activeFocusOnTab: true

    function computerLost() {
        stackView.pop()
    }

    function createModel() {
        var model = Qt.createQmlObject('import AppModel 1.0; AppModel {}', appView, '')
        model.initialize(ComputerManager, computerUuid, showHiddenGames)
        return model
    }

    Component.onCompleted: {
        appGrid.currentIndex = -1
    }

    StackView.onActivated: {
        appModel.computerLost.connect(computerLost)

        if (appGrid.count > 0 && appGrid.currentIndex === -1) {
            appGrid.currentIndex = 0
        }

        if (!showGames && !showHiddenGames) {
            var directLaunchAppIndex = appModel.getDirectLaunchAppIndex()
            if (directLaunchAppIndex >= 0 && directLaunchAppIndex < appGrid.count) {
                appGrid.currentIndex = directLaunchAppIndex
                if (appGrid.currentItem) {
                    appGrid.currentItem.launchOrResumeSelectedApp(false)
                }
                showGames = true
            }
        }

        appGrid.forceActiveFocus(Qt.TabFocus)
    }

    StackView.onDeactivating: {
        appModel.computerLost.disconnect(computerLost)
    }

    onActiveFocusChanged: {
        if (activeFocus) {
            appGrid.forceActiveFocus(Qt.TabFocus)
        }
    }

    // Live GPU-blurred box-art ambient backdrop (PS5 × Apple tvOS)
    Image {
        id: ambientSource
        anchors.fill: parent
        z: -4
        visible: false
        asynchronous: true
        cache: true
        smooth: true
        fillMode: Image.PreserveAspectCrop
        source: (appGrid.currentItem && appGrid.currentItem.appBoxart) ? appGrid.currentItem.appBoxart : ""
    }

    MultiEffect {
        id: ambientBlur
        anchors.fill: parent
        z: -3
        source: ambientSource
        blurEnabled: true
        blur: 1.0
        blurMax: 64
        blurMultiplier: 1.25
        brightness: -0.22
        saturation: 0.35
        autoPaddingEnabled: false
        opacity: (ambientSource.status === Image.Ready && ambientSource.source.toString() !== "") ? 0.38 : 0.0
        Behavior on opacity {
            NumberAnimation { duration: 320; easing.type: Easing.OutCubic }
        }
    }

    // Obsidian readability vignette over ambient cover art
    Rectangle {
        anchors.fill: parent
        z: -2
        gradient: Gradient {
            GradientStop { position: 0.0; color: "#700B0F17" }
            GradientStop { position: 0.48; color: "#B80A0C10" }
            GradientStop { position: 1.0; color: "#F508090D" }
        }
    }

    // Empty state
    Text {
        anchors.centerIn: parent
        width: Math.min(appView.width - 120, 620)
        horizontalAlignment: Text.AlignHCenter
        wrapMode: Text.Wrap
        color: "#9AA2B2"
        font.pixelSize: 18
        visible: appGrid.count === 0
        text: qsTr("This computer doesn't seem to have any applications or some applications are hidden")
    }

    // Horizontal Poster Rail (Clean PS5 cinema cards, zero 85px grey circles!)
    ListView {
        id: appGrid
        anchors.top: parent.top
        anchors.topMargin: 22
        anchors.left: parent.left
        anchors.leftMargin: 44
        anchors.right: parent.right
        anchors.rightMargin: 44
        height: 300
        orientation: ListView.Horizontal
        spacing: 22
        clip: false
        focus: true
        activeFocusOnTab: true
        boundsBehavior: Flickable.StopAtBounds
        cacheBuffer: 600
        model: appModel

        onCountChanged: {
            if (count > 0 && currentIndex === -1) {
                currentIndex = 0
            } else if (currentIndex >= count) {
                currentIndex = count - 1
            }
        }

        Keys.onUpPressed: {
            if (backPillButton.visible) {
                backPillButton.forceActiveFocus(Qt.TabFocus)
            } else {
                settingsButton.forceActiveFocus(Qt.TabFocus)
            }
        }
        Keys.onDownPressed: {
            if (primaryAppBtn.visible && primaryAppBtn.enabled) {
                primaryAppBtn.forceActiveFocus(Qt.TabFocus)
            }
        }

        delegate: Item {
            id: appDelegate
            width: 204
            height: 290

            property bool isFocused: appGrid.currentIndex === index
            property string appTitle: model.name
            property bool appRunning: model.running
            property bool appHidden: model.hidden
            property int appId: model.appid
            property url appBoxart: appIcon.isPlaceholder ? "" : model.boxart
            property alias appContextMenu: appContextMenuLoader.item

            opacity: model.hidden ? 0.42 : 1.0

            function launchOrResumeSelectedApp(quitExistingApp) {
                if (appView.StackView.status !== StackView.Active) {
                    return
                }
                var runningId = appModel.getRunningAppId()
                if (runningId !== 0 && runningId !== model.appid) {
                    if (quitExistingApp) {
                        quitAppDialog.appName = appModel.getRunningAppName()
                        quitAppDialog.segueToStream = true
                        quitAppDialog.nextAppName = model.name
                        quitAppDialog.nextAppId = model.appid
                        quitAppDialog.open()
                    }
                    return
                }
                var component = Qt.createComponent("StreamSegue.qml")
                stackView.push(component, {
                    "appName": model.name,
                    "session": appModel.createSessionForApp(model.appid),
                    "isResume": runningId === model.appid
                })
            }

            function doQuitGame() {
                if (appView.StackView.status !== StackView.Active) {
                    return
                }
                quitAppDialog.appName = appModel.getRunningAppName()
                quitAppDialog.segueToStream = false
                quitAppDialog.open()
            }

            function openOptions() {
                if (appContextMenu) appContextMenu.open()
            }

            // Poster card container
            Item {
                id: cardContainer
                width: 196
                height: 262
                anchors.centerIn: parent
                scale: appDelegate.isFocused ? 1.06 : 1.0
                Behavior on scale {
                    NumberAnimation { duration: 150; easing.type: Easing.OutCubic }
                }

                // Separated 2px pure white PS5/tvOS focus ring
                Rectangle {
                    anchors.fill: parent
                    anchors.margins: -5
                    radius: 18
                    color: "transparent"
                    border.width: 2
                    border.color: "#FFFFFF"
                    visible: appDelegate.isFocused && appGrid.activeFocus
                }

                // Hidden card backing used to cast a soft diffused elevation shadow
                Rectangle {
                    id: cardBase
                    anchors.fill: parent
                    radius: 14
                    color: "#151922"
                    visible: false
                    layer.enabled: true
                }

                MultiEffect {
                    anchors.fill: cardBase
                    source: cardBase
                    autoPaddingEnabled: true
                    shadowEnabled: true
                    shadowColor: appDelegate.isFocused ? "#D9000000" : "#8C000000"
                    shadowBlur: appDelegate.isFocused ? 1.0 : 0.6
                    shadowVerticalOffset: appDelegate.isFocused ? 16 : 9
                    shadowHorizontalOffset: 0
                    blurMax: 36
                }

                // True anti-aliased rounded-corner box art (Qt 6 MultiEffect mask)
                Image {
                    id: appIcon
                    property bool isPlaceholder: false

                    anchors.fill: parent
                    anchors.margins: 1
                    fillMode: Image.PreserveAspectCrop
                    source: model.boxart
                    asynchronous: true
                    smooth: true
                    visible: false

                    onSourceSizeChanged: {
                        if (!model.appCollectorGame &&
                            ((sourceSize.width === 130 && sourceSize.height === 180) ||
                             (sourceSize.width === 628 && sourceSize.height === 888) ||
                             (sourceSize.width === 200 && sourceSize.height === 266))) {
                            isPlaceholder = true
                        } else {
                            isPlaceholder = false
                        }
                    }
                }

                Rectangle {
                    id: posterMask
                    anchors.fill: appIcon
                    radius: 13
                    color: "black"
                    visible: false
                    layer.enabled: true
                    layer.smooth: true
                }

                MultiEffect {
                    anchors.fill: appIcon
                    source: appIcon
                    maskEnabled: true
                    maskSource: posterMask
                    autoPaddingEnabled: false
                    visible: appIcon.status === Image.Ready
                }

                // Bottom readability scrim with matching rounded bottom corners
                Rectangle {
                    anchors.left: parent.left
                    anchors.right: parent.right
                    anchors.bottom: parent.bottom
                    anchors.margins: 1
                    height: 98
                    radius: 13
                    gradient: Gradient {
                        GradientStop { position: 0.0; color: "#00000000" }
                        GradientStop { position: 1.0; color: "#D6080A0F" }
                    }
                }

                // Sleek frosted top-right running pill (replaces 85px grey circles!)
                Rectangle {
                    visible: model.running
                    anchors.top: parent.top
                    anchors.right: parent.right
                    anchors.topMargin: 12
                    anchors.rightMargin: 12
                    height: 24
                    width: runRow.implicitWidth + 18
                    radius: 12
                    color: "#BF0A0C10"
                    border.width: 1
                    border.color: "#33FFFFFF"

                    Row {
                        id: runRow
                        anchors.centerIn: parent
                        spacing: 6
                        Rectangle {
                            width: 6
                            height: 6
                            radius: 3
                            color: "#34D399"
                            anchors.verticalCenter: parent.verticalCenter
                        }
                        Text {
                            text: qsTr("Running")
                            color: "#FFFFFF"
                            font.pixelSize: 11
                            font.weight: Font.DemiBold
                            anchors.verticalCenter: parent.verticalCenter
                        }
                    }
                }

                // Clean bottom title on poster
                Text {
                    anchors.left: parent.left
                    anchors.right: parent.right
                    anchors.bottom: parent.bottom
                    anchors.margins: 14
                    text: model.name
                    color: "#F5F6F8"
                    font.pixelSize: 14.5
                    font.weight: Font.DemiBold
                    elide: Text.ElideRight
                    maximumLineCount: 2
                    wrapMode: Text.Wrap
                }

                // Crisp 1px glass edge highlight layered over masked cover art
                Rectangle {
                    anchors.fill: parent
                    radius: 14
                    color: "transparent"
                    border.width: 1
                    border.color: appDelegate.isFocused ? "#33FFFFFF" : "#18FFFFFF"
                }
            }

            MouseArea {
                anchors.fill: parent
                acceptedButtons: Qt.LeftButton | Qt.RightButton
                onClicked: {
                    if (mouse.button === Qt.RightButton) {
                        appGrid.currentIndex = index
                        openOptions()
                    } else if (appGrid.currentIndex === index) {
                        launchOrResumeSelectedApp(true)
                    } else {
                        appGrid.currentIndex = index
                        appGrid.forceActiveFocus()
                    }
                }
                onPressAndHold: {
                    appGrid.currentIndex = index
                    if (appContextMenu && appContextMenu.popup) appContextMenu.popup()
                    else openOptions()
                }
            }

            Keys.onReturnPressed: launchOrResumeSelectedApp(true)
            Keys.onEnterPressed: launchOrResumeSelectedApp(true)
            Keys.onMenuPressed: openOptions()

            Loader {
                id: appContextMenuLoader
                asynchronous: true
                sourceComponent: NavigableMenu {
                    id: appContextMenu
                    initiator: appDelegate

                    NavigableMenuItem {
                        text: model.running ? qsTr("Resume Game") : qsTr("Launch Game")
                        onTriggered: launchOrResumeSelectedApp(true)
                    }
                    NavigableMenuItem {
                        text: qsTr("Quit Game")
                        visible: model.running
                        onTriggered: doQuitGame()
                    }
                    NavigableMenuItem {
                        checkable: true
                        checked: model.directLaunch
                        text: qsTr("Direct Launch")
                        enabled: !model.hidden
                        onTriggered: appModel.setAppDirectLaunch(model.index, !model.directLaunch)
                    }
                    NavigableMenuItem {
                        checkable: true
                        checked: model.hidden
                        text: qsTr("Hide Game")
                        enabled: model.hidden || (!model.running && !model.directLaunch)
                        onTriggered: appModel.setAppHidden(model.index, !model.hidden)
                    }
                }
            }
        }
    }

    // Lower-left focused app hero action area
    Column {
        anchors.left: parent.left
        anchors.leftMargin: 52
        anchors.bottom: parent.bottom
        anchors.bottomMargin: 44
        spacing: 10
        width: 720
        visible: appGrid.count > 0 && appGrid.currentItem !== null

        Row {
            spacing: 8
            Rectangle {
                width: 7
                height: 7
                radius: 3.5
                anchors.verticalCenter: parent.verticalCenter
                color: (appGrid.currentItem && appGrid.currentItem.appRunning) ? "#34D399" : "#646C7E"
            }
            Text {
                font.pixelSize: 13
                font.weight: Font.Medium
                color: "#9AA2B2"
                text: (appGrid.currentItem && appGrid.currentItem.appRunning)
                      ? qsTr("Running on host")
                      : qsTr("Ready to launch")
            }
        }

        Text {
            width: parent.width
            elide: Text.ElideRight
            color: "#F5F6F8"
            font.pixelSize: 42
            font.weight: Font.Bold
            text: appGrid.currentItem ? appGrid.currentItem.appTitle : ""
        }

        Row {
            spacing: 14
            topPadding: 12

            SidecarButton {
                id: primaryAppBtn
                variant: "solid"
                pillHeight: 48
                text: (appGrid.currentItem && appGrid.currentItem.appRunning)
                      ? qsTr("Resume Game")
                      : qsTr("Launch Game")
                onClicked: {
                    if (appGrid.currentItem) appGrid.currentItem.launchOrResumeSelectedApp(true)
                }
                Keys.onUpPressed: appGrid.forceActiveFocus(Qt.TabFocus)
                Keys.onRightPressed: {
                    if (quitGameBtn.visible) quitGameBtn.forceActiveFocus(Qt.TabFocus)
                    else optionsAppBtn.forceActiveFocus(Qt.TabFocus)
                }
            }

            SidecarButton {
                id: quitGameBtn
                variant: "dangerText"
                pillHeight: 48
                visible: appGrid.currentItem ? appGrid.currentItem.appRunning : false
                text: qsTr("Quit Game")
                onClicked: {
                    if (appGrid.currentItem) appGrid.currentItem.doQuitGame()
                }
                Keys.onUpPressed: appGrid.forceActiveFocus(Qt.TabFocus)
                Keys.onLeftPressed: primaryAppBtn.forceActiveFocus(Qt.TabFocus)
                Keys.onRightPressed: optionsAppBtn.forceActiveFocus(Qt.TabFocus)
            }

            SidecarButton {
                id: optionsAppBtn
                variant: "glass"
                pillHeight: 48
                text: qsTr("Options")
                onClicked: {
                    if (appGrid.currentItem) appGrid.currentItem.openOptions()
                }
                Keys.onUpPressed: appGrid.forceActiveFocus(Qt.TabFocus)
                Keys.onLeftPressed: {
                    if (quitGameBtn.visible) quitGameBtn.forceActiveFocus(Qt.TabFocus)
                    else primaryAppBtn.forceActiveFocus(Qt.TabFocus)
                }
            }
        }
    }

    NavigableMessageDialog {
        id: quitAppDialog
        property string appName: ""
        property bool segueToStream: false
        property string nextAppName: ""
        property int nextAppId: 0
        text: qsTr("Are you sure you want to quit %1? Any unsaved progress will be lost.").arg(appName)
        standardButtons: Dialog.Yes | Dialog.No

        function quitApp() {
            var component = Qt.createComponent("QuitSegue.qml")
            var params = {"appName": appName, "quitRunningAppFn": function() { appModel.quitRunningApp() }}
            if (segueToStream) {
                var nextSession = appModel.createSessionForApp(nextAppId)
                if (nextSession !== null) {
                    params.nextAppName = nextAppName
                    params.nextSession = nextSession
                } else {
                    params.nextAppName = null
                    params.nextSession = null
                }
            } else {
                params.nextAppName = null
                params.nextSession = null
            }
            stackView.push(component, params)
        }

        onAccepted: quitApp()
    }
}
