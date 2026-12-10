// Les fenêtres de dialogue de la coque. WebKit laisse à l'appli le soin d'afficher les `confirm()` et les `alert()`
// d'une page, et la bibliothèque qui tient la fenêtre ne le fait pas : sans ce module, chaque confirmation de Pécule
// (« Supprimer ce document ? ») répondrait « non » sans rien montrer. La coque s'en sert aussi pour ses propres
// questions (mise à jour).
//
// Sous Windows, WebView2 montrerait les siennes, au nom de l'adresse de la page (« 127.0.0.1:47800 indique ») : la
// coque les lui retire et pose les mêmes questions que sur Mac, dans une fenêtre de Windows aux boutons nommés.
//
// Sous Linux, WebKitGTK montrerait lui aussi les siennes, sous ses propres mots : la coque répond à sa place, par
// une fenêtre de question de GTK aux mêmes boutons nommés.
//
// En recette, personne n'est là pour fermer une fenêtre de dialogue : la question est notée, et la réponse est celle
// que la recette a réglée.
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::channel;
use std::sync::OnceLock;

use serde_json::json;
use tauri::{AppHandle, Manager, WebviewWindow};

use crate::Coque;

static APPLI: OnceLock<AppHandle> = OnceLock::new();
/// La réponse rendue aux questions pendant une recette.
pub static REPONSE_RECETTE: AtomicBool = AtomicBool::new(true);

pub fn preparer(app: &AppHandle) {
    let _ = APPLI.set(app.clone());
}

/// Pose une question dans une fenêtre du système, sur le fil principal. `annuler` absent : une simple annonce.
pub fn demander(titre: &str, message: &str, valider: &str, annuler: Option<&str>) -> bool {
    if let Some(app) = APPLI.get() {
        let coque = app.state::<Coque>();
        if coque.recette {
            let reponse = annuler.is_none() || REPONSE_RECETTE.load(Ordering::SeqCst);
            coque.noter(json!({ "dialogue": message, "titre": titre, "reponse": reponse }));
            return reponse;
        }
    }
    montrer(titre, message, valider, annuler)
}

/// La même question, posée depuis un autre fil que le principal (la mise à jour).
pub fn demander_depuis(app: &AppHandle, titre: String, message: String, valider: String, annuler: Option<String>) -> bool {
    let (envoi, reception) = channel();
    let pose = app.run_on_main_thread(move || {
        let _ = envoi.send(demander(&titre, &message, &valider, annuler.as_deref()));
    });
    pose.is_ok() && reception.recv().unwrap_or(false)
}

