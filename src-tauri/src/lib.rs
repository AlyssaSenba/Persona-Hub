use std::io::{Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::image::Image;
use tauri::menu::{CheckMenuItem, Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Manager, PhysicalPosition, RunEvent, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_autostart::ManagerExt;

struct Sidecar(Mutex<Option<Child>>);
struct AutostartItem(CheckMenuItem<tauri::Wry>);
/// 主窗口/桌宠通过 API base 找本地 sidecar；sidecar 重启后端口会变，所以用 Mutex 可更新。
struct ApiBase(Mutex<String>);
/// 每次启动生成的本地 API token；sidecar 重启沿用同一个，主窗/桌宠通过 initialization_script 拿到。
struct ApiToken(String);
static SHUTTING_DOWN: AtomicBool = AtomicBool::new(false);

#[derive(Clone, serde::Serialize)]
struct BubbleItem {
    id: String,
    /// "focus" = 专注计时（常驻，固定在底部）；"message" = 普通桌宠消息。
    kind: String,
    text: String,
    /// 专注卡片的结构化字段；普通消息为 None。
    #[serde(skip_serializing_if = "Option::is_none")]
    meta: Option<FocusMeta>,
}

/// 专注气泡卡片需要的字段。秒数用整数，避免前端每秒都做浮点显示。
#[derive(Clone, Default, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct FocusMeta {
    kind: String,
    status: String,
    elapsed_sec: u64,
    planned_sec: u64,
    task_title: String,
    today_sec: u64,
    today_sessions: u64,
}

struct BubbleData {
    items: Vec<BubbleItem>,
    nonce: u64,
    visible: bool,
}

struct BubbleState(Mutex<BubbleData>);

impl BubbleData {
    fn empty() -> Self {
        Self {
            items: Vec::new(),
            nonce: 0,
            visible: false,
        }
    }

    fn clear(&mut self) {
        self.items.clear();
        self.visible = false;
        self.nonce = self.nonce.wrapping_add(1);
    }

    /// 追加一条普通消息，最多保留 `BUBBLE_MESSAGE_LIMIT` 条；最新的在数组末尾。
    /// 返回是否真的加入了内容（空文本直接忽略）。
    fn push_message(&mut self, text: &str) -> bool {
        let text: String = text.trim().chars().take(120).collect();
        if text.is_empty() {
            return false;
        }
        while self
            .items
            .iter()
            .filter(|item| item.kind == "message")
            .count()
            >= BUBBLE_MESSAGE_LIMIT
        {
            if let Some(position) = self
                .items
                .iter()
                .position(|item| item.kind == "message")
            {
                self.items.remove(position);
            } else {
                break;
            }
        }
        self.nonce = self.nonce.wrapping_add(1);
        self.items.push(BubbleItem {
            id: format!("msg-{}", self.nonce),
            kind: "message".into(),
            text,
            meta: None,
        });
        self.visible = true;
        true
    }

    /// 专注计时固定在数组第一个（页面用 column-reverse 让它显示在底部）。
    fn set_focus(&mut self, text: &str, meta: Option<FocusMeta>) -> bool {
        let text: String = text.trim().chars().take(100).collect();
        if text.is_empty() {
            return false;
        }
        if let Some(item) = self.items.iter_mut().find(|item| item.kind == "focus") {
            item.text = text;
            item.meta = meta;
        } else {
            self.items.insert(
                0,
                BubbleItem {
                    id: "focus".into(),
                    kind: "focus".into(),
                    text,
                    meta,
                },
            );
        }
        self.nonce = self.nonce.wrapping_add(1);
        self.visible = true;
        true
    }

    fn remove_focus(&mut self) -> bool {
        let before = self.items.len();
        self.items.retain(|item| item.kind != "focus");
        if self.items.len() != before {
            self.nonce = self.nonce.wrapping_add(1);
        }
        self.visible = !self.items.is_empty();
        self.items.is_empty()
    }

    /// 移除一条消息；返回移除后是否已经空了。
    fn remove_item(&mut self, id: &str) -> bool {
        self.items.retain(|item| item.id != id);
        self.nonce = self.nonce.wrapping_add(1);
        self.visible = !self.items.is_empty();
        self.items.is_empty()
    }
}

#[derive(Clone, serde::Serialize, serde::Deserialize)]
struct BubbleTheme {
    background: String,
    border: String,
    color: String,
    accent: String,
}

impl Default for BubbleTheme {
    fn default() -> Self {
        Self {
            background: "rgba(27, 22, 17, 0.97)".into(),
            border: "rgba(255, 215, 160, 0.55)".into(),
            color: "#f4e4cc".into(),
            accent: "#e0a96d".into(),
        }
    }
}

struct BubbleThemeState(Mutex<BubbleTheme>);

#[derive(Clone, serde::Serialize)]
struct BubbleSnapshot {
    items: Vec<BubbleItem>,
    nonce: u64,
    visible: bool,
    theme: BubbleTheme,
}

static CLAMPING_PET: AtomicBool = AtomicBool::new(false);

const BUBBLE_WIDTH: f64 = 240.0;
/// 一行文字时气泡本体高度；窗口额外留 2px 透明余量，避免裁掉 1px 下边框。
const BUBBLE_MIN_HEIGHT: f64 = 54.0;
const BUBBLE_BOTTOM_SLACK: f64 = 2.0;
const BUBBLE_WINDOW_MIN: f64 = BUBBLE_MIN_HEIGHT + BUBBLE_BOTTOM_SLACK;
/// 最多 1 条专注计时 + 2 条消息；每条消息 CSS 最高 160，窗口最多约 460。
const BUBBLE_WINDOW_MAX: f64 = 460.0;
const BUBBLE_MESSAGE_LIMIT: usize = 2;
/// 窗口底边到桌宠窗口顶边的距离；减去 2px 余量后，气泡可见底边离桌宠约 6px。
const BUBBLE_GAP: i32 = 4;
/// 气泡与工作区边缘的最小距离，避免贴屏幕边。
const BUBBLE_EDGE_MARGIN: i32 = 12;

#[tauri::command]
fn api_base(state: tauri::State<'_, ApiBase>) -> String {
    state
        .0
        .lock()
        .map(|value| value.clone())
        .unwrap_or_default()
}

fn show_error_dialog(message: &str) {
    #[cfg(target_os = "windows")]
    {
        use windows_sys::Win32::UI::WindowsAndMessaging::{MB_ICONERROR, MB_OK, MessageBoxW};
        let text: Vec<u16> = message.encode_utf16().chain(std::iter::once(0)).collect();
        let title: Vec<u16> = "Persona Hub".encode_utf16().chain(std::iter::once(0)).collect();
        // SAFETY: both strings are NUL-terminated and live for the duration of the call.
        unsafe {
            MessageBoxW(std::ptr::null_mut(), text.as_ptr(), title.as_ptr(), MB_OK | MB_ICONERROR);
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        eprintln!("Persona Hub: {message}");
    }
}

fn append_log(data_dir: &Path, message: &str) {
    let logs = data_dir.join("logs");
    let _ = std::fs::create_dir_all(&logs);
    if let Ok(mut file) = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(logs.join("startup.log"))
    {
        let _ = writeln!(file, "{message}");
    }
}

#[cfg(target_os = "windows")]
fn window_is_minimized(window: &tauri::WebviewWindow) -> bool {
    use windows_sys::Win32::UI::WindowsAndMessaging::IsIconic;
    match window.hwnd() {
        // windows crate 的 HWND 与 windows-sys 的 *mut c_void 是同一底层类型。
        Ok(hwnd) => unsafe { IsIconic(hwnd.0) != 0 },
        Err(_) => false,
    }
}

#[cfg(not(target_os = "windows"))]
fn window_is_minimized(window: &tauri::WebviewWindow) -> bool {
    window.is_minimized().unwrap_or(false)
}

fn main_window_visible(app: &tauri::AppHandle) -> bool {
    app.get_webview_window("main")
        .and_then(|window| {
            let visible = window.is_visible().unwrap_or(false);
            // 最小化时 IsWindowVisible 仍为 TRUE；Win32 IsIconic 才可靠。
            Some(visible && !window_is_minimized(&window))
        })
        .unwrap_or(false)
}

fn hide_bubble_window(app: &tauri::AppHandle) {
    if let Some(state) = app.try_state::<BubbleState>() {
        if let Ok(mut data) = state.0.lock() {
            data.clear();
        }
    }
    if let Some(window) = app.get_webview_window("bubble") {
        let _ = window.hide();
    }
}

fn pet_visible(app: &tauri::AppHandle) -> bool {
    app.get_webview_window("pet")
        .and_then(|window| window.is_visible().ok())
        .unwrap_or(false)
}

fn show_bubble_window(app: &tauri::AppHandle, was_visible: bool) {
    if !was_visible {
        if let Some(window) = app.get_webview_window("bubble") {
            let _ = window.set_size(tauri::LogicalSize::new(BUBBLE_WIDTH, BUBBLE_WINDOW_MIN));
        }
        let _ = place_bubble(app, Some(BUBBLE_WINDOW_MIN));
    }
    if let Some(window) = app.get_webview_window("bubble") {
        let _ = window.show();
    }
}

#[tauri::command]
fn show_bubble(app: tauri::AppHandle, state: tauri::State<'_, BubbleState>, text: String) {
    // 主窗口可见时气泡不弹；如果此时还留着旧气泡，一并收掉。
    if main_window_visible(&app) || !pet_visible(&app) {
        hide_bubble_window(&app);
        return;
    }
    let text: String = text.trim().chars().take(120).collect();
    if text.is_empty() {
        return;
    }
    let mut was_visible = false;
    if let Ok(mut data) = state.0.lock() {
        was_visible = data.visible;
        data.push_message(&text);
    }
    show_bubble_window(&app, was_visible);
}

#[tauri::command]
fn show_focus_bubble(
    app: tauri::AppHandle,
    state: tauri::State<'_, BubbleState>,
    text: String,
    meta: Option<FocusMeta>,
) {
    // 主窗口可见/最小化之外的情况由页面轮询触发；这里再兜底一次。
    if main_window_visible(&app) || !pet_visible(&app) {
        hide_bubble_window(&app);
        return;
    }
    let text: String = text.trim().chars().take(100).collect();
    if text.is_empty() {
        return;
    }
    let mut was_visible = false;
    if let Ok(mut data) = state.0.lock() {
        was_visible = data.visible;
        data.set_focus(&text, meta);
    }
    show_bubble_window(&app, was_visible);
}

#[tauri::command]
fn hide_focus_bubble(app: tauri::AppHandle, state: tauri::State<'_, BubbleState>) {
    let mut empty = false;
    if let Ok(mut data) = state.0.lock() {
        empty = data.remove_focus();
    }
    if empty {
        if let Some(window) = app.get_webview_window("bubble") {
            let _ = window.hide();
        }
    }
}

#[tauri::command]
fn dismiss_bubble(app: tauri::AppHandle, state: tauri::State<'_, BubbleState>, id: String) {
    let mut empty = false;
    if let Ok(mut data) = state.0.lock() {
        empty = data.remove_item(&id);
    }
    if empty {
        if let Some(window) = app.get_webview_window("bubble") {
            let _ = window.hide();
        }
    }
}

fn clamp_bubble_height(height: f64) -> f64 {
    if !height.is_finite() {
        return BUBBLE_WINDOW_MIN;
    }
    height.clamp(BUBBLE_WINDOW_MIN, BUBBLE_WINDOW_MAX)
}

#[tauri::command]
fn resize_bubble(app: tauri::AppHandle, state: tauri::State<'_, BubbleState>, height: f64) {
    let height = clamp_bubble_height(height);
    let Some(window) = app.get_webview_window("bubble") else {
        return;
    };
    let _ = window.set_size(tauri::LogicalSize::new(BUBBLE_WIDTH, height));
    let visible = state.0.lock().map(|data| data.visible).unwrap_or(false);
    if !visible {
        return;
    }
    if main_window_visible(&app) {
        hide_bubble_window(&app);
        return;
    }
    // 用“新高度”算位置，而不是等 set_size 生效后读 outer_size（异步，可能还是旧值，
    // 会把气泡往下压到桌宠上，底边框被桌宠盖掉）。
    let _ = place_bubble(&app, Some(height));
}

#[tauri::command]
fn hide_bubble(app: tauri::AppHandle) {
    hide_bubble_window(&app);
}

#[tauri::command]
fn set_bubble_theme(state: tauri::State<'_, BubbleThemeState>, theme: BubbleTheme) {
    if let Ok(mut current) = state.0.lock() {
        *current = theme;
    }
}

#[tauri::command]
fn bubble_state(
    state: tauri::State<'_, BubbleState>,
    theme_state: tauri::State<'_, BubbleThemeState>,
) -> BubbleSnapshot {
    let theme = theme_state
        .0
        .lock()
        .map(|theme| theme.clone())
        .unwrap_or_default();
    if let Ok(data) = state.0.lock() {
        return BubbleSnapshot {
            items: data.items.clone(),
            nonce: data.nonce,
            visible: data.visible,
            theme,
        };
    }
    BubbleSnapshot {
        items: Vec::new(),
        nonce: 0,
        visible: false,
        theme,
    }
}

fn place_bubble(app: &tauri::AppHandle, logical_height: Option<f64>) -> tauri::Result<()> {
    let Some(pet) = app.get_webview_window("pet") else {
        return Ok(());
    };
    let Some(bubble) = app.get_webview_window("bubble") else {
        return Ok(());
    };
    let pet_position = pet.outer_position()?;
    let pet_size = pet.outer_size()?;
    let (bubble_width, bubble_height) = match logical_height {
        Some(height) => {
            let scale = bubble.scale_factor()?;
            (
                (BUBBLE_WIDTH * scale).round() as i32,
                (height * scale).round() as i32,
            )
        }
        None => {
            let size = bubble.outer_size()?;
            (size.width as i32, size.height as i32)
        }
    };
    let Some(monitor) = pet.current_monitor()? else {
        return Ok(());
    };
    let work = monitor.work_area();
    let work_left = work.position.x;
    let work_top = work.position.y;
    let work_right = work_left + work.size.width as i32;
    let work_bottom = work_top + work.size.height as i32;

    let min_x = work_left + BUBBLE_EDGE_MARGIN;
    let max_x = (work_right - bubble_width - BUBBLE_EDGE_MARGIN).max(min_x);
    let min_y = work_top + BUBBLE_EDGE_MARGIN;
    let max_y = (work_bottom - bubble_height - BUBBLE_EDGE_MARGIN).max(min_y);

    let mut x = pet_position.x + (pet_size.width as i32 - bubble_width) / 2;
    let mut y = pet_position.y - bubble_height - BUBBLE_GAP;
    if y < min_y {
        let below = pet_position.y + pet_size.height as i32 + BUBBLE_GAP;
        y = if below + bubble_height <= work_bottom - BUBBLE_EDGE_MARGIN {
            below
        } else {
            min_y
        };
    }
    x = x.clamp(min_x, max_x);
    y = y.clamp(min_y, max_y);
    bubble.set_position(PhysicalPosition::new(x, y))?;
    Ok(())
}

fn clamp_pet(window: &tauri::Window, position: PhysicalPosition<i32>) {
    if CLAMPING_PET.swap(true, Ordering::SeqCst) {
        return;
    }
    let result: tauri::Result<()> = (|| {
        let Some(monitor) = window.current_monitor()? else {
            return Ok(());
        };
        let work = monitor.work_area();
        let size = window.outer_size()?;
        let half_width = (size.width as i32 / 2).max(1);
        let half_height = (size.height as i32 / 2).max(1);
        let work_left = work.position.x;
        let work_top = work.position.y;
        let work_right = work_left + work.size.width as i32;
        let work_bottom = work_top + work.size.height as i32;
        let x = position.x.clamp(work_left - half_width, work_right - half_width);
        let y = position.y.clamp(work_top - half_height, work_bottom - half_height);
        if x != position.x || y != position.y {
            window.set_position(PhysicalPosition::new(x, y))?;
        }
        Ok(())
    })();
    let _ = result;
    CLAMPING_PET.store(false, Ordering::SeqCst);
}

fn free_port() -> std::io::Result<u16> {
    let listener = TcpListener::bind("127.0.0.1:0")?;
    Ok(listener.local_addr()?.port())
}

/// 不只看端口通不通，还确认响应的是本次 sidecar 的 PID。
/// 否则端口被别的进程抢到时，会把别人的页面当成自己的服务加载。
fn wait_for_health(port: u16, child: &mut Child, api_token: &str, timeout: Duration) -> bool {
    let address: SocketAddr = match format!("127.0.0.1:{port}").parse() {
        Ok(address) => address,
        Err(_) => return false,
    };
    let expected_pid = format!("\"pid\":{}", child.id());
    let request = format!(
        "GET /api/health HTTP/1.1\r\nHost: 127.0.0.1\r\nX-Persona-Token: {api_token}\r\nConnection: close\r\n\r\n"
    );
    let deadline = Instant::now() + timeout;
    while Instant::now() < deadline {
        if let Ok(Some(_)) = child.try_wait() {
            return false;
        }
        if let Ok(mut stream) = TcpStream::connect_timeout(&address, Duration::from_millis(300)) {
            let _ = stream.set_read_timeout(Some(Duration::from_millis(800)));
            let _ = stream.set_write_timeout(Some(Duration::from_millis(800)));
            let _ = stream.write_all(request.as_bytes());
            let mut response = String::new();
            let _ = stream.read_to_string(&mut response);
            if response.contains("\"ok\":true") && response.contains(&expected_pid) {
                return true;
            }
        }
        std::thread::sleep(Duration::from_millis(150));
    }
    false
}

/// 每次启动生成一次；sidecar 重启沿用同一个，主窗/桌宠通过 initialization_script 拿到。
fn generate_api_token() -> String {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).expect("无法从系统随机源生成本地 API token");
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut token = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        token.push(HEX[(byte >> 4) as usize] as char);
        token.push(HEX[(byte & 0x0f) as usize] as char);
    }
    token
}

