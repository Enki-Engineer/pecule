//! La zone de notification de Windows, près de l'horloge. Sous Windows, fermer la fenêtre quitte l'appli : rien n'y
//! ramènerait une fenêtre cachée, là où le Mac a son Dock. La personne peut choisir de garder Pécule ouvert, fenêtre
//! fermée (Réglages → Cet appareil) : il pose alors son icône dans la zone de notification — un clic ramène la
//! fenêtre, son menu ouvre ou quitte —, la base tourne toujours et les notifications de l'ordinateur continuent
//! d'arriver. Sans ce choix, pas d'icône, et rien ne change. Sur Mac, rien de tout cela n'existe.
//!
//! Le menu de l'icône porte aussi ce que porte celui du Dock sur Mac (`menus::du_dock`) : la recherche, une
//! conversation neuve, les écrans les plus courants, la lecture des banques — fenêtre fermée, un écran choisi là la
//! ramène, sur cet écran. Chaque élément fait le geste de son jumeau de la barre de menus (`action_menu`, sous son
//! identifiant précédé de « zone: » : le journal dit d'où vient le geste) et se grise sous la même règle (`offrir`).
//!
//! Une fenêtre cachée que rien ne montre ne se rattrape pas : fermer ne cache que si l'icône est posée et qu'une
//! barre des tâches est là pour la montrer (`cache`). Le choix est une clé de `fenetre.json` (`fermeture`), jamais
//! un fichier de plus.

/// Ce que la coque écrit sur une page de Pécule pour dire ce que fait la fermeture de la fenêtre sur cet
/// ordinateur : la page n'a pas d'autre moyen de le savoir, et ses réglages le montrent. Rien n'est écrit là où le
/// choix n'existe pas (le Mac) : le réglage ne s'y propose pas.
#[cfg(any(windows, test))]
pub fn dire(garder: bool) -> String {
    format!("document.documentElement.dataset.peculeFermeture = '{}'; window.dispatchEvent(new Event('pecule-fermeture'));", if garder { "garder" } else { "quitter" })
}

/// Ce que la page demande pour la fermeture de la fenêtre : la garder ouverte, ou quitter — rien d'autre ne se lit.
#[cfg(any(windows, test))]
pub fn geste(demande: &str) -> Option<bool> {
    match demande {
        "garder" => Some(true),
        "quitter" => Some(false),
        _ => None,
    }
}

/// Fermer la fenêtre la cache-t-il ? Seulement si la personne l'a choisi, que l'icône est posée et qu'une barre des
/// tâches est là pour la montrer : sinon la fermer quitte, comme toujours.
#[cfg(any(windows, test))]
pub fn cache(choisi: bool, icone: bool, barre: bool) -> bool {
    choisi && icone && barre
}

/// L'écran de démarrage se montre-t-il ? Toujours, sauf dans une fenêtre que l'ouverture de session a ouverte sans la
/// montrer et que personne n'a demandée depuis (`jamais_montree`) : elle ne vient pas à l'écran pour dire que Pécule
/// démarre. Ce qui attend quelqu'un (`attend`) — une erreur, le lieu à choisir — se montre : personne n'irait le
/// chercher derrière une icône près de l'horloge.
#[cfg(any(windows, test))]
pub fn se_montre(jamais_montree: bool, attend: bool) -> bool {
    !jamais_montree || attend
}

#[cfg(windows)]
pub use systeme::*;

#[cfg(windows)]
mod systeme {
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::Mutex;

    use serde_json::{json, Value};
    use tauri::image::Image;
    use tauri::menu::{MenuBuilder, MenuItem, MenuItemBuilder};
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
    use tauri::{AppHandle, Manager};

    use crate::{apparence, menus, Coque};

    /// L'icône de Pécule dans la zone de notification : il n'y en a qu'une.
    const ICONE: &str = "pecule";

    /// Les éléments du menu de l'icône qui suivent ce que la fenêtre montre, chacun sous l'identifiant de son jumeau
    /// de la barre de menus.
    static SUIVIS: Mutex<Vec<(String, MenuItem<tauri::Wry>)>> = Mutex::new(Vec::new());

