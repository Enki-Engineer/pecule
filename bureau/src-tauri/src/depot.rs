//! Les documents remis à Pécule sans passer par son écran : un fichier ou un dossier glissé sur l'icône du Dock, que
//! macOS fait ouvrir à l'appli (`RunEvent::Opened`). La page ne reçoit aucune API, et rien du fichier ne passe par
//! la coque : elle demande à la page le geste de « Déposer un document… » (`depot`), la page ouvre son propre choix
//! de fichiers, et quand WebKit demande à l'appli quels fichiers la personne choisit, la coque répond ceux qu'elle a
//! déjà choisis en les déposant. La page les lit alors comme ceux d'un panneau de choix, et les range comme tout
//! dépôt : rien n'est écrit sans validation.
//!
//! Le délégué de la fenêtre appartient à la bibliothèque, qui répond à cette question par le panneau du système : la
//! coque passe devant, et lui rend la main quand rien n'attend. En recette, le panneau ne s'ouvre jamais — personne
//! n'est là pour le fermer : la question est notée et reste sans fichier. Sauf sur une machine jetable, à qui on le
//! dit (`PECULE_PANNEAU_REEL`) : l'essai y fait passer une question jusqu'au panneau du système, que la coque
//! referme elle-même comme par son bouton « Annuler » — c'est le seul essai du chemin que prend tout choix de
//! fichiers de l'appli.
//!
//! Sous Windows, il n'y a pas d'icône du Dock : des fichiers sont remis à l'appli par un lancement qui porte leurs
//! chemins — glissés sur le raccourci de Pécule, ou qu'on lui fait ouvrir (« Ouvrir avec »). Le programme lancé les
//! garde s'il est le premier, ou les passe à la fenêtre déjà ouverte et s'arrête (`instance.rs`). Et WebView2 n'a
//! pas de délégué devant qui passer : la coque ne répond pas au choix de fichiers de la page, elle donne les
//! fichiers au champ que ce choix remplit (`remettre_au_champ_de_depot`, main.rs), sans qu'aucun dialogue s'ouvre.
//! Le reste est le même : ils attendent une page de Pécule qui écoute, et elle les range comme tout dépôt.
//!
//! Sous Linux, c'est le chemin du Mac : WebKitGTK annonce le choix de fichiers d'une page avant d'ouvrir son dialogue
//! (« run-file-chooser »), et tient pour traitée la demande à laquelle on a répondu. La coque y répond par les
//! fichiers remis quand c'est le geste qu'elle vient de demander ; sinon elle laisse faire WebKitGTK, qui ouvre le
//! dialogue de GTK — sauf en recette, où la question est notée et reste sans fichier.
//!
//! Sous Linux encore, un fichier glissé sur la fenêtre passe par ici (`lache`) : WebKitGTK ne dit plus à une page les
//! fichiers d'un glisser — fermé depuis sa version 2.50.3 (CVE-2025-13947) : la page voit passer le survol, sans
//! fichier. GTK, lui, les dit à la fenêtre. La coque les retient le temps du glisser et l'écrit sur la page de
//! Pécule, qui peut ainsi dire où ils iront ; au lâcher, elle prend le dépôt à la place de WebKitGTK, le dit à la
//! page, et répond au choix de fichiers par lequel la page les lui demande — rien ne s'ouvre, et la page ne reçoit
//! toujours aucune API.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use serde_json::json;
use tauri::{AppHandle, Manager, WebviewWindow};

use crate::Coque;

/// Le plus de fichiers qu'un dépôt porte : ce que prend un lot de l'import (`MAX_BATCH_FILES`, src/lib/imports.ts ;
/// un test compare).
pub const PLAFOND: usize = 400;
/// Jusqu'où un dossier déposé est parcouru.
const PROFONDEUR: usize = 8;
/// Le temps qu'un dépôt attend une page de Pécule qui sache le prendre : celui d'un démarrage et d'une connexion.
const PATIENCE: Duration = Duration::from_secs(180);
/// Le temps laissé à la page, une fois le geste demandé, pour ouvrir son choix de fichiers.
const REPONSE: Duration = Duration::from_secs(8);

/// Ce qui a été déposé et attend la page : les fichiers, depuis quand, et le moment où le geste lui a été demandé.
struct Attente {
    fichiers: Vec<PathBuf>,
    depuis: Instant,
    demande: Option<Instant>,
}

static ATTENTE: Mutex<Option<Attente>> = Mutex::new(None);
static APPLI: OnceLock<AppHandle> = OnceLock::new();
/// La page affichée a dit ce qu'elle sait faire : elle écoute. Ce que la coque a retenu d'une page d'avant ne le dit
/// pas — une page qui se recharge ne prendrait pas le geste, et le dépôt serait perdu.
static ECOUTE: AtomicBool = AtomicBool::new(false);