/// 启动打包进 resources 的 Node sidecar；数据目录由 Tauri 传入，源文件不被修改。
fn spawn_sidecar(
    app: &tauri::AppHandle,
    data_dir: &Path,
    api_token: &str,
) -> Result<(Child, String), Box<dyn std::error::Error>> {
    let app_dir = app.path().resource_dir()?.join("app");
    let persona = data_dir.join("persona.md");
    if !persona.exists() {
        std::fs::copy(app_dir.join("persona.example.md"), &persona)?;
    }

    let logs = data_dir.join("logs");
    std::fs::create_dir_all(&logs)?;
    // 追加而不是每次截断，保留上次崩溃的现场；超过 5MB 时再重建。
    let log_path = logs.join("sidecar.log");
    let oversized = std::fs::metadata(&log_path)
        .map(|meta| meta.len() > 5 * 1024 * 1024)
        .unwrap_or(false);
    let mut log = std::fs::OpenOptions::new()
        .create(true)
        .append(!oversized)
        .write(true)
        .truncate(oversized)
        .open(&log_path)?;
    writeln!(
        log,
        "--- sidecar start {} ---",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|value| value.as_secs())
            .unwrap_or(0)
    )?;
    writeln!(log, "app_dir={}", app_dir.display())?;

    let port = free_port()?;
    let node = app_dir.join(if cfg!(windows) { "node.exe" } else { "node" });
    let server = app_dir.join("server").join("index.mts");

    let mut command = Command::new(&node);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // Node 是控制台程序；不给它控制台窗口，否则每次启动会弹一个黑窗。
        command.creation_flags(0x0800_0000);
    }

    let mut child = command
        .arg("--experimental-strip-types")
        .arg("--no-warnings")
        .arg(&server)
        .current_dir(data_dir)
        .env("PORT", port.to_string())
        .env("NO_OPEN", "1")
        .env("PERSONA_DATA_DIR", data_dir)
        .env("PERSONA_WEB_ROOT", app_dir.join("renderer"))
        .env("PERSONA_PERSONA_EXAMPLE_FILE", app_dir.join("persona.example.md"))
        .env("PERSONA_PARENT_PID", std::process::id().to_string())
        .env("PERSONA_API_TOKEN", api_token)
        .env("PERSONA_API_TOKEN_REQUIRED", "1")
        .stdout(Stdio::from(log.try_clone()?))
        .stderr(Stdio::from(log))
        .spawn()?;

    if !wait_for_health(port, &mut child, api_token, Duration::from_secs(20)) {
        let _ = child.kill();
        return Err("sidecar did not start within 20s; see data/logs/sidecar.log".into());
    }

    Ok((child, format!("http://127.0.0.1:{port}")))
}

