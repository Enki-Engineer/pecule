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
//
// Le même chemin sert à l'installateur (« pecule.exe --quitter ») : avant de remplacer ou de retirer les fichiers de
// l'appli, il lui demande de se fermer — la base arrêtée proprement, comme par son menu — et attend qu'elle l'ait
// fait. Tuée, l'appli laisserait un instant derrière elle Node et MySQL, dont les fichiers ne se remplacent pas tant
// qu'ils tournent.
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
/// Ce que le premier répond une fois le message reçu.
const RECU: &str = "recu";
/// La ligne qui demande à l'appli de se fermer. Ce n'est pas une adresse : aucune ne s'écrit ainsi.
const QUITTER: &str = "quitter";
/// Combien de temps on laisse à l'appli pour se fermer : elle en laisse 80 secondes à sa base (`arreter_superviseur`).
#[cfg(windows)]
const FERMETURE: Duration = Duration::from_secs(100);

/// Ce qu'un lancement de plus porte à l'appli déjà ouverte.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Message {
    /// Rien : sa fenêtre revient devant.
    Devant,
    /// L'adresse au schéma de l'appli qu'un navigateur vient d'ouvrir.
    Adresse(Url),
    /// Se fermer, comme par son menu : l'installateur va toucher à ses fichiers.
    Quitter,
}

impl Message {
    fn ligne(&self) -> &str {
        match self {
            Message::Devant => "",
            Message::Adresse(adresse) => adresse.as_str(),
            Message::Quitter => QUITTER,
        }
    }

    /// Ce que dit une ligne reçue : ce qui n'est ni la demande de fermeture ni une adresse au schéma de l'appli ne
    /// vaut qu'un lancement.
    fn lu(ligne: &str) -> Message {
        if ligne == QUITTER {
            return Message::Quitter;
        }
        Url::parse(ligne).ok().filter(|a| a.scheme() == crate::connexion::SCHEMA).map_or(Message::Devant, Message::Adresse)
    }
}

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

