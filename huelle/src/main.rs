#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use std::{net::TcpListener, path::PathBuf, process::{Child, Command, Stdio}, sync::Mutex};
use tauri::{Manager, RunEvent, WebviewUrl, WebviewWindowBuilder};

struct Server(Mutex<Option<Child>>);

/// Startet das mitgelieferte Stellwerk neben dem Programm. Ohne `server`-Ordner (Entwicklung) läuft es bereits getrennt.
fn starte_server(port: u16, spielstand: PathBuf) -> std::io::Result<Option<Child>> {
    let ort = std::env::current_exe()?.parent().map(PathBuf::from).unwrap_or_default();
    let node = ort.join(if cfg!(windows) { "node.exe" } else { "node" });
    let skript = ort.join("server").join("server.mjs");
    if !skript.exists() { return Ok(None); }
    let mut c = Command::new(node);
    // Schließt das Programm, endet die Standardeingabe. Der Server speichert dann und beendet sich.
    c.arg(skript).arg("--mit-programm").env("PORT", port.to_string()).env("SPIELSTAND", spielstand).stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::null());
    #[cfg(windows)]
    { use std::os::windows::process::CommandExt; c.creation_flags(0x0800_0000); }
    c.spawn().map(Some)
}

fn main() {
    // Aufruf mit `--fenster <name>` startet direkt mit einer bestimmten Ansicht.
    let args: Vec<String> = std::env::args().collect();
    let fenster = args.iter().position(|a| a == "--fenster").and_then(|i| args.get(i + 1)).cloned()
        .filter(|f| f.chars().all(|c| c.is_ascii_lowercase())).unwrap_or_else(|| "gesamt".into());
    tauri::Builder::default()
        // Merkt sich Größe und Platz jedes Fensters, auch auf dem zweiten Monitor.
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .setup(move |app| {
            let frei = std::env::var("STELLWERK_PORT").ok().and_then(|p| p.parse().ok());
            let port = match frei { Some(p) => p, None => TcpListener::bind("127.0.0.1:0")?.local_addr()?.port() };
            let kind = starte_server(port, app.path().app_data_dir()?.join("spielstand"))?;
            let port = if kind.is_some() || frei.is_some() { port } else { 8080 };
            app.manage(Server(Mutex::new(kind)));
            WebviewWindowBuilder::new(app, &fenster, WebviewUrl::App(format!("index.html?fenster={fenster}&port={port}").into()))
                .title("Stellwerk Lindental").inner_size(1400.0, 800.0).build()?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Programm konnte nicht starten")
        .run(|app, ereignis| if let RunEvent::Exit = ereignis {
            if let Some(mut k) = app.state::<Server>().0.lock().ok().and_then(|mut s| s.take()) { drop(k.stdin.take()); let _ = k.wait(); }
        });
}
