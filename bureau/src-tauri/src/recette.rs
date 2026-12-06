// La recette de l'appli de bureau, rejouable sans personne devant l'écran. Lancée avec « --recette <socket> », la
// coque écoute sur ce socket (un fichier que seul le compte peut ouvrir) et fait ce qu'on lui demande, une ligne JSON
// par demande : exécuter du JavaScript dans une fenêtre et rendre sa valeur, dire où en sont ses fenêtres, jouer un
// élément de menu, naviguer, retailler ou déplacer une fenêtre, quitter. Dans ce mode, rien ne sort de l'appli : un lien extérieur ou un dossier à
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
            .map(|(label, f)| {
                let taille = crate::taille_de(&f).map(|(largeur, hauteur)| json!([largeur, hauteur]));
                // Son coin haut gauche, dans les unités du bureau du système (`coin_de`) : des points sur Mac, des
                // pixels sous Windows — pas celles de `taille`, qui est toujours en points.
                let coin = crate::coin_de(&f).map(|(x, y)| json!([x, y]));
                json!({ "label": label, "url": f.url().map(|u| u.to_string()).unwrap_or_default(), "titre": f.title().unwrap_or_default(), "visible": f.is_visible().unwrap_or(false), "taille": taille, "coin": coin })
            })
            .collect();
        // Les écrans branchés, coin et taille de chacun, dans les unités de `coin`.
        let ecrans: Vec<Value> = crate::ecrans(app).into_iter().map(|(x, y, largeur, hauteur)| json!([x, y, largeur, hauteur])).collect();
        return json!({ "version": app.package_info().version.to_string(), "origine": coque.origine().map(|o| o.to_string()), "statut": coque.statut(), "zoom": *coque.zoom.lock().unwrap(), "icone": coque.icone.lock().unwrap().clone(), "fenetres": fenetres, "ecrans": ecrans, "journal": coque.journal.lock().unwrap().clone() });
    }

    // { "barre": true } : la barre des menus telle que le système la tient — ses menus, leurs éléments, ceux qui
    // sont grisés, leurs raccourcis, et ce que macOS reconnaît pour ses menus « Fenêtre » et « Aide ».
    if demande["barre"] == json!(true) {
        let (envoi, reception) = channel();
        let lance = app.run_on_main_thread(move || {
            let _ = envoi.send(barre());
        });
        if let Err(e) = lance {
            return json!({ "erreur": e.to_string() });
        }
        return reception.recv_timeout(Duration::from_secs(15)).unwrap_or_else(|_| json!({ "erreur": "la coque n'a pas répondu" }));
    }

    // { "frappe": ["Édition", "Rechercher…"] } : le raccourci de cet élément, frappé au clavier — la touche part
    // par le chemin qu'AppKit donne à une vraie touche, où la page la reçoit avant le menu. Sur Mac seulement.
    if let (Some(menu), Some(element)) = (demande["frappe"][0].as_str(), demande["frappe"][1].as_str()) {
        let (menu, element) = (menu.to_string(), element.to_string());
        let (envoi, reception) = channel();
        let lance = app.run_on_main_thread(move || {
            let _ = envoi.send(frappe(&menu, &element));
        });
        if let Err(e) = lance {
            return json!({ "erreur": e.to_string() });
        }
        return reception.recv_timeout(Duration::from_secs(15)).unwrap_or_else(|_| json!({ "erreur": "la coque n'a pas répondu" }));
    }

    // { "pastille": true } : ce que l'icône de l'appli porte — ce que la coque y a posé, et, sur Mac, ce que le Dock
    // tient pour de bon.
    if demande["pastille"] == json!(true) {
        let posee = coque.pastille.lock().unwrap().clone();
        let (envoi, reception) = channel();
        let lance = app.run_on_main_thread(move || {
            let _ = envoi.send(pastille_du_dock());
        });
        if let Err(e) = lance {
            return json!({ "erreur": e.to_string() });
        }
        let dock = reception.recv_timeout(Duration::from_secs(15)).unwrap_or(Value::Null);
        return json!({ "posee": posee, "dock": dock });
    }

    // { "ouverture": "a-approuver" } : ce que le système dit de l'ouverture de l'appli avec la session, tel que la
    // recette le joue (`ouverture::ETAT_RECETTE`) — la personne l'a coupée dans ses réglages, par exemple. La page
    // de Pécule l'apprend.
    // { "ouverture": true } : ce que la coque lit de l'ouverture avec la session, et la réponse du système telle quelle.
    if demande["ouverture"] == true {
        return crate::ouverture::releve(app);
    }
    if let Some(mot) = demande["ouverture"].as_str() {
        let Some(etat) = crate::ouverture::Etat::de(mot) else { return json!({ "erreur": "état inconnu" }) };
        crate::ouverture::ETAT_RECETTE.store(etat.pour_le_jeu(), std::sync::atomic::Ordering::SeqCst);
        if let Some(fenetre) = crate::fenetre_sur_pecule(app) {
            crate::ouverture::dire_a(app, &fenetre);
        }
        return json!({ "ok": true });
    }

    // { "menu-dock": true } : le menu que macOS reçoit pour l'icône du Dock — ses éléments, ceux qui sont grisés.
    // { "menu-dock": 3 } : l'élément de ce rang, choisi comme d'un clic.
    if !demande["menu-dock"].is_null() {
        let rang = demande["menu-dock"].as_u64().map(|rang| rang as usize);
        if rang.is_none() && demande["menu-dock"] != json!(true) {
            return json!({ "erreur": "rang illisible" });
        }
        let (envoi, reception) = channel();
        let lance = app.run_on_main_thread(move || {
            let _ = envoi.send(rang.map_or_else(crate::dock::lire, crate::dock::choisir));
        });
        if let Err(e) = lance {
            return json!({ "erreur": e.to_string() });
        }
        return reception.recv_timeout(Duration::from_secs(15)).unwrap_or_else(|_| json!({ "erreur": "la coque n'a pas répondu" }));
    }

    // { "imprimer": "/chemin.pdf" } : la page de Pécule imprimée dans ce fichier, sans dialogue — ce que donne
    // « Imprimer… » puis « Enregistrer au format PDF ». Le fichier arrive après la réponse. « couchee » : la feuille
    // est tournée une fois l'écran rangé, comme par qui choisit ce sens dans le dialogue.
    if let Some(fichier) = demande["imprimer"].as_str() {
        return match crate::impression::vers_fichier(app, PathBuf::from(fichier), demande["couchee"] == json!(true)) {
            Ok(()) => json!({ "ok": true }),
            Err(e) => json!({ "erreur": e }),
        };
    }

    // { "deposer": ["/chemin.pdf"] } : des fichiers ou un dossier remis à l'appli, comme glissés sur son icône du Dock.
    if let Some(deposes) = demande["deposer"].as_array() {
        let deposes: Vec<PathBuf> = deposes.iter().filter_map(|chemin| chemin.as_str().map(PathBuf::from)).collect();
        return json!({ "ok": true, "fichiers": crate::depot::arrivent(app, deposes) });
    }

    // { "panneau-reel": true } : la prochaine question d'une page — son choix de fichiers — va pour de bon au
    // panneau du système, que la coque referme elle-même. Refusé hors d'une machine jetable, à qui on l'a dit.
    if demande["panneau-reel"] == json!(true) {
        return json!({ "ok": crate::depot::panneau_reel() });
    }

    // { "glisser": ["/chemin.pdf"] } : des fichiers glissés au milieu de la fenêtre, comme depuis le Finder, puis
    // déposés — ou ressortis, avec "lacher": false. Sans la souris : la vue reçoit ce que macOS lui en dirait.
    if let Some(glisses) = demande["glisser"].as_array() {
        let glisses: Vec<PathBuf> = glisses.iter().filter_map(|chemin| chemin.as_str().map(PathBuf::from)).collect();
        return crate::glisser::jouer(app, glisses, demande["lacher"] != json!(false));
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

    // { "taille": [1100, 720] } : la fenêtre prend cette taille, en points, comme si on avait tiré sur son bord.
    if let Some(taille) = demande["taille"].as_array() {
        let (Some(fenetre), Some(largeur), Some(hauteur)) = (app.get_webview_window(label), taille.first().and_then(Value::as_f64), taille.get(1).and_then(Value::as_f64)) else {
            return json!({ "erreur": "fenêtre ou taille illisible" });
        };
        return json!({ "ok": fenetre.set_size(tauri::LogicalSize::new(largeur, hauteur)).is_ok() });
    }

    // { "place": [60, 80] } : la fenêtre va à cette place, dans les unités de `coin`, comme si on l'avait tirée par
    // sa barre de titre.
    if let Some(place) = demande["place"].as_array() {
        let (Some(fenetre), Some(x), Some(y)) = (app.get_webview_window(label), place.first().and_then(Value::as_f64), place.get(1).and_then(Value::as_f64)) else {
            return json!({ "erreur": "fenêtre ou place illisible" });
        };
        crate::poser_a(&fenetre, (x, y));
        return json!({ "ok": true });
    }

    // { "agrandir": true } : la fenêtre prend tout l'écran, comme par son bouton ; false : elle reprend sa taille.
    if let Some(oui) = demande["agrandir"].as_bool() {
        let Some(fenetre) = app.get_webview_window(label) else { return json!({ "erreur": format!("pas de fenêtre « {label} »") }) };
        return json!({ "ok": if oui { fenetre.maximize() } else { fenetre.unmaximize() }.is_ok() });
    }

    // { "reduire": true } : la fenêtre se range dans le Dock (sous Windows : dans la barre des tâches) ; false : elle en revient.
    if let Some(oui) = demande["reduire"].as_bool() {
        let Some(fenetre) = app.get_webview_window(label) else { return json!({ "erreur": format!("pas de fenêtre « {label} »") }) };
        return json!({ "ok": if oui { fenetre.minimize() } else { fenetre.unminimize() }.is_ok() });
    }

    // { "capture": "/chemin.png" } : l'image de la page, telle que la fenêtre la montre.
    if let Some(fichier) = demande["capture"].as_str() {
        let Some(fenetre) = app.get_webview_window(label) else { return json!({ "erreur": format!("pas de fenêtre « {label} »") }) };
        return match capturer(&fenetre, PathBuf::from(fichier)) {
            Ok(()) => json!({ "ok": true }),
            Err(e) => json!({ "erreur": e }),
        };
    }

    // { "dock": "/chemin.png" } : l'icône que l'appli montre dans le Dock (sous Windows : dans la barre des tâches),
    // telle qu'elle la donne au système.
    if let Some(fichier) = demande["dock"].as_str() {
        let (envoi, reception) = channel::<Result<Vec<u8>, String>>();
        let pour_icone = app.clone();
        let _ = app.run_on_main_thread(move || {
            let _ = envoi.send(icone_du_dock(&pour_icone));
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

    // { "notification": { "title": "…", "body": "…", "url": "/chemin" } } : une notification montrée comme si le
    // serveur venait de la rendre — lue par le même chemin, qui n'en retient qu'un titre, un texte et un chemin de Pécule.
    if demande["notification"].is_object() {
        let mut rendue = demande["notification"].clone();
        rendue["id"] = json!(0);
        let (lues, _) = crate::notifications::lire(json!({ "notifications": [rendue] }).to_string().as_bytes());
        for n in &lues {
            crate::notifications::montrer(app, n);
        }
        return json!({ "ok": !lues.is_empty() });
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

    // { "relever": true } : ce que la coque fait chaque minute, sans l'attendre — la relève des notifications,
    // l'écran où la fenêtre est, gardé pour la prochaine ouverture, et le rythme donné à la pastille.
    if demande["relever"] == json!(true) {
        crate::chaque_minute(app);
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

/// La pastille de l'icône, lue là où le Dock la tient. Sur le fil principal.
#[cfg(target_os = "macos")]
fn pastille_du_dock() -> Value {
    use objc2::rc::Retained;
    use objc2::runtime::AnyObject;
    use objc2_foundation::NSString;
    let Some(fil) = objc2::MainThreadMarker::new() else { return Value::Null };
    let appli = objc2_app_kit::NSApplication::sharedApplication(fil);
    let tuile: Retained<AnyObject> = unsafe { objc2::msg_send![&*appli, dockTile] };
    let ecrit: Option<Retained<NSString>> = unsafe { objc2::msg_send![&*tuile, badgeLabel] };
    ecrit.map_or(Value::Null, |texte| Value::String(texte.to_string()))
}

#[cfg(not(target_os = "macos"))]
fn pastille_du_dock() -> Value {
    Value::Null
}

/// La barre des menus du Mac, lue là où le système la tient : ce que la personne voit, les éléments que macOS y
/// ajoute de lui-même compris. Sur le fil principal.
#[cfg(target_os = "macos")]
fn barre() -> Value {
    use objc2_app_kit::{NSApplication, NSEventModifierFlags, NSMenu};
    let Some(fil) = objc2::MainThreadMarker::new() else { return json!({ "erreur": "hors du fil principal" }) };
    let appli = NSApplication::sharedApplication(fil);
    let elements = |menu: &NSMenu| -> Vec<Value> {
        menu.itemArray()
            .iter()
            .map(|element| {
                let masque = element.keyEquivalentModifierMask();
                let signes: String = [(NSEventModifierFlags::Control, "⌃"), (NSEventModifierFlags::Option, "⌥"), (NSEventModifierFlags::Shift, "⇧"), (NSEventModifierFlags::Command, "⌘")]
                    .iter()
                    .filter(|(drapeau, _)| masque.contains(*drapeau))
                    .map(|(_, signe)| *signe)
                    .collect();
                let touche = element.keyEquivalent().to_string();
                let raccourci = if touche.is_empty() { String::new() } else { format!("{signes}{}", touche.to_uppercase()) };
                json!({ "titre": element.title().to_string(), "actif": element.isEnabled(), "touche": raccourci, "filet": element.isSeparatorItem(), "sous_menu": element.hasSubmenu() })
            })
            .collect()
    };
    let titre = |menu: Option<objc2::rc::Retained<NSMenu>>| menu.map(|m| m.title().to_string());
    let menus: Vec<Value> = appli
        .mainMenu()
        .map(|principal| principal.itemArray().iter().filter_map(|entree| entree.submenu()).map(|sous| json!({ "titre": sous.title().to_string(), "elements": elements(&sous) })).collect())
        .unwrap_or_default();
    json!({ "menus": menus, "aide": titre(appli.helpMenu()), "fenetres": titre(appli.windowsMenu()), "services": appli.servicesMenu().is_some() })
}
/// Hors du Mac, la barre de menus est celle de la fenêtre : rien n'en est lu ici.
#[cfg(not(target_os = "macos"))]
fn barre() -> Value {
    Value::Null
}

/// Frappe le raccourci d'un élément de la barre des menus, tel que macOS l'a écrit pour le clavier de la machine :
/// une touche fabriquée, remise à l'appli comme le système lui remet les siennes (`sendEvent`). AppKit la propose
/// d'abord à la fenêtre qui a le clavier — la page de Pécule, qui la retient si elle l'écoute —, puis à la barre des
/// menus : c'est cet ordre que l'essai joue, et un raccourci écouté des deux côtés ne doit jouer qu'une fois.
/// Quand l'appli n'est pas devant — sur l'ordinateur de quelqu'un qui travaille à autre chose, l'essai ne lui prend
/// pas son clavier —, aucune fenêtre n'a le clavier et AppKit irait droit au menu : l'ordre est alors suivi ici, la
/// fenêtre d'abord, la barre des menus si elle n'en a pas voulu. La réponse dit lequel des deux chemins a servi.
#[cfg(target_os = "macos")]
fn frappe(menu: &str, element: &str) -> Value {
    use objc2_app_kit::{NSApplication, NSEvent, NSEventModifierFlags, NSEventType};
    use objc2_foundation::{NSPoint, NSProcessInfo, NSString};
    let Some(fil) = objc2::MainThreadMarker::new() else { return json!({ "erreur": "hors du fil principal" }) };
    let appli = NSApplication::sharedApplication(fil);
    let Some(principal) = appli.mainMenu() else { return json!({ "erreur": "l'appli n'a pas de barre des menus" }) };
    let trouve = principal.itemArray().iter().filter_map(|entree| entree.submenu()).find(|sous| sous.title().to_string() == menu).and_then(|sous| sous.itemArray().iter().find(|e| e.title().to_string() == element));
    let Some(trouve) = trouve else { return json!({ "erreur": "cet élément n'est pas dans la barre des menus" }) };
    let touche = trouve.keyEquivalent();
    if touche.is_empty() {
        return json!({ "erreur": "cet élément n'a pas de raccourci" });
    }
    // La fenêtre de Pécule prend le clavier, comme sous la main de quelqu'un qui s'en sert.
    let Some(fenetre) = appli.mainWindow().or_else(|| appli.keyWindow()).or_else(|| appli.windows().iter().find(|f| f.isVisible())) else {
        return json!({ "erreur": "aucune fenêtre n'est ouverte" });
    };
    fenetre.makeKeyAndOrderFront(None);
    let fabriquee = |code: u16, signes: &NSString, masque: NSEventModifierFlags| {
        NSEvent::keyEventWithType_location_modifierFlags_timestamp_windowNumber_context_characters_charactersIgnoringModifiers_isARepeat_keyCode(
            NSEventType::KeyDown,
            NSPoint::new(0.0, 0.0),
            masque,
            NSProcessInfo::processInfo().systemUptime(),
            fenetre.windowNumber(),
            None,
            signes,
            signes,
            false,
            code,
        )
    };
    // La touche du clavier qui écrit ce signe : une touche n'est pas que son signe, et macOS reconnaît aussi un
    // raccourci à la place de sa touche — sans elle, la frappe serait prise pour celle d'une autre (la première du
    // clavier : « Q » sur un clavier français, donc « Quitter »).
    let (voulu, aucun) = (touche.to_string().to_lowercase(), NSString::from_str(""));
    let ecrit = |code: u16| fabriquee(code, &aucun, NSEventModifierFlags::empty()).and_then(|e| e.charactersByApplyingModifiers(NSEventModifierFlags::empty())).map(|signes| signes.to_string().to_lowercase());
    let Some(code) = (0u16..128).find(|code| ecrit(*code).as_deref() == Some(voulu.as_str())) else {
        return json!({ "erreur": "aucune touche de ce clavier n'écrit ce raccourci", "touche": touche.to_string() });
    };
    let Some(evenement) = fabriquee(code, &touche, trouve.keyEquivalentModifierMask()) else { return json!({ "erreur": "la touche n'a pas pu être fabriquée" }) };
    let chemin = if appli.isActive() && fenetre.isKeyWindow() {
        appli.sendEvent(&evenement);
        "celui d'AppKit"
    } else {
        if !fenetre.performKeyEquivalent(&evenement) {
            principal.performKeyEquivalent(&evenement);
        }
        "l'ordre d'AppKit, suivi par la recette"
    };
    json!({ "ok": true, "touche": touche.to_string(), "code": code, "chemin": chemin, "fenetre": fenetre.title().to_string() })
}
/// Hors du Mac, les raccourcis de la barre de menus sont à la fenêtre : rien n'est frappé ici.
#[cfg(not(target_os = "macos"))]
fn frappe(_menu: &str, _element: &str) -> Value {
    Value::Null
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
fn icone_du_dock(_: &AppHandle) -> Result<Vec<u8>, String> {
    let fil = objc2::MainThreadMarker::new().ok_or("hors du fil principal")?;
    let image = objc2_app_kit::NSApplication::sharedApplication(fil).applicationIconImage().ok_or("pas d'icône")?;
    en_png(&image)
}
/// Sous Windows, c'est l'icône de la fenêtre que la barre des tâches montre.
#[cfg(windows)]
fn icone_du_dock(app: &AppHandle) -> Result<Vec<u8>, String> {
    crate::apparence::icone_posee(app)
}
#[cfg(not(any(target_os = "macos", windows)))]
fn icone_du_dock(_: &AppHandle) -> Result<Vec<u8>, String> {
    Err("icône de l'appli : sur Mac et sous Windows seulement".into())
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
/// Sous Windows, c'est WebView2 qui rend l'image de la page, dans un flux en mémoire : pas de capture d'écran non plus.
#[cfg(windows)]
fn capturer(fenetre: &WebviewWindow, fichier: PathBuf) -> Result<(), String> {
    use webview2_com::CapturePreviewCompletedHandler;
    use webview2_com::Microsoft::Web::WebView2::Win32::COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG;
    use windows::Win32::System::Com::{IStream, STATFLAG_NONAME, STATSTG, STREAM_SEEK_SET};
    use windows::Win32::UI::Shell::SHCreateMemStream;

    fn lire(flux: &IStream) -> Result<Vec<u8>, String> {
        let mut etat = STATSTG::default();
        unsafe { flux.Stat(&mut etat, STATFLAG_NONAME) }.map_err(|e| e.to_string())?;
        let taille = u32::try_from(etat.cbSize).map_err(|_| "image trop grande".to_string())?;
        unsafe { flux.Seek(0, STREAM_SEEK_SET, None) }.map_err(|e| e.to_string())?;
        let mut octets = vec![0u8; taille as usize];
        let mut lus = 0u32;
        unsafe { flux.Read(octets.as_mut_ptr().cast(), taille, Some(&mut lus)) }.ok().map_err(|e| e.to_string())?;
        octets.truncate(lus as usize);
        if octets.is_empty() {
            return Err("WebView2 n'a pas rendu d'image".into());
        }
        Ok(octets)
    }

    let (envoi, reception) = channel::<Result<Vec<u8>, String>>();
    fenetre
        .with_webview(move |webview| {
            let Some(flux) = (unsafe { SHCreateMemStream(None) }) else {
                let _ = envoi.send(Err("pas de mémoire pour l'image".into()));
                return;
            };
            let (pour_la_fin, a_lire) = (envoi.clone(), flux.clone());
            let fin = CapturePreviewCompletedHandler::create(Box::new(move |rendu| {
                let _ = pour_la_fin.send(rendu.map_err(|e| e.to_string()).and_then(|()| lire(&a_lire)));
                Ok(())
            }));
            let lance = unsafe { webview.controller().CoreWebView2().and_then(|vue| vue.CapturePreview(COREWEBVIEW2_CAPTURE_PREVIEW_IMAGE_FORMAT_PNG, &flux, &fin)) };
            if let Err(e) = lance {
                let _ = envoi.send(Err(e.to_string()));
            }
        })
        .map_err(|e| e.to_string())?;
    let png = reception.recv_timeout(Duration::from_secs(10)).map_err(|_| "la page ne s'est pas laissé capturer".to_string())??;
    std::fs::write(fichier, png).map_err(|e| e.to_string())
}
#[cfg(not(any(target_os = "macos", windows)))]
fn capturer(_: &WebviewWindow, _: PathBuf) -> Result<(), String> {
    Err("capture : sur Mac et sous Windows seulement".into())
}