/// Remet au premier lancement ce que porte celui-ci. Vrai s'il l'a reçu.
fn remettre(dossier: &Path, message: &Message) -> bool {
    let Some(annonce) = std::fs::read_to_string(dossier.join(ANNONCE)).ok().and_then(|texte| serde_json::from_str::<Value>(&texte).ok()) else { return false };
    let Some(port) = annonce.get("port").and_then(Value::as_u64).and_then(|p| u16::try_from(p).ok()).filter(|p| *p != 0) else { return false };
    let mot_de = |nom: &str| annonce.get(nom).and_then(Value::as_str).filter(|m| est_un_mot(m)).map(str::to_string);
    let (Some(appel), Some(reponse)) = (mot_de("appel"), mot_de("reponse")) else { return false };
    // Une appli qui se ferme n'a pas à passer devant.
    if *message != Message::Quitter {
        ceder_le_premier_plan(annonce.get("pid").and_then(Value::as_u64));
    }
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
        writeln!(flux, "{}", message.ligne())?;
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

/// Ce qu'un second lancement dit au premier : `None`, il n'avait pas le mot ; sinon ce qu'il portait.
fn recevoir(flux: TcpStream, garde: &Garde) -> std::io::Result<Option<Message>> {
    flux.set_read_timeout(Some(DELAI))?;
    flux.set_write_timeout(Some(DELAI))?;
    let mut lecture = BufReader::new(flux.try_clone()?);
    let mut flux = flux;
    if ligne(&mut lecture)? != garde.appel {
        return Ok(None);
    }
    writeln!(flux, "{}", garde.reponse)?;
    let message = Message::lu(&ligne(&mut lecture)?);
    writeln!(flux, "{RECU}")?;
    Ok(Some(message))
}

/// Écoute les lancements suivants, tant que l'appli vit : chacun est rendu à `a_l_arrivee`, avec ce qu'il portait.
/// Un à la fois — et qui n'a pas le mot, ou se tait, est laissé là.
pub fn ecouter<F: Fn(Message) + Send + 'static>(garde: Garde, a_l_arrivee: F) {
    std::thread::spawn(move || {
        for flux in garde.ecoute.incoming() {
            if let Some(message) = flux.and_then(|flux| recevoir(flux, &garde)).ok().flatten() {
                a_l_arrivee(message);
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

/// « Le fichier est utilisé par un autre processus » (ERROR_SHARING_VIOLATION) : le verrou est tenu.
#[cfg(windows)]
const TENU: i32 = 32;

/// Ce lancement est-il le premier sur ce dossier de données ? Sinon, ce qu'il portait est remis à celui qui l'est.
#[cfg(windows)]
pub fn prendre(dossier: &Path, adresse: Option<Url>) -> Prise {
    let message = adresse.map_or(Message::Devant, Message::Adresse);
    crate::lieu::dossier_prive(dossier);
    let debut = std::time::Instant::now();
    loop {
        match verrouiller(dossier) {
            Ok(verrou) => return Prise::Premiere(annoncer(dossier, Some(verrou))),
            // Tenu : par l'appli déjà ouverte — qui, si elle s'ouvre à peine, n'écoute pas encore : on y revient —,
            // ou un instant par un autre programme (un antivirus qui le lit) : le verrou se reprend au tour suivant.
            Err(erreur) if erreur.raw_os_error() == Some(TENU) => {
                if remettre(dossier, &message) {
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

/// Demande à l'appli ouverte sur ce dossier de se fermer, et attend qu'elle l'ait fait : vrai quand plus personne ne
/// tient le dossier — elle s'est fermée, ou aucune n'était ouverte. Rien n'est créé : un dossier qui n'existe pas, ou
/// qui n'a jamais servi, n'a pas d'appli à fermer.
#[cfg(windows)]
pub fn faire_quitter(dossier: &Path) -> bool {
    use std::os::windows::fs::OpenOptionsExt;
    let debut = std::time::Instant::now();
    let mut dit = false;
    loop {
        match std::fs::OpenOptions::new().write(true).share_mode(0).open(dossier.join(crate::lieu::VERROU)) {
            Ok(_) => return true,
            Err(erreur) if erreur.kind() == std::io::ErrorKind::NotFound => return true,
            // Tenu : tant que l'appli n'a pas entendu la demande — elle s'ouvre peut-être à peine —, on la redit.
            Err(erreur) if erreur.raw_os_error() == Some(TENU) => dit = dit || remettre(dossier, &Message::Quitter),
            Err(_) => return false,
        }
        if debut.elapsed() >= FERMETURE {
            return false;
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
    fn une_ligne_recue_ne_vaut_que_ce_qu_elle_dit() {
        assert_eq!(Message::lu(""), Message::Devant);
        assert_eq!(Message::lu("quitter"), Message::Quitter);
        assert_eq!(Message::lu("pecule://connexion?code=abc").ligne(), "pecule://connexion?code=abc");
        // Ni une autre casse, ni la demande glissée dans une adresse, ni un autre schéma : un simple lancement.
        for ligne in ["Quitter", "quitter ", "https://exemple.org/quitter", "fichier.txt", "--quitter"] {
            assert_eq!(Message::lu(ligne), Message::Devant, "{ligne}");
        }
        // Une adresse de l'appli reste une adresse, quoi qu'elle porte : elle n'est jamais lue comme une demande.
        assert!(matches!(Message::lu("pecule://quitter"), Message::Adresse(_)));
        for message in [Message::Devant, Message::Quitter, Message::Adresse(Url::parse("pecule://connexion?code=abc&etat=def").unwrap())] {
            assert_eq!(Message::lu(message.ligne()), message);
        }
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
        ecouter(garde, move |message| dit.send(message).unwrap());
        // Avec une adresse : elle arrive telle quelle.
        let retour = Url::parse("pecule://connexion?code=abc&etat=def").unwrap();
        assert!(remettre(&dossier, &Message::Adresse(retour.clone())));
        assert_eq!(entendu.recv_timeout(Duration::from_secs(5)).unwrap(), Message::Adresse(retour));
        // Sans adresse : le premier est prévenu, pour ramener sa fenêtre.
        assert!(remettre(&dossier, &Message::Devant));
        assert_eq!(entendu.recv_timeout(Duration::from_secs(5)).unwrap(), Message::Devant);
        // Une adresse qui n'est pas au schéma de l'appli n'est pas rendue : seulement le lancement.
        assert!(remettre(&dossier, &Message::Adresse(Url::parse("https://exemple.org/").unwrap())));
        assert_eq!(entendu.recv_timeout(Duration::from_secs(5)).unwrap(), Message::Devant);
        // La demande de l'installateur : se fermer.
        assert!(remettre(&dossier, &Message::Quitter));
        assert_eq!(entendu.recv_timeout(Duration::from_secs(5)).unwrap(), Message::Quitter);
        let _ = std::fs::remove_dir_all(&dossier);
    }

    #[test]
    fn sans_le_mot_rien_n_est_ecoute() {
        let dossier = dossier("mot");
        let garde = annoncer(&dossier, None).expect("une écoute sur la machine");
        let port = garde.ecoute.local_addr().unwrap().port();
        let (dit, entendu) = channel();
        ecouter(garde, move |message| dit.send(message).unwrap());
        // Un programme qui trouve le port sans connaître le mot : pas de réponse, et rien n'arrive à la fenêtre —
        // ni une adresse, ni la demande de se fermer.
        for glisse in ["pecule://connexion?code=abc&etat=def", QUITTER] {
            let mut intrus = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
            intrus.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
            writeln!(intrus, "{}\n{glisse}", "0".repeat(32)).unwrap();
            let mut rendu = String::new();
            let _ = BufReader::new(&intrus).read_line(&mut rendu);
            assert_eq!(rendu, "");
            assert!(entendu.recv_timeout(Duration::from_millis(300)).is_err());
        }
        // Un lancement qui dit le mot puis s'en va sans attendre (la fenêtre s'ouvrait encore, il a renoncé et
        // reviendra) : il n'est pas compté comme arrivé.
        let mut presse = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
        let annonce: Value = serde_json::from_str(&std::fs::read_to_string(dossier.join(ANNONCE)).unwrap()).unwrap();
        writeln!(presse, "{}", annonce["appel"].as_str().unwrap()).unwrap();
        drop(presse);
        assert!(entendu.recv_timeout(Duration::from_millis(300)).is_err());
        // Une annonce dont le mot n'est pas le bon (celle d'une appli fermée, recopiée) : rien non plus.
        crate::lieu::ecrire_prive(&dossier, ANNONCE, &json!({ "port": port, "pid": 1, "appel": "1".repeat(32), "reponse": annonce["reponse"] }).to_string());
        assert!(!remettre(&dossier, &Message::Quitter));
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
        assert!(!remettre(&dossier, &Message::Adresse(Url::parse("pecule://connexion?code=abc&etat=def").unwrap())));
        let (premier, suite) = entendu.recv_timeout(Duration::from_secs(5)).unwrap();
        assert_eq!((premier.trim_end(), suite.as_str()), ("a".repeat(32).as_str(), ""));
        // Pas d'annonce, une annonce abîmée, un port où personne n'écoute : rien n'est remis.
        std::fs::write(dossier.join(ANNONCE), "{").unwrap();
        assert!(!remettre(&dossier, &Message::Devant));
        std::fs::remove_file(dossier.join(ANNONCE)).unwrap();
        assert!(!remettre(&dossier, &Message::Devant));
        let libre = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap().local_addr().unwrap().port();
        crate::lieu::ecrire_prive(&dossier, ANNONCE, &json!({ "port": libre, "pid": 1, "appel": "a".repeat(32), "reponse": "b".repeat(32) }).to_string());
        assert!(!remettre(&dossier, &Message::Devant));
        let _ = std::fs::remove_dir_all(&dossier);
    }
}
