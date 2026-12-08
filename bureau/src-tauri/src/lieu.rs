// Où vit le Pécule que montre la fenêtre. « Sur cet ordinateur » : la coque lance sa base et son serveur, et les
// données sont dans son dossier. « En ligne » : la fenêtre s'ouvre sur un Pécule installé sur un serveur — rien n'est
// lancé ni gardé ici, hormis le choix lui-même. Jamais les deux à la fois : il n'y a ni copie ni synchronisation, et
// passer de l'un à l'autre se fait par une sauvegarde puis sa restauration.
//
// Règles pures : l'adresse qu'on accepte, ce qui est gardé du choix, et à quoi se reconnaît un Pécule.
use std::net::IpAddr;
use std::path::{Path, PathBuf};

use serde_json::{json, Value};
use tauri::Url;

#[derive(Debug, Clone, PartialEq)]
pub enum Lieu {
    Local,
    EnLigne(Url),
}

/// Le nom sous lequel un serveur se dit à l'écran : son hôte, avec son port s'il n'est pas celui d'usage.
pub fn nom_du_serveur(adresse: &Url) -> String {
    let hote = adresse.host_str().unwrap_or("");
    adresse.port().map_or_else(|| hote.to_string(), |port| format!("{hote}:{port}"))
}

/// Pourquoi une adresse saisie n'est pas retenue.
#[derive(Debug, PartialEq, Clone, Copy)]
pub enum Refus {
    /// Rien qui ressemble à une adresse.
    Illisible,
    /// En clair vers un serveur hors de la maison : le mot de passe et les données y circuleraient à découvert.
    EnClair,
}

/// Un nom ou une adresse qui ne sort pas de la maison : la machine elle-même, le réseau local, un nom « .local ».
fn dans_la_maison(hote: &str) -> bool {
    let hote = hote.trim_start_matches('[').trim_end_matches(']').to_ascii_lowercase();
    if hote == "localhost" || hote.ends_with(".local") || hote.ends_with(".lan") || hote.ends_with(".home.arpa") {
        return true;
    }
    match hote.parse::<IpAddr>() {
        Ok(IpAddr::V4(ip)) => ip.is_loopback() || ip.is_private() || ip.is_link_local(),
        Ok(IpAddr::V6(ip)) => ip.is_loopback() || (ip.segments()[0] & 0xfe00) == 0xfc00 || (ip.segments()[0] & 0xffc0) == 0xfe80,
        Err(_) => false,
    }
}

/// L'adresse d'un Pécule en ligne, telle qu'on la garde : son origine seule (ni chemin, ni réglages, ni identifiants).
/// Sans « https:// » devant, c'est https ; le http n'est admis que pour un serveur de la maison.
pub fn adresse_admise(saisie: &str) -> Result<Url, Refus> {
    let saisie = saisie.trim();
    if saisie.is_empty() || saisie.len() > 300 || saisie.chars().any(|c| c.is_whitespace() || c.is_control()) {
        return Err(Refus::Illisible);
    }
    let complete = if saisie.contains("://") { saisie.to_string() } else { format!("https://{saisie}") };
    let lue = Url::parse(&complete).map_err(|_| Refus::Illisible)?;
    let hote = lue.host_str().filter(|h| !h.is_empty()).ok_or(Refus::Illisible)?;
    if !lue.username().is_empty() || lue.password().is_some() {
        return Err(Refus::Illisible);
    }
    match lue.scheme() {
        "https" => {}
        "http" if dans_la_maison(hote) => {}
        "http" => return Err(Refus::EnClair),
        _ => return Err(Refus::Illisible),
    }
    let port = lue.port().map(|p| format!(":{p}")).unwrap_or_default();
    Url::parse(&format!("{}://{hote}{port}/", lue.scheme())).map_err(|_| Refus::Illisible)
}

/// Un serveur peut renvoyer vers son adresse définitive : le https, ou son nom avec (ou sans) « www. ». C'est le même
/// serveur. Vers un autre nom, c'est un autre site : la fenêtre n'y reste pas.
pub fn meme_serveur(donnee: &Url, arrivee: &Url) -> bool {
    let nu = |u: &Url| u.host_str().unwrap_or("").trim_start_matches("www.").to_ascii_lowercase();
    !nu(donnee).is_empty() && nu(donnee) == nu(arrivee)
}

/// À quoi se reconnaît un Pécule : ce que rend sa route de santé (`GET /api/health` : « ok » et « phase »).
pub fn est_un_pecule(sante: &str) -> bool {
    serde_json::from_str::<Value>(sante).is_ok_and(|v| v["ok"].is_boolean() && v["phase"].is_string())
}

const FICHIER: &str = "fenetre.json";
/// Ce que la fenêtre garde encore dans le dossier des données sous Windows, tant qu'elle est ouverte : son verrou et
/// l'annonce qui permet à un second lancement de la joindre (`instance.rs`).
pub const VERROU: &str = "instance.verrou";
pub const ANNONCE: &str = "instance.json";

