//! La pastille de l'icône de l'appli, sous Linux : le nombre de lignes de « À traiter », porté sur l'icône de Pécule
//! par le lanceur du bureau — le dock d'Ubuntu, la barre des tâches de Plasma.
//!
//! Aucun bureau de Linux n'a d'appel pour cela ; plusieurs lisent le même signal du bus de session, venu d'Unity :
//! « com.canonical.Unity.LauncherEntry.Update », qui porte l'adresse de l'appli (« application://pecule.desktop » :
//! le nom de son entrée au menu des applications) et ce que son icône montre (« count », « count-visible »). Relevé
//! le 10/12/2026 dans leurs sources : Dash to Dock — le dock d'Ubuntu — et la barre des tâches de Plasma prennent
//! sur le bus le nom « com.canonical.Unity », écoutent ce signal de tout programme, sous tout objet, retrouvent
//! l'appli par le nom de son entrée, et oublient ce qu'elle a dit quand elle quitte le bus. Le signal n'a pas de
//! réponse : la coque ne sait pas ce que le bureau montre, seulement ce qu'elle lui a dit.
//!
//! D'où ce qui suit. La pastille ne se propose que là où quelqu'un tient ce nom **et** où l'appli est inscrite au
//! menu des applications du compte (`inscription.rs`) : sans son entrée, aucun lanceur ne saurait de quelle icône on
//! parle. La page l'apprend à chaque chargement, et de nouveau quand cela change — un dock qu'on allume, une
//! inscription qu'on coupe : la coque le redemande chaque minute. Le nombre est redit chaque minute lui aussi : un
//! lanceur relancé a tout oublié. Rien à retirer en quittant : le lanceur oublie de lui-même.
//!
//! En recette, rien ne sort sur le bus : le lanceur est joué (`JOUE`, que la recette règle), et ce que la coque lui
//! aurait dit est retenu. Sauf si l'essai le demande (`PECULE_PASTILLE_REELLE=1`), sur une machine à lui : il y
//! prend lui-même le nom du lanceur (bureau/essais/lib/lanceur.py) et lit ce qui lui arrive.

/// Le nom que tient sur le bus de session un lanceur qui sait porter une pastille.
pub const LANCEUR: &str = "com.canonical.Unity";
/// L'interface et le signal par quoi une appli lui dit ce que son icône porte.
pub const INTERFACE: &str = "com.canonical.Unity.LauncherEntry";
pub const SIGNAL: &str = "Update";
/// L'objet sous lequel l'appli le dit. Les lanceurs n'y regardent pas : il faut seulement qu'il soit bien écrit.
pub const OBJET: &str = "/com/canonical/unity/launcherentry/pecule";

/// Ce que la fenêtre écrit sur une page de Pécule quand plus rien ne porte de pastille : la page cesse de dire ce
/// qu'il y a à traiter, et ne propose plus le réglage (l'inverse d'`apparence::DIRE_PASTILLE`, le même évènement).
pub const TAIRE: &str = "delete document.documentElement.dataset.peculePastille; window.dispatchEvent(new Event('pecule-pastille'));";

/// L'adresse par laquelle un lanceur retrouve l'appli : le nom de son entrée au menu des applications.
pub fn adresse(entree: &str) -> String {
    format!("application://{entree}")
}

/// Ce que le signal dit pour la pastille que la coque tient (`apparence::pastille` : rien, un nombre, « 999+ ») :
/// le nombre — un lanceur n'écrit pas « + », il a sa propre façon de dire « beaucoup » —, et s'il se montre.
pub fn dite(pastille: Option<&str>) -> (i64, bool) {
    let nombre = pastille.and_then(|ecrit| ecrit.trim_end_matches('+').parse::<i64>().ok()).filter(|nombre| *nombre > 0).unwrap_or(0);
    (nombre, nombre > 0)
}

#[cfg(target_os = "linux")]
pub use systeme::*;

