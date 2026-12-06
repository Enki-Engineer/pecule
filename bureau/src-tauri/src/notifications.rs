// Les notifications de l'ordinateur. Celles de Pécule sont des notifications web : c'est un navigateur qui les
// reçoit, et la fenêtre embarquée de l'appli n'en est pas un. L'appli les affiche donc elle-même, par le centre de
// notifications du système : toutes les minutes, tant qu'elle tourne (sur Mac, fenêtre fermée comprise), elle fait
// demander au serveur, par la page elle-même, ce qui attend cet ordinateur — donc avec la session de la fenêtre,
// pour le membre qui y est connecté — et le montre. La coque ne lit ni les témoins de la fenêtre ni le réseau : la
// page rend la réponse du serveur par une adresse de la coque (« pecule-action://notifications?geste=recues »), et
// celle-ci n'en retient que des textes, un chemin de Pécule, et ce qu'elle n'a pas déjà montré. Appli quittée, rien
// n'arrive : réveiller une appli fermée passe par le service de push du système, qu'elle n'a pas.
//
// Sur Mac, le système pose une question avant la première notification, et rend le clic à l'appli elle-même. Sous
// Windows, il ne demande rien — les notifications d'une appli installée sont permises tant qu'on ne les a pas
// coupées dans ses paramètres — et il ne connaît l'appli que par le raccourci que son installateur a posé : lancée
// d'ailleurs, elle n'en affiche pas. Le clic y revient par une adresse au schéma de l'appli, que Windows ouvre comme
// il ouvre le retour d'une connexion (`instance.rs`) ; n'importe quel site peut en écrire une, celle d'une
// notification porte donc un mot tiré à ce lancement, sans lequel elle ne mène nulle part (`clic`).
//
// En recette, personne n'est là pour répondre à la question du système, et aucune vraie notification ne doit sortir :
// l'autorisation est celle que la recette a réglée, et chaque notification est notée au journal.
use std::sync::atomic::{AtomicU64, AtomicU8, Ordering};
use std::sync::OnceLock;
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use tauri::{AppHandle, Manager};

use crate::Coque;

static APPLI: OnceLock<AppHandle> = OnceLock::new();
/// L'autorisation que rend la recette (voir `Etat::de`).
pub static ETAT_RECETTE: AtomicU8 = AtomicU8::new(0);

/// Ce que l'ordinateur dit des notifications de l'appli.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Etat {
    /// La question n'a pas encore été posée (sur Mac : Windows n'en pose pas).
    ADemander,
    Accordees,
    /// Refusées par la personne : elles se rétablissent dans les réglages de l'ordinateur.
    Refusees,
    /// L'appli n'est pas en mesure d'en afficher (lancée hors de son paquet, ou sans avoir été installée).
    Indisponibles,
}

impl Etat {
    /// Le mot écrit sur la page (`data-pecule-notifications`), lu par les réglages de Pécule.
    pub fn mot(self) -> &'static str {
        match self {
            Etat::ADemander => "a-demander",
            Etat::Accordees => "accordees",
            Etat::Refusees => "refusees",
            Etat::Indisponibles => "indisponibles",
        }
    }
    pub fn de(mot: &str) -> Option<Etat> {
        [Etat::ADemander, Etat::Accordees, Etat::Refusees, Etat::Indisponibles].into_iter().find(|e| e.mot() == mot)
    }
    fn de_recette() -> Etat {
        match ETAT_RECETTE.load(Ordering::SeqCst) {
            1 => Etat::Accordees,
            2 => Etat::Refusees,
            3 => Etat::Indisponibles,
            _ => Etat::ADemander,
        }
    }
    pub fn pour_recette(self) -> u8 {
        match self {
            Etat::ADemander => 0,
            Etat::Accordees => 1,
            Etat::Refusees => 2,
            Etat::Indisponibles => 3,
        }
    }
}

/// Ce que la fenêtre écrit sur une page de Pécule : l'identifiant de cet ordinateur pour les notifications, et où en
/// est leur autorisation. La page n'a pas d'autre moyen de le savoir, et ses réglages en dépendent.
pub fn dire(appareil: &str, etat: Etat) -> String {
    format!(
        "document.documentElement.dataset.peculeAppareil = '{}'; document.documentElement.dataset.peculeNotifications = '{}'; window.dispatchEvent(new Event('pecule-notifications'));",
        appareil.chars().filter(|c| c.is_ascii_hexdigit()).collect::<String>(),
        etat.mot()
    )
}

/// Une notification que le serveur garde pour cet ordinateur. Rien n'en est retenu d'autre que du texte et un chemin
/// de Pécule : c'est là que mène le clic.
#[derive(Debug, PartialEq)]
pub struct Notification {
    /// Son numéro dans la file de cet ordinateur : il croît d'une notification à la suivante.
    pub numero: u64,
    pub titre: String,
    pub texte: String,
    pub vers: String,
}

/// Lit la réponse du serveur (`GET /api/push/desktop`) : ce qu'il y a à montrer, et le numéro de la dernière
/// notification relevée, à redonner la fois suivante. Une notification sans titre est écartée ; un lien qui mènerait
/// ailleurs que dans Pécule est ramené à l'accueil.
pub fn lire(reponse: &[u8]) -> (Vec<Notification>, Option<u64>) {
    let Ok(valeur) = serde_json::from_slice::<Value>(reponse) else { return (vec![], None) };
    let dernier = valeur["last"].as_u64();
    let Some(liste) = valeur["notifications"].as_array() else { return (vec![], dernier) };
    let recues = liste
        .iter()
        .take(10)
        .filter_map(|n| {
            let titre = n["title"].as_str()?.trim();
            if titre.is_empty() {
                return None;
            }
            let vers = n["url"].as_str().filter(|u| chemin_de_pecule(u)).unwrap_or("/");
            Some(Notification { numero: n["id"].as_u64()?, titre: titre.chars().take(200).collect(), texte: n["body"].as_str().unwrap_or("").chars().take(400).collect(), vers: vers.to_string() })
        })
        .collect();
    (recues, dernier)
}

