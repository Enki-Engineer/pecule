//! Garder Pécule ouvert, fenêtre fermée : son icône là où le bureau montre celles des applis qui restent ouvertes —
//! la zone de notification de Windows, près de l'horloge ; sous Linux, la zone des icônes du bureau. Sous Windows et
//! sous Linux, fermer la fenêtre quitte l'appli : rien n'y ramènerait une fenêtre cachée, là où le Mac a son Dock.
//! La personne peut choisir de garder Pécule ouvert, fenêtre fermée (Réglages → Cet appareil) : il pose alors son
//! icône — un clic ramène la fenêtre, son menu ouvre ou quitte —, la base tourne toujours et les notifications de
//! l'ordinateur continuent d'arriver. Sans ce choix, pas d'icône, et rien ne change. Sur Mac, rien de tout cela
//! n'existe.
//!
//! Le menu de l'icône porte aussi ce que porte celui du Dock sur Mac (`menus::du_dock`) : la recherche, une
//! conversation neuve, les écrans les plus courants, la lecture des banques — fenêtre fermée, un écran choisi là la
//! ramène, sur cet écran. Chaque élément fait le geste de son jumeau de la barre de menus (`action_menu`, sous son
//! identifiant précédé de « zone: » : le journal dit d'où vient le geste) et se grise sous la même règle (`offrir`).
//!
//! Une fenêtre cachée que rien ne montre ne se rattrape pas : fermer ne cache que si l'icône est posée et que le
//! bureau a de quoi la montrer (`cache`) — une barre des tâches sous Windows, un hôte d'icônes sous Linux. Le choix
//! est une clé de `fenetre.json` (`fermeture`), jamais un fichier de plus.
//!
//! Sous Linux, l'icône n'est pas une fenêtre : c'est un objet que l'appli publie sur le bus de session
//! (« StatusNotifierItem », par la bibliothèque de la fenêtre et son option `linux-ksni`), et qu'un programme du
//! bureau — l'hôte d'icônes : un tableau de bord, une extension — montre où il veut. L'appli s'annonce au veilleur
//! du bureau (`VEILLEUR`), qui dit si un hôte s'est inscrit auprès de lui. Tous les bureaux n'en ont pas — GNOME
//! n'en a que par une extension —, et un hôte s'en va et revient avec le tableau de bord qui le porte. D'où ce qui
//! est propre à Linux :
//!
//! - le réglage ne se propose que là où un hôte est là (`dire_a` : sans lui, la coque retire de la page ce qu'elle y
//!   écrivait, `TAIRE`), et la page le réapprend chaque minute ;
//! - l'icône publiée sans hôte ne gêne personne et ne se retire pas : l'hôte qui arrive la prend de lui-même ;
//! - lancée avec la session, l'appli arrive parfois avant le tableau de bord : la fenêtre ouverte sans être montrée
//!   laisse à l'hôte le temps d'arriver (`ATTENTE_DE_L_HOTE`), et se montre s'il ne vient pas ;
//! - une fenêtre cachée dont l'hôte est parti revient d'elle-même à l'écran, une fois l'hôte absent à deux relèves
//!   de suite (`revient`) — un tableau de bord qu'on relance ne la fait pas surgir.
//!
//! En recette, rien ne sort sur le bus : l'icône et l'hôte sont joués (`jouee`), le reste suit le même chemin. Sauf
//! si l'essai le demande (`PECULE_ZONE_REELLE=1`), sur une machine à lui : il y tient lui-même le veilleur et
//! l'hôte (bureau/essais/lib/hote.py), et lit l'icône que l'appli publie.
//!
//! Ce qui est mesuré, et ce qui ne l'est pas (10/12/2026). Devant un vrai hôte — le tableau de bord de Xfce 4.18
//! et sa zone des icônes, sur Debian 12, sous X11, qui tient lui-même le veilleur : l'icône publiée s'y montre,
//! avec sa bulle ; un clic dessus ramène la fenêtre fermée ; un clic droit déroule son menu, et un élément choisi
//! là joue son geste ; le point de ce qui attend s'y voit ; le tableau de bord quitté, la fenêtre cachée revient à
//! la seconde relève, et relancé, il retrouve l'icône sans que l'appli ait rien à refaire. Plasma et l'extension
//! de GNOME ne sont que lus, dans les sources de la bibliothèque de l'icône : leurs veilleurs y sont dits répondre
//! qu'un hôte est inscrit dès qu'ils sont là.

