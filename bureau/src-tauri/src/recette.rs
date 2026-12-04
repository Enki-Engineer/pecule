// La recette de l'appli de bureau, rejouable sans personne devant l'écran. Lancée avec « --recette <socket> », la
// coque écoute sur ce socket (un fichier que seul le compte peut ouvrir) et fait ce qu'on lui demande, une ligne JSON
// par demande : exécuter du JavaScript dans une fenêtre et rendre sa valeur, dire où en sont ses fenêtres, jouer un
// élément de menu, naviguer, quitter. Dans ce mode, rien ne sort de l'appli : un lien extérieur ou un dossier à
// ouvrir sont notés (`journal`), pas ouverts.
//
// Sans cette option, rien de tout cela n'existe : la coque n'écoute nulle part.
//
// Sous Windows, il n'y a pas de socket de fichier que les essais (Node) sachent ouvrir : la coque écoute sur la
// machine seule, à un port que le système choisit, et écrit ce port et un jeton tiré au sort dans le fichier donné à
// « --recette » — un dossier du compte. Une connexion qui ne rend pas ce jeton d'abord n'obtient rien.
use std::io::{BufRead, BufReader, Read, Write};
use std::path::PathBuf;
use std::sync::mpsc::channel;
use std::time::Duration;

use serde_json::{json, Value};
use tauri::{AppHandle, Manager, Url, WebviewWindow};

use crate::Coque;

#[cfg(unix)]
pub fn ecouter(app: &AppHandle, socket: PathBuf) {
    use std::os::unix::fs::PermissionsExt;
    let _ = std::fs::remove_file(&socket);
    let Ok(ecoute) = std::os::unix::net::UnixListener::bind(&socket) else {
        eprintln!("recette : le socket {} ne se laisse pas ouvrir", socket.display());
        return;
    };
    let _ = std::fs::set_permissions(&socket, std::fs::Permissions::from_mode(0o600));
    let app = app.clone();
    std::thread::spawn(move || {
        for connexion in ecoute.incoming().flatten() {
            let app = app.clone();
            std::thread::spawn(move || {
                let Ok(sortie) = connexion.try_clone() else { return };
                servir(&app, connexion, sortie, None);
            });
        }
    });
}

#[cfg(not(unix))]
pub fn ecouter(app: &AppHandle, fichier: PathBuf) {
    let _ = std::fs::remove_file(&fichier);
    let Some((ecoute, port)) = std::net::TcpListener::bind((std::net::Ipv4Addr::LOCALHOST, 0)).ok().and_then(|e| e.local_addr().ok().map(|a| (e, a.port()))) else {
        eprintln!("recette : aucun port ne se laisse ouvrir sur la machine");
        return;
    };
    let mut octets = [0u8; 32];
    crate::apparence::hasard(&mut octets);
    let jeton: String = octets.iter().map(|o| format!("{o:02x}")).collect();
    let (Some(dossier), Some(nom)) = (fichier.parent(), fichier.file_name().and_then(|n| n.to_str())) else {
        eprintln!("recette : {} n'est pas un fichier où écrire", fichier.display());
        return;
    };
    crate::lieu::ecrire_prive(dossier, nom, &json!({ "port": port, "jeton": jeton }).to_string());
    let app = app.clone();
    std::thread::spawn(move || {
        for connexion in ecoute.incoming().flatten() {
            let (app, jeton) = (app.clone(), jeton.clone());
            std::thread::spawn(move || {
                let Ok(sortie) = connexion.try_clone() else { return };
                servir(&app, connexion, sortie, Some(&jeton));
            });
        }
    });
}

/// Répond aux demandes d'une connexion, une ligne chacune. `jeton` : ce que la première ligne doit rendre, là où
/// tout programme de l'ordinateur peut se présenter (Windows) ; sans lui, la connexion se ferme sans un mot.
fn servir(app: &AppHandle, entree: impl Read, mut sortie: impl Write, jeton: Option<&str>) {
    let mut lignes = BufReader::new(entree).lines().map_while(Result::ok);
    if let Some(attendu) = jeton {
        let rendu = lignes.next().and_then(|ligne| serde_json::from_str::<Value>(&ligne).ok());
        if rendu.as_ref().and_then(|v| v["jeton"].as_str()) != Some(attendu) {
            return;
        }
    }
    for ligne in lignes {
        let demande: Value = serde_json::from_str(&ligne).unwrap_or(json!({}));
        let mut reponse = repondre(app, &demande);
        reponse["id"] = demande["id"].clone();
        if writeln!(sortie, "{reponse}").is_err() {
            break;
        }
    }
}

