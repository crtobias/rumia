use std::fs::{self, File};
use std::io;
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use flate2::read::GzDecoder;
use serde::Serialize;
use tauri::path::BaseDirectory;
use tauri::{AppHandle, Manager};

const ARCHIVE: &str = "resources/rumia-server.tar.gz";
const IDENTITY: &str = "resources/rumia-server.id";
const PROGRAM: &str = if cfg!(windows) { "rumia-server.exe" } else { "rumia-server" };
const FIRST_PORT: u16 = 8000;
const PORT_STEP: u16 = 10;
const PORT_ATTEMPTS: u16 = 50;
const STOP_TIMEOUT: Duration = Duration::from_secs(12);
const LOG_TAIL_CHARS: usize = 1500;

#[derive(Clone, Copy)]
pub struct Ports {
    pub api: u16,
    pub mcp: u16,
}

impl Ports {
    pub fn pick() -> Self {
        let api = (0..PORT_ATTEMPTS)
            .map(|attempt| FIRST_PORT + attempt * PORT_STEP)
            .find(|port| is_free(*port) && is_free(port + 1))
            .unwrap_or(FIRST_PORT);
        Ports { api, mcp: api + 1 }
    }
}

fn is_free(port: u16) -> bool {
    let answers = [format!("127.0.0.1:{port}"), format!("[::1]:{port}")]
        .iter()
        .filter_map(|address| address.parse::<SocketAddr>().ok())
        .any(|address| TcpStream::connect_timeout(&address, Duration::from_millis(300)).is_ok());
    !answers && TcpListener::bind(("127.0.0.1", port)).is_ok()
}

#[derive(Clone, Serialize)]
#[serde(tag = "state", content = "detail", rename_all = "lowercase")]
pub enum Status {
    External,
    Unpacking,
    Running,
    Failed(String),
}

struct Running {
    child: Child,
    stdin: Option<ChildStdin>,
}

pub struct Server {
    status: Mutex<Status>,
    running: Mutex<Option<Running>>,
}

impl Server {
    pub fn new(bundled: bool) -> Self {
        let status = if bundled { Status::Unpacking } else { Status::External };
        Server { status: Mutex::new(status), running: Mutex::new(None) }
    }

    fn set(&self, status: Status) {
        *self.status.lock().unwrap() = status;
    }

    pub fn stop(&self) {
        let Some(mut running) = self.running.lock().unwrap().take() else { return };
        drop(running.stdin.take());
        let deadline = Instant::now() + STOP_TIMEOUT;
        while Instant::now() < deadline {
            if !matches!(running.child.try_wait(), Ok(None)) {
                return;
            }
            std::thread::sleep(Duration::from_millis(50));
        }
        let _ = running.child.kill();
    }
}

pub fn is_bundled(app: &AppHandle) -> bool {
    resource(app, ARCHIVE).is_some_and(|path| path.is_file())
}

fn resource(app: &AppHandle, name: &str) -> Option<PathBuf> {
    app.path().resolve(name, BaseDirectory::Resource).ok()
}

fn data_folder(app: &AppHandle) -> Result<PathBuf, String> {
    app.path().app_local_data_dir().map_err(|error| error.to_string())
}

pub fn launch(app: AppHandle, ports: Ports) {
    std::thread::spawn(move || {
        let server = app.state::<Server>();
        match unpack(&app).and_then(|folder| start(&app, &folder, ports)) {
            Ok(running) => {
                *server.running.lock().unwrap() = Some(running);
                server.set(Status::Running);
            }
            Err(detail) => server.set(Status::Failed(detail)),
        }
    });
}

fn unpack(app: &AppHandle) -> Result<PathBuf, String> {
    let identity = resource(app, IDENTITY)
        .and_then(|path| fs::read_to_string(path).ok())
        .ok_or("Falta el motor de Rumia adentro de la app. Volvé a instalarla.")?;
    let versions = data_folder(app)?.join("server");
    let target = versions.join(identity.trim());
    if target.join(PROGRAM).is_file() {
        return Ok(target);
    }
    let archive = resource(app, ARCHIVE).ok_or("Falta el motor de Rumia adentro de la app.")?;
    replace_versions(&versions, &target, &archive).map_err(|error| format!("No se pudo preparar Rumia: {error}"))?;
    Ok(target)
}

fn replace_versions(versions: &Path, target: &Path, archive: &Path) -> io::Result<()> {
    if versions.exists() {
        fs::remove_dir_all(versions)?;
    }
    let unfinished = versions.join("unpacking");
    fs::create_dir_all(&unfinished)?;
    tar::Archive::new(GzDecoder::new(File::open(archive)?)).unpack(&unfinished)?;
    fs::rename(unfinished, target)
}

fn start(app: &AppHandle, folder: &Path, ports: Ports) -> Result<Running, String> {
    let data = data_folder(app)?.join("library");
    let log = log_file(app)?;
    fs::create_dir_all(log.parent().unwrap()).map_err(|error| error.to_string())?;
    let output = File::create(&log).map_err(|error| error.to_string())?;
    let errors = output.try_clone().map_err(|error| error.to_string())?;
    let mut command = Command::new(folder.join(PROGRAM));
    command
        .arg("--data-dir").arg(data)
        .args(["--api-port", &ports.api.to_string(), "--mcp-port", &ports.mcp.to_string(), "--follow-parent"])
        .env_remove("LD_LIBRARY_PATH")
        .env_remove("PYTHONHOME")
        .env_remove("PYTHONPATH")
        .env("PYTHONUTF8", "1")
        .stdin(Stdio::piped())
        .stdout(output)
        .stderr(errors);
    hide_console(&mut command);
    let mut child = command.spawn().map_err(|error| format!("No se pudo abrir el motor de Rumia: {error}"))?;
    let stdin = child.stdin.take();
    Ok(Running { child, stdin })
}

#[cfg(windows)]
fn hide_console(command: &mut Command) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    command.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(not(windows))]
fn hide_console(_: &mut Command) {}

fn log_file(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(data_folder(app)?.join("logs").join("server.log"))
}

fn log_tail(app: &AppHandle) -> String {
    let text = log_file(app).ok().and_then(|path| fs::read(path).ok()).unwrap_or_default();
    let text = String::from_utf8_lossy(&text);
    let skipped = text.chars().count().saturating_sub(LOG_TAIL_CHARS);
    text.chars().skip(skipped).collect()
}

#[tauri::command]
pub fn server_status(app: AppHandle) -> Status {
    let server = app.state::<Server>();
    if let Some(running) = server.running.lock().unwrap().as_mut() {
        if let Ok(Some(_)) = running.child.try_wait() {
            server.set(Status::Failed(log_tail(&app)));
        }
    }
    let status = server.status.lock().unwrap().clone();
    status
}
