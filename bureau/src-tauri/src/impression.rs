//! « Imprimer… » : l'écran de Pécule que la fenêtre montre, sur papier ou en PDF. C'est la fenêtre qui imprime — la
//! page n'a rien à demander —, par l'opération d'impression de sa vue web. Un instant avant, elle prévient la page
//! (`annonce`) : l'écran prend l'allure du papier — sans le menu, la barre du haut ni l'assistant, en clair, à la
//! largeur de la feuille (src/client/print.ts, src/styles/impression.css) —, et ce qui s'y mesure se range ; c'est
//! cet écran-là que l'impression lit. La page retrouve son allure quand l'impression est finie (`afterprint`).
//!
//! En recette, le dialogue d'impression ne s'ouvre pas — personne n'est là pour le fermer : la demande est notée.
//! Un essai fait écrire l'impression dans un fichier (`{ "imprimer": "/chemin.pdf" }`) par la même opération, sans
//! dialogue : c'est ce que la personne obtient par « Enregistrer au format PDF ». `couchee` y tourne la feuille une fois
//! l'écran rangé — ce que fait qui choisit le sens couché dans le dialogue, que la page n'apprend pas.
//!
//! Sous Windows, le dialogue est celui de WebView2 — son aperçu, le choix de l'imprimante, « Enregistrer au format
//! PDF » —, que la page ouvre elle-même une fois rangée ; la feuille ne s'y apprend qu'une fois le dialogue ouvert :
//! la page prend celle d'une feuille A4 debout. Un essai écrit le fichier par WebView2 (`PrintToPdf`), sur cette
//! feuille-là ; sur une machine à lui, il peut aussi ouvrir le vrai dialogue (`dialogue`), qu'il referme.
//!
//! Sous Linux, le dialogue est celui de GTK, que WebKitGTK ouvre pour sa page (`PrintOperation`) — et l'impression
//! n'y commence qu'une fois le dialogue validé : la page, prévenue avant, renoncerait d'elle-même à l'allure du
//! papier pendant qu'on choisit son imprimante. La coque la lui redit tant que le dialogue est ouvert, et lui rend
//! son allure si on y renonce. Un essai écrit le fichier par l'imprimante « fichier » de GTK, sans dialogue ; sur
//! une machine à lui, il ouvre aussi le vrai dialogue (`dialogue`), que la coque referme elle-même — validé ou non.

use std::path::PathBuf;
use std::time::Duration;

use serde_json::json;
use tauri::{AppHandle, Manager, WebviewWindow};

use crate::Coque;

/// Le temps laissé à la page pour se ranger à la largeur de la feuille avant que l'impression la lise.
const RANGEMENT: Duration = Duration::from_millis(350);

/// Ce que la fenêtre fait jouer à la page avant de l'imprimer : un évènement (`PRINT_EVENT`, src/lib/print.ts) qui
/// porte la largeur et la hauteur imprimables de la feuille, en points — rien quand le système ne les dit pas.
pub fn annonce(imprimable: Option<(f64, f64)>) -> String {
    let lisible = |cote: f64| cote.is_finite() && cote > 0.0;
    let feuille = imprimable.filter(|(l, h)| lisible(*l) && lisible(*h)).map_or(json!(null), |(l, h)| json!([l.round() as i64, h.round() as i64]));
    format!("window.dispatchEvent(new CustomEvent('pecule-impression',{{detail:{feuille}}}))")
}

/// Ce qui rend à la page son allure d'écran quand l'impression n'a pas pu partir : ce que le navigateur lui dit de
/// lui-même à la fin d'une impression.
const RENONCE: &str = "window.dispatchEvent(new Event('afterprint'))";

/// « Imprimer… » du menu : le dialogue d'impression du système, pour la page de Pécule que la fenêtre montre. Hors
/// d'une page de Pécule, rien — l'élément y est grisé.
pub fn imprimer(app: &AppHandle) {
    let Some(fenetre) = crate::fenetre_sur_pecule(app) else { return };
    let coque = app.state::<Coque>();
    coque.noter(json!({ "imprimer": fenetre.url().map(|u| u.path().to_string()).unwrap_or_default() }));
    if coque.recette {
        return;
    }
    let _ = fenetre.unminimize();
    let _ = fenetre.show();
    let _ = fenetre.set_focus();
    ranger_puis(app, fenetre, |fenetre| systeme::lancer(fenetre, None, false));
}

