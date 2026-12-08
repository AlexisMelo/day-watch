mod config;
mod feeds;
mod placement;
mod todos;
mod tray;

use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard};
use std::time::{SystemTime, UNIX_EPOCH};

use config::Config;
use feeds::FeedResult;
use todos::Todo;
use tauri::menu::CheckMenuItem;
use tauri::{
    AppHandle, Emitter, Manager, RunEvent, State, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, WindowEvent, Wry,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_window_state::StateFlags;

const MAIN: &str = "main";
const SETTINGS: &str = "settings";

pub struct AppState {
    config: Mutex<Config>,
    config_path: PathBuf,
    cache_dir: PathBuf,
    client: reqwest::Client,
    pin_item: Mutex<Option<CheckMenuItem<Wry>>>,
    todos: Mutex<Vec<Todo>>,
    todos_path: PathBuf,
}

impl AppState {
    fn lock_config(&self) -> MutexGuard<'_, Config> {
        self.config.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    pub fn config(&self) -> Config {
        self.lock_config().clone()
    }

    fn lock_todos(&self) -> MutexGuard<'_, Vec<Todo>> {
        self.todos.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }
}

// ---------------------------------------------------------------------------
// Fenêtres
// ---------------------------------------------------------------------------

pub fn show_widget(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(MAIN) {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

pub fn toggle_widget(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(MAIN) {
        if window.is_visible().unwrap_or(false) {
            let _ = window.hide();
        } else {
            show_widget(app);
        }
    }
}

/// Ouvre (ou réaffiche) la fenêtre des réglages.
///
/// Sous Windows, créer une fenêtre depuis le fil principal (menu de l'icône, commande
/// synchrone) fige toute l'app : WebView2 attend la boucle d'événements que l'appel
/// occupe déjà, et la fenêtre reste blanche. Le travail se fait donc dans un fil à part.
pub fn show_settings(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || open_settings_window(&app));
}

fn open_settings_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(SETTINGS) {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
        return;
    }
    let built = WebviewWindowBuilder::new(app, SETTINGS, WebviewUrl::App("settings.html".into()))
        .title("Day watch — Réglages")
        .inner_size(560.0, 720.0)
        .min_inner_size(440.0, 480.0)
        .center()
        .build();
    if let Err(error) = built {
        log::warn!("Ouverture des réglages impossible : {error}");
    }
}

/// Recentre le widget s'il a été enregistré sur un écran qui n'est plus branché.
fn ensure_on_screen(window: &WebviewWindow) {
    let (Ok(pos), Ok(size), Ok(monitors)) = (
        window.outer_position(),
        window.outer_size(),
        window.available_monitors(),
    ) else {
        return;
    };
    let visible = monitors.iter().any(|monitor| {
        let mp = monitor.position();
        let ms = monitor.size();
        let left = pos.x.max(mp.x);
        let top = pos.y.max(mp.y);
        let right = (pos.x + size.width as i32).min(mp.x + ms.width as i32);
        let bottom = (pos.y + size.height as i32).min(mp.y + ms.height as i32);
        right - left >= 80 && bottom - top >= 40
    });
    if !visible {
        let _ = window.center();
    }
}

// ---------------------------------------------------------------------------
// Réglages
// ---------------------------------------------------------------------------

fn sync_autostart(app: &AppHandle, enabled: bool) {
    // En développement, on ne touche pas au démarrage de Windows : le lien pointerait
    // vers l'exécutable de test.
    if cfg!(debug_assertions) {
        return;
    }
    let launcher = app.autolaunch();
    let current = launcher.is_enabled().unwrap_or(false);
    let result = match (enabled, current) {
        (true, false) => launcher.enable(),
        (false, true) => launcher.disable(),
        _ => Ok(()),
    };
    if let Err(error) = result {
        log::warn!("Lancement au démarrage non modifié : {error}");
    }
}

fn apply_config(app: &AppHandle, state: &AppState, config: &Config) {
    if let Some(window) = app.get_webview_window(MAIN) {
        let _ = window.set_always_on_top(config.always_on_top);
    }
    if let Some(item) = state
        .pin_item
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
        .as_ref()
    {
        let _ = item.set_checked(config.always_on_top);
    }
    sync_autostart(app, config.autostart);
}

fn store_config(app: &AppHandle, state: &AppState, config: Config) -> Result<Config, String> {
    let config = config.sanitized()?;
    config::save(&state.config_path, &config)?;
    let ids: Vec<String> = config.feeds.iter().map(|f| f.id.clone()).collect();
    feeds::prune_cache(&state.cache_dir, &ids);
    *state.lock_config() = config.clone();
    apply_config(app, state, &config);
    let _ = app.emit("config-changed", &config);
    Ok(config)
}

pub fn set_always_on_top_inner(
    app: &AppHandle,
    state: &AppState,
    value: bool,
) -> Result<Config, String> {
    let mut config = state.config();
    config.always_on_top = value;
    store_config(app, state, config)
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or_default()
}

// ---------------------------------------------------------------------------
// Commandes appelées par l'interface
// ---------------------------------------------------------------------------

#[tauri::command]
fn get_config(state: State<'_, AppState>) -> Config {
    state.config()
}