#[cfg(target_os = "linux")]
mod systeme {
    use std::collections::HashMap;
    use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
    use std::sync::{Mutex, OnceLock};

    use gtk::gio;
    use gtk::gio::prelude::*;
    use gtk::glib;
    use serde_json::{json, Value};
    use tauri::{AppHandle, Manager, WebviewWindow};

    use super::{adresse, dite, INTERFACE, LANCEUR, OBJET, SIGNAL, TAIRE};
    use crate::Coque;

    /// Le bus lui-même : c'est à lui qu'on demande qui tient un nom. Il répond dans l'instant.
    const BUS: &str = "org.freedesktop.DBus";
    const OBJET_DU_BUS: &str = "/org/freedesktop/DBus";
    const REPONSE_DU_BUS: i32 = 1_000;
    /// Ce qui fait parler la recette au vrai bus de session : un essai le demande, sur une machine à lui.
    const REELLE: &str = "PECULE_PASTILLE_REELLE";

    /// En recette, le lanceur que la coque joue : là d'origine, comme le Dock d'un Mac ; l'essai le retire et le
    /// remet (`jouer`).
    static JOUE: AtomicBool = AtomicBool::new(true);
    /// Ce que la coque a dit à la page en dernier : un lanceur porte la pastille, ou non.
    static CAPABLE: Mutex<Option<bool>> = Mutex::new(None);
    /// Le rang de la dernière pastille que la coque a reçue de la page (`porter`).
    static RANG: AtomicU64 = AtomicU64::new(0);
    /// Ce que la coque a dit au lanceur en dernier : sous quel rang, le nombre, s'il se montre — et si c'est parti
    /// sur le bus. Ce verrou couvre aussi l'émission : deux fils ne disent pas l'ancien nombre après le nouveau.
    static DIT: Mutex<Option<(u64, i64, bool, bool)>> = Mutex::new(None);
    /// Combien de fois elle le lui a dit.
    static FOIS: AtomicU32 = AtomicU32::new(0);

    /// Le bus de session, tel que GIO le tient pour toute l'appli. Demandé une fois : une session qui n'en a pas
    /// n'en aura pas plus tard. C'est aussi par lui que la coque demande au bureau s'il montre l'icône d'une appli
    /// restée ouverte (`zone.rs`).
    pub fn bus() -> Option<gio::DBusConnection> {
        static TENU: OnceLock<Option<gio::DBusConnection>> = OnceLock::new();
        TENU.get_or_init(|| gio::bus_get_sync(gio::BusType::Session, gio::Cancellable::NONE).ok()).clone()
    }

    fn jouee(coque: &Coque) -> bool {
        coque.recette && !std::env::var(REELLE).is_ok_and(|valeur| valeur == "1")
    }

    /// Quelqu'un tient-il le nom du lanceur sur le bus de session ? Demandé au bus, sans rien lancer.
    fn lanceur_la() -> bool {
        let Some(bus) = bus() else { return false };
        let reponse = bus.call_sync(Some(BUS), OBJET_DU_BUS, BUS, "NameHasOwner", Some(&(LANCEUR,).to_variant()), glib::VariantTy::new("(b)").ok(), gio::DBusCallFlags::NONE, REPONSE_DU_BUS, gio::Cancellable::NONE);
        reponse.ok().and_then(|reponse| reponse.get::<(bool,)>()).is_some_and(|(tenu,)| tenu)
    }

    /// L'icône de l'appli peut-elle porter une pastille ? Un lanceur est là pour la porter, et l'appli est inscrite
    /// au menu des applications du compte : c'est par le nom de son entrée qu'il la retrouve. Hors du fil de la
    /// fenêtre : le compte et le bus sont lus.
    fn capable(app: &AppHandle) -> bool {
        if jouee(&app.state::<Coque>()) {
            return JOUE.load(Ordering::SeqCst);
        }
        crate::inscription::etat(app) == crate::inscription::Etat::Oui && lanceur_la()
    }