/// Un chemin de Pécule, et rien d'autre : ni adresse complète, ni « //ailleurs », ni retour arrière.
pub fn chemin_de_pecule(chemin: &str) -> bool {
    chemin.starts_with('/') && !chemin.starts_with("//") && !chemin.contains('\\') && !chemin.contains("..") && chemin.len() <= 200 && !chemin.chars().any(|c| c.is_control() || c.is_whitespace())
}

/// L'heure qu'il est, en temps universel, comme l'écrit le journal du serveur (« 2026-11-30T10:12:03Z »).
fn heure(depuis_1970: u64) -> String {
    let (jours, reste) = (depuis_1970 / 86_400, depuis_1970 % 86_400);
    // Du nombre de jours à la date : l'algorithme « civil_from_days », sans bibliothèque.
    let z = jours as i64 + 719_468;
    let ere = z.div_euclid(146_097);
    let jour_ere = z.rem_euclid(146_097);
    let an_ere = (jour_ere - jour_ere / 1_460 + jour_ere / 36_524 - jour_ere / 146_096) / 365;
    let jour_an = jour_ere - (365 * an_ere + an_ere / 4 - an_ere / 100);
    let mp = (5 * jour_an + 2) / 153;
    let (jour, mois) = (jour_an - (153 * mp + 2) / 5 + 1, if mp < 10 { mp + 3 } else { mp - 9 });
    let an = an_ere + ere * 400 + i64::from(mois <= 2);
    format!("{an:04}-{mois:02}-{jour:02}T{:02}:{:02}:{:02}Z", reste / 3600, reste % 3600 / 60, reste % 60)
}

/// Note au journal de la coque (`journaux/coque.log`, à côté de ceux du serveur et de la base) ce qui se passe avec
/// le centre de notifications : c'est le seul endroit où lire pourquoi une notification n'apparaît pas. Jamais le
/// texte d'une notification : il parle des comptes.
pub fn consigner(texte: &str) {
    consigner_sous("notifications", texte);
}

/// La même note, pour un autre sujet que les notifications (le Pécule de l'ordinateur effacé).
pub fn consigner_sous(sujet: &str, texte: &str) {
    let Some(app) = APPLI.get() else { return };
    let Some(dossier) = app.state::<Coque>().dossier.lock().unwrap().clone() else { return };
    let maintenant = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs());
    use std::io::Write;
    // Reliée à un Pécule en ligne, la coque n'a pas de superviseur pour créer ce dossier.
    crate::lieu::dossier_prive(&dossier.join("journaux"));
    if let Ok(mut fichier) = std::fs::OpenOptions::new().create(true).append(true).open(dossier.join("journaux").join("coque.log")) {
        let _ = writeln!(fichier, "{} [{sujet}] {texte}", heure(maintenant));
    }
}

/// L'identifiant de l'appli, lu dans ses réglages sans attendre que Tauri soit monté : le désinstallateur demande
/// d'oublier ses notifications à un programme qui n'ouvre rien.
#[cfg(any(windows, test))]
pub(crate) fn identifiant_des_reglages() -> String {
    serde_json::from_str::<Value>(include_str!("../tauri.conf.json")).ok().and_then(|reglages| reglages["identifier"].as_str().map(str::to_owned)).unwrap_or_default()
}

/// Retire du centre de notifications de Windows ce que l'appli y a laissé. Le désinstallateur le demande
/// (« --oublier-notifications », `accroches.nsh`) : Windows garde les notifications d'une appli partie, et leur clic
/// — une adresse « pecule://… » que plus rien n'ouvre — ne mènerait nulle part. Une mise à jour ne le demande pas.
#[cfg(windows)]
pub fn oublier() -> bool {
    systeme::oublier().is_ok()
}

/// Note au journal ce que Windows répond des notifications de l'appli quand ce n'est pas un réglage. La même phrase
/// n'y est pas redite, et rien n'est retenu tant que le dossier des données, où vit le journal, n'est pas connu.
#[cfg(windows)]
fn consigner_une_fois(texte: &str) {
    static DITES: std::sync::Mutex<Vec<String>> = std::sync::Mutex::new(Vec::new());
    let Some(app) = APPLI.get() else { return };
    if app.state::<Coque>().dossier.lock().unwrap().is_none() {
        return;
    }
    let mut dites = DITES.lock().unwrap();
    if !dites.iter().any(|dite| dite == texte) {
        dites.push(texte.to_string());
        consigner(texte);
    }
}

pub fn preparer(app: &AppHandle) {
    let _ = APPLI.set(app.clone());
    if reelles(app) {
        systeme::ecouter();
    }
}

/// Le système connaît-il l'appli ? Sous Windows : elle y est installée — ce qui s'inscrit auprès de lui (les
/// notifications, l'ouverture avec la session) n'a de sens que pour elle.
#[cfg(windows)]
pub fn installee() -> bool {
    systeme::en_paquet()
}

/// Vrai si l'appli passe par le centre de notifications de l'ordinateur : hors recette, et connue du système — sur
/// Mac, lancée depuis son paquet ; sous Windows, installée. `PECULE_NOTIFICATIONS_REELLES=1` le force pour un essai.
fn reelles(app: &AppHandle) -> bool {
    let forcees = std::env::var("PECULE_NOTIFICATIONS_REELLES").is_ok_and(|v| v == "1");
    (forcees || !app.state::<Coque>().recette) && systeme::en_paquet()
}