pub fn preparer(app: &AppHandle) {
    let _ = APPLI.set(app.clone());
}

/// Un nom que l'import ne lit pas (`acceptFile`, src/lib/imports.ts) : fichier ou dossier technique.
fn technique(nom: &str) -> bool {
    nom.starts_with('.') || nom.starts_with("~$") || nom == "node_modules" || nom == "__MACOSX" || nom.eq_ignore_ascii_case("thumbs.db") || nom.eq_ignore_ascii_case("desktop.ini")
}

/// Les fichiers d'un dépôt, dans l'ordre : chaque fichier déposé, et ceux des dossiers déposés, parcourus par ordre
/// de nom — sans les fichiers ni les dossiers techniques, et pas plus qu'un lot n'en prend. Ce que l'import lit ou
/// non (son type, sa taille), c'est la page qui le dit.
pub fn fichiers(deposes: &[PathBuf]) -> Vec<PathBuf> {
    fn prendre(chemin: &Path, niveau: usize, pris: &mut Vec<PathBuf>) {
        if pris.len() >= PLAFOND || chemin.file_name().and_then(|n| n.to_str()).is_none_or(technique) {
            return;
        }
        if chemin.is_file() {
            pris.push(chemin.to_path_buf());
        } else if chemin.is_dir() && niveau < PROFONDEUR {
            let mut dedans: Vec<PathBuf> = std::fs::read_dir(chemin).map(|lus| lus.filter_map(|e| e.ok().map(|e| e.path())).collect()).unwrap_or_default();
            dedans.sort();
            for suivant in dedans {
                prendre(&suivant, niveau + 1, pris);
            }
        }
    }
    let mut pris = Vec::new();
    for chemin in deposes {
        prendre(chemin, 0, &mut pris);
    }
    pris
}

/// Le chemin que la page reçoit pour chaque fichier d'un glisser lâché sur la fenêtre, depuis ce qui a été lâché : le
/// nom d'un fichier lâché tel quel, « Papiers/2026/a.txt » pour celui d'un dossier « Papiers ». Un choix de fichiers
/// ne porte que des noms : c'est ce qui garde à la page les sous-dossiers d'un dossier lâché.
#[cfg(any(target_os = "linux", test))]
fn chemins_dits(deposes: &[PathBuf], fichiers: &[PathBuf]) -> Vec<String> {
    let nom = |chemin: &Path| chemin.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    fichiers
        .iter()
        .map(|fichier| {
            // Le dossier lâché d'où vient ce fichier — le plus profond, si deux dossiers lâchés s'emboîtent.
            let dossier = deposes.iter().filter(|depose| *depose != fichier && fichier.starts_with(depose)).max_by_key(|depose| depose.components().count());
            match dossier.and_then(|dossier| fichier.strip_prefix(dossier).ok().map(|reste| (dossier, reste))) {
                Some((dossier, reste)) => std::iter::once(nom(dossier)).chain(reste.components().map(|part| part.as_os_str().to_string_lossy().into_owned())).collect::<Vec<_>>().join("/"),
                None => nom(fichier),
            }
        })
        .collect()
}

/// Des fichiers arrivent — glissés sur l'icône du Dock, ou remis par la recette : ils attendent la page de Pécule,
/// la fenêtre revient devant, et le geste lui est demandé si elle est là.
pub fn arrivent(app: &AppHandle, deposes: Vec<PathBuf>) -> usize {
    let fichiers = fichiers(&deposes);
    let combien = fichiers.len();
    app.state::<Coque>().noter(json!({ "depot": combien }));
    if combien == 0 {
        return 0;
    }
    *ATTENTE.lock().unwrap() = Some(Attente { fichiers, depuis: Instant::now(), demande: None });
    crate::montrer_la_principale(app);
    proposer(app);
    combien
}

/// La fenêtre principale charge une page : tant qu'elle n'a rien dit, personne n'écoute.
pub fn la_page_part() {
    ECOUTE.store(false, Ordering::SeqCst);
}

/// La page vient de dire ce qu'elle sait faire : c'est le moment de lui remettre un dépôt qui l'attendait — celui
/// d'un démarrage, ou d'avant la connexion.
pub fn la_page_ecoute(app: &AppHandle) {
    ECOUTE.store(true, Ordering::SeqCst);
    proposer(app);
}

