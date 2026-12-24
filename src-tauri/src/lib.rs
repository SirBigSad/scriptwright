// The whole Windows side. The window itself (its place, closing it, files handed to it) is in
// shell.rs. Here: the plugins the web app uses, its secrets, and opening a web link in the browser.
// dialog = the system's Open and Save boxes. fs = reading and writing the file that was picked.
// window-state = the window opens where it was. single-instance = a second start goes to the window
// that is already open. The secrets go to the Windows Credential Manager (the same place Windows
// keeps saved passwords), never into a file of the app.
mod shell;

const SERVICE: &str = "Scriptwright";

#[tauri::command]
fn secret_get(name: String) -> Result<Option<String>, String> {
    let entry = keyring::Entry::new(SERVICE, &name).map_err(|e| e.to_string())?;
    match entry.get_password() {
        Ok(value) => Ok(Some(value)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
fn secret_set(name: String, value: Option<String>) -> Result<(), String> {
    let entry = keyring::Entry::new(SERVICE, &name).map_err(|e| e.to_string())?;
    match value {
        Some(v) => entry.set_password(&v).map_err(|e| e.to_string()),
        None => match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(e.to_string()),
        },
    }
}

// A research link opens in the default browser, outside the app. Only plain web addresses are let
// through, and the address is handed over as one argument, never through a command line.
#[tauri::command]
fn open_link(url: String) -> Result<(), String> {
    let web = url.starts_with("https://") || url.starts_with("http://");
    if !web
        || url.len() > 2000
        || url
            .chars()
            .any(|c| c.is_whitespace() || c.is_control() || c == '"')
    {
        return Err("not a web address".into());
    }
    #[cfg(target_os = "windows")]
    let made = std::process::Command::new("rundll32")
        .arg("url.dll,FileProtocolHandler")
        .arg(&url)
        .spawn();
    #[cfg(target_os = "macos")]
    let made = std::process::Command::new("open").arg(&url).spawn();
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    let made = std::process::Command::new("xdg-open").arg(&url).spawn();
    made.map(|_| ()).map_err(|e| e.to_string())
}

pub fn run() {
    use tauri_plugin_window_state::{Builder as WindowState, StateFlags};
    tauri::Builder::default()
        // First of all, so that a second start ends before it opens anything.
        .plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
            shell::hand_over(app, args, cwd)
        }))
        .plugin(
            WindowState::new()
                .with_state_flags(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED)
                .build(),
        )
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .manage(shell::Waiting::from_start())
        .manage(shell::Closing::default())
        .setup(|app| {
            shell::first_show(app.handle());
            Ok(())
        })
        .on_window_event(shell::on_window_event)
        .invoke_handler(tauri::generate_handler![
            secret_get,
            secret_set,
            open_link,
            shell::file_name,
            shell::file_take,
            shell::saved_for_close
        ])
        .run(tauri::generate_context!())
        .expect("Scriptwright could not start");
}
