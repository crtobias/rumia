mod server;

use server::{Ports, Server};
use tauri::{Manager, RunEvent, WebviewWindowBuilder};

const MAIN_WINDOW: &str = "main";

fn share_address(ports: Option<Ports>) -> String {
  match ports {
    Some(ports) => format!(
      "localStorage.setItem('rumia.localApi', 'http://localhost:{}'); localStorage.setItem('rumia.localMcp', 'http://localhost:{}/mcp');",
      ports.api, ports.mcp
    ),
    None => "localStorage.removeItem('rumia.localApi'); localStorage.removeItem('rumia.localMcp');".into(),
  }
}

fn open_main_window(app: &tauri::App, ports: Option<Ports>) -> tauri::Result<()> {
  let config = app.config().app.windows.iter().find(|window| window.label == MAIN_WINDOW).expect("main window config");
  WebviewWindowBuilder::from_config(app.handle(), config)?.initialization_script(share_address(ports)).build()?;
  Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_single_instance::init(|app, _, _| {
      if let Some(window) = app.get_webview_window(MAIN_WINDOW) {
        let _ = window.unminimize();
        let _ = window.set_focus();
      }
    }))
    .plugin(tauri_plugin_opener::init())
    .plugin(tauri_plugin_dialog::init())
    .invoke_handler(tauri::generate_handler![server::server_status])
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      let ports = server::is_bundled(app.handle()).then(Ports::pick);
      app.manage(Server::new(ports.is_some()));
      if let Some(ports) = ports {
        server::launch(app.handle().clone(), ports);
      }
      open_main_window(app, ports)?;
      Ok(())
    })
    .build(tauri::generate_context!())
    .expect("error while building tauri application")
    .run(|app, event| {
      if let RunEvent::Exit = event {
        app.state::<Server>().stop();
      }
    });
}