/// Demande à la page le geste du dépôt, si des fichiers attendent, qu'elle écoute et qu'elle sait le faire.
fn proposer(app: &AppHandle) {
    if ATTENTE.lock().unwrap().is_none() {
        return;
    }
    // Ce que la fenêtre montre se demande ici, avant de reprendre le verrou, jamais sous lui : hors du fil principal,
    // la question lui est posée et attend sa réponse — et c'est lui qui prend ce verrou quand la page ouvre son
    // choix de fichiers (`reponse`).
    let sait = ECOUTE.load(Ordering::SeqCst) && crate::la_page_sait(app, "depot");
    {
        let mut attente = ATTENTE.lock().unwrap();
        let Some(depot) = attente.as_mut() else { return };
        if depot.depuis.elapsed() > PATIENCE {
            *attente = None;
            app.state::<Coque>().noter(json!({ "depot-oublie": true }));
            return;
        }
        // Le geste vient d'être demandé : la page n'a pas encore ouvert son choix de fichiers.
        if depot.demande.is_some_and(|quand| quand.elapsed() < REPONSE) || !sait {
            return;
        }
        depot.demande = Some(Instant::now());
    }
    // Sous Windows, la coque ne répond pas au choix de fichiers de la page : elle donne elle-même les fichiers
    // remis au champ que ce choix remplit (`remettre_au_champ_de_depot`), sans qu'aucun dialogue s'ouvre.
    #[cfg(windows)]
    if let Some(fichiers) = reponse(true) {
        crate::remettre_au_champ_de_depot(app, fichiers);
    }
    #[cfg(not(windows))]
    crate::demander_a_la_page(app, "depot");
}

/// Ce que la coque répond à la page qui ouvre son choix de fichiers : ceux du dépôt, si c'est le geste qu'elle vient
/// de lui demander — une fois. `plusieurs` : la page en prend plusieurs.
fn reponse(plusieurs: bool) -> Option<Vec<PathBuf>> {
    let mut attente = ATTENTE.lock().unwrap();
    if !attente.as_ref()?.demande.is_some_and(|quand| quand.elapsed() < REPONSE) {
        return None;
    }
    let mut fichiers = attente.take()?.fichiers;
    if !plusieurs {
        fichiers.truncate(1);
    }
    Some(fichiers)
}

/// La prochaine question d'une page va pour de bon au panneau du système (recette, machine jetable seulement).
static REEL: AtomicBool = AtomicBool::new(false);

/// `{ "panneau-reel": true }` de la recette : faux — et rien n'est armé — hors d'une machine à qui on l'a dit.
pub fn panneau_reel() -> bool {
    let permis = std::env::var_os("PECULE_PANNEAU_REEL").is_some();
    if permis {
        REEL.store(true, Ordering::SeqCst);
    }
    permis
}

/// Sous Windows, la coque ne passe pas devant le choix de fichiers de WebView2 : en recette, c'est la demande faite
/// à la page qu'elle retient (`demander_a_la_page`) — elle n'est jouée que si l'essai vient d'armer le vrai
/// dialogue, une fois. Rend ce qu'il en est, et le note comme le fait la coque du Mac (`choix-de-fichiers`).
#[cfg(windows)]
pub fn reel_en_recette(app: &AppHandle) -> bool {
    let reel = REEL.swap(false, Ordering::SeqCst);
    app.state::<Coque>().noter(json!({ "choix-de-fichiers": { "reel": reel } }));
    reel
}

/// Referme le panneau de choix qu'un essai a fait ouvrir pour de bon, comme par son bouton « Annuler », et note ce
/// qu'il portait : le panneau tient la boucle de l'appli tant qu'il est ouvert, la fermeture se prévoit donc avant.
#[cfg(target_os = "macos")]
mod panneau {
    use objc2::rc::Retained;
    use objc2::runtime::{AnyObject, NSObject};
    use objc2::{class, define_class, msg_send, sel, MainThreadMarker, MainThreadOnly};
    use objc2_app_kit::{NSApplication, NSWindow};
    use objc2_foundation::{ns_string, NSArray, NSString};
    use serde_json::json;
    use tauri::Manager;

    use crate::Coque;

