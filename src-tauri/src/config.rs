//! Réglages de l'application, stockés dans `%APPDATA%\<identifiant>\config.json`.
//!
//! Ce fichier contient les liens iCal secrets : il ne vit jamais dans le dépôt.

use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

pub const DEFAULT_REFRESH_MINUTES: u32 = 15;
pub const MIN_REFRESH_MINUTES: u32 = 5;
pub const MAX_REFRESH_MINUTES: u32 = 240;
/// Plage horaire visible par défaut dans le widget : de 9 h à 22 h.
pub const DEFAULT_DAY_START_HOUR: u8 = 9;
pub const DEFAULT_DAY_END_HOUR: u8 = 22;
const DEFAULT_COLOR: &str = "#7F77DD";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Feed {
    pub id: String,
    pub name: String,
    pub url: String,
    pub color: String,
    pub enabled: bool,
}

impl Default for Feed {
    fn default() -> Self {
        Self {
            id: String::new(),
            name: String::new(),
            url: String::new(),
            color: DEFAULT_COLOR.into(),
            enabled: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Config {
    pub feeds: Vec<Feed>,
    pub refresh_minutes: u32,
    pub opacity: f64,
    pub always_on_top: bool,
    pub autostart: bool,
    pub hide_declined: bool,
    /// Heure affichée en haut du widget (0 à 23).
    pub day_start_hour: u8,
    /// Heure affichée en bas du widget (1 à 24), après `day_start_hour`.
    pub day_end_hour: u8,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            feeds: Vec::new(),
            refresh_minutes: DEFAULT_REFRESH_MINUTES,
            opacity: 0.96,
            always_on_top: true,
            autostart: true,
            hide_declined: true,
            day_start_hour: DEFAULT_DAY_START_HOUR,
            day_end_hour: DEFAULT_DAY_END_HOUR,
        }
    }
}

impl Config {
    /// Vérifie et normalise des réglages venant de l'interface ou du disque.
    pub fn sanitized(mut self) -> Result<Self, String> {
        self.refresh_minutes = self
            .refresh_minutes
            .clamp(MIN_REFRESH_MINUTES, MAX_REFRESH_MINUTES);
        if !self.opacity.is_finite() {
            self.opacity = Config::default().opacity;
        }
        self.opacity = self.opacity.clamp(0.3, 1.0);
        // Une plage incohérente ne doit pas faire perdre le reste des réglages : on revient au défaut.
        self.day_start_hour = self.day_start_hour.min(23);
        self.day_end_hour = self.day_end_hour.clamp(1, 24);
        if self.day_end_hour <= self.day_start_hour {
            self.day_start_hour = DEFAULT_DAY_START_HOUR;
            self.day_end_hour = DEFAULT_DAY_END_HOUR;
        }

        let mut seen = HashSet::new();
        for feed in &mut self.feeds {
            feed.id = feed.id.trim().to_string();
            if !is_valid_id(&feed.id) {
                return Err("Identifiant d'agenda invalide.".into());
            }
            if !seen.insert(feed.id.clone()) {
                return Err("Deux agendas ont le même identifiant.".into());
            }
            let name: String = feed.name.trim().chars().take(80).collect();
            feed.name = if name.is_empty() { "Agenda".into() } else { name };
            feed.url = normalize_url(&feed.url)
                .map_err(|e| format!("« {} » : {e}", feed.name))?;
            if !is_hex_color(&feed.color) {
                feed.color = DEFAULT_COLOR.into();
            }
        }
        Ok(self)
    }
}

pub fn is_valid_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

fn is_hex_color(value: &str) -> bool {
    value.len() == 7
        && value.starts_with('#')
        && value[1..].chars().all(|c| c.is_ascii_hexdigit())
}

/// Accepte `https://`, `http://` et `webcal://` (converti en `https://`).
pub fn normalize_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("le lien iCal est vide.".into());
    }
    let lower = trimmed.to_ascii_lowercase();
    let url = if lower.starts_with("webcal://") {
        format!("https://{}", &trimmed["webcal://".len()..])
    } else if lower.starts_with("https://") || lower.starts_with("http://") {
        trimmed.to_string()
    } else {
        return Err("le lien doit commencer par https:// ou webcal://.".into());
    };
    reqwest::Url::parse(&url).map_err(|_| "le lien n'est pas une adresse valide.".to_string())?;
    Ok(url)
}

