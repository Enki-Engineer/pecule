// Une seule appli ouverte par dossier de données, sous Windows.
//
// Sur Mac, le système s'en charge : rouvrir l'appli ramène celle qui tourne, et une adresse « pecule://… » lui est
// remise (`RunEvent::Opened`). Windows, lui, lance un second programme, l'adresse en argument — et ce second
// programme ne sait rien de la demande de connexion que garde le premier. Il lui remet donc l'adresse et s'en va ; un
// second lancement sans adresse ramène de même la fenêtre déjà ouverte au premier plan.
//
// Qui est le premier : celui qui tient le verrou du dossier des données (`instance.verrou`, ouvert sans partage — le
// système le rend dès que le programme n'est plus, même tué : rien ne reste à nettoyer). Comment le joindre : il
// écoute sur la machine seule (127.0.0.1, un port que le système choisit) et l'annonce, avec deux mots tirés au sort,
// dans un fichier du dossier des données (`instance.json`), fermé aux autres comptes comme le reste. Le second dit le
// premier mot — sans lui, rien n'est écouté : aucun autre compte de la machine ne ramène la fenêtre ni ne lui glisse
// une adresse — ; le premier répond par l'autre, et c'est alors seulement que l'adresse part : elle porte un code de
// connexion, qui ne va pas à un programme venu s'asseoir sur le port d'une appli fermée.
//
// Ce que l'adresse vaut n'est pas décidé ici : elle est traitée comme celle que macOS remet (`retour_du_navigateur`),
// c'est-à-dire comme ce que n'importe quel site peut fabriquer.
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{Ipv4Addr, SocketAddr, TcpListener, TcpStream};
use std::path::Path;
use std::time::Duration;

use serde_json::{json, Value};
use tauri::Url;

use crate::lieu::ANNONCE;

/// Ce qu'on laisse à l'autre bout pour répondre.
const DELAI: Duration = Duration::from_secs(2);
/// Combien de temps un second lancement cherche le premier — qui peut être en train de s'ouvrir — avant d'ouvrir sa
/// propre fenêtre : on ne laisse jamais la personne sans rien.
#[cfg(windows)]
const PATIENCE: Duration = Duration::from_secs(8);
#[cfg(windows)]
const PAS: Duration = Duration::from_millis(200);
/// La plus longue ligne lue : une adresse de retour tient en quelques centaines de signes.
const LIGNE: u64 = 4096;
/// Ce que le premier répond une fois l'adresse reçue.
const RECU: &str = "recu";

/// Ce que tient le premier lancement tant qu'il vit : le verrou du dossier, son écoute, et les deux mots de l'annonce.
pub struct Garde {
    _verrou: Option<std::fs::File>,
    ecoute: TcpListener,
    appel: String,
    reponse: String,
}

/// Ce qu'un lancement apprend en arrivant.
#[cfg(windows)]
pub enum Prise {
    /// Personne avant lui : il ouvre la fenêtre. Sans garde, il n'a pas pu poser son verrou ou son écoute — l'appli
    /// s'ouvre quand même, comme avant.
    Premiere(Option<Garde>),
    /// Une appli est déjà ouverte sur ce dossier, et elle a reçu ce que ce lancement portait : il n'a plus qu'à finir.
    Seconde,
}

/// L'adresse au schéma de l'appli que porte la ligne de commande : c'est ainsi que Windows remet au programme
/// l'adresse qu'un navigateur ouvre (« pecule.exe "pecule://…" »).
pub fn adresse_portee<I: IntoIterator<Item = String>>(arguments: I) -> Option<Url> {
    arguments.into_iter().filter_map(|a| Url::parse(&a).ok()).find(|adresse| adresse.scheme() == crate::connexion::SCHEMA)
}

/// Un mot de 32 signes tiré au sort.
fn mot() -> String {
    let mut octets = [0u8; 16];
    crate::apparence::hasard(&mut octets);
    octets.iter().map(|o| format!("{o:02x}")).collect()
}

fn est_un_mot(texte: &str) -> bool {
    texte.len() == 32 && texte.bytes().all(|b| b.is_ascii_hexdigit())
}

/// Ouvre l'écoute et l'annonce dans le dossier des données. Rien si la machine refuse l'écoute.
fn annoncer(dossier: &Path, verrou: Option<std::fs::File>) -> Option<Garde> {
    // L'annonce d'une appli fermée ne vaut plus rien : elle part avant que la nouvelle soit écrite.
    let _ = std::fs::remove_file(dossier.join(ANNONCE));
    let ecoute = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).ok()?;
    let port = ecoute.local_addr().ok()?.port();
    let garde = Garde { _verrou: verrou, ecoute, appel: mot(), reponse: mot() };
    let annonce = json!({ "port": port, "pid": std::process::id(), "appel": garde.appel, "reponse": garde.reponse });
    crate::lieu::ecrire_prive(dossier, ANNONCE, &format!("{annonce}\n"));
    Some(garde)
}

