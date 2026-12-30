mod ps_wake;

use serde_json::{json, Value};
use std::collections::HashMap;
use std::fs;
use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{self, Sender};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, State, Window};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
#[link(name = "user32")]
extern "system" {
    fn AllowSetForegroundWindow(dw_process_id: u32) -> i32;
}

fn allow_child_foreground(pid: u32) {
    #[cfg(target_os = "windows")]
    unsafe {
        let _ = AllowSetForegroundWindow(pid);
    }
    #[cfg(not(target_os = "windows"))]
    let _ = pid;
}

fn restore_shell_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_always_on_top(true);
        let _ = win.set_focus();
        let _ = win.set_always_on_top(false);
    }
}

type PendingMap = Arc<Mutex<HashMap<u64, Sender<Result<Value, String>>>>>;

struct RpcProcess {
    stdin: ChildStdin,
    child: Child,
}

struct RpcState {
    proc: Mutex<Option<RpcProcess>>,
    pending: PendingMap,
    next_id: AtomicU64,
}

impl Default for RpcState {
    fn default() -> Self {
        Self {
            proc: Mutex::new(None),
            pending: Arc::new(Mutex::new(HashMap::new())),
            next_id: AtomicU64::new(1),
        }
    }
}

fn ui_config_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("无法获取配置目录: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("无法创建配置目录: {e}"))?;
    Ok(dir.join("shell-ui.json"))
}

fn ps_wake_store_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("无法获取配置目录: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("无法创建配置目录: {e}"))?;
    Ok(dir.join("ps-wake.json"))
}

fn load_ps_wake_map(app: &AppHandle) -> Result<serde_json::Map<String, Value>, String> {
    let path = ps_wake_store_path(app)?;
    if !path.exists() {
        return Ok(serde_json::Map::new());
    }
    let raw = fs::read_to_string(path).map_err(|e| format!("读取 PS5 唤醒配置失败: {e}"))?;
    match serde_json::from_str::<Value>(&raw) {
        Ok(Value::Object(m)) => Ok(m),
        _ => Ok(serde_json::Map::new()),
    }
}

fn save_ps_wake_map(app: &AppHandle, map: &serde_json::Map<String, Value>) -> Result<(), String> {
    let path = ps_wake_store_path(app)?;
    let raw = serde_json::to_string_pretty(&Value::Object(map.clone()))
        .map_err(|e| format!("序列化 PS5 唤醒配置失败: {e}"))?;
    fs::write(path, raw).map_err(|e| format!("保存 PS5 唤醒配置失败: {e}"))
}

fn ps_wake_public_entry(entry: &Value) -> Value {
    let can_sleep = entry
        .get("rpKeyHex")
        .and_then(|v| v.as_str())
        .map(|s| !s.trim().is_empty())
        .unwrap_or(false);
    json!({
        "registered": true,
        "canSleep": can_sleep,
        "host": entry.get("host").and_then(|v| v.as_str()).unwrap_or(""),
        "nickname": entry.get("nickname").and_then(|v| v.as_str()).unwrap_or(""),
        "mac": entry.get("mac").and_then(|v| v.as_str()).unwrap_or(""),
        "registeredAt": entry.get("registeredAt").and_then(|v| v.as_u64()).unwrap_or(0),
    })
}

fn resolve_moonlight(custom: &str) -> Result<PathBuf, String> {
    if !custom.trim().is_empty() {
        let p = PathBuf::from(custom.trim());
        if p.exists() {
            return Ok(p);
        }
    }
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.join("moonlight").join("Moonlight.exe"));
            candidates.push(dir.join("Moonlight.exe"));
            candidates.push(dir.join("moonlight").join("moonlight"));
            candidates.push(dir.join("moonlight"));
        }
    }
    #[cfg(target_os = "windows")]
    {
        if let Ok(pf) = std::env::var("ProgramFiles") {
            candidates.push(
                PathBuf::from(pf)
                    .join("Moonlight Game Streaming")
                    .join("Moonlight.exe"),
            );
        }
        if let Ok(local) = std::env::var("LOCALAPPDATA") {
            candidates.push(
                PathBuf::from(local)
                    .join("Programs")
                    .join("Moonlight")
                    .join("Moonlight.exe"),
            );
        }
    }
    #[cfg(target_os = "macos")]
    {
        candidates.push(PathBuf::from(
            "/Applications/Moonlight.app/Contents/MacOS/Moonlight",
        ));
    }
    for c in candidates {
        if c.exists() {
            return Ok(c);
        }
    }
    Err("未找到 Moonlight 内核（请将 Moonlight.exe 放在 ./moonlight/ 子目录或在设置中指定路径）".into())
}