/// Pour un essai : la page de Pécule imprimée dans ce fichier, sans dialogue. L'écriture se fait après le retour.
/// `couchee` : la feuille est tournée après que l'écran s'est rangé, comme par le dialogue.
pub fn vers_fichier(app: &AppHandle, fichier: PathBuf, couchee: bool) -> Result<(), String> {
    let fenetre = crate::fenetre_sur_pecule(app).ok_or_else(|| "la fenêtre n'est pas sur une page de Pécule".to_string())?;
    ranger_puis(app, fenetre, move |fenetre| systeme::lancer(fenetre, Some(fichier), couchee));
    Ok(())
}

/// Pour un essai, sous Windows, sur une machine à lui : le vrai dialogue d'impression de la page de Pécule, comme par
/// « Imprimer… » hors recette. C'est l'essai qui le referme.
#[cfg(windows)]
pub fn dialogue(app: &AppHandle) -> Result<(), String> {
    let fenetre = crate::fenetre_sur_pecule(app).ok_or_else(|| "la fenêtre n'est pas sur une page de Pécule".to_string())?;
    ranger_puis(app, fenetre, |fenetre| systeme::lancer(fenetre, None, false));
    Ok(())
}

/// Pour un essai, sous Linux, sur une machine à lui : le vrai dialogue d'impression de la page de Pécule, comme par
/// « Imprimer… » hors recette. Tant qu'il est ouvert, la coque ne répond à rien : c'est elle qui le referme, après
/// `apres` — validé comme par son bouton « Imprimer », l'imprimante « fichier » choisie d'avance vers `fichier`, ou
/// abandonné comme par « Annuler » s'il n'y a pas de fichier.
#[cfg(target_os = "linux")]
pub fn dialogue(app: &AppHandle, fichier: Option<PathBuf>, apres: Duration) -> Result<(), String> {
    let fenetre = crate::fenetre_sur_pecule(app).ok_or_else(|| "la fenêtre n'est pas sur une page de Pécule".to_string())?;
    ranger_puis(app, fenetre, move |fenetre| systeme::jouer_le_dialogue(fenetre, fichier, apres));
    Ok(())
}

/// Prévient la page, lui laisse le temps de se ranger, puis lance l'impression (`lance`) — hors du fil de la
/// fenêtre, que rien ici ne retient.
fn ranger_puis(app: &AppHandle, fenetre: WebviewWindow, lance: impl FnOnce(&WebviewWindow) -> Result<(), String> + Send + 'static) {
    let app = app.clone();
    std::thread::spawn(move || {
        let _ = fenetre.eval(annonce(systeme::imprimable(&app)));
        std::thread::sleep(RANGEMENT);
        if let Err(raison) = lance(&fenetre) {
            app.state::<Coque>().noter(json!({ "imprimer-refuse": raison }));
            let _ = fenetre.eval(RENONCE);
        }
    });
}

#[cfg(target_os = "macos")]
mod systeme {
    use std::path::PathBuf;
    use std::sync::mpsc::channel;
    use std::time::Duration;

    use objc2::msg_send;
    use objc2::rc::Retained;
    use objc2::runtime::AnyObject;
    use objc2_app_kit::{NSPaperOrientation, NSPrintInfo, NSPrintJobSavingURL, NSPrintSaveJob};
    use objc2_foundation::{NSCopying, NSString, NSURL};
    use objc2_web_kit::WKWebView;
    use tauri::{AppHandle, WebviewWindow};

    /// Les marges de la feuille, en points : un centimètre et demi, de quoi relier ou perforer.
    const MARGE: f64 = 42.0;

    /// Ce que la feuille que le système propose (son format et son sens du moment) laisse à l'impression, en
    /// points : large, haut. Lu sur le fil de l'appli.
    pub fn imprimable(app: &AppHandle) -> Option<(f64, f64)> {
        let (envoi, reception) = channel::<(f64, f64)>();
        app.run_on_main_thread(move || {
            #[allow(unused_unsafe)]
            let feuille = unsafe { NSPrintInfo::sharedPrintInfo().paperSize() };
            let _ = envoi.send((feuille.width - 2.0 * MARGE, feuille.height - 2.0 * MARGE));
        })
        .ok()?;
        reception.recv_timeout(Duration::from_secs(5)).ok()
    }