/// Une ligne de l'autre bout, sans son retour à la ligne — et jamais plus longue que `LIGNE`. Rien de lu : l'autre
/// bout est parti, ce n'est pas une ligne vide.
fn ligne<R: BufRead>(lecture: &mut R) -> std::io::Result<String> {
    let mut lue = String::new();
    if lecture.take(LIGNE).read_line(&mut lue)? == 0 {
        return Err(std::io::ErrorKind::UnexpectedEof.into());
    }
    Ok(lue.trim_end_matches(['\r', '\n']).to_string())
}

/// Remet au premier lancement l'adresse que porte celui-ci (ou rien : il ramène alors seulement sa fenêtre). Vrai
/// s'il l'a reçue.
fn remettre(dossier: &Path, adresse: Option<&Url>) -> bool {
    let Some(annonce) = std::fs::read_to_string(dossier.join(ANNONCE)).ok().and_then(|texte| serde_json::from_str::<Value>(&texte).ok()) else { return false };
    let Some(port) = annonce.get("port").and_then(Value::as_u64).and_then(|p| u16::try_from(p).ok()).filter(|p| *p != 0) else { return false };
    let mot_de = |nom: &str| annonce.get(nom).and_then(Value::as_str).filter(|m| est_un_mot(m)).map(str::to_string);
    let (Some(appel), Some(reponse)) = (mot_de("appel"), mot_de("reponse")) else { return false };
    ceder_le_premier_plan(annonce.get("pid").and_then(Value::as_u64));
    let dire = || -> std::io::Result<bool> {
        let mut flux = TcpStream::connect_timeout(&SocketAddr::from((Ipv4Addr::LOCALHOST, port)), DELAI)?;
        flux.set_read_timeout(Some(DELAI))?;
        flux.set_write_timeout(Some(DELAI))?;
        let mut lecture = BufReader::new(flux.try_clone()?);
        writeln!(flux, "{appel}")?;
        // Qui ne connaît pas l'autre mot n'est pas l'appli de ce dossier : l'adresse ne lui est pas dite.
        if ligne(&mut lecture)? != reponse {
            return Ok(false);
        }
        writeln!(flux, "{}", adresse.map(Url::as_str).unwrap_or_default())?;
        Ok(ligne(&mut lecture)? == RECU)
    };
    dire().unwrap_or(false)
}

/// Windows ne laisse pas un programme en arrière-plan passer devant de lui-même : le second lancement, que la
/// personne vient de faire, cède ce droit au premier.
#[cfg(windows)]
fn ceder_le_premier_plan(pid: Option<u64>) {
    if let Some(pid) = pid.and_then(|p| u32::try_from(p).ok()) {
        let _ = unsafe { windows::Win32::UI::WindowsAndMessaging::AllowSetForegroundWindow(pid) };
    }
}
#[cfg(not(windows))]
fn ceder_le_premier_plan(_: Option<u64>) {}

/// Ce qu'un second lancement dit au premier : `None`, il n'avait pas le mot ; sinon l'adresse qu'il portait, s'il en
/// portait une au schéma de l'appli.
fn recevoir(flux: TcpStream, garde: &Garde) -> std::io::Result<Option<Option<Url>>> {
    flux.set_read_timeout(Some(DELAI))?;
    flux.set_write_timeout(Some(DELAI))?;
    let mut lecture = BufReader::new(flux.try_clone()?);
    let mut flux = flux;
    if ligne(&mut lecture)? != garde.appel {
        return Ok(None);
    }
    writeln!(flux, "{}", garde.reponse)?;
    let adresse = Url::parse(&ligne(&mut lecture)?).ok().filter(|a| a.scheme() == crate::connexion::SCHEMA);
    writeln!(flux, "{RECU}")?;
    Ok(Some(adresse))
}

/// Écoute les lancements suivants, tant que l'appli vit : chacun est rendu à `a_l_arrivee`, avec l'adresse qu'il
/// portait. Un à la fois — et qui n'a pas le mot, ou se tait, est laissé là.
pub fn ecouter<F: Fn(Option<Url>) + Send + 'static>(garde: Garde, a_l_arrivee: F) {
    std::thread::spawn(move || {
        for flux in garde.ecoute.incoming() {
            if let Some(adresse) = flux.and_then(|flux| recevoir(flux, &garde)).ok().flatten() {
                a_l_arrivee(adresse);
            }
        }
    });
}