/// Qui complète `fenetre.json` le relit d'abord en entier : une écriture à la fois dans l'appli, ou deux fils qui
/// gardent chacun leur réglage au même instant (le choix du lieu, la taille de la fenêtre, la dernière notification
/// relevée) se le feraient perdre.
pub static ECRITURE: std::sync::Mutex<()> = std::sync::Mutex::new(());

fn retenu(dossier: &Path) -> serde_json::Map<String, Value> {
    std::fs::read_to_string(dossier.join(FICHIER)).ok().and_then(|texte| serde_json::from_str::<Value>(&texte).ok()).and_then(|v| v.as_object().cloned()).unwrap_or_default()
}

/// Le choix gardé d'une ouverture à l'autre (`fenetre.json`) ; rien tant qu'il n'a pas été fait.
pub fn lieu_garde(dossier: &Path) -> Option<Lieu> {
    let tout = retenu(dossier);
    match tout.get("lieu").and_then(Value::as_str) {
        Some("local") => Some(Lieu::Local),
        Some("en-ligne") => tout.get("serveur").and_then(Value::as_str).and_then(|s| adresse_admise(s).ok()).map(Lieu::EnLigne),
        _ => None,
    }
}

pub fn garder_lieu(dossier: &Path, lieu: Option<&Lieu>) {
    let _une_a_la_fois = ECRITURE.lock().unwrap_or_else(|e| e.into_inner());
    let mut tout = retenu(dossier);
    match lieu {
        Some(Lieu::Local) => {
            tout.insert("lieu".into(), json!("local"));
            tout.remove("serveur");
        }
        Some(Lieu::EnLigne(adresse)) => {
            tout.insert("lieu".into(), json!("en-ligne"));
            tout.insert("serveur".into(), json!(adresse.as_str()));
        }
        None => {
            tout.remove("lieu");
            tout.remove("serveur");
        }
    }
    ecrire_prive(dossier, FICHIER, &format!("{}\n", Value::Object(tout)));
}

/// Les adresses de Pécule où la fenêtre ne se rouvre pas : ce qui n'est pas un écran (`/api`) et les pages hors de
/// la coquille de l'appli — la connexion, l'inscription, l'accord donné à un assistant ou à la fenêtre, les pages
/// publiques, la présentation de bienvenue, que l'appli rouvre d'elle-même quand il le faut (src/client/app.tsx :
/// un test compare).
pub const SANS_RETOUR: [&str; 8] = ["/api", "/connexion", "/inscription", "/autoriser", "/ouvrir-appli", "/confidentialite", "/conditions", "/bienvenue"];

/// L'écran d'une adresse de Pécule, tel qu'il se garde pour la prochaine ouverture : son chemin seul — ni le filtre
/// ni la fiche ouverte, qui ne valent que pour l'instant. Rien pour une adresse d'où l'on ne repart pas
/// (`SANS_RETOUR`) ou qui n'est pas un chemin de Pécule.
pub fn ecran_valable(chemin: &str) -> Option<String> {
    let chemin = chemin.split(['?', '#']).next().unwrap_or("");
    let lisible = chemin.starts_with('/') && !chemin.starts_with("//") && chemin.len() <= 200 && !chemin.chars().any(|c| c.is_control() || c == '\\');
    let sans_retour = SANS_RETOUR.iter().any(|hors| chemin == *hors || chemin.strip_prefix(hors).is_some_and(|suite| suite.starts_with('/')));
    (lisible && !sans_retour).then(|| chemin.to_string())
}

/// Le nom sous lequel un lieu est écrit à côté de son écran : un écran ne vaut que pour le Pécule où on l'a quitté.
fn nom_du_lieu(lieu: &Lieu) -> String {
    match lieu {
        Lieu::Local => "local".to_string(),
        Lieu::EnLigne(adresse) => adresse.as_str().to_string(),
    }
}

/// L'écran où la fenêtre était la dernière fois sur ce Pécule (`fenetre.json`, clé `ecran`) ; rien s'il n'y en a
/// pas, s'il a été gardé pour un autre Pécule, ou si ce qui est écrit n'est pas un écran.
pub fn ecran_garde(dossier: &Path, lieu: &Lieu) -> Option<String> {
    let tout = retenu(dossier);
    let garde = tout.get("ecran")?;
    if garde.get("ou").and_then(Value::as_str) != Some(nom_du_lieu(lieu).as_str()) {
        return None;
    }
    garde.get("chemin").and_then(Value::as_str).and_then(ecran_valable)
}

/// Garde l'écran où la fenêtre est, pour ce Pécule. Rend ce qui est gardé ; rien si ce n'est pas un écran, et le
/// fichier n'est pas récrit pour l'écran qu'il porte déjà.
pub fn garder_ecran(dossier: &Path, lieu: &Lieu, chemin: &str) -> Option<String> {
    let chemin = ecran_valable(chemin)?;
    let _une_a_la_fois = ECRITURE.lock().unwrap_or_else(|e| e.into_inner());
    let mut tout = retenu(dossier);
    let voulu = json!({ "ou": nom_du_lieu(lieu), "chemin": chemin });
    if tout.get("ecran") != Some(&voulu) {
        tout.insert("ecran".into(), voulu);
        ecrire_prive(dossier, FICHIER, &format!("{}\n", Value::Object(tout)));
    }
    Some(chemin)
}