    pub fn lancer(fenetre: &WebviewWindow, fichier: Option<PathBuf>, couchee: bool) -> Result<(), String> {
        let (envoi, reception) = channel::<Result<(), String>>();
        fenetre
            .with_webview(move |webview| {
                let fait = unsafe {
                    let vue: &WKWebView = &*webview.inner().cast();
                    // Les réglages d'impression de l'appli, recopiés : rien de ce qui est choisi ici ne reste pour la
                    // prochaine impression — surtout pas l'écriture dans un fichier.
                    let reglages: Retained<NSPrintInfo> = NSPrintInfo::sharedPrintInfo().copy();
                    reglages.setTopMargin(MARGE);
                    reglages.setBottomMargin(MARGE);
                    reglages.setLeftMargin(MARGE);
                    reglages.setRightMargin(MARGE);
                    // La page commence en haut de la feuille, pas au milieu.
                    reglages.setVerticallyCentered(false);
                    if couchee {
                        reglages.setOrientation(NSPaperOrientation::Landscape);
                    }
                    if let Some(fichier) = &fichier {
                        reglages.setJobDisposition(NSPrintSaveJob);
                        let adresse = NSURL::fileURLWithPath(&NSString::from_str(&fichier.to_string_lossy()));
                        let dictionnaire: Retained<AnyObject> = msg_send![&*reglages, dictionary];
                        let _: () = msg_send![&*dictionnaire, setObject: &*adresse, forKey: NSPrintJobSavingURL];
                    }
                    let operation = vue.printOperationWithPrintInfo(&reglages);
                    // La vue de l'opération naît sans taille, et WebKit n'imprime alors rien : elle prend celle de la page.
                    if let Some(feuille) = operation.view() {
                        feuille.setFrame(vue.bounds());
                    }
                    // La page vit dans un autre processus : l'opération ne se joue qu'attachée à la fenêtre, sans
                    // retenir le fil de l'appli.
                    operation.setCanSpawnSeparateThread(true);
                    if fichier.is_some() {
                        operation.setShowsPrintPanel(false);
                        operation.setShowsProgressPanel(false);
                    }
                    match vue.window() {
                        Some(fenetre) => {
                            operation.runOperationModalForWindow_delegate_didRunSelector_contextInfo(&fenetre, None, None, std::ptr::null_mut());
                            Ok(())
                        }
                        None => Err("la page n'a pas de fenêtre".to_string()),
                    }
                };
                let _ = envoi.send(fait);
            })
            .map_err(|e| e.to_string())?;
        reception.recv_timeout(Duration::from_secs(15)).map_err(|_| "la fenêtre n'a pas répondu".to_string())?
    }
}

#[cfg(windows)]
mod systeme {
    use std::path::PathBuf;
    use std::sync::mpsc::channel;
    use std::time::Duration;

    use serde_json::json;
    use tauri::{AppHandle, Manager, WebviewWindow};
    use webview2_com::Microsoft::Web::WebView2::Win32::{ICoreWebView2Environment6, ICoreWebView2_7, COREWEBVIEW2_PRINT_ORIENTATION_LANDSCAPE};
    use webview2_com::PrintToPdfCompletedHandler;
    use windows::core::{Interface, HSTRING};

    use crate::Coque;

    /// Une feuille A4, en pouces — ce que WebView2 attend : large, haute.
    const FEUILLE: (f64, f64) = (8.27, 11.69);
    /// Les marges de l'appli de bureau, un centimètre et demi (42 points), en pouces.
    const MARGE: f64 = 42.0 / 72.0;

    /// La fenêtre de Windows n'apprend la feuille que dans son dialogue d'impression, une fois ouvert : la page
    /// prend celle d'une feuille A4 debout.
    pub fn imprimable(_: &AppHandle) -> Option<(f64, f64)> {
        None
    }