/// Ce que la coque écrit sur une page de Pécule pour dire ce que fait la fermeture de la fenêtre sur cet
/// ordinateur : la page n'a pas d'autre moyen de le savoir, et ses réglages le montrent. Rien n'est écrit là où le
/// choix n'existe pas (le Mac, un bureau de Linux sans hôte d'icônes) : le réglage ne s'y propose pas.
#[cfg(any(windows, target_os = "linux", test))]
pub fn dire(garder: bool) -> String {
    format!("document.documentElement.dataset.peculeFermeture = '{}'; window.dispatchEvent(new Event('pecule-fermeture'));", if garder { "garder" } else { "quitter" })
}

/// Ce que la coque écrit sur une page de Pécule quand le bureau n'a plus de quoi montrer l'icône : la page cesse de
/// proposer le réglage (l'inverse de `dire`, le même évènement).
#[cfg(any(target_os = "linux", test))]
pub const TAIRE: &str = "delete document.documentElement.dataset.peculeFermeture; window.dispatchEvent(new Event('pecule-fermeture'));";

/// Ce que la page demande pour la fermeture de la fenêtre : la garder ouverte, ou quitter — rien d'autre ne se lit.
#[cfg(any(windows, target_os = "linux", test))]
pub fn geste(demande: &str) -> Option<bool> {
    match demande {
        "garder" => Some(true),
        "quitter" => Some(false),
        _ => None,
    }
}

/// Fermer la fenêtre la cache-t-il ? Seulement si la personne l'a choisi, que l'icône est posée et que le bureau a
/// de quoi la montrer — une barre des tâches, un hôte d'icônes : sinon la fermer quitte, comme toujours.
#[cfg(any(windows, target_os = "linux", test))]
pub fn cache(choisi: bool, icone: bool, barre: bool) -> bool {
    choisi && icone && barre
}

/// L'écran de démarrage se montre-t-il ? Toujours, sauf dans une fenêtre que l'ouverture de session a ouverte sans la
/// montrer et que personne n'a demandée depuis (`jamais_montree`) : elle ne vient pas à l'écran pour dire que Pécule
/// démarre. Ce qui attend quelqu'un (`attend`) — une erreur, le lieu à choisir — se montre : personne n'irait le
/// chercher derrière une icône près de l'horloge.
#[cfg(any(windows, target_os = "linux", test))]
pub fn se_montre(jamais_montree: bool, attend: bool) -> bool {
    !jamais_montree || attend
}

/// Sous Linux, combien de relèves de suite l'hôte d'icônes doit manquer pour qu'une fenêtre cachée revienne : une
/// seule ne dit rien — un tableau de bord qu'on relance manque un instant, puis reprend l'icône.
#[cfg(any(target_os = "linux", test))]
pub const ABSENCES: u32 = 2;

/// Sous Linux, la fenêtre cachée revient-elle d'elle-même à l'écran ? Quand plus rien ne la ramènerait : l'hôte qui
/// montrait l'icône manque depuis `absences` relèves de suite.
#[cfg(any(target_os = "linux", test))]
pub fn revient(cachee: bool, absences: u32) -> bool {
    cachee && absences >= ABSENCES
}

#[cfg(any(windows, target_os = "linux"))]
pub use systeme::*;