#[cfg(target_os = "macos")]
fn montrer(titre: &str, message: &str, valider: &str, annuler: Option<&str>) -> bool {
    use objc2::MainThreadMarker;
    use objc2_app_kit::{NSAlert, NSAlertFirstButtonReturn};
    use objc2_foundation::NSString;

    let Some(fil) = MainThreadMarker::new() else { return false };
    let alerte = NSAlert::new(fil);
    alerte.setMessageText(&NSString::from_str(titre));
    alerte.setInformativeText(&NSString::from_str(message));
    alerte.addButtonWithTitle(&NSString::from_str(valider));
    if let Some(a) = annuler {
        alerte.addButtonWithTitle(&NSString::from_str(a));
    }
    alerte.runModal() == NSAlertFirstButtonReturn
}
/// Sous Windows : une fenêtre de question du système, aux boutons nommés (« Mettre à la corbeille », « Annuler »),
/// posée sur la fenêtre de Pécule. Sa barre dit « Pécule » ; un autre titre (le site d'une banque, une version à
/// installer) passe en tête du message. Si Windows la refuse, la boîte de message de toujours, à ses boutons à lui.
#[cfg(windows)]
fn montrer(titre: &str, message: &str, valider: &str, annuler: Option<&str>) -> bool {
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::Controls::{TaskDialogIndirect, TASKDIALOGCONFIG, TASKDIALOG_BUTTON, TDF_ALLOW_DIALOG_CANCELLATION, TDF_POSITION_RELATIVE_TO_WINDOW};
    use windows::Win32::UI::WindowsAndMessaging::{MessageBoxW, IDCANCEL, IDOK, MB_ICONQUESTION, MB_OK, MB_OKCANCEL};

    let large = |texte: &str| texte.encode_utf16().chain(std::iter::once(0)).collect::<Vec<u16>>();
    let (barre, entete, corps) = (large("Pécule"), large(titre), large(message));
    let (oui, non) = (large(valider), annuler.map(large));
    let parent: HWND = APPLI.get().and_then(|app| app.get_webview_window(crate::PRINCIPALE)).and_then(|f| f.hwnd().ok()).unwrap_or_default();
    let mut boutons = vec![TASKDIALOG_BUTTON { nButtonID: IDOK.0, pszButtonText: PCWSTR(oui.as_ptr()) }];
    if let Some(non) = &non {
        boutons.push(TASKDIALOG_BUTTON { nButtonID: IDCANCEL.0, pszButtonText: PCWSTR(non.as_ptr()) });
    }
    let question = TASKDIALOGCONFIG {
        cbSize: std::mem::size_of::<TASKDIALOGCONFIG>() as u32,
        hwndParent: parent,
        // Échap et la croix ferment la fenêtre : c'est « Annuler », ou la fin d'une annonce.
        dwFlags: TDF_ALLOW_DIALOG_CANCELLATION | TDF_POSITION_RELATIVE_TO_WINDOW,
        pszWindowTitle: PCWSTR(barre.as_ptr()),
        pszMainInstruction: if titre == "Pécule" { PCWSTR::null() } else { PCWSTR(entete.as_ptr()) },
        pszContent: PCWSTR(corps.as_ptr()),
        cButtons: boutons.len() as u32,
        pButtons: boutons.as_ptr(),
        nDefaultButton: IDOK.0,
        ..Default::default()
    };
    let mut choisi = 0i32;
    if unsafe { TaskDialogIndirect(&question, Some(&mut choisi), None, None) }.is_ok() {
        return annuler.is_none() || choisi == IDOK.0;
    }
    let texte = if titre == "Pécule" { corps } else { large(&format!("{titre}\n\n{message}")) };
    let genre = if annuler.is_some() { MB_OKCANCEL | MB_ICONQUESTION } else { MB_OK };
    let rendu = unsafe { MessageBoxW((!parent.is_invalid()).then_some(parent), PCWSTR(texte.as_ptr()), PCWSTR(barre.as_ptr()), genre) };
    annuler.is_none() || rendu == IDOK
}
/// Sous Linux : une fenêtre de question de GTK, aux boutons nommés, posée sur la fenêtre de Pécule qui est devant.
/// Sa barre dit « Pécule » ; un autre titre (le site d'une banque, une version à installer) passe en tête du message.
/// « Annuler » à gauche, ce qui valide à droite et par « Entrée » : l'ordre de GTK. Échap et la croix renoncent.
#[cfg(target_os = "linux")]
fn montrer(titre: &str, message: &str, valider: &str, annuler: Option<&str>) -> bool {
    use gtk::prelude::*;

    // « Devant » : la dernière fenêtre que le bureau a mise devant (`linux::devant`), si elle est encore montrée —
    // ce que GTK dit d'une fenêtre active ne désigne pas toujours une fenêtre, ni une seule.
    let parent = APPLI.get().and_then(|app| {
        let devant = crate::linux::devant().and_then(|label| app.get_webview_window(&label)).filter(|f| f.is_visible().unwrap_or(false));
        devant.or_else(|| app.get_webview_window(crate::PRINCIPALE)).and_then(|f| f.gtk_window().ok())
    });
    let genre = if annuler.is_some() { gtk::MessageType::Question } else { gtk::MessageType::Info };
    let (entete, corps) = if titre == "Pécule" { (message, None) } else { (titre, Some(message)) };
    let question = gtk::MessageDialog::new(parent.as_ref(), gtk::DialogFlags::MODAL | gtk::DialogFlags::DESTROY_WITH_PARENT, genre, gtk::ButtonsType::None, entete);
    question.set_secondary_text(corps);
    question.set_title("Pécule");
    if let Some(annuler) = annuler {
        question.add_button(annuler, gtk::ResponseType::Cancel);
    }
    question.add_button(valider, gtk::ResponseType::Ok);
    question.set_default_response(gtk::ResponseType::Ok);
    let rendu = question.run();
    // Une fenêtre de GTK vit tant qu'on ne la détruit pas : la cacher la laisserait là.
    unsafe { question.destroy() };
    annuler.is_none() || rendu == gtk::ResponseType::Ok
}