    /// La barre des tâches du bureau où tourne l'appli : sans elle (un bureau sans Explorateur), l'icône n'est
    /// montrée nulle part.
    fn barre() -> bool {
        use windows::core::w;
        use windows::Win32::UI::WindowsAndMessaging::FindWindowW;
        unsafe { FindWindowW(w!("Shell_TrayWnd"), None) }.is_ok()
    }

    /// Ce qu'il y a à traiter, tel que la pastille de l'appli l'écrit — rien s'il n'y a rien.
    fn attend(app: &AppHandle) -> Option<String> {
        app.state::<Coque>().pastille.lock().unwrap().clone()
    }

    /// L'image de l'icône : le logo que la personne a choisi à l'écran, celui de la barre des tâches, sinon l'icône
    /// de l'appli — marquée d'un point rouge quand quelque chose attend : fenêtre fermée, le bouton de la barre des
    /// tâches n'est plus là pour porter la pastille.
    fn image(app: &AppHandle) -> Option<Image<'static>> {
        let (points, cote) = apparence::petite_icone().or_else(|| app.default_window_icon().filter(|icone| icone.width() == icone.height()).map(|icone| (icone.rgba().to_vec(), icone.width() as usize)))?;
        let points = if attend(app).is_some() { apparence::avec_point(&points, cote) } else { points };
        Some(Image::new_owned(points, cote as u32, cote as u32))
    }

    /// Ce que dit l'icône quand la souris s'y arrête : le nom de l'appli, et ce qu'il y a à traiter.
    fn bulle(app: &AppHandle) -> String {
        match attend(app) {
            Some(nombre) => format!("Pécule — {}", app.state::<Coque>().texte("toDoCount").replace("{n}", &nombre)),
            None => "Pécule".to_string(),
        }
    }

    /// La personne a-t-elle choisi de garder Pécule ouvert, fenêtre fermée ?
    fn choisi(app: &AppHandle) -> bool {
        app.state::<Coque>().dossier.lock().unwrap().as_deref().is_some_and(apparence::fermeture_gardee)
    }

    fn posee(app: &AppHandle) -> bool {
        app.tray_by_id(ICONE).is_some()
    }

    /// Pose l'icône de Pécule dans la zone de notification, si elle n'y est pas : un clic ramène la fenêtre, son
    /// menu l'ouvre, y mène à un écran ou à un geste de Pécule, ou quitte l'appli. Sur le fil de la fenêtre.
    pub fn poser(app: &AppHandle) -> bool {
        if posee(app) {
            return true;
        }
        let coque = app.state::<Coque>();
        // Les mêmes noms que dans la barre de menus ; un « & » y serait pris pour une lettre d'accès.
        let element = |id: &str, cle: &str| MenuItemBuilder::with_id(id, coque.texte(cle).replace('&', "&&")).build(app);
        let construite = (|| -> tauri::Result<()> {
            let mut menu = MenuBuilder::new(app).item(&element("ouvrir", "openApp")?).separator();
            let mut suivis = Vec::new();
            for piece in menus::du_dock(&menus::ecrans()) {
                let Some((id, texte)) = piece else {
                    menu = menu.separator();
                    continue;
                };
                let pose = element(&format!("{}{id}", menus::DE_LA_ZONE), &texte)?;
                menu = menu.item(&pose);
                suivis.push((id, pose));
            }
            let menu = menu.separator().item(&element("quitter", "quit")?).build()?;
            *SUIVIS.lock().unwrap() = suivis;
            let mut icone = TrayIconBuilder::with_id(ICONE).tooltip(bulle(app)).menu(&menu).show_menu_on_left_click(false).on_tray_icon_event(|icone, evenement| {
                if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = evenement {
                    clic(icone.app_handle());
                }
            });
            if let Some(image) = image(app) {
                icone = icone.icon(image);
            }
            icone.build(app)?;
            Ok(())
        })();
        if construite.is_ok() {
            offrir(&crate::offre(app));
        } else {
            SUIVIS.lock().unwrap().clear();
        }
        coque.noter(json!({ "zone": "posee", "ok": construite.is_ok(), "barre": barre() }));
        construite.is_ok()
    }

    /// Retire l'icône : Pécule ne reste plus ouvert, fenêtre fermée.
    pub fn retirer(app: &AppHandle) {
        if app.remove_tray_by_id(ICONE).is_some() {
            SUIVIS.lock().unwrap().clear();
            app.state::<Coque>().noter(json!({ "zone": "retiree" }));
        }
    }

    /// Grise ou rend chaque élément du menu de l'icône, d'après la règle de la barre de menus (`menus::offert`) :
    /// hors d'une page de Pécule, rien de ce qui lui parle. Sur le fil de la fenêtre.
    pub fn offrir(offert: &dyn Fn(&str) -> Option<bool>) {
        for (id, element) in suivis() {
            if let Some(oui) = offert(&id) {
                let _ = element.set_enabled(oui);
            }
        }
    }

    /// Les éléments suivis, recopiés : un élément se lit et se règle sur le fil de la fenêtre, et qui l'attendrait
    /// en tenant leur liste la retiendrait à ce fil.
    fn suivis() -> Vec<(String, MenuItem<tauri::Wry>)> {
        SUIVIS.lock().unwrap().clone()
    }

    /// Un clic sur l'icône : la fenêtre revient devant.
    pub fn clic(app: &AppHandle) {
        app.state::<Coque>().noter(json!({ "zone": "clic" }));
        crate::ramener(app);
    }

    /// Le logo de la barre des tâches a changé, ou ce qu'il y a à traiter : l'icône de la zone de notification le
    /// suit — son image, son point, sa bulle.
    pub fn suivre(app: &AppHandle) {
        if let Some(icone) = app.tray_by_id(ICONE) {
            let _ = icone.set_icon(image(app));
            let _ = icone.set_tooltip(Some(bulle(app)));
        }
    }

    /// Au lancement : l'icône est posée si la personne a choisi de garder Pécule ouvert.
    pub fn au_lancement(app: &AppHandle) {
        if choisi(app) {
            let pour_fil = app.clone();
            let _ = app.run_on_main_thread(move || {
                poser(&pour_fil);
            });
        }
    }

    /// L'appli vient d'être lancée par l'ouverture de session : s'ouvre-t-elle sans montrer sa fenêtre ? Aux
    /// conditions d'une fenêtre qu'on ferme sans quitter — la personne l'a choisi, l'icône est posée, une barre des
    /// tâches la montre — : sans quoi rien ne ramènerait une fenêtre qui ne s'est jamais montrée. Sur le fil de la
    /// fenêtre, avant qu'elle soit créée : le choix se lit dans le dossier des données.
    pub fn discrete(app: &AppHandle, dossier: &std::path::Path) -> bool {
        let discrete = apparence::fermeture_gardee(dossier) && barre() && poser(app);
        if discrete {
            JAMAIS_MONTREE.store(true, Ordering::SeqCst);
            app.state::<Coque>().noter(json!({ "zone": "ouverture-discrete" }));
        }
        discrete
    }

    /// La fenêtre ouverte sans être montrée (`discrete`), tant que rien ne l'a montrée et que Pécule n'est pas ouvert.
    static JAMAIS_MONTREE: AtomicBool = AtomicBool::new(false);

    /// L'écran de démarrage veut se montrer (`se_montre`) — `attend` : il dit une erreur, ou pose une question. Dans
    /// une fenêtre jamais montrée, il ne vient à l'écran que pour cela.
    pub fn demarrage_montre(attend: bool) -> bool {
        super::se_montre(JAMAIS_MONTREE.load(Ordering::SeqCst), attend)
    }

    /// La fenêtre vient à l'écran : la suite est celle de toute fenêtre. Rend vrai si elle n'avait jamais été
    /// montrée — ce qu'on lui devait à l'ouverture lui est donné maintenant (`premiere_vue`, main.rs).
    pub fn montree() -> bool {
        JAMAIS_MONTREE.swap(false, Ordering::SeqCst)
    }

    /// La fenêtre se ferme : la cacher (`true`), ou quitter ?
    pub fn garde(app: &AppHandle) -> bool {
        let garde = super::cache(choisi(app), posee(app), barre());
        if garde {
            app.state::<Coque>().noter(json!({ "zone": "fenetre-cachee" }));
        }
        garde
    }

    /// Dit à la page ce que fait la fermeture de la fenêtre.
    pub fn dire_a(app: &AppHandle, fenetre: &tauri::WebviewWindow) {
        let _ = fenetre.eval(super::dire(choisi(app)));
    }

    /// Le réglage de l'écran : garder Pécule ouvert, fenêtre fermée, ou quitter. Le choix est gardé, l'icône posée ou
    /// retirée, et la page apprend ce qu'il en est.
    pub fn regler(app: &AppHandle, garder: bool) {
        let coque = app.state::<Coque>();
        let dossier = coque.dossier.lock().unwrap().clone();
        if let Some(dossier) = dossier {
            apparence::garder_fermeture(&dossier, garder);
        }
        coque.noter(json!({ "fermeture": if garder { "garder" } else { "quitter" } }));
        let pour_fil = app.clone();
        let _ = app.run_on_main_thread(move || {
            if garder {
                poser(&pour_fil);
            } else {
                retirer(&pour_fil);
            }
            if let Some(fenetre) = crate::fenetre_sur_pecule(&pour_fil) {
                dire_a(&pour_fil, &fenetre);
            }
        });
    }

    /// Pour la recette : le choix gardé, l'icône posée ou non, la barre des tâches de ce bureau, la place que
    /// Windows donne à l'icône — rien s'il ne la montre pas —, et ce que l'icône dit de ce qu'il y a à traiter : son
    /// point, sa bulle (ce que la coque lui a donné : Windows ne le rend pas).
    pub fn etat(app: &AppHandle) -> Value {
        let place = app.tray_by_id(ICONE).and_then(|icone| icone.rect().ok().flatten()).map(|r| format!("{r:?}"));
        // Les éléments du menu qui suivent la fenêtre : leur titre, et s'ils sont offerts.
        let menu: Vec<Value> = suivis().iter().map(|(id, element)| json!({ "id": id, "titre": element.text().unwrap_or_default(), "actif": element.is_enabled().unwrap_or(false) })).collect();
        json!({ "choisie": choisi(app), "posee": posee(app), "barre": barre(), "place": place, "point": posee(app) && attend(app).is_some(), "bulle": posee(app).then(|| bulle(app)), "menu": menu })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ne_cache_la_fenetre_que_si_quelque_chose_peut_la_ramener() {
        assert!(cache(true, true, true));
        // Pas choisi : fermer quitte, comme toujours.
        assert!(!cache(false, true, true));
        // L'icône n'a pas pu être posée, ou aucune barre des tâches ne la montre : une fenêtre cachée serait perdue.
        assert!(!cache(true, false, true));
        assert!(!cache(true, true, false));
    }

    #[test]
    fn une_fenetre_jamais_montree_ne_vient_a_l_ecran_que_pour_ce_qui_attend_quelqu_un() {
        // La fenêtre de toujours : l'écran de démarrage s'y montre, quoi qu'il dise.
        assert!(se_montre(false, false));
        assert!(se_montre(false, true));
        // Ouverte sans être montrée par l'ouverture de session : « Pécule démarre » ne la fait pas venir…
        assert!(!se_montre(true, false));
        // … une erreur ou une question, si.
        assert!(se_montre(true, true));
    }

    #[test]
    fn ne_lit_de_la_page_que_les_deux_choix_de_la_fermeture() {
        assert_eq!(geste("garder"), Some(true));
        assert_eq!(geste("quitter"), Some(false));
        for autre in ["", "oui", "Garder", "garder ", "1", "true"] {
            assert_eq!(geste(autre), None, "{autre}");
        }
    }

    #[test]
    fn dit_a_la_page_ce_que_fait_la_fermeture() {
        assert!(dire(true).contains("peculeFermeture = 'garder'"));
        assert!(dire(false).contains("peculeFermeture = 'quitter'"));
        assert!(dire(true).contains("new Event('pecule-fermeture')"));
    }
}