fn start_sidecar(
    app: &tauri::App,
    data_dir: &Path,
    api_token: &str,
) -> Result<String, Box<dyn std::error::Error>> {
    let (child, url) = spawn_sidecar(app.handle(), data_dir, api_token)?;
    app.manage(Sidecar(Mutex::new(Some(child))));
    Ok(url)
}

/// sidecar 崩溃后重新拉起：更新 ApiBase、主窗口导航到新端口、桌宠/气泡重载以重新订阅。
fn restart_sidecar(
    app: &tauri::AppHandle,
    data_dir: &Path,
) -> Result<String, Box<dyn std::error::Error>> {
    let api_token = app
        .try_state::<ApiToken>()
        .map(|state| state.0.clone())
        .unwrap_or_default();
    let (child, url) = spawn_sidecar(app, data_dir, &api_token)?;
    if let Some(sidecar) = app.try_state::<Sidecar>() {
        if let Ok(mut slot) = sidecar.0.lock() {
            *slot = Some(child);
        }
    }
    if let Some(api) = app.try_state::<ApiBase>() {
        if let Ok(mut value) = api.0.lock() {
            *value = url.clone();
        }
    }
    if let Some(main) = app.get_webview_window("main") {
        if let Ok(parsed) = url.parse::<tauri::Url>() {
            let _ = main.navigate(parsed);
        }
    }
    // 桌宠的 EventSource 只认启动时拿到的 api_base；重载后重新 invoke。
    if let Some(pet) = app.get_webview_window("pet") {
        let _ = pet.reload();
    }
    if let Some(bubble) = app.get_webview_window("bubble") {
        let _ = bubble.reload();
    }
    Ok(url)
}