/// De qui vient la question d'une page : « Pécule », ou le site que la fenêtre affiche (la banque).
fn titre_pour(hote: &str) -> String {
    let chez_nous = APPLI.get().and_then(|app| app.state::<Coque>().origine()).and_then(|o| o.host_str().map(str::to_string)).is_some_and(|o| o == hote);
    if chez_nous || hote.is_empty() {
        "Pécule".to_string()
    } else {
        hote.to_string()
    }
}

/// Les deux boutons d'une question de page : « OK », « Annuler ».
fn mots() -> (String, String) {
    let annuler = APPLI.get().map(|app| app.state::<Coque>().texte("cancel")).unwrap_or_else(|| "Annuler".to_string());
    ("OK".to_string(), annuler)
}

/// Donne aux pages de cette fenêtre leurs `confirm()` et leurs `alert()`.
#[cfg(target_os = "macos")]
pub fn pour_les_pages(fenetre: &WebviewWindow) {
    use objc2::ffi::{class_addMethod, object_getClass};
    use objc2::runtime::{AnyObject, Bool, Imp, Sel};
    use objc2::sel;
    use objc2_foundation::NSString;
    use objc2_web_kit::WKWebView;

    fn titre_de(vue: &WKWebView) -> String {
        titre_pour(&unsafe { vue.URL() }.and_then(|u| u.host()).map(|h| h.to_string()).unwrap_or_default())
    }
    unsafe extern "C-unwind" fn alerte(_moi: &AnyObject, _sel: Sel, vue: &WKWebView, message: &NSString, _cadre: &AnyObject, fin: &block2::Block<dyn Fn()>) {
        demander(&titre_de(vue), &message.to_string(), &mots().0, None);
        fin.call(());
    }
    unsafe extern "C-unwind" fn confirmation(_moi: &AnyObject, _sel: Sel, vue: &WKWebView, message: &NSString, _cadre: &AnyObject, fin: &block2::Block<dyn Fn(Bool)>) {
        let (valider, annuler) = mots();
        let oui = demander(&titre_de(vue), &message.to_string(), &valider, Some(&annuler));
        fin.call((Bool::new(oui),));
    }

    let _ = fenetre.with_webview(|webview| unsafe {
        let vue: &WKWebView = &*webview.inner().cast();
        let Some(delegue) = vue.UIDelegate() else { return };
        // Le délégué de la fenêtre appartient à la bibliothèque : on ajoute à sa classe les deux réponses qui lui manquent.
        let classe = object_getClass((&*delegue as *const _ as *const AnyObject).cast()).cast_mut();
        let types = c"v@:@@@@?".as_ptr();
        class_addMethod(classe.cast(), sel!(webView:runJavaScriptAlertPanelWithMessage:initiatedByFrame:completionHandler:), std::mem::transmute::<unsafe extern "C-unwind" fn(&AnyObject, Sel, &WKWebView, &NSString, &AnyObject, &block2::Block<dyn Fn()>), Imp>(alerte), types);
        class_addMethod(classe.cast(), sel!(webView:runJavaScriptConfirmPanelWithMessage:initiatedByFrame:completionHandler:), std::mem::transmute::<unsafe extern "C-unwind" fn(&AnyObject, Sel, &WKWebView, &NSString, &AnyObject, &block2::Block<dyn Fn(Bool)>), Imp>(confirmation), types);
        // WebKit retient ce que sait faire un délégué au moment où on le lui donne : on le lui redonne.
        vue.setUIDelegate(None);
        vue.setUIDelegate(Some(&delegue));
    });
}
/// Sous Windows : WebView2 annonce chaque `alert()` et chaque `confirm()` d'une page, et attend qu'on lui réponde.
#[cfg(windows)]
pub fn pour_les_pages(fenetre: &WebviewWindow) {
    use webview2_com::Microsoft::Web::WebView2::Win32::{ICoreWebView2Deferral, ICoreWebView2ScriptDialogOpeningEventArgs, COREWEBVIEW2_SCRIPT_DIALOG_KIND, COREWEBVIEW2_SCRIPT_DIALOG_KIND_ALERT, COREWEBVIEW2_SCRIPT_DIALOG_KIND_BEFOREUNLOAD, COREWEBVIEW2_SCRIPT_DIALOG_KIND_CONFIRM};
    use webview2_com::{take_pwstr, ScriptDialogOpeningEventHandler};
    use windows::core::PWSTR;

    /// Ce qui appartient au fil de la fenêtre, porté d'un tour de sa boucle au suivant : rien n'en est lu ailleurs.
    struct DuFilPrincipal(ICoreWebView2ScriptDialogOpeningEventArgs, ICoreWebView2Deferral);
    unsafe impl Send for DuFilPrincipal {}

    fn repondre(question: ICoreWebView2ScriptDialogOpeningEventArgs) -> windows::core::Result<()> {
        let mut genre = COREWEBVIEW2_SCRIPT_DIALOG_KIND::default();
        unsafe { question.Kind(&mut genre) }?;
        // Quitter une page ne se confirme pas, comme sur Mac.
        if genre == COREWEBVIEW2_SCRIPT_DIALOG_KIND_BEFOREUNLOAD {
            return unsafe { question.Accept() };
        }
        // `prompt()` n'a pas de fenêtre, sur Mac non plus : sans réponse, la page reçoit « rien ».
        let confirmation = genre == COREWEBVIEW2_SCRIPT_DIALOG_KIND_CONFIRM;
        if !confirmation && genre != COREWEBVIEW2_SCRIPT_DIALOG_KIND_ALERT {
            return Ok(());
        }
        let (mut message, mut adresse) = (PWSTR::null(), PWSTR::null());
        unsafe { question.Message(&mut message) }?;
        let message = take_pwstr(message);
        let hote = if unsafe { question.Uri(&mut adresse) }.is_ok() { tauri::Url::parse(&take_pwstr(adresse)).ok().and_then(|u| u.host_str().map(str::to_string)).unwrap_or_default() } else { String::new() };
        let Some(app) = APPLI.get() else { return Ok(()) };
        // La page attend sa réponse. Elle la reçoit au tour suivant de la boucle de la fenêtre, hors de cet appel :
        // WebView2 ne veut pas d'une fenêtre ouverte depuis l'intérieur de son événement.
        let porte = DuFilPrincipal(question.clone(), unsafe { question.GetDeferral() }?);
        let app = app.clone();
        std::thread::spawn(move || {
            let porte = porte;
            let _ = app.run_on_main_thread(move || {
                // D'une pièce : pris champ par champ, ce que la fermeture emporterait ne passerait pas d'un fil à l'autre.
                let porte = porte;
                let DuFilPrincipal(question, report) = porte;
                let (valider, annuler) = mots();
                let oui = demander(&titre_pour(&hote), &message, &valider, confirmation.then_some(annuler.as_str()));
                unsafe {
                    if confirmation && oui {
                        let _ = question.Accept();
                    }
                    let _ = report.Complete();
                }
            });
        });
        Ok(())
    }

    let _ = fenetre.with_webview(|webview| {
        let Ok(vue) = (unsafe { webview.controller().CoreWebView2() }) else { return };
        let Ok(reglages) = (unsafe { vue.Settings() }) else { return };
        // Sans cela, WebView2 poserait ses propres fenêtres, et n'annoncerait rien.
        if unsafe { reglages.SetAreDefaultScriptDialogsEnabled(false) }.is_err() {
            return;
        }
        let ecoute = ScriptDialogOpeningEventHandler::create(Box::new(|_, question| question.map_or(Ok(()), repondre)));
        let mut jeton = 0i64;
        let _ = unsafe { vue.add_ScriptDialogOpening(&ecoute, &mut jeton) };
    });
}
/// Sous Linux : WebKitGTK annonce chaque question d'une page avant de montrer la sienne, et tient pour faite celle
/// à laquelle on a répondu. La réponse est donnée dans l'appel même, comme il le fait lui-même.
#[cfg(target_os = "linux")]
pub fn pour_les_pages(fenetre: &WebviewWindow) {
    use webkit2gtk::{ScriptDialogType, WebViewExt};

    let _ = fenetre.with_webview(|webview| {
        webview.inner().connect_script_dialog(|vue, question| {
            let hote = vue.uri().and_then(|adresse| tauri::Url::parse(&adresse).ok()).and_then(|u| u.host_str().map(str::to_string)).unwrap_or_default();
            let message = question.message().map(|m| m.to_string()).unwrap_or_default();
            let (valider, annuler) = mots();
            match question.dialog_type() {
                ScriptDialogType::Alert => {
                    demander(&titre_pour(&hote), &message, &valider, None);
                }
                ScriptDialogType::Confirm => question.confirm_set_confirmed(demander(&titre_pour(&hote), &message, &valider, Some(&annuler))),
                // Quitter une page ne se confirme pas, comme sur Mac.
                ScriptDialogType::BeforeUnloadConfirm => question.confirm_set_confirmed(true),
                // `prompt()` n'a pas de fenêtre, sur Mac non plus : sans réponse, la page reçoit « rien ».
                _ => {}
            }
            true
        });
    });
}