    define_class!(
        #[unsafe(super(NSObject))]
        #[thread_kind = MainThreadOnly]
        #[name = "PeculeFermeLePanneauDEssai"]
        struct Ferme;

        impl Ferme {
            /// Le panneau ouvert : ce qu'il permet, puis « Annuler ».
            #[unsafe(method(fermer))]
            fn fermer(&self) {
                let app = NSApplication::sharedApplication(self.mtm());
                let est_un_panneau = |f: &NSWindow| -> bool { unsafe { msg_send![f, isKindOfClass: class!(NSOpenPanel)] } };
                let ouvert: Option<Retained<NSWindow>> = app.modalWindow().filter(|f| est_un_panneau(f)).or_else(|| app.windows().iter().find(|f| est_un_panneau(f)));
                let vu = match &ouvert {
                    Some(panneau) => {
                        let (plusieurs, dossiers): (bool, bool) = unsafe { (msg_send![&**panneau, allowsMultipleSelection], msg_send![&**panneau, canChooseDirectories]) };
                        let vu = json!({ "vu": true, "plusieurs": plusieurs, "dossiers": dossiers, "visible": panneau.isVisible(), "modal": app.modalWindow().is_some() });
                        let _: () = unsafe { msg_send![&**panneau, cancel: std::ptr::null::<AnyObject>()] };
                        vu
                    }
                    None => json!({ "vu": false, "modal": app.modalWindow().is_some() }),
                };
                noter(json!({ "panneau-reel": vu }));
            }

            /// Le panneau n'a pas rendu la main : la boucle qu'il tient est rompue, l'essai le dira.
            #[unsafe(method(secours))]
            fn secours(&self) {
                let app = NSApplication::sharedApplication(self.mtm());
                if app.modalWindow().is_some() {
                    noter(json!({ "panneau-reel": { "secours": true } }));
                    app.abortModal();
                }
            }
        }
    );

    fn noter(quoi: serde_json::Value) {
        if let Some(app) = super::APPLI.get() {
            app.state::<Coque>().noter(quoi);
        }
    }

    /// À appeler juste avant d'ouvrir le panneau : dans deux secondes et demie « Annuler », dans huit le secours.
    pub fn refermer_bientot() {
        let Some(mtm) = MainThreadMarker::new() else { return };
        let ferme: Retained<Ferme> = unsafe { msg_send![Ferme::alloc(mtm), init] };
        // Le panneau fait tourner la boucle de l'appli dans son propre mode : c'est là qu'il faut être attendu.
        let modes: Retained<NSArray<NSString>> = NSArray::from_slice(&[ns_string!("kCFRunLoopCommonModes"), ns_string!("NSModalPanelRunLoopMode")]);
        for (quoi, quand) in [(sel!(fermer), 2.5f64), (sel!(secours), 8.0f64)] {
            let _: () = unsafe { msg_send![&*ferme, performSelector: quoi, withObject: std::ptr::null::<AnyObject>(), afterDelay: quand, inModes: &*modes] };
        }
    }
}

/// Passe devant la réponse que la bibliothèque donne au choix de fichiers d'une page de cette fenêtre.
#[cfg(target_os = "macos")]
pub fn pour_les_pages(fenetre: &WebviewWindow) {
    use objc2::ffi::{class_replaceMethod, object_getClass};
    use objc2::rc::Retained;
    use objc2::runtime::{AnyObject, Imp, Sel};
    use objc2::sel;
    use objc2_foundation::{NSArray, NSString, NSURL};
    use objc2_web_kit::{WKOpenPanelParameters, WKWebView};

    type Fin = block2::Block<dyn Fn(*const NSArray<NSURL>)>;
    type Choix = unsafe extern "C-unwind" fn(&AnyObject, Sel, &WKWebView, &WKOpenPanelParameters, &AnyObject, &Fin);
    /// La réponse de la bibliothèque : le panneau de choix du système.
    static PANNEAU: OnceLock<Imp> = OnceLock::new();

    unsafe extern "C-unwind" fn choix(moi: &AnyObject, sel: Sel, vue: &WKWebView, demande: &WKOpenPanelParameters, cadre: &AnyObject, fin: &Fin) {
        let (plusieurs, dossiers) = unsafe { (demande.allowsMultipleSelection(), demande.allowsDirectories()) };
        let coque = APPLI.get().map(|app| app.state::<Coque>());
        if let Some(fichiers) = reponse(plusieurs) {
            if let Some(coque) = &coque {
                coque.noter(json!({ "depot-rendu": fichiers.len() }));
            }
            let adresses: Vec<Retained<NSURL>> = fichiers.iter().map(|f| NSURL::fileURLWithPath(&NSString::from_str(&f.to_string_lossy()))).collect();
            let liste = NSArray::from_retained_slice(&adresses);
            fin.call((Retained::as_ptr(&liste),));
            return;
        }
        if coque.as_ref().is_some_and(|c| c.recette) {
            // Sur une machine jetable, l'essai qui l'a demandé fait passer cette question-ci jusqu'au panneau.
            let reel = REEL.swap(false, Ordering::SeqCst);
            if let Some(coque) = &coque {
                coque.noter(json!({ "choix-de-fichiers": { "plusieurs": plusieurs, "dossiers": dossiers, "reel": reel } }));
            }
            if !reel {
                fin.call((std::ptr::null(),));
                return;
            }
            panneau::refermer_bientot();
        }
        match PANNEAU.get() {
            Some(panneau) => unsafe { std::mem::transmute::<Imp, Choix>(*panneau)(moi, sel, vue, demande, cadre, fin) },
            None => fin.call((std::ptr::null(),)),
        }
    }

    let _ = fenetre.with_webview(|webview| unsafe {
        // La classe du délégué est celle de toutes les fenêtres : la première suffit.
        if PANNEAU.get().is_some() {
            return;
        }
        let vue: &WKWebView = &*webview.inner().cast();
        let Some(delegue) = vue.UIDelegate() else { return };
        let classe = object_getClass((&*delegue as *const _ as *const AnyObject).cast()).cast_mut();
        let devant = std::mem::transmute::<Choix, Imp>(choix);
        let panneau = class_replaceMethod(classe.cast(), sel!(webView:runOpenPanelWithParameters:initiatedByFrame:completionHandler:), devant, c"v@:@@@@?".as_ptr());
        // Sans la réponse de la bibliothèque derrière elle, la coque ne saurait plus ouvrir un choix de fichiers :
        // la recette le lit.
        if let Some(app) = APPLI.get() {
            app.state::<Coque>().noter(json!({ "panneau": panneau.is_some() }));
        }
        if let Some(panneau) = panneau {
            let _ = PANNEAU.set(panneau);
        }
    });
}

