//! Liste « À faire » du widget, stockée dans `%APPDATA%\<identifiant>\todos.json`.
//!
//! Des notes personnelles, sans date : elles restent sur ce PC, comme les réglages.

use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::path::Path;

use crate::config;

pub const MAX_ITEMS: usize = 500;
pub const MAX_TEXT_CHARS: usize = 500;

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Todo {
    pub id: String,
    pub text: String,
    /// Date d'ajout, en millisecondes depuis 1970.
    pub created_at: i64,
}

/// Contenu du fichier : un objet plutôt qu'une liste nue, pour pouvoir l'enrichir plus tard.
#[derive(Debug, Default, Serialize, Deserialize)]
#[serde(default)]
struct TodoFile {
    items: Vec<Todo>,
}

/// Nettoie une liste venant de l'interface ou du disque : texte sur une ligne et borné,
/// éléments vides, mal identifiés ou en double écartés.
pub fn sanitize(items: Vec<Todo>) -> Vec<Todo> {
    let mut seen = HashSet::new();
    items
        .into_iter()
        .filter_map(|mut item| {
            item.id = item.id.trim().to_string();
            let text = item.text.split_whitespace().collect::<Vec<_>>().join(" ");
            item.text = text.chars().take(MAX_TEXT_CHARS).collect();
            let keep = !item.text.is_empty()
                && config::is_valid_id(&item.id)
                && seen.insert(item.id.clone());
            keep.then_some(item)
        })
        .take(MAX_ITEMS)
        .collect()
}

/// Lit la liste. Un fichier illisible est mis de côté (jamais écrasé en silence).
pub fn load(path: &Path) -> Vec<Todo> {
    let Ok(text) = fs::read_to_string(path) else {
        return Vec::new();
    };
    match serde_json::from_str::<TodoFile>(&text) {
        Ok(file) => sanitize(file.items),
        Err(_) => {
            config::set_aside(path);
            log::warn!("Liste à faire illisible, copie mise de côté.");
            Vec::new()
        }
    }
}

pub fn save(path: &Path, items: &[Todo]) -> Result<(), String> {
    let file = TodoFile { items: items.to_vec() };
    config::write_json(path, &file, "la liste à faire")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn todo(id: &str, text: &str) -> Todo {
        Todo { id: id.into(), text: text.into(), created_at: 1 }
    }

    #[test]
    fn met_le_texte_sur_une_ligne() {
        let items = sanitize(vec![todo("a", "  Appeler\n le   garage \t")]);
        assert_eq!(items[0].text, "Appeler le garage");
    }

    #[test]
    fn ecarte_les_elements_vides_invalides_ou_en_double() {
        let items = sanitize(vec![
            todo("a", "Premier"),
            todo("b", "   "),
            todo("../x", "Identifiant douteux"),
            todo("a", "Doublon"),
            todo("c", "Dernier"),
        ]);
        let texts: Vec<_> = items.iter().map(|i| i.text.as_str()).collect();
        assert_eq!(texts, ["Premier", "Dernier"]);
    }

    #[test]
    fn borne_la_longueur_et_le_nombre() {
        let long = "é".repeat(MAX_TEXT_CHARS + 50);
        assert_eq!(sanitize(vec![todo("a", &long)])[0].text.chars().count(), MAX_TEXT_CHARS);

        let many = (0..MAX_ITEMS + 10).map(|i| todo(&format!("id-{i}"), "x")).collect();
        assert_eq!(sanitize(many).len(), MAX_ITEMS);
    }

    #[test]
    fn relit_ce_qui_a_ete_enregistre() {
        let dir = std::env::temp_dir().join(format!("day-watch-todos-{}", std::process::id()));
        let path = dir.join("todos.json");
        let items = vec![todo("a", "Réserver le restaurant"), todo("b", "Rappeler Sam")];
        save(&path, &items).unwrap();
        assert_eq!(load(&path), items);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn met_de_cote_un_fichier_illisible() {
        let dir = std::env::temp_dir().join(format!("day-watch-todos-bad-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("todos.json");
        fs::write(&path, "pas du json").unwrap();
        assert!(load(&path).is_empty());
        assert!(!path.exists());
        let aside = fs::read_dir(&dir).unwrap().count();
        assert_eq!(aside, 1);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn fichier_absent_donne_une_liste_vide() {
        assert!(load(Path::new("Z:/introuvable/todos.json")).is_empty());
    }
}
