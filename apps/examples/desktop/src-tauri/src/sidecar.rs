//! Starts the API that is packed with the app, and stops it when the app ends.
//!
//! The API watches its stdin. Closing it is the signal to stop, and the system closes it for us if
//! the app crashes, so the API never outlives the app. `src/sidecar.ts` is the other side.

use std::{
    error::Error,
    io::{self, BufRead, BufReader, Write},
    process::{Child, Command, Stdio},
    sync::{Mutex, mpsc},
    thread,
    time::{Duration, Instant},
};

use tauri::{AppHandle, Manager, State};

const START_LIMIT: Duration = Duration::from_secs(15);
const STOP_LIMIT: Duration = Duration::from_secs(5);

#[derive(Clone, serde::Serialize)]
pub struct Connection {
    url: String,
    token: String,
}

#[derive(serde::Deserialize)]
struct Ready {
    port: u16,
}

struct Process(Mutex<Child>);

/// Called by the page. Other pages and programs can't call it.
#[tauri::command]
pub fn api(connection: State<Connection>) -> Connection {
    connection.inner().clone()
}

pub fn start(app: &mut tauri::App) -> Result<(), Box<dyn Error>> {
    let data = match std::env::var_os("MY_BUNNY_APP_DATA") {
        Some(path) => path.into(),
        None => app.path().app_data_dir()?,
    };
    std::fs::create_dir_all(&data)?;

    // Tauri puts the sidecar next to the app's own executable.
    let name = format!("my-bunny-app-api{}", std::env::consts::EXE_SUFFIX);
    let mut command = Command::new(tauri::process::current_binary(&app.env())?.with_file_name(name));
    command.arg(&data).stdin(Stdio::piped()).stdout(Stdio::piped());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    let mut child = command.spawn()?;

    let mut secret = [0u8; 32];
    getrandom::fill(&mut secret)?;
    let token: String = secret.iter().map(|byte| format!("{byte:02x}")).collect();
    if let Some(stdin) = child.stdin.as_mut() {
        writeln!(stdin, "{token}")?;
    }

    // The first line says where the API listens. The rest are its logs, passed on as they come.
    let mut output = BufReader::new(child.stdout.take().ok_or("the API has no output")?);
    let (sender, receiver) = mpsc::channel();
    thread::spawn(move || {
        let mut line = String::new();
        let _ = output.read_line(&mut line);
        let _ = io::stdout().write_all(line.as_bytes());
        let _ = sender.send(line);
        let _ = io::copy(&mut output, &mut io::stdout());
    });
    app.manage(Process(Mutex::new(child)));

    let line = receiver.recv_timeout(START_LIMIT).map_err(|_| "the API took too long to start")?;
    let ready: Ready = serde_json::from_str(&line).map_err(|_| "the API could not start")?;
    let url = format!("http://127.0.0.1:{}", ready.port);
    app.manage(Connection { url, token });
    Ok(())
}

/// Lets the API finish its requests and close its database.
pub fn stop(app: &AppHandle) {
    let Some(process) = app.try_state::<Process>() else { return };
    let Ok(mut child) = process.0.lock() else { return };
    drop(child.stdin.take());
    let deadline = Instant::now() + STOP_LIMIT;
    while Instant::now() < deadline {
        if !matches!(child.try_wait(), Ok(None)) {
            return;
        }
        thread::sleep(Duration::from_millis(10));
    }
    let _ = child.kill();
    let _ = child.wait();
}
