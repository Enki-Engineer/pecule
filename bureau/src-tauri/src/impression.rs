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
    ranger_puis_lancer(app, fenetre, None, false);
}

/// Pour un essai : la page de Pécule imprimée dans ce fichier, sans dialogue. L'écriture se fait après le retour.
/// `couchee` : la feuille est tournée après que l'écran s'est rangé, comme par le dialogue.
pub fn vers_fichier(app: &AppHandle, fichier: PathBuf, couchee: bool) -> Result<(), String> {
    let fenetre = crate::fenetre_sur_pecule(app).ok_or_else(|| "la fenêtre n'est pas sur une page de Pécule".to_string())?;
    ranger_puis_lancer(app, fenetre, Some(fichier), couchee);
    Ok(())
}

/// Pour un essai, sous Windows, sur une machine à lui : le vrai dialogue d'impression de la page de Pécule, comme par
/// « Imprimer… » hors recette. C'est l'essai qui le referme.
#[cfg(windows)]
pub fn dialogue(app: &AppHandle) -> Result<(), String> {
    let fenetre = crate::fenetre_sur_pecule(app).ok_or_else(|| "la fenêtre n'est pas sur une page de Pécule".to_string())?;
    ranger_puis_lancer(app, fenetre, None, false);
    Ok(())
}

/// Prévient la page, lui laisse le temps de se ranger, puis lance l'impression — hors du fil de la fenêtre, que
/// rien ici ne retient.
fn ranger_puis_lancer(app: &AppHandle, fenetre: WebviewWindow, fichier: Option<PathBuf>, couchee: bool) {
    let app = app.clone();
    std::thread::spawn(move || {
        let _ = fenetre.eval(annonce(systeme::imprimable(&app)));
        std::thread::sleep(RANGEMENT);
        if let Err(raison) = systeme::lancer(&fenetre, fichier, couchee) {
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

#[cfg(not(any(target_os = "macos", windows)))]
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
