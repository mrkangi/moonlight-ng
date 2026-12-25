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
#include <QScopedPointer>
#include <QSettings>
#include <QTimer>
#include <QUrl>
#include <QWriteLocker>

#include <stdio.h>

namespace CliRpc
{

namespace
{

const char* comboToStr(StreamingPreferences::GamepadCombo c)
{
    switch (c) {
    case StreamingPreferences::GC_SELECT_START: return "select-start";
    case StreamingPreferences::GC_SELECT_L3: return "select-l3";
    case StreamingPreferences::GC_SELECT_R3: return "select-r3";
    case StreamingPreferences::GC_SELECT_DPAD_DOWN: return "select-down";
    case StreamingPreferences::GC_LB_RB_SELECT: return "lb-rb-select";
    default: return "off";
    }
}

StreamingPreferences::GamepadCombo strToCombo(const QString& s)
{
    if (s == "select-start") return StreamingPreferences::GC_SELECT_START;
    if (s == "select-l3") return StreamingPreferences::GC_SELECT_L3;
    if (s == "select-r3") return StreamingPreferences::GC_SELECT_R3;
    if (s == "select-down") return StreamingPreferences::GC_SELECT_DPAD_DOWN;
    if (s == "lb-rb-select") return StreamingPreferences::GC_LB_RB_SELECT;
    return StreamingPreferences::GC_OFF;
}

const char* windowModeToStr(StreamingPreferences::WindowMode m)
{
    switch (m) {
    case StreamingPreferences::WM_WINDOWED: return "windowed";
    case StreamingPreferences::WM_FULLSCREEN_DESKTOP: return "borderless";
    default: return "fullscreen";
    }
}

StreamingPreferences::WindowMode strToWindowMode(const QString& s)
{
    if (s == "windowed") return StreamingPreferences::WM_WINDOWED;
    if (s == "borderless") return StreamingPreferences::WM_FULLSCREEN_DESKTOP;
    return StreamingPreferences::WM_FULLSCREEN;
}

const char* uiDisplayModeToStr(StreamingPreferences::UIDisplayMode m)
{
    switch (m) {
    case StreamingPreferences::UI_MAXIMIZED: return "maximized";
    case StreamingPreferences::UI_FULLSCREEN: return "fullscreen";
    default: return "windowed";
    }
}

StreamingPreferences::UIDisplayMode strToUiDisplayMode(const QString& s)
{
    if (s == "maximized") return StreamingPreferences::UI_MAXIMIZED;
    if (s == "fullscreen") return StreamingPreferences::UI_FULLSCREEN;
    return StreamingPreferences::UI_WINDOWED;
}

const char* rendererToStr(StreamingPreferences::RendererSelection r)
{
    switch (r) {
    case StreamingPreferences::RS_VULKAN: return "vulkan";
    case StreamingPreferences::RS_METAL: return "metal";
    case StreamingPreferences::RS_AVSBDL: return "avsb";
    default: return "auto";
    }
}

StreamingPreferences::RendererSelection strToRenderer(const QString& s)
{
    if (s == "vulkan") return StreamingPreferences::RS_VULKAN;
    if (s == "metal") return StreamingPreferences::RS_METAL;
    if (s == "avsb") return StreamingPreferences::RS_AVSBDL;
    return StreamingPreferences::RS_AUTO;
}

const char* languageToStr(StreamingPreferences::Language l)
{
    switch (l) {
    case StreamingPreferences::LANG_EN: return "en";
    case StreamingPreferences::LANG_FR: return "fr";
    case StreamingPreferences::LANG_ZH_CN: return "zh-CN";
    case StreamingPreferences::LANG_DE: return "de";
    case StreamingPreferences::LANG_NB_NO: return "nb-NO";
    case StreamingPreferences::LANG_RU: return "ru";
    case StreamingPreferences::LANG_ES: return "es";
    case StreamingPreferences::LANG_JA: return "ja";
    case StreamingPreferences::LANG_VI: return "vi";
    case StreamingPreferences::LANG_TH: return "th";
    case StreamingPreferences::LANG_KO: return "ko";
    case StreamingPreferences::LANG_HU: return "hu";
    case StreamingPreferences::LANG_NL: return "nl";
    case StreamingPreferences::LANG_SV: return "sv";
    case StreamingPreferences::LANG_TR: return "tr";
    case StreamingPreferences::LANG_UK: return "uk";
    case StreamingPreferences::LANG_ZH_TW: return "zh-TW";
    case StreamingPreferences::LANG_PT: return "pt";
    case StreamingPreferences::LANG_PT_BR: return "pt-BR";
    case StreamingPreferences::LANG_EL: return "el";
    case StreamingPreferences::LANG_IT: return "it";
    case StreamingPreferences::LANG_HI: return "hi";
    case StreamingPreferences::LANG_PL: return "pl";
    case StreamingPreferences::LANG_CS: return "cs";
    case StreamingPreferences::LANG_HE: return "he";
    case StreamingPreferences::LANG_CKB: return "ckb";
    case StreamingPreferences::LANG_LT: return "lt";
    case StreamingPreferences::LANG_ET: return "et";
    case StreamingPreferences::LANG_BG: return "bg";
    case StreamingPreferences::LANG_EO: return "eo";
    case StreamingPreferences::LANG_TA: return "ta";
    default: return "auto";
    }
}

StreamingPreferences::Language strToLanguage(const QString& s)
{
    if (s == "en") return StreamingPreferences::LANG_EN;
    if (s == "fr") return StreamingPreferences::LANG_FR;
    if (s == "zh-CN") return StreamingPreferences::LANG_ZH_CN;
    if (s == "de") return StreamingPreferences::LANG_DE;
    if (s == "nb-NO") return StreamingPreferences::LANG_NB_NO;
    if (s == "ru") return StreamingPreferences::LANG_RU;
    if (s == "es") return StreamingPreferences::LANG_ES;
    if (s == "ja") return StreamingPreferences::LANG_JA;
    if (s == "vi") return StreamingPreferences::LANG_VI;
    if (s == "th") return StreamingPreferences::LANG_TH;
    if (s == "ko") return StreamingPreferences::LANG_KO;
    if (s == "hu") return StreamingPreferences::LANG_HU;
    if (s == "nl") return StreamingPreferences::LANG_NL;
    if (s == "sv") return StreamingPreferences::LANG_SV;
    if (s == "tr") return StreamingPreferences::LANG_TR;
    if (s == "uk") return StreamingPreferences::LANG_UK;
    if (s == "zh-TW") return StreamingPreferences::LANG_ZH_TW;
    if (s == "pt") return StreamingPreferences::LANG_PT;
    if (s == "pt-BR") return StreamingPreferences::LANG_PT_BR;
    if (s == "el") return StreamingPreferences::LANG_EL;
    if (s == "it") return StreamingPreferences::LANG_IT;
    if (s == "hi") return StreamingPreferences::LANG_HI;
    if (s == "pl") return StreamingPreferences::LANG_PL;
    if (s == "cs") return StreamingPreferences::LANG_CS;
    if (s == "he") return StreamingPreferences::LANG_HE;
    if (s == "ckb") return StreamingPreferences::LANG_CKB;
    if (s == "lt") return StreamingPreferences::LANG_LT;
    if (s == "et") return StreamingPreferences::LANG_ET;
    if (s == "bg") return StreamingPreferences::LANG_BG;
    if (s == "eo") return StreamingPreferences::LANG_EO;
    if (s == "ta") return StreamingPreferences::LANG_TA;
    return StreamingPreferences::LANG_AUTO;
}

bool isGlobalOnlyKey(const QString& key)
{
    return key == "host.enableMdns"
           || key == "shell.displayMode"
           || key == "ui.nativeDisplayMode"
           || key == "app.language"
           || key == "ui.connectionWarnings"
           || key == "ui.configurationWarnings"
           || key == "ui.richPresence"
           || key == "status.gamepad"
           || key == "shell.moonlightPath"
           || key == "action.resetDefaults";
}

QJsonObject loadHostOverrides(const QString& hostId)
{
    if (hostId.isEmpty()) {
        return QJsonObject();
    }
    QSettings settings;
    QString raw = settings.value(QStringLiteral("hostOverridesJson/%1").arg(hostId)).toString();
    if (raw.isEmpty()) {
        return QJsonObject();
    }
    QJsonParseError err;
    QJsonDocument doc = QJsonDocument::fromJson(raw.toUtf8(), &err);
    return (err.error == QJsonParseError::NoError && doc.isObject()) ? doc.object() : QJsonObject();
}

void saveHostOverrides(const QString& hostId, const QJsonObject& obj)
{
    if (hostId.isEmpty()) {
        return;
    }
    QSettings settings;
    QString key = QStringLiteral("hostOverridesJson/%1").arg(hostId);
    if (obj.isEmpty()) {
        settings.remove(key);
    } else {
        settings.setValue(key, QString::fromUtf8(QJsonDocument(obj).toJson(QJsonDocument::Compact)));
    }
}

void removeHostOverrides(const QString& hostId)
{
    if (hostId.isEmpty()) {
        return;
    }
    QSettings settings;
    settings.remove(QStringLiteral("hostOverridesJson/%1").arg(hostId));
}

QJsonObject serializeSchemaValues(const StreamingPreferences* p)
{
    QJsonObject values;
    values["video.resolution"] = QStringLiteral("%1x%2").arg(p->width).arg(p->height);
    values["video.fps"] = p->fps;
    values["video.bitrateKbps"] = p->bitrateKbps;
    values["video.unlockBitrate"] = p->unlockBitrate;
    values["video.autoAdjustBitrate"] = p->autoAdjustBitrate;
    switch (p->videoCodecConfig) {
    case StreamingPreferences::VCC_FORCE_H264: values["video.codec"] = "H.264"; break;
    case StreamingPreferences::VCC_FORCE_HEVC:
    case StreamingPreferences::VCC_FORCE_HEVC_HDR_DEPRECATED: values["video.codec"] = "HEVC"; break;
    case StreamingPreferences::VCC_FORCE_AV1: values["video.codec"] = "AV1"; break;
    default: values["video.codec"] = "auto"; break;
    }
    values["video.hdr"] = p->enableHdr;
    values["video.yuv444"] = p->enableYUV444;
    values["video.displayMode"] = windowModeToStr(p->windowMode);
    values["video.vsync"] = p->enableVsync;
    values["video.framePacing"] = p->framePacing;

    switch (p->audioConfig) {
    case StreamingPreferences::AC_51_SURROUND: values["audio.config"] = "5.1-surround"; break;
    case StreamingPreferences::AC_71_SURROUND: values["audio.config"] = "7.1-surround"; break;
    default: values["audio.config"] = "stereo"; break;
    }
    values["audio.onHost"] = p->playAudioOnHost;
    values["audio.muteOnFocusLoss"] = p->muteOnFocusLoss;

    values["host.enableMdns"] = p->enableMdns;
    values["host.gameOptimizations"] = p->gameOptimizations;
    values["host.quitAppAfter"] = p->quitAppAfter;
    values["host.keepAwake"] = p->keepAwake;

    values["ui.nativeDisplayMode"] = uiDisplayModeToStr(p->uiDisplayMode);
    values["app.language"] = languageToStr(p->language);
    values["ui.showPerformanceOverlay"] = p->showPerformanceOverlay;
    values["ui.connectionWarnings"] = p->connectionWarnings;
    values["ui.configurationWarnings"] = p->configurationWarnings;
    values["ui.richPresence"] = p->richPresence;

    values["input.absoluteMouse"] = p->absoluteMouseMode;
    values["input.swapMouseButtons"] = p->swapMouseButtons;
    values["input.touchscreenTrackpad"] = !p->absoluteTouchMode;
    values["input.reverseScroll"] = p->reverseScrollDirection;
    switch (p->captureSysKeysMode) {
    case StreamingPreferences::CSK_OFF: values["input.captureSystemKeys"] = "never"; break;
    case StreamingPreferences::CSK_ALWAYS: values["input.captureSystemKeys"] = "always"; break;
    default: values["input.captureSystemKeys"] = "fullscreen"; break;
    }

    values["gamepad.multiController"] = p->multiController;
    values["gamepad.swapFaceButtons"] = p->swapFaceButtons;
    values["gamepad.gamepadMouse"] = p->gamepadMouse;
    values["gamepad.backgroundGamepad"] = p->backgroundGamepad;
    values["gamepad.guideButtonCombo"] = comboToStr(p->guideButtonCombo);
    values["gamepad.touchpadButtonCombo"] = comboToStr(p->touchpadButtonCombo);

    switch (p->videoDecoderSelection) {
    case StreamingPreferences::VDS_FORCE_HARDWARE: values["video.decoder"] = "hardware"; break;
    case StreamingPreferences::VDS_FORCE_SOFTWARE: values["video.decoder"] = "software"; break;
    default: values["video.decoder"] = "auto"; break;
    }
    values["video.renderer"] = rendererToStr(p->rendererSelection);
    values["network.packetSize"] = p->packetSize;
    values["network.detectNetworkBlocking"] = p->detectNetworkBlocking;
    return values;
}

bool applySingleKeyToPrefs(StreamingPreferences* p, const QString& key, const QJsonValue& value, QString* errorOut)
{
    if (key == "video.resolution") {
        QStringList parts = value.toString().split('x');
        if (parts.size() != 2) {
            if (errorOut) *errorOut = QStringLiteral("Invalid resolution format");
            return false;
        }
        bool okW = false, okH = false;
        int w = parts[0].toInt(&okW);
        int h = parts[1].toInt(&okH);
        if (!okW || !okH || w <= 0 || h <= 0) {
            if (errorOut) *errorOut = QStringLiteral("Invalid resolution value");
            return false;
        }
        p->width = w;
        p->height = h;
    } else if (key == "video.fps") {
        int fps = value.toInt(p->fps);
        if (fps > 0) p->fps = fps;
    } else if (key == "video.bitrateKbps") {
        int cap = p->unlockBitrate ? 500000 : 150000;
        p->bitrateKbps = qBound(500, value.toInt(p->bitrateKbps), cap);
    } else if (key == "video.unlockBitrate") {
        p->unlockBitrate = value.toBool(p->unlockBitrate);
        if (!p->unlockBitrate && p->bitrateKbps > 150000) {
            p->bitrateKbps = 150000;
        }
    } else if (key == "video.autoAdjustBitrate") {
        p->autoAdjustBitrate = value.toBool(p->autoAdjustBitrate);
    } else if (key == "video.codec") {
        QString c = value.toString();
        if (c == "H.264") p->videoCodecConfig = StreamingPreferences::VCC_FORCE_H264;
        else if (c == "HEVC") p->videoCodecConfig = StreamingPreferences::VCC_FORCE_HEVC;
        else if (c == "AV1") p->videoCodecConfig = StreamingPreferences::VCC_FORCE_AV1;
        else p->videoCodecConfig = StreamingPreferences::VCC_AUTO;
    } else if (key == "video.hdr") {
        p->enableHdr = value.toBool(p->enableHdr);
    } else if (key == "video.yuv444") {
        p->enableYUV444 = value.toBool(p->enableYUV444);
    } else if (key == "video.displayMode") {
        p->windowMode = strToWindowMode(value.toString());
    } else if (key == "video.vsync") {
        p->enableVsync = value.toBool(p->enableVsync);
    } else if (key == "video.framePacing") {
        p->framePacing = value.toBool(p->framePacing);
    } else if (key == "audio.config") {
        QString a = value.toString();
        if (a == "5.1-surround") p->audioConfig = StreamingPreferences::AC_51_SURROUND;
        else if (a == "7.1-surround") p->audioConfig = StreamingPreferences::AC_71_SURROUND;
        else p->audioConfig = StreamingPreferences::AC_STEREO;
    } else if (key == "audio.onHost") {
        p->playAudioOnHost = value.toBool(p->playAudioOnHost);
    } else if (key == "audio.muteOnFocusLoss") {
        p->muteOnFocusLoss = value.toBool(p->muteOnFocusLoss);
    } else if (key == "host.enableMdns") {
        p->enableMdns = value.toBool(p->enableMdns);
    } else if (key == "host.gameOptimizations") {
        p->gameOptimizations = value.toBool(p->gameOptimizations);
    } else if (key == "host.quitAppAfter") {
        p->quitAppAfter = value.toBool(p->quitAppAfter);
    } else if (key == "host.keepAwake") {
        p->keepAwake = value.toBool(p->keepAwake);
    } else if (key == "ui.nativeDisplayMode") {
        p->uiDisplayMode = strToUiDisplayMode(value.toString());
    } else if (key == "app.language") {
        p->language = strToLanguage(value.toString());
    } else if (key == "ui.showPerformanceOverlay") {
        p->showPerformanceOverlay = value.toBool(p->showPerformanceOverlay);
    } else if (key == "ui.connectionWarnings") {
        p->connectionWarnings = value.toBool(p->connectionWarnings);
    } else if (key == "ui.configurationWarnings") {
        p->configurationWarnings = value.toBool(p->configurationWarnings);
    } else if (key == "ui.richPresence") {
        p->richPresence = value.toBool(p->richPresence);
    } else if (key == "input.absoluteMouse") {
        p->absoluteMouseMode = value.toBool(p->absoluteMouseMode);
    } else if (key == "input.swapMouseButtons") {
        p->swapMouseButtons = value.toBool(p->swapMouseButtons);
    } else if (key == "input.touchscreenTrackpad") {
        p->absoluteTouchMode = !value.toBool(!p->absoluteTouchMode);
    } else if (key == "input.reverseScroll") {
        p->reverseScrollDirection = value.toBool(p->reverseScrollDirection);
    } else if (key == "input.captureSystemKeys") {
        QString k = value.toString();
        if (k == "never") p->captureSysKeysMode = StreamingPreferences::CSK_OFF;
        else if (k == "always") p->captureSysKeysMode = StreamingPreferences::CSK_ALWAYS;
        else p->captureSysKeysMode = StreamingPreferences::CSK_FULLSCREEN;
    } else if (key == "gamepad.multiController") {
        p->multiController = value.toBool(p->multiController);
    } else if (key == "gamepad.swapFaceButtons") {
        p->swapFaceButtons = value.toBool(p->swapFaceButtons);
    } else if (key == "gamepad.gamepadMouse") {
        p->gamepadMouse = value.toBool(p->gamepadMouse);
    } else if (key == "gamepad.backgroundGamepad") {
        p->backgroundGamepad = value.toBool(p->backgroundGamepad);
    } else if (key == "gamepad.guideButtonCombo") {
        p->guideButtonCombo = strToCombo(value.toString());
    } else if (key == "gamepad.touchpadButtonCombo") {
        p->touchpadButtonCombo = strToCombo(value.toString());
    } else if (key == "video.decoder") {
        QString d = value.toString();
        if (d == "hardware") p->videoDecoderSelection = StreamingPreferences::VDS_FORCE_HARDWARE;
        else if (d == "software") p->videoDecoderSelection = StreamingPreferences::VDS_FORCE_SOFTWARE;
        else p->videoDecoderSelection = StreamingPreferences::VDS_AUTO;
    } else if (key == "video.renderer") {
        p->rendererSelection = strToRenderer(value.toString());
    } else if (key == "network.packetSize") {
        p->packetSize = qBound(0, value.toInt(p->packetSize), 1392);
    } else if (key == "network.detectNetworkBlocking") {
        p->detectNetworkBlocking = value.toBool(p->detectNetworkBlocking);
    } else {
        if (errorOut) *errorOut = QStringLiteral("Unknown setting key: %1").arg(key);
        return false;
    }
    return true;
}

void applyOverridesToPrefs(StreamingPreferences* p, const QJsonObject& overrides)
{
    // Apply unlockBitrate before bitrateKbps so high overridden bitrates aren't prematurely clamped.
    if (overrides.contains("video.unlockBitrate")) {
        applySingleKeyToPrefs(p, QStringLiteral("video.unlockBitrate"), overrides.value("video.unlockBitrate"), nullptr);
    }
    for (auto it = overrides.constBegin(); it != overrides.constEnd(); ++it) {
        if (it.key() == "video.unlockBitrate" || isGlobalOnlyKey(it.key())) {
            continue;
        }
        applySingleKeyToPrefs(p, it.key(), it.value(), nullptr);
    }
}

} // namespace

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

QJsonObject Server::buildSettingsSchema(const QString& hostId) const
{
    QFile file(QStringLiteral(":/data/settings-schema.pc.json"));
    if (!file.open(QIODevice::ReadOnly)) {
        return QJsonObject();
    }
    QJsonParseError err;
    QJsonDocument doc = QJsonDocument::fromJson(file.readAll(), &err);
    if (err.error != QJsonParseError::NoError || !doc.isObject()) {
        return QJsonObject();
    }

    const bool isHostMode = !hostId.isEmpty();
    StreamingPreferences* globalPrefs = StreamingPreferences::get();
    QJsonObject globalValues = serializeSchemaValues(globalPrefs);

    QScopedPointer<StreamingPreferences> hostPrefsCopy;
    QJsonObject overrides;
    const StreamingPreferences* effectivePrefs = globalPrefs;
    QJsonObject effectiveValues = globalValues;
    if (isHostMode) {
        overrides = loadHostOverrides(hostId);
        hostPrefsCopy.reset(globalPrefs->clone());
        applyOverridesToPrefs(hostPrefsCopy.data(), overrides);
        effectivePrefs = hostPrefsCopy.data();
        effectiveValues = serializeSchemaValues(effectivePrefs);
    }

    QString resStr = QStringLiteral("%1x%2").arg(effectivePrefs->width).arg(effectivePrefs->height);
    QJsonObject schema = doc.object();
    QJsonArray cats = schema.value("categories").toArray();
    QJsonArray outCats;
    for (int ci = 0; ci < cats.size(); ++ci) {
        QJsonObject cat = cats[ci].toObject();
        QJsonArray groups = cat.value("groups").toArray();
        QJsonArray outGroups;
        for (int gi = 0; gi < groups.size(); ++gi) {
            QJsonObject grp = groups[gi].toObject();
            QJsonArray items = grp.value("items").toArray();
            QJsonArray outItems;
            for (int ii = 0; ii < items.size(); ++ii) {
                QJsonObject item = items[ii].toObject();
                QString key = item.value("key").toString();
                QString type = item.value("type").toString();
                if (isHostMode && (item.value("scope").toString() == "global" || isGlobalOnlyKey(key) || type == "status" || type == "action")) {
                    continue;
                }
                if (effectiveValues.contains(key)) {
                    item["value"] = effectiveValues.value(key);
                    if (isHostMode) {
                        item["defaultValue"] = globalValues.value(key);
                        item["overridden"] = overrides.contains(key);
                    }
                }
                if (key == "video.bitrateKbps") {
                    item["max"] = effectivePrefs->unlockBitrate ? 500000 : 150000;
                } else if (key == "video.recommendedFullScreenMode") {
                    QString rec = effectivePrefs->recommendedFullScreenMode == StreamingPreferences::WM_FULLSCREEN_DESKTOP
                                      ? QStringLiteral("无边框全屏")
                                      : (effectivePrefs->recommendedFullScreenMode == StreamingPreferences::WM_WINDOWED
                                             ? QStringLiteral("窗口")
                                             : QStringLiteral("独占全屏"));
                    item["valueText"] = rec;
                } else if (key == "video.resolution") {
                    QJsonArray opts = item.value("options").toArray();
                    bool found = false;
                    for (const auto& ov : opts) {
                        if (ov.toObject().value("value").toString() == resStr) {
                            found = true;
                            break;
                        }
                    }
                    if (!found) {
                        QJsonObject customOpt;
                        customOpt["value"] = resStr;
                        customOpt["label"] = QStringLiteral("%1 (自定义)").arg(resStr);
                        opts.append(customOpt);
                        item["options"] = opts;
                    }
                } else if (key == "video.fps") {
                    QJsonArray opts = item.value("options").toArray();
                    bool found = false;
                    for (const auto& ov : opts) {
                        if (ov.toObject().value("value").toInt() == effectivePrefs->fps) {
                            found = true;
                            break;
                        }
                    }
                    if (!found) {
                        QJsonObject customOpt;
                        customOpt["value"] = effectivePrefs->fps;
                        customOpt["label"] = QStringLiteral("%1 FPS (自定义)").arg(effectivePrefs->fps);
                        opts.append(customOpt);
                        item["options"] = opts;
                    }
                }
                outItems.append(item);
            }
            if (!outItems.isEmpty()) {
                grp["items"] = outItems;
                outGroups.append(grp);
            }
        }
        if (!outGroups.isEmpty()) {
            cat["groups"] = outGroups;
            outCats.append(cat);
        }
    }
    schema["categories"] = outCats;
    return schema;
}

QJsonObject Server::applySettingItem(const QString& key, const QJsonValue& value, const QString& hostId)
{
    StreamingPreferences* globalPrefs = StreamingPreferences::get();
    QJsonObject res;
    res["ok"] = true;
    QJsonObject patch;
    QJsonObject schemaUpdates;

    if (!hostId.isEmpty()) {
        if (isGlobalOnlyKey(key)) {
            res["ok"] = false;
            res["error"] = QStringLiteral("Setting is global-only: %1").arg(key);
            return res;
        }
        QJsonObject globalValues = serializeSchemaValues(globalPrefs);
        QJsonObject overrides = loadHostOverrides(hostId);
        QScopedPointer<StreamingPreferences> copy(globalPrefs->clone());
        applyOverridesToPrefs(copy.data(), overrides);

        QString errMsg;
        if (!applySingleKeyToPrefs(copy.data(), key, value, &errMsg)) {
            res["ok"] = false;
            res["error"] = errMsg;
            return res;
        }
        QJsonObject effectiveValues = serializeSchemaValues(copy.data());
        QJsonValue newVal = effectiveValues.value(key);
        bool overridden = (newVal != globalValues.value(key));
        if (overridden) {
            overrides[key] = newVal;
        } else {
            overrides.remove(key);
        }
        if (key == "video.unlockBitrate") {
            QJsonObject brUpd;
            brUpd["max"] = copy->unlockBitrate ? 500000 : 150000;
            schemaUpdates["video.bitrateKbps"] = brUpd;
            if (!copy->unlockBitrate) {
                patch["video.bitrateKbps"] = copy->bitrateKbps;
                if (copy->bitrateKbps != globalPrefs->bitrateKbps) {
                    overrides["video.bitrateKbps"] = copy->bitrateKbps;
                } else {
                    overrides.remove("video.bitrateKbps");
                }
            }
        }
        saveHostOverrides(hostId, overrides);
        res["overridden"] = overridden;
        patch[key] = newVal;
        res["patch"] = patch;
        if (!schemaUpdates.isEmpty()) res["schemaUpdates"] = schemaUpdates;
        return res;
    }

    if (key == "shell.displayMode" || key == "shell.moonlightPath") {
        if (key == "shell.moonlightPath") {
            res["restartRequired"] = true;
        }
        return res;
    }

    QString errMsg;
    if (!applySingleKeyToPrefs(globalPrefs, key, value, &errMsg)) {
        res["ok"] = false;
        res["error"] = errMsg;
        return res;
    }

    if (key == "video.unlockBitrate") {
        QJsonObject brUpd;
        brUpd["max"] = globalPrefs->unlockBitrate ? 500000 : 150000;
        schemaUpdates["video.bitrateKbps"] = brUpd;
        if (!globalPrefs->unlockBitrate) {
            patch["video.bitrateKbps"] = globalPrefs->bitrateKbps;
        }
    } else if (key == "host.enableMdns") {
        res["restartRequired"] = true;
    } else if (key == "app.language") {
        globalPrefs->retranslate();
    }

    globalPrefs->save();
    if (!patch.isEmpty()) res["patch"] = patch;
    if (!schemaUpdates.isEmpty()) res["schemaUpdates"] = schemaUpdates;
    return res;
}

QJsonObject Server::resetSettingItem(const QString& key, const QString& hostId)
{
    QJsonObject res;
    if (hostId.isEmpty() || key.isEmpty()) {
        res["ok"] = false;
        res["error"] = QStringLiteral("hostId and key are required");
        return res;
    }
    QJsonObject overrides = loadHostOverrides(hostId);
    overrides.remove(key);
    saveHostOverrides(hostId, overrides);

    StreamingPreferences* globalPrefs = StreamingPreferences::get();
    QJsonObject globalValues = serializeSchemaValues(globalPrefs);
    QJsonObject patch;
    if (globalValues.contains(key)) {
        patch[key] = globalValues.value(key);
    }
    QJsonObject schemaUpdates;
    if (key == "video.unlockBitrate") {
        QJsonObject brUpd;
        brUpd["max"] = globalPrefs->unlockBitrate ? 500000 : 150000;
        schemaUpdates["video.bitrateKbps"] = brUpd;
    }
    res["ok"] = true;
    res["overridden"] = false;
    if (!patch.isEmpty()) res["patch"] = patch;
    if (!schemaUpdates.isEmpty()) res["schemaUpdates"] = schemaUpdates;
    res["toast"] = QStringLiteral("已恢复全局默认");
    return res;
}

QJsonObject Server::clearHostSettings(const QString& hostId)
{
    QJsonObject res;
    if (hostId.isEmpty()) {
        res["ok"] = false;
        res["error"] = QStringLiteral("hostId is required");
        return res;
    }
    removeHostOverrides(hostId);
    res["ok"] = true;
    res["toast"] = QStringLiteral("已恢复全部全局设置");
    return res;
}

QJsonObject Server::handleSettingAction(const QString& actionId, const QString& hostId)
{
    Q_UNUSED(hostId);
    QJsonObject res;
    if (actionId == "resetDefaults") {
        StreamingPreferences* p = StreamingPreferences::get();
        p->width = 1920;
        p->height = 1080;
        p->fps = 60;
        p->enableYUV444 = false;
        p->bitrateKbps = StreamingPreferences::getDefaultBitrate(p->width, p->height, p->fps, p->enableYUV444);
        p->unlockBitrate = false;
        p->autoAdjustBitrate = true;
        p->enableVsync = true;
        p->gameOptimizations = true;
        p->playAudioOnHost = false;
        p->multiController = true;
        p->enableMdns = true;
        p->quitAppAfter = false;
        p->absoluteMouseMode = false;
        p->absoluteTouchMode = true;
        p->framePacing = false;
        p->connectionWarnings = true;
        p->configurationWarnings = true;
        p->richPresence = true;
        p->gamepadMouse = true;
        p->detectNetworkBlocking = true;
        p->showPerformanceOverlay = false;
        p->packetSize = 0;
        p->swapMouseButtons = false;
        p->muteOnFocusLoss = false;
        p->backgroundGamepad = false;
        p->reverseScrollDirection = false;
        p->swapFaceButtons = false;
        p->guideButtonCombo = StreamingPreferences::GC_OFF;
        p->touchpadButtonCombo = StreamingPreferences::GC_OFF;
        p->keepAwake = true;
        p->enableHdr = false;
        p->captureSysKeysMode = StreamingPreferences::CSK_OFF;
        p->audioConfig = StreamingPreferences::AC_STEREO;
        p->videoCodecConfig = StreamingPreferences::VCC_AUTO;
        p->videoDecoderSelection = StreamingPreferences::VDS_AUTO;
        p->rendererSelection = StreamingPreferences::RS_AUTO;
        p->windowMode = p->recommendedFullScreenMode;
        p->uiDisplayMode = StreamingPreferences::UI_WINDOWED;
        p->language = StreamingPreferences::LANG_AUTO;
        p->save();
        p->retranslate();
        res["ok"] = true;
        res["toast"] = QStringLiteral("已恢复全部默认设置");
        return res;
    }

    res["ok"] = false;
    res["error"] = QStringLiteral("Unknown action: %1").arg(actionId);
    return res;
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
        removeHostOverrides(computer->uuid);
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

    if (method == "getSettingsSchema") {
        sendResult(id, buildSettingsSchema(params.value("hostId").toString().trimmed()));
        return;
    }

    if (method == "setSetting") {
        QString key = params.value("key").toString().trimmed();
        if (key.isEmpty()) {
            sendError(id, -32602, "key is required");
            return;
        }
        sendResult(id, applySettingItem(key, params.value("value"), params.value("hostId").toString().trimmed()));
        return;
    }

    if (method == "resetSetting") {
        QString key = params.value("key").toString().trimmed();
        QString hostId = params.value("hostId").toString().trimmed();
        sendResult(id, resetSettingItem(key, hostId));
        return;
    }

    if (method == "clearHostSettings") {
        sendResult(id, clearHostSettings(params.value("hostId").toString().trimmed()));
        return;
    }

    if (method == "invokeSettingAction") {
        QString actionId = params.value("actionId").toString().trimmed();
        if (actionId.isEmpty()) {
            sendError(id, -32602, "actionId is required");
            return;
        }
        sendResult(id, handleSettingAction(actionId, params.value("hostId").toString().trimmed()));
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

        QJsonObject hostOverrides = loadHostOverrides(computer->uuid);
        StreamingPreferences* sessionPrefs = StreamingPreferences::get();
        StreamingPreferences* ownedPrefs = nullptr;
        if (!hostOverrides.isEmpty()) {
            ownedPrefs = StreamingPreferences::get()->clone();
            applyOverridesToPrefs(ownedPrefs, hostOverrides);
            sessionPrefs = ownedPrefs;
        }

        Session* session = new Session(computer, targetApp, sessionPrefs);
        if (ownedPrefs != nullptr) {
            // Qt destroys children after ~Session() completes, avoiding use-after-free.
            ownedPrefs->setParent(session);
        }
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