fn ensure_rpc_running(app: &AppHandle, state: &RpcState, custom_path: &str) -> Result<(), String> {
    let mut guard = state.proc.lock().map_err(|_| "RPC 锁异常".to_string())?;
    if let Some(ref mut rp) = *guard {
        if rp.child.try_wait().ok().flatten().is_none() {
            return Ok(());
        }
        *guard = None;
    }

    let exe = resolve_moonlight(custom_path)?;
    let mut cmd = Command::new(&exe);
    if let Some(parent) = exe.parent() {
        cmd.current_dir(parent);
    }
    cmd.arg("rpc")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(target_os = "windows")]
    cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("无法启动 Moonlight RPC 内核: {e}"))?;

    allow_child_foreground(child.id());

    let stdin = child
        .stdin
        .take()
        .ok_or_else(|| "无法接管 RPC stdin".to_string())?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "无法接管 RPC stdout".to_string())?;

    let pending = Arc::clone(&state.pending);
    let app_handle = app.clone();
    thread::spawn(move || {
        let reader = BufReader::new(stdout);
        for line_res in reader.lines() {
            let line = match line_res {
                Ok(l) => l,
                Err(_) => break,
            };
            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }
            let parsed: Value = match serde_json::from_str(trimmed) {
                Ok(v) => v,
                Err(_) => continue,
            };

            if let Some(id) = parsed.get("id").and_then(|v| v.as_u64()) {
                let tx = pending.lock().ok().and_then(|mut map| map.remove(&id));
                if let Some(sender) = tx {
                    if let Some(err) = parsed.get("error") {
                        let msg = err
                            .get("message")
                            .and_then(|m| m.as_str())
                            .unwrap_or("RPC 错误")
                            .to_string();
                        let _ = sender.send(Err(msg));
                    } else {
                        let _ = sender.send(Ok(parsed.get("result").cloned().unwrap_or(Value::Null)));
                    }
                }
            } else if let Some(ev) = parsed.get("event").and_then(|v| v.as_str()) {
                // Hide only once SDL window is fullscreen and focused on top
                if ev == "streamWindowReady" {
                    if let Some(win) = app_handle.get_webview_window("main") {
                        let _ = win.hide();
                    }
                } else if ev == "streamFinished" || ev == "streamFailed" || ev == "streamError" {
                    restore_shell_window(&app_handle);
                }
                let _ = app_handle.emit("moonlight-rpc", &parsed);
            }
        }

        // Flush any waiting callers on disconnect
        if let Ok(mut map) = pending.lock() {
            for (_, sender) in map.drain() {
                let _ = sender.send(Err("Moonlight RPC 内核已退出".into()));
            }
        }
        restore_shell_window(&app_handle);
        let _ = app_handle.emit(
            "moonlight-rpc",
            json!({ "event": "rpcDisconnected", "data": {} }),
        );
    });

    *guard = Some(RpcProcess { stdin, child });
    Ok(())
}

#[tauri::command]
async fn start_rpc(app: AppHandle, custom_path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<RpcState>();
        let resolved = resolve_moonlight(&custom_path)?;
        ensure_rpc_running(&app, &state, &custom_path)?;
        Ok(resolved.to_string_lossy().to_string())
    })
    .await
    .map_err(|e| format!("启动 RPC 任务异常: {e}"))?
}

fn rpc_call_blocking(
    app: &AppHandle,
    state: &RpcState,
    method: String,
    params: Option<Value>,
    custom_path: Option<String>,
) -> Result<Value, String> {
    let custom = custom_path.unwrap_or_default();
    ensure_rpc_running(app, state, &custom)?;

    let id = state.next_id.fetch_add(1, Ordering::Relaxed);
    let (tx, rx) = mpsc::channel();
    {
        let mut pending = state.pending.lock().map_err(|_| "RPC pending 锁异常".to_string())?;
        pending.insert(id, tx);
    }

    let req = json!({
        "id": id,
        "method": method,
        "params": params.unwrap_or_else(|| json!({}))
    });
    let mut payload = serde_json::to_string(&req).map_err(|e| e.to_string())?;
    payload.push('\n');

    {
        let mut guard = state.proc.lock().map_err(|_| "RPC 锁异常".to_string())?;
        if let Some(ref mut rp) = *guard {
            if method == "startStream" {
                allow_child_foreground(rp.child.id());
            }
            if let Err(e) = rp.stdin.write_all(payload.as_bytes()).and_then(|_| rp.stdin.flush()) {
                let _ = state.pending.lock().map(|mut m| m.remove(&id));
                *guard = None;
                return Err(format!("写入 RPC 失败: {e}"));
            }
        } else {
            let _ = state.pending.lock().map(|mut m| m.remove(&id));
            return Err("RPC 内核未运行".into());
        }
    }

    rx.recv_timeout(Duration::from_secs(15))
        .map_err(|_| {
            let _ = state.pending.lock().map(|mut m| m.remove(&id));
            "等待 Moonlight RPC 响应超时".to_string()
        })?
}

