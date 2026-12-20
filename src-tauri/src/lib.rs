// The whole Windows side: open the window and switch on the two plugins the web app uses.
// dialog = the system's Open and Save boxes. fs = reading and writing the file that was picked.
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .run(tauri::generate_context!())
        .expect("Scriptwright could not start");
}
