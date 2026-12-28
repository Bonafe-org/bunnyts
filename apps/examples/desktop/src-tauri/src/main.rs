// Without this, Windows opens a console next to the window.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

#[cfg(feature = "sidecar")]
mod sidecar;

use tauri::WebviewWindowBuilder;

fn main() {
    let builder = tauri::Builder::default();
    #[cfg(feature = "sidecar")]
    let builder = builder.invoke_handler(tauri::generate_handler![sidecar::api]);

    let app = builder
        .setup(|app| {
            // The API first, so the page never asks for it before it runs.
            #[cfg(feature = "sidecar")]
            sidecar::start(app)?;
            let window = app.config().app.windows[0].clone();
            WebviewWindowBuilder::from_config(app.handle(), &window)?.build()?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("the app could not start");

    app.run(|_app, _event| {
        #[cfg(feature = "sidecar")]
        if let tauri::RunEvent::Exit = _event {
            sidecar::stop(_app);
        }
    });
}