#[tauri::command]
async fn rpc_call(
    app: AppHandle,
    method: String,
    params: Option<Value>,
    custom_path: Option<String>,
) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<RpcState>();
        let delete_uuid = if method == "deleteHost" {
            params
                .as_ref()
                .and_then(|p| p.get("uuid"))
                .and_then(|v| v.as_str())
                .map(|s| s.to_string())
        } else {
            None
        };
        let res = rpc_call_blocking(&app, &state, method, params, custom_path)?;
        if let Some(uuid) = delete_uuid {
            if let Ok(mut map) = load_ps_wake_map(&app) {
                if map.remove(&uuid).is_some() {
                    let _ = save_ps_wake_map(&app, &map);
                }
            }
        }
        Ok(res)
    })
    .await
    .map_err(|e| format!("RPC 任务异常: {e}"))?
}

#[tauri::command]
fn ps_wake_list(app: AppHandle) -> Result<Value, String> {
    let map = load_ps_wake_map(&app)?;
    let mut out = serde_json::Map::new();
    for (k, v) in &map {
        out.insert(k.clone(), ps_wake_public_entry(v));
    }
    Ok(Value::Object(out))
}

#[tauri::command]
async fn ps_wake_search(
    host: Option<String>,
    timeout_ms: Option<u64>,
    ps4: Option<bool>,
) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let target = host
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty());
        let timeout = Duration::from_millis(timeout_ms.unwrap_or(1500).clamp(400, 8000));
        let found = ps_wake::search(target, timeout, ps4.unwrap_or(false))?;
        serde_json::to_value(found).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| format!("PS5 探测任务异常: {e}"))?
}

#[tauri::command]
async fn ps_wake_register(
    app: AppHandle,
    host_id: String,
    host: String,
    pin: String,
    account_id: String,
    is_user_id: Option<bool>,
) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let raw_acc = account_id.trim();
        let treat_as_numeric = is_user_id.unwrap_or(false)
            || (!raw_acc.is_empty() && raw_acc.bytes().all(|b| b.is_ascii_digit()));
        let acc_b64 = if treat_as_numeric {
            ps_wake::encode_psn_account_id_from_decimal(raw_acc)?
        } else {
            raw_acc.to_string()
        };
        let target = host.trim();
        let use_broadcast = target.is_empty() || target == "255.255.255.255";
        let reg_target = if target.is_empty() { "255.255.255.255" } else { target };
        let res = ps_wake::register(reg_target, &pin, &acc_b64, use_broadcast, Duration::from_secs(8))?;
        let entry = json!({
            "host": res.host,
            "nickname": res.nickname.unwrap_or_default(),
            "registKeyPlaintext": res.regist_key_plaintext,
            "userCredential": res.user_credential,
            "rpKeyHex": res.rp_key_hex.unwrap_or_default(),
            "rpKeyType": res.rp_key_type.unwrap_or_default(),
            "mac": res.mac.unwrap_or_default(),
            "accountIdB64": res.account_id_b64,
            "registeredAt": res.registered_at,
        });
        let mut map = load_ps_wake_map(&app)?;
        map.insert(host_id, entry.clone());
        save_ps_wake_map(&app, &map)?;
        Ok(ps_wake_public_entry(&entry))
    })
    .await
    .map_err(|e| format!("PS5 注册任务异常: {e}"))?
}

#[tauri::command]
fn ps_wake_import_key(
    app: AppHandle,
    host_id: String,
    host: String,
    regist_key_hex: String,
    nickname: Option<String>,
) -> Result<Value, String> {
    let user_credential = ps_wake::parse_regist_key_to_credential(&regist_key_hex)?;
    let now = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let entry = json!({
        "host": host.trim(),
        "nickname": nickname.unwrap_or_default().trim(),
        "registKeyPlaintext": regist_key_hex.trim(),
        "userCredential": user_credential,
        "rpKeyHex": "",
        "rpKeyType": "",
        "mac": "",
        "accountIdB64": "",
        "registeredAt": now,
    });
    let mut map = load_ps_wake_map(&app)?;
    map.insert(host_id, entry.clone());
    save_ps_wake_map(&app, &map)?;
    Ok(ps_wake_public_entry(&entry))
}

#[tauri::command]
async fn ps_wake_wakeup(
    app: AppHandle,
    host_id: String,
    host: Option<String>,
    ps4: Option<bool>,
) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let map = load_ps_wake_map(&app)?;
        let entry = map
            .get(&host_id)
            .ok_or_else(|| "此主机尚未绑定 PS5 唤醒凭据".to_string())?;
        let cred = entry
            .get("userCredential")
            .and_then(|v| v.as_u64())
            .ok_or_else(|| "PS5 唤醒凭据无效，请重新绑定".to_string())?;
        let target = host
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .or_else(|| {
                entry
                    .get("host")
                    .and_then(|v| v.as_str())
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
            })
            .ok_or_else(|| "缺少 PS5 IP 地址".to_string())?
            .to_string();
        ps_wake::wakeup(&target, cred, ps4.unwrap_or(false), 3, Duration::from_millis(200))?;
        Ok(json!({ "ok": true, "target": target }))
    })
    .await
    .map_err(|e| format!("PS5 唤醒任务异常: {e}"))?
}