/// Où en est l'autorisation.
pub fn etat(app: &AppHandle, rendre: impl FnOnce(Etat) + Send + 'static) {
    if reelles(app) {
        systeme::etat(rendre);
    } else if app.state::<Coque>().recette {
        rendre(Etat::de_recette());
    } else {
        rendre(Etat::Indisponibles);
    }
}

/// Pose la question du système (« Pécule souhaite vous envoyer des notifications »), si elle ne l'a jamais été.
pub fn demander(app: &AppHandle, rendre: impl FnOnce(Etat) + Send + 'static) {
    let coque = app.state::<Coque>();
    if reelles(app) {
        systeme::demander(move |etat| {
            consigner(&format!("question posée au système : {}", etat.mot()));
            rendre(etat);
        });
    } else if coque.recette {
        if Etat::de_recette() == Etat::ADemander {
            let accorde = crate::dialogues::REPONSE_RECETTE.load(Ordering::SeqCst);
            ETAT_RECETTE.store(if accorde { Etat::Accordees } else { Etat::Refusees }.pour_recette(), Ordering::SeqCst);
        }
        coque.noter(json!({ "notifications": "demande", "etat": Etat::de_recette().mot() }));
        rendre(Etat::de_recette());
    } else {
        rendre(Etat::Indisponibles);
    }
}

/// Le pas et la durée de la veille qui suit une question (`veiller`).
const VEILLE_PAS: Duration = Duration::from_secs(2);
const VEILLE_DUREE: Duration = Duration::from_secs(300);
/// La veille en cours : la dernière lancée seule continue.
static VEILLE: AtomicU64 = AtomicU64::new(0);

/// La question du Mac ne reste que quelques secondes à l'écran, et vaut alors un refus — mais la personne peut
/// encore donner son accord après coup (centre de notifications, réglages du Mac), sans que rien ne le dise à
/// l'appli. Après une question restée sans accord, la coque regarde donc un moment ce que répond le Mac, et le redit
/// à la page dès que cela change : l'écran suit, sans qu'il faille le recharger. `connu` : ce que la page sait.
pub fn veiller(app: &AppHandle, connu: Etat) {
    let tour = VEILLE.fetch_add(1, Ordering::SeqCst) + 1;
    if matches!(connu, Etat::Accordees | Etat::Indisponibles) {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        let fin = Instant::now() + VEILLE_DUREE;
        while Instant::now() < fin {
            std::thread::sleep(VEILLE_PAS);
            if VEILLE.load(Ordering::SeqCst) != tour {
                return;
            }
            let (envoi, reception) = std::sync::mpsc::channel();
            etat(&app, move |e| {
                let _ = envoi.send(e);
            });
            let Ok(maintenant) = reception.recv_timeout(Duration::from_secs(10)) else { continue };
            if maintenant != connu {
                consigner(&format!("réponse du système changée après coup : {}", maintenant.mot()));
                if let Some(fenetre) = crate::fenetre_sur_pecule(&app) {
                    dire_a(&app, &fenetre);
                }
                return;
            }
        }
    });
}

/// Ouvre les réglages de l'ordinateur, à la page des notifications : c'est là qu'un refus se lève.
pub fn ouvrir_reglages(app: &AppHandle) {
    let coque = app.state::<Coque>();
    coque.noter(json!({ "notifications": "reglages" }));
    if !coque.recette {
        #[cfg(target_os = "macos")]
        let _ = std::process::Command::new("/usr/bin/open").arg("x-apple.systempreferences:com.apple.Notifications-Settings.extension").spawn();
        #[cfg(windows)]
        let _ = tauri_plugin_opener::open_url("ms-settings:notifications", None::<&str>);
    }
}

/// Affiche une notification. En recette, elle est notée, pas affichée.
pub fn montrer(app: &AppHandle, n: &Notification) {
    let coque = app.state::<Coque>();
    #[cfg(not(windows))]
    coque.noter(json!({ "notification": { "titre": n.titre, "texte": n.texte, "vers": n.vers } }));
    // Sous Windows, le clic revient par une adresse : la recette la lit, pour la faire ouvrir comme Windows le ferait.
    #[cfg(windows)]
    coque.noter(json!({ "notification": { "titre": n.titre, "texte": n.texte, "vers": n.vers }, "clic": adresse_du_clic(&n.vers) }));
    if reelles(app) {
        consigner(&format!("notification n° {} remise au système", n.numero));
        systeme::montrer(n);
    }
}

/// L'adresse que porte une notification de Windows, sans ce qu'elle dit : son clic la fait ouvrir par le système.
#[cfg(any(windows, test))]
const CLIC: &str = "pecule://ouvrir";

/// Le mot de ce lancement : seules les notifications que cette appli montre le portent.
#[cfg(any(windows, test))]
fn mot() -> &'static str {
    static MOT: OnceLock<String> = OnceLock::new();
    MOT.get_or_init(|| {
        let mut octets = [0u8; 16];
        crate::apparence::hasard(&mut octets);
        octets.iter().map(|o| format!("{o:02x}")).collect()
    })
}

/// L'adresse que le clic sur une notification fait ouvrir à Windows : l'écran où elle mène, et le mot de ce lancement.
#[cfg(any(windows, test))]
pub fn adresse_du_clic(vers: &str) -> String {
    tauri::Url::parse_with_params(CLIC, [("vers", vers), ("mot", mot())]).map(String::from).unwrap_or_default()
}

