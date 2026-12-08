// Empêche l'ouverture d'une console sous Windows en version finale. Ne pas retirer.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    day_watch_lib::run();
}