    /// Le dialogue d'impression de WebView2, que la page ouvre elle-même ; ou, pour un essai, la page écrite dans un
    /// fichier par WebView2, sans dialogue, sur une feuille A4 aux marges de l'appli. L'écriture se fait après le
    /// retour : sa fin est notée (« imprime »).
    pub fn lancer(fenetre: &WebviewWindow, fichier: Option<PathBuf>, couchee: bool) -> Result<(), String> {
        let Some(fichier) = fichier else { return fenetre.print().map_err(|e| e.to_string()) };
        let app = fenetre.app_handle().clone();
        let (envoi, reception) = channel::<Result<(), String>>();
        fenetre
            .with_webview(move |webview| {
                let lance = || -> windows::core::Result<()> {
                    unsafe {
                        let vue: ICoreWebView2_7 = webview.controller().CoreWebView2()?.cast()?;
                        let reglages = webview.environment().cast::<ICoreWebView2Environment6>()?.CreatePrintSettings()?;
                        reglages.SetPageWidth(FEUILLE.0)?;
                        reglages.SetPageHeight(FEUILLE.1)?;
                        reglages.SetMarginTop(MARGE)?;
                        reglages.SetMarginBottom(MARGE)?;
                        reglages.SetMarginLeft(MARGE)?;
                        reglages.SetMarginRight(MARGE)?;
                        // Les aplats s'impriment, comme la feuille de style le demande ; ni titre ni adresse en marge.
                        reglages.SetShouldPrintBackgrounds(true)?;
                        reglages.SetShouldPrintHeaderAndFooter(false)?;
                        if couchee {
                            reglages.SetOrientation(COREWEBVIEW2_PRINT_ORIENTATION_LANDSCAPE)?;
                        }
                        let fin = PrintToPdfCompletedHandler::create(Box::new(move |fait, ecrit| {
                            app.state::<Coque>().noter(json!({ "imprime": fait.is_ok() && ecrit }));
                            Ok(())
                        }));
                        vue.PrintToPdf(&HSTRING::from(fichier.as_os_str()), &reglages, &fin)
                    }
                };
                let _ = envoi.send(lance().map_err(|e| e.to_string()));
            })
            .map_err(|e| e.to_string())?;
        reception.recv_timeout(Duration::from_secs(15)).map_err(|_| "la fenêtre n'a pas répondu".to_string())?
    }
}

#[cfg(target_os = "linux")]
mod systeme {
    use std::cell::{Cell, RefCell};
    use std::path::PathBuf;
    use std::rc::Rc;
    use std::sync::mpsc::channel;
    use std::time::Duration;

    use gtk::glib;
    use gtk::prelude::*;
    use serde_json::json;
    use tauri::{AppHandle, Manager, WebviewWindow};
    use webkit2gtk::{PrintOperation, PrintOperationExt, PrintOperationResponse, WebView, WebViewExt};

    use crate::Coque;

    /// Les marges de la feuille, en points : un centimètre et demi, de quoi relier ou perforer.
    const MARGE: f64 = 42.0;
    /// Tant que le dialogue est ouvert, la page est prévenue de nouveau à ce rythme : sans nouvelle de l'impression
    /// qu'on lui annonce, elle rend d'elle-même l'allure du papier (`GIVE_UP_MS`, src/client/print.ts).
    const RAPPEL: Duration = Duration::from_secs(3);

    thread_local! {
        /// L'impression en cours, tenue jusqu'à ce que WebKitGTK la dise finie. Sur le fil de la fenêtre.
        static EN_COURS: RefCell<Option<PrintOperation>> = const { RefCell::new(None) };
    }

    /// La feuille que le système propose — son format d'après le pays de la session, A4 ou Letter —, aux marges de
    /// l'appli. Sur le fil de la fenêtre.
    fn feuille(couchee: bool) -> gtk::PageSetup {
        let mise = gtk::PageSetup::new();
        mise.set_paper_size(&gtk::PaperSize::new(None));
        mise.set_top_margin(MARGE, gtk::Unit::Points);
        mise.set_bottom_margin(MARGE, gtk::Unit::Points);
        mise.set_left_margin(MARGE, gtk::Unit::Points);
        mise.set_right_margin(MARGE, gtk::Unit::Points);
        if couchee {
            mise.set_orientation(gtk::PageOrientation::Landscape);
        }
        mise
    }