/// Ce qu'une adresse au schéma de l'appli dit d'un clic sur une notification : le chemin de Pécule où il mène. Rien
/// si elle n'en est pas une, si elle ne porte pas le mot de ce lancement — écrite par un site, ou restée d'un
/// lancement d'avant : la fenêtre revient devant, sans changer d'écran — ou si elle mènerait hors de Pécule.
#[cfg(any(windows, test))]
pub fn clic(adresse: &tauri::Url) -> Option<String> {
    if adresse.scheme() != crate::connexion::SCHEMA || adresse.host_str() != Some("ouvrir") {
        return None;
    }
    let lu = |nom: &str| adresse.query_pairs().find(|(n, _)| n == nom).map(|(_, valeur)| valeur.into_owned());
    let (vers, dit) = (lu("vers")?, lu("mot")?);
    // Comparé d'un bout à l'autre : le temps de la réponse ne dit pas où le mot diffère.
    let meme = dit.len() == mot().len() && dit.bytes().zip(mot().bytes()).fold(0u8, |ecart, (a, b)| ecart | (a ^ b)) == 0;
    (meme && chemin_de_pecule(&vers)).then_some(vers)
}

/// Un texte tel que XML l'admet : ses signes réservés sont écrits autrement, et ce qu'il n'admet pas du tout — qui
/// ferait refuser la notification entière — est retiré.
#[cfg(any(windows, test))]
fn xml(texte: &str) -> String {
    let mut ecrit = String::with_capacity(texte.len());
    for signe in texte.chars() {
        match signe {
            '&' => ecrit.push_str("&amp;"),
            '<' => ecrit.push_str("&lt;"),
            '>' => ecrit.push_str("&gt;"),
            '"' => ecrit.push_str("&quot;"),
            '\'' => ecrit.push_str("&apos;"),
            '\t' | '\n' | '\r' => ecrit.push(signe),
            signe if signe.is_control() || matches!(signe, '\u{fffe}' | '\u{ffff}') => {}
            signe => ecrit.push(signe),
        }
    }
    ecrit
}

/// Ce que Windows reçoit pour afficher une notification : son titre, son texte s'il y en a un, et l'adresse que son
/// clic fait ouvrir — par le système, comme une adresse de l'appli, sans que celle-ci ait à être encore là.
#[cfg(any(windows, test))]
pub fn toast(n: &Notification, adresse: &str) -> String {
    let texte = if n.texte.trim().is_empty() { String::new() } else { format!("<text>{}</text>", xml(&n.texte)) };
    format!(r#"<toast activationType="protocol" launch="{}"><visual><binding template="ToastGeneric"><text>{}</text>{texte}</binding></visual></toast>"#, xml(adresse), xml(&n.titre))
}

/// Le clic sur une notification : la fenêtre revient, sur l'écran dont elle parle.
pub fn ouvrir(vers: &str) {
    let Some(app) = APPLI.get() else { return };
    if !chemin_de_pecule(vers) {
        return;
    }
    let (app, vers) = (app.clone(), vers.to_string());
    let _ = app.clone().run_on_main_thread(move || {
        let coque = app.state::<Coque>();
        coque.noter(json!({ "notification-ouverte": vers }));
        let (Some(origine), Some(fenetre)) = (coque.origine(), app.get_webview_window(crate::PRINCIPALE)) else { return };
        let _ = fenetre.show();
        #[cfg(windows)]
        crate::premiere_vue(&app, &fenetre);
        let _ = fenetre.unminimize();
        let _ = fenetre.set_focus();
        if let Ok(adresse) = origine.join(&vers) {
            let _ = fenetre.navigate(adresse);
        }
    });
}

/// L'adresse par laquelle la page rend à la coque ce que le serveur gardait pour cet ordinateur : la réponse la suit.
const RENDU: &str = "pecule-action://notifications?geste=recues&d=";

/// Cette adresse est-elle celle d'une réponse rendue ?
pub fn est_un_rendu(adresse: &tauri::Url) -> bool {
    adresse.as_str().starts_with(RENDU)
}

/// Comment la page rend sa réponse : par une demande de fenêtre, que la coque refuse après l'avoir lue
/// (`nouvelle_fenetre`), et qui ne touche pas à ce que la fenêtre faisait. Pas par une navigation : même refusée, elle
/// chasse celle que la fenêtre avait en cours — un lien suivi à l'instant où tombe la relève ne mènerait nulle part.
/// Relevé sous Windows d'abord, puis sur Mac, où la relève est longtemps passée par une navigation (jusqu'à la
/// 1.105.0).
const RENDRE: &str = "window.open";

/// Ce que la coque fait exécuter à la page pour relever : la demande au serveur, puis la réponse rendue telle quelle
/// à la coque. `apres` : la dernière notification déjà relevée.
pub fn demande_de_releve(appareil: &str, apres: Option<u64>) -> String {
    let appareil: String = appareil.chars().filter(|c| c.is_ascii_hexdigit()).collect();
    let apres = apres.map(|n| format!("&apres={n}")).unwrap_or_default();
    format!(
        "(function () {{ fetch('/api/push/desktop?appareil={appareil}{apres}', {{ credentials: 'same-origin', headers: {{ Accept: 'application/json' }} }}).then(function (r) {{ return r.ok ? r.text() : null; }}).then(function (t) {{ if (t) {RENDRE}('{RENDU}' + encodeURIComponent(t)); }}).catch(function () {{}}); }})();"
    )
}

/// Fait demander au serveur ce qui attend cet ordinateur. Sans autorisation, hors d'une page de Pécule ou sans
/// session, rien ne se passe : la prochaine relève reprendra.
pub fn relever(app: &AppHandle) {
    let coque = app.state::<Coque>();
    let (Some(origine), Some(fenetre), Some(dossier)) = (coque.origine(), app.get_webview_window(crate::PRINCIPALE), coque.dossier.lock().unwrap().clone()) else { return };
    let sur_pecule = fenetre.url().is_ok_and(|u| u.scheme() == origine.scheme() && u.host_str() == origine.host_str() && u.port() == origine.port());
    if !sur_pecule {
        return;
    }
    etat(app, move |etat| {
        if etat == Etat::Accordees {
            let _ = fenetre.eval(demande_de_releve(&crate::apparence::appareil(&dossier), crate::apparence::vues(&dossier)));
        }
    });
}

/// Le dernier numéro montré depuis le lancement, à côté de celui que garde le dossier : une écriture manquée (un
/// fichier tenu un instant par un autre programme) ne fait pas remontrer une notification.
static MONTRE: std::sync::Mutex<Option<u64>> = std::sync::Mutex::new(None);

/// L'appli vient d'être inscrite comme appareil du membre : sa file est neuve, elle se relève du début.
pub fn file_neuve(dossier: &std::path::Path) {
    let mut montre = MONTRE.lock().unwrap();
    crate::apparence::garder_vues(dossier, 0);
    *montre = None;
}

/// La réponse du serveur, rendue par la page : ce qui n'a pas encore été montré l'est, une seule fois.
pub fn recues(app: &AppHandle, reponse: &str) {
    let coque = app.state::<Coque>();
    let Some(dossier) = coque.dossier.lock().unwrap().clone() else { return };
    let (recues, dernier) = lire(reponse.as_bytes());
    // Chaque réponse arrive par son propre fil : elles passent l'une après l'autre, de la lecture du numéro gardé à
    // son écriture — deux relèves rapprochées ne montrent pas deux fois la même notification.
    let mut montre = MONTRE.lock().unwrap();
    let vues = match (crate::apparence::vues(&dossier), *montre) {
        (Some(garde), Some(montre)) => Some(garde.max(montre)),
        (garde, montre) => garde.or(montre),
    };
    if let Some(dernier) = dernier {
        crate::apparence::garder_vues(&dossier, dernier);
        *montre = Some(dernier);
    }
    coque.noter(json!({ "releve": recues.len(), "dernier": dernier, "apres": vues }));
    for n in recues.iter().filter(|n| vues.is_none_or(|v| n.numero > v) && dernier.is_none_or(|d| n.numero <= d)) {
        montrer(app, n);
    }
}

/// Dit à une page de Pécule où en sont les notifications de cet ordinateur.
pub fn dire_a(app: &AppHandle, fenetre: &tauri::WebviewWindow) {
    let Some(dossier) = app.state::<Coque>().dossier.lock().unwrap().clone() else { return };
    let appareil = crate::apparence::appareil(&dossier);
    let fenetre = fenetre.clone();
    etat(app, move |etat| {
        let _ = fenetre.eval(dire(&appareil, etat));
    });
}

/// Garde un rappel à usage unique pour un bloc du système, qui peut être appelé d'un autre fil.
#[cfg(target_os = "macos")]
fn une_fois<T: Send + 'static>(rendre: impl FnOnce(T) + Send + 'static) -> impl Fn(T) + Send + Sync + 'static {
    let gardee = std::sync::Mutex::new(Some(rendre));
    move |valeur| {
        if let Some(rendre) = gardee.lock().unwrap().take() {
            rendre(valeur);
        }
    }
}

