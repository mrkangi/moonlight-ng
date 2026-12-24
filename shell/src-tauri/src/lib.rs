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
use std::time::Duration;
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
        rpc_call_blocking(&app, &state, method, params, custom_path)
    })
    .await
    .map_err(|e| format!("RPC 任务异常: {e}"))?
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
