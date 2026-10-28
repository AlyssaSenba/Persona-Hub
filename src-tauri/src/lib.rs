use std::io::Write;
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use tauri::{Manager, RunEvent, WebviewUrl, WebviewWindowBuilder};

struct Sidecar(Mutex<Option<Child>>);

fn free_port() -> std::io::Result<u16> {
    let listener = TcpListener::bind("127.0.0.1:0")?;
    Ok(listener.local_addr()?.port())
}

fn wait_for_port(port: u16, timeout: Duration) -> bool {
    let address: SocketAddr = match format!("127.0.0.1:{port}").parse() {
        Ok(address) => address,
        Err(_) => return false,
    };
    let deadline = Instant::now() + timeout;
    while Instant::now() < deadline {
        if TcpStream::connect_timeout(&address, Duration::from_millis(300)).is_ok() {
            return true;
        }
        std::thread::sleep(Duration::from_millis(150));
    }
    false
}

/// 启动打包进 resources 的 Node sidecar；数据目录由 Tauri 传入，源文件不被修改。
fn start_sidecar(app: &tauri::App, data_dir: &Path) -> Result<String, Box<dyn std::error::Error>> {
    let app_dir = app.path().resource_dir()?.join("app");
    let persona = data_dir.join("persona.md");
    if !persona.exists() {
        std::fs::copy(app_dir.join("persona.md"), &persona)?;
    }

    let logs = data_dir.join("logs");
    std::fs::create_dir_all(&logs)?;
    let mut log = std::fs::File::create(logs.join("sidecar.log"))?;
    writeln!(log, "app_dir={}", app_dir.display())?;

    let port = free_port()?;
    let node = app_dir.join(if cfg!(windows) { "node.exe" } else { "node" });
    let server = app_dir.join("server").join("index.mts");

    let mut child = Command::new(&node)
        .arg("--experimental-strip-types")
        .arg("--no-warnings")
        .arg(&server)
        .current_dir(data_dir)
        .env("PORT", port.to_string())
        .env("NO_OPEN", "1")
        .env("PERSONA_WEB_ROOT", app_dir.join("renderer"))
        .env("PERSONA_PARENT_PID", std::process::id().to_string())
        .stdout(Stdio::from(log.try_clone()?))
        .stderr(Stdio::from(log))
        .spawn()?;

    if !wait_for_port(port, Duration::from_secs(20)) {
        let _ = child.kill();
        return Err("sidecar did not start within 20s; see data/logs/sidecar.log".into());
    }

    app.manage(Sidecar(Mutex::new(Some(child))));
    Ok(format!("http://127.0.0.1:{port}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let root = app.path().local_data_dir()?.join("PersonaHub");
            let data_dir = root.join("data");
            let webview_dir = root.join("webview");
            std::fs::create_dir_all(&data_dir)?;
            std::fs::create_dir_all(&webview_dir)?;

            let url = if cfg!(debug_assertions) {
                "http://127.0.0.1:4173".to_string()
            } else {
                start_sidecar(app, &data_dir)?
            };
            let url: tauri::Url = url.parse()?;

            let mut builder = WebviewWindowBuilder::new(app, "main", WebviewUrl::External(url))
                .title("Persona Hub")
                .inner_size(1100.0, 760.0)
                .min_inner_size(860.0, 600.0)
                .center();

            #[cfg(windows)]
            {
                builder = builder.data_directory(webview_dir);
            }

            let window = builder.build()?;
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
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app_handle, event| {
            if let RunEvent::Exit = event {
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