#[cfg(target_os = "macos")]
mod systeme {
    use super::{une_fois, Etat, Notification};
    use block2::RcBlock;
    use objc2::rc::Retained;
    use objc2::runtime::{Bool, NSObject, NSObjectProtocol};
    use objc2::{define_class, msg_send, AnyThread};
    use objc2_foundation::{NSBundle, NSError, NSString};
    use objc2_user_notifications::{
        UNAuthorizationOptions, UNAuthorizationStatus, UNMutableNotificationContent, UNNotification, UNNotificationPresentationOptions, UNNotificationRequest, UNNotificationResponse, UNNotificationSettings,
        UNNotificationSound, UNUserNotificationCenter, UNUserNotificationCenterDelegate,
    };
    use std::ptr::NonNull;
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::sync::OnceLock;

    /// Ce qui précède le chemin dans l'identifiant d'une notification : le clic le relit.
    const MARQUE: &str = "pecule:";
    static NUMERO: AtomicU64 = AtomicU64::new(1);

    pub fn en_paquet() -> bool {
        NSBundle::mainBundle().bundleIdentifier().is_some()
    }

    define_class!(
        #[unsafe(super(NSObject))]
        #[name = "PeculeNotifications"]
        struct Delegue;

        unsafe impl NSObjectProtocol for Delegue {}

        unsafe impl UNUserNotificationCenterDelegate for Delegue {
            // L'appli au premier plan : la notification se montre quand même.
            #[unsafe(method(userNotificationCenter:willPresentNotification:withCompletionHandler:))]
            fn presenter(&self, _centre: &UNUserNotificationCenter, _notification: &UNNotification, rendre: &block2::DynBlock<dyn Fn(UNNotificationPresentationOptions)>) {
                rendre.call((UNNotificationPresentationOptions::Banner | UNNotificationPresentationOptions::List | UNNotificationPresentationOptions::Sound,));
            }

            #[unsafe(method(userNotificationCenter:didReceiveNotificationResponse:withCompletionHandler:))]
            fn recevoir(&self, _centre: &UNUserNotificationCenter, reponse: &UNNotificationResponse, rendre: &block2::DynBlock<dyn Fn()>) {
                let identifiant = reponse.notification().request().identifier().to_string();
                if let Some(vers) = identifiant.strip_prefix(MARQUE).and_then(|reste| reste.split_once(':')).map(|(_, vers)| vers) {
                    super::ouvrir(vers);
                }
                rendre.call(());
            }
        }
    );

