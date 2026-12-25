#pragma once

#include "backend/nvapp.h"

#include <QMutex>
#include <QObject>
#include <QThread>
#include <QJsonObject>
#include <QJsonValue>
#include <QSharedPointer>
#include <QUrl>
#include <QVariant>

class ComputerManager;
class BoxArtManager;
class NvComputer;
class Session;
class StreamingPreferences;

namespace CliRpc
{

class StdinReader : public QThread
{
    Q_OBJECT

public:
    explicit StdinReader(QObject* parent = nullptr) : QThread(parent)
    {
        setObjectName("RPC Stdin Reader");
    }

signals:
    void lineReceived(QString line);
    void eofReceived();

protected:
    void run() override;
};

class Server : public QObject
{
    Q_OBJECT

public:
    explicit Server(ComputerManager* computerManager, QObject* parent = nullptr);
    ~Server() override;

    void start();

private slots:
    void onLineReceived(QString line);
    void onEofReceived();

    void onComputerStateChanged(QSharedPointer<NvComputer> computer);
    void onPairingCompleted(QSharedPointer<NvComputer> computer, QString error);
    void onComputerAddCompleted(QVariant success, QVariant detectedPortBlocking);
    void onQuitAppCompleted(QVariant error);
    void onBoxArtLoadComplete(QSharedPointer<NvComputer> computer, NvApp app, QUrl image);

    void onStreamStageStarting(QString stage);
    void onStreamStageFailed(QString stage, int errorCode, QString failingPorts);
    void onStreamConnectionStarted();
    void onStreamWindowReady();
    void onStreamDisplayLaunchError(QString text);
    void onStreamQuitStarting();
    void onStreamSessionFinished(int portTestResult);

private:
    void sendJson(const QJsonObject& obj);
    void sendResult(const QJsonValue& id, const QJsonValue& result);
    void sendError(const QJsonValue& id, int code, const QString& message);
    void sendEvent(const QString& event, const QJsonValue& data);

    QJsonObject serializeHost(const QSharedPointer<NvComputer>& computer) const;
    QJsonObject serializeApp(const QSharedPointer<NvComputer>& computer, NvApp& app, bool fetchBoxArt);
    QJsonObject serializePrefs() const;
    void applyPrefsPatch(const QJsonObject& patch);
    QJsonObject buildSettingsSchema(const QString& hostId = QString()) const;
    QJsonObject applySettingItem(const QString& key, const QJsonValue& value, const QString& hostId = QString());
    QJsonObject resetSettingItem(const QString& key, const QString& hostId);
    QJsonObject clearHostSettings(const QString& hostId);
    QJsonObject handleSettingAction(const QString& actionId, const QString& hostId = QString());
    QString readBoxArtDataUrl(const QUrl& url) const;
    QSharedPointer<NvComputer> findComputer(const QString& uuid) const;

    void handleRequest(const QJsonValue& id, const QString& method, const QJsonObject& params);

    ComputerManager* m_ComputerManager;
    BoxArtManager* m_BoxArtManager;
    StdinReader* m_StdinReader;
    Session* m_ActiveSession;
    QMutex m_WriteMutex;
    bool m_Stopping;
};

} // namespace CliRpc