    /// Le signal lui-même : à tout le bus, comme le font les applis qui s'en servent.
    fn emettre(nombre: i64, visible: bool) -> bool {
        let Some(bus) = bus() else { return false };
        let mut porte: HashMap<&str, glib::Variant> = HashMap::new();
        porte.insert("count", nombre.to_variant());
        porte.insert("count-visible", visible.to_variant());
        bus.emit_signal(None, OBJET, INTERFACE, SIGNAL, Some(&(adresse(crate::inscription::ENTREE), porte).to_variant())).is_ok()
    }

    /// Dit au lanceur ce que l'icône porte — à moins qu'une pastille plus récente lui ait déjà été dite. En
    /// recette, rien ne part : ce qui serait parti est retenu. `note` : c'est un changement, la recette le note.
    fn dire_au_lanceur(app: &AppHandle, rang: u64, pastille: Option<&str>, note: bool) {
        let coque = app.state::<Coque>();
        let (nombre, visible) = dite(pastille);
        let emis = {
            let mut dit = DIT.lock().unwrap();
            if dit.is_some_and(|(dernier, ..)| dernier > rang) {
                return;
            }
            let emis = !jouee(&coque) && emettre(nombre, visible);
            *dit = Some((rang, nombre, visible, emis));
            emis
        };
        FOIS.fetch_add(1, Ordering::SeqCst);
        if note {
            coque.noter(json!({ "pastille-bureau": { "nombre": nombre, "visible": visible, "emis": emis } }));
        }
    }

    /// Fait le point : un lanceur porte-t-il la pastille ? La page l'apprend — à chaque fois s'il y en a un, c'est
    /// aussi le rythme auquel elle relit ce qu'il y a à traiter ; s'il n'y en a pas, quand `taire` le demande ou
    /// qu'il vient de partir. Et un lanceur qui vient d'arriver, ou à qui `redire` le demande, apprend ce que
    /// l'icône porte.
    fn suivre(app: &AppHandle, page: Option<WebviewWindow>, taire: bool, redire: bool) {
        let capable = capable(app);
        let avant = CAPABLE.lock().unwrap().replace(capable);
        if avant != Some(capable) {
            app.state::<Coque>().noter(json!({ "pastille-lanceur": capable }));
        }
        if let Some(page) = page {
            if capable {
                let _ = page.eval(crate::apparence::DIRE_PASTILLE);
            } else if taire || avant == Some(true) {
                let _ = page.eval(TAIRE);
            }
        }
        if capable && (redire || avant != Some(true)) {
            // Le rang d'abord, la pastille ensuite : ce qu'on lit vaut au moins ce rang.
            let rang = RANG.load(Ordering::SeqCst);
            let pastille = app.state::<Coque>().pastille.lock().unwrap().clone();
            dire_au_lanceur(app, rang, pastille.as_deref(), avant != Some(true));
        }
    }

    /// Dit à une page de Pécule qui arrive si l'icône de l'appli porte une pastille.
    pub fn dire_a(app: &AppHandle, fenetre: &WebviewWindow) {
        let (app, fenetre) = (app.clone(), fenetre.clone());
        std::thread::spawn(move || suivre(&app, Some(fenetre), true, false));
    }

    /// Chaque minute : le lanceur a pu arriver ou partir — la page l'apprend —, et celui qui est là réapprend ce
    /// que l'icône porte : relancé, il a tout oublié.
    pub fn chaque_minute(app: &AppHandle) {
        let app = app.clone();
        std::thread::spawn(move || suivre(&app, crate::fenetre_sur_pecule(&app), false, true));
    }

    /// La pastille que la coque tient vient de changer : le lanceur l'apprend, s'il y en a un.
    pub fn porter(app: &AppHandle, pastille: Option<String>) {
        let rang = RANG.fetch_add(1, Ordering::SeqCst) + 1;
        let app = app.clone();
        std::thread::spawn(move || {
            if capable(&app) {
                dire_au_lanceur(&app, rang, pastille.as_deref(), true);
            }
        });
    }

