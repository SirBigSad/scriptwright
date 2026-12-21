// The whole Windows side: open the window, switch on the two plugins the web app uses, keep
// one secret for it, and open a web link in the browser. dialog = the system's Open and Save boxes. fs = reading and writing the file
// that was picked. The secret is the GitHub sync token: it goes to the Windows Credential Manager
// (the same place Windows keeps saved passwords), never into a file of the app.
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
    if !web || url.len() > 2000 || url.chars().any(|c| c.is_whitespace() || c.is_control() || c == '"') {
        return Err("not a web address".into());
    }
    #[cfg(target_os = "windows")]
    let made = std::process::Command::new("rundll32").arg("url.dll,FileProtocolHandler").arg(&url).spawn();
    #[cfg(target_os = "macos")]
    let made = std::process::Command::new("open").arg(&url).spawn();
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    let made = std::process::Command::new("xdg-open").arg(&url).spawn();
    made.map(|_| ()).map_err(|e| e.to_string())
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![secret_get, secret_set, open_link])
        .run(tauri::generate_context!())
        .expect("Scriptwright could not start");
}