/// Sous Linux, le dialogue de choix est celui de GTK, que WebKitGTK montre sans retenir la boucle de l'appli : la
/// coque le retrouve parmi les fenêtres de l'appli et le referme comme par son bouton « Annuler », en notant ce qu'il
/// portait.
#[cfg(target_os = "linux")]
mod panneau {
    use std::time::Duration;

    use gtk::prelude::*;
    use serde_json::json;
    use tauri::Manager;

    use crate::Coque;

    /// À appeler juste avant que WebKitGTK ouvre son dialogue : dans deux secondes et demie, « Annuler ».
    pub fn refermer_bientot() {
        gtk::glib::timeout_add_local_once(Duration::from_millis(2_500), || {
            let ouvert = gtk::Window::list_toplevels().into_iter().filter_map(|fenetre| fenetre.downcast::<gtk::FileChooserDialog>().ok()).find(|dialogue| dialogue.is_visible());
            let vu = match &ouvert {
                Some(dialogue) => {
                    let vu = json!({ "vu": true, "plusieurs": dialogue.selects_multiple(), "dossiers": dialogue.action() == gtk::FileChooserAction::SelectFolder, "visible": dialogue.is_visible(), "modal": dialogue.is_modal(), "titre": dialogue.title().map(|t| t.to_string()) });
                    dialogue.response(gtk::ResponseType::Cancel);
                    vu
                }
                None => json!({ "vu": false }),
            };
            if let Some(app) = super::APPLI.get() {
                app.state::<Coque>().noter(json!({ "panneau-reel": vu }));
            }
        });
    }
}

/// Un fichier glissé sur la fenêtre principale, sous Linux : ce que GTK en dit à la vue, que WebKitGTK ne dit plus à
/// la page. Tout se passe sur le fil de la fenêtre — les signaux de GTK, ses minuteurs, le choix de fichiers.
#[cfg(target_os = "linux")]
mod lache {
    use std::cell::{Cell, RefCell};
    use std::path::PathBuf;
    use std::time::{Duration, Instant};

    use gtk::prelude::*;
    use gtk::{gdk, glib};
    use serde_json::json;
    use tauri::Manager;

    use super::{Coque, APPLI};

    /// Le temps laissé à la page pour demander les fichiers lâchés. Passé lui, c'est une page qui ne sait pas le
    /// faire — celle d'un Pécule en ligne plus ancien que l'appli — : ils lui sont remis comme ceux qu'on dépose sur
    /// l'appli, et vont au Coffre.
    const SANS_REPONSE: Duration = Duration::from_millis(1_500);

    /// Ce qui a été lâché et que la page n'a pas encore demandé : tel que GTK l'a donné, et fichier par fichier.
    struct Lache {
        deposes: Vec<PathBuf>,
        fichiers: Vec<PathBuf>,
        quand: Instant,
    }