    /// Ce que cette feuille, debout, laisse à l'impression, en points : large, haut. Lu sur le fil de la fenêtre.
    pub fn imprimable(app: &AppHandle) -> Option<(f64, f64)> {
        let (envoi, reception) = channel::<(f64, f64)>();
        app.run_on_main_thread(move || {
            let mise = feuille(false);
            let _ = envoi.send((mise.page_width(gtk::Unit::Points), mise.page_height(gtk::Unit::Points)));
        })
        .ok()?;
        reception.recv_timeout(Duration::from_secs(5)).ok()
    }

    /// Joue un script dans la page, depuis le fil de la fenêtre et sans passer par la bibliothèque : ses demandes
    /// attendent derrière le dialogue tant qu'il est ouvert.
    fn dire(vue: &WebView, script: &str) {
        vue.evaluate_javascript(script, None, None, None::<&gtk::gio::Cancellable>, |_| {});
    }

    /// Comment une impression part.
    enum Depart {
        /// Sans dialogue, dans ce fichier.
        Fichier(PathBuf),
        /// Par le dialogue d'impression.
        Dialogue,
        /// Par le dialogue, pour un essai : la coque le referme après ce délai — validé, vers ce fichier, ou abandonné.
        DialogueJoue(Option<PathBuf>, Duration),
    }

    /// Le dialogue d'impression de GTK pour la page — ou, pour un essai, la page écrite dans un fichier par
    /// l'imprimante « fichier » de GTK, sans dialogue.
    pub fn lancer(fenetre: &WebviewWindow, fichier: Option<PathBuf>, couchee: bool) -> Result<(), String> {
        partir(fenetre, fichier.map_or(Depart::Dialogue, Depart::Fichier), couchee)
    }

    /// Pour un essai : le vrai dialogue, que la coque referme elle-même (`super::dialogue`).
    pub fn jouer_le_dialogue(fenetre: &WebviewWindow, fichier: Option<PathBuf>, apres: Duration) -> Result<(), String> {
        partir(fenetre, Depart::DialogueJoue(fichier, apres), false)
    }

    /// L'imprimante « fichier » de GTK, vers ce fichier, en PDF. Elle porte un nom traduit : celui que GTK lui donne
    /// dans la langue de la session.
    fn vers(reglages: &gtk::PrintSettings, fichier: &std::path::Path) -> Result<(), String> {
        let adresse = glib::filename_to_uri(fichier, None).map_err(|raison| raison.message().to_string())?;
        reglages.set_printer(&glib::dgettext(Some("gtk30"), "Print to File"));
        reglages.set(gtk::PRINT_SETTINGS_OUTPUT_URI.as_str(), Some(adresse.as_str()));
        reglages.set(gtk::PRINT_SETTINGS_OUTPUT_FILE_FORMAT.as_str(), Some("pdf"));
        Ok(())
    }

    /// L'impression se fait après le retour : sa fin est notée (« imprime »), un refus aussi (« imprimer-refuse »).
    fn partir(fenetre: &WebviewWindow, depart: Depart, couchee: bool) -> Result<(), String> {
        let app = fenetre.app_handle().clone();
        let (envoi, reception) = channel::<Result<(), String>>();
        fenetre
            .with_webview(move |webview| {
                let vue = webview.inner();
                let operation = PrintOperation::new(&vue);
                operation.set_page_setup(&feuille(couchee));
                let reglages = gtk::PrintSettings::new();
                // WebKitGTK dit un échec, puis la fin : la fin ne se note bonne que sans échec.
                let echec = Rc::new(Cell::new(false));
                operation.connect_failed({
                    let (app, vue, echec) = (app.clone(), vue.clone(), echec.clone());
                    move |_, raison| {
                        echec.set(true);
                        app.state::<Coque>().noter(json!({ "imprimer-refuse": raison.message() }));
                        dire(&vue, super::RENONCE);
                    }
                });
                operation.connect_finished({
                    let app = app.clone();
                    move |_| {
                        app.state::<Coque>().noter(json!({ "imprime": !echec.get() }));
                        EN_COURS.with(|tenue| tenue.borrow_mut().take());
                    }
                });
                let fait = match depart {
                    Depart::Fichier(fichier) => vers(&reglages, &fichier).map(|()| {
                        operation.set_print_settings(&reglages);
                        EN_COURS.with(|tenue| tenue.replace(Some(operation.clone())));
                        operation.print();
                    }),
                    // Le dialogue retient le fil tant qu'il est ouvert : il s'ouvre d'un tour à lui, une fois
                    // celui-ci rendu.
                    Depart::Dialogue => {
                        operation.set_print_settings(&reglages);
                        glib::idle_add_local_once(move || dialogue(&operation, &vue, None));
                        Ok(())
                    }
                    Depart::DialogueJoue(fichier, apres) => fichier.as_deref().map_or(Ok(()), |fichier| vers(&reglages, fichier)).map(|()| {
                        operation.set_print_settings(&reglages);
                        let joue = Some((fichier.is_some(), apres));
                        glib::idle_add_local_once(move || dialogue(&operation, &vue, joue));
                    }),
                };
                let _ = envoi.send(fait);
            })
            .map_err(|e| e.to_string())?;
        reception.recv_timeout(Duration::from_secs(15)).map_err(|_| "la fenêtre n'a pas répondu".to_string())?
    }

