#include "rpcserver.h"

#include "backend/boxartmanager.h"
#include "backend/computermanager.h"
#include "backend/nvapp.h"
#include "backend/nvcomputer.h"
#include "settings/streamingpreferences.h"
#include "streaming/session.h"

#include <QCoreApplication>
#include <QFile>
#include <QJsonArray>
#include <QJsonDocument>
#include <QMutexLocker>
#include <QReadLocker>
#include <QTimer>
#include <QUrl>
#include <QWriteLocker>

#include <stdio.h>

namespace CliRpc
{

void StdinReader::run()
{
    QFile stdinFile;
    if (!stdinFile.open(stdin, QIODevice::ReadOnly)) {
        emit eofReceived();
        return;
    }

    while (!isInterruptionRequested()) {
        QByteArray raw = stdinFile.readLine();
        if (raw.isEmpty()) {
            break;
        }
        QString line = QString::fromUtf8(raw).trimmed();
        if (!line.isEmpty()) {
            emit lineReceived(line);
        }
    }
    emit eofReceived();
}

Server::Server(ComputerManager* computerManager, QObject* parent)
    : QObject(parent),
      m_ComputerManager(computerManager),
      m_BoxArtManager(new BoxArtManager(this)),
      m_StdinReader(new StdinReader(this)),
      m_ActiveSession(nullptr),
      m_Stopping(false)
{
    connect(m_StdinReader, &StdinReader::lineReceived,
            this, &Server::onLineReceived, Qt::QueuedConnection);
    connect(m_StdinReader, &StdinReader::eofReceived,
            this, &Server::onEofReceived, Qt::QueuedConnection);

    connect(m_ComputerManager, &ComputerManager::computerStateChanged,
            this, &Server::onComputerStateChanged);
    connect(m_ComputerManager, &ComputerManager::pairingCompleted,
            this, &Server::onPairingCompleted);
    connect(m_ComputerManager, &ComputerManager::computerAddCompleted,
            this, &Server::onComputerAddCompleted);
    connect(m_ComputerManager, &ComputerManager::quitAppCompleted,
            this, &Server::onQuitAppCompleted);
    connect(m_BoxArtManager, &BoxArtManager::boxArtLoadComplete,
            this, &Server::onBoxArtLoadComplete);
}

Server::~Server()
{
    m_Stopping = true;
    if (m_StdinReader->isRunning()) {
        m_StdinReader->requestInterruption();
        m_StdinReader->wait(200);
    }
}

void Server::start()
{
    m_ComputerManager->startPolling();
    m_StdinReader->start();

    QJsonObject readyPayload;
    readyPayload["version"] = QString(VERSION_STR);
    sendEvent("ready", readyPayload);

    QJsonArray snapshot;
    for (const auto& c : m_ComputerManager->getComputers()) {
        snapshot.append(serializeHost(c));
    }
    sendEvent("hostsSnapshot", snapshot);
}

void Server::sendJson(const QJsonObject& obj)
{
    QByteArray line = QJsonDocument(obj).toJson(QJsonDocument::Compact);
    line.append('\n');

    QMutexLocker locker(&m_WriteMutex);
    fwrite(line.constData(), 1, static_cast<size_t>(line.size()), stdout);
    fflush(stdout);
}

void Server::sendResult(const QJsonValue& id, const QJsonValue& result)
{
    QJsonObject msg;
    msg["id"] = id;
    msg["result"] = result;
    sendJson(msg);
}

void Server::sendError(const QJsonValue& id, int code, const QString& message)
{
    QJsonObject err;
    err["code"] = code;
    err["message"] = message;
    QJsonObject msg;
    msg["id"] = id;
    msg["error"] = err;
    sendJson(msg);
}

void Server::sendEvent(const QString& event, const QJsonValue& data)
{
    QJsonObject msg;
    msg["event"] = event;
    msg["data"] = data;
    sendJson(msg);
}

QJsonObject Server::serializeHost(const QSharedPointer<NvComputer>& computer) const
{
    QJsonObject obj;
    if (!computer) {
        return obj;
    }

    QReadLocker lock(&computer->lock);
    obj["id"] = computer->uuid;
    obj["uuid"] = computer->uuid;
    obj["name"] = computer->name;
    obj["address"] = computer->activeAddress.address().isEmpty()
                         ? computer->localAddress.address()
                         : computer->activeAddress.address();
    obj["port"] = computer->activeHttpsPort > 0
                      ? static_cast<int>(computer->activeHttpsPort)
                      : static_cast<int>(DEFAULT_HTTPS_PORT);
    obj["mac"] = QString::fromLatin1(computer->macAddress.toHex(':')).toUpper();
    obj["software"] = computer->isNvidiaServerSoftware
                          ? QStringLiteral("GeForce Experience")
                          : (computer->appVersion.isEmpty() ? QStringLiteral("Sunshine") : QStringLiteral("Sunshine / %1").arg(computer->appVersion));
    obj["online"] = computer->state == NvComputer::CS_ONLINE;
    obj["statusUnknown"] = computer->state == NvComputer::CS_UNKNOWN;
    obj["paired"] = computer->pairState == NvComputer::PS_PAIRED;
    obj["wakeable"] = !computer->macAddress.isEmpty();
    obj["currentGameId"] = computer->currentGameId;
    obj["appCount"] = static_cast<int>(computer->appList.size());
    obj["serverSupported"] = computer->isSupportedServerVersion;
    obj["deleted"] = computer->isDeleted();
    return obj;
}

QString Server::readBoxArtDataUrl(const QUrl& url) const
{
    if (!url.isLocalFile()) {
        return QString();
    }
    QFile file(url.toLocalFile());
    if (!file.open(QIODevice::ReadOnly)) {
        return QString();
    }
    QByteArray bytes = file.readAll();
    if (bytes.isEmpty()) {
        return QString();
    }
    return QStringLiteral("data:image/png;base64,") + QString::fromLatin1(bytes.toBase64());
}

QJsonObject Server::serializeApp(const QSharedPointer<NvComputer>& computer, NvApp& app, bool fetchBoxArt)
{
    int runningId = 0;
    {
        QReadLocker lock(&computer->lock);
        runningId = computer->currentGameId;
    }

    QString boxartDataUrl;
    if (fetchBoxArt) {
        QUrl url = m_BoxArtManager->loadBoxArt(computer, app);
        boxartDataUrl = readBoxArtDataUrl(url);
    }

    QJsonObject obj;
    obj["id"] = app.id;
    obj["name"] = app.name;
    obj["hdrSupported"] = app.hdrSupported;
    obj["appCollectorGame"] = app.isAppCollectorGame;
    obj["hidden"] = app.hidden;
    obj["directLaunch"] = app.directLaunch;
    obj["running"] = (runningId != 0 && runningId == app.id);
    obj["boxartUrl"] = boxartDataUrl;
    return obj;
}

QJsonObject Server::serializePrefs() const
{
    StreamingPreferences* p = StreamingPreferences::get();
    QJsonObject obj;
    obj["width"] = p->width;
    obj["height"] = p->height;
    obj["fps"] = p->fps;
    obj["bitrateKbps"] = p->bitrateKbps;
    obj["packetSize"] = p->packetSize;
    obj["hdr"] = p->enableHdr;
    obj["yuv444"] = p->enableYUV444;
    obj["vsync"] = p->enableVsync;
    obj["framePacing"] = p->framePacing;
    obj["audioOnHost"] = p->playAudioOnHost;
    obj["muteOnFocusLoss"] = p->muteOnFocusLoss;
    obj["gameOptimization"] = p->gameOptimizations;
    obj["quitAfter"] = p->quitAppAfter;
    obj["absoluteMouse"] = p->absoluteMouseMode;
    obj["swapMouseButtons"] = p->swapMouseButtons;
    obj["touchscreenTrackpad"] = !p->absoluteTouchMode;
    obj["reverseScroll"] = p->reverseScrollDirection;
    obj["multiController"] = p->multiController;
    obj["swapFaceButtons"] = p->swapFaceButtons;
    auto comboToStr = [](StreamingPreferences::GamepadCombo c) -> const char* {
        switch (c) {
        case StreamingPreferences::GC_SELECT_START: return "select-start";
        case StreamingPreferences::GC_SELECT_L3: return "select-l3";
        case StreamingPreferences::GC_SELECT_R3: return "select-r3";
        case StreamingPreferences::GC_SELECT_DPAD_DOWN: return "select-down";
        case StreamingPreferences::GC_LB_RB_SELECT: return "lb-rb-select";
        default: return "off";
        }
    };
    obj["guideButtonCombo"] = comboToStr(p->guideButtonCombo);
    obj["touchpadButtonCombo"] = comboToStr(p->touchpadButtonCombo);
    obj["backgroundGamepad"] = p->backgroundGamepad;
    obj["keepAwake"] = p->keepAwake;
    obj["performanceOverlay"] = p->showPerformanceOverlay;
    obj["enableMdns"] = p->enableMdns;

    switch (p->videoCodecConfig) {
    case StreamingPreferences::VCC_FORCE_H264: obj["videoCodec"] = "H.264"; break;
    case StreamingPreferences::VCC_FORCE_HEVC:
    case StreamingPreferences::VCC_FORCE_HEVC_HDR_DEPRECATED: obj["videoCodec"] = "HEVC"; break;
    case StreamingPreferences::VCC_FORCE_AV1: obj["videoCodec"] = "AV1"; break;
    default: obj["videoCodec"] = "auto"; break;
    }

    switch (p->videoDecoderSelection) {
    case StreamingPreferences::VDS_FORCE_HARDWARE: obj["videoDecoder"] = "hardware"; break;
    case StreamingPreferences::VDS_FORCE_SOFTWARE: obj["videoDecoder"] = "software"; break;
    default: obj["videoDecoder"] = "auto"; break;
    }

    switch (p->windowMode) {
    case StreamingPreferences::WM_WINDOWED: obj["displayMode"] = "windowed"; break;
    case StreamingPreferences::WM_FULLSCREEN_DESKTOP: obj["displayMode"] = "borderless"; break;
    default: obj["displayMode"] = "fullscreen"; break;
    }

    switch (p->audioConfig) {
    case StreamingPreferences::AC_51_SURROUND: obj["audioConfig"] = "5.1-surround"; break;
    case StreamingPreferences::AC_71_SURROUND: obj["audioConfig"] = "7.1-surround"; break;
    default: obj["audioConfig"] = "stereo"; break;
    }

    switch (p->captureSysKeysMode) {
    case StreamingPreferences::CSK_OFF: obj["captureSystemKeys"] = "never"; break;
    case StreamingPreferences::CSK_ALWAYS: obj["captureSystemKeys"] = "always"; break;
    default: obj["captureSystemKeys"] = "fullscreen"; break;
    }

    return obj;
}

void Server::applyPrefsPatch(const QJsonObject& patch)
{
    StreamingPreferences* p = StreamingPreferences::get();
    if (patch.contains("width")) p->width = patch["width"].toInt(p->width);
    if (patch.contains("height")) p->height = patch["height"].toInt(p->height);
    if (patch.contains("fps")) p->fps = patch["fps"].toInt(p->fps);
    if (patch.contains("bitrateKbps")) p->bitrateKbps = patch["bitrateKbps"].toInt(p->bitrateKbps);
    if (patch.contains("packetSize")) p->packetSize = patch["packetSize"].toInt(p->packetSize);
    if (patch.contains("hdr")) p->enableHdr = patch["hdr"].toBool(p->enableHdr);
    if (patch.contains("yuv444")) p->enableYUV444 = patch["yuv444"].toBool(p->enableYUV444);
    if (patch.contains("vsync")) p->enableVsync = patch["vsync"].toBool(p->enableVsync);
    if (patch.contains("framePacing")) p->framePacing = patch["framePacing"].toBool(p->framePacing);
    if (patch.contains("audioOnHost")) p->playAudioOnHost = patch["audioOnHost"].toBool(p->playAudioOnHost);
    if (patch.contains("muteOnFocusLoss")) p->muteOnFocusLoss = patch["muteOnFocusLoss"].toBool(p->muteOnFocusLoss);
    if (patch.contains("gameOptimization")) p->gameOptimizations = patch["gameOptimization"].toBool(p->gameOptimizations);
    if (patch.contains("quitAfter")) p->quitAppAfter = patch["quitAfter"].toBool(p->quitAppAfter);
    if (patch.contains("absoluteMouse")) p->absoluteMouseMode = patch["absoluteMouse"].toBool(p->absoluteMouseMode);
    if (patch.contains("swapMouseButtons")) p->swapMouseButtons = patch["swapMouseButtons"].toBool(p->swapMouseButtons);
    if (patch.contains("touchscreenTrackpad")) p->absoluteTouchMode = !patch["touchscreenTrackpad"].toBool(!p->absoluteTouchMode);
    if (patch.contains("reverseScroll")) p->reverseScrollDirection = patch["reverseScroll"].toBool(p->reverseScrollDirection);
    if (patch.contains("multiController")) p->multiController = patch["multiController"].toBool(p->multiController);
    if (patch.contains("swapFaceButtons")) p->swapFaceButtons = patch["swapFaceButtons"].toBool(p->swapFaceButtons);
    auto strToCombo = [](const QString& s) {
        if (s == "select-start") return StreamingPreferences::GC_SELECT_START;
        if (s == "select-l3") return StreamingPreferences::GC_SELECT_L3;
        if (s == "select-r3") return StreamingPreferences::GC_SELECT_R3;
        if (s == "select-down") return StreamingPreferences::GC_SELECT_DPAD_DOWN;
        if (s == "lb-rb-select") return StreamingPreferences::GC_LB_RB_SELECT;
        return StreamingPreferences::GC_OFF;
    };
    if (patch.contains("guideButtonCombo")) p->guideButtonCombo = strToCombo(patch["guideButtonCombo"].toString());
    if (patch.contains("touchpadButtonCombo")) p->touchpadButtonCombo = strToCombo(patch["touchpadButtonCombo"].toString());
    if (patch.contains("backgroundGamepad")) p->backgroundGamepad = patch["backgroundGamepad"].toBool(p->backgroundGamepad);
    if (patch.contains("keepAwake")) p->keepAwake = patch["keepAwake"].toBool(p->keepAwake);
    if (patch.contains("performanceOverlay")) p->showPerformanceOverlay = patch["performanceOverlay"].toBool(p->showPerformanceOverlay);
    if (patch.contains("enableMdns")) p->enableMdns = patch["enableMdns"].toBool(p->enableMdns);

    if (patch.contains("videoCodec")) {
        QString c = patch["videoCodec"].toString();
        if (c == "H.264") p->videoCodecConfig = StreamingPreferences::VCC_FORCE_H264;
        else if (c == "HEVC") p->videoCodecConfig = StreamingPreferences::VCC_FORCE_HEVC;
        else if (c == "AV1") p->videoCodecConfig = StreamingPreferences::VCC_FORCE_AV1;
        else p->videoCodecConfig = StreamingPreferences::VCC_AUTO;
    }
    if (patch.contains("videoDecoder")) {
        QString d = patch["videoDecoder"].toString();
        if (d == "hardware") p->videoDecoderSelection = StreamingPreferences::VDS_FORCE_HARDWARE;
        else if (d == "software") p->videoDecoderSelection = StreamingPreferences::VDS_FORCE_SOFTWARE;
        else p->videoDecoderSelection = StreamingPreferences::VDS_AUTO;
    }
    if (patch.contains("displayMode")) {
        QString m = patch["displayMode"].toString();
        if (m == "windowed") p->windowMode = StreamingPreferences::WM_WINDOWED;
        else if (m == "borderless") p->windowMode = StreamingPreferences::WM_FULLSCREEN_DESKTOP;
        else p->windowMode = StreamingPreferences::WM_FULLSCREEN;
    }
    if (patch.contains("audioConfig")) {
        QString a = patch["audioConfig"].toString();
        if (a == "5.1-surround") p->audioConfig = StreamingPreferences::AC_51_SURROUND;
        else if (a == "7.1-surround") p->audioConfig = StreamingPreferences::AC_71_SURROUND;
        else p->audioConfig = StreamingPreferences::AC_STEREO;
    }
    if (patch.contains("captureSystemKeys")) {
        QString k = patch["captureSystemKeys"].toString();
        if (k == "never") p->captureSysKeysMode = StreamingPreferences::CSK_OFF;
        else if (k == "always") p->captureSysKeysMode = StreamingPreferences::CSK_ALWAYS;
        else p->captureSysKeysMode = StreamingPreferences::CSK_FULLSCREEN;
    }

    p->save();
}

QSharedPointer<NvComputer> Server::findComputer(const QString& uuid) const
{
    for (const auto& c : m_ComputerManager->getComputers()) {
        if (c->uuid == uuid) {
            return c;
        }
    }
    return nullptr;
}

void Server::onLineReceived(QString line)
{
    QJsonParseError parseErr;
    QJsonDocument doc = QJsonDocument::fromJson(line.toUtf8(), &parseErr);
    if (parseErr.error != QJsonParseError::NoError || !doc.isObject()) {
        sendError(QJsonValue::Null, -32700, "Invalid JSON");
        return;
    }

    QJsonObject req = doc.object();
    QJsonValue id = req.value("id");
    QString method = req.value("method").toString();
    QJsonObject params = req.value("params").toObject();
    if (method.isEmpty()) {
        sendError(id, -32600, "Missing method");
        return;
    }

    handleRequest(id, method, params);
}

void Server::onEofReceived()
{
    if (m_Stopping) {
        return;
    }
    m_Stopping = true;
    if (m_ActiveSession != nullptr) {
        m_ActiveSession->interrupt();
    }
    m_ComputerManager->stopPollingAsync();
    QCoreApplication::quit();
}

void Server::handleRequest(const QJsonValue& id, const QString& method, const QJsonObject& params)
{
    if (method == "getHosts") {
        QJsonArray arr;
        for (const auto& c : m_ComputerManager->getComputers()) {
            arr.append(serializeHost(c));
        }
        sendResult(id, arr);
        return;
    }

    if (method == "startPolling") {
        m_ComputerManager->startPolling();
        sendResult(id, true);
        return;
    }

    if (method == "stopPolling") {
        m_ComputerManager->stopPollingAsync();
        sendResult(id, true);
        return;
    }

    if (method == "addHost") {
        QString address = params.value("address").toString().trimmed();
        if (address.isEmpty()) {
            sendError(id, -32602, "address is required");
            return;
        }
        m_ComputerManager->addNewHostManually(address);
        sendResult(id, true);
        return;
    }

    if (method == "renameHost") {
        auto computer = findComputer(params.value("uuid").toString());
        if (!computer) {
            sendError(id, -404, "Host not found");
            return;
        }
        QString name = params.value("name").toString().trimmed();
        if (name.isEmpty()) {
            sendError(id, -32602, "name is required");
            return;
        }
        m_ComputerManager->renameHost(computer, name);
        sendResult(id, true);
        return;
    }

    if (method == "deleteHost") {
        auto computer = findComputer(params.value("uuid").toString());
        if (!computer) {
            sendError(id, -404, "Host not found");
            return;
        }
        m_ComputerManager->deleteHost(computer);
        sendResult(id, true);
        return;
    }

    if (method == "wakeHost") {
        auto computer = findComputer(params.value("uuid").toString());
        if (!computer) {
            sendError(id, -404, "Host not found");
            return;
        }
        sendResult(id, computer->wake());
        return;
    }

    if (method == "pairHost") {
        auto computer = findComputer(params.value("uuid").toString());
        if (!computer) {
            sendError(id, -404, "Host not found");
            return;
        }
        QString pin = params.value("pin").toString().trimmed();
        if (pin.isEmpty()) {
            pin = m_ComputerManager->generatePinString();
        }
        m_ComputerManager->pairHost(computer, pin);
        QJsonObject res;
        res["pin"] = pin;
        sendResult(id, res);
        return;
    }

    if (method == "listApps") {
        auto computer = findComputer(params.value("uuid").toString());
        if (!computer) {
            sendError(id, -404, "Host not found");
            return;
        }
        bool includeHidden = params.value("includeHidden").toBool(false);
        QVector<NvApp> copy;
        {
            QReadLocker lock(&computer->lock);
            copy = computer->appList;
        }
        QJsonArray arr;
        for (NvApp& app : copy) {
            if (!includeHidden && app.hidden) {
                continue;
            }
            arr.append(serializeApp(computer, app, true));
        }
        sendResult(id, arr);
        return;
    }

    if (method == "setAppHidden") {
        auto computer = findComputer(params.value("uuid").toString());
        if (!computer) {
            sendError(id, -404, "Host not found");
            return;
        }
        int appId = params.value("appId").toInt();
        bool hidden = params.value("hidden").toBool();
        {
            QWriteLocker lock(&computer->lock);
            for (NvApp& app : computer->appList) {
                if (app.id == appId) {
                    app.hidden = hidden;
                    break;
                }
            }
        }
        m_ComputerManager->clientSideAttributeUpdated(computer);
        sendResult(id, true);
        return;
    }

    if (method == "setAppDirectLaunch") {
        auto computer = findComputer(params.value("uuid").toString());
        if (!computer) {
            sendError(id, -404, "Host not found");
            return;
        }
        int appId = params.value("appId").toInt();
        bool directLaunch = params.value("directLaunch").toBool();
        {
            QWriteLocker lock(&computer->lock);
            for (NvApp& app : computer->appList) {
                app.directLaunch = (app.id == appId) ? directLaunch : false;
            }
        }
        m_ComputerManager->clientSideAttributeUpdated(computer);
        sendResult(id, true);
        return;
    }

    if (method == "quitApp") {
        auto computer = findComputer(params.value("uuid").toString());
        if (!computer) {
            sendError(id, -404, "Host not found");
            return;
        }
        m_ComputerManager->quitRunningApp(computer);
        sendResult(id, true);
        return;
    }

    if (method == "getPrefs") {
        sendResult(id, serializePrefs());
        return;
    }

    if (method == "setPrefs") {
        applyPrefsPatch(params);
        sendResult(id, serializePrefs());
        return;
    }

    if (method == "startStream") {
        if (m_ActiveSession != nullptr) {
            sendError(id, -409, "A streaming session is already active");
            return;
        }
        auto computer = findComputer(params.value("uuid").toString());
        if (!computer) {
            sendError(id, -404, "Host not found");
            return;
        }
        int appId = params.value("appId").toInt();
        NvApp targetApp;
        bool found = false;
        {
            QReadLocker lock(&computer->lock);
            for (const NvApp& app : computer->appList) {
                if (app.id == appId) {
                    targetApp = app;
                    found = true;
                    break;
                }
            }
        }
        if (!found) {
            sendError(id, -404, "App not found");
            return;
        }

        if (params.contains("prefs") && params.value("prefs").isObject()) {
            applyPrefsPatch(params.value("prefs").toObject());
        }

        Session* session = new Session(computer, targetApp, StreamingPreferences::get());
        m_ActiveSession = session;

        connect(session, &Session::stageStarting, this, &Server::onStreamStageStarting);
        connect(session, &Session::stageFailed, this, &Server::onStreamStageFailed);
        connect(session, &Session::connectionStarted, this, &Server::onStreamConnectionStarted);
        connect(session, &Session::windowReady, this, &Server::onStreamWindowReady);
        connect(session, &Session::displayLaunchError, this, &Server::onStreamDisplayLaunchError);
        connect(session, &Session::quitStarting, this, &Server::onStreamQuitStarting);
        connect(session, &Session::sessionFinished, this, &Server::onStreamSessionFinished);

        if (!session->initialize(nullptr)) {
            m_ActiveSession = nullptr;
            session->deleteLater();
            sendError(id, -500, "Failed to initialize streaming session");
            return;
        }

        sendResult(id, true);

        // Run session->start() after returning the RPC response
        QTimer::singleShot(0, this, [this, session]() {
            if (m_ActiveSession == session) {
                session->start();
            }
        });
        return;
    }

    if (method == "shutdown") {
        sendResult(id, true);
        onEofReceived();
        return;
    }

    sendError(id, -32601, QStringLiteral("Unknown method: %1").arg(method));
}

void Server::onComputerStateChanged(QSharedPointer<NvComputer> computer)
{
    sendEvent("hostChanged", serializeHost(computer));
}

void Server::onPairingCompleted(QSharedPointer<NvComputer> computer, QString error)
{
    QJsonObject payload;
    payload["uuid"] = computer ? computer->uuid : QString();
    payload["error"] = error;
    sendEvent("pairResult", payload);
}

void Server::onComputerAddCompleted(QVariant success, QVariant detectedPortBlocking)
{
    QJsonObject payload;
    payload["success"] = success.toBool();
    payload["detectedPortBlocking"] = detectedPortBlocking.toBool();
    sendEvent("addHostResult", payload);
}

void Server::onQuitAppCompleted(QVariant error)
{
    QJsonObject payload;
    payload["error"] = error.toString();
    sendEvent("quitAppResult", payload);
}

void Server::onBoxArtLoadComplete(QSharedPointer<NvComputer> computer, NvApp app, QUrl image)
{
    QString dataUrl = readBoxArtDataUrl(image);
    if (dataUrl.isEmpty()) {
        return;
    }
    QJsonObject payload;
    payload["uuid"] = computer ? computer->uuid : QString();
    payload["appId"] = app.id;
    payload["dataUrl"] = dataUrl;
    sendEvent("boxArtLoaded", payload);
}

void Server::onStreamStageStarting(QString stage)
{
    QJsonObject payload;
    payload["stage"] = stage;
    sendEvent("streamStage", payload);
}

void Server::onStreamStageFailed(QString stage, int errorCode, QString failingPorts)
{
    QJsonObject payload;
    payload["stage"] = stage;
    payload["errorCode"] = errorCode;
    payload["failingPorts"] = failingPorts;
    sendEvent("streamFailed", payload);
}

void Server::onStreamConnectionStarted()
{
    sendEvent("streamStarted", QJsonObject());
}

void Server::onStreamWindowReady()
{
    sendEvent("streamWindowReady", QJsonObject());
}

void Server::onStreamDisplayLaunchError(QString text)
{
    QJsonObject payload;
    payload["text"] = text;
    sendEvent("streamError", payload);
}

void Server::onStreamQuitStarting()
{
    sendEvent("streamQuitStarting", QJsonObject());
}

void Server::onStreamSessionFinished(int portTestResult)
{
    Session* finished = m_ActiveSession;
    m_ActiveSession = nullptr;
    if (finished != nullptr) {
        finished->deleteLater();
    }

    QJsonObject payload;
    payload["portTestResult"] = portTestResult;
    sendEvent("streamFinished", payload);
}

} // namespace CliRpc