fn repondre(app: &AppHandle, demande: &Value) -> Value {
    let coque = app.state::<Coque>();
    let label = demande["fenetre"].as_str().unwrap_or(crate::PRINCIPALE);

    // { "js": "…" } : la valeur de l'expression, telle que la page la rend en JSON.
    if let Some(js) = demande["js"].as_str() {
        let Some(fenetre) = app.get_webview_window(label) else { return json!({ "erreur": format!("pas de fenêtre « {label} »") }) };
        let (envoi, reception) = channel();
        let lance = fenetre.eval_with_callback(js, move |valeur| {
            let _ = envoi.send(valeur);
        });
        if let Err(e) = lance {
            return json!({ "erreur": e.to_string() });
        }
        return match reception.recv_timeout(Duration::from_secs(15)) {
            Ok(valeur) => json!({ "valeur": serde_json::from_str::<Value>(&valeur).unwrap_or(Value::String(valeur)) }),
            Err(_) => json!({ "erreur": "la page n'a pas répondu" }),
        };
    }

    // { "etat": true } : où en est la coque.
    if demande["etat"] == json!(true) {
        let fenetres: Vec<Value> = app
            .webview_windows()
            .into_iter()
            .map(|(label, f)| json!({ "label": label, "url": f.url().map(|u| u.to_string()).unwrap_or_default(), "titre": f.title().unwrap_or_default(), "visible": f.is_visible().unwrap_or(false) }))
            .collect();
        return json!({ "version": app.package_info().version.to_string(), "origine": coque.origine().map(|o| o.to_string()), "statut": coque.statut(), "zoom": *coque.zoom.lock().unwrap(), "icone": coque.icone.lock().unwrap().clone(), "fenetres": fenetres, "journal": coque.journal.lock().unwrap().clone() });
    }

    // { "menu": "oubli" } : l'élément de menu, comme si on l'avait choisi.
    if let Some(id) = demande["menu"].as_str() {
        let (pour_menu, id) = (app.clone(), id.to_string());
        let lance = app.run_on_main_thread(move || crate::action_menu(&pour_menu, &id));
        return json!({ "ok": lance.is_ok() });
    }

    // { "naviguer": "http://…" } : la fenêtre y va, si la coque l'y autorise.
    if let Some(adresse) = demande["naviguer"].as_str() {
        let (Some(fenetre), Ok(url)) = (app.get_webview_window(label), Url::parse(adresse)) else { return json!({ "erreur": "fenêtre ou adresse illisible" }) };
        return json!({ "ok": fenetre.navigate(url).is_ok() });
    }

    // { "fermer": true } : la fenêtre se ferme, comme par son bouton rouge.
    if demande["fermer"] == json!(true) {
        let Some(fenetre) = app.get_webview_window(label) else { return json!({ "erreur": format!("pas de fenêtre « {label} »") }) };
        return json!({ "ok": fenetre.close().is_ok() });
    }

    // { "capture": "/chemin.png" } : l'image de la page, telle que la fenêtre la montre.
    if let Some(fichier) = demande["capture"].as_str() {
        let Some(fenetre) = app.get_webview_window(label) else { return json!({ "erreur": format!("pas de fenêtre « {label} »") }) };
        return match capturer(&fenetre, PathBuf::from(fichier)) {
            Ok(()) => json!({ "ok": true }),
            Err(e) => json!({ "erreur": e }),
        };
    }

    // { "dock": "/chemin.png" } : l'icône que l'appli montre dans le Dock, telle qu'elle la donne au système.
    if let Some(fichier) = demande["dock"].as_str() {
        let (envoi, reception) = channel::<Result<Vec<u8>, String>>();
        let _ = app.run_on_main_thread(move || {
            let _ = envoi.send(icone_du_dock());
        });
        let rendu = reception.recv_timeout(Duration::from_secs(10)).map_err(|_| "l'appli ne rend pas son icône".to_string()).and_then(|r| r);
        return match rendu.and_then(|png| std::fs::write(fichier, png).map_err(|e| e.to_string())) {
            Ok(()) => json!({ "ok": true }),
            Err(e) => json!({ "erreur": e }),
        };
    }

    // { "notifications": "accordees" } : ce que le Mac répond pour les notifications (« a-demander », « refusees »).
    if let Some(mot) = demande["notifications"].as_str() {
        let Some(etat) = crate::notifications::Etat::de(mot) else { return json!({ "erreur": "état inconnu" }) };
        crate::notifications::ETAT_RECETTE.store(etat.pour_recette(), std::sync::atomic::Ordering::SeqCst);
        return json!({ "ok": true });
    }

    // { "notification-ouverte": "/chemin" } : le clic sur une notification qui mène à cet écran.
    if let Some(vers) = demande["notification-ouverte"].as_str() {
        crate::notifications::ouvrir(vers);
        return json!({ "ok": true });
    }

    // { "ouvrir": "pecule://connexion?…" } : une adresse au schéma de l'appli, comme le navigateur la lui rend.
    if let Some(adresse) = demande["ouvrir"].as_str() {
        let Ok(adresse) = tauri::Url::parse(adresse) else { return json!({ "erreur": "adresse illisible" }) };
        crate::retour_du_navigateur(app, &adresse);
        return json!({ "ok": true });
    }

    // { "relever": true } : la relève des notifications, sans attendre la minute.
    if demande["relever"] == json!(true) {
        crate::notifications::relever(app);
        return json!({ "ok": true });
    }

    // { "dialogues": false } : la réponse rendue aux prochaines questions (`confirm` d'une page, question de la coque).
    if let Some(reponse) = demande["dialogues"].as_bool() {
        crate::dialogues::REPONSE_RECETTE.store(reponse, std::sync::atomic::Ordering::SeqCst);
        return json!({ "ok": true });
    }

    if demande["quitter"] == json!(true) {
        crate::quitter(app);
        return json!({ "ok": true });
    }
    json!({ "erreur": "demande inconnue" })
}

