// The window: files Windows hands to the app, where the window opens, and closing it.
use std::collections::VecDeque;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::Duration;
use tauri::ipc::Response;
use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, State, Window, WindowEvent,
};

const MAIN: &str = "main";

// ---------- files opened with the app ----------
// A double-click or "Open with" starts the app with the file's path. The web part never gets a path
// and cannot ask for one: it can only take the files waiting here, which Windows handed over.
const KINDS: [&str; 9] = [
    "fdx",
    "fountain",
    "spmd",
    "scriptwright",
    "json",
    "txt",
    "md",
    "docx",
    "pdf",
];
const LARGEST: u64 = 500 * 1024 * 1024;

pub struct Waiting(Mutex<VecDeque<PathBuf>>);

impl Waiting {
    pub fn from_start() -> Self {
        let cwd = std::env::current_dir().unwrap_or_default();
        let args = std::env::args_os().map(|a| a.to_string_lossy().into_owned());
        Waiting(Mutex::new(files_in(args, &cwd).into()))
    }
}

/// The files among a start's arguments. The first argument is the app itself.
fn files_in(args: impl IntoIterator<Item = String>, cwd: &Path) -> Vec<PathBuf> {
    args.into_iter()
        .skip(1)
        .filter(|a| !a.starts_with('-'))
        .map(|a| cwd.join(a))
        .filter(|p| {
            let kind = p
                .extension()
                .unwrap_or_default()
                .to_string_lossy()
                .to_lowercase();
            KINDS.contains(&kind.as_str()) && p.is_file()
        })
        .collect()
}

