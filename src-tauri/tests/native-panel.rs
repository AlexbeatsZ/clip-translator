//! Uses real Windows HWNDs without capturing input or contacting a translation provider.
#![cfg(target_os = "windows")]

#[allow(dead_code)]
#[path = "../src/overlay.rs"]
mod overlay;

use std::{
    sync::mpsc,
    thread,
    time::{Duration, Instant},
};
use tauri::Manager;
use windows::Win32::{
    Foundation::HWND,
    UI::WindowsAndMessaging::{GetForegroundWindow, IsWindowVisible},
};

fn wait_for_visibility(hwnd: HWND, visible: bool) {
    let deadline = Instant::now() + Duration::from_secs(2);
    while unsafe { IsWindowVisible(hwnd).as_bool() } != visible {
        assert!(
            Instant::now() < deadline,
            "native panel visibility did not become {visible}"
        );
        thread::sleep(Duration::from_millis(20));
    }
}

#[test]
#[ignore = "opens a real floating window; requires an unlocked Windows desktop"]
fn panel_hides_after_native_show_and_can_reopen() {
    let (send, receive) = mpsc::channel();
    let app = tauri::Builder::default()
        .any_thread()
        .setup(move |app| {
            overlay::create_result_panel(app)?;
            let handle = app.handle().clone();
            thread::spawn(move || {
                let outcome = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                    let window = handle.get_webview_window(overlay::PANEL_LABEL).unwrap();
                    let hwnd = HWND(window.hwnd().unwrap().0 as _);
                    let foreground = unsafe { GetForegroundWindow() };
                    wait_for_visibility(hwnd, false);
                    for pinned in [false, true, false] {
                        overlay::show_result_panel(&handle, false).unwrap();
                        wait_for_visibility(hwnd, true);
                        assert!(overlay::is_visible());
                        assert_eq!(
                            unsafe { GetForegroundWindow() },
                            foreground,
                            "show stole focus"
                        );
                        overlay::set_pinned(pinned);
                        overlay::hide_result_panel(&handle).unwrap();
                        wait_for_visibility(hwnd, false);
                        assert!(!overlay::is_visible());
                        overlay::hide_result_panel(&handle).unwrap();
                        wait_for_visibility(hwnd, false);
                    }
                }));
                send.send(outcome).unwrap();
                handle.exit(0);
            });
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("build native panel fixture");
    app.run_return(|_, _| {});
    if let Err(panic) = receive.recv().expect("native panel fixture result") {
        std::panic::resume_unwind(panic);
    }
}