    /// Le délégué vit autant que l'appli : le centre de notifications n'en garde qu'une référence faible.
    struct Garde(Retained<Delegue>);
    unsafe impl Send for Garde {}
    unsafe impl Sync for Garde {}
    static DELEGUE: OnceLock<Garde> = OnceLock::new();

    pub fn ecouter() {
        let delegue = DELEGUE.get_or_init(|| Garde(unsafe { msg_send![super(Delegue::alloc().set_ivars(())), init] }));
        UNUserNotificationCenter::currentNotificationCenter().setDelegate(Some(objc2::runtime::ProtocolObject::from_ref(&*delegue.0)));
    }

    fn lu(statut: UNAuthorizationStatus) -> Etat {
        if statut == UNAuthorizationStatus::NotDetermined {
            Etat::ADemander
        } else if statut == UNAuthorizationStatus::Denied {
            Etat::Refusees
        } else {
            Etat::Accordees
        }
    }

    pub fn etat(rendre: impl FnOnce(Etat) + Send + 'static) {
        let rendre = une_fois(rendre);
        let bloc = RcBlock::new(move |reglages: NonNull<UNNotificationSettings>| rendre(lu(unsafe { reglages.as_ref() }.authorizationStatus())));
        UNUserNotificationCenter::currentNotificationCenter().getNotificationSettingsWithCompletionHandler(&bloc);
    }

    pub fn demander(rendre: impl FnOnce(Etat) + Send + 'static) {
        let rendre = std::sync::Arc::new(une_fois(rendre));
        let bloc = RcBlock::new(move |accorde: Bool, erreur: *mut NSError| {
            if let Some(erreur) = unsafe { erreur.as_ref() } {
                super::consigner(&format!("le système refuse la demande : {}", erreur.localizedDescription()));
            }
            // Ce que la personne a répondu, ou ce qu'elle avait déjà réglé : le système le sait mieux que ce rappel.
            let _ = accorde;
            let rendre = rendre.clone();
            etat(move |e| rendre(e));
        });
        UNUserNotificationCenter::currentNotificationCenter().requestAuthorizationWithOptions_completionHandler(UNAuthorizationOptions::Alert | UNAuthorizationOptions::Sound, &bloc);
    }

    pub fn montrer(n: &Notification) {
        let contenu = UNMutableNotificationContent::new();
        contenu.setTitle(&NSString::from_str(&n.titre));
        contenu.setBody(&NSString::from_str(&n.texte));
        contenu.setSound(Some(&UNNotificationSound::defaultSound()));
        let identifiant = format!("{MARQUE}{}:{}", NUMERO.fetch_add(1, Ordering::SeqCst), n.vers);
        let demande = UNNotificationRequest::requestWithIdentifier_content_trigger(&NSString::from_str(&identifiant), &contenu, None);
        let bloc = RcBlock::new(|erreur: *mut NSError| {
            if let Some(erreur) = unsafe { erreur.as_ref() } {
                super::consigner(&format!("le système n'a pas affiché la notification : {}", erreur.localizedDescription()));
            }
        });
        UNUserNotificationCenter::currentNotificationCenter().addNotificationRequest_withCompletionHandler(&demande, Some(&bloc));
    }
}

#[cfg(windows)]
mod systeme {
    use super::{Etat, Notification};
    use std::sync::atomic::{AtomicBool, Ordering};
    use windows::core::{HRESULT, HSTRING};
    use windows::Data::Xml::Dom::XmlDocument;
    use windows::Win32::Foundation::ERROR_NOT_FOUND;
    use windows::Win32::System::Com::CoIncrementMTAUsage;
    use windows::Win32::UI::Shell::{FOLDERID_AppsFolder, IShellItem, SHCreateItemInKnownFolder, KF_FLAG_DEFAULT};
    use windows::UI::Notifications::{NotificationSetting, ToastNotification, ToastNotificationManager, ToastNotifier};

    /// L'identifiant que l'installateur a donné au raccourci du menu Démarrer : c'est par lui que Windows sait de qui
    /// vient une notification, son nom, son icône.
    fn identifiant() -> HSTRING {
        HSTRING::from(super::APPLI.get().map(|app| app.config().identifier.clone()).unwrap_or_else(super::identifiant_des_reglages))
    }

    /// Ce par quoi l'appli parle au centre de notifications, sous cet identifiant.
    fn notifieur() -> windows::core::Result<ToastNotifier> {
        ToastNotificationManager::CreateToastNotifierWithId(&identifiant())
    }

    /// Ce que Windows répond quand il ne tient pas de réglage pour une appli (« Element not found »).
    const SANS_REGLAGE: HRESULT = HRESULT::from_win32(ERROR_NOT_FOUND.0);

    /// Windows connaît-il l'appli ? Il la connaît installée : son raccourci du menu Démarrer la range, sous son
    /// identifiant, parmi les applis de l'ordinateur — et c'est là qu'on le lui demande. Pas au réglage de ses
    /// notifications : relevé le 05/12/2026 sur Windows Server 2025, il n'en tient pour aucune appli (« Element not
    /// found », pour PowerShell comme pour Pécule installé), et affiche pourtant ce qu'on lui remet.
    pub fn en_paquet() -> bool {
        // Une fois connue, elle le reste jusqu'à la fin : la désinstaller commence par la fermer. Tant qu'elle ne
        // l'est pas, on redemande — le menu Démarrer met un instant à ranger une appli qui vient d'être installée.
        static CONNUE: AtomicBool = AtomicBool::new(false);
        if CONNUE.load(Ordering::Relaxed) {
            return true;
        }
        // Le dossier des applis se lit par COM, que le fil qui pose la question n'a pas forcément préparé.
        static COM: std::sync::Once = std::sync::Once::new();
        COM.call_once(|| {
            let _ = unsafe { CoIncrementMTAUsage() };
        });
        let rangee: windows::core::Result<IShellItem> = unsafe { SHCreateItemInKnownFolder(&FOLDERID_AppsFolder, KF_FLAG_DEFAULT, &identifiant()) };
        match rangee {
            Ok(_) => {
                CONNUE.store(true, Ordering::Relaxed);
                true
            }
            Err(erreur) => {
                super::consigner_une_fois(&format!("Windows ne range pas l'appli parmi celles de l'ordinateur (elle n'y est pas installée) : pas de notifications — {erreur}"));
                false
            }
        }
    }