/// Lit les réglages. Un fichier illisible est mis de côté (jamais écrasé en silence).
pub fn load(path: &Path) -> Config {
    let Ok(text) = fs::read_to_string(path) else {
        return Config::default();
    };
    match serde_json::from_str::<Config>(&text).map(Config::sanitized) {
        Ok(Ok(config)) => config,
        _ => {
            set_aside(path);
            log::warn!("Réglages illisibles, copie mise de côté et valeurs par défaut utilisées.");
            Config::default()
        }
    }
}

/// Écrit les réglages de façon atomique (fichier temporaire puis renommage).
pub fn save(path: &Path, config: &Config) -> Result<(), String> {
    write_json(path, config, "les réglages")
}

/// Renomme un fichier illisible en `*.json.illisible-<horodatage>` pour ne rien perdre.
pub fn set_aside(path: &Path) {
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or_default();
    let _ = fs::rename(path, path.with_extension(format!("json.illisible-{stamp}")));
}

/// Écrit un fichier JSON de façon atomique : une coupure en pleine écriture ne laisse
/// jamais un fichier à moitié écrit. `what` nomme le contenu dans les messages d'erreur.
pub fn write_json<T: Serialize>(path: &Path, value: &T, what: &str) -> Result<(), String> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).map_err(|e| format!("Impossible de créer le dossier de Day watch : {e}"))?;
    }
    let json = serde_json::to_string_pretty(value).map_err(|e| e.to_string())?;
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, json).map_err(|e| format!("Impossible d'écrire {what} : {e}"))?;
    fs::rename(&tmp, path).map_err(|e| format!("Impossible d'enregistrer {what} : {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn webcal_devient_https() {
        assert_eq!(
            normalize_url(" webcal://exemple.test/a.ics ").unwrap(),
            "https://exemple.test/a.ics"
        );
    }

    #[test]
    fn refuse_les_autres_schemas() {
        assert!(normalize_url("file:///C:/a.ics").is_err());
        assert!(normalize_url("").is_err());
    }

    #[test]
    fn borne_les_valeurs() {
        let config = Config {
            refresh_minutes: 1,
            opacity: 4.0,
            ..Config::default()
        }
        .sanitized()
        .unwrap();
        assert_eq!(config.refresh_minutes, MIN_REFRESH_MINUTES);
        assert_eq!(config.opacity, 1.0);
    }

    #[test]
    fn plage_horaire_par_defaut_pour_un_ancien_fichier() {
        let config: Config = serde_json::from_str(r#"{ "feeds": [], "refreshMinutes": 15 }"#).unwrap();
        let config = config.sanitized().unwrap();
        assert_eq!((config.day_start_hour, config.day_end_hour), (9, 22));
    }

    #[test]
    fn borne_la_plage_horaire() {
        let config = Config {
            day_start_hour: 0,
            day_end_hour: 99,
            ..Config::default()
        }
        .sanitized()
        .unwrap();
        assert_eq!((config.day_start_hour, config.day_end_hour), (0, 24));
    }

    #[test]
    fn revient_au_defaut_si_la_fin_precede_le_debut() {
        for (start, end) in [(18, 8), (30, 0), (12, 12)] {
            let config = Config {
                day_start_hour: start,
                day_end_hour: end,
                ..Config::default()
            }
            .sanitized()
            .unwrap();
            assert_eq!((config.day_start_hour, config.day_end_hour), (9, 22));
        }
    }

    #[test]
    fn refuse_les_identifiants_en_double() {
        let feed = Feed {
            id: "a".into(),
            url: "https://exemple.test/a.ics".into(),
            ..Feed::default()
        };
        let config = Config {
            feeds: vec![feed.clone(), feed],
            ..Config::default()
        };
        assert!(config.sanitized().is_err());
    }
}