#[cfg(any(windows, target_os = "linux"))]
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

    /// L'icône que la recette joue sous Linux (`jouee`) est-elle posée ?
    static JOUEE_POSEE: AtomicBool = AtomicBool::new(false);

    /// La barre des tâches du bureau où tourne l'appli : sans elle (un bureau sans Explorateur), l'icône n'est
    /// montrée nulle part.
    #[cfg(windows)]
    fn barre(_: &AppHandle) -> bool {
        use windows::core::w;
        use windows::Win32::UI::WindowsAndMessaging::FindWindowW;
        unsafe { FindWindowW(w!("Shell_TrayWnd"), None) }.is_ok()
    }

    /// Sous Windows, la recette pose la vraie icône : rien n'y est joué.
    #[cfg(windows)]
    fn jouee(_: &AppHandle) -> bool {
        false
    }

    /// Le nom que tient sur le bus de session le veilleur des icônes du bureau, auprès de qui l'icône d'une appli
    /// s'annonce et un hôte s'inscrit ; son objet, et ce qu'il dit d'un hôte.
    #[cfg(target_os = "linux")]
    pub const VEILLEUR: &str = "org.kde.StatusNotifierWatcher";
    #[cfg(target_os = "linux")]
    const OBJET_DU_VEILLEUR: &str = "/StatusNotifierWatcher";
    #[cfg(target_os = "linux")]
    const HOTE_INSCRIT: &str = "IsStatusNotifierHostRegistered";
    /// Le veilleur répond dans l'instant ; celui qui ne répond pas ne montre rien non plus.
    #[cfg(target_os = "linux")]
    const REPONSE_DU_BUS: i32 = 1_000;
    /// Ce qui fait parler la recette au vrai bus de session : un essai le demande, sur une machine à lui.
    #[cfg(target_os = "linux")]
    const REELLE: &str = "PECULE_ZONE_REELLE";
    /// En recette, l'hôte que la coque joue n'est pas là au lancement : un essai le demande.
    #[cfg(target_os = "linux")]
    const SANS_HOTE: &str = "PECULE_ZONE_SANS_HOTE";
    /// Le temps laissé à l'hôte pour arriver, quand l'appli est lancée avec la session avant le tableau de bord.
    #[cfg(target_os = "linux")]
    const ATTENTE_DE_L_HOTE: std::time::Duration = std::time::Duration::from_secs(20);
    /// Le titre de l'icône : ce qu'un hôte écrit à côté d'elle, dans ses réglages ou dans sa bulle.
    #[cfg(target_os = "linux")]
    const TITRE: &str = "Pécule";

    /// En recette, l'hôte que la coque joue : là d'origine, comme la barre des tâches d'un Windows — à moins que
    /// l'essai ait lancé l'appli sans lui (`SANS_HOTE`) ; il le retire et le remet (`jouer`).
    #[cfg(target_os = "linux")]
    static HOTE_JOUE: Mutex<Option<bool>> = Mutex::new(None);
    /// Ce que la coque a lu de l'hôte en dernier, et depuis combien de relèves de suite il manque.
    #[cfg(target_os = "linux")]
    static HOTE: Mutex<(Option<bool>, u32)> = Mutex::new((None, 0));

    /// En recette, rien ne sort sur le bus de session : l'icône et l'hôte sont joués.
    #[cfg(target_os = "linux")]
    fn jouee(app: &AppHandle) -> bool {
        app.state::<Coque>().recette && !std::env::var(REELLE).is_ok_and(|valeur| valeur == "1")
    }

    #[cfg(target_os = "linux")]
    fn hote_joue() -> bool {
        *HOTE_JOUE.lock().unwrap().get_or_insert_with(|| !std::env::var(SANS_HOTE).is_ok_and(|valeur| valeur == "1"))
    }

    /// Un hôte d'icônes s'est-il inscrit auprès du veilleur du bureau ? Demandé au veilleur, sans rien lancer : pas
    /// de veilleur, pas d'hôte.
    #[cfg(target_os = "linux")]
    fn hote_la() -> bool {
        use gtk::gio;
        use gtk::gio::prelude::*;
        use gtk::glib;

        let Some(bus) = crate::pastille::bus() else { return false };
        let demande = (VEILLEUR, HOTE_INSCRIT).to_variant();
        let reponse = bus.call_sync(Some(VEILLEUR), OBJET_DU_VEILLEUR, "org.freedesktop.DBus.Properties", "Get", Some(&demande), glib::VariantTy::new("(v)").ok(), gio::DBusCallFlags::NO_AUTO_START, REPONSE_DU_BUS, gio::Cancellable::NONE);
        reponse.ok().and_then(|rendu| rendu.child_value(0).as_variant()).and_then(|dedans| dedans.get::<bool>()).unwrap_or(false)
    }

    /// Sous Linux, ce qui tient lieu de barre des tâches : un hôte d'icônes, là pour montrer celle de Pécule.
    #[cfg(target_os = "linux")]
    fn barre(app: &AppHandle) -> bool {
        if jouee(app) {
            hote_joue()
        } else {
            hote_la()
        }
    }

    /// Ce qu'il y a à traiter, tel que la pastille de l'appli l'écrit — rien s'il n'y a rien.
    fn attend(app: &AppHandle) -> Option<String> {
        app.state::<Coque>().pastille.lock().unwrap().clone()
    }

    /// Les points de l'icône et son côté : le logo que la personne a choisi à l'écran, celui de la barre des
    /// tâches, sinon l'icône de l'appli.
    #[cfg(windows)]
    fn points(app: &AppHandle) -> Option<(Vec<u8>, usize)> {
        apparence::petite_icone().or_else(|| app.default_window_icon().filter(|icone| icone.width() == icone.height()).map(|icone| (icone.rgba().to_vec(), icone.width() as usize)))
    }

    /// Sous Linux : le logo que la fenêtre porte, sinon l'icône de l'appli, à la taille qu'un hôte montre sans la
    /// brouiller (`apparence::COTE_DE_ZONE`). Sur le fil de la fenêtre.
    #[cfg(target_os = "linux")]
    fn points(_: &AppHandle) -> Option<(Vec<u8>, usize)> {
        crate::linux::logo_a(apparence::COTE_DE_ZONE).or_else(apparence::icone_de_zone)
    }

    /// L'image de l'icône, marquée d'un point rouge quand quelque chose attend : fenêtre fermée, le bouton de la
    /// barre des tâches n'est plus là pour porter la pastille.
    fn image(app: &AppHandle) -> Option<Image<'static>> {
        let (points, cote) = points(app)?;
        let points = if attend(app).is_some() { apparence::avec_point(&points, cote) } else { points };
        Some(Image::new_owned(points, cote as u32, cote as u32))
    }

    /// Ce que dit l'icône quand la souris s'y arrête : le nom de l'appli, et ce qu'il y a à traiter. Sous Linux,
    /// l'icône porte son nom à part (`TITRE`) : la bulle ne dit que ce qui attend.
    fn bulle(app: &AppHandle) -> String {
        let attend = attend(app).map(|nombre| app.state::<Coque>().texte("toDoCount").replace("{n}", &nombre));
        if cfg!(target_os = "linux") {
            return attend.unwrap_or_default();
        }
        match attend {
            Some(dit) => format!("Pécule — {dit}"),
            None => "Pécule".to_string(),
        }
    }

    /// La personne a-t-elle choisi de garder Pécule ouvert, fenêtre fermée ?
    fn choisi(app: &AppHandle) -> bool {
        let dossier = app.state::<Coque>().dossier.lock().unwrap().clone();
        dossier.as_deref().is_some_and(apparence::fermeture_gardee)
    }

    fn posee(app: &AppHandle) -> bool {
        if jouee(app) {
            return JOUEE_POSEE.load(Ordering::SeqCst);
        }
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
            if jouee(app) {
                // Rien n'est publié sur le bus : le menu est fait, ses éléments suivent la fenêtre, l'icône est jouée.
                JOUEE_POSEE.store(true, Ordering::SeqCst);
                return Ok(());
            }
            let mut icone = TrayIconBuilder::with_id(ICONE).tooltip(bulle(app)).menu(&menu).show_menu_on_left_click(false).on_tray_icon_event(|icone, evenement| {
                if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = evenement {
                    clic(icone.app_handle());
                }
            });
            #[cfg(target_os = "linux")]
            {
                icone = icone.title(TITRE);
            }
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
        coque.noter(json!({ "zone": "posee", "ok": construite.is_ok(), "barre": barre(app) }));
        construite.is_ok()
    }

    /// Retire l'icône : Pécule ne reste plus ouvert, fenêtre fermée.
    pub fn retirer(app: &AppHandle) {
        let retiree = if jouee(app) { JOUEE_POSEE.swap(false, Ordering::SeqCst) } else { app.remove_tray_by_id(ICONE).is_some() };
        if retiree {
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
    /// suit — son image, son point, sa bulle. Sur le fil de la fenêtre.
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
    #[cfg(windows)]
    pub fn discrete(app: &AppHandle, dossier: &std::path::Path) -> bool {
        let discrete = apparence::fermeture_gardee(dossier) && barre(app) && poser(app);
        if discrete {
            JAMAIS_MONTREE.store(true, Ordering::SeqCst);
            app.state::<Coque>().noter(json!({ "zone": "ouverture-discrete" }));
        }
        discrete
    }

    /// Sous Linux, de même — mais une session qui s'ouvre lance souvent l'appli avant le tableau de bord qui porte
    /// l'hôte d'icônes : la fenêtre s'ouvre sans être montrée dès que la personne l'a choisi et que l'icône est
    /// posée, et l'hôte a `ATTENTE_DE_L_HOTE` pour arriver. S'il ne vient pas, la fenêtre se montre : rien ne la
    /// ramènerait. Sur le fil de la fenêtre, avant qu'elle soit créée.
    #[cfg(target_os = "linux")]
    pub fn discrete(app: &AppHandle, dossier: &std::path::Path) -> bool {
        if !(apparence::fermeture_gardee(dossier) && poser(app)) {
            return false;
        }
        JAMAIS_MONTREE.store(true, Ordering::SeqCst);
        let hote = barre(app);
        app.state::<Coque>().noter(json!({ "zone": "ouverture-discrete", "hote": hote }));
        if !hote {
            let app = app.clone();
            std::thread::spawn(move || {
                let debut = std::time::Instant::now();
                while debut.elapsed() < ATTENTE_DE_L_HOTE {
                    std::thread::sleep(std::time::Duration::from_millis(500));
                    // Quelqu'un l'a demandée entre-temps : elle est à l'écran, il n'y a plus rien à attendre.
                    if !JAMAIS_MONTREE.load(Ordering::SeqCst) {
                        return;
                    }
                    if barre(&app) {
                        app.state::<Coque>().noter(json!({ "zone": "hote-arrive" }));
                        return;
                    }
                }
                app.state::<Coque>().noter(json!({ "zone": "ouverture-montree" }));
                let pour_fil = app.clone();
                let _ = app.run_on_main_thread(move || crate::ramener(&pour_fil));
            });
        }
        true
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
        let garde = super::cache(choisi(app), posee(app), barre(app));
        if garde {
            app.state::<Coque>().noter(json!({ "zone": "fenetre-cachee" }));
        }
        garde
    }

    /// Dit à la page ce que fait la fermeture de la fenêtre.
    #[cfg(windows)]
    pub fn dire_a(app: &AppHandle, fenetre: &tauri::WebviewWindow) {
        let _ = fenetre.eval(super::dire(choisi(app)));
    }

    /// Sous Linux, la page ne l'apprend que là où un hôte est là pour montrer l'icône : sans lui, fermer la fenêtre
    /// quitte quoi qu'on ait choisi, et le réglage ne se propose pas. Hors du fil de la fenêtre : le bus est lu.
    #[cfg(target_os = "linux")]
    pub fn dire_a(app: &AppHandle, fenetre: &tauri::WebviewWindow) {
        let (app, fenetre) = (app.clone(), fenetre.clone());
        std::thread::spawn(move || {
            let hote = relever_l_hote(&app, false).0;
            let _ = fenetre.eval(if hote { super::dire(choisi(&app)) } else { super::TAIRE.to_string() });
        });
    }

    /// Relit l'hôte d'icônes : s'il est là, et depuis combien de relèves de suite il manque — `compter` : c'en est
    /// une, celle de la minute. Ce qui change est noté.
    #[cfg(target_os = "linux")]
    fn relever_l_hote(app: &AppHandle, compter: bool) -> (bool, u32) {
        let hote = barre(app);
        let (avant, absences) = {
            let mut tenu = HOTE.lock().unwrap();
            let avant = tenu.0.replace(hote);
            if hote {
                tenu.1 = 0;
            } else if compter {
                tenu.1 = tenu.1.saturating_add(1);
            }
            (avant, tenu.1)
        };
        if avant != Some(hote) {
            app.state::<Coque>().noter(json!({ "zone": "hote", "la": hote }));
        }
        (hote, absences)
    }

    /// Chaque minute, sous Linux : l'hôte d'icônes a pu arriver ou partir. La page l'apprend — le réglage s'y
    /// propose, ou cesse de l'être —, et la fenêtre cachée que plus rien ne ramènerait revient d'elle-même, une
    /// fois l'hôte absent à plusieurs relèves de suite (`revient`).
    #[cfg(target_os = "linux")]
    pub fn chaque_minute(app: &AppHandle) {
        let app = app.clone();
        std::thread::spawn(move || {
            let (hote, absences) = relever_l_hote(&app, true);
            if let Some(page) = crate::fenetre_sur_pecule(&app) {
                let _ = page.eval(if hote { super::dire(choisi(&app)) } else { super::TAIRE.to_string() });
            }
            let cachee = crate::fenetre(&app, crate::PRINCIPALE).is_some_and(|principale| principale.is_visible().is_ok_and(|visible| !visible));
            if super::revient(cachee, absences) {
                app.state::<Coque>().noter(json!({ "zone": "revenue", "absences": absences }));
                let pour_fil = app.clone();
                let _ = app.run_on_main_thread(move || crate::ramener(&pour_fil));
            }
        });
    }

    /// Pour la recette : l'hôte d'icônes que la coque joue est là, ou n'y est plus. La page de Pécule l'apprend.
    #[cfg(target_os = "linux")]
    pub fn jouer(app: &AppHandle, la: bool) {
        *HOTE_JOUE.lock().unwrap() = Some(la);
        if let Some(page) = crate::fenetre_sur_pecule(app) {
            dire_a(app, &page);
        }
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

    /// Pour la recette : le choix gardé, l'icône posée ou non, la barre des tâches de ce bureau — sous Linux, son
    /// hôte d'icônes, et si la coque le joue —, la place que Windows donne à l'icône — rien s'il ne la montre pas —,
    /// et ce que l'icône dit de ce qu'il y a à traiter : son point, sa bulle (ce que la coque lui a donné : le
    /// bureau ne le rend pas).
    pub fn etat(app: &AppHandle) -> Value {
        let place = app.tray_by_id(ICONE).and_then(|icone| icone.rect().ok().flatten()).map(|r| format!("{r:?}"));
        // Les éléments du menu qui suivent la fenêtre : leur titre, et s'ils sont offerts.
        let menu: Vec<Value> = suivis().iter().map(|(id, element)| json!({ "id": id, "titre": element.text().unwrap_or_default(), "actif": element.is_enabled().unwrap_or(false) })).collect();
        json!({ "choisie": choisi(app), "posee": posee(app), "barre": barre(app), "jouee": jouee(app), "place": place, "point": posee(app) && attend(app).is_some(), "bulle": posee(app).then(|| bulle(app)), "menu": menu })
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
    fn une_fenetre_cachee_revient_quand_plus_rien_ne_la_ramenerait() {
        // L'hôte est là, ou ne manque que depuis une relève — un tableau de bord qu'on relance : elle reste cachée.
        assert!(!revient(true, 0));
        assert!(!revient(true, 1));
        // Il manque encore à la relève suivante : rien ne la ramènerait plus.
        assert_eq!(ABSENCES, 2);
        assert!(revient(true, 2));
        assert!(revient(true, 7));
        // Une fenêtre à l'écran n'a pas à revenir.
        assert!(!revient(false, 2));
        assert!(!revient(false, 0));
    }

    #[test]
    fn retire_de_la_page_ce_que_la_fermeture_y_ecrit() {
        // Le même attribut, le même évènement que ce qui l'annonce : la page n'écoute que lui.
        let (attribut, evenement) = ("document.documentElement.dataset.peculeFermeture", "window.dispatchEvent(new Event('pecule-fermeture'));");
        for garder in [true, false] {
            assert!(dire(garder).starts_with(&format!("{attribut} = '")) && dire(garder).ends_with(evenement));
        }
        assert_eq!(TAIRE, format!("delete {attribut}; {evenement}"));
    }

    #[test]
    fn dit_a_la_page_ce_que_fait_la_fermeture() {
        assert!(dire(true).contains("peculeFermeture = 'garder'"));
        assert!(dire(false).contains("peculeFermeture = 'quitter'"));
        assert!(dire(true).contains("new Event('pecule-fermeture')"));
    }
}