/// The app was started again while it runs: its files come here, and the window to the front.
pub fn hand_over(app: &AppHandle, args: Vec<String>, cwd: String) {
    let files = files_in(args, Path::new(&cwd));
    if !files.is_empty() {
        app.state::<Waiting>().0.lock().unwrap().extend(files);
        let _ = app.emit_to(MAIN, "file-waiting", ());
    }
    if let Some(w) = app.get_webview_window(MAIN) {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// The name of the first file that waits, without its folder.
#[tauri::command]
pub fn file_name(waiting: State<Waiting>) -> Option<String> {
    let files = waiting.0.lock().unwrap();
    let name = files.front()?.file_name()?;
    Some(name.to_string_lossy().into_owned())
}

/// Takes the first file that waits: what is in it.
#[tauri::command(async)]
pub fn file_take(waiting: State<Waiting>) -> Result<Response, String> {
    let path = waiting
        .0
        .lock()
        .unwrap()
        .pop_front()
        .ok_or("no file waits")?;
    let size = std::fs::metadata(&path).map_err(|e| e.to_string())?.len();
    if size > LARGEST {
        return Err("too large".into());
    }
    std::fs::read(&path)
        .map(Response::new)
        .map_err(|e| e.to_string())
}

// ---------- where the window opens ----------
type Rect = (i32, i32, i32, i32); // x, y, width, height

/// Whether enough of the window's top edge lies on a screen to take hold of it with the mouse, and
/// the window is no larger than all the screens together.
fn in_reach(win: Rect, screens: &[Rect]) -> bool {
    let across = screens.iter().map(|s| s.0 + s.2).max().unwrap_or(0)
        - screens.iter().map(|s| s.0).min().unwrap_or(0);
    let down = screens.iter().map(|s| s.1 + s.3).max().unwrap_or(0)
        - screens.iter().map(|s| s.1).min().unwrap_or(0);
    win.2 <= across + 40
        && win.3 <= down + 40
        && screens.iter().any(|s| {
            let wide = (win.0 + win.2).min(s.0 + s.2) - win.0.max(s.0);
            wide >= 160 && win.1 >= s.1 - 8 && win.1 + 40 <= s.1 + s.3
        })
}

/// The window is made hidden and put where it was by the window-state plugin. A screen that is gone,
/// or a smaller one, can leave it out of reach or too large: then it goes to the middle of the main one.
pub fn first_show(app: &AppHandle) {
    let Some(w) = app.get_webview_window(MAIN) else {
        return;
    };
    let maximised = w.is_maximized().unwrap_or(false);
    if let (false, Ok(at), Ok(size), Ok(all)) = (
        maximised,
        w.outer_position(),
        w.outer_size(),
        w.available_monitors(),
    ) {
        let screens: Vec<Rect> = all
            .iter()
            .map(|m| {
                (
                    m.position().x,
                    m.position().y,
                    m.size().width as i32,
                    m.size().height as i32,
                )
            })
            .collect();
        let win = (at.x, at.y, size.width as i32, size.height as i32);
        if !screens.is_empty() && !in_reach(win, &screens) {
            let main = w.primary_monitor().ok().flatten();
            let s = main.map_or(screens[0], |m| {
                (
                    m.position().x,
                    m.position().y,
                    m.size().width as i32,
                    m.size().height as i32,
                )
            });
            let (wide, high) = (win.2.min(s.2 * 9 / 10), win.3.min(s.3 * 85 / 100));
            let _ = w.set_size(PhysicalSize::new(wide.max(1) as u32, high.max(1) as u32));
            let _ = w.set_position(PhysicalPosition::new(
                s.0 + (s.2 - wide) / 2,
                s.1 + (s.3 - high) / 2,
            ));
        }
    }
    let _ = w.show();
    let _ = w.set_focus();
}

// ---------- closing ----------
/// How long the page may take to save before the window closes all the same.
const PATIENCE: Duration = Duration::from_secs(4);

#[derive(Default)]
struct Close {
    /// Which press of the close button is being answered; 0 when none is.
    now: u32,
    presses: u32,
    /// The page said once that it could not save. The next press closes, whatever it says.
    warned: bool,
}
#[derive(Default)]
pub struct Closing(Mutex<Close>);

/// The close button does not close at once: the page saves first and says so (`saved_for_close`).
/// A page that does not answer in time cannot hold the window open.
pub fn on_window_event(window: &Window, event: &WindowEvent) {
    let WindowEvent::CloseRequested { api, .. } = event else {
        return;
    };
    api.prevent_close();
    let state = window.state::<Closing>();
    let press = {
        let mut c = state.0.lock().unwrap();
        if c.now != 0 {
            return;
        }
        c.presses += 1;
        c.now = c.presses;
        c.now
    };
    // Out of the full screen first, so that the size remembered is the window's own.
    if window.is_fullscreen().unwrap_or(false) {
        let _ = window.set_fullscreen(false);
    }
    let _ = window.emit_to(MAIN, "closing", ());
    let window = window.clone();
    std::thread::spawn(move || {
        std::thread::sleep(PATIENCE);
        if window.state::<Closing>().0.lock().unwrap().now == press {
            let _ = window.destroy();
        }
    });
}

/// The page's answer: everything is on the disk, or it could not be written.
#[tauri::command]
pub fn saved_for_close(window: Window, closing: State<Closing>, saved: bool) {
    let mut c = closing.0.lock().unwrap();
    if c.now == 0 {
        return;
    }
    if saved || c.warned {
        let _ = window.destroy();
    } else {
        c.warned = true;
        c.now = 0;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_window_is_in_reach_only_where_its_top_edge_can_be_taken_hold_of() {
        let one = [(0, 0, 1920, 1080)];
        let two = [(0, 0, 1920, 1080), (1920, 0, 2560, 1440)];
        assert!(in_reach((100, 100, 1280, 860), &one));
        assert!(in_reach((-7, -7, 1280, 860), &one)); // Windows draws a border past the edge
        assert!(in_reach((2400, 200, 1280, 860), &two));
        assert!(!in_reach((2400, 200, 1280, 860), &one)); // the second screen is gone
        assert!(!in_reach((1900, 100, 1280, 860), &one)); // a sliver
        assert!(!in_reach((100, 1070, 1280, 860), &one)); // under the bottom edge
        assert!(!in_reach((100, -300, 1280, 860), &one)); // its title bar is above the screen
        assert!(!in_reach((0, 0, 2560, 1400), &one)); // it was on a larger screen
        assert!(in_reach(
            (-1500, 50, 1280, 860),
            &[(0, 0, 1920, 1080), (-1920, 0, 1920, 1080)]
        ));
    }

    #[test]
    fn only_files_that_are_there_and_of_a_kind_the_app_reads_are_taken() {
        let dir = std::env::temp_dir().join(format!("scriptwright-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        for n in ["My play.FDX", "b.fountain", "c.exe"] {
            std::fs::write(dir.join(n), "x").unwrap();
        }
        let args = [
            "app.exe",
            "My play.FDX",
            "--flag",
            "b.fountain",
            "c.exe",
            "gone.fdx",
        ];
        let got = files_in(args.map(String::from), &dir);
        assert_eq!(got, vec![dir.join("My play.FDX"), dir.join("b.fountain")]);
        let whole = dir.join("b.fountain").to_string_lossy().into_owned();
        assert_eq!(
            files_in(["app".into(), whole], Path::new("/")),
            vec![dir.join("b.fountain")]
        );
        assert!(files_in(["b.fountain".into()], &dir).is_empty()); // the first is the app itself
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
