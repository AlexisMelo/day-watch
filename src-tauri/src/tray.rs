//! Icône dans la zone de notification (près de l'horloge) et son menu.

use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, Wry};

use crate::{set_always_on_top_inner, show_settings, toggle_widget, AppState};

pub fn create(app: &AppHandle, pinned: bool) -> tauri::Result<CheckMenuItem<Wry>> {
    let toggle = MenuItem::with_id(app, "toggle", "Afficher / masquer", true, None::<&str>)?;
    let pin = CheckMenuItem::with_id(
        app,
        "pin",
        "Toujours au premier plan",
        true,
        pinned,
        None::<&str>,
    )?;
    let refresh = MenuItem::with_id(app, "refresh", "Actualiser maintenant", true, None::<&str>)?;
    let settings = MenuItem::with_id(app, "settings", "Réglages…", true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "Quitter Day watch", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&toggle, &pin, &refresh, &settings, &separator, &quit])?;

    let mut builder = TrayIconBuilder::with_id("day-watch")
        .tooltip("Day watch")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "toggle" => toggle_widget(app),
            "pin" => {
                let state = app.state::<AppState>();
                let pinned = state.config().always_on_top;
                if let Err(error) = set_always_on_top_inner(app, &state, !pinned) {
                    log::warn!("Épinglage impossible : {error}");
                }
            }
            "refresh" => {
                let _ = app.emit_to("main", "refresh-requested", ());
            }
            "settings" => show_settings(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                toggle_widget(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(pin)
}