/// Une page évaluée par la recette n'a fait aucun geste : sans cela, WebKit refuserait qu'elle ouvre une fenêtre
/// (`window.open`, lien « _blank »), et ce que la coque fait de ces fenêtres ne pourrait pas s'essayer.
#[cfg(target_os = "macos")]
pub fn fenetres_sans_geste(fenetre: &WebviewWindow) {
    let _ = fenetre.with_webview(|webview| unsafe {
        let vue: &objc2_web_kit::WKWebView = &*webview.inner().cast();
        vue.configuration().preferences().setJavaScriptCanOpenWindowsAutomatically(true);
    });
}
#[cfg(not(target_os = "macos"))]
pub fn fenetres_sans_geste(_: &WebviewWindow) {}

/// Une image du Mac, écrite en PNG.
#[cfg(target_os = "macos")]
fn en_png(image: &objc2_app_kit::NSImage) -> Result<Vec<u8>, String> {
    use objc2_app_kit::{NSBitmapImageFileType, NSBitmapImageRep};
    use objc2_foundation::NSDictionary;
    let tiff = image.TIFFRepresentation().ok_or("image illisible")?;
    let points = NSBitmapImageRep::imageRepWithData(&tiff).ok_or("image illisible")?;
    let png = unsafe { points.representationUsingType_properties(NSBitmapImageFileType::PNG, &NSDictionary::new()) }.ok_or("PNG impossible")?;
    Ok(png.to_vec())
}

#[cfg(target_os = "macos")]
fn icone_du_dock() -> Result<Vec<u8>, String> {
    let fil = objc2::MainThreadMarker::new().ok_or("hors du fil principal")?;
    let image = objc2_app_kit::NSApplication::sharedApplication(fil).applicationIconImage().ok_or("pas d'icône")?;
    en_png(&image)
}
#[cfg(not(target_os = "macos"))]
fn icone_du_dock() -> Result<Vec<u8>, String> {
    Err("icône du Dock : sur Mac seulement".into())
}

/// L'image de la page, écrite en PNG : c'est WebKit qui la rend, sans capture d'écran (aucune autorisation à demander).
#[cfg(target_os = "macos")]
fn capturer(fenetre: &WebviewWindow, fichier: PathBuf) -> Result<(), String> {
    use block2::RcBlock;
    use objc2_app_kit::NSImage;
    use objc2_foundation::NSError;

    let (envoi, reception) = channel::<Result<Vec<u8>, String>>();
    fenetre
        .with_webview(move |webview| unsafe {
            let vue: &objc2_web_kit::WKWebView = &*webview.inner().cast();
            let bloc = RcBlock::new(move |image: *mut NSImage, _erreur: *mut NSError| {
                let rendu = image.as_ref().ok_or_else(|| "WebKit n'a pas rendu d'image".to_string()).and_then(en_png);
                let _ = envoi.send(rendu);
            });
            vue.takeSnapshotWithConfiguration_completionHandler(None, &bloc);
        })
        .map_err(|e| e.to_string())?;
    let png = reception.recv_timeout(Duration::from_secs(10)).map_err(|_| "la page ne s'est pas laissé capturer".to_string())??;
    std::fs::write(fichier, png).map_err(|e| e.to_string())
}
#[cfg(not(target_os = "macos"))]
fn capturer(_: &WebviewWindow, _: PathBuf) -> Result<(), String> {
    Err("capture : sur Mac seulement".into())
}