    thread_local! {
        /// Les fichiers du glisser qui survole la page, tels que GTK les donne.
        static SURVOL: RefCell<Option<Vec<PathBuf>>> = const { RefCell::new(None) };
        /// Le rang de ce glisser : une sortie n'efface pas le survol qui a repris depuis.
        static TOUR: Cell<u64> = const { Cell::new(0) };
        static LACHES: RefCell<Option<Lache>> = const { RefCell::new(None) };
    }

    fn noter(quoi: serde_json::Value) {
        if let Some(app) = APPLI.get() {
            app.state::<Coque>().noter(quoi);
        }
    }

    /// Écrit sur la page de Pécule que la fenêtre tient les fichiers d'un glisser, ou qu'elle ne les tient plus.
    fn dire(tenus: bool) {
        let Some(principale) = APPLI.get().and_then(crate::fenetre_sur_pecule) else { return };
        let marque = if tenus { "document.documentElement.dataset.peculeGlisser='fichiers'" } else { "delete document.documentElement.dataset.peculeGlisser" };
        let _ = principale.eval(format!("{marque};window.dispatchEvent(new Event('pecule-glisser'))"));
    }

    /// Les fichiers sont lâchés : la page l'apprend, avec leurs chemins, et les demande par un choix de fichiers —
    /// l'évènement, joué par la coque, vaut pour elle le geste d'une personne.
    fn lacher(deposes: Vec<PathBuf>) {
        // WebKitGTK prend des chemins écrits en UTF-8 : un nom qui ne s'y écrit pas n'est pas remis.
        let fichiers: Vec<PathBuf> = super::fichiers(&deposes).into_iter().filter(|fichier| fichier.to_str().is_some()).collect();
        noter(json!({ "lache": fichiers.len() }));
        let Some(principale) = APPLI.get().and_then(crate::fenetre_sur_pecule).filter(|_| !fichiers.is_empty()) else {
            dire(false);
            return;
        };
        let chemins = super::chemins_dits(&deposes, &fichiers);
        let quand = Instant::now();
        LACHES.replace(Some(Lache { deposes, fichiers, quand }));
        let _ = principale.eval(format!(
            "window.dispatchEvent(new CustomEvent('pecule-lacher',{{detail:{}}}));delete document.documentElement.dataset.peculeGlisser;window.dispatchEvent(new Event('pecule-glisser'))",
            json!(chemins)
        ));
        glib::timeout_add_local_once(SANS_REPONSE, move || {
            if !LACHES.with_borrow(|laches| laches.as_ref().is_some_and(|lache| lache.quand == quand)) {
                return;
            }
            let Some(lache) = LACHES.take() else { return };
            noter(json!({ "lache-remis": lache.fichiers.len() }));
            if let Some(app) = APPLI.get() {
                super::arrivent(app, lache.deposes);
            }
        });
    }

    /// Ce que la coque répond à la page qui demande les fichiers lâchés : une fois, tant qu'ils l'attendent.
    pub fn reponse() -> Option<Vec<PathBuf>> {
        LACHES.take().map(|lache| lache.fichiers)
    }

    /// Pose sur la vue l'écoute du glisser. Elle passe avant celle de WebKitGTK, qui garde le survol — la page voit
    /// toujours passer le glisser, sans ses fichiers — et perd le dépôt : il tenterait d'ouvrir le fichier à la
    /// place de la page.
    pub fn pour_la_vue(vue: &webkit2gtk::WebView) {
        // WebKitGTK demande ce que porte le glisser dès qu'il entre : c'est sa réponse qu'on lit ici.
        vue.connect_drag_data_received(|_, contexte, _, _, donnees, _, _| {
            // Ce qui part de la page elle-même — un lien, une image, une carte qu'on déplace — reste à la page.
            if contexte.drag_get_source_widget().is_some_and(|source| source.is::<webkit2gtk::WebView>()) {
                return;
            }
            // Hors d'une page de Pécule — l'écran du lieu, celui du démarrage —, rien ne prend un fichier.
            if APPLI.get().and_then(crate::fenetre_sur_pecule).is_none() {
                return;
            }
            let deposes: Vec<PathBuf> = donnees.uris().iter().filter_map(|adresse| glib::filename_from_uri(adresse).ok().map(|(chemin, _)| chemin)).filter(|chemin| chemin.exists()).collect();
            if deposes.is_empty() {
                return;
            }
            TOUR.set(TOUR.get() + 1);
            noter(json!({ "glisser-tenu": deposes.len() }));
            SURVOL.replace(Some(deposes));
            dire(true);
        });
        vue.connect_drag_motion(|_, contexte, _, _, quand| {
            // La fenêtre prendra ces fichiers où qu'ils soient lâchés : c'est elle qui le dit à qui les glisse, à
            // chaque mouvement — la source d'un glisser attend cette réponse avant de dire le mouvement suivant.
            if SURVOL.with_borrow(Option::is_some) {
                contexte.drag_status(gdk::DragAction::COPY, quand);
            }
            false
        });
        vue.connect_drag_leave(|_, _, _| {
            // GTK dit la sortie avant un dépôt aussi : la marque n'est retirée que si rien n'a été lâché entre-temps.
            let tour = TOUR.get();
            glib::timeout_add_local_once(Duration::from_millis(80), move || {
                if TOUR.get() == tour && SURVOL.take().is_some() {
                    noter(json!({ "glisser-tenu": 0 }));
                    dire(false);
                }
            });
        });
        vue.connect_drag_drop(|_, contexte, _, _, quand| {
            let Some(deposes) = SURVOL.take() else { return false };
            contexte.drag_finish(true, false, quand);
            lacher(deposes);
            // « Vrai » : le dépôt est traité, WebKitGTK n'en fait rien.
            true
        });
    }
}