fn watch_sidecar(app: tauri::AppHandle, data_dir: PathBuf) {
    std::thread::spawn(move || {
        loop {
            std::thread::sleep(Duration::from_secs(2));
            if SHUTTING_DOWN.load(Ordering::SeqCst) {
                return;
            }
            let exited = app
                .try_state::<Sidecar>()
                .and_then(|state| {
                    state
                        .0
                        .lock()
                        .ok()
                        .map(|mut slot| matches!(slot.as_mut().map(|child| child.try_wait()), Some(Ok(Some(_)))))
                })
                .unwrap_or(false);
            if !exited {
                continue;
            }
            append_log(&data_dir, "sidecar exited; restarting");
            let mut delay = 1u64;
            let mut restarted = false;
            for attempt in 1..=5 {
                if SHUTTING_DOWN.load(Ordering::SeqCst) {
                    return;
                }
                match restart_sidecar(&app, &data_dir) {
                    Ok(url) => {
                        append_log(&data_dir, &format!("sidecar restarted at {url} (attempt {attempt})"));
                        restarted = true;
                        break;
                    }
                    Err(error) => {
                        append_log(
                            &data_dir,
                            &format!("sidecar restart attempt {attempt} failed: {error}"),
                        );
                        std::thread::sleep(Duration::from_secs(delay));
                        delay = (delay * 2).min(16);
                    }
                }
            }
            if !restarted {
                append_log(&data_dir, "sidecar restart failed after 5 attempts");
                show_error_dialog(
                    "本地服务多次重启失败。请退出 Persona Hub 后重新打开；详情见 data\\logs\\startup.log 和 sidecar.log。",
                );
                return;
            }
        }
    });
}