    /// Rien à écouter : le clic revient par une adresse de l'appli (`super::clic`).
    pub fn ecouter() {}

    /// Vide l'historique des notifications de l'appli : celles du centre de notifications, vues ou non.
    pub fn oublier() -> windows::core::Result<()> {
        ToastNotificationManager::History()?.ClearWithId(&identifiant())
    }

    pub fn etat(rendre: impl FnOnce(Etat) + Send + 'static) {
        rendre(match notifieur().and_then(|n| n.Setting()) {
            Ok(reglage) if reglage == NotificationSetting::Enabled => Etat::Accordees,
            // Coupées pour l'appli, pour tout le compte, ou par une règle de l'organisation.
            Ok(_) => Etat::Refusees,
            // Pas de réglage tenu pour une appli que Windows connaît : rien ne coupe ses notifications.
            Err(erreur) if erreur.code() == SANS_REGLAGE => {
                super::consigner_une_fois(&format!("Windows ne tient pas de réglage pour les notifications de l'appli, que rien ne coupe donc — {erreur}"));
                Etat::Accordees
            }
            Err(erreur) => {
                super::consigner_une_fois(&format!("Windows ne dit pas où en sont les notifications de l'appli : {erreur}"));
                Etat::Indisponibles
            }
        });
    }

    /// Windows ne pose pas de question : ce qu'il répond est ce qui est réglé.
    pub fn demander(rendre: impl FnOnce(Etat) + Send + 'static) {
        etat(rendre);
    }

    pub fn montrer(n: &Notification) {
        let montree = (|| -> windows::core::Result<()> {
            let contenu = XmlDocument::new()?;
            contenu.LoadXml(&HSTRING::from(super::toast(n, &super::adresse_du_clic(&n.vers))))?;
            notifieur()?.Show(&ToastNotification::CreateToastNotification(&contenu)?)
        })();
        if let Err(erreur) = montree {
            super::consigner(&format!("le système n'a pas affiché la notification : {erreur}"));
        }
    }
}

#[cfg(not(any(target_os = "macos", windows)))]
mod systeme {
    use super::{Etat, Notification};
    pub fn en_paquet() -> bool {
        false
    }
    pub fn ecouter() {}
    pub fn etat(rendre: impl FnOnce(Etat) + Send + 'static) {
        rendre(Etat::Indisponibles);
    }
    pub fn demander(rendre: impl FnOnce(Etat) + Send + 'static) {
        rendre(Etat::Indisponibles);
    }
    pub fn montrer(_: &Notification) {}
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lit_l_identifiant_de_l_appli_dans_ses_reglages() {
        // Celui que l'installateur donne au raccourci du menu Démarrer, et sous lequel Windows range ses
        // notifications : il ne change pas d'une version à l'autre.
        assert_eq!(identifiant_des_reglages(), "org.pecule.bureau");
    }

    #[test]
    fn ne_retient_que_des_chemins_de_pecule() {
        for bon in ["/", "/operations?nature=prelevement", "/reglages/compte#sauvegarde", "/echeancier"] {
            assert!(chemin_de_pecule(bon), "{bon}");
        }
        for faux in ["", "operations", "https://ailleurs.exemple/", "//ailleurs.exemple/", "/a/../b", "/a\\b", "/a b", "/a\nb"] {
            assert!(!chemin_de_pecule(faux), "{faux}");
        }
    }

    #[test]
    fn ecrit_l_heure_comme_le_journal_du_serveur() {
        assert_eq!(heure(0), "1970-01-01T00:00:00Z");
        assert_eq!(heure(951_782_400), "2000-02-29T00:00:00Z");
        assert_eq!(heure(1_796_033_523), "2026-11-30T10:12:03Z");
    }