/// Sous Linux : répond au choix de fichiers d'une page de cette fenêtre avant que WebKitGTK ouvre son dialogue. À
/// poser sur chaque fenêtre — l'écoute est celle de sa vue. Les fichiers remis ne vont qu'à la fenêtre de Pécule :
/// c'est à sa page que le geste a été demandé. Sur elle, l'écoute du glisser est posée aussi (`lache`).
#[cfg(target_os = "linux")]
pub fn pour_les_pages(fenetre: &WebviewWindow) {
    use webkit2gtk::{FileChooserRequestExt, WebViewExt};

    let principale = fenetre.label() == crate::PRINCIPALE;
    let _ = fenetre.with_webview(move |webview| {
        if principale {
            lache::pour_la_vue(&webview.inner());
        }
        webview.inner().connect_run_file_chooser(move |_, demande| {
            let plusieurs = demande.selects_multiple();
            let coque = APPLI.get().map(|app| app.state::<Coque>());
            // Un glisser lâché sur la fenêtre : la page demande les fichiers que la coque a pris pour elle.
            if let Some(fichiers) = (principale && plusieurs).then(lache::reponse).flatten() {
                let chemins: Vec<&str> = fichiers.iter().filter_map(|fichier| fichier.to_str()).collect();
                if let Some(coque) = &coque {
                    coque.noter(json!({ "lache-rendu": chemins.len() }));
                }
                demande.select_files(&chemins);
                return true;
            }
            if let Some(fichiers) = principale.then(|| reponse(plusieurs)).flatten() {
                // WebKitGTK prend des chemins écrits en UTF-8 : un nom qui ne s'y écrit pas n'est pas remis.
                let chemins: Vec<&str> = fichiers.iter().filter_map(|fichier| fichier.to_str()).collect();
                if let Some(coque) = &coque {
                    coque.noter(json!({ "depot-rendu": chemins.len() }));
                }
                demande.select_files(&chemins);
                return true;
            }
            if coque.as_ref().is_some_and(|c| c.recette) {
                // Sur une machine jetable, l'essai qui l'a demandé fait passer cette question-ci jusqu'au dialogue.
                let reel = REEL.swap(false, Ordering::SeqCst);
                if let Some(coque) = &coque {
                    // WebKitGTK ne propose jamais de choisir un dossier.
                    coque.noter(json!({ "choix-de-fichiers": { "plusieurs": plusieurs, "dossiers": false, "reel": reel } }));
                }
                if !reel {
                    demande.cancel();
                    return true;
                }
                panneau::refermer_bientot();
            }
            // « Faux » : la demande n'est pas traitée, WebKitGTK ouvre son dialogue.
            false
        });
        // L'écoute est posée devant la réponse de WebKitGTK, qui reste derrière elle : la recette le lit.
        if principale {
            if let Some(app) = APPLI.get() {
                app.state::<Coque>().noter(json!({ "panneau": true }));
            }
        }
    });
}