/// Oublie l'écran gardé pour ce Pécule : celui de l'ordinateur vient d'être effacé, et celui qui le remplacera
/// s'ouvre sur son accueil. L'écran gardé pour un autre Pécule reste.
pub fn oublier_ecran(dossier: &Path, lieu: &Lieu) {
    let _une_a_la_fois = ECRITURE.lock().unwrap_or_else(|e| e.into_inner());
    let mut tout = retenu(dossier);
    if tout.get("ecran").and_then(|garde| garde.get("ou")).and_then(Value::as_str) == Some(nom_du_lieu(lieu).as_str()) {
        tout.remove("ecran");
        ecrire_prive(dossier, FICHIER, &format!("{}\n", Value::Object(tout)));
    }
}

/// Où la fenêtre s'ouvre quand le Pécule de l'ordinateur est prêt. Le superviseur annonce toujours une adresse
/// (`annonce`) : à la première ouverture (`premier`), le lien qui porte le code d'installation — lui seul compte — ;
/// ensuite l'accueil, que remplace l'écran gardé de la dernière fois (`dernier`), s'il y en a un.
pub fn premiere_page(premier: bool, annonce: Option<Url>, dernier: Option<Url>, origine: Url) -> Url {
    if premier {
        return annonce.unwrap_or(origine);
    }
    dernier.or(annonce).unwrap_or(origine)
}

/// Crée un dossier fermé aux autres comptes de l'ordinateur, s'il n'existe pas : c'est celui des données.
pub fn dossier_prive(dossier: &Path) {
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        let _ = std::fs::DirBuilder::new().recursive(true).mode(0o700).create(dossier);
    }
    #[cfg(not(unix))]
    {
        let _ = std::fs::create_dir_all(dossier);
    }
}