    #[test]
    fn lit_ce_que_le_serveur_garde_pour_cet_ordinateur() {
        let reponse = r#"{"notifications":[{"id":7,"title":"Solde bas : 12,00 €","body":"Compte commun","url":"/soldes"},{"id":8,"title":"  ","body":"sans titre"},{"id":9,"title":"Ailleurs","url":"https://ailleurs.exemple/"}],"last":9}"#;
        assert_eq!(
            lire(reponse.as_bytes()),
            (
                vec![
                    Notification { numero: 7, titre: "Solde bas : 12,00 €".into(), texte: "Compte commun".into(), vers: "/soldes".into() },
                    Notification { numero: 9, titre: "Ailleurs".into(), texte: String::new(), vers: "/".into() },
                ],
                Some(9)
            )
        );
        assert_eq!(lire(b"pas du JSON"), (vec![], None));
        assert_eq!(lire(r#"{"error":"Non connecté"}"#.as_bytes()), (vec![], None));
        assert_eq!(lire(r#"{"notifications":[],"last":null}"#.as_bytes()), (vec![], None));
    }

    #[test]
    fn ecrit_sur_la_page_un_identifiant_et_un_etat_sans_surprise() {
        let script = dire("0a1b';alert(1)//", Etat::Accordees);
        assert!(script.contains("peculeAppareil = '0a1bae1'"), "{script}");
        assert!(script.contains("peculeNotifications = 'accordees'"));
        assert_eq!(Etat::de("refusees"), Some(Etat::Refusees));
        assert_eq!(Etat::de("autre"), None);
        let releve = demande_de_releve("0a1b');alert(1);//", Some(12));
        assert!(releve.contains("/api/push/desktop?appareil=0a1bae1&apres=12'"), "{releve}");
        assert!(!demande_de_releve("0a1b", None).contains("apres"));
        // La réponse revient par l'adresse que la coque reconnaît, et par elle seule — par une demande de fenêtre, sur
        // tout système : une navigation chasserait celle que la fenêtre a en cours.
        assert!(releve.contains("window.open('pecule-action://notifications?geste=recues&d=' + encodeURIComponent(t))"), "{releve}");
        assert!(!releve.contains("location"), "{releve}");
        let rendu = |adresse: &str| est_un_rendu(&tauri::Url::parse(adresse).unwrap());
        assert!(rendu("pecule-action://notifications?geste=recues&d=%7B%22notifications%22%3A%5B%5D%7D"));
        for autre in ["pecule-action://notifications?geste=demander", "pecule-action://maj", "pecule-action://notifications/?geste=recues&d=", "https://exemple.org/?geste=recues&d="] {
            assert!(!rendu(autre), "{autre}");
        }
    }

    #[test]
    fn le_clic_d_une_notification_de_windows_ne_mene_que_la_ou_elle_le_dit() {
        let lu = |adresse: &str| clic(&tauri::Url::parse(adresse).unwrap());
        // L'adresse d'une notification rend son chemin, quels que soient ses signes.
        for vers in ["/", "/echeancier", "/operations?nature=prelevement&mois=2026-11", "/reglages/compte#sauvegarde", "/recherche?q=caf%C3%A9+cr%C3%A8me"] {
            let adresse = adresse_du_clic(vers);
            assert!(adresse.starts_with("pecule://ouvrir?vers=") && !adresse["pecule://ouvrir?".len()..].contains('/') && !adresse.contains('#'), "{adresse}");
            assert_eq!(lu(&adresse).as_deref(), Some(vers), "{adresse}");
            // Windows peut la rendre avec une barre après « ouvrir » : c'est la même.
            assert_eq!(lu(&adresse.replace("pecule://ouvrir?", "pecule://ouvrir/?")).as_deref(), Some(vers));
        }
        let bon = mot();
        assert!(bon.len() == 32 && bon.bytes().all(|b| b.is_ascii_hexdigit()) && bon == mot());
        // Sans le mot de ce lancement, avec un autre, ou un mot tronqué : rien — c'est ce qu'un site peut écrire.
        let faux = if bon.starts_with('0') { bon.replacen('0', "1", 1) } else { format!("0{}", &bon[1..]) };
        for adresse in [
            "pecule://ouvrir?vers=%2Fecheancier".to_string(),
            format!("pecule://ouvrir?vers=%2Fecheancier&mot={faux}"),
            format!("pecule://ouvrir?vers=%2Fecheancier&mot={}", &bon[..31]),
            format!("pecule://ouvrir?vers=%2Fecheancier&mot={bon}0"),
            "pecule://ouvrir?vers=%2Fecheancier&mot=".to_string(),
        ] {
            assert_eq!(lu(&adresse), None, "{adresse}");
        }
        // Avec le mot, mais ailleurs que dans Pécule, sous un autre nom ou un autre schéma : rien non plus.
        for adresse in [
            format!("pecule://ouvrir?vers=https%3A%2F%2Failleurs.exemple%2F&mot={bon}"),
            format!("pecule://ouvrir?vers=%2F%2Failleurs.exemple%2F&mot={bon}"),
            format!("pecule://ouvrir?vers=%2Fa%2F..%2Fb&mot={bon}"),
            format!("pecule://ouvrir?mot={bon}"),
            format!("pecule://connexion?vers=%2Fecheancier&mot={bon}"),
            format!("pecule-action://ouvrir?vers=%2Fecheancier&mot={bon}"),
            format!("https://ouvrir/?vers=%2Fecheancier&mot={bon}"),
        ] {
            assert_eq!(lu(&adresse), None, "{adresse}");
        }
    }

    #[test]
    fn ecrit_pour_windows_une_notification_que_son_texte_ne_peut_pas_casser() {
        let n = Notification { numero: 1, titre: "Solde bas : 12,00 € <b>&\"'".into(), texte: "Compte « commun »\u{0007}\nligne 2".into(), vers: "/soldes?a=1&b=2".into() };
        let ecrit = toast(&n, &adresse_du_clic(&n.vers));
        assert!(ecrit.starts_with(r#"<toast activationType="protocol" launch="pecule://ouvrir?vers=%2Fsoldes%3Fa%3D1%26b%3D2&amp;mot="#), "{ecrit}");
        assert!(ecrit.contains("<text>Solde bas : 12,00 € &lt;b&gt;&amp;&quot;&apos;</text><text>Compte « commun »\nligne 2</text>"), "{ecrit}");
        assert!(ecrit.ends_with("</binding></visual></toast>"));
        // Un seul texte quand la notification n'a qu'un titre ; rien de ce qu'elle dit ne sort de ses balises.
        let seul = toast(&Notification { numero: 2, titre: "</text></binding><actions/>".into(), texte: "  ".into(), vers: "/".into() }, "pecule://ouvrir?vers=%2F&mot=00");
        assert_eq!(seul.matches("<text>").count(), 1, "{seul}");
        assert!(!seul.contains("<actions") && seul.contains("&lt;/text&gt;&lt;/binding&gt;&lt;actions/&gt;"), "{seul}");
        assert_eq!(xml("a\u{0000}b\u{001f}c\u{fffe}d\te"), "abcd\te");
    }
}
