// Les fenêtres de dialogue de la coque. WebKit laisse à l'appli le soin d'afficher les `confirm()` et les `alert()`
// d'une page, et la bibliothèque qui tient la fenêtre ne le fait pas : sans ce module, chaque confirmation de Pécule
// (« Supprimer ce document ? ») répondrait « non » sans rien montrer. La coque s'en sert aussi pour ses propres
// questions (mise à jour).
//
// Sous Windows, WebView2 montrerait les siennes, au nom de l'adresse de la page (« 127.0.0.1:47800 indique ») : la
// coque les lui retire et pose les mêmes questions que sur Mac, dans une fenêtre de Windows aux boutons nommés.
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
#[cfg(not(any(target_os = "macos", windows)))]
fn montrer(_: &str, _: &str, _: &str, _: Option<&str>) -> bool {
    false
}

/// De qui vient la question d'une page : « Pécule », ou le site que la fenêtre affiche (la banque).
#[cfg(any(target_os = "macos", windows))]
fn titre_pour(hote: &str) -> String {
    let chez_nous = APPLI.get().and_then(|app| app.state::<Coque>().origine()).and_then(|o| o.host_str().map(str::to_string)).is_some_and(|o| o == hote);
    if chez_nous || hote.is_empty() {
        "Pécule".to_string()
    } else {
        hote.to_string()
    }
}

/// Les deux boutons d'une question de page : « OK », « Annuler ».
#[cfg(any(target_os = "macos", windows))]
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
#[cfg(not(any(target_os = "macos", windows)))]
pub fn pour_les_pages(_: &WebviewWindow) {}