#[cfg(windows)]
pub fn pour_les_pages(_: &WebviewWindow) {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prend_les_fichiers_d_un_depot_sans_ce_qui_est_technique() {
        let racine = std::env::temp_dir().join(format!("pecule-depot-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&racine);
        let dossier = racine.join("Papiers");
        std::fs::create_dir_all(dossier.join("2026")).unwrap();
        std::fs::create_dir_all(dossier.join(".cache")).unwrap();
        std::fs::create_dir_all(dossier.join("node_modules")).unwrap();
        for nom in ["b.pdf", "a.pdf", ".DS_Store", "~$brouillon.txt", "Thumbs.db", "desktop.ini", "2026/bulletin.pdf", ".cache/x.pdf", "node_modules/y.pdf"] {
            std::fs::write(dossier.join(nom), b"x").unwrap();
        }
        let seul = racine.join("facture.pdf");
        std::fs::write(&seul, b"x").unwrap();

        // Un fichier, puis un dossier : le fichier, puis ceux du dossier par ordre de nom, sous-dossiers compris.
        let pris = fichiers(&[seul.clone(), dossier.clone()]);
        assert_eq!(pris, vec![seul.clone(), dossier.join("2026/bulletin.pdf"), dossier.join("a.pdf"), dossier.join("b.pdf")]);
        // Ce qui n'existe pas, un fichier technique déposé tel quel : rien.
        assert!(fichiers(&[racine.join("absent.pdf"), dossier.join(".DS_Store")]).is_empty());

        // Pas plus qu'un lot n'en prend.
        let gros = racine.join("Gros");
        std::fs::create_dir_all(&gros).unwrap();
        for n in 0..PLAFOND + 5 {
            std::fs::write(gros.join(format!("{n:04}.pdf")), b"x").unwrap();
        }
        let pris = fichiers(&[gros.clone(), seul]);
        assert_eq!(pris.len(), PLAFOND);
        assert_eq!(pris[0], gros.join("0000.pdf"));
        let _ = std::fs::remove_dir_all(&racine);
    }

    #[test]
    fn dit_a_la_page_le_chemin_de_chaque_fichier_depuis_ce_qui_a_ete_lache() {
        let chemin = |texte: &str| PathBuf::from(texte);
        let deposes = [chemin("/tmp/essai/note-seule.txt"), chemin("/tmp/essai/Papiers")];
        let fichiers = [chemin("/tmp/essai/note-seule.txt"), chemin("/tmp/essai/Papiers/2026/a.txt"), chemin("/tmp/essai/Papiers/a.txt")];
        // Un fichier lâché garde son nom ; celui d'un dossier lâché, son chemin depuis ce dossier, nommé.
        assert_eq!(chemins_dits(&deposes, &fichiers), ["note-seule.txt", "Papiers/2026/a.txt", "Papiers/a.txt"]);
        // Rien de ce qui est au-dessus de ce qui a été lâché n'est dit à la page.
        assert!(chemins_dits(&deposes, &fichiers).iter().all(|dit| !dit.contains("tmp") && !dit.starts_with('/')));
        // Deux dossiers lâchés qui s'emboîtent : le chemin part du plus profond.
        let emboites = [chemin("/tmp/essai/Papiers"), chemin("/tmp/essai/Papiers/2026")];
        assert_eq!(chemins_dits(&emboites, &[chemin("/tmp/essai/Papiers/2026/a.txt")]), ["2026/a.txt"]);
        // Un fichier qui ne vient d'aucun dossier lâché : son nom seul.
        assert_eq!(chemins_dits(&[], &[chemin("/ailleurs/b.pdf")]), ["b.pdf"]);
    }

    #[test]
    fn ne_rend_les_fichiers_qu_au_geste_demande_et_une_fois() {
        let depot = |demande: Option<Instant>| Attente { fichiers: vec![PathBuf::from("/a.pdf"), PathBuf::from("/b.pdf")], depuis: Instant::now(), demande };
        // Rien n'attend : la question de la page est celle de la personne.
        *ATTENTE.lock().unwrap() = None;
        assert_eq!(reponse(true), None);
        // Des fichiers attendent, mais le geste n'a pas été demandé à la page : sa question n'est pas la nôtre.
        *ATTENTE.lock().unwrap() = Some(depot(None));
        assert_eq!(reponse(true), None);
        // Le geste vient d'être demandé : les fichiers sont rendus, une fois.
        *ATTENTE.lock().unwrap() = Some(depot(Some(Instant::now())));
        assert_eq!(reponse(true), Some(vec![PathBuf::from("/a.pdf"), PathBuf::from("/b.pdf")]));
        assert_eq!(reponse(true), None);
        // Une page qui n'en prend qu'un reçoit le premier.
        *ATTENTE.lock().unwrap() = Some(depot(Some(Instant::now())));
        assert_eq!(reponse(false), Some(vec![PathBuf::from("/a.pdf")]));
        // Le geste a été demandé il y a trop longtemps : la page n'a pas répondu, sa question d'après n'est pas la nôtre.
        if let Some(avant) = Instant::now().checked_sub(REPONSE + Duration::from_secs(1)) {
            *ATTENTE.lock().unwrap() = Some(depot(Some(avant)));
            assert_eq!(reponse(true), None);
        }
        *ATTENTE.lock().unwrap() = None;
    }
}