#[cfg(all(test, target_os = "linux"))]
mod tests {
    use gtk::prelude::*;

    /// Pour regarder une question de la coque telle que GTK la montre, et contrôler ce que rend chaque bouton :
    /// `cargo test regarder_une_question -- --ignored`, sous un écran (un vrai, ou un écran virtuel). Chaque question
    /// reste une seconde à l'écran, puis reçoit sa réponse comme d'un bouton ; `PECULE_QUESTION` nomme une commande
    /// jouée pendant que la question est là (une image de l'écran, par exemple), avec son rang en argument.
    #[test]
    #[ignore = "ouvre de vraies fenêtres : demande un écran"]
    fn regarder_une_question() {
        gtk::init().expect("aucun écran où ouvrir une fenêtre");
        let questions = [
            ("Pécule", "Supprimer ce document ?", Some("Annuler"), gtk::ResponseType::Ok, true),
            ("Pécule", "Supprimer ce document ?", Some("Annuler"), gtk::ResponseType::Cancel, false),
            // Fermée par sa croix ou par « Échap » : c'est renoncer.
            ("banque.exemple", "Quitter cette page ?", Some("Annuler"), gtk::ResponseType::DeleteEvent, false),
            // Une annonce n'a qu'un bouton : la fermer, c'est l'avoir lue.
            ("Pécule 9.9.9 est disponible", "Tu as la version 1.0.0.", None, gtk::ResponseType::DeleteEvent, true),
        ];
        for (rang, (titre, message, annuler, reponse, attendu)) in questions.into_iter().enumerate() {
            gtk::glib::timeout_add_local_once(std::time::Duration::from_secs(1), move || {
                if let Some(commande) = std::env::var_os("PECULE_QUESTION") {
                    let _ = std::process::Command::new(commande).arg(rang.to_string()).status();
                }
                for fenetre in gtk::Window::list_toplevels() {
                    if let Ok(question) = fenetre.downcast::<gtk::Dialog>() {
                        question.response(reponse);
                    }
                }
            });
            assert_eq!(super::montrer(titre, message, "OK", annuler), attendu, "question {rang}");
        }
    }
}
