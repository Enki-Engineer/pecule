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
                // Où elle est sur son écran, en points : la zone de travail de l'écran, et la fenêtre avec son cadre.
                let place = crate::place_de(&f).zip(crate::taille_de(&f)).map(|((zone, cadre, coin), (largeur, hauteur))| json!({ "zone": [zone.0, zone.1, zone.2, zone.3], "fenetre": [coin.0, coin.1, largeur + cadre.0, hauteur + cadre.1] }));
                json!({ "label": label, "url": f.url().map(|u| u.to_string()).unwrap_or_default(), "titre": f.title().unwrap_or_default(), "visible": f.is_visible().unwrap_or(false), "agrandie": f.is_maximized().unwrap_or(false), "reduite": f.is_minimized().unwrap_or(false), "active": active(&f), "devant": devant(&label), "plein": f.is_fullscreen().unwrap_or(false), "taille": taille, "coin": coin, "place": place, "sombre": f.theme().ok().map(|theme| theme == tauri::Theme::Dark), "affichage": affichage(), "acceleree": acceleree() })
            })
            .collect();
        // Les écrans branchés, coin et taille de chacun, dans les unités de `coin`.
        let ecrans: Vec<Value> = crate::ecrans(app).into_iter().map(|(x, y, largeur, hauteur)| json!([x, y, largeur, hauteur])).collect();
        // Sous Windows, l'identifiant d'appli que le programme a déclaré, tel que Windows le tient (`declarer_l_appli`).
        #[cfg(windows)]
        let identifiant = json!(crate::identifiant_declare());
        #[cfg(not(windows))]
        let identifiant = Value::Null;
        return json!({ "version": app.package_info().version.to_string(), "origine": coque.origine().map(|o| o.to_string()), "statut": coque.statut(), "zoom": *coque.zoom.lock().unwrap(), "icone": coque.icone.lock().unwrap().clone(), "identifiant": identifiant, "fenetres": fenetres, "ecrans": ecrans, "journal": coque.journal.lock().unwrap().clone() });
    }

    // Sous Windows, la barre de menus est celle de la fenêtre : { "barre": true } la lit là où Windows la tient — ses
    // menus, leurs éléments, ceux qui sont grisés, leur lettre d'accès, le raccourci qu'ils affichent.
    // { "frappe": ["Aller", "Budget"] } frappe le raccourci de cet élément, { "frappe": "Alt+L" } cette touche-là ;
    // avec "reelle": true, au clavier de la machine — si la fenêtre de Pécule est devant, sur le bureau à l'écran —,
    // sinon par le chemin que la coque donne à une touche annoncée par la page. { "clavier": true } dit où en est
    // le clavier : la fenêtre est-elle devant, sur le bureau à l'écran, la page a-t-elle le clavier, un menu est-il
    // ouvert. { "devant": true } amène la fenêtre devant — ce qu'un essai ne demande que sur une machine à lui — ;
    // { "menu-ferme": true } referme un menu resté ouvert.
    #[cfg(windows)]
    if demande["barre"] == json!(true) {
        return barre_de_fenetre(app);
    }
    // Rien de cela ne passe par le fil de la fenêtre : un menu ouvert l'occupe, et c'est alors qu'il faut pouvoir
    // frapper « Échap ».
    #[cfg(windows)]
    if !demande["frappe"].is_null() {
        return frapper(app, &demande["frappe"], demande["reelle"] == json!(true), label);
    }
    #[cfg(windows)]
    if demande["clavier"] == json!(true) {
        return clavier(app);
    }
    #[cfg(windows)]
    if demande["devant"] == json!(true) {
        let Some(fenetre) = app.get_webview_window(crate::PRINCIPALE) else { return json!({ "erreur": "aucune fenêtre n'est ouverte" }) };
        let _ = fenetre.unminimize();
        let _ = fenetre.show();
        let _ = fenetre.set_focus();
        return clavier(app);
    }
    // { "focus": true, "fenetre": "document-1" } met cette fenêtre devant, et dit si elle y est : ce que la barre de
    // menus fait ensuite vaut pour elle (`fenetre_active`). `premier_plan` : elle est au premier plan du bureau,
    // comme sous la main de quelqu'un. Sur un bureau à part, rien n'est au premier plan : la fenêtre est rendue
    // active dans le fil de l'appli, ce que Windows fait de lui-même pour une fenêtre qu'on amène devant.
    #[cfg(windows)]
    if demande["focus"] == json!(true) {
        let Some(fenetre) = app.get_webview_window(label) else { return json!({ "erreur": format!("pas de fenêtre « {label} »") }) };
        let devant = |attente: u64| {
            let limite = std::time::Instant::now() + Duration::from_millis(attente);
            loop {
                let (tenue, premier_plan) = crate::fenetre_devant(app);
                if tenue.as_deref() == Some(label) {
                    return Some(premier_plan);
                }
                if std::time::Instant::now() >= limite {
                    return None;
                }
                std::thread::sleep(Duration::from_millis(50));
            }
        };
        let _ = fenetre.unminimize();
        let _ = fenetre.show();
        let _ = fenetre.set_focus();
        let mut prise = devant(1500);
        if prise.is_none() {
            let pour_fil = fenetre.clone();
            let _ = app.run_on_main_thread(move || {
                use windows::Win32::UI::Input::KeyboardAndMouse::SetActiveWindow;
                if let Ok(poignee) = pour_fil.hwnd() {
                    let _ = unsafe { SetActiveWindow(windows::Win32::Foundation::HWND(poignee.0 as *mut core::ffi::c_void)) };
                }
            });
            prise = devant(1500);
        }
        // Ce que Tauri en dit, pour mémoire : c'est ce à quoi la coque ne se fie pas.
        return json!({ "prise": prise.is_some(), "premier_plan": prise == Some(true), "selon_tauri": fenetre.is_focused().unwrap_or(false) });
    }
    #[cfg(windows)]
    if demande["menu-ferme"] == json!(true) {
        use windows::Win32::Foundation::{LPARAM, WPARAM};
        use windows::Win32::UI::WindowsAndMessaging::{PostMessageW, WM_CANCELMODE};
        let Some(fenetre) = poignee(app) else { return json!({ "erreur": "aucune fenêtre n'est ouverte" }) };
        return json!({ "ok": unsafe { PostMessageW(Some(fenetre), WM_CANCELMODE, WPARAM(0), LPARAM(0)) }.is_ok() });
    }
    // { "tirer": "C:\\…\\fichier.pdf", "sur": [0.5, 0.5] } : ce fichier est déposé sur la page comme on le tire
    // d'un dossier de l'Explorateur, au point donné (en parts de la page, le milieu par défaut) — par le
    // glisser-déposer de Windows lui-même, sur la cible que la fenêtre a inscrite pour de vrai. Seulement si la
    // fenêtre de Pécule est devant, sur le bureau à l'écran : la souris de la machine y est amenée.
    #[cfg(windows)]
    if let Some(chemin) = demande["tirer"].as_str() {
        let part = |i: usize| demande["sur"].get(i).and_then(Value::as_f64).filter(|p| (0.0..=1.0).contains(p)).unwrap_or(0.5);
        return deposer(app, chemin, (part(0), part(1)));
    }
    // { "souris": "droit" | "gauche" | "precedent" | "suivant", "sur": [0.5, 0.5] } : un clic de la souris de la
    // machine sur la page, au point donné (en parts de la page) — « precedent » et « suivant » sont les boutons du
    // pouce d'une souris qui en a. Sous la même condition : la fenêtre de Pécule devant, sur le bureau à l'écran.
    #[cfg(windows)]
    if let Some(bouton) = demande["souris"].as_str() {
        let part = |i: usize| demande["sur"].get(i).and_then(Value::as_f64).filter(|p| (0.0..=1.0).contains(p)).unwrap_or(0.5);
        return cliquer(app, bouton, (part(0), part(1)));
    }
    // { "molette": 1, "ctrl": true, "sur": [0.5, 0.5] } : la molette de la souris de la machine tournée d'autant
    // de crans sur la page (vers le haut : positif), « Ctrl » tenu ou non. Sous la même condition que le clic.
    #[cfg(windows)]
    if let Some(crans) = demande["molette"].as_i64() {
        let part = |i: usize| demande["sur"].get(i).and_then(Value::as_f64).filter(|p| (0.0..=1.0).contains(p)).unwrap_or(0.5);
        return tourner(app, i32::try_from(crans.clamp(-10, 10)).unwrap_or(0), demande["ctrl"] == json!(true), (part(0), part(1)));
    }
    // { "zone": true } : où en est l'icône de Pécule dans la zone de notification de Windows — le choix gardé,
    // l'icône posée ou non, la barre des tâches de ce bureau, la place que Windows lui donne. Sous Linux, son icône
    // parmi celles du bureau : posée ou non, si un hôte est là pour la montrer, et si la coque les joue.
    // { "zone": "clic" } : ce que fait un clic sur elle.
    #[cfg(any(windows, target_os = "linux"))]
    if demande["zone"] == json!(true) {
        return crate::zone::etat(app);
    }
    // { "hote": false } : sous Linux, l'hôte d'icônes que la recette joue — celui qui montre l'icône de Pécule resté
    // ouvert, fenêtre fermée — s'en va ; { "hote": true } : il revient. La page de Pécule l'apprend.
    #[cfg(target_os = "linux")]
    if let Some(la) = demande["hote"].as_bool() {
        crate::zone::jouer(app, la);
        return json!({ "ok": true });
    }
    // { "liste": true } : la liste de raccourcis de la barre des tâches — ce que la coque a donné à Windows en
    // dernier (ses tâches et leur ligne de commande), si c'était pour de bon, et ce qu'il a refusé. Sous Linux, les
    // gestes de l'entrée de l'appli au menu des applications : ceux que la coque lui a donnés en dernier, et si
    // l'entrée du compte les porte pour de bon.
    #[cfg(any(windows, target_os = "linux"))]
    if demande["liste"] == json!(true) {
        return crate::liste::etat(app);
    }
    #[cfg(any(windows, target_os = "linux"))]
    if demande["zone"] == json!("clic") {
        let pour_fil = app.clone();
        return json!({ "ok": app.run_on_main_thread(move || crate::zone::clic(&pour_fil)).is_ok() });
    }

    // { "barre": true } : la barre des menus telle que le système la tient — ses menus, leurs éléments, ceux qui
    // sont grisés, leurs raccourcis, et ce que macOS reconnaît pour ses menus « Fenêtre » et « Aide ». Sous Linux,
    // c'est la barre de la fenêtre, telle que GTK la tient : comme sous Windows, la lettre d'accès de chaque texte.
    if demande["barre"] == json!(true) {
        let (envoi, reception) = channel();
        let pour_barre = app.clone();
        let lance = app.run_on_main_thread(move || {
            let _ = envoi.send(barre(&pour_barre));
        });
        if let Err(e) = lance {
            return json!({ "erreur": e.to_string() });
        }
        return reception.recv_timeout(Duration::from_secs(15)).unwrap_or_else(|_| json!({ "erreur": "la coque n'a pas répondu" }));
    }

    // Sous Linux, { "frappe": ["Aller", "Budget"] } frappe le raccourci de cet élément et { "frappe": "Alt+L" } cette
    // touche-là, dans la fenêtre nommée, par le chemin que GTK donne à une touche (`linux::frapper`) ;
    // { "menu-ferme": true } referme un menu de la barre resté ouvert ; { "clavier": true } dit où en est le clavier
    // — la fenêtre active ou non, la page ou un menu au clavier — et celui de la machine (`linux::clavier`).
    // { "molette": 1, "ctrl": true, "sur": [0.5, 0.5] } tourne la molette d'autant de crans sur la page (vers le
    // haut : positif), par le chemin que GTK donne à celle d'une souris (`linux::tourner`) ; "douce": 0.25 en fait
    // les pas d'un pavé tactile. { "souris": "droit" | "gauche" | "precedent" | "suivant", "sur": [0.5, 0.5] } clique
    // sur la page, par le même chemin (`linux::cliquer`). { "allure": true } dit le clair ou le sombre que GTK tient
    // pour l'appli (`linux::allure`). { "pincement": 1.6, "sur": [0.5, 0.5] } écarte deux doigts sur un pavé tactile
    // au-dessus de la page, jusqu'à ce rapport (sous 1 : les resserre), en pas espacés (`linux::pincer`).
    #[cfg(target_os = "linux")]
    if !demande["frappe"].is_null() || demande["menu-ferme"] == json!(true) || demande["clavier"] == json!(true) || demande["molette"].is_i64() || demande["souris"].is_string() || demande["allure"] == json!(true) || demande["pincement"].is_f64() {
        let (envoi, reception) = channel();
        let (pour_fil, quoi, dans, ferme) = (app.clone(), demande["frappe"].clone(), label.to_string(), demande["menu-ferme"] == json!(true));
        let allure = demande["allure"] == json!(true);
        let part = |i: usize| demande["sur"].get(i).and_then(Value::as_f64).filter(|p| (0.0..=1.0).contains(p)).unwrap_or(0.5);
        let molette = demande["molette"].as_i64().map(|crans| (crans.clamp(-10, 10), demande["ctrl"] == json!(true), (part(0), part(1)), demande["douce"].as_f64().filter(|pas| *pas > 0.0 && *pas <= 10.0)));
        let souris = demande["souris"].as_str().map(|bouton| (bouton.to_string(), (part(0), part(1))));
        let pincement = demande["pincement"].as_f64().filter(|rapport| (0.2..=5.0).contains(rapport)).map(|rapport| (rapport, (part(0), part(1))));
        let lance = app.run_on_main_thread(move || {
            let _ = envoi.send(if let Some((crans, ctrl, sur, douce)) = molette {
                crate::linux::tourner(&pour_fil, crans, ctrl, sur, douce, &dans)
            } else if let Some((bouton, sur)) = souris {
                crate::linux::cliquer(&pour_fil, &bouton, sur, &dans)
            } else if let Some((rapport, sur)) = pincement {
                crate::linux::pincer(&pour_fil, rapport, sur, &dans)
            } else if !quoi.is_null() {
                crate::linux::frapper(&pour_fil, &quoi, &dans)
            } else if ferme {
                crate::linux::fermer_le_menu(&pour_fil)
            } else if allure {
                crate::linux::allure(&pour_fil)
            } else {
                crate::linux::clavier(&pour_fil)
            });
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
    // tient pour de bon. Sous Windows, la barre des tâches ne rend pas ce qu'elle montre : « barre » est ce que la
    // coque lui a donné en dernier, et ce que Windows en a répondu.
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
        #[cfg(windows)]
        return json!({ "posee": posee, "dock": dock, "barre": crate::apparence::pastille_de_la_barre() });
        // Sous Linux, le lanceur du bureau ne rend pas non plus ce qu'il montre : « bureau » est ce que la coque
        // lui a dit en dernier, et s'il y en a un pour la porter.
        #[cfg(target_os = "linux")]
        return json!({ "posee": posee, "dock": dock, "bureau": crate::pastille::etat(app) });
        #[cfg(not(any(windows, target_os = "linux")))]
        return json!({ "posee": posee, "dock": dock });
    }

    // { "lanceur": false } : sous Linux, le lanceur du bureau que la recette joue — celui qui porte la pastille de
    // l'icône — s'en va ; { "lanceur": true } : il revient. La page de Pécule l'apprend.
    #[cfg(target_os = "linux")]
    if let Some(la) = demande["lanceur"].as_bool() {
        crate::pastille::jouer(app, la);
        return json!({ "ok": true });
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

    // { "inscription": true } : sous Linux, ce que la coque lit de son inscription au menu des applications du compte.
    #[cfg(target_os = "linux")]
    if demande["inscription"] == true {
        return crate::inscription::releve(app);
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

    // { "imprimer-dialogue": true } : sous Windows, le vrai dialogue d'impression de la page de Pécule — seulement
    // si la fenêtre de Pécule est devant, sur le bureau à l'écran : sur la machine d'un essai, qui le refermera.
    #[cfg(windows)]
    if demande["imprimer-dialogue"] == json!(true) {
        let ou = clavier(app);
        if ou["devant"] != json!(true) || ou["bureau"] != json!(true) {
            return json!({ "ok": false, "raison": "la fenêtre de Pécule n'est pas devant, sur le bureau à l'écran", "clavier": ou });
        }
        return match crate::impression::dialogue(app) {
            Ok(()) => json!({ "ok": true }),
            Err(e) => json!({ "erreur": e }),
        };
    }

    // { "imprimer-dialogue": true | "/chemin.pdf", "apres": 2500 } : sous Linux, le vrai dialogue d'impression de la
    // page de Pécule, que la coque referme elle-même après ce délai (en millisecondes) — validé comme par son bouton,
    // l'imprimante « fichier » choisie d'avance vers ce fichier, ou abandonné s'il n'y a pas de fichier. Tant qu'il
    // est ouvert, la coque ne répond à rien. Sur la machine d'un essai seulement : c'est lui qui le demande.
    #[cfg(target_os = "linux")]
    if demande["imprimer-dialogue"] == json!(true) || demande["imprimer-dialogue"].is_string() {
        let apres = Duration::from_millis(demande["apres"].as_u64().unwrap_or(2_500).clamp(500, 30_000));
        return match crate::impression::dialogue(app, demande["imprimer-dialogue"].as_str().map(PathBuf::from), apres) {
            Ok(()) => json!({ "ok": true }),
            Err(e) => json!({ "erreur": e }),
        };
    }

    // { "geste": "…" } : sous Windows, ce script est joué dans la page de Pécule comme le geste d'une personne
    // (`jouer_comme_un_geste`) — ce qui peut ouvrir un vrai dialogue, son choix de fichiers : seulement si la
    // fenêtre de Pécule est devant, sur le bureau à l'écran — sur la machine d'un essai, qui le refermera.
    #[cfg(windows)]
    if let Some(script) = demande["geste"].as_str() {
        let ou = clavier(app);
        if ou["devant"] != json!(true) || ou["bureau"] != json!(true) {
            return json!({ "ok": false, "raison": "la fenêtre de Pécule n'est pas devant, sur le bureau à l'écran", "clavier": ou });
        }
        let Some(fenetre) = app.get_webview_window(crate::PRINCIPALE) else { return json!({ "erreur": "pas de fenêtre principale" }) };
        crate::jouer_comme_un_geste(app, &fenetre, script);
        return json!({ "ok": true });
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
    // déposés — ou ressortis, avec "lacher": false. Sans la souris : la vue reçoit ce que macOS lui en dirait. Sous
    // Linux, un vrai glisser de GTK, parti d'une fenêtre de la coque, que GTK mène en tenant la souris de la
    // session : seulement sur la machine d'un essai, qui le demande (`glisser.rs`).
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

    // { "zoom_perdu": 1.0 } : la page est mise à cette taille à l'insu de la coque, comme lorsque WebView2 ne prend
    // pas celle qu'on lui donne ; { "zoom_relu": true } : la coque relit la taille de la page, comme elle le fait
    // après en avoir donné une, et la redonne si elle n'y est pas. Sous Windows, où cela arrive.
    #[cfg(windows)]
    if let Some(taille) = demande["zoom_perdu"].as_f64() {
        let Some(fenetre) = app.get_webview_window(label) else { return json!({ "erreur": format!("pas de fenêtre « {label} »") }) };
        return json!({ "ok": fenetre.set_zoom(taille).is_ok() });
    }
    #[cfg(windows)]
    if demande["zoom_relu"] == json!(true) {
        let Some(fenetre) = app.get_webview_window(label) else { return json!({ "erreur": format!("pas de fenêtre « {label} »") }) };
        crate::tenir_le_zoom(app, &fenetre, crate::apparence::ZOOM_RELECTURES, false);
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

    // { "dock": "/chemin.png" } : l'icône que l'appli montre dans le Dock (sous Windows : dans la barre des tâches ;
    // sous Linux : sur sa fenêtre), telle qu'elle la donne au système.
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
fn barre(_: &AppHandle) -> Value {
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
#[cfg(windows)]
fn barre(_: &AppHandle) -> Value {
    Value::Null
}

/// Sous Linux, la barre de menus de la fenêtre, lue là où GTK la tient : ce que la personne voit — le texte de
/// chaque élément, la lettre d'accès qu'il souligne, s'il est grisé, et le raccourci que son libellé affiche, dans
/// les mots de GTK. Sur le fil principal.
#[cfg(target_os = "linux")]
fn barre(app: &AppHandle) -> Value {
    crate::linux::barre(app)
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

/// La fenêtre de Pécule, telle que Windows la désigne. Demandée une fois à son fil, puis retenue : elle ne change
/// pas tant que l'appli tourne, et ce qui la lit ensuite n'attend plus ce fil — qu'un menu ouvert occupe.
#[cfg(windows)]
fn poignee(app: &AppHandle) -> Option<windows::Win32::Foundation::HWND> {
    static POIGNEE: std::sync::OnceLock<isize> = std::sync::OnceLock::new();
    let retenue = match POIGNEE.get() {
        Some(retenue) => *retenue,
        None => {
            let lue = app.get_webview_window(crate::PRINCIPALE)?.hwnd().ok()?.0 as isize;
            *POIGNEE.get_or_init(|| lue)
        }
    };
    Some(windows::Win32::Foundation::HWND(retenue as *mut core::ffi::c_void))
}

/// La barre de menus de la fenêtre, lue là où Windows la tient : ce que la personne voit. Le texte d'un élément
/// porte sa lettre d'accès (« &Budget ») et, après une tabulation, le raccourci qu'il affiche.
#[cfg(windows)]
fn barre_de_fenetre(app: &AppHandle) -> Value {
    use windows::Win32::UI::WindowsAndMessaging::{GetMenu, GetMenuItemCount, GetMenuState, GetMenuStringW, GetSubMenu, HMENU, MF_BYPOSITION, MF_DISABLED, MF_GRAYED, MF_SEPARATOR};

    let Some(fenetre) = poignee(app) else { return json!({ "erreur": "aucune fenêtre n'est ouverte" }) };
    let barre = unsafe { GetMenu(fenetre) };
    if barre.is_invalid() {
        return json!({ "erreur": "la fenêtre n'a pas de barre de menus" });
    }
    let texte = |menu: HMENU, rang: u32| {
        let mut signes = [0u16; 256];
        let lus = unsafe { GetMenuStringW(menu, rang, Some(&mut signes), MF_BYPOSITION) };
        String::from_utf16_lossy(&signes[..usize::try_from(lus).unwrap_or(0)])
    };
    let nombre = |menu: HMENU| u32::try_from(unsafe { GetMenuItemCount(Some(menu)) }).unwrap_or(0);
    let menus: Vec<Value> = (0..nombre(barre))
        .map(|rang| {
            let (titre, lettre) = crate::menus::lettre_de(&texte(barre, rang));
            let sous = unsafe { GetSubMenu(barre, i32::try_from(rang).unwrap_or(0)) };
            let elements: Vec<Value> = (0..nombre(sous))
                .map(|place| {
                    let etat = unsafe { GetMenuState(sous, place, MF_BYPOSITION) };
                    let entier = texte(sous, place);
                    let (nom, touche) = entier.split_once('\t').unwrap_or((entier.as_str(), ""));
                    let (titre, lettre) = crate::menus::lettre_de(nom);
                    json!({ "titre": titre, "lettre": lettre.map(String::from), "actif": etat & (MF_GRAYED.0 | MF_DISABLED.0) == 0, "touche": touche, "filet": etat & MF_SEPARATOR.0 != 0 })
                })
                .collect();
            json!({ "titre": titre, "lettre": lettre.map(String::from), "elements": elements })
        })
        .collect();
    json!({ "menus": menus })
}

/// Où en est le clavier, sous Windows : la fenêtre de Pécule est-elle devant, sur le bureau que l'écran montre — le
/// seul où une touche frappée arrive quelque part —, le clavier est-il à sa page, et un menu de sa barre est-il ouvert.
#[cfg(windows)]
fn clavier(app: &AppHandle) -> Value {
    use windows::Win32::Foundation::HANDLE;
    use windows::Win32::System::StationsAndDesktops::{CloseDesktop, GetThreadDesktop, GetUserObjectInformationW, OpenInputDesktop, DESKTOP_CONTROL_FLAGS, DESKTOP_READOBJECTS, HDESK, UOI_NAME};
    use windows::Win32::System::Threading::GetCurrentThreadId;
    use windows::Win32::UI::WindowsAndMessaging::{GetAncestor, GetClassNameW, GetForegroundWindow, GetGUIThreadInfo, GetWindowThreadProcessId, IsChild, GA_ROOTOWNER, GUITHREADINFO, GUI_INMENUMODE};

    let Some(fenetre) = poignee(app) else { return json!({ "erreur": "aucune fenêtre n'est ouverte" }) };
    let nom = |bureau: HDESK| {
        let mut signes = [0u16; 256];
        let lu = unsafe { GetUserObjectInformationW(HANDLE(bureau.0), UOI_NAME, Some(signes.as_mut_ptr().cast()), u32::try_from(std::mem::size_of_val(&signes)).unwrap_or(0), None) };
        lu.ok().map(|()| String::from_utf16_lossy(&signes).trim_end_matches('\0').to_string())
    };
    // Le bureau de ce programme, et celui qui reçoit le clavier : un essai lancé sur un bureau à part n'a pas le second.
    let ici = unsafe { GetThreadDesktop(GetCurrentThreadId()) }.ok().and_then(nom);
    let a_l_ecran = unsafe { OpenInputDesktop(DESKTOP_CONTROL_FLAGS(0), false, DESKTOP_READOBJECTS) }.ok().and_then(|bureau| {
        let nomme = nom(bureau);
        let _ = unsafe { CloseDesktop(bureau) };
        nomme
    });
    let vide = GUITHREADINFO { cbSize: u32::try_from(std::mem::size_of::<GUITHREADINFO>()).unwrap_or(0), ..Default::default() };
    let (mut fil, mut premier_plan) = (vide, vide);
    let menu = unsafe { GetGUIThreadInfo(GetWindowThreadProcessId(fenetre, None), &mut fil) }.is_ok() && fil.flags.contains(GUI_INMENUMODE);
    // Qui a le clavier, au premier plan : la page est une fenêtre de WebView2, fille de celle de Pécule.
    let page = unsafe { GetGUIThreadInfo(0, &mut premier_plan) }.is_ok() && unsafe { IsChild(fenetre, premier_plan.hwndFocus) }.as_bool();
    // Quand une autre fenêtre est devant, ce qu'elle est : sa classe, et si elle tient à celle de Pécule — la
    // recherche dans la page de WebView2 est une fenêtre à elle, posée sur celle de l'appli.
    let devant = unsafe { GetForegroundWindow() };
    let autre = (devant != fenetre && !devant.is_invalid()).then(|| {
        let mut signes = [0u16; 128];
        let lus = usize::try_from(unsafe { GetClassNameW(devant, &mut signes) }).unwrap_or(0);
        json!({ "classe": String::from_utf16_lossy(&signes[..lus]), "a_pecule": unsafe { GetAncestor(devant, GA_ROOTOWNER) } == fenetre })
    });
    // Le clavier de la personne, tel que la coque le lit pour ses raccourcis : la touche qui écrit « - », les chiffres.
    let lu = crate::clavier_de_la_personne();
    json!({ "bureau": ici.is_some() && ici == a_l_ecran, "devant": devant == fenetre, "page": page, "menu": menu, "autre": autre, "moins": lu.moins.map(|(code, maj)| json!([code, maj])), "chiffres_avec_maj": lu.chiffres_avec_maj })
}

/// Dépose un fichier sur la page de Pécule, comme une main le tire d'un dossier. Windows ne joue un glisser-déposer
/// que bouton de souris tenu, et n'en remet les mouvements qu'au fil qui a reçu le bouton pressé : la recette pose
/// donc à côté du point visé une fenêtre de quelques points — le « dossier » d'où part le fichier —, y presse le
/// bouton de la souris de la machine, puis c'est Windows qui joue (`DoDragDrop`) pendant que la souris est amenée
/// au-dessus de la page, y reste deux secondes — le temps que la page dise si elle prend le fichier — et lâche.
/// Windows trouve alors la fenêtre sous la souris et parle à la cible qu'elle a inscrite, celle de WebView2 si la
/// coque la lui a laissée. Rend ce que Windows en dit : lâché ou non, et l'effet que la cible a rendu (0 : elle n'en
/// a pas voulu). La fenêtre de Pécule reprend ensuite le devant.
#[cfg(windows)]
fn deposer(app: &AppHandle, chemin: &str, sur: (f64, f64)) -> Value {
    use windows::Win32::UI::WindowsAndMessaging::SetForegroundWindow;

    let etat = clavier(app);
    if etat["devant"] != json!(true) || etat["bureau"] != json!(true) {
        return json!({ "ok": false, "raison": "la fenêtre de Pécule n'est pas devant, sur le bureau à l'écran", "clavier": etat });
    }
    let Some(point) = point_de_la_page(app, sur) else { return json!({ "erreur": "la fenêtre ne dit pas où elle est" }) };
    let Some(principale) = poignee(app) else { return json!({ "erreur": "aucune fenêtre n'est ouverte" }) };
    let chemin = chemin.to_string();
    let (envoi, reception) = channel();
    let (fil_dit, fil_lu) = channel();
    std::thread::spawn(move || {
        let _ = fil_dit.send(unsafe { windows::Win32::System::Threading::GetCurrentThreadId() });
        let _ = envoi.send(depot::jouer(&chemin, point));
    });
    let rendu = match reception.recv_timeout(Duration::from_secs(20)) {
        Ok(rendu) => rendu,
        Err(_) => {
            // Le glisser-déposer n'a pas rendu la main : son fil reçoit de quoi l'abandonner.
            if let Ok(fil) = fil_lu.try_recv() {
                use windows::Win32::Foundation::{LPARAM, WPARAM};
                use windows::Win32::UI::WindowsAndMessaging::{PostThreadMessageW, WM_QUIT};
                let _ = unsafe { PostThreadMessageW(fil, WM_QUIT, WPARAM(0), LPARAM(0)) };
            }
            json!({ "ok": false, "raison": "le glisser-déposer de Windows n'a pas abouti en vingt secondes", "point": [point.0, point.1] })
        }
    };
    // Le « dossier » avait pris le devant, comme l'Explorateur d'où l'on tire un fichier : Pécule le reprend.
    let _ = unsafe { SetForegroundWindow(principale) };
    rendu
}

/// Un point de la page de Pécule, donné en parts de sa largeur et de sa hauteur, dans les pixels de l'écran.
#[cfg(windows)]
fn point_de_la_page(app: &AppHandle, sur: (f64, f64)) -> Option<(i32, i32)> {
    let fenetre = app.get_webview_window(crate::PRINCIPALE)?;
    let (coin, taille) = (fenetre.inner_position().ok()?, fenetre.inner_size().ok()?);
    Some((coin.x + (f64::from(taille.width) * sur.0) as i32, coin.y + (f64::from(taille.height) * sur.1) as i32))
}

/// Un clic de la souris de la machine sur la page — le bouton droit ouvre le menu du clic droit, comme d'une main ;
/// « precedent » et « suivant » sont les boutons du pouce, qui mènent à la page d'avant et à celle d'après.
/// Seulement si la fenêtre de Pécule est devant, sur le bureau à l'écran : le clic ne peut arriver qu'à elle.
#[cfg(windows)]
fn cliquer(app: &AppHandle, bouton: &str, sur: (f64, f64)) -> Value {
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        SendInput, INPUT, INPUT_0, INPUT_MOUSE, MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP, MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP, MOUSEEVENTF_XDOWN, MOUSEEVENTF_XUP, MOUSEINPUT,
    };
    use windows::Win32::UI::WindowsAndMessaging::SetCursorPos;

    // Les deux boutons du pouce : XBUTTON1 (la page d'avant) et XBUTTON2 (celle d'après).
    let (presse, leve, lequel) = match bouton {
        "gauche" => (MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP, 0),
        "droit" => (MOUSEEVENTF_RIGHTDOWN, MOUSEEVENTF_RIGHTUP, 0),
        "precedent" => (MOUSEEVENTF_XDOWN, MOUSEEVENTF_XUP, 1),
        "suivant" => (MOUSEEVENTF_XDOWN, MOUSEEVENTF_XUP, 2),
        _ => return json!({ "erreur": "ce bouton de la souris n'est pas connu" }),
    };
    let etat = clavier(app);
    if etat["devant"] != json!(true) || etat["bureau"] != json!(true) {
        return json!({ "ok": false, "raison": "la fenêtre de Pécule n'est pas devant, sur le bureau à l'écran", "clavier": etat });
    }
    let Some(point) = point_de_la_page(app, sur) else { return json!({ "erreur": "la fenêtre ne dit pas où elle est" }) };
    if unsafe { SetCursorPos(point.0, point.1) }.is_err() {
        return json!({ "ok": false, "raison": "la souris ne se laisse pas amener sur la page" });
    }
    std::thread::sleep(Duration::from_millis(80));
    let geste = |drapeaux| INPUT { r#type: INPUT_MOUSE, Anonymous: INPUT_0 { mi: MOUSEINPUT { dx: 0, dy: 0, mouseData: lequel, dwFlags: drapeaux, time: 0, dwExtraInfo: 0 } } };
    let partis = unsafe { SendInput(&[geste(presse), geste(leve)], i32::try_from(std::mem::size_of::<INPUT>()).unwrap_or(0)) };
    json!({ "ok": partis == 2, "point": [point.0, point.1] })
}

/// La molette de la souris de la machine, tournée sur la page — « Ctrl » tenu, elle change la taille de l'affichage.
/// Seulement si la fenêtre de Pécule est devant, sur le bureau à l'écran : le geste ne peut arriver qu'à elle. La
/// touche tenue est toujours relâchée.
#[cfg(windows)]
fn tourner(app: &AppHandle, crans: i32, ctrl: bool, sur: (f64, f64)) -> Value {
    use windows::Win32::UI::Input::KeyboardAndMouse::{SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, INPUT_MOUSE, KEYBDINPUT, KEYBD_EVENT_FLAGS, KEYEVENTF_KEYUP, MOUSEEVENTF_WHEEL, MOUSEINPUT, VK_CONTROL};
    use windows::Win32::UI::WindowsAndMessaging::SetCursorPos;

    let etat = clavier(app);
    if etat["devant"] != json!(true) || etat["bureau"] != json!(true) {
        return json!({ "ok": false, "raison": "la fenêtre de Pécule n'est pas devant, sur le bureau à l'écran", "clavier": etat });
    }
    let Some(point) = point_de_la_page(app, sur) else { return json!({ "erreur": "la fenêtre ne dit pas où elle est" }) };
    if unsafe { SetCursorPos(point.0, point.1) }.is_err() {
        return json!({ "ok": false, "raison": "la souris ne se laisse pas amener sur la page" });
    }
    std::thread::sleep(Duration::from_millis(80));
    let envoyer = |entree: INPUT| unsafe { SendInput(&[entree], i32::try_from(std::mem::size_of::<INPUT>()).unwrap_or(0)) == 1 };
    let touche = |levee: bool| INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: VK_CONTROL, wScan: 0, dwFlags: KEYBD_EVENT_FLAGS(if levee { KEYEVENTF_KEYUP.0 } else { 0 }), time: 0, dwExtraInfo: 0 } },
    };
    // Un cran vaut 120 (WHEEL_DELTA), positif vers le haut ; Windows le lit comme un nombre signé.
    let tour = u32::from_ne_bytes((crans * 120).to_ne_bytes());
    let cran = INPUT { r#type: INPUT_MOUSE, Anonymous: INPUT_0 { mi: MOUSEINPUT { dx: 0, dy: 0, mouseData: tour, dwFlags: MOUSEEVENTF_WHEEL, time: 0, dwExtraInfo: 0 } } };
    let tenue = ctrl && envoyer(touche(false));
    if ctrl {
        std::thread::sleep(Duration::from_millis(60));
    }
    let tourne = (!ctrl || tenue) && envoyer(cran);
    std::thread::sleep(Duration::from_millis(120));
    let rendue = !tenue || envoyer(touche(true));
    json!({ "ok": tourne && rendue, "point": [point.0, point.1], "ctrl": tenue })
}

#[cfg(windows)]
mod depot {
    use std::time::{Duration, Instant};

    use serde_json::{json, Value};
    use windows::core::{implement, w, BOOL, HRESULT, HSTRING};
    use windows::Win32::Foundation::{DRAGDROP_S_CANCEL, DRAGDROP_S_DROP, DRAGDROP_S_USEDEFAULTCURSORS, HWND, S_OK};
    use windows::Win32::System::Com::IDataObject;
    use windows::Win32::System::Ole::{DoDragDrop, IDropSource, IDropSource_Impl, OleInitialize, OleUninitialize, DROPEFFECT, DROPEFFECT_COPY, DROPEFFECT_LINK, DROPEFFECT_NONE};
    use windows::Win32::System::SystemServices::{MK_LBUTTON, MODIFIERKEYS_FLAGS, SS_NOTIFY};
    use windows::Win32::UI::Input::KeyboardAndMouse::{SendInput, INPUT, INPUT_0, INPUT_MOUSE, MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP, MOUSEINPUT, MOUSE_EVENT_FLAGS};
    use windows::Win32::UI::Shell::{BHID_DataObject, IShellItem, SHCreateItemFromParsingName};
    use windows::Win32::UI::WindowsAndMessaging::{CreateWindowExW, DestroyWindow, DispatchMessageW, PeekMessageW, SetCursorPos, SetForegroundWindow, MSG, PM_REMOVE, WINDOW_STYLE, WM_LBUTTONDOWN, WS_EX_TOOLWINDOW, WS_EX_TOPMOST, WS_POPUP, WS_VISIBLE};

    /// Le temps de survol avant de lâcher : la page a reçu l'entrée et le survol, et a dit si elle prend le fichier.
    const SURVOL: Duration = Duration::from_millis(2_000);
    /// Passé ce délai, la source abandonne d'elle-même : un essai ne laisse pas un fichier pendu à la souris.
    const ABANDON: Duration = Duration::from_secs(12);
    /// Le « dossier » d'où part le fichier : son côté, et son écart au point visé, en pixels.
    const COTE: i32 = 14;
    const ECART: i32 = 70;
    /// Le nombre de pas de la souris entre le dossier et le point visé.
    const PAS: i32 = 12;

    /// La source du glisser-déposer : elle tient le fichier tant que le bouton est tenu, et le lâche avec lui.
    #[implement(IDropSource)]
    struct Source {
        depuis: Instant,
    }

    impl IDropSource_Impl for Source_Impl {
        fn QueryContinueDrag(&self, fescapepressed: BOOL, grfkeystate: MODIFIERKEYS_FLAGS) -> HRESULT {
            if fescapepressed.as_bool() || self.depuis.elapsed() >= ABANDON {
                return DRAGDROP_S_CANCEL;
            }
            if grfkeystate.0 & MK_LBUTTON.0 == 0 {
                return DRAGDROP_S_DROP;
            }
            S_OK
        }

        fn GiveFeedback(&self, _: DROPEFFECT) -> HRESULT {
            DRAGDROP_S_USEDEFAULTCURSORS
        }
    }

    /// Le bouton gauche de la souris de la machine, pressé ou lâché là où elle est.
    fn bouton(geste: MOUSE_EVENT_FLAGS) -> bool {
        let entree = INPUT { r#type: INPUT_MOUSE, Anonymous: INPUT_0 { mi: MOUSEINPUT { dx: 0, dy: 0, mouseData: 0, dwFlags: geste, time: 0, dwExtraInfo: 0 } } };
        unsafe { SendInput(&[entree], i32::try_from(std::mem::size_of::<INPUT>()).unwrap_or(0)) == 1 }
    }

    /// Remet à leurs fenêtres les messages de ce fil, jusqu'à celui qu'on attend ou jusqu'au délai.
    fn relever(limite: Duration, attendu: impl Fn(&MSG) -> bool) -> bool {
        let debut = Instant::now();
        let mut message = MSG::default();
        loop {
            while unsafe { PeekMessageW(&mut message, None, 0, 0, PM_REMOVE) }.as_bool() {
                let vu = attendu(&message);
                unsafe { DispatchMessageW(&message) };
                if vu {
                    return true;
                }
            }
            if debut.elapsed() >= limite {
                return false;
            }
            std::thread::sleep(Duration::from_millis(10));
        }
    }

    pub fn jouer(chemin: &str, point: (i32, i32)) -> Value {
        if let Err(e) = unsafe { OleInitialize(None) } {
            return json!({ "ok": false, "raison": format!("OLE ne s'ouvre pas : {e}") });
        }
        let rendu = tirer(chemin, point);
        unsafe { OleUninitialize() };
        let mut rendu = rendu.unwrap_or_else(|e| json!({ "ok": false, "raison": e.to_string() }));
        rendu["point"] = json!([point.0, point.1]);
        rendu
    }

    fn tirer(chemin: &str, point: (i32, i32)) -> windows::core::Result<Value> {
        // Ce que l'Explorateur donne d'un fichier qu'on tire : son objet de données, tous formats.
        let fichier: IShellItem = unsafe { SHCreateItemFromParsingName(&HSTRING::from(chemin), None) }?;
        let donnees: IDataObject = unsafe { fichier.BindToHandler(None, &BHID_DataObject) }?;
        // Le « dossier » : une fenêtre de ce fil, à côté du point visé, qui prend le devant comme l'Explorateur
        // d'où l'on tire un fichier. C'est elle qui reçoit le bouton pressé : ce fil suit alors la souris jusqu'à
        // ce qu'il soit lâché, où qu'elle aille.
        let depart = (point.0 - ECART, point.1 - ECART);
        let dossier = unsafe { CreateWindowExW(WS_EX_TOOLWINDOW | WS_EX_TOPMOST, w!("STATIC"), None, WS_POPUP | WS_VISIBLE | WINDOW_STYLE(SS_NOTIFY.0), depart.0 - COTE / 2, depart.1 - COTE / 2, COTE, COTE, None, None, None, None) }?;
        let rendu = saisir_et_tirer(dossier, &donnees, depart, point);
        let _ = unsafe { DestroyWindow(dossier) };
        Ok(rendu)
    }

    fn saisir_et_tirer(dossier: HWND, donnees: &IDataObject, depart: (i32, i32), point: (i32, i32)) -> Value {
        let devant = unsafe { SetForegroundWindow(dossier) }.as_bool();
        let _ = unsafe { SetCursorPos(depart.0, depart.1) };
        relever(Duration::from_millis(200), |_| false);
        if !bouton(MOUSEEVENTF_LEFTDOWN) {
            return json!({ "ok": false, "lache": false, "raison": "le bouton de la souris ne se laisse pas presser" });
        }
        if !relever(Duration::from_secs(3), |message| message.message == WM_LBUTTONDOWN && message.hwnd == dossier) {
            bouton(MOUSEEVENTF_LEFTUP);
            return json!({ "ok": false, "lache": false, "raison": "le bouton pressé n'est pas arrivé à la source du glisser-déposer", "devant": devant });
        }
        // La main : elle amène le fichier au-dessus de la page, pas à pas, l'y tient en bougeant d'un rien — la
        // cible revoit le survol —, puis le lâche. Quoi que fasse Windows entre-temps, le bouton est lâché.
        let main = std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(300));
            for pas in 1..=PAS {
                let _ = unsafe { SetCursorPos(depart.0 + (point.0 - depart.0) * pas / PAS, depart.1 + (point.1 - depart.1) * pas / PAS) };
                std::thread::sleep(Duration::from_millis(40));
            }
            let debut = Instant::now();
            let mut tour = 0;
            while debut.elapsed() < SURVOL {
                tour += 1;
                let _ = unsafe { SetCursorPos(point.0 + tour % 2, point.1) };
                std::thread::sleep(Duration::from_millis(100));
            }
            bouton(MOUSEEVENTF_LEFTUP)
        });
        let source: IDropSource = Source { depuis: Instant::now() }.into();
        let mut effet = DROPEFFECT_NONE;
        let fin = unsafe { DoDragDrop(donnees, &source, DROPEFFECT_COPY | DROPEFFECT_LINK, &mut effet) };
        let relache = main.join().unwrap_or(false);
        json!({ "ok": fin == DRAGDROP_S_DROP && effet != DROPEFFECT_NONE, "lache": fin == DRAGDROP_S_DROP, "effet": effet.0, "fin": format!("{:#x}", fin.0), "devant": devant, "relache": relache })
    }
}

/// Frappe une touche dans la fenêtre de Pécule, sous Windows : celle qu'on écrit (« Alt+L », « Escape »), ou le
/// raccourci d'un élément de la barre de menus, désigné par son menu et son titre. Au clavier de la machine quand
/// l'essai le demande (`reelle`) et que la touche ne peut arriver qu'à Pécule — sa fenêtre déjà devant, ou une
/// fenêtre qui tient à elle (le dialogue d'impression de WebView2, qu'« Échap » referme), sur le bureau
/// que l'écran montre : la page la reçoit alors comme d'une main, et WebView2 l'annonce à la coque. Sinon — sur
/// l'ordinateur de quelqu'un qui travaille à autre chose, l'essai ne lui prend pas son clavier — la touche suit le
/// chemin que la coque donne à une touche annoncée (`touche_frappee`), sans passer par la page. La réponse dit
/// lequel des deux chemins a servi. Dans une autre fenêtre que celle de Pécule (un document, la banque), la coque ne
/// prend que ce qui vaut pour elle seule : la fermer, le plein écran (`touche_d_une_autre_fenetre`).
#[cfg(windows)]
fn frapper(app: &AppHandle, quoi: &Value, reelle: bool, label: &str) -> Value {
    use crate::menus::Piece;
    use windows::Win32::UI::Input::KeyboardAndMouse::{MapVirtualKeyW, SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYBD_EVENT_FLAGS, KEYEVENTF_EXTENDEDKEY, KEYEVENTF_KEYUP, MAPVK_VK_TO_VSC, VIRTUAL_KEY, VK_CONTROL, VK_MENU, VK_SHIFT};

    let ecrit = match (quoi.as_str(), quoi[0].as_str(), quoi[1].as_str()) {
        (Some(ecrit), _, _) => ecrit.to_string(),
        // Le raccourci de l'élément qui porte ce titre, à sa place dans la description de la barre.
        (None, Some(menu), Some(element)) => {
            let lue = barre_de_fenetre(app);
            let place = lue["menus"].as_array().and_then(|menus| {
                let rang = menus.iter().position(|m| m["titre"] == menu)?;
                Some((rang, menus[rang]["elements"].as_array()?.iter().position(|e| e["titre"] == element)?))
            });
            let Some((rang, place)) = place else { return json!({ "erreur": "cet élément n'est pas dans la barre de menus" }) };
            match crate::menus::barre_de_fenetre(&crate::menus::ecrans()).get(rang).and_then(|(_, pieces)| pieces.get(place)) {
                Some(Piece::Element(_, _, Some(raccourci))) => raccourci.clone(),
                _ => return json!({ "erreur": "cet élément n'a pas de raccourci" }),
            }
        }
        _ => return json!({ "erreur": "frappe illisible" }),
    };
    let Some(touche) = crate::menus::touche(&ecrit) else { return json!({ "erreur": "ce raccourci ne se lit pas", "touche": ecrit }) };
    let ou = clavier(app);
    // { "fenetre": "document-1" } : la touche est frappée dans cette fenêtre-là — au clavier de la machine si elle
    // est au premier plan du bureau que l'écran montre, par le chemin que la coque donne à ses touches sinon.
    if label != crate::PRINCIPALE {
        if !reelle || crate::fenetre_devant(app) != (Some(label.to_string()), true) || ou["bureau"] != json!(true) {
            let prise = crate::touche_d_une_autre_fenetre(app, label, touche, false);
            return json!({ "ok": true, "touche": ecrit, "chemin": "celui de la coque, suivi par la recette", "prise": prise, "fenetre": label });
        }
    } else {
        let a_pecule = ou["devant"] == json!(true) || ou["autre"]["a_pecule"] == json!(true);
        if !reelle || !a_pecule || ou["bureau"] != json!(true) {
            let prise = crate::touche_frappee(app, touche, false) != crate::Prise::Non;
            return json!({ "ok": true, "touche": ecrit, "chemin": "celui de la coque, suivi par la recette", "prise": prise, "clavier": ou });
        }
    }
    let une = |code: VIRTUAL_KEY, levee: bool| {
        // Les flèches et leurs voisines sont des touches « étendues » : sans cela, Windows y lit le pavé numérique.
        let etendue = matches!(code.0, 0x21..=0x28 | 0x2D | 0x2E);
        let drapeaux = KEYBD_EVENT_FLAGS(if etendue { KEYEVENTF_EXTENDEDKEY.0 } else { 0 } | if levee { KEYEVENTF_KEYUP.0 } else { 0 });
        let place = u16::try_from(unsafe { MapVirtualKeyW(code.0.into(), MAPVK_VK_TO_VSC) }).unwrap_or(0);
        INPUT { r#type: INPUT_KEYBOARD, Anonymous: INPUT_0 { ki: KEYBDINPUT { wVk: code, wScan: place, dwFlags: drapeaux, time: 0, dwExtraInfo: 0 } } }
    };
    // Les touches tenues, la touche frappée puis relâchée, les touches tenues relâchées : d'un seul envoi.
    let tenues: Vec<VIRTUAL_KEY> = [(touche.ctrl, VK_CONTROL), (touche.maj, VK_SHIFT), (touche.alt, VK_MENU)].into_iter().filter(|(tenue, _)| *tenue).map(|(_, code)| code).collect();
    let mut suite: Vec<INPUT> = tenues.iter().map(|code| une(*code, false)).collect();
    suite.extend([une(VIRTUAL_KEY(touche.code), false), une(VIRTUAL_KEY(touche.code), true)]);
    suite.extend(tenues.iter().rev().map(|code| une(*code, true)));
    let parties = unsafe { SendInput(&suite, i32::try_from(std::mem::size_of::<INPUT>()).unwrap_or(0)) };
    json!({ "ok": usize::try_from(parties).is_ok_and(|n| n == suite.len()), "touche": ecrit, "chemin": "le clavier de la machine", "clavier": ou })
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
/// Sous Linux, c'est l'icône de la fenêtre, que le bureau montre où il montre celle d'une fenêtre.
#[cfg(target_os = "linux")]
fn icone_du_dock(app: &AppHandle) -> Result<Vec<u8>, String> {
    crate::linux::icone_posee(app)
}
#[cfg(not(any(target_os = "macos", windows, target_os = "linux")))]
fn icone_du_dock(_: &AppHandle) -> Result<Vec<u8>, String> {
    Err("icône de l'appli : sur Mac, sous Windows et sous Linux seulement".into())
}

/// Sous Linux, le serveur d'affichage de la session — « x11 » ou « wayland » : ce qu'un essai peut jouer et lire d'une
/// fenêtre en dépend (sa place, son état réduit, un glisser fabriqué). Ailleurs, rien.
#[cfg(target_os = "linux")]
fn affichage() -> Option<&'static str> {
    crate::linux::affichage()
}
#[cfg(not(target_os = "linux"))]
fn affichage() -> Option<&'static str> {
    None
}

/// Sous Linux, le moteur de la fenêtre accélère-t-il ce qu'il dessine ? Là où il s'en passe — une carte dont il
/// refuse le pilote, un réglage de la session —, la coque retire à ses pages le fondu entre deux écrans, qui y
/// arrêterait l'appli (`linux::sans_fondu`) : un essai contrôle l'un par l'autre. Ailleurs, rien.
#[cfg(target_os = "linux")]
fn acceleree() -> Option<bool> {
    crate::linux::acceleree()
}
#[cfg(not(target_os = "linux"))]
fn acceleree() -> Option<bool> {
    None
}

/// La fenêtre est-elle celle que le système tient pour active. Sous Linux, ce que le bureau en dit à GDK
/// (`linux::est_active`) : sous Wayland, c'est à cela qu'un essai lit une fenêtre réduite, puis revenue. Sous X11,
/// cet état est vrai de plus d'une fenêtre à la fois (relevé le 10/12/2026 sous openbox, la fenêtre de Pécule et
/// celle d'un document) : il ne dit pas laquelle est devant — `devant`, plus bas.
#[cfg(target_os = "linux")]
fn active(fenetre: &WebviewWindow) -> bool {
    crate::linux::est_active(fenetre).unwrap_or(false)
}
#[cfg(not(target_os = "linux"))]
fn active(fenetre: &WebviewWindow) -> bool {
    fenetre.is_focused().unwrap_or(false)
}

/// Sous Linux : la fenêtre est-elle la dernière que le bureau a mise devant (`linux::devant`) — celle à qui vaut un
/// geste de la barre de menus. Ailleurs, la question se pose au système, et l'état n'en dit rien.
#[cfg(target_os = "linux")]
fn devant(label: &str) -> Option<bool> {
    Some(crate::linux::devant().as_deref() == Some(label))
}
#[cfg(not(target_os = "linux"))]
fn devant(_: &str) -> Option<bool> {
    None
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
/// Sous Linux, c'est WebKitGTK qui rend l'image de la page, sur une surface en mémoire : pas de capture d'écran non
/// plus — la même sous X11 et sous Wayland, où une appli ne lit pas l'écran.
#[cfg(target_os = "linux")]
fn capturer(fenetre: &WebviewWindow, fichier: PathBuf) -> Result<(), String> {
    use webkit2gtk::{SnapshotOptions, SnapshotRegion, WebViewExt};

    let (envoi, reception) = channel::<Result<Vec<u8>, String>>();
    fenetre
        .with_webview(move |webview| {
            webview.inner().snapshot(SnapshotRegion::Visible, SnapshotOptions::NONE, gtk::gio::Cancellable::NONE, move |rendu| {
                let png = rendu.map_err(|e| e.to_string()).and_then(|surface| {
                    let image = gtk::cairo::ImageSurface::try_from(surface).map_err(|_| "WebKit n'a pas rendu une image".to_string())?;
                    let points = gtk::gdk::pixbuf_get_from_surface(&image, 0, 0, image.width(), image.height()).ok_or("image illisible")?;
                    points.save_to_bufferv("png", &[]).map_err(|e| e.to_string())
                });
                let _ = envoi.send(png);
            });
        })
        .map_err(|e| e.to_string())?;
    let png = reception.recv_timeout(Duration::from_secs(10)).map_err(|_| "la page ne s'est pas laissé capturer".to_string())??;
    std::fs::write(fichier, png).map_err(|e| e.to_string())
}