/// Écrit un fichier de la fenêtre dans le dossier des données, fermé aux autres comptes lui aussi — et d'une pièce :
/// le contenu est écrit dans un fichier voisin, puis mis à sa place. Qui relit le fichier voit l'ancien contenu ou
/// le nouveau, jamais un fichier vidé, et une coupure en cours d'écriture laisse l'ancien intact.
pub fn ecrire_prive(dossier: &Path, nom: &str, contenu: &str) {
    use std::io::Write;
    use std::sync::atomic::{AtomicU64, Ordering};
    /// Un voisin par écriture : deux écritures du même fichier ne se marchent pas dessus.
    static RANG: AtomicU64 = AtomicU64::new(0);
    dossier_prive(dossier);
    let fichier = dossier.join(nom);
    let voisin = dossier.join(format!(".{nom}.{}-{}.tmp", std::process::id(), RANG.fetch_add(1, Ordering::Relaxed)));
    let ecrire = || -> std::io::Result<()> {
        let mut options = std::fs::OpenOptions::new();
        options.write(true).create(true).truncate(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let mut sortie = options.open(&voisin)?;
        sortie.write_all(contenu.as_bytes())?;
        sortie.sync_all()?;
        std::fs::rename(&voisin, &fichier)
    };
    if ecrire().is_err() {
        let _ = std::fs::remove_file(&voisin);
    }
}

/// Un Pécule a déjà été créé sur cet ordinateur, dans ce dossier : ses réglages y sont.
pub fn installation_locale(dossier: &Path) -> bool {
    dossier.join("reglages").join("pecule.env").is_file()
}

/// Un Pécule tourne-t-il sur ce dossier ? Le superviseur y écrit qui il est (`bureau.json`) tant qu'il vit : lui, sa
/// base et son serveur. Un fichier resté d'un arrêt brutal ne compte pas : ses processus ne répondent plus.
pub fn en_marche(dossier: &Path) -> bool {
    let Some(verrou) = std::fs::read_to_string(dossier.join("bureau.json")).ok().and_then(|texte| serde_json::from_str::<Value>(&texte).ok()) else { return false };
    ["pid", "mysql", "server"].iter().filter_map(|nom| verrou.get(*nom).and_then(Value::as_u64)).any(existe)
}

/// Ce processus existe-t-il, et est-il à nous ? Sous Linux, « /proc » le dit, où il est sur tout Linux — « kill »,
/// l'outil, vient d'un paquet que toute distribution n'installe pas (procps), comme « ps » (`parseLinuxProcess`,
/// src/lib/desktop.ts).
#[cfg(target_os = "linux")]
fn existe(pid: u64) -> bool {
    use std::os::unix::fs::MetadataExt;
    let compte = |chemin: String| std::fs::metadata(chemin).ok().map(|fiche| fiche.uid());
    matches!((compte(format!("/proc/{pid}")), compte("/proc/self".to_string())), (Some(sien), Some(notre)) if sien == notre)
}

/// Ce processus existe-t-il ? Le signal 0 ne fait rien : il dit seulement si le processus existe et s'il est à nous.
#[cfg(all(unix, not(target_os = "linux")))]
fn existe(pid: u64) -> bool {
    std::process::Command::new("/bin/kill").args(["-0", &pid.to_string()]).stderr(std::process::Stdio::null()).status().is_ok_and(|s| s.success())
}

/// Ce processus existe-t-il ? Windows n'a pas de signal : la liste de ses tâches, réduite à ce numéro, le dit — et,
/// faute de réponse, on le tient pour vivant : mieux vaut refuser de déplacer une base que la déplacer en marche.
#[cfg(not(unix))]
fn existe(pid: u64) -> bool {
    use std::os::windows::process::CommandExt;
    let systeme = std::env::var_os("SystemRoot").map(std::path::PathBuf::from).unwrap_or_else(|| "C:\\Windows".into());
    let liste = std::process::Command::new(systeme.join("System32").join("tasklist.exe"))
        .args(["/FI", &format!("PID eq {pid}"), "/FO", "CSV", "/NH"])
        .creation_flags(crate::SANS_FENETRE)
        .stderr(std::process::Stdio::null())
        .output();
    match liste {
        Ok(sortie) if sortie.status.success() => String::from_utf8_lossy(&sortie.stdout).contains(&format!("\"{pid}\"")),
        _ => true,
    }
}

/// Le dossier des journaux, où la fenêtre tient le sien (`coque.log`) à côté de ceux du Pécule de l'ordinateur.
const JOURNAUX: &str = "journaux";
const JOURNAL_DE_LA_FENETRE: &str = "coque.log";

/// Met de côté le Pécule de cet ordinateur : tout ce que le dossier des données porte, hors ce que la fenêtre y garde
/// pour elle (`fenetre.json`, son journal, son verrou et son annonce sous Windows), part dans un dossier `nom` posé à côté de lui — même disque, rien n'est
/// copié. Rend ce dossier, que l'appelant met à la corbeille ; rien s'il n'y avait rien à mettre de côté. Un
/// déplacement qui échoue en route est défait : le Pécule reste entier, d'un côté ou de l'autre.
pub fn mettre_de_cote(dossier: &Path, nom: &str) -> std::io::Result<Option<PathBuf>> {
    let parent = dossier.parent().ok_or_else(|| std::io::Error::other("le dossier des données n'a pas de parent"))?;
    // Un nom libre : deux effacements dans la même minute ne se recouvrent pas.
    let cote = (1..100)
        .map(|n| parent.join(if n == 1 { nom.to_string() } else { format!("{nom} ({n})") }))
        .find(|c| !c.exists())
        .ok_or_else(|| std::io::Error::other("aucun nom libre pour le dossier mis de côté"))?;
    let mut a_partir: Vec<(PathBuf, PathBuf)> = Vec::new();
    for entree in std::fs::read_dir(dossier)? {
        let entree = entree?;
        let nom_entree = entree.file_name();
        // Ce qui est à la fenêtre reste — et son verrou, tenu ouvert, ne se laisserait de toute façon pas déplacer.
        if [FICHIER, VERROU, ANNONCE].iter().any(|a_elle| nom_entree == *a_elle) {
            continue;
        }
        if nom_entree == JOURNAUX && entree.path().is_dir() {
            for journal in std::fs::read_dir(entree.path())? {
                let journal = journal?;
                if journal.file_name() != JOURNAL_DE_LA_FENETRE {
                    a_partir.push((journal.path(), cote.join(JOURNAUX).join(journal.file_name())));
                }
            }
            continue;
        }
        a_partir.push((entree.path(), cote.join(nom_entree)));
    }
    if a_partir.is_empty() {
        return Ok(None);
    }
    dossier_prive(&cote);
    dossier_prive(&cote.join(JOURNAUX));
    for (rang, (de, vers)) in a_partir.iter().enumerate() {
        if let Err(erreur) = std::fs::rename(de, vers) {
            for (de, vers) in a_partir[..rang].iter().rev() {
                let _ = std::fs::rename(vers, de);
            }
            let _ = std::fs::remove_dir(cote.join(JOURNAUX));
            let _ = std::fs::remove_dir(&cote);
            return Err(erreur);
        }
    }
    // Aucun journal du Pécule à emporter : le dossier créé pour eux ne part pas vide.
    let _ = std::fs::remove_dir(cote.join(JOURNAUX));
    Ok(Some(cote))
}

/// Met un dossier à la corbeille de l'ordinateur : il peut en être repris tant qu'elle n'est pas vidée.
#[cfg(target_os = "macos")]
pub fn jeter(chemin: &Path) -> bool {
    use objc2_foundation::{NSFileManager, NSString, NSURL};
    let adresse = NSURL::fileURLWithPath(&NSString::from_str(&chemin.to_string_lossy()));
    NSFileManager::defaultManager().trashItemAtURL_resultingItemURL_error(&adresse, None).is_ok()
}
/// Sous Windows, la corbeille n'existe pas partout (un disque du réseau, une clé) : là où un dossier ne pourrait
/// qu'être détruit, Windows demanderait de le confirmer — et, comme rien ne lui permet ici de poser une question, il
/// renonce. Le dossier reste alors où il est, et l'écran le dit : rien ne part au néant.
#[cfg(windows)]
pub fn jeter(chemin: &Path) -> bool {
    use std::os::windows::ffi::OsStrExt;
    use windows::core::PCWSTR;
    use windows::Win32::UI::Shell::{SHFileOperationW, FOF_ALLOWUNDO, FOF_NO_UI, FOF_WANTNUKEWARNING, FO_DELETE, SHFILEOPSTRUCTW};

    // La liste des chemins se finit par deux zéros ; il n'y en a qu'un.
    let source: Vec<u16> = chemin.as_os_str().encode_wide().chain([0, 0]).collect();
    let mut geste = SHFILEOPSTRUCTW { wFunc: FO_DELETE, pFrom: PCWSTR(source.as_ptr()), fFlags: (FOF_ALLOWUNDO.0 | FOF_NO_UI.0 | FOF_WANTNUKEWARNING.0) as u16, ..Default::default() };
    let rendu = unsafe { SHFileOperationW(&mut geste) };
    rendu == 0 && !geste.fAnyOperationsAborted.as_bool() && !chemin.exists()
}
/// Sous Linux, la corbeille est celle que les bureaux partagent (la règle de freedesktop.org) : GIO, que la fenêtre
/// charge déjà, y range le dossier lui-même — dans celle du compte, ou dans celle du disque où il est —, sans
/// outil ni service à trouver sur la machine. Là où il n'y en a pas (un dossier en mémoire, un disque du système
/// autre que celui du compte, un partage qui n'en veut pas), il renonce : le dossier reste où il est, et l'écran
/// le dit.
#[cfg(target_os = "linux")]
pub fn jeter(chemin: &Path) -> bool {
    use gtk::gio::prelude::FileExt;
    gtk::gio::File::for_path(chemin).trash(gtk::gio::Cancellable::NONE).is_ok() && !chemin.exists()
}
#[cfg(not(any(target_os = "macos", windows, target_os = "linux")))]
pub fn jeter(_: &Path) -> bool {
    false
}

/// Le dossier des données de l'appli quand on ne lui en donne pas : celui que choisit aussi le superviseur
/// (`defaultDataDir`, src/lib/desktop.ts).
pub fn dossier_par_defaut() -> Option<PathBuf> {
    // Une variable vide ne dit rien : elle donnerait un chemin relatif.
    let lue = |nom: &str| std::env::var_os(nom).filter(|v| !v.is_empty()).map(PathBuf::from);
    // La maison du compte. Windows ne connaît pas « HOME » : la sienne est « USERPROFILE ».
    let maison = || lue(if cfg!(target_os = "windows") { "USERPROFILE" } else { "HOME" });
    if cfg!(target_os = "macos") {
        Some(maison()?.join("Library").join("Application Support").join("Pecule"))
    } else if cfg!(target_os = "windows") {
        Some(lue("APPDATA").or_else(|| maison().map(|m| m.join("AppData").join("Roaming")))?.join("Pecule"))
    } else {
        Some(lue("XDG_DATA_HOME").or_else(|| maison().map(|m| m.join(".local").join("share")))?.join("pecule"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn le_dossier_par_defaut_est_celui_du_compte() {
        // Lancée d'un double-clic, l'appli n'a que les variables du système : sous Windows, pas de « HOME ».
        let d = dossier_par_defaut().expect("un compte a toujours un dossier pour ses données");
        assert!(d.is_absolute(), "{}", d.display());
        assert_eq!(d.file_name().and_then(|n| n.to_str()).map(str::to_lowercase).as_deref(), Some("pecule"));
    }

    /// Un dossier d'essai neuf, dans le dossier temporaire.
    fn dossier_d_essai(nom: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("pecule-lieu-{nom}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn ecrit_un_fichier_d_une_piece_ferme_aux_autres() {
        let dossier = dossier_d_essai("ecrire");
        ecrire_prive(&dossier, "fenetre.json", "{\"zoom\":1}\n");
        assert_eq!(std::fs::read_to_string(dossier.join("fenetre.json")).unwrap(), "{\"zoom\":1}\n");
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(std::fs::metadata(dossier.join("fenetre.json")).unwrap().permissions().mode() & 0o777, 0o600);
        }
        // Qui relit le fichier pendant qu'il est réécrit ne le trouve jamais vide ni coupé : l'ancien ou le nouveau.
        let lu = dossier.join("fenetre.json");
        let lecteur = std::thread::spawn(move || {
            let mut vus = 0;
            for _ in 0..4000 {
                let texte = std::fs::read_to_string(&lu).unwrap();
                assert!(texte.starts_with("{\"zoom\":") && texte.ends_with("}\n"), "fichier lu en cours d'écriture : {texte:?}");
                vus += 1;
            }
            vus
        });
        for tour in 0..400 {
            ecrire_prive(&dossier, "fenetre.json", &format!("{{\"zoom\":{},\"appareil\":\"{}\"}}\n", tour, "0123456789abcdef".repeat(64)));
        }
        assert_eq!(lecteur.join().unwrap(), 4000);
        // Rien ne reste à côté du fichier.
        let reste: Vec<String> = std::fs::read_dir(&dossier).unwrap().map(|e| e.unwrap().file_name().to_string_lossy().into_owned()).collect();
        assert_eq!(reste, ["fenetre.json"]);
        let _ = std::fs::remove_dir_all(&dossier);
    }

    #[test]
    fn met_de_cote_le_pecule_de_l_ordinateur_sans_ce_que_la_fenetre_garde() {
        let racine = dossier_d_essai("effacer");
        let donnees = racine.join("donnees");
        for dossier in ["reglages", "base", "sauvegardes", "journaux"] {
            std::fs::create_dir_all(donnees.join(dossier)).unwrap();
        }
        for fichier in ["fenetre.json", "instance.json", "instance.verrou", "bureau.json", "reglages/pecule.env", "base/ibdata1", "journaux/coque.log", "journaux/serveur.log"] {
            std::fs::write(donnees.join(fichier), fichier).unwrap();
        }
        assert!(installation_locale(&donnees));
        let cote = mettre_de_cote(&donnees, "Pécule effacé").unwrap().expect("un dossier mis de côté");
        assert_eq!(cote, racine.join("Pécule effacé"));
        // Le Pécule est parti entier, journaux compris…
        for parti in ["bureau.json", "reglages/pecule.env", "base/ibdata1", "sauvegardes", "journaux/serveur.log"] {
            assert!(cote.join(parti).exists(), "{parti} devait partir");
            assert!(!donnees.join(parti).exists(), "{parti} devait quitter le dossier des données");
        }
        // … et la fenêtre garde ce qui est à elle : ses réglages, son journal, et ce par quoi un second lancement la joint.
        let mut reste: Vec<String> = std::fs::read_dir(&donnees).unwrap().map(|e| e.unwrap().file_name().to_string_lossy().to_string()).collect();
        reste.sort();
        assert_eq!(reste, ["fenetre.json", "instance.json", "instance.verrou", "journaux"]);
        assert!(donnees.join("journaux").join("coque.log").is_file() && !cote.join("journaux").join("coque.log").exists());
        assert!(!installation_locale(&donnees));
        // Plus rien à effacer : rien n'est créé. Un second effacement prend un autre nom.
        assert_eq!(mettre_de_cote(&donnees, "Pécule effacé").unwrap(), None);
        std::fs::create_dir_all(donnees.join("reglages")).unwrap();
        assert_eq!(mettre_de_cote(&donnees, "Pécule effacé").unwrap(), Some(racine.join("Pécule effacé (2)")));
        let _ = std::fs::remove_dir_all(&racine);
    }

    /// À la main seulement (`cargo test -- --ignored`) : il laisse un petit dossier dans la vraie corbeille de
    /// l'ordinateur. Les flux de Windows et de Linux le jouent, sur une machine jetée ensuite, et relisent la
    /// corbeille. Sous Linux, le dossier est posé là où vivent les données, dans le compte : le dossier temporaire
    /// y est souvent en mémoire (« tmpfs »), où GIO ne tient pas de corbeille (relevé le 08/12/2026 : « Trashing
    /// on system internal mounts is not supported ») — l'essai y échouerait sans rien dire de celle du compte.
    #[test]
    #[ignore]
    fn met_un_dossier_a_la_corbeille_de_l_ordinateur() {
        let racine = if cfg!(target_os = "linux") {
            let du_compte = dossier_par_defaut().unwrap().with_file_name(format!("pecule-essai-corbeille-{}", std::process::id()));
            std::fs::create_dir_all(&du_compte).unwrap();
            du_compte
        } else {
            dossier_d_essai("corbeille")
        };
        let jetable = racine.join("Essai de corbeille de Pécule");
        std::fs::create_dir_all(&jetable).unwrap();
        std::fs::write(jetable.join("vide.txt"), "essai").unwrap();
        assert!(jeter(&jetable));
        assert!(!jetable.exists());
        assert!(!jeter(&jetable), "un dossier qui n'existe plus ne part pas");
        let _ = std::fs::remove_dir_all(&racine);
    }

    #[test]
    fn ne_voit_un_pecule_en_marche_que_si_ses_processus_vivent() {
        let donnees = dossier_d_essai("en-marche");
        assert!(!en_marche(&donnees));
        // Un fichier resté d'un arrêt brutal : ses processus n'existent plus.
        std::fs::write(donnees.join("bureau.json"), r#"{"pid": 4000000, "mysql": 4000001}"#).unwrap();
        assert!(!en_marche(&donnees));
        std::fs::write(donnees.join("bureau.json"), format!(r#"{{"pid": 4000000, "mysql": {}}}"#, std::process::id())).unwrap();
        assert!(en_marche(&donnees));
        std::fs::write(donnees.join("bureau.json"), "pas du JSON").unwrap();
        assert!(!en_marche(&donnees));
        let _ = std::fs::remove_dir_all(&donnees);
    }

    #[test]
    fn garde_l_origine_seule_d_une_adresse_en_https() {
        assert_eq!(adresse_admise("pecule.exemple.fr").unwrap().as_str(), "https://pecule.exemple.fr/");
        assert_eq!(adresse_admise("  https://pecule.exemple.fr/reglages/compte?x=1#y  ").unwrap().as_str(), "https://pecule.exemple.fr/");
        assert_eq!(adresse_admise("https://pecule.exemple.fr:8443").unwrap().as_str(), "https://pecule.exemple.fr:8443/");
    }

    #[test]
    fn n_admet_le_http_que_dans_la_maison() {
        for maison in ["http://192.168.1.20:3000", "http://localhost:3000", "http://127.0.0.1:3322", "http://nas.local:3000", "http://10.0.0.5", "http://[::1]:3000"] {
            assert!(adresse_admise(maison).is_ok(), "{maison}");
        }
        for dehors in ["http://pecule.exemple.fr", "http://8.8.8.8:3000", "http://172.32.0.1"] {
            assert_eq!(adresse_admise(dehors), Err(Refus::EnClair), "{dehors}");
        }
    }

    #[test]
    fn refuse_ce_qui_n_est_pas_une_adresse_de_serveur() {
        for faux in ["", "   ", "pecule exemple", "ftp://pecule.exemple.fr", "https://", "https://alex:secret@pecule.exemple.fr", "javascript:alert(1)", "file:///etc/passwd", "pecule-action://maj"] {
            assert_eq!(adresse_admise(faux), Err(Refus::Illisible), "{faux}");
        }
    }

    #[test]
    fn suit_un_serveur_vers_son_adresse_definitive_pas_vers_un_autre_site() {
        let adresse = |a: &str| adresse_admise(a).unwrap();
        assert!(meme_serveur(&adresse("http://nas.local:3000"), &adresse("https://nas.local")));
        assert!(meme_serveur(&adresse("pecule.exemple.fr"), &adresse("https://www.pecule.exemple.fr")));
        assert!(meme_serveur(&adresse("www.pecule.exemple.fr"), &adresse("pecule.exemple.fr")));
        assert!(!meme_serveur(&adresse("pecule.exemple.fr"), &adresse("https://autre.exemple.fr")));
        assert!(!meme_serveur(&adresse("pecule.exemple.fr"), &adresse("https://pecule.exemple.fr.ailleurs.invalid")));
    }

    #[test]
    fn reconnait_un_pecule_a_sa_route_de_sante() {
        assert!(est_un_pecule(r#"{"ok":true,"phase":"pret"}"#));
        assert!(est_un_pecule(r#"{"ok":false,"phase":"demarrage"}"#));
        for autre in ["", "<!doctype html><title>Autre site</title>", r#"{"status":"ok"}"#, r#"{"ok":"oui","phase":"pret"}"#, "null"] {
            assert!(!est_un_pecule(autre), "{autre}");
        }
    }

    #[test]
    fn garde_le_choix_sans_toucher_au_reste() {
        let dossier = std::env::temp_dir().join(format!("pecule-essai-lieu-{}", std::process::id()));
        std::fs::create_dir_all(&dossier).unwrap();
        std::fs::write(dossier.join(FICHIER), r#"{"zoom":0.75,"appareil":"0123"}"#).unwrap();
        assert_eq!(lieu_garde(&dossier), None);
        let serveur = Lieu::EnLigne(adresse_admise("pecule.exemple.fr").unwrap());
        garder_lieu(&dossier, Some(&serveur));
        assert_eq!(lieu_garde(&dossier), Some(serveur.clone()));
        assert_eq!(nom_du_serveur(&adresse_admise("pecule.exemple.fr").unwrap()), "pecule.exemple.fr");
        assert_eq!(nom_du_serveur(&adresse_admise("http://192.168.1.20:3000").unwrap()), "192.168.1.20:3000");
        garder_lieu(&dossier, Some(&Lieu::Local));
        assert_eq!(lieu_garde(&dossier), Some(Lieu::Local));
        garder_lieu(&dossier, None);
        assert_eq!(lieu_garde(&dossier), None);
        let reste: Value = serde_json::from_str(&std::fs::read_to_string(dossier.join(FICHIER)).unwrap()).unwrap();
        assert_eq!(reste, json!({ "zoom": 0.75, "appareil": "0123" }));
        assert!(!installation_locale(&dossier));
        std::fs::create_dir_all(dossier.join("reglages")).unwrap();
        std::fs::write(dossier.join("reglages").join("pecule.env"), "PORT=47800\n").unwrap();
        assert!(installation_locale(&dossier));
        std::fs::remove_dir_all(&dossier).unwrap();
    }

    #[test]
    fn ne_garde_d_une_adresse_que_l_ecran_ou_l_on_peut_revenir() {
        assert_eq!(ecran_valable("/budget").as_deref(), Some("/budget"));
        assert_eq!(ecran_valable("/").as_deref(), Some("/"));
        assert_eq!(ecran_valable("/reglages/apparence").as_deref(), Some("/reglages/apparence"));
        // Le chemin seul : ni le filtre, ni la fiche ouverte.
        assert_eq!(ecran_valable("/operations?a_classer=1").as_deref(), Some("/operations"));
        assert_eq!(ecran_valable("/reglages/apparence#logo").as_deref(), Some("/reglages/apparence"));
        // Hors de la coquille, ou pas un écran : on n'y revient pas.
        for hors in ["/connexion", "/inscription", "/autoriser", "/ouvrir-appli", "/confidentialite", "/conditions", "/bienvenue", "/bienvenue?etape=banque", "/api", "/api/health"] {
            assert_eq!(ecran_valable(hors), None, "{hors}");
        }
        // Un écran dont le nom commence comme l'un d'eux reste un écran.
        assert_eq!(ecran_valable("/conditionnel").as_deref(), Some("/conditionnel"));
        // Ce qui n'est pas un chemin de Pécule.
        for illisible in ["", "budget", "//ailleurs.example/budget", "https://ailleurs.example/", "/a\\b", "/a\nb"] {
            assert_eq!(ecran_valable(illisible), None, "{illisible:?}");
        }
        assert_eq!(ecran_valable(&format!("/{}", "a".repeat(200))), None);
    }

    #[test]
    fn rouvre_le_pecule_de_l_ordinateur_sur_l_ecran_garde_sauf_a_la_premiere_ouverture() {
        let adresse = |texte: &str| Url::parse(texte).unwrap();
        let origine = adresse("http://localhost:47800/");
        let lien = adresse("http://localhost:47800/inscription?code=abc");
        let budget = adresse("http://localhost:47800/budget");
        // Le superviseur annonce toujours où ouvrir : après la première fois, c'est l'accueil — l'écran gardé passe devant.
        assert_eq!(premiere_page(false, Some(origine.clone()), Some(budget.clone()), origine.clone()), budget);
        assert_eq!(premiere_page(false, Some(origine.clone()), None, origine.clone()), origine);
        // Un superviseur déjà en marche n'annonce rien de plus que son adresse.
        assert_eq!(premiere_page(false, None, Some(budget.clone()), origine.clone()), budget);
        assert_eq!(premiere_page(false, None, None, origine.clone()), origine);
        // La première ouverture va au lien qui crée le foyer, quoi qu'un dossier d'avant ait gardé.
        assert_eq!(premiere_page(true, Some(lien.clone()), Some(budget), origine.clone()), lien);
        assert_eq!(premiere_page(true, None, None, origine.clone()), origine);
    }

    #[test]
    fn garde_l_ecran_pour_le_pecule_ou_on_l_a_quitte() {
        let dossier = dossier_d_essai("ecran");
        let ailleurs = Lieu::EnLigne(Url::parse("https://pecule.example/").unwrap());
        assert_eq!(ecran_garde(&dossier, &Lieu::Local), None);
        // À côté de ce que le fichier porte déjà, sans rien en effacer.
        garder_lieu(&dossier, Some(&Lieu::Local));
        assert_eq!(garder_ecran(&dossier, &Lieu::Local, "/budget?mois=2026-11").as_deref(), Some("/budget"));
        assert_eq!(ecran_garde(&dossier, &Lieu::Local).as_deref(), Some("/budget"));
        assert_eq!(lieu_garde(&dossier), Some(Lieu::Local));
        // Il ne vaut que pour ce Pécule-là.
        assert_eq!(ecran_garde(&dossier, &ailleurs), None);
        // Le même écran n'est pas récrit.
        let avant = std::fs::metadata(dossier.join(FICHIER)).unwrap().modified().unwrap();
        std::thread::sleep(std::time::Duration::from_millis(20));
        assert_eq!(garder_ecran(&dossier, &Lieu::Local, "/budget").as_deref(), Some("/budget"));
        assert_eq!(std::fs::metadata(dossier.join(FICHIER)).unwrap().modified().unwrap(), avant);
        // Une adresse d'où l'on ne repart pas ne remplace pas l'écran gardé.
        assert_eq!(garder_ecran(&dossier, &Lieu::Local, "/connexion"), None);
        assert_eq!(ecran_garde(&dossier, &Lieu::Local).as_deref(), Some("/budget"));
        // Un autre Pécule prend la place : un seul écran est gardé.
        assert_eq!(garder_ecran(&dossier, &ailleurs, "/patrimoine").as_deref(), Some("/patrimoine"));
        assert_eq!(ecran_garde(&dossier, &Lieu::Local), None);
        assert_eq!(ecran_garde(&dossier, &ailleurs).as_deref(), Some("/patrimoine"));
        // Ce qui est écrit à la main et n'est pas un écran ne compte pas.
        ecrire_prive(&dossier, FICHIER, r#"{"lieu":"local","ecran":{"ou":"local","chemin":"//ailleurs.example"}}"#);
        assert_eq!(ecran_garde(&dossier, &Lieu::Local), None);
        // Oublié, le reste demeure.
        garder_ecran(&dossier, &Lieu::Local, "/mois");
        oublier_ecran(&dossier, &ailleurs);
        assert_eq!(ecran_garde(&dossier, &Lieu::Local).as_deref(), Some("/mois"));
        oublier_ecran(&dossier, &Lieu::Local);
        assert_eq!(ecran_garde(&dossier, &Lieu::Local), None);
        assert_eq!(lieu_garde(&dossier), Some(Lieu::Local));
        let _ = std::fs::remove_dir_all(&dossier);
    }
}