    /// Ce dont la pastille dépend vient de changer — l'inscription de l'appli au menu des applications : la page
    /// apprend si son icône la porte encore.
    pub fn revoir(app: &AppHandle) {
        let app = app.clone();
        std::thread::spawn(move || suivre(&app, crate::fenetre_sur_pecule(&app), true, false));
    }

    /// Pour la recette : le lanceur que la coque joue est là, ou n'y est plus. La page de Pécule l'apprend.
    pub fn jouer(app: &AppHandle, la: bool) {
        JOUE.store(la, Ordering::SeqCst);
        let app = app.clone();
        std::thread::spawn(move || suivre(&app, crate::fenetre_sur_pecule(&app), true, false));
    }

    /// Pour la recette : si la coque joue le lanceur (`jouee`), ce qu'elle a dit à la page en dernier (`lanceur`),
    /// et ce qu'elle a dit au lanceur — le nombre, s'il se montre, si c'est parti sur le bus —, combien de fois.
    pub fn etat(app: &AppHandle) -> Value {
        let dit = (*DIT.lock().unwrap()).map(|(_, nombre, visible, emis)| json!({ "nombre": nombre, "visible": visible, "emis": emis }));
        json!({ "jouee": jouee(&app.state::<Coque>()), "lanceur": *CAPABLE.lock().unwrap(), "dit": dit, "fois": FOIS.load(Ordering::SeqCst) })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dit_au_lanceur_le_nombre_que_l_icone_porte() {
        // Rien à traiter : zéro, qui ne se montre pas.
        assert_eq!(dite(None), (0, false));
        assert_eq!(dite(Some("1")), (1, true));
        assert_eq!(dite(Some("42")), (42, true));
        // Au-delà de ce que la coque écrit en toutes lettres : le plus grand nombre qu'elle tient.
        assert_eq!(dite(Some("999+")), (999, true));
        // Ce que la règle de la pastille ne rend jamais ne montre rien.
        for ecrit in ["0", "", "abc", "-3", "+"] {
            assert_eq!(dite(Some(ecrit)), (0, false), "{ecrit}");
        }
        // Tout ce que la règle de la pastille rend se dit.
        for (dit, attendu) in [("0", (0, false)), ("7", (7, true)), ("999", (999, true)), ("1000", (999, true)), ("123456789012", (999, true))] {
            assert_eq!(dite(crate::apparence::pastille(dit).unwrap().as_deref()), attendu, "{dit}");
        }
    }

    #[test]
    fn nomme_l_appli_par_son_entree_au_menu_des_applications() {
        assert_eq!(adresse(crate::inscription::ENTREE), "application://pecule.desktop");
        assert_eq!((LANCEUR, INTERFACE, SIGNAL), ("com.canonical.Unity", "com.canonical.Unity.LauncherEntry", "Update"));
        // Un chemin d'objet du bus : des mots de lettres, de chiffres et de « _ », chacun après une barre.
        assert!(OBJET.starts_with('/') && OBJET[1..].split('/').all(|mot| !mot.is_empty() && mot.bytes().all(|signe| signe.is_ascii_alphanumeric() || signe == b'_')));
    }

    #[test]
    fn retire_de_la_page_ce_que_la_pastille_y_ecrit() {
        // Le même attribut, le même évènement que ce qui l'annonce : la page n'écoute que lui.
        let (attribut, evenement) = ("document.documentElement.dataset.peculePastille", "window.dispatchEvent(new Event('pecule-pastille'));");
        assert!(crate::apparence::DIRE_PASTILLE.starts_with(&format!("{attribut} = '1';")) && crate::apparence::DIRE_PASTILLE.ends_with(evenement));
        assert_eq!(TAIRE, format!("delete {attribut}; {evenement}"));
    }
}
