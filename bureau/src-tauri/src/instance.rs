// Une seule appli ouverte par dossier de données, sous Windows et sous Linux.
//
// Sur Mac, le système s'en charge : rouvrir l'appli ramène celle qui tourne, et une adresse « pecule://… » lui est
// remise (`RunEvent::Opened`). Windows, lui, lance un second programme, l'adresse en argument — et ce second
// programme ne sait rien de la demande de connexion que garde le premier. Il lui remet donc l'adresse et s'en va ; un
// second lancement sans adresse ramène de même la fenêtre déjà ouverte au premier plan. Un bureau de Linux fait de
// même : il lance le programme que nomme le lanceur de l'appli, l'adresse ou les fichiers en argument.
//
// Qui est le premier : celui qui tient le verrou du dossier des données (`instance.verrou` — sous Windows, ouvert
// sans partage ; sous Linux, verrouillé par « flock ». Le système le rend dès que le programme n'est plus, même
// tué : rien ne reste à nettoyer, et aucun programme que l'appli lance n'en hérite). Comment le joindre : il
// écoute sur la machine seule (127.0.0.1, un port que le système choisit) et l'annonce, avec deux mots tirés au sort,
// dans un fichier du dossier des données (`instance.json`), fermé aux autres comptes comme le reste. Le second dit le
// premier mot — sans lui, rien n'est écouté : aucun autre compte de la machine ne ramène la fenêtre ni ne lui glisse
// une adresse — ; le premier répond par l'autre, et c'est alors seulement que l'adresse part : elle porte un code de
// connexion, qui ne va pas à un programme venu s'asseoir sur le port d'une appli fermée.
//
// Ce que l'adresse vaut n'est pas décidé ici : elle est traitée comme celle que macOS remet (`retour_du_navigateur`),
// c'est-à-dire comme ce que n'importe quel site peut fabriquer.
//
// L'écoute est sur la machine, donc à la portée de tout programme qui y tourne, d'un autre compte aussi. Il ne peut
// pas la prendre — Windows refuse à un autre compte un port déjà pris sur cette adresse (« enhanced socket
// security », documentation de Winsock), et Linux refuse à quiconque un port où un autre écoute déjà — ni rien y
// dire sans le mot. Reste à ne pas se laisser occuper : chaque
// lancement est écouté dans son fil, quelques-uns à la fois (`A_LA_FOIS`), et une ligne se lit avant une échéance qui
// vaut pour elle entière (`ligne_avant`). Lue morceau par morceau, chacun avec son délai, une seule connexion qui
// égrenait un signe de temps en temps tenait l'écoute des heures : ni la fenêtre ramenée devant, ni le retour d'une
// connexion, ni la demande de l'installateur ne passaient plus.
//
// Passer devant les autres fenêtres ne se décide pas : le système ne le laisse qu'à qui la personne vient de
// s'adresser — le second lancement, pas le premier. Sous Windows, le second cède ce droit au premier
// (`ceder_le_premier_plan`). Sous Linux, le bureau remet au programme qu'il lance un jeton d'activation, dans son
// environnement : le second le dit au premier avant ce qu'il porte (`jeton_porte`), et le premier le donne à sa
// fenêtre (`ramener_par`, main.rs). Sans lui, sous Wayland, une fenêtre réduite ne revient pas, et plus d'un bureau
// se contente d'annoncer que l'appli « est prête ».
//
// Le même chemin sert à l'installateur (« pecule.exe --quitter ») : avant de remplacer ou de retirer les fichiers de
// l'appli, il lui demande de se fermer — la base arrêtée proprement, comme par son menu — et attend qu'elle l'ait
// fait. Tuée, l'appli laisserait un instant derrière elle Node et MySQL, dont les fichiers ne se remplacent pas tant
// qu'ils tournent.
//
// Et à la liste de raccourcis de la barre des tâches (`liste.rs`) : chacune de ses tâches lance le programme avec le
// nom d'un geste (« pecule.exe --geste aller:/budget »), que la fenêtre déjà ouverte reçoit et joue.
use std::io::{BufRead, BufReader, Write};
use std::net::{Ipv4Addr, SocketAddr, TcpListener, TcpStream};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use tauri::Url;

use crate::lieu::ANNONCE;

/// Ce qu'on laisse à l'autre bout pour dire une ligne entière.
const DELAI: Duration = Duration::from_secs(2);
/// Combien de lancements sont écoutés à la fois. Au-delà, celui qui arrive est laissé là — un vrai lancement y
/// revient de lui-même (`prendre`, tous les `PAS`) — : un programme qui ouvre des connexions sans rien dire ne fait
/// pas grossir l'appli.
const A_LA_FOIS: usize = 16;
/// Combien de temps un second lancement cherche le premier — qui peut être en train de s'ouvrir — avant d'ouvrir sa
/// propre fenêtre : on ne laisse jamais la personne sans rien.
const PATIENCE: Duration = Duration::from_secs(8);
const PAS: Duration = Duration::from_millis(200);
/// La plus longue ligne lue : une adresse de retour tient en quelques centaines de signes.
const LIGNE: u64 = 4096;
/// La plus longue ligne lue d'un lancement qui a dit le mot : les chemins d'un dépôt — la ligne de commande de
/// Windows, d'où ils viennent, ne porte pas plus de 32 767 signes.
const LONGUE: u64 = 131_072;
/// Ce que le premier répond une fois le message reçu.
const RECU: &str = "recu";
/// La ligne qui demande à l'appli de se fermer. Ce n'est pas une adresse : aucune ne s'écrit ainsi.
const QUITTER: &str = "quitter";
/// Le mot qui ouvre la ligne d'un dépôt : il est suivi des chemins remis, chacun après une tabulation — aucun chemin
/// de Windows n'en porte. Ce n'est pas une adresse non plus.
const DEPOT: &str = "depot";
/// Le mot qui ouvre la ligne d'un geste : il est suivi, après une tabulation, du nom du geste.
const GESTE: &str = "geste";
/// Le mot qui ouvre la ligne d'un jeton d'activation : il est suivi, après une tabulation, du jeton, et vient avant
/// la ligne de ce que le lancement porte.
const JETON: &str = "jeton";
/// Le plus long jeton lu : ceux des bureaux tiennent en quelques dizaines de signes.
const LONGUEUR_D_UN_JETON: usize = 256;
/// Où un bureau de Linux écrit le jeton d'activation du programme qu'il lance : sous Wayland d'abord, puis sous X11.
#[cfg(any(target_os = "linux", test))]
const OU_EST_LE_JETON: [&str; 2] = ["XDG_ACTIVATION_TOKEN", "DESKTOP_STARTUP_ID"];
/// L'option de la ligne de commande qui nomme un geste : celle qu'écrit une tâche de la liste de raccourcis.
pub const OPTION_DU_GESTE: &str = "--geste";
/// Le plus long nom de geste lu.
const LONGUEUR_D_UN_GESTE: usize = 64;
/// Les options de la ligne de commande qui portent une valeur : ce qui les suit n'est pas un fichier remis (un test
/// les compare à celles que la coque lit).
const AVEC_VALEUR: [&str; 3] = ["--donnees", "--recette", OPTION_DU_GESTE];
/// Combien de temps on laisse à l'appli pour se fermer : elle en laisse 80 secondes à sa base (`arreter_superviseur`).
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
    /// Des fichiers ou des dossiers à déposer : ceux qu'on a glissés sur le raccourci de l'appli, ou qu'on lui a
    /// fait ouvrir.
    Depot(Vec<PathBuf>),
    /// Un geste à jouer, par son nom : celui d'une tâche de la liste de raccourcis. Ce qu'il vaut se décide à
    /// l'arrivée (`liste::connu`) : ici, ce n'est qu'un nom bien écrit.
    Geste(String),
}