    /// Le dialogue d'impression, au-dessus de la fenêtre de la page. L'impression commence quand il est validé ;
    /// d'ici là, la page garde l'allure du papier parce qu'on la lui redit, et la rend si on renonce. `joue`, pour
    /// un essai : après ce délai, le dialogue reçoit sa réponse comme d'un bouton — « Imprimer », ou « Annuler ».
    fn dialogue(operation: &PrintOperation, vue: &WebView, joue: Option<(bool, Duration)>) {
        let mise = feuille(false);
        let annonce = super::annonce(Some((mise.page_width(gtk::Unit::Points), mise.page_height(gtk::Unit::Points))));
        let rappel = glib::timeout_add_local(RAPPEL, {
            let vue = vue.clone();
            move || {
                dire(&vue, &annonce);
                glib::ControlFlow::Continue
            }
        });
        if let Some((valide, apres)) = joue {
            glib::timeout_add_local_once(apres, move || {
                let reponse = if valide { gtk::ResponseType::Ok } else { gtk::ResponseType::Cancel };
                for fenetre in gtk::Window::list_toplevels() {
                    if let Some(ouvert) = fenetre.downcast::<gtk::Dialog>().ok().filter(|d| d.type_().name() == "GtkPrintUnixDialog") {
                        ouvert.response(reponse);
                    }
                }
            });
        }
        let parent = vue.toplevel().and_then(|haut| haut.downcast::<gtk::Window>().ok());
        EN_COURS.with(|tenue| tenue.replace(Some(operation.clone())));
        let reponse = operation.run_dialog(parent.as_ref());
        rappel.remove();
        if reponse == PrintOperationResponse::Cancel {
            EN_COURS.with(|tenue| tenue.borrow_mut().take());
            dire(vue, super::RENONCE);
        }
    }
}

#[cfg(not(any(target_os = "macos", windows, target_os = "linux")))]
mod systeme {
    use std::path::PathBuf;

    use tauri::{AppHandle, WebviewWindow};

    /// Ailleurs, la fenêtre ne sait rien de la feuille : la page prend celle d'une feuille A4 debout.
    pub fn imprimable(_: &AppHandle) -> Option<(f64, f64)> {
        None
    }

    /// Elle n'a qu'un geste : ouvrir le dialogue d'impression de sa page.
    pub fn lancer(fenetre: &WebviewWindow, fichier: Option<PathBuf>, _: bool) -> Result<(), String> {
        if fichier.is_some() {
            return Err("sur Mac et sous Windows seulement".to_string());
        }
        fenetre.print().map_err(|e| e.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn previent_la_page_de_la_feuille_et_de_rien_d_autre() {
        // Une feuille A4 debout et ses marges : 511 points sur 758.
        assert_eq!(annonce(Some((511.28, 757.89))), "window.dispatchEvent(new CustomEvent('pecule-impression',{detail:[511,758]}))");
        // Le système ne la dit pas, ou dit n'importe quoi : la page choisira sa feuille.
        for illisible in [None, Some((0.0, 758.0)), Some((511.0, -84.0)), Some((f64::NAN, 758.0)), Some((511.0, f64::INFINITY))] {
            assert_eq!(annonce(illisible), "window.dispatchEvent(new CustomEvent('pecule-impression',{detail:null}))");
        }
    }
}