#[tauri::command]
async fn ps_wake_sleep(
    app: AppHandle,
    host_id: String,
    host: Option<String>,
    timeout_ms: Option<u64>,
) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let map = load_ps_wake_map(&app)?;
        let entry = map
            .get(&host_id)
            .ok_or_else(|| "此主机尚未绑定 PS5 唤醒凭据".to_string())?;
        let reg_plain = entry
            .get("registKeyPlaintext")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| "缺少 PS5 注册凭据，请重新 PIN 绑定".to_string())?;
        let rp_key_hex = entry
            .get("rpKeyHex")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| "当前绑定不含待机凭据（rp_key），请使用 PIN 重新绑定".to_string())?;
        let rp_key = ps_wake::parse_rp_key_hex(rp_key_hex)?;
        let target = host
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .or_else(|| {
                entry
                    .get("host")
                    .and_then(|v| v.as_str())
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
            })
            .ok_or_else(|| "缺少 PS5 IP 地址".to_string())?
            .to_string();
        let ms = timeout_ms.unwrap_or(8000).clamp(1500, 15000);
        ps_wake::sleep(&target, reg_plain, &rp_key, Duration::from_millis(ms))?;
        Ok(json!({ "ok": true, "target": target }))
    })
    .await
    .map_err(|e| format!("PS5 待机任务异常: {e}"))?
}

#[tauri::command]
fn ps_wake_remove(app: AppHandle, host_id: String) -> Result<Value, String> {
    let mut map = load_ps_wake_map(&app)?;
    map.remove(&host_id);
    save_ps_wake_map(&app, &map)?;
    Ok(json!({ "ok": true }))
}

#[tauri::command]
fn stop_rpc(state: State<'_, RpcState>) {
    if let Ok(mut guard) = state.proc.lock() {
        if let Some(mut rp) = guard.take() {
            let _ = rp.stdin.write_all(b"{\"id\":0,\"method\":\"shutdown\"}\n");
            let _ = rp.stdin.flush();
            drop(rp.stdin);
            let _ = rp.child.wait();
        }
    }
}

#[tauri::command]
fn load_state(app: AppHandle) -> Result<Option<String>, String> {
    let path = ui_config_path(&app)?;
    if !path.exists() {
        return Ok(None);
    }
    fs::read_to_string(path)
        .map(Some)
        .map_err(|e| format!("读取 UI 配置失败: {e}"))
}

#[tauri::command]
fn save_state(app: AppHandle, json: String) -> Result<(), String> {
    let path = ui_config_path(&app)?;
    fs::write(path, json).map_err(|e| format!("保存 UI 配置失败: {e}"))
}

#[tauri::command]
fn find_moonlight_binary(custom_path: String) -> Option<String> {
    resolve_moonlight(&custom_path)
        .ok()
        .map(|p| p.to_string_lossy().to_string())
}

#[tauri::command]
fn set_display_mode(window: Window, mode: String) -> Result<(), String> {
    match mode.as_str() {
        "fullscreen" => {
            window.set_decorations(false).map_err(|e| e.to_string())?;
            window.set_fullscreen(true).map_err(|e| e.to_string())?;
        }
        "borderless" => {
            window.set_fullscreen(false).map_err(|e| e.to_string())?;
            window.set_decorations(false).map_err(|e| e.to_string())?;
            window.maximize().map_err(|e| e.to_string())?;
        }
        _ => {
            window.set_fullscreen(false).map_err(|e| e.to_string())?;
            window.unmaximize().map_err(|e| e.to_string())?;
            window.set_decorations(true).map_err(|e| e.to_string())?;
            window.center().map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

#[tauri::command]
fn quit_shell(app: AppHandle, state: State<'_, RpcState>) {
    stop_rpc(state);
    app.exit(0);
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(RpcState::default())
        .invoke_handler(tauri::generate_handler![
            start_rpc,
            rpc_call,
            stop_rpc,
            load_state,
            save_state,
            find_moonlight_binary,
            set_display_mode,
            quit_shell,
            ps_wake_list,
            ps_wake_search,
            ps_wake_register,
            ps_wake_import_key,
            ps_wake_wakeup,
            ps_wake_sleep,
            ps_wake_remove,
        ])
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::Destroyed = event {
                let state = window.state::<RpcState>();
                stop_rpc(state);
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running moonlight-shell");
}