impl Message {
    fn ligne(&self) -> String {
        match self {
            Message::Devant => String::new(),
            Message::Adresse(adresse) => adresse.to_string(),
            Message::Quitter => QUITTER.to_string(),
            Message::Depot(remis) => std::iter::once(DEPOT.to_string()).chain(remis.iter().map(|chemin| chemin.to_string_lossy().into_owned())).collect::<Vec<_>>().join("\t"),
            Message::Geste(geste) => format!("{GESTE}\t{geste}"),
        }
    }

    /// Ce que dit une ligne reçue : ce qui n'est ni la demande de fermeture, ni un dépôt, ni un geste, ni une adresse
    /// au schéma de l'appli ne vaut qu'un lancement. D'un dépôt, seuls des chemins entiers sont retenus ; d'un geste,
    /// un nom bien écrit.
    fn lu(ligne: &str) -> Message {
        if ligne == QUITTER {
            return Message::Quitter;
        }
        if let Some(chemins) = ligne.strip_prefix(DEPOT).and_then(|reste| reste.strip_prefix('\t')) {
            let remis: Vec<PathBuf> = chemins.split('\t').map(PathBuf::from).filter(|chemin| chemin.is_absolute()).collect();
            return if remis.is_empty() { Message::Devant } else { Message::Depot(remis) };
        }
        if let Some(geste) = ligne.strip_prefix(GESTE).and_then(|reste| reste.strip_prefix('\t')) {
            return if nom_de_geste(geste) { Message::Geste(geste.to_string()) } else { Message::Devant };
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

/// Les fichiers et les dossiers que porte la ligne de commande : c'est ainsi que Windows remet au programme ce qu'on
/// glisse sur son raccourci, ou ce qu'on lui fait ouvrir (« pecule.exe "C:\…\facture.pdf" »). Seulement des chemins
/// entiers, de choses qui existent — ni une option, ni la valeur qui la suit.
pub fn fichiers_portes<I: IntoIterator<Item = String>>(arguments: I) -> Vec<PathBuf> {
    let (mut remis, mut valeur) = (Vec::new(), false);
    for argument in arguments {
        if std::mem::take(&mut valeur) {
            continue;
        }
        if argument.starts_with("--") {
            valeur = AVEC_VALEUR.contains(&argument.as_str());
            continue;
        }
        let chemin = PathBuf::from(&argument);
        if chemin.is_absolute() && chemin.exists() {
            remis.push(chemin);
        }
    }
    remis
}

/// Les options qui disent où l'appli travaille et pour qui — pas ce qu'un lancement lui porte.
#[cfg(any(target_os = "linux", test))]
const DU_LIEU: [&str; 2] = ["--donnees", "--recette"];

/// Ce qu'une appli qui se rouvre d'elle-même, une fois mise à jour, garde de sa ligne de commande : les options qui
/// disent où elle travaille, avec leur valeur. Ce que ce lancement portait — une adresse, un geste, des fichiers
/// qu'on lui faisait ouvrir — a déjà été remis, et le serait une seconde fois ; une option d'un autre genre
/// (« --quitter », « --session ») ne vaut pas pour une appli qu'on rouvre.
#[cfg(any(target_os = "linux", test))]
pub fn a_garder<A: AsRef<std::ffi::OsStr> + Clone>(arguments: &[A]) -> Vec<A> {
    let mut gardes = Vec::new();
    let mut rang = 0;
    while rang < arguments.len() {
        let nom = arguments[rang].as_ref().to_str().unwrap_or_default();
        if AVEC_VALEUR.contains(&nom) {
            if DU_LIEU.contains(&nom) && rang + 1 < arguments.len() {
                gardes.extend([arguments[rang].clone(), arguments[rang + 1].clone()]);
            }
            rang += 1;
        }
        rang += 1;
    }
    gardes
}

/// Un nom de geste bien écrit : des lettres sans accent, des chiffres, et les signes qu'un nom de geste porte
/// (« aller:/budget », « assistant-plein ») — ni espace, ni rien qu'un script ou une ligne de commande lirait
/// autrement, et une lettre d'abord : une option qui suivrait n'est pas un nom.
fn nom_de_geste(texte: &str) -> bool {
    texte.len() <= LONGUEUR_D_UN_GESTE && texte.bytes().next().is_some_and(|signe| signe.is_ascii_alphabetic()) && texte.bytes().all(|signe| signe.is_ascii_alphanumeric() || b"-:/".contains(&signe))
}

/// Le geste que nomme la ligne de commande : c'est ainsi qu'une tâche de la liste de raccourcis revient à l'appli
/// (« pecule.exe --geste aller:/budget »). Un nom bien écrit, rien de plus : ce qu'il vaut se décide à l'arrivée.
pub fn geste_porte(arguments: &[String]) -> Option<String> {
    let rang = arguments.iter().position(|argument| argument == OPTION_DU_GESTE)?;
    arguments.get(rang + 1).filter(|geste| nom_de_geste(geste)).cloned()
}

/// Un jeton d'activation bien écrit : des signes visibles, sans espace ni rien qui couperait une ligne. Ce qu'il vaut
/// n'est pas décidé ici : c'est le bureau qui l'a tiré, et lui seul le reconnaît — un jeton inventé ne ramène rien.
pub(crate) fn jeton_bien_ecrit(texte: &str) -> bool {
    !texte.is_empty() && texte.len() <= LONGUEUR_D_UN_JETON && texte.bytes().all(|signe| signe.is_ascii_graphic())
}

/// Le jeton d'activation que le bureau a remis à ce lancement, lu dans son environnement (`lire`) : c'est ce qui
/// laisse une fenêtre passer devant les autres, ou revenir de là où elle était réduite. Rien, lancé d'un terminal.
/// Une règle pure : compilée pour Linux, et pour les essais partout.
#[cfg(any(target_os = "linux", test))]
pub fn jeton_porte(lire: impl Fn(&str) -> Option<String>) -> Option<String> {
    OU_EST_LE_JETON.iter().filter_map(|nom| lire(nom)).find(|jeton| jeton_bien_ecrit(jeton))
}

/// Le jeton de ce lancement-ci. Sous Windows, ce droit se cède autrement (`ceder_le_premier_plan`).
#[cfg(target_os = "linux")]
fn jeton_du_lancement() -> Option<String> {
    jeton_porte(|nom| std::env::var(nom).ok())
}
#[cfg(not(target_os = "linux"))]
fn jeton_du_lancement() -> Option<String> {
    None
}

/// Ce que porte ce lancement, d'après sa ligne de commande : une adresse au schéma de l'appli d'abord — un
/// lancement qui en porte une ne remet rien d'autre —, sinon le geste qu'il nomme, sinon les fichiers qu'on lui fait
/// ouvrir, sinon rien.
pub fn porte(arguments: &[String]) -> Message {
    if let Some(adresse) = adresse_portee(arguments.iter().cloned()) {
        return Message::Adresse(adresse);
    }
    if let Some(geste) = geste_porte(arguments) {
        return Message::Geste(geste);
    }
    let remis = fichiers_portes(arguments.iter().cloned());
    if remis.is_empty() {
        Message::Devant
    } else {
        Message::Depot(remis)
    }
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

/// Une ligne de l'autre bout, sans son retour à la ligne, lue avant `echeance` et jamais plus longue que `longueur`.
/// L'échéance vaut pour la ligne entière, pas pour chacun de ses morceaux. Rien de lu : l'autre bout est parti, ce
/// n'est pas une ligne vide.
fn ligne_avant(lecture: &mut BufReader<TcpStream>, longueur: u64, echeance: Instant) -> std::io::Result<String> {
    let mut lue: Vec<u8> = Vec::new();
    loop {
        let reste = echeance.saturating_duration_since(Instant::now());
        if reste.is_zero() {
            return Err(std::io::ErrorKind::TimedOut.into());
        }
        lecture.get_ref().set_read_timeout(Some(reste))?;
        let morceau = lecture.fill_buf()?;
        if morceau.is_empty() {
            // L'autre bout est parti : ce qu'il a dit jusque-là, s'il a dit quelque chose.
            if lue.is_empty() {
                return Err(std::io::ErrorKind::UnexpectedEof.into());
            }
            break;
        }
        let fin = morceau.iter().position(|octet| *octet == b'\n');
        lue.extend_from_slice(&morceau[..fin.unwrap_or(morceau.len())]);
        let pris = fin.map_or(morceau.len(), |f| f + 1);
        lecture.consume(pris);
        if lue.len() as u64 > longueur {
            return Err(std::io::ErrorKind::InvalidData.into());
        }
        if fin.is_some() {
            break;
        }
    }
    let texte = String::from_utf8(lue).map_err(|_| std::io::Error::from(std::io::ErrorKind::InvalidData))?;
    Ok(texte.trim_end_matches('\r').to_string())
}

/// Deux mots comparés sans s'arrêter au premier signe qui diffère : le temps mis ne dit rien du mot.
fn meme_mot(dit: &str, attendu: &str) -> bool {
    dit.len() == attendu.len() && dit.bytes().zip(attendu.bytes()).fold(0u8, |ecart, (a, b)| ecart | (a ^ b)) == 0
}

/// Remet au premier lancement ce que porte celui-ci, et le jeton d'activation que le bureau lui a donné. Vrai s'il
/// l'a reçu.
fn remettre(dossier: &Path, message: &Message) -> bool {
    remettre_avec(dossier, message, jeton_du_lancement().as_deref())
}

fn remettre_avec(dossier: &Path, message: &Message, jeton: Option<&str>) -> bool {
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
        flux.set_write_timeout(Some(DELAI))?;
        let mut lecture = BufReader::new(flux.try_clone()?);
        writeln!(flux, "{appel}")?;
        // Qui ne connaît pas l'autre mot n'est pas l'appli de ce dossier : l'adresse ne lui est pas dite.
        if !meme_mot(&ligne_avant(&mut lecture, LIGNE, Instant::now() + DELAI)?, &reponse) {
            return Ok(false);
        }
        // Une appli qui se ferme n'a pas à passer devant : son jeton n'est pas dit.
        if let Some(jeton) = jeton.filter(|jeton| *message != Message::Quitter && jeton_bien_ecrit(jeton)) {
            writeln!(flux, "{JETON}\t{jeton}")?;
        }
        writeln!(flux, "{}", message.ligne())?;
        Ok(ligne_avant(&mut lecture, LIGNE, Instant::now() + DELAI)? == RECU)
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

/// Ce qu'un second lancement dit au premier : `None`, il n'avait pas le mot ; sinon ce qu'il portait, et le jeton
/// d'activation que son bureau lui avait remis, s'il en avait un.
fn recevoir(flux: TcpStream, garde: &Garde) -> std::io::Result<Option<(Message, Option<String>)>> {
    flux.set_write_timeout(Some(DELAI))?;
    let mut lecture = BufReader::new(flux.try_clone()?);
    let mut flux = flux;
    if !meme_mot(&ligne_avant(&mut lecture, LIGNE, Instant::now() + DELAI)?, &garde.appel) {
        return Ok(None);
    }
    writeln!(flux, "{}", garde.reponse)?;
    // Il a dit le mot : sa ligne peut être longue, celle d'un dépôt porte des chemins.
    let premiere = ligne_avant(&mut lecture, LONGUE, Instant::now() + DELAI)?;
    // Son jeton d'activation, s'il en dit un, vient avant ce qu'il porte ; mal écrit, il n'est pas retenu.
    let dit = premiere.strip_prefix(JETON).and_then(|reste| reste.strip_prefix('\t')).map(str::to_string);
    let (jeton, ligne) = match dit {
        Some(dit) => (Some(dit).filter(|jeton| jeton_bien_ecrit(jeton)), ligne_avant(&mut lecture, LONGUE, Instant::now() + DELAI)?),
        None => (None, premiere),
    };
    let message = Message::lu(&ligne);
    writeln!(flux, "{RECU}")?;
    Ok(Some((message, jeton)))
}

/// Une place parmi les lancements écoutés à la fois, rendue quand son fil finit — quoi qu'il lui arrive.
struct Place(Arc<AtomicUsize>);
impl Drop for Place {
    fn drop(&mut self) {
        self.0.fetch_sub(1, Ordering::SeqCst);
    }
}

/// Écoute les lancements suivants, tant que l'appli vit : chacun est rendu à `a_l_arrivee`, avec ce qu'il portait
/// et son jeton d'activation.
/// Chacun dans son fil — celui qui se tait ne retient pas le suivant —, rendus un à la fois ; qui n'a pas le mot, se
/// tait ou arrive quand la place manque est laissé là.
pub fn ecouter<F: Fn(Message, Option<String>) + Send + 'static>(garde: Garde, a_l_arrivee: F) {
    std::thread::spawn(move || {
        let garde = Arc::new(garde);
        let a_l_arrivee = Arc::new(Mutex::new(a_l_arrivee));
        let ecoutes = Arc::new(AtomicUsize::new(0));
        for flux in garde.ecoute.incoming() {
            let Ok(flux) = flux else { continue };
            let place = Place(ecoutes.clone());
            if ecoutes.fetch_add(1, Ordering::SeqCst) >= A_LA_FOIS {
                continue;
            }
            let (garde, a_l_arrivee) = (garde.clone(), a_l_arrivee.clone());
            std::thread::spawn(move || {
                let _place = place;
                if let Ok(Some((message, jeton))) = recevoir(flux, &garde) {
                    // Un fil que `a_l_arrivee` aurait fait tomber ne ferme pas la porte aux suivants.
                    let rendre = a_l_arrivee.lock().unwrap_or_else(std::sync::PoisonError::into_inner);
                    rendre(message, jeton);
                }
            });
        }
    });
}

/// Prend le verrou du dossier : tant que ce programme vit, personne d'autre ne le prend. `creer` : le fichier du
/// verrou est créé s'il manque — sinon rien n'est créé, et un verrou absent est une erreur comme une autre.
/// Sous Windows, le fichier est ouvert sans partage : personne d'autre ne l'ouvre.
#[cfg(windows)]
fn verrouiller(dossier: &Path, creer: bool) -> std::io::Result<std::fs::File> {
    use std::os::windows::fs::OpenOptionsExt;
    std::fs::OpenOptions::new().write(true).create(creer).truncate(false).share_mode(0).open(dossier.join(crate::lieu::VERROU))
}
/// Ailleurs, le fichier s'ouvre toujours : c'est le verrou posé sur lui (« flock ») qui ne se prend qu'une fois. Il
/// tient à ce fichier ouvert, que le système ferme avec le programme, et dont aucun programme lancé n'hérite.
#[cfg(unix)]
fn verrouiller(dossier: &Path, creer: bool) -> std::io::Result<std::fs::File> {
    use std::os::unix::fs::OpenOptionsExt;
    let verrou = std::fs::OpenOptions::new().write(true).create(creer).truncate(false).mode(0o600).open(dossier.join(crate::lieu::VERROU))?;
    verrou.try_lock()?;
    Ok(verrou)
}

/// Le verrou est tenu par un autre : sous Windows, « le fichier est utilisé par un autre processus »
/// (ERROR_SHARING_VIOLATION, 32) ; ailleurs, le verrou « bloquerait ».
fn tenu(erreur: &std::io::Error) -> bool {
    if cfg!(windows) {
        erreur.raw_os_error() == Some(32)
    } else {
        erreur.kind() == std::io::ErrorKind::WouldBlock
    }
}

/// Ce lancement est-il le premier sur ce dossier de données ? Sinon, ce qu'il portait est remis à celui qui l'est.
pub fn prendre(dossier: &Path, message: &Message) -> Prise {
    crate::lieu::dossier_prive(dossier);
    let debut = std::time::Instant::now();
    loop {
        match verrouiller(dossier, true) {
            Ok(verrou) => return Prise::Premiere(annoncer(dossier, Some(verrou))),
            // Tenu : par l'appli déjà ouverte — qui, si elle s'ouvre à peine, n'écoute pas encore : on y revient —,
            // ou un instant par un autre programme (un antivirus qui le lit) : le verrou se reprend au tour suivant.
            Err(erreur) if tenu(&erreur) => {
                if remettre(dossier, message) {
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

/// Remet ce que porte ce lancement à l'appli ouverte sur ce dossier, s'il y en a une — sans rien y créer ni y
/// prendre : pour un lancement qui ne doit rien ouvrir (une adresse « pecule:// » suivie d'un dossier, `main.rs`).
pub fn joindre(dossier: &Path, message: &Message) -> bool {
    let debut = std::time::Instant::now();
    loop {
        match verrouiller(dossier, false) {
            // Tenu : l'appli y est ouverte — qui, si elle s'ouvre à peine, n'écoute pas encore : on y revient.
            Err(erreur) if tenu(&erreur) => {
                if remettre(dossier, message) {
                    return true;
                }
            }
            // Personne ne tient ce dossier, ou il ne se lit pas : il n'y a personne à joindre.
            _ => return false,
        }
        if debut.elapsed() >= PATIENCE {
            return false;
        }
        std::thread::sleep(PAS);
    }
}

/// Demande à l'appli ouverte sur ce dossier de se fermer, et attend qu'elle l'ait fait : vrai quand plus personne ne
/// tient le dossier — elle s'est fermée, ou aucune n'était ouverte. Rien n'est créé : un dossier qui n'existe pas, ou
/// qui n'a jamais servi, n'a pas d'appli à fermer.
pub fn faire_quitter(dossier: &Path) -> bool {
    let debut = std::time::Instant::now();
    let mut dit = false;
    loop {
        match verrouiller(dossier, false) {
            Ok(_) => return true,
            Err(erreur) if erreur.kind() == std::io::ErrorKind::NotFound => return true,
            // Tenu : tant que l'appli n'a pas entendu la demande — elle s'ouvre peut-être à peine —, on la redit.
            Err(erreur) if tenu(&erreur) => dit = dit || remettre(dossier, &Message::Quitter),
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
        // Ni une autre casse, ni la demande glissée dans une adresse, ni un autre schéma : un simple lancement. Ni un
        // dépôt sans chemin, ou dont les chemins ne sont pas entiers.
        for ligne in ["Quitter", "quitter ", "https://exemple.org/quitter", "fichier.txt", "--quitter", "depot", "depot\t", "depot\tfacture.pdf\t..\\ailleurs.pdf", "Depot\t/tmp/a.pdf", "depot /tmp/a.pdf", "geste", "geste\t", "geste aller:/budget", "Geste\trecherche", "geste\taller:/budget\tquitter", "geste\tréglages", "geste\tlocation.assign('x')"] {
            assert_eq!(Message::lu(ligne), Message::Devant, "{ligne}");
        }
        // Une adresse de l'appli reste une adresse, quoi qu'elle porte : elle n'est jamais lue comme une demande.
        assert!(matches!(Message::lu("pecule://quitter"), Message::Adresse(_)));
        for message in [Message::Devant, Message::Quitter, Message::Adresse(Url::parse("pecule://connexion?code=abc&etat=def").unwrap())] {
            assert_eq!(Message::lu(&message.ligne()), message);
        }
        // Un dépôt : ses chemins entiers, dans l'ordre ; les autres n'y sont pas, et une adresse n'en est jamais un.
        let (un, deux) = (std::env::temp_dir().join("facture d'essai.pdf"), std::env::temp_dir().join("Papiers"));
        let depot = Message::Depot(vec![un.clone(), deux.clone()]);
        assert_eq!(Message::lu(&depot.ligne()), depot);
        assert_eq!(Message::lu(&format!("depot\tnote.txt\t{}", un.display())), Message::Depot(vec![un.clone()]));
        assert!(matches!(Message::lu("pecule://depot"), Message::Adresse(_)));
        // Un geste : son nom, tel quel — bien écrit, sans quoi ce n'est qu'un lancement. Ce qu'il vaut n'est pas
        // décidé ici : « quitter » y est un nom comme un autre, que la fenêtre ne jouera pas (`liste::connu`).
        for geste in ["aller:/budget", "aller:/", "recherche", "assistant-plein", "quitter"] {
            let message = Message::Geste(geste.to_string());
            assert_eq!(Message::lu(&message.ligne()), message, "{geste}");
        }
        assert_eq!(Message::lu(&format!("geste\t{}", "a".repeat(65))), Message::Devant);
        assert!(matches!(Message::lu("pecule://geste"), Message::Adresse(_)));
    }

    #[test]
    fn lit_le_geste_que_nomme_la_ligne_de_commande() {
        let lance = |arguments: &[&str]| porte(&arguments.iter().map(|a| a.to_string()).collect::<Vec<_>>());
        // Ce qu'écrit une tâche de la liste de raccourcis, avec ou sans dossier des données.
        assert_eq!(lance(&["--geste", "aller:/budget"]), Message::Geste("aller:/budget".into()));
        assert_eq!(lance(&["--donnees", "C:\\Users\\Alex\\Pecule", "--geste", "recherche"]), Message::Geste("recherche".into()));
        // Sans nom, ou un nom mal écrit : un simple lancement — et le nom n'est jamais pris pour un fichier remis.
        assert_eq!(lance(&["--geste"]), Message::Devant);
        assert_eq!(lance(&["--geste", "aller:/budget; del"]), Message::Devant);
        assert_eq!(lance(&["--geste", "--donnees"]), Message::Devant);
        let dossier = dossier("geste");
        let facture = dossier.join("facture.pdf");
        std::fs::write(&facture, b"x").unwrap();
        let chemin = facture.to_string_lossy().into_owned();
        assert_eq!(lance(&["--geste", &chemin]), Message::Devant);
        // Le geste passe avant un fichier remis, une adresse de l'appli avant le geste : c'est le retour d'un
        // navigateur, qui ne porte rien d'autre.
        assert_eq!(lance(&[&chemin, "--geste", "recherche"]), Message::Geste("recherche".into()));
        assert!(matches!(lance(&["--geste", "recherche", "pecule://connexion?code=abc"]), Message::Adresse(_)));
        assert!(matches!(lance(&["--geste", "pecule://connexion?code=abc"]), Message::Adresse(_)));
        let _ = std::fs::remove_dir_all(&dossier);
    }

    #[test]
    fn lit_les_fichiers_que_porte_la_ligne_de_commande() {
        let dossier = dossier("fichiers");
        let (facture, papiers) = (dossier.join("facture.pdf"), dossier.join("Papiers"));
        std::fs::write(&facture, b"x").unwrap();
        std::fs::create_dir_all(&papiers).unwrap();
        let texte = |chemin: &Path| chemin.to_string_lossy().into_owned();
        let lance = |arguments: &[String]| porte(arguments);
        // Ce qu'on glisse sur le raccourci : Windows lance le programme avec les chemins, dans l'ordre.
        assert_eq!(lance(&[texte(&facture), texte(&papiers)]), Message::Depot(vec![facture.clone(), papiers.clone()]));
        // Ni une option, ni la valeur qui la suit — le dossier des données existe, et n'est pas un dépôt —, ni ce
        // qui n'existe pas, ni un chemin qui n'est pas entier.
        assert_eq!(lance(&["--donnees".into(), texte(&dossier), "--session".into(), texte(&facture)]), Message::Depot(vec![facture.clone()]));
        assert_eq!(lance(&["--recette".into(), texte(&facture), "--donnees".into(), texte(&dossier)]), Message::Devant);
        assert_eq!(lance(&[texte(&dossier.join("absent.pdf")), "facture.pdf".into(), "--session".into()]), Message::Devant);
        assert_eq!(lance(&[]), Message::Devant);
        // Un lancement qui porte une adresse de l'appli ne remet rien d'autre : c'est le retour d'un navigateur.
        assert!(matches!(lance(&[texte(&facture), "pecule://connexion?code=abc".into()]), Message::Adresse(_)));
        // Les options qui portent une valeur sont celles que la coque lit ainsi.
        let lues: Vec<&str> = include_str!("main.rs").split("option(\"").skip(1).filter_map(|suite| suite.split('"').next()).filter(|nom| nom.starts_with("--")).collect();
        assert!(!lues.is_empty() && lues.iter().all(|nom| AVEC_VALEUR.contains(nom)), "{lues:?}");
        let _ = std::fs::remove_dir_all(&dossier);
    }

    #[test]
    fn une_appli_qui_se_rouvre_ne_garde_que_ce_qui_dit_ou_elle_travaille() {
        let garde = |arguments: &[&str]| a_garder(arguments).join(" ");
        assert_eq!(garde(&[]), "");
        assert_eq!(garde(&["--recette", "/tmp/essai/recette.sock", "--donnees", "/tmp/essai/Mon Pécule"]), "--recette /tmp/essai/recette.sock --donnees /tmp/essai/Mon Pécule");
        // Ce que le lancement portait a déjà été remis : ni l'adresse qu'un navigateur a rendue, ni les fichiers
        // qu'on lui faisait ouvrir, ni un geste — et une option d'un autre genre ne vaut pas pour une appli rouverte.
        assert_eq!(garde(&["pecule://connexion?code=abc"]), "");
        assert_eq!(garde(&["/home/alex/facture.pdf", "--donnees", "/tmp/essai", "/home/alex/Papiers"]), "--donnees /tmp/essai");
        assert_eq!(garde(&["--geste", "aller:/budget", "--session", "--quitter", "--desinscrire"]), "");
        // La valeur d'une option n'est jamais lue comme une option : un geste nommé « --donnees » n'ouvre aucun dossier.
        assert_eq!(garde(&["--geste", "--donnees", "/tmp/ailleurs"]), "");
        assert_eq!(garde(&["--donnees", "--recette", "/tmp/essai/recette.sock"]), "--donnees --recette");
        // Une option sans sa valeur ne se garde pas à moitié.
        assert_eq!(garde(&["--recette", "/tmp/essai/recette.sock", "--donnees"]), "--recette /tmp/essai/recette.sock");
        // Ce qui dit où l'appli travaille porte une valeur, et se lit comme les autres options.
        assert!(DU_LIEU.iter().all(|nom| AVEC_VALEUR.contains(nom)));
        // Un argument que le système n'écrit pas en Unicode est gardé tel quel, à l'octet près.
        #[cfg(unix)]
        {
            use std::ffi::OsString;
            use std::os::unix::ffi::OsStringExt;
            let coupe = OsString::from_vec(b"/tmp/Mon P\xc3".to_vec());
            assert_eq!(a_garder(&[OsString::from("--donnees"), coupe.clone(), coupe.clone()]), vec![OsString::from("--donnees"), coupe]);
        }
    }

    #[test]
    fn le_jeton_d_activation_se_lit_dans_l_environnement_du_lancement() {
        let dans = |paires: &[(&str, &str)]| {
            let paires: Vec<(String, String)> = paires.iter().map(|(nom, valeur)| (nom.to_string(), valeur.to_string())).collect();
            jeton_porte(move |nom| paires.iter().find(|(n, _)| n == nom).map(|(_, valeur)| valeur.clone()))
        };
        // Lancé d'un terminal : rien.
        assert_eq!(dans(&[]), None);
        // Sous Wayland, puis sous X11 — et celui de Wayland d'abord, quand le bureau écrit les deux.
        assert_eq!(dans(&[("XDG_ACTIVATION_TOKEN", "b1946ac9-2492-4d34-9b5e-3f0e3f0a7c11")]).as_deref(), Some("b1946ac9-2492-4d34-9b5e-3f0e3f0a7c11"));
        assert_eq!(dans(&[("DESKTOP_STARTUP_ID", "bureau/pecule/4242-3-angers_TIME5550123")]).as_deref(), Some("bureau/pecule/4242-3-angers_TIME5550123"));
        assert_eq!(dans(&[("DESKTOP_STARTUP_ID", "x11_TIME1"), ("XDG_ACTIVATION_TOKEN", "wayland-7")]).as_deref(), Some("wayland-7"));
        // Un jeton mal écrit n'est pas dit : vide, trop long, ou qui couperait la ligne.
        assert_eq!(dans(&[("XDG_ACTIVATION_TOKEN", "")]), None);
        assert_eq!(dans(&[("XDG_ACTIVATION_TOKEN", &"a".repeat(257))]), None);
        assert_eq!(dans(&[("XDG_ACTIVATION_TOKEN", "un jeton")]), None);
        assert_eq!(dans(&[("XDG_ACTIVATION_TOKEN", "jeton\nquitter")]), None);
        assert_eq!(dans(&[("XDG_ACTIVATION_TOKEN", "jeton\tdepot")]), None);
        // Celui de Wayland mal écrit : celui de X11, s'il est bon.
        assert_eq!(dans(&[("XDG_ACTIVATION_TOKEN", "é"), ("DESKTOP_STARTUP_ID", "x11_TIME1")]).as_deref(), Some("x11_TIME1"));
    }

    #[test]
    fn un_second_lancement_cede_son_jeton_d_activation_au_premier() {
        let dossier = dossier("jeton");
        let garde = annoncer(&dossier, None).expect("une écoute sur la machine");
        let (dit, entendu) = channel();
        ecouter(garde, move |message, jeton| dit.send((message, jeton)).unwrap());
        let recu = || entendu.recv_timeout(Duration::from_secs(5)).unwrap();
        // Le jeton arrive avec ce que le lancement portait, quoi qu'il porte.
        assert!(remettre_avec(&dossier, &Message::Devant, Some("wayland-7")));
        assert_eq!(recu(), (Message::Devant, Some("wayland-7".to_string())));
        let retour = Url::parse("pecule://connexion?code=abc&etat=def").unwrap();
        assert!(remettre_avec(&dossier, &Message::Adresse(retour.clone()), Some("x11_TIME5550123")));
        assert_eq!(recu(), (Message::Adresse(retour), Some("x11_TIME5550123".to_string())));
        assert!(remettre_avec(&dossier, &Message::Geste("recherche".into()), Some("wayland-8")));
        assert_eq!(recu(), (Message::Geste("recherche".into()), Some("wayland-8".to_string())));
        // Sans jeton, rien ne change : la ligne du message, seule.
        assert!(remettre_avec(&dossier, &Message::Devant, None));
        assert_eq!(recu(), (Message::Devant, None));
        // Un jeton mal écrit n'est pas dit, et ce que le lancement portait arrive quand même.
        assert!(remettre_avec(&dossier, &Message::Devant, Some("un jeton")));
        assert_eq!(recu(), (Message::Devant, None));
        // Une appli qu'on ferme n'a pas à passer devant.
        assert!(remettre_avec(&dossier, &Message::Quitter, Some("wayland-9")));
        assert_eq!(recu(), (Message::Quitter, None));
        let _ = std::fs::remove_dir_all(&dossier);
    }

    #[test]
    fn un_jeton_mal_ecrit_dit_sur_le_fil_n_est_pas_retenu() {
        let dossier = dossier("jeton-brut");
        let garde = annoncer(&dossier, None).expect("une écoute sur la machine");
        let annonce: Value = serde_json::from_str(&std::fs::read_to_string(dossier.join(ANNONCE)).unwrap()).unwrap();
        let (dit, entendu) = channel();
        ecouter(garde, move |message, jeton| dit.send((message, jeton)).unwrap());
        // Un programme qui a le mot et écrit ses lignes lui-même : le jeton trop long est laissé, la suite est lue.
        let dire = |jeton: &str, suite: &str| {
            let mut flux = TcpStream::connect((Ipv4Addr::LOCALHOST, u16::try_from(annonce["port"].as_u64().unwrap()).unwrap())).unwrap();
            let mut lecture = BufReader::new(flux.try_clone().unwrap());
            writeln!(flux, "{}", annonce["appel"].as_str().unwrap()).unwrap();
            let mut reponse = String::new();
            lecture.read_line(&mut reponse).unwrap();
            writeln!(flux, "jeton\t{jeton}").unwrap();
            writeln!(flux, "{suite}").unwrap();
            let mut recu = String::new();
            lecture.read_line(&mut recu).unwrap();
            recu.trim_end().to_string()
        };
        assert_eq!(dire(&"a".repeat(300), "quitter"), RECU);
        assert_eq!(entendu.recv_timeout(Duration::from_secs(5)).unwrap(), (Message::Quitter, None));
        assert_eq!(dire("avec espace", ""), RECU);
        assert_eq!(entendu.recv_timeout(Duration::from_secs(5)).unwrap(), (Message::Devant, None));
        assert_eq!(dire("wayland-7", "geste\trecherche"), RECU);
        assert_eq!(entendu.recv_timeout(Duration::from_secs(5)).unwrap(), (Message::Geste("recherche".into()), Some("wayland-7".to_string())));
        let _ = std::fs::remove_dir_all(&dossier);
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
        ecouter(garde, move |message, _| dit.send(message).unwrap());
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
    fn le_premier_tient_le_dossier_et_le_second_lui_remet_ce_qu_il_porte() {
        let dossier = dossier("prise");
        // Personne sur ce dossier : rien à joindre, personne à fermer — et rien n'y est créé pour le savoir.
        assert!(!joindre(&dossier, &Message::Devant));
        assert!(faire_quitter(&dossier));
        assert_eq!(std::fs::read_dir(&dossier).unwrap().count(), 0);
        let Prise::Premiere(Some(garde)) = prendre(&dossier, &Message::Devant) else { panic!("le premier lancement n'a pas pris le dossier") };
        assert!(dossier.join(crate::lieu::VERROU).exists() && dossier.join(ANNONCE).exists());
        // Le verrou est tenu : personne d'autre ne le prend, qu'il le crée ou non.
        assert!(verrouiller(&dossier, true).is_err_and(|erreur| tenu(&erreur)));
        assert!(verrouiller(&dossier, false).is_err_and(|erreur| tenu(&erreur)));
        let (dit, entendu) = channel();
        ecouter(garde, move |message, _| dit.send(message).unwrap());
        // Un second lancement n'ouvre rien : ce qu'il portait arrive au premier.
        let retour = Url::parse("pecule://connexion?code=abc&etat=def").unwrap();
        assert!(matches!(prendre(&dossier, &Message::Adresse(retour.clone())), Prise::Seconde));
        assert_eq!(entendu.recv_timeout(Duration::from_secs(5)).unwrap(), Message::Adresse(retour));
        // Un lancement qui ne doit rien ouvrir joint l'appli ouverte, de même.
        assert!(joindre(&dossier, &Message::Devant));
        assert_eq!(entendu.recv_timeout(Duration::from_secs(5)).unwrap(), Message::Devant);
        let _ = std::fs::remove_dir_all(&dossier);
    }

    #[test]
    fn un_verrou_lache_se_reprend() {
        let dossier = dossier("verrou");
        // Sans le fichier du verrou, rien à prendre si l'on ne crée rien : ce n'est pas un verrou tenu.
        assert!(verrouiller(&dossier, false).is_err_and(|erreur| erreur.kind() == std::io::ErrorKind::NotFound && !tenu(&erreur)));
        let premier = verrouiller(&dossier, true).expect("le verrou d'un dossier libre");
        assert!(verrouiller(&dossier, false).is_err_and(|erreur| tenu(&erreur)));
        // Le programme qui le tenait n'est plus — ici, son fichier se ferme — : le suivant le prend.
        drop(premier);
        assert!(verrouiller(&dossier, false).is_ok());
        let _ = std::fs::remove_dir_all(&dossier);
    }

    #[test]
    fn sans_le_mot_rien_n_est_ecoute() {
        let dossier = dossier("mot");
        let garde = annoncer(&dossier, None).expect("une écoute sur la machine");
        let port = garde.ecoute.local_addr().unwrap().port();
        let (dit, entendu) = channel();
        ecouter(garde, move |message, _| dit.send(message).unwrap());
        // Un programme qui trouve le port sans connaître le mot : pas de réponse, et rien n'arrive à la fenêtre —
        // ni une adresse, ni la demande de se fermer.
        for glisse in ["pecule://connexion?code=abc&etat=def", QUITTER] {
            let mut intrus = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
            intrus.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
            // D'une seule écriture, et sans en attendre le succès : l'écoute ferme dès qu'elle a lu un mot faux, et
            // une écriture en plusieurs fois trouvait parfois la connexion déjà rompue (vu une fois sous Windows).
            let _ = intrus.write_all(format!("{}\n{glisse}\n", "0".repeat(32)).as_bytes());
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
    fn qui_se_tait_ne_retient_pas_l_ecoute() {
        use std::io::Read;
        let dossier = dossier("silence");
        let garde = annoncer(&dossier, None).expect("une écoute sur la machine");
        let port = garde.ecoute.local_addr().unwrap().port();
        let (dit, entendu) = channel();
        ecouter(garde, move |message, _| dit.send(message).unwrap());
        let venir = || TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
        // Des programmes de la machine trouvent le port et ne disent rien ; un autre égrène un mot, signe à signe.
        let muets: Vec<TcpStream> = (0..4).map(|_| venir()).collect();
        let mut lent = venir();
        lent.set_read_timeout(Some(Duration::from_millis(20))).unwrap();
        lent.write_all(b"0").unwrap();
        // Le lancement de la personne passe aussitôt : il n'attend pas son tour derrière eux.
        let debut = Instant::now();
        assert!(remettre(&dossier, &Message::Devant));
        assert_eq!(entendu.recv_timeout(Duration::from_secs(5)).unwrap(), Message::Devant);
        assert!(debut.elapsed() < DELAI, "le lancement a attendu {:?} derrière ceux qui se taisent", debut.elapsed());
        // Celui qui égrène son mot est laissé là à l'échéance de la ligne — pas un délai de plus à chaque signe.
        let mut laisse = false;
        while debut.elapsed() < DELAI * 3 && !laisse {
            let _ = lent.write_all(b"0");
            std::thread::sleep(Duration::from_millis(200));
            laisse = matches!(lent.read(&mut [0u8; 1]), Ok(0)) || lent.write_all(b"0").is_err();
        }
        assert!(laisse, "une ligne dite signe à signe tient encore l'écoute après {:?}", debut.elapsed());
        assert!(debut.elapsed() < DELAI * 2, "laissé là après {:?} seulement", debut.elapsed());
        // Plus de visiteurs que l'appli n'en écoute à la fois : celui qui arrive alors est laissé là, sans attendre…
        let foule: Vec<TcpStream> = (0..A_LA_FOIS + 4).map(|_| venir()).collect();
        std::thread::sleep(Duration::from_millis(200));
        let plein = Instant::now();
        let mut passe = remettre(&dossier, &Message::Devant);
        assert!(plein.elapsed() < DELAI, "un lancement de trop a attendu {:?}", plein.elapsed());
        // … et il passe dès que ceux qui se taisent sont arrivés à leur échéance : un vrai lancement y revient.
        while !passe && plein.elapsed() < DELAI * 3 {
            std::thread::sleep(Duration::from_millis(200));
            passe = remettre(&dossier, &Message::Devant);
        }
        assert!(passe, "l'écoute reste tenue par ceux qui se taisent");
        assert_eq!(entendu.recv_timeout(Duration::from_secs(5)).unwrap(), Message::Devant);
        drop((muets, foule));
        let _ = std::fs::remove_dir_all(&dossier);
    }

    #[test]
    fn une_ligne_se_lit_entiere_ou_pas_du_tout() {
        let ecoute = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
        let port = ecoute.local_addr().unwrap().port();
        let dire = |morceaux: Vec<&'static [u8]>| {
            let mut dit = TcpStream::connect((Ipv4Addr::LOCALHOST, port)).unwrap();
            let (flux, _) = ecoute.accept().unwrap();
            std::thread::spawn(move || {
                for morceau in morceaux {
                    let _ = dit.write_all(morceau);
                    std::thread::sleep(Duration::from_millis(30));
                }
                // Il ne s'en va pas aussitôt : qui attend la suite l'attend jusqu'à son échéance.
                std::thread::sleep(Duration::from_millis(400));
            });
            BufReader::new(flux)
        };
        let dans = |millisecondes| Instant::now() + Duration::from_millis(millisecondes);
        // Dite en plusieurs fois, la ligne est rendue entière, sans son retour à la ligne ; ce qui la suit reste à lire.
        let mut lecture = dire(vec![b"pecule://conn", b"exion?code=abc\r\nrec", b"u\n"]);
        assert_eq!(ligne_avant(&mut lecture, LIGNE, dans(2000)).unwrap(), "pecule://connexion?code=abc");
        assert_eq!(ligne_avant(&mut lecture, LIGNE, dans(2000)).unwrap(), "recu");
        // L'autre bout parti sans rien dire : ce n'est pas une ligne vide.
        assert_eq!(ligne_avant(&mut lecture, LIGNE, dans(2000)).unwrap_err().kind(), std::io::ErrorKind::UnexpectedEof);
        // Une ligne trop longue n'est pas rendue coupée : elle n'est pas rendue.
        let mut lecture = dire(vec![b"0123456789abcdef\n"]);
        assert_eq!(ligne_avant(&mut lecture, 8, dans(2000)).unwrap_err().kind(), std::io::ErrorKind::InvalidData);
        // Passée l'échéance, rien n'est attendu de plus — même d'un bout qui vient de dire un morceau.
        let mut lecture = dire(vec![b"le", b"nt"]);
        let debut = Instant::now();
        assert!(ligne_avant(&mut lecture, LIGNE, dans(150)).is_err());
        assert!((Duration::from_millis(140)..Duration::from_millis(390)).contains(&debut.elapsed()), "rendu après {:?}", debut.elapsed());
        // Deux mots se comparent d'un bout à l'autre.
        assert!(meme_mot("abcd", "abcd") && !meme_mot("abcd", "abce") && !meme_mot("abc", "abcd") && !meme_mot("", "a"));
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
