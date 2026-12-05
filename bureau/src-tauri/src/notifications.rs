// Les notifications du Mac. Celles de Pécule sont des notifications web : c'est un navigateur qui les reçoit, et la
// fenêtre embarquée de l'appli n'en est pas un. L'appli les affiche donc elle-même, par le centre de notifications du
// système : toutes les minutes, tant qu'elle tourne (fenêtre fermée comprise), elle fait demander au serveur, par la
// page elle-même, ce qui attend cet ordinateur — donc avec la session de la fenêtre, pour le membre qui y est
// connecté — et le montre. La coque ne lit ni les témoins de la fenêtre ni le réseau : la page rend la réponse du
// serveur par une adresse de la coque (« pecule-action://notifications?geste=recues »), et celle-ci n'en retient que
// des textes, un chemin de Pécule, et ce qu'elle n'a pas déjà montré. Appli quittée, rien n'arrive : réveiller une
// appli fermée passe par le service de push d'Apple, qu'elle n'a pas.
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

/// Ce que le Mac dit des notifications de l'appli.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Etat {
    /// La question n'a pas encore été posée.
    ADemander,
    Accordees,
    /// Refusées par la personne : elles se rétablissent dans les réglages du Mac.
    Refusees,
    /// L'appli n'est pas en mesure d'en afficher (lancée hors de son paquet).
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

pub fn preparer(app: &AppHandle) {
    let _ = APPLI.set(app.clone());
    if reelles(app) {
        systeme::ecouter();
    }
}

/// Vrai si l'appli passe par le centre de notifications du Mac : hors recette, et lancée depuis son paquet (le
/// système ne connaît une appli que par lui). `PECULE_NOTIFICATIONS_REELLES=1` le force pour un essai à la main.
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

/// Ouvre les réglages du Mac, à la page des notifications : c'est là qu'un refus se lève.
pub fn ouvrir_reglages(app: &AppHandle) {
    let coque = app.state::<Coque>();
    coque.noter(json!({ "notifications": "reglages" }));
    if !coque.recette {
        let _ = std::process::Command::new("/usr/bin/open").arg("x-apple.systempreferences:com.apple.Notifications-Settings.extension").spawn();
    }
}

/// Affiche une notification. En recette, elle est notée, pas affichée.
pub fn montrer(app: &AppHandle, n: &Notification) {
    let coque = app.state::<Coque>();
    coque.noter(json!({ "notification": { "titre": n.titre, "texte": n.texte, "vers": n.vers } }));
    if reelles(app) {
        consigner(&format!("notification n° {} remise au système", n.numero));
        systeme::montrer(n);
    }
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

/// Comment la page rend sa réponse. Sur Mac, par une navigation, que la coque refuse après l'avoir lue. Sous Windows,
/// une navigation — même refusée — chasse celle que la fenêtre avait en cours : un lien suivi à l'instant où tombe la
/// relève ne mènerait nulle part. La page y demande donc une nouvelle fenêtre, refusée de même après lecture
/// (`nouvelle_fenetre`), qui ne touche pas à ce que la fenêtre faisait.
const RENDRE: &str = if cfg!(windows) { "window.open" } else { "window.location.assign" };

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

#[cfg(not(target_os = "macos"))]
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
        // La réponse revient par l'adresse que la coque reconnaît, et par elle seule.
        assert!(releve.contains(&format!("{RENDRE}('pecule-action://notifications?geste=recues&d=' + encodeURIComponent(t))")), "{releve}");
        let rendu = |adresse: &str| est_un_rendu(&tauri::Url::parse(adresse).unwrap());
        assert!(rendu("pecule-action://notifications?geste=recues&d=%7B%22notifications%22%3A%5B%5D%7D"));
        for autre in ["pecule-action://notifications?geste=demander", "pecule-action://maj", "pecule-action://notifications/?geste=recues&d=", "https://exemple.org/?geste=recues&d="] {
            assert!(!rendu(autre), "{autre}");
        }
    }
}
