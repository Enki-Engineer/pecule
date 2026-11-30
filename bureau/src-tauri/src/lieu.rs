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

/// Écrit un fichier de la fenêtre dans le dossier des données, fermé aux autres comptes lui aussi.
pub fn ecrire_prive(dossier: &Path, nom: &str, contenu: &str) {
    dossier_prive(dossier);
    let fichier = dossier.join(nom);
    if std::fs::write(&fichier, contenu).is_ok() {
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(&fichier, std::fs::Permissions::from_mode(0o600));
        }
    }
}

/// Un Pécule a déjà été créé sur cet ordinateur, dans ce dossier : ses réglages y sont.
pub fn installation_locale(dossier: &Path) -> bool {
    dossier.join("reglages").join("pecule.env").is_file()
}

/// Le dossier des données de l'appli quand on ne lui en donne pas : celui que choisit aussi le superviseur
/// (`defaultDataDir`, src/lib/desktop.ts).
pub fn dossier_par_defaut() -> Option<PathBuf> {
    let maison = PathBuf::from(std::env::var_os("HOME")?);
    if cfg!(target_os = "macos") {
        Some(maison.join("Library").join("Application Support").join("Pecule"))
    } else if cfg!(target_os = "windows") {
        Some(std::env::var_os("APPDATA").map(PathBuf::from).unwrap_or_else(|| maison.join("AppData").join("Roaming")).join("Pecule"))
    } else {
        Some(std::env::var_os("XDG_DATA_HOME").map(PathBuf::from).unwrap_or_else(|| maison.join(".local").join("share")).join("pecule"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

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
}