/// Ouvre le verrou du dossier sans le partager : tant que ce programme vit, personne d'autre ne l'ouvre.
#[cfg(windows)]
fn verrouiller(dossier: &Path) -> std::io::Result<std::fs::File> {
    use std::os::windows::fs::OpenOptionsExt;
    std::fs::OpenOptions::new().write(true).create(true).truncate(false).share_mode(0).open(dossier.join(crate::lieu::VERROU))
}

/// Ce lancement est-il le premier sur ce dossier de données ? Sinon, ce qu'il portait est remis à celui qui l'est.
#[cfg(windows)]
pub fn prendre(dossier: &Path, adresse: Option<&Url>) -> Prise {
    /// « Le fichier est utilisé par un autre processus » (ERROR_SHARING_VIOLATION) : le verrou est tenu.
    const TENU: i32 = 32;
    crate::lieu::dossier_prive(dossier);
    let debut = std::time::Instant::now();
    loop {
        match verrouiller(dossier) {
            Ok(verrou) => return Prise::Premiere(annoncer(dossier, Some(verrou))),
            // Tenu : par l'appli déjà ouverte — qui, si elle s'ouvre à peine, n'écoute pas encore : on y revient —,
            // ou un instant par un autre programme (un antivirus qui le lit) : le verrou se reprend au tour suivant.
            Err(erreur) if erreur.raw_os_error() == Some(TENU) => {
                if remettre(dossier, adresse) {
                    return Prise::Seconde;
                }
            }
            // Un dossier où rien ne s'écrit : l'appli s'ouvre, et le dira elle-même.
            Err(_) => return Prise::Premiere(None),
        }
        if debut.elapsed() >= PATIENCE {
            return Prise::Premiere(None);
        }
        std::thread::sleep(PAS);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc::channel;

    fn dossier(nom: &str) -> std::path::PathBuf {
        let dossier = std::env::temp_dir().join(format!("pecule-instance-{nom}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dossier);
        std::fs::create_dir_all(&dossier).unwrap();
        dossier
    }

    #[test]
    fn lit_l_adresse_que_porte_la_ligne_de_commande() {
        let lance = |arguments: &[&str]| adresse_portee(arguments.iter().map(|a| a.to_string()));
        assert_eq!(lance(&["pecule.exe", "pecule://connexion?code=abc&etat=def"]).map(String::from).as_deref(), Some("pecule://connexion?code=abc&etat=def"));
        assert_eq!(lance(&["pecule.exe", "--donnees", "C:\\Users\\Alex\\Pecule", "pecule://connexion?code=abc"]).map(|a| a.scheme().to_string()).as_deref(), Some("pecule"));
        // Ni un autre schéma, ni un chemin, ni une option : rien n'est remis.
        assert_eq!(lance(&["pecule.exe", "https://exemple.org/", "--recette", "C:\\essai\\coque.sock"]), None);
        assert_eq!(lance(&["pecule.exe"]), None);
    }

    #[test]
    fn un_second_lancement_remet_son_adresse_au_premier() {
        let dossier = dossier("remise");
        let garde = annoncer(&dossier, None).expect("une écoute sur la machine");
        let annonce: Value = serde_json::from_str(&std::fs::read_to_string(dossier.join(ANNONCE)).unwrap()).unwrap();
        assert!(annonce["port"].as_u64().is_some_and(|p| p > 0) && annonce["pid"].as_u64() == Some(u64::from(std::process::id())));
        assert!(est_un_mot(annonce["appel"].as_str().unwrap()) && est_un_mot(annonce["reponse"].as_str().unwrap()) && annonce["appel"] != annonce["reponse"]);
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(std::fs::metadata(dossier.join(ANNONCE)).unwrap().permissions().mode() & 0o777, 0o600);
        }
        let (dit, entendu) = channel();
        ecouter(garde, move |adresse| dit.send(adresse).unwrap());
        // Avec une adresse : elle arrive telle quelle.
        let retour = Url::parse("pecule://connexion?code=abc&etat=def").unwrap();
        assert!(remettre(&dossier, Some(&retour)));
        assert_eq!(entendu.recv_timeout(Duration::from_secs(5)).unwrap(), Some(retour));
        // Sans adresse : le premier est prévenu, pour ramener sa fenêtre.
        assert!(remettre(&dossier, None));
        assert_eq!(entendu.recv_timeout(Duration::from_secs(5)).unwrap(), None);
        // Une adresse qui n'est pas au schéma de l'appli n'est pas rendue : seulement le lancement.
        assert!(remettre(&dossier, Some(&Url::parse("https://exemple.org/").unwrap())));
        assert_eq!(entendu.recv_timeout(Duration::from_secs(5)).unwrap(), None);
        let _ = std::fs::remove_dir_all(&dossier);
    }

    #[test]
    fn sans_le_mot_rien_n_est_ecoute() {
        let dossier = dossier("mot");
        let garde = annoncer(&dossier, None).expect("une écoute sur la machine");
        let port = garde.ecoute.local_addr().unwrap().port();
        let (dit, entendu) = channel();
        ecouter(garde, move |adresse| dit.send(adresse).unwrap());
        // Un programme qui trouve le port sans connaître le mot : pas de réponse, et rien n'arrive à la fenêtre.
        let mut intrus = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
        intrus.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
        writeln!(intrus, "{}\npecule://connexion?code=abc&etat=def", "0".repeat(32)).unwrap();
        let mut rendu = String::new();
        let _ = BufReader::new(&intrus).read_line(&mut rendu);
        assert_eq!(rendu, "");
        assert!(entendu.recv_timeout(Duration::from_millis(300)).is_err());
        // Un lancement qui dit le mot puis s'en va sans attendre (la fenêtre s'ouvrait encore, il a renoncé et
        // reviendra) : il n'est pas compté comme arrivé.
        let mut presse = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
        let annonce: Value = serde_json::from_str(&std::fs::read_to_string(dossier.join(ANNONCE)).unwrap()).unwrap();
        writeln!(presse, "{}", annonce["appel"].as_str().unwrap()).unwrap();
        drop(presse);
        assert!(entendu.recv_timeout(Duration::from_millis(300)).is_err());
        // Une annonce dont le mot n'est pas le bon (celle d'une appli fermée, recopiée) : rien non plus.
        crate::lieu::ecrire_prive(&dossier, ANNONCE, &json!({ "port": port, "pid": 1, "appel": "1".repeat(32), "reponse": annonce["reponse"] }).to_string());
        assert!(!remettre(&dossier, None));
        assert!(entendu.recv_timeout(Duration::from_millis(300)).is_err());
        let _ = std::fs::remove_dir_all(&dossier);
    }

    #[test]
    fn l_adresse_ne_va_pas_a_qui_ne_repond_pas_par_le_bon_mot() {
        let dossier = dossier("reponse");
        // Un programme venu s'asseoir sur le port d'une appli fermée, dont l'annonce traîne encore : il entend le
        // premier mot, ne sait pas répondre — et l'adresse, avec son code, ne lui est pas dite.
        let ecoute = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let port = ecoute.local_addr().unwrap().port();
        crate::lieu::ecrire_prive(&dossier, ANNONCE, &json!({ "port": port, "pid": 1, "appel": "a".repeat(32), "reponse": "b".repeat(32) }).to_string());
        let (dit, entendu) = channel();
        std::thread::spawn(move || {
            let (flux, _) = ecoute.accept().unwrap();
            let mut ecrit = flux.try_clone().unwrap();
            let mut lecture = BufReader::new(flux);
            let mut premier = String::new();
            lecture.read_line(&mut premier).unwrap();
            writeln!(ecrit, "{}", "c".repeat(32)).unwrap();
            let mut suite = String::new();
            let _ = lecture.read_line(&mut suite);
            dit.send((premier, suite)).unwrap();
        });
        assert!(!remettre(&dossier, Some(&Url::parse("pecule://connexion?code=abc&etat=def").unwrap())));
        let (premier, suite) = entendu.recv_timeout(Duration::from_secs(5)).unwrap();
        assert_eq!((premier.trim_end(), suite.as_str()), ("a".repeat(32).as_str(), ""));
        // Pas d'annonce, une annonce abîmée, un port où personne n'écoute : rien n'est remis.
        std::fs::write(dossier.join(ANNONCE), "{").unwrap();
        assert!(!remettre(&dossier, None));
        std::fs::remove_file(dossier.join(ANNONCE)).unwrap();
        assert!(!remettre(&dossier, None));
        let libre = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap().local_addr().unwrap().port();
        crate::lieu::ecrire_prive(&dossier, ANNONCE, &json!({ "port": libre, "pid": 1, "appel": "a".repeat(32), "reponse": "b".repeat(32) }).to_string());
        assert!(!remettre(&dossier, None));
        let _ = std::fs::remove_dir_all(&dossier);
    }
}