#[tauri::command]
fn open_external(url: String) -> Result<(), String> {
    let url = url.trim().to_string();
    if !(url.starts_with("http://") || url.starts_with("https://")) {
        return Err("只允许打开 http/https 地址。".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        // rundll32 不经过 cmd，URL 里的 #page=... 不会被当成命令分隔符。
        Command::new("rundll32.exe")
            .args(["url.dll,FileProtocolHandler", url.as_str()])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|error| error.to_string())?;
    }
    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(&url)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|error| error.to_string())?;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        Command::new("xdg-open")
            .arg(&url)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn show_main(app: tauri::AppHandle) {
    hide_bubble_window(&app);
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn setup_tray(app: &tauri::App, autostart_enabled: bool) -> tauri::Result<()> {
    let show = MenuItem::with_id(app, "show", "显示对话", true, None::<&str>)?;
    let show_pet = MenuItem::with_id(app, "show-pet", "显示桌宠", true, None::<&str>)?;
    let autostart = CheckMenuItem::with_id(
        app,
        "autostart",
        "开机自启动",
        true,
        app.autolaunch().is_enabled().unwrap_or(autostart_enabled),
        None::<&str>,
    )?;
    let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show, &show_pet, &autostart, &quit])?;
    let icon = Image::from_bytes(include_bytes!("../icons/pet.png"))?;

    app.manage(AutostartItem(autostart));

    TrayIconBuilder::new()
        .icon(icon)
        .tooltip("Persona Hub")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "show" => show_main(app.clone()),
            "show-pet" => {
                if let Some(window) = app.get_webview_window("pet") {
                    let _ = window.show();
                    let _ = window.set_focus();
                }
            }
            "autostart" => {
                if let Some(item) = app.try_state::<AutostartItem>() {
                    let next = !item.0.is_checked().unwrap_or(false);
                    let _ = item.0.set_checked(next);
                    let autolaunch = app.autolaunch();
                    if next {
                        let _ = autolaunch.enable();
                    } else {
                        let _ = autolaunch.disable();
                    }
                    if let Ok(root) = app.path().local_data_dir() {
                        let dir = root.join("PersonaHub").join("data").join("config");
                        let _ = std::fs::create_dir_all(&dir);
                        let _ = std::fs::write(dir.join("autostart"), if next { "1" } else { "0" });
                    }
                }
            }
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main(tray.app_handle().clone());
            }
        })
        .build(app)?;

    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            show_main(app.clone());
        }))
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec!["--autostart"]),
        ))
        .invoke_handler(tauri::generate_handler![
            show_main,
            api_base,
            open_external,
            show_bubble,
            show_focus_bubble,
            hide_focus_bubble,
            dismiss_bubble,
            resize_bubble,
            hide_bubble,
            bubble_state,
            set_bubble_theme
        ])
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                // 主窗口关掉=隐藏到托盘；桌宠/气泡误按 Alt+F4 也只隐藏，
                // 否则窗口被销毁后托盘没有恢复入口。
                if matches!(window.label(), "main" | "pet" | "bubble") {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
            // 主窗口一拿到焦点就收气泡：除了 show_main，任何把主窗口带到前面的路径
            // （单实例、托盘、任务栏）都不该让气泡压在页面上。
            if window.label() == "main" {
                if let tauri::WindowEvent::Focused(true) = event {
                    hide_bubble_window(window.app_handle());
                }
            }
            if window.label() == "pet" {
                if let tauri::WindowEvent::Moved(position) = event {
                    clamp_pet(window, *position);
                    let app = window.app_handle();
                    let bubble_visible = app
                        .try_state::<BubbleState>()
                        .and_then(|state| state.0.lock().ok().map(|data| data.visible))
                        .unwrap_or(false);
                    if bubble_visible {
                        let _ = place_bubble(app, None);
                    }
                }
            }
        })
        .setup(|app| {
            // 正式安装版写在 %LOCALAPPDATA%\PersonaHub；E2E/便携测试可用
            // PERSONA_HUB_HOME 指向临时目录，避免读写真数据。
            let root = match std::env::var_os("PERSONA_HUB_HOME") {
                Some(dir) if !dir.is_empty() => PathBuf::from(dir),
                _ => app.path().local_data_dir()?.join("PersonaHub"),
            };
            let data_dir = root.join("data");
            // 三个窗口共用同一个 WebView2 用户数据目录：微软文档明确“一个 user data folder
            // = 一套 WebView2 进程组（browser/GPU/utility）”，三套目录会把内存翻三倍。
            // 共用后只保留一个进程组，各窗口仍有自己的 renderer；透明窗/主题/拖拽都不依赖它。
            let webview_dir = root.join("webview");
            std::fs::create_dir_all(&data_dir)?;
            std::fs::create_dir_all(&webview_dir)?;

            app.manage(BubbleState(Mutex::new(BubbleData::empty())));
            app.manage(BubbleThemeState(Mutex::new(BubbleTheme::default())));

            let config_dir = data_dir.join("config");
            std::fs::create_dir_all(&config_dir)?;
            let pref_file = config_dir.join("autostart");
            let autostart_enabled = if cfg!(debug_assertions) {
                false
            } else if pref_file.exists() {
                std::fs::read_to_string(&pref_file)
                    .map(|value| value.trim() == "1")
                    .unwrap_or(false)
            } else {
                // 只在首次运行写默认值；之后不再每次启动强制 enable，
                // 否则用户在系统“启动应用”里禁用的状态会被覆盖。
                let _ = std::fs::write(&pref_file, "1");
                let _ = app.autolaunch().enable();
                true
            };
            let background = std::env::args_os().any(|arg| arg == std::ffi::OsStr::new("--autostart"));

            // 本地 API token：发布版 sidecar 要求每个 /api 请求带；主窗/桌宠都能拿到。
            let token = generate_api_token();
            app.manage(ApiToken(token.clone()));

            let url = if cfg!(debug_assertions) {
                "http://127.0.0.1:4173".to_string()
            } else {
                match start_sidecar(app, &data_dir, &token) {
                    Ok(url) => url,
                    Err(error) => {
                        let message = format!(
                            "本地服务启动失败：{error}\n\n请查看 {} 和 sidecar.log。",
                            data_dir.join("logs").join("startup.log").display()
                        );
                        append_log(&data_dir, &message);
                        show_error_dialog(&message);
                        std::process::exit(1);
                    }
                }
            };
            let start_url: tauri::Url = url.parse()?;
            app.manage(ApiBase(Mutex::new(
                start_url.to_string().trim_end_matches('/').to_string(),
            )));

            let theme_script = std::fs::read_to_string(
                data_dir.join("config").join("preferences.json"),
            )
            .ok()
            .and_then(|raw| serde_json::from_str::<serde_json::Value>(&raw).ok())
            .and_then(|value| value.get("theme").cloned())
            .and_then(|theme| {
                // 只取白名单字段，避免被篡改的 preferences.json
                // 把任意 JS 拼进 initialization_script。
                let mode = theme.get("mode")?.as_str()?;
                let accent = theme.get("accent")?.as_str()?;
                if !matches!(mode, "dark" | "light") {
                    return None;
                }
                if !["amber", "ocean", "sage", "rose", "lilac", "coral"].contains(&accent) {
                    return None;
                }
                let safe = serde_json::json!({ "mode": mode, "accent": accent });
                Some(format!("window.__PERSONA_THEME__ = {safe};"))
            })
            .unwrap_or_default();

            let main_icon = Image::from_bytes(include_bytes!("../icons/pet.png"))?;
            let mut builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::External(start_url.clone()))
                .title("Persona Hub")
                .icon(main_icon)?
                .inner_size(1100.0, 760.0)
                .min_inner_size(860.0, 600.0)
                .center();

            #[cfg(windows)]
            {
                builder = builder.data_directory(webview_dir.clone());
            }

            if background {
                builder = builder.visible(false);
            }
            // token 用 JSON 序列化后再拼，避免奇怪字符破坏 initialization_script。
            let token_script = format!(
                "window.__PERSONA_API_TOKEN__ = {};",
                serde_json::to_string(&token)?
            );
            builder = builder.initialization_script(format!("{token_script}{theme_script}"));

            let window = builder.build()?;
            if !background {
                // 从后台进程（脚本/计划任务）启动时，Windows 可能把首个窗口
                // 按隐藏/最小化状态创建；窗口出现后再还原一次。
                let restore = window.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(Duration::from_millis(700));
                    let _ = restore.unminimize();
                    let _ = restore.show();
                    let _ = restore.set_focus();
                });
                let _ = window.show();
            }

            let mut pet_builder = WebviewWindowBuilder::new(
                app,
                "pet",
                WebviewUrl::App("pet.html".into()),
            )
            .title("Persona Hub Pet")
                .inner_size(200.0, 200.0)
                .resizable(false)
                .decorations(false)
                .transparent(true)
                .always_on_top(true)
                .skip_taskbar(true)
                .shadow(false)
                .focused(false);

            if let Ok(Some(monitor)) = app.primary_monitor() {
                let scale = monitor.scale_factor();
                let width = monitor.size().width as f64 / scale;
                let height = monitor.size().height as f64 / scale;
                // 右下角是 Windows 通知弹出的位置；桌宠放高一点，避免点它时点到通知。
                let x = (width - 240.0).max(80.0);
                let y = (height - 460.0).max(80.0);
                pet_builder = pet_builder.position(x, y);
            }

            #[cfg(windows)]
            {
                pet_builder = pet_builder.data_directory(webview_dir.clone());
            }
            pet_builder = pet_builder.initialization_script(token_script.clone());

            let pet = pet_builder.build()?;
            let _ = pet.show();

            let mut bubble_builder = WebviewWindowBuilder::new(
                app,
                "bubble",
                WebviewUrl::App("bubble.html".into()),
            )
            .title("Persona Hub Bubble")
            .inner_size(BUBBLE_WIDTH, BUBBLE_WINDOW_MIN)
            .resizable(false)
            .decorations(false)
            .transparent(true)
            .always_on_top(true)
            .skip_taskbar(true)
            .shadow(false)
            .focused(false)
            .visible(false);

            #[cfg(windows)]
            {
                bubble_builder = bubble_builder.data_directory(webview_dir.clone());
            }
            bubble_builder = bubble_builder.initialization_script(token_script.clone());

            let bubble = bubble_builder.build()?;
            let _ = bubble.hide();

            if let Err(error) = setup_tray(app, autostart_enabled) {
                eprintln!("tray setup failed: {error}");
            }

            if !cfg!(debug_assertions) {
                watch_sidecar(app.handle().clone(), data_dir.clone());
            }

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app_handle, event| {
            if let RunEvent::Exit = event {
                SHUTTING_DOWN.store(true, Ordering::SeqCst);
                if let Some(sidecar) = app_handle.try_state::<Sidecar>() {
                    if let Ok(mut child) = sidecar.0.lock() {
                        if let Some(mut child) = child.take() {
                            let _ = child.kill();
                        }
                    }
                }
            }
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn messages_keep_newest_two_and_increment_nonce() {
        let mut data = BubbleData::empty();
        assert!(data.push_message("第一条"));
        assert!(data.push_message("第二条"));
        assert!(data.push_message("第三条"));
        assert_eq!(data.visible, true);
        assert_eq!(
            data.items.iter().map(|item| item.text.as_str()).collect::<Vec<_>>(),
            vec!["第二条", "第三条"]
        );
        assert_eq!(data.items.iter().filter(|item| item.kind == "message").count(), 2);
        assert!(data.nonce >= 3);
    }

    #[test]
    fn focus_stays_first_and_updates_in_place() {
        let mut data = BubbleData::empty();
        data.push_message("提醒");
        data.set_focus("专注 10:00", None);
        data.set_focus("专注 09:59", None);
        assert_eq!(data.items.len(), 2);
        assert_eq!(data.items[0].kind, "focus");
        assert_eq!(data.items[0].text, "专注 09:59");
        assert_eq!(data.items[1].text, "提醒");
    }

    #[test]
    fn dismiss_and_remove_focus_update_visibility() {
        let mut data = BubbleData::empty();
        data.set_focus("专注", None);
        data.push_message("提醒");
        assert_eq!(data.visible, true);

        assert_eq!(data.remove_focus(), false);
        assert_eq!(data.items.len(), 1);
        assert_eq!(data.items[0].kind, "message");

        let id = data.items[0].id.clone();
        assert_eq!(data.remove_item(&id), true);
        assert_eq!(data.visible, false);
    }

    #[test]
    fn empty_text_is_ignored() {
        let mut data = BubbleData::empty();
        assert_eq!(data.push_message("   "), false);
        assert_eq!(data.set_focus("", None), false);
        assert_eq!(data.items.len(), 0);
        assert_eq!(data.visible, false);
    }

    #[test]
    fn text_is_truncated_by_chars_not_bytes() {
        let mut data = BubbleData::empty();
        assert!(data.push_message(&"中".repeat(200)));
        assert_eq!(data.items[0].text.chars().count(), 120);
        assert!(data.set_focus(&"专".repeat(200), None));
        assert_eq!(data.items[0].text.chars().count(), 100);
    }

    #[test]
    fn focus_keeps_structured_meta_for_card() {
        let mut data = BubbleData::empty();
        let meta = FocusMeta {
            kind: "countdown".into(),
            status: "running".into(),
            elapsed_sec: 120,
            planned_sec: 1500,
            task_title: "写周报".into(),
            today_sec: 3000,
            today_sessions: 2,
        };
        assert!(data.set_focus("专注 23:00", Some(meta)));
        let item = &data.items[0];
        assert_eq!(item.kind, "focus");
        assert_eq!(item.meta.as_ref().map(|meta| meta.elapsed_sec), Some(120));
        assert_eq!(
            item.meta.as_ref().map(|meta| meta.task_title.as_str()),
            Some("写周报")
        );
    }

    #[test]
    fn bubble_height_is_clamped_to_window_limits() {
        assert_eq!(clamp_bubble_height(-10.0), BUBBLE_WINDOW_MIN);
        assert_eq!(clamp_bubble_height(100.0), 100.0);
        assert_eq!(clamp_bubble_height(9999.0), BUBBLE_WINDOW_MAX);
        assert_eq!(clamp_bubble_height(f64::NAN), BUBBLE_WINDOW_MIN);
    }

    #[test]
    fn clear_resets_visibility_and_bumps_nonce() {
        let mut data = BubbleData::empty();
        data.push_message("提醒");
        let before = data.nonce;
        data.clear();
        assert_eq!(data.visible, false);
        assert_eq!(data.items.len(), 0);
        assert_eq!(data.nonce, before.wrapping_add(1));
    }

    #[test]
    fn api_token_is_64_lowercase_hex_chars_and_changes_between_calls() {
        let first = generate_api_token();
        let second = generate_api_token();
        assert_eq!(first.len(), 64);
        assert!(first
            .chars()
            .all(|ch| ch.is_ascii_digit() || ('a'..='f').contains(&ch)));
        assert_ne!(first, second);
    }
}