#[tauri::command]
fn save_config(app: AppHandle, state: State<'_, AppState>, config: Config) -> Result<Config, String> {
    store_config(&app, &state, config)
}

#[tauri::command]
fn set_always_on_top(app: AppHandle, state: State<'_, AppState>, value: bool) -> Result<Config, String> {
    set_always_on_top_inner(&app, &state, value)
}

/// Télécharge un agenda des réglages ; en cas d'échec, renvoie la dernière copie locale.
#[tauri::command]
async fn sync_feed(state: State<'_, AppState>, id: String) -> Result<FeedResult, String> {
    if !config::is_valid_id(&id) {
        return Err("Identifiant d'agenda invalide".into());
    }
    let url = state
        .lock_config()
        .feeds
        .iter()
        .find(|feed| feed.id == id)
        .map(|feed| feed.url.clone())
        .ok_or("Agenda inconnu")?;
    match feeds::download(&state.client, &url).await {
        Ok(body) => {
            let fetched_at = feeds::write_cache(&state.cache_dir, &id, &body).or(Some(now_ms()));
            Ok(FeedResult { body: Some(body), fetched_at, from_cache: false, error: None })
        }
        Err(error) => {
            let cached = feeds::read_cache(&state.cache_dir, &id);
            Ok(FeedResult {
                from_cache: cached.is_some(),
                fetched_at: cached.as_ref().and_then(|(_, at)| *at),
                body: cached.map(|(body, _)| body),
                error: Some(error),
            })
        }
    }
}

/// Teste un lien saisi dans les réglages, sans l'enregistrer.
#[tauri::command]
async fn test_feed(state: State<'_, AppState>, url: String) -> Result<String, String> {
    let url = config::normalize_url(&url)?;
    feeds::download(&state.client, &url).await
}

#[tauri::command]
fn open_settings(app: AppHandle) {
    show_settings(&app);
}

/// Ajuste la hauteur du widget quand la liste à faire grandit ou rétrécit (pixels logiques).
#[tauri::command]
fn fit_widget_height(window: WebviewWindow, height: f64, min_height: f64) -> Result<f64, String> {
    if window.label() != MAIN {
        return Err("Réservé au widget".into());
    }
    if !height.is_finite() || !min_height.is_finite() {
        return Err("Hauteur invalide".into());
    }
    placement::fit_height(&window, height, min_height).map_err(|e| e.to_string())
}

#[tauri::command]
fn get_todos(state: State<'_, AppState>) -> Vec<Todo> {
    state.lock_todos().clone()
}

/// Enregistre toute la liste à faire (après un ajout ou un élément coché) et la renvoie nettoyée.
#[tauri::command]
fn save_todos(state: State<'_, AppState>, items: Vec<Todo>) -> Result<Vec<Todo>, String> {
    if items.len() > todos::MAX_ITEMS {
        return Err(format!("La liste est limitée à {} éléments.", todos::MAX_ITEMS));
    }
    let items = todos::sanitize(items);
    // Le verrou est gardé pendant l'écriture : deux enregistrements ne se croisent jamais.
    let mut current = state.lock_todos();
    todos::save(&state.todos_path, &items)?;
    *current = items.clone();
    Ok(items)
}

// ---------------------------------------------------------------------------
// Démarrage
// ---------------------------------------------------------------------------

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        // Doit être le premier plugin : une seconde instance réaffiche simplement le widget.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| show_widget(app)))
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(StateFlags::SIZE | StateFlags::POSITION)
                .build(),
        )
        .plugin(tauri_plugin_autostart::init(MacosLauncher::LaunchAgent, None))
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            let config_dir = app.path().app_config_dir()?;
            let config_path = config_dir.join("config.json");
            let todos_path = config_dir.join("todos.json");
            let cache_dir = app.path().app_cache_dir()?;
            let config = config::load(&config_path);
            let todo_items = todos::load(&todos_path);

            app.manage(AppState {
                config: Mutex::new(config.clone()),
                config_path,
                cache_dir,
                client: feeds::build_client(),
                pin_item: Mutex::new(None),
                todos: Mutex::new(todo_items),
                todos_path,
            });

            let pin = tray::create(app.handle(), config.always_on_top)?;
            *app.state::<AppState>()
                .pin_item
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner()) = Some(pin);

            if let Some(window) = app.get_webview_window(MAIN) {
                let _ = window.set_always_on_top(config.always_on_top);
                ensure_on_screen(&window);
                let _ = window.show();
            }
            sync_autostart(app.handle(), config.autostart);
            Ok(())
        })
        .on_window_event(|window, event| {
            // Le widget n'a pas de bouton fermer : Alt+F4 le masque, l'app reste près de l'horloge.
            if window.label() == MAIN {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_config,
            save_config,
            set_always_on_top,
            sync_feed,
            test_feed,
            open_settings,
            fit_widget_height,
            get_todos,
            save_todos
        ])
        .build(tauri::generate_context!())
        .expect("erreur au lancement de Day watch");

    app.run(|_app, event| {
        // Fermer la fenêtre des réglages ne quitte pas l'app ; seul « Quitter » le fait.
        if let RunEvent::ExitRequested { api, code, .. } = event {
            if code.is_none() {
                api.prevent_exit();
            }
        }
    });
}
