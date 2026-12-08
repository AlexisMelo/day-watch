//! Téléchargement des liens iCal et copie locale (affichage hors ligne).
//!
//! Les liens sont secrets : ils n'apparaissent jamais dans les messages d'erreur ni les journaux.

use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, UNIX_EPOCH};

const MAX_BYTES: u64 = 25 * 1024 * 1024;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FeedResult {
    /// Contenu iCal (frais ou copie locale), absent si rien n'est disponible.
    pub body: Option<String>,
    /// Date du contenu, en millisecondes depuis 1970.
    pub fetched_at: Option<i64>,
    pub from_cache: bool,
    pub error: Option<String>,
}

pub fn build_client() -> reqwest::Client {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(30))
        .connect_timeout(Duration::from_secs(10))
        .user_agent(concat!("DayWatch/", env!("CARGO_PKG_VERSION")))
        .build()
        .expect("client HTTP")
}

pub async fn download(client: &reqwest::Client, url: &str) -> Result<String, String> {
    let response = client.get(url).send().await.map_err(describe)?;
    let status = response.status();
    if !status.is_success() {
        return Err(match status.as_u16() {
            401 | 403 => format!("Accès refusé ({}) : le lien a peut-être été réinitialisé", status.as_u16()),
            404 | 410 => format!("Lien introuvable ({})", status.as_u16()),
            code => format!("Le serveur a répondu {code}"),
        });
    }
    if response.content_length().is_some_and(|len| len > MAX_BYTES) {
        return Err("Agenda trop volumineux (plus de 25 Mo)".into());
    }
    let bytes = response.bytes().await.map_err(describe)?;
    if bytes.len() as u64 > MAX_BYTES {
        return Err("Agenda trop volumineux (plus de 25 Mo)".into());
    }
    let text = String::from_utf8_lossy(&bytes).into_owned();
    if !text.contains("BEGIN:VCALENDAR") {
        return Err("La réponse n'est pas un agenda iCal".into());
    }
    Ok(text)
}

fn describe(error: reqwest::Error) -> String {
    // `without_url` retire le lien secret du message.
    let error = error.without_url();
    if error.is_timeout() {
        "Délai dépassé".into()
    } else if error.is_connect() {
        "Connexion impossible (hors ligne ?)".into()
    } else {
        format!("Erreur réseau : {error}")
    }
}

pub fn cache_path(cache_dir: &Path, id: &str) -> PathBuf {
    cache_dir.join("feeds").join(format!("{id}.ics"))
}

pub fn write_cache(cache_dir: &Path, id: &str, body: &str) -> Option<i64> {
    let path = cache_path(cache_dir, id);
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir).ok()?;
    }
    let tmp = path.with_extension("ics.tmp");
    fs::write(&tmp, body).ok()?;
    fs::rename(&tmp, &path).ok()?;
    modified_ms(&path)
}

pub fn read_cache(cache_dir: &Path, id: &str) -> Option<(String, Option<i64>)> {
    let path = cache_path(cache_dir, id);
    let body = fs::read_to_string(&path).ok()?;
    Some((body, modified_ms(&path)))
}

/// Supprime les copies locales des agendas retirés des réglages.
pub fn prune_cache(cache_dir: &Path, keep: &[String]) {
    let Ok(entries) = fs::read_dir(cache_dir.join("feeds")) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let Some(stem) = path.file_stem().and_then(|s| s.to_str()) else {
            continue;
        };
        if !keep.iter().any(|id| id == stem) {
            let _ = fs::remove_file(&path);
        }
    }
}

fn modified_ms(path: &Path) -> Option<i64> {
    let modified = fs::metadata(path).ok()?.modified().ok()?;
    Some(modified.duration_since(UNIX_EPOCH).ok()?.as_millis() as i64)
}
