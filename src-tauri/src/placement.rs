//! Hauteur du widget : la liste à faire s'ajoute sous l'agenda, la fenêtre s'allonge d'autant.

use tauri::{PhysicalPosition, PhysicalSize, WebviewWindow};

/// Taille minimale du widget, comme dans tauri.conf.json (pixels logiques).
const MIN_WIDTH: f64 = 240.0;
const MIN_HEIGHT: f64 = 220.0;
/// Un widget dont le bas est à moins de cette distance du bas de l'écran y est « calé ».
const DOCK_MARGIN: f64 = 8.0;

/// Place verticale du widget, en pixels physiques.
#[derive(Debug, PartialEq)]
struct Fit {
    y: i32,
    height: i32,
    min_height: i32,
}

/// Bord haut et bord bas de la zone utile de l'écran (sans la barre des tâches).
type Area = (i32, i32);

/// Calcule la nouvelle place du widget. Le haut reste en place et la fenêtre s'allonge vers
/// le bas ; arrivée en bas de l'écran, elle remonte d'autant. Un widget calé en bas de
/// l'écran y reste, qu'il grandisse ou rétrécisse. Jamais plus haut que l'écran.
///
/// `outer` et `inner` : hauteurs actuelles de la fenêtre, avec et sans bordure.
fn vertical_fit(y: i32, outer: i32, inner: i32, height: i32, min_height: i32, area: Option<Area>, dock: i32) -> Fit {
    let frame = outer - inner;
    let Some((top, bottom)) = area else {
        return Fit { y, height, min_height };
    };
    let room = bottom - top - frame;
    let height = height.min(room);
    let min_height = min_height.min(room);
    let grow = height - inner;
    let old_bottom = y + outer;
    let mut new_y = y;
    if (old_bottom - bottom).abs() <= dock {
        new_y = y - grow;
    } else if grow > 0 && old_bottom + grow > bottom {
        new_y = y - grow.min(old_bottom + grow - bottom);
    }
    Fit { y: new_y.max(top), height, min_height }
}

/// Donne au widget la hauteur voulue (pixels logiques) et la hauteur minimale en dessous de
/// laquelle on ne peut plus le réduire à la main. Renvoie la hauteur obtenue.
pub fn fit_height(window: &WebviewWindow, height: f64, min_height: f64) -> tauri::Result<f64> {
    let scale = window.scale_factor()?;
    let to_px = |logical: f64| (logical * scale).round() as i32;
    let position = window.outer_position()?;
    let outer = window.outer_size()?;
    let inner = window.inner_size()?;
    let area = window.current_monitor()?.map(|monitor| {
        let rect = monitor.work_area();
        (rect.position.y, rect.position.y + rect.size.height as i32)
    });
    let fit = vertical_fit(
        position.y,
        outer.height as i32,
        inner.height as i32,
        to_px(height.max(MIN_HEIGHT)),
        to_px(min_height.max(MIN_HEIGHT)),
        area,
        to_px(DOCK_MARGIN),
    );

    window.set_min_size(Some(PhysicalSize::new(to_px(MIN_WIDTH) as u32, fit.min_height as u32)))?;
    if fit.y != position.y {
        window.set_position(PhysicalPosition::new(position.x, fit.y))?;
    }
    window.set_size(PhysicalSize::new(inner.width, fit.height as u32))?;
    Ok(f64::from(fit.height) / scale)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Écran de 1000 px de haut, barre des tâches comprise de 960 à 1000.
    const SCREEN: Option<Area> = Some((0, 960));

    fn fit(y: i32, current: i32, wanted: i32) -> Fit {
        vertical_fit(y, current, current, wanted, 200, SCREEN, 8)
    }

    #[test]
    fn s_allonge_vers_le_bas() {
        assert_eq!(fit(100, 500, 560), Fit { y: 100, height: 560, min_height: 200 });
    }

    #[test]
    fn remonte_quand_le_bas_de_l_ecran_est_atteint() {
        // Le bas passe de 900 à 960 (bord de l'écran), puis il faut remonter de 40.
        assert_eq!(fit(400, 500, 600).y, 360);
    }

    #[test]
    fn un_widget_cale_en_bas_y_reste() {
        assert_eq!(fit(460, 500, 560).y, 400);
        assert_eq!(fit(400, 560, 500).y, 460);
    }

    #[test]
    fn retrecit_par_le_bas_ailleurs() {
        assert_eq!(fit(100, 560, 500), Fit { y: 100, height: 500, min_height: 200 });
    }

    #[test]
    fn jamais_plus_haut_que_l_ecran() {
        let result = vertical_fit(300, 502, 500, 2000, 1500, SCREEN, 8);
        assert_eq!(result, Fit { y: 0, height: 958, min_height: 958 });
    }

    #[test]
    fn sans_ecran_connu_garde_la_position() {
        assert_eq!(
            vertical_fit(100, 500, 500, 700, 200, None, 8),
            Fit { y: 100, height: 700, min_height: 200 }
        );
    }
}
