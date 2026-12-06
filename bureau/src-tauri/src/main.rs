// La coque de l'appli de bureau de Pécule : une fenêtre, rien de plus. Tout le reste — dossier des données, réglages,
// base MySQL, serveur — est le travail du superviseur (`scripts/bureau.mjs`), que la coque lance et dont elle charge
// l'adresse. Elle porte le menu, ouvre les liens extérieurs dans le navigateur, garde la banque dans une fenêtre à
// part, et arrête le superviseur en quittant. Si elle disparaît, le superviseur le voit (son entrée se ferme) et
// arrête tout de lui-même.
//
// La page de Pécule ne reçoit aucun pouvoir de la coque : pas de commande, pas d'API. La coque ne fait que regarder
// où la fenêtre veut aller (`on_navigation`, `on_new_window`).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod apparence;
mod connexion;
mod depot;
mod dialogues;
mod dock;
mod glisser;
mod impression;
#[cfg(any(windows, test))]
mod instance;
mod lieu;
mod menus;
mod notifications;
mod ouverture;
mod recette;

use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{channel, Sender};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use tauri::menu::{AboutMetadata, Menu, MenuBuilder, MenuItemBuilder, MenuItemKind, SubmenuBuilder, HELP_SUBMENU_ID, WINDOW_SUBMENU_ID};
#[cfg(not(windows))]
use tauri::webview::NewWindowResponse;
use tauri::webview::{DownloadEvent, PageLoadEvent, PermissionKind, PermissionResponse};
use tauri::{AppHandle, Manager, RunEvent, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_updater::UpdaterExt;

/// Fenêtre de l'appli.
const PRINCIPALE: &str = "main";
/// Fenêtre où se fait l'accord chez la banque, puis qui se referme.
const BANQUE: &str = "banque";
/// Sous Windows, un programme sans fenêtre lancé par l'appli (Node, un outil du système) ouvrirait la sienne, une
/// console noire : ce drapeau de lancement l'en empêche (« CREATE_NO_WINDOW »).
#[cfg(windows)]
pub const SANS_FENETRE: u32 = 0x0800_0000;

/// Magasin de données web de la recette : à part de celui de l'appli. Sur Mac, un identifiant que WebKit range
/// lui-même ; sous Windows, un dossier (`a_part`).
const MAGASIN_RECETTE: ([u8; 16], &str) = (*b"pecule-recette-1", "web");
/// Magasin de données web de la fenêtre de la banque : elle n'a jamais le témoin de session de Pécule, où qu'on l'emmène.
const MAGASIN_BANQUE: ([u8; 16], &str) = (*b"pecule-banque-01", "web-banque");
/// Le seul chemin de Pécule où une banque ramène (`ebRedirectUrl`, src/server/enable-banking.ts).
const RETOUR_BANQUE: &str = "/reglages/comptes";
/// Ce par quoi Pécule demande à la coque d'ouvrir l'accord d'une banque (`bankAuthLink`, src/lib/desktop.ts).
const SCHEMA_BANQUE: &str = "pecule-banque";
/// Site de Pécule (menu Aide).
const SITE: &str = "https://pecule.org";
/// Ce par quoi la fenêtre s'annonce à un Pécule en ligne (`SHELL_AGENT`, src/lib/desktop.ts).
const AGENT: &str = "PeculeBureau";
/// Ce qu'on laisse à un serveur en ligne pour répondre, avant de dire qu'il est injoignable (secondes).
const DELAI_EN_LIGNE: u64 = 20;

/// Le superviseur lancé par la coque, et son entrée : la fermer, c'est lui dire de tout arrêter.
struct Superviseur {
    enfant: Child,
    entree: ChildStdin,
    /// Son numéro : le fil qui l'écoute ne touche qu'à lui, jamais au superviseur lancé après.
    numero: u64,
    /// Arrêté par la coque elle-même (on quitte, on met à jour, on change de Pécule) : sa fin n'est pas une panne.
    voulu: std::sync::Arc<AtomicBool>,
}

/// Ce que la coque sait, partagé entre ses fils d'exécution.
pub struct Coque {
    /// Les mots de la coque, dans la langue du système (`textes.json`).
    textes: HashMap<String, String>,
    langue: String,
    /// Node, MySQL et Pécule : dans l'appli, ou donnés pour un essai.
    node: PathBuf,
    mysql: PathBuf,
    pecule: PathBuf,
    /// Dossier des données demandé au lancement (sinon celui du système, choisi par le superviseur).
    donnees: Option<PathBuf>,
    /// Lancée pour une recette : rien ne sort de l'appli (ni navigateur, ni Finder), tout est noté, et ce qu'elle
    /// télécharge va dans ce dossier (celui de son socket).
    pub recette: bool,
    dossier_recette: Option<PathBuf>,
    superviseur: Mutex<Option<Superviseur>>,
    /// Adresse de Pécule une fois prêt (http://127.0.0.1:<port>), et dossier des données annoncé.
    origine: Mutex<Option<Url>>,
    dossier: Mutex<Option<PathBuf>>,
    /// Adresse de l'écran de démarrage, et ce qu'il montre.
    accueil: Mutex<Option<Url>>,
    statut: Mutex<Value>,
    /// Le serveur où aller une fois l'écran de démarrage chargé : sous Windows, au lancement, la fenêtre n'a encore
    /// rien chargé quand la coque sait déjà où elle va (`ouvrir_en_ligne`).
    depart: Mutex<Option<Url>>,
    /// La fenêtre principale a commencé à afficher une page, et n'a pas encore dit l'avoir finie (`on_page_load`).
    commencee: AtomicBool,
    /// Demandes faites au superviseur, en attente de leur réponse.
    attentes: Mutex<HashMap<u64, Sender<Value>>>,
    numero: AtomicU64,
    zoom: Mutex<f64>,
    /// La taille de la fenêtre de Pécule, en points : celle qu'elle avait en s'ouvrant, puis la dernière gardée. La
    /// retrouver n'écrit rien (`garder_la_fenetre`).
    taille: Mutex<Option<(f64, f64)>>,
    /// Sa place, de même : le coin qu'elle avait en s'ouvrant, puis le dernier gardé (`coin_de`).
    place: Mutex<Option<(f64, f64)>>,
    /// La fenêtre change de taille ou de place : l'instant du dernier changement, tant qu'un fil attend la fin du
    /// geste (`fenetre_changee`).
    retaille: Mutex<Option<Instant>>,
    /// Où vit le Pécule que montre la fenêtre (`lieu.rs`) ; rien tant que le choix n'est pas fait.
    lieu: Mutex<Option<lieu::Lieu>>,
    /// En ligne : le serveur a répondu comme un Pécule. Avant cela, la page n'obtient rien de la coque.
    reconnu: AtomicBool,
    /// « Se connecter avec le navigateur » : le numéro de la demande partie de cette fenêtre, le serveur où elle a
    /// été faite, et depuis quand elle attend son retour (`connexion.rs`).
    entree: Mutex<Option<(String, Url, Instant)>>,
    /// « Changer de Pécule… » : l'écran d'où l'on vient — « Y rester » y ramène.
    retour: Mutex<Option<Url>>,
    /// Numéro de la tentative de connexion en cours : le délai d'une tentative passée ne dit plus rien.
    tentative: AtomicU64,
    /// Le logo posé dans le Dock (identifiant de Pécule), pour ne le redessiner que s'il change.
    icone: Mutex<String>,
    /// Ce que le menu n'offre pas d'après la page — les écrans facultatifs que le foyer a retirés, les gestes qu'elle
    /// n'a pas nommés (`menus::retires`) —, et le Pécule où elle l'a dit : cela ne vaut que pour lui
    /// (`ecrans_retires`).
    sans: Mutex<(Option<Url>, Vec<String>)>,
    /// L'écran où la fenêtre était la dernière fois qu'on l'a lu, et le Pécule dont il est, tels qu'ils sont gardés
    /// pour la prochaine ouverture (`garder_l_ecran`) : les retrouver n'écrit rien.
    ecran: Mutex<Option<(lieu::Lieu, String)>>,
    /// Ce que la pastille de l'icône écrit — les lignes de « À traiter », dites par la page (`poser_pastille`).
    pub pastille: Mutex<Option<String>>,
    quitte: AtomicBool,
    /// Un Pécule tournait déjà sur ce dossier de données (lancé à la main) : la fenêtre s'y est branchée, il n'est pas à elle.
    adopte: AtomicBool,
    /// Ce que la coque a fait vers l'extérieur (liens ouverts, téléchargements) : lu par la recette.
    pub journal: Mutex<Vec<Value>>,
    /// Où va chaque téléchargement en cours.
    telechargements: Mutex<HashMap<String, PathBuf>>,
}

impl Coque {
    pub fn texte(&self, id: &str) -> String {
        self.textes.get(id).cloned().unwrap_or_else(|| id.to_string())
    }
    pub fn origine(&self) -> Option<Url> {
        self.origine.lock().unwrap().clone()
    }
    pub fn statut(&self) -> Value {
        self.statut.lock().unwrap().clone()
    }
    /// Ce que la coque fait vers l'extérieur, noté pour la recette seulement : hors d'elle, rien n'est gardé (ces
    /// adresses portent parfois un code de retour de la banque).
    pub fn noter(&self, quoi: Value) {
        if self.recette {
            self.journal.lock().unwrap().push(quoi);
        }
    }
}

/// Les mots de la coque dans la langue du système ; le français quand Pécule ne parle pas cette langue.
fn charger_textes() -> (String, HashMap<String, String>) {
    let tous: HashMap<String, HashMap<String, String>> = serde_json::from_str(include_str!("../textes.json")).unwrap_or_default();
    // En recette, la langue se fixe : ce que la recette lit à l'écran ne dépend pas de la machine qui la joue.
    let fixee = option("--recette").and_then(|_| std::env::var("PECULE_COQUE_LANGUE").ok());
    let voulue = fixee.or_else(sys_locale::get_locale).unwrap_or_default().to_lowercase();
    let langue = voulue.split(['-', '_']).next().unwrap_or("fr").to_string();
    let langue = if tous.contains_key(&langue) { langue } else { "fr".to_string() };
    let textes = tous.get(&langue).cloned().unwrap_or_default();
    (langue, textes)
}

/// Valeur d'une option « --nom valeur » de la ligne de commande.
fn option(nom: &str) -> Option<String> {
    let args: Vec<String> = std::env::args().collect();
    args.iter().position(|a| a == nom).and_then(|i| args.get(i + 1)).cloned()
}

fn fenetre(app: &AppHandle, label: &str) -> Option<WebviewWindow> {
    app.get_webview_window(label)
}

/// Sort d'un rappel de la fenêtre avant d'agir sur elle : WebKit n'aime pas qu'on le fasse naviguer pendant qu'il demande où aller.
fn plus_tard<F: FnOnce() + Send + 'static>(f: F) {
    std::thread::spawn(f);
}

// ---------- Écran de démarrage ----------

/// L'écran de démarrage, embarqué dans la coque (« tauri://localhost » sur Mac, « http://tauri.localhost » sur Windows).
fn est_accueil(url: &Url) -> bool {
    (url.scheme() == "tauri" && url.host_str() == Some("localhost")) || (url.scheme() == "http" && url.host_str() == Some("tauri.localhost") && url.port().is_none())
}

/// Montre l'état courant sur l'écran de démarrage, en y ramenant la fenêtre s'il le faut.
fn montrer_demarrage(app: &AppHandle) {
    let coque = app.state::<Coque>();
    let Some(principale) = fenetre(app, PRINCIPALE) else { return };
    let accueil = coque.accueil.lock().unwrap().clone();
    if principale.url().is_ok_and(|u| est_accueil(&u)) {
        let _ = principale.eval(format!("window.afficher && window.afficher({})", coque.statut()));
    } else if let Some(a) = accueil {
        // La page dira son état en finissant de se charger (`page_chargee`).
        let _ = principale.navigate(a);
    }
    let _ = principale.show();
}

fn dire(app: &AppHandle, titre: &str, detail: Option<String>, erreur: bool) {
    let coque = app.state::<Coque>();
    *coque.statut.lock().unwrap() = json!({
        "titre": titre, "detail": detail, "erreur": erreur, "langue": coque.langue,
        "reessayer": coque.texte("retry"), "journaux": coque.texte("logs"),
    });
}

// ---------- Où vit Pécule : sur cet ordinateur, ou en ligne ----------

/// Le dossier des données de l'appli, connu avant que rien ne soit lancé.
fn dossier_des_donnees(app: &AppHandle) -> Option<PathBuf> {
    let coque = app.state::<Coque>();
    let connu = coque.dossier.lock().unwrap().clone();
    connu.or_else(|| coque.donnees.clone()).or_else(lieu::dossier_par_defaut)
}

/// Au lancement : le choix déjà fait, sinon le Pécule déjà créé sur cet ordinateur, sinon la question.
fn demarrer(app: &AppHandle) {
    let coque = app.state::<Coque>();
    let dossier = dossier_des_donnees(app);
    if let Some(d) = &dossier {
        *coque.dossier.lock().unwrap() = Some(d.clone());
        *coque.zoom.lock().unwrap() = apparence::zoom_garde(d);
    }
    let garde = dossier.as_deref().and_then(lieu::lieu_garde);
    let deja_ici = dossier.as_deref().is_some_and(lieu::installation_locale);
    match garde.or(deja_ici.then_some(lieu::Lieu::Local)) {
        Some(lieu::Lieu::Local) => ouvrir_ici(app),
        Some(lieu::Lieu::EnLigne(adresse)) => ouvrir_en_ligne(app, adresse),
        None => proposer_le_choix(app, None),
    }
}

/// La question du lieu quand aucun Pécule n'est ouvert : au premier lancement, après un serveur refusé (`erreur` dit
/// pourquoi), après un Pécule effacé. La fenêtre n'est plus reliée à rien.
fn proposer_le_choix(app: &AppHandle, erreur: Option<String>) {
    proposer_le_choix_avec(app, erreur, None);
}

/// La même question, avec ce qui vient de se passer (`info` : le Pécule de l'ordinateur est parti à la corbeille).
fn proposer_le_choix_avec(app: &AppHandle, erreur: Option<String>, info: Option<String>) {
    let coque = app.state::<Coque>();
    *coque.origine.lock().unwrap() = None;
    *coque.lieu.lock().unwrap() = None;
    // Une connexion demandée au Pécule qu'on quitte n'attend plus son retour, et il n'y a plus d'écran où revenir.
    *coque.entree.lock().unwrap() = None;
    *coque.retour.lock().unwrap() = None;
    *coque.depart.lock().unwrap() = None;
    coque.reconnu.store(false, Ordering::SeqCst);
    coque.tentative.fetch_add(1, Ordering::SeqCst);
    if let Some(principale) = fenetre(app, PRINCIPALE) {
        let _ = principale.set_title("Pécule");
    }
    montrer_le_choix(app, erreur, info);
}

/// Un Pécule est-il ouvert dans la fenêtre — celui de l'ordinateur, qui tourne, ou un serveur reconnu ?
fn pecule_ouvert(app: &AppHandle) -> bool {
    let coque = app.state::<Coque>();
    let lieu = coque.lieu.lock().unwrap().clone();
    match lieu {
        Some(lieu::Lieu::Local) => coque.origine().is_some() && (coque.superviseur.lock().unwrap().is_some() || coque.adopte.load(Ordering::SeqCst)),
        Some(lieu::Lieu::EnLigne(_)) => coque.reconnu.load(Ordering::SeqCst),
        None => false,
    }
}

/// L'écran du lieu, sur l'écran de démarrage de la coque : deux endroits où Pécule peut vivre, et un schéma qui montre
/// où l'appli est reliée — et où elle le serait. Quand un Pécule est ouvert (« Changer de Pécule… »), il le reste :
/// rien ne s'arrête tant qu'un autre lieu n'est pas choisi, et « Y rester » ramène où l'on était.
fn montrer_le_choix(app: &AppHandle, erreur: Option<String>, info: Option<String>) {
    let coque = app.state::<Coque>();
    let courant = if pecule_ouvert(app) { coque.lieu.lock().unwrap().clone() } else { None };
    let deja_ici = dossier_des_donnees(app).as_deref().is_some_and(lieu::installation_locale);
    let serveur = match &courant {
        Some(lieu::Lieu::EnLigne(adresse)) => Some(lieu::nom_du_serveur(adresse)),
        _ => None,
    };
    let chez = |id: &str| coque.texte(id).replace("{serveur}", serveur.as_deref().unwrap_or_default());
    // Ce que dit le schéma : au repos, puis quand on désigne l'un ou l'autre lieu.
    let (repos, vers_ici, vers_ligne) = match &courant {
        Some(lieu::Lieu::Local) => (chez("nowHere"), chez("nowHere"), chez("ifOnline")),
        Some(lieu::Lieu::EnLigne(_)) => (chez("nowOnline"), chez(if deja_ici { "ifHere" } else { "ifHereNew" }), chez("nowOnline")),
        None => (chez("whereBoth"), chez("firstHere"), chez("firstOnline")),
    };
    let mot = match &courant {
        Some(lieu::Lieu::Local) => Some("ici"),
        Some(lieu::Lieu::EnLigne(_)) => Some("en-ligne"),
        None => None,
    };
    coque.noter(json!({ "choix": erreur.clone().unwrap_or_default(), "courant": mot }));
    *coque.statut.lock().unwrap() = json!({
        "titre": coque.texte(if courant.is_some() { "switchWhere" } else { "whereTitle" }), "detail": null, "erreur": false, "langue": coque.langue,
        "reessayer": coque.texte("retry"), "journaux": coque.texte("logs"),
        "choix": {
            "courant": mot,
            "maintenant": coque.texte("nowBadge"),
            "rester": coque.texte("stay"),
            "schema": {
                "appli": coque.texte("schemaApp"), "ici": coque.texte("schemaHere"), "enLigne": serveur.clone().unwrap_or_else(|| coque.texte("schemaServer")),
                "repos": repos, "versIci": vers_ici, "versLigne": vers_ligne,
            },
            // Un Pécule vit déjà ici : on le reprend, ou on l'efface (`effacer_le_pecule`).
            "ici": { "titre": coque.texte("hereTitle"), "texte": coque.texte("hereText"), "bouton": coque.texte(if deja_ici { "hereResume" } else { "hereStart" }), "effacer": deja_ici.then(|| coque.texte("hereErase")) },
            // Déjà relié à un serveur : le champ sert à en ouvrir un autre, et le dit.
            "enLigne": { "titre": coque.texte("onlineTitle"), "texte": coque.texte("onlineText"), "champ": coque.texte(if serveur.is_some() { "onlineOther" } else { "onlineField" }), "bouton": coque.texte("onlineConnect") },
            "erreur": erreur,
            "info": info,
        },
    });
    montrer_demarrage(app);
}

/// La question du lieu redite avec une raison : sans rien quitter si un Pécule est ouvert.
fn redire_le_choix(app: &AppHandle, erreur: Option<String>, info: Option<String>) {
    if pecule_ouvert(app) {
        montrer_le_choix(app, erreur, info);
    } else {
        proposer_le_choix_avec(app, erreur, info);
    }
}

/// « Y rester » : la fenêtre retourne au Pécule ouvert, sur l'écran d'où l'on venait.
fn revenir_au_pecule(app: &AppHandle) {
    let coque = app.state::<Coque>();
    let Some(origine) = coque.origine().filter(|_| pecule_ouvert(app)) else { return proposer_le_choix(app, None) };
    let vers = coque.retour.lock().unwrap().take().filter(|u| u.origin() == origine.origin()).unwrap_or(origine);
    coque.noter(json!({ "revenir": vers.path() }));
    if let Some(principale) = fenetre(app, PRINCIPALE) {
        let _ = principale.navigate(vers);
    }
}

/// « Sur cet ordinateur », choisi sur l'écran du lieu : on y est déjà, ou la fenêtre quitte son serveur pour lui.
fn choisir_ici(app: &AppHandle) {
    let coque = app.state::<Coque>();
    let ici = matches!(&*coque.lieu.lock().unwrap(), Some(lieu::Lieu::Local));
    if ici && pecule_ouvert(app) {
        return revenir_au_pecule(app);
    }
    *coque.origine.lock().unwrap() = None;
    *coque.entree.lock().unwrap() = None;
    *coque.retour.lock().unwrap() = None;
    coque.reconnu.store(false, Ordering::SeqCst);
    coque.tentative.fetch_add(1, Ordering::SeqCst);
    ouvrir_ici(app);
}

/// « Mon Pécule en ligne », choisi sur l'écran du lieu : on y est déjà, ou la fenêtre y va. Le Pécule de l'ordinateur,
/// s'il tournait, se met en pause : sa base s'arrête proprement, rien n'est supprimé.
fn choisir_en_ligne(app: &AppHandle, serveur: Url) {
    let coque = app.state::<Coque>();
    let courant = coque.lieu.lock().unwrap().clone();
    if let Some(lieu::Lieu::EnLigne(adresse)) = &courant {
        // La même adresse, au port près : c'est le Pécule déjà ouvert.
        if adresse.origin() == serveur.origin() && pecule_ouvert(app) {
            return revenir_au_pecule(app);
        }
    }
    if matches!(courant, Some(lieu::Lieu::Local)) {
        dire(app, &coque.texte("onlineConnecting").replace("{serveur}", &lieu::nom_du_serveur(&serveur)), None, false);
        montrer_demarrage(app);
        arreter_superviseur(app);
    }
    *coque.retour.lock().unwrap() = None;
    ouvrir_en_ligne(app, serveur);
}

/// « Sur cet ordinateur » : la coque lance la base et le serveur de Pécule, et le choix est gardé.
fn ouvrir_ici(app: &AppHandle) {
    let coque = app.state::<Coque>();
    *coque.lieu.lock().unwrap() = Some(lieu::Lieu::Local);
    if let Some(d) = dossier_des_donnees(app) {
        lieu::garder_lieu(&d, Some(&lieu::Lieu::Local));
    }
    if let Some(principale) = fenetre(app, PRINCIPALE) {
        let _ = principale.set_title(&format!("Pécule — {}", coque.texte("whereHere")));
    }
    lancer_superviseur(app);
}

/// « En ligne » : la fenêtre va au serveur donné. Rien n'est lancé ici. Le choix n'est gardé qu'une fois le serveur
/// reconnu pour un Pécule (`serveur_reconnu`) ; s'il ne répond pas, la question revient.
fn ouvrir_en_ligne(app: &AppHandle, adresse: Url) {
    let coque = app.state::<Coque>();
    let serveur = lieu::nom_du_serveur(&adresse);
    coque.noter(json!({ "en-ligne": adresse.as_str() }));
    coque.reconnu.store(false, Ordering::SeqCst);
    *coque.lieu.lock().unwrap() = Some(lieu::Lieu::EnLigne(adresse.clone()));
    *coque.origine.lock().unwrap() = Some(adresse.clone());
    dire(app, &coque.texte("onlineConnecting").replace("{serveur}", &serveur), None, false);
    montrer_demarrage(app);
    let Some(principale) = fenetre(app, PRINCIPALE) else { return };
    // L'écran où la fenêtre était la dernière fois sur ce Pécule (`garder_l_ecran`) : elle s'y rouvre. Ce n'est qu'un
    // chemin, déjà demandé à ce même serveur ; s'il faut d'abord s'y connecter, c'est la page qui y renvoie.
    let dernier = dossier_des_donnees(app).and_then(|d| lieu::ecran_garde(&d, &lieu::Lieu::EnLigne(adresse.clone()))).and_then(|chemin| adresse.join(&chemin).ok());
    if let Some(vers) = &dernier {
        coque.noter(json!({ "ecran-rendu": vers.path() }));
    }
    let vers = dernier.unwrap_or_else(|| adresse.clone());
    // Sous Windows, au lancement, la fenêtre n'a encore rien chargé — elle se dit sur une page vide. L'emmener au
    // serveur à cet instant couperait le chargement de l'écran de démarrage : il n'y aurait rien à l'écran le temps
    // que le serveur réponde, ni d'écran où revenir s'il ne répond pas. Elle y va dès cet écran chargé (`page_chargee`).
    if principale.url().is_ok_and(|ici| ici.scheme() == "about") {
        *coque.depart.lock().unwrap() = Some(vers);
    } else {
        *coque.depart.lock().unwrap() = None;
        let _ = principale.navigate(vers);
    }
    // Un serveur qui ne répond pas ne charge aucune page : au bout du délai, la question revient, avec la raison.
    let tentative = coque.tentative.fetch_add(1, Ordering::SeqCst) + 1;
    let (app, attendue) = (app.clone(), adresse);
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(DELAI_EN_LIGNE));
        let coque = app.state::<Coque>();
        // Entre-temps, une autre adresse a pu être donnée, ou la question reposée : ce délai-ci ne compte plus.
        if coque.tentative.load(Ordering::SeqCst) == tentative && !coque.reconnu.load(Ordering::SeqCst) {
            let raison = coque.texte("onlineUnreachable").replace("{serveur}", &lieu::nom_du_serveur(&attendue));
            let pour_fil = app.clone();
            let _ = app.run_on_main_thread(move || proposer_le_choix(&pour_fil, Some(raison)));
        }
    });
}

/// Ce que la coque fait exécuter à la page qui vient de se charger en ligne : sa route de santé, rendue telle quelle.
const SONDE_EN_LIGNE: &str = "(function () { fetch('/api/health', { cache: 'no-store', credentials: 'omit' }).then(function (r) { return r.text(); }).then(function (t) { window.location.assign('pecule-action://en-ligne?sante=' + encodeURIComponent(t.slice(0, 400))); }).catch(function () { window.location.assign('pecule-action://en-ligne?injoignable=1'); }); })();";

/// La réponse du serveur à la sonde : un Pécule, et le choix est gardé ; autre chose, et la question revient.
fn serveur_reconnu(app: &AppHandle, sante: &str) {
    let coque = app.state::<Coque>();
    let Some(lieu::Lieu::EnLigne(_)) = coque.lieu.lock().unwrap().clone() else { return };
    if coque.reconnu.load(Ordering::SeqCst) {
        return;
    }
    // L'adresse retenue est celle où la page s'est chargée : un serveur peut renvoyer vers son nom définitif.
    let Some(adresse) = coque.origine() else { return };
    if !lieu::est_un_pecule(sante) {
        let raison = coque.texte("onlineNotPecule").replace("{serveur}", &lieu::nom_du_serveur(&adresse));
        return proposer_le_choix(app, Some(raison));
    }
    coque.reconnu.store(true, Ordering::SeqCst);
    coque.tentative.fetch_add(1, Ordering::SeqCst);
    let ici = lieu::Lieu::EnLigne(adresse.clone());
    *coque.lieu.lock().unwrap() = Some(ici.clone());
    if let Some(d) = dossier_des_donnees(app) {
        lieu::garder_lieu(&d, Some(&ici));
    }
    coque.noter(json!({ "reconnu": adresse.as_str() }));
    regler_le_menu(app);
    if let Some(principale) = fenetre(app, PRINCIPALE) {
        let _ = principale.set_title(&format!("Pécule — {}", lieu::nom_du_serveur(&adresse)));
        dire_a_la_page(app, &principale);
    }
    relever_les_notifications(app);
    notifications::relever(app);
}

/// Vrai tant que la fenêtre est sur un serveur qui n'a pas encore répondu comme un Pécule.
fn en_attente_de_reconnaissance(app: &AppHandle) -> bool {
    let coque = app.state::<Coque>();
    let en_ligne = matches!(&*coque.lieu.lock().unwrap(), Some(lieu::Lieu::EnLigne(_)));
    en_ligne && !coque.reconnu.load(Ordering::SeqCst)
}

/// « Se connecter avec le navigateur », demandé par l'écran de connexion d'un Pécule en ligne : la coque ouvre le
/// navigateur sur la page d'accord de ce serveur — l'adresse est la sienne, la page n'en donne que le défi et le
/// numéro de sa demande — et retient ce numéro : c'est le seul retour qu'elle rendra à la page.
fn entrer_par_le_navigateur(app: &AppHandle, defi: &str, etat: &str) {
    let coque = app.state::<Coque>();
    // Le Pécule de l'ordinateur n'a pas de clé d'accès à faire valoir, et un serveur pas encore reconnu n'obtient rien.
    let en_ligne = matches!(&*coque.lieu.lock().unwrap(), Some(lieu::Lieu::EnLigne(_))) && coque.reconnu.load(Ordering::SeqCst);
    let Some(origine) = coque.origine().filter(|_| en_ligne) else { return };
    let Some(adresse) = connexion::page_d_accord(&origine, defi, etat) else { return };
    *coque.entree.lock().unwrap() = Some((etat.to_string(), origine, Instant::now()));
    ouvrir_dehors(app, &adresse);
}

/// Le navigateur rend la main à l'appli par son schéma d'adresse (« pecule://connexion?code=…&etat=… »). N'importe
/// quel site ou programme peut en fabriquer une : la coque ne rend à la page que le retour de la demande partie
/// d'elle, il y a peu — et la page, elle, ne peut rien du code sans la preuve qu'elle a gardée.
pub(crate) fn retour_du_navigateur(app: &AppHandle, adresse: &Url) {
    // Une adresse peut ouvrir l'appli elle-même, et arriver avant que la coque soit en place : il n'y a alors aucune
    // demande en cours, donc rien à rendre.
    let Some(coque) = app.try_state::<Coque>() else { return };
    // Jamais le code au journal de la recette : seulement qu'une adresse est arrivée.
    coque.noter(json!({ "retour": adresse.host_str().unwrap_or_default() }));
    // Le clic sur une notification de Windows revient par ce chemin : son adresse porte le mot de ce lancement, que
    // seule une notification montrée par cette appli connaît, et ne mène qu'à un écran de Pécule.
    #[cfg(windows)]
    if let Some(vers) = notifications::clic(adresse) {
        return notifications::ouvrir(&vers);
    }
    let Some((code, etat)) = connexion::retour(adresse) else { return };
    let Some(principale) = fenetre_sur_pecule(app) else { return };
    let Some(ici) = principale.url().ok() else { return };
    {
        let mut attendue = coque.entree.lock().unwrap();
        if !attendue.as_ref().is_some_and(|demande| connexion::attendu(demande, &etat, &ici)) {
            return;
        }
        // Un retour ne sert qu'une fois.
        *attendue = None;
    }
    let _ = principale.show();
    let _ = principale.unminimize();
    let _ = principale.set_focus();
    let _ = principale.eval(connexion::dire(&code, &etat));
    coque.noter(json!({ "retour-rendu": true }));
}

/// L'appli lancée une seconde fois, sous Windows (`instance.rs`) : la fenêtre déjà ouverte revient devant, et l'adresse
/// que ce lancement portait — le navigateur qui rend la main — est traitée comme celle que macOS remet. Lancée par
/// l'installateur (« --quitter »), elle se ferme comme par son menu : il va toucher à ses fichiers.
#[cfg(windows)]
fn second_lancement(app: &AppHandle, message: instance::Message) {
    if let Some(coque) = app.try_state::<Coque>() {
        // Jamais l'adresse au journal de la recette : seulement qu'un lancement est arrivé, et ce qu'il portait.
        let porte = match &message {
            instance::Message::Devant => json!(false),
            instance::Message::Adresse(_) => json!(true),
            instance::Message::Quitter => json!("quitter"),
        };
        coque.noter(json!({ "second-lancement": porte }));
    }
    let adresse = match message {
        instance::Message::Quitter => return quitter(app),
        instance::Message::Adresse(adresse) => Some(adresse),
        instance::Message::Devant => None,
    };
    if let Some(principale) = fenetre(app, PRINCIPALE) {
        let _ = principale.show();
        let _ = principale.unminimize();
        let _ = principale.set_focus();
    }
    if let Some(adresse) = adresse {
        retour_du_navigateur(app, &adresse);
    }
}

/// La fenêtre principale, si elle montre un Pécule reconnu : c'est à cette page-là, et à elle seule, que la coque écrit.
pub(crate) fn fenetre_sur_pecule(app: &AppHandle) -> Option<WebviewWindow> {
    let principale = fenetre(app, PRINCIPALE)?;
    let ici = principale.url().ok()?;
    (meme_origine(app, &ici) && !en_attente_de_reconnaissance(app)).then_some(principale)
}

/// « Changer de Pécule… » (menu, réglages) : l'écran du lieu s'ouvre. Rien n'est arrêté ni effacé ici — le Pécule
/// ouvert le reste tant qu'un autre n'est pas choisi, et l'écran montre par un schéma où l'appli est reliée et où
/// elle le serait.
fn changer_de_pecule(app: &AppHandle) {
    let coque = app.state::<Coque>();
    // L'écran du lieu est déjà là (premier lancement, serveur refusé) : il n'y a rien à quitter.
    if !pecule_ouvert(app) {
        return;
    }
    if let Some(ici) = fenetre_sur_pecule(app).and_then(|f| f.url().ok()) {
        *coque.retour.lock().unwrap() = Some(ici);
    }
    garder_l_ecran(app);
    montrer_le_choix(app, None, None);
}

/// Le jour et l'heure de l'ordinateur, tels qu'ils s'écrivent dans un nom de dossier (« 2026-12-04 21h07 ») ; rien si
/// l'ordinateur ne les donne pas.
#[cfg(not(windows))]
fn maintenant() -> String {
    Command::new("/bin/date").arg("+%Y-%m-%d %Hh%M").output().ok().filter(|s| s.status.success()).map(|s| String::from_utf8_lossy(&s.stdout).trim().to_string()).unwrap_or_default()
}
#[cfg(windows)]
fn maintenant() -> String {
    let t = unsafe { windows::Win32::System::SystemInformation::GetLocalTime() };
    format!("{:04}-{:02}-{:02} {:02}h{:02}", t.wYear, t.wMonth, t.wDay, t.wHour, t.wMinute)
}

/// « Effacer ce Pécule… », sur la question du lieu : le Pécule de cet ordinateur — base, réglages, sauvegardes gardées
/// ici, journaux — part à la corbeille de l'ordinateur, d'où il peut encore être repris tant qu'elle n'est pas vidée. La
/// fenêtre garde ce qui est à elle (taille de l'affichage, identifiant de l'ordinateur), et oublie ce qu'elle avait
/// retenu des pages (session, réponses gardées pour s'ouvrir vite). Rien ne part sans la question, qui dit ce qui part.
fn effacer_le_pecule(app: &AppHandle) {
    let coque = app.state::<Coque>();
    let Some(dossier) = dossier_des_donnees(app).filter(|d| lieu::installation_locale(d)) else { return };
    let question = coque.texte(if cfg!(target_os = "macos") { "eraseAsk" } else { "eraseAskPc" });
    if !dialogues::demander_depuis(app, coque.texte("eraseTitle"), question, coque.texte("eraseConfirm"), Some(coque.texte("cancel"))) {
        return;
    }
    // C'est peut-être le Pécule ouvert qu'on efface : la fenêtre n'y est alors plus reliée, et ne le rouvrira pas.
    let ouvert_ici = matches!(&*coque.lieu.lock().unwrap(), Some(lieu::Lieu::Local));
    let redire = |erreur: Option<String>, info: Option<String>| {
        let pour_fil = app.clone();
        let _ = app.run_on_main_thread(move || {
            if ouvert_ici {
                proposer_le_choix_avec(&pour_fil, erreur, info);
            } else {
                redire_le_choix(&pour_fil, erreur, info);
            }
        });
    };
    // Une base en marche ne se déplace pas : le superviseur de cette fenêtre est arrêté, et aucun autre ne doit vivre.
    arreter_superviseur(app);
    if lieu::en_marche(&dossier) {
        return redire(Some(coque.texte("eraseRunning")), None);
    }
    // L'heure de l'ordinateur, pour le nom du dossier dans la corbeille ; à défaut, le nom seul.
    let nom = coque.texte("erasedFolder").replace("{date}", &maintenant()).trim().to_string();
    let cote = match lieu::mettre_de_cote(&dossier, &nom) {
        Ok(Some(cote)) => cote,
        Ok(None) => return redire(None, None),
        Err(erreur) => {
            notifications::consigner_sous("effacer", &format!("le Pécule de cet ordinateur n'a pas pu être mis de côté : {erreur}"));
            return redire(Some(coque.texte("eraseFailed")), None);
        }
    };
    // En recette, rien ne part dans la vraie corbeille : le dossier va dans celle de la recette.
    let jete = match &coque.dossier_recette {
        Some(recette) if coque.recette => {
            let corbeille = recette.join("corbeille");
            let _ = std::fs::create_dir_all(&corbeille);
            std::fs::rename(&cote, corbeille.join(cote.file_name().unwrap_or_default())).is_ok()
        }
        _ => lieu::jeter(&cote),
    };
    if ouvert_ici {
        lieu::garder_lieu(&dossier, None);
    }
    // Le Pécule qui remplacera celui-ci s'ouvrira sur son accueil.
    lieu::oublier_ecran(&dossier, &lieu::Lieu::Local);
    *coque.ecran.lock().unwrap() = None;
    coque.noter(json!({ "efface": cote.to_string_lossy(), "corbeille": jete }));
    notifications::consigner_sous("effacer", if jete { "le Pécule de cet ordinateur est parti à la corbeille" } else { "le Pécule de cet ordinateur est mis de côté, la corbeille l'a refusé" });
    // Ce que la fenêtre avait retenu des pages de ce Pécule part avec lui.
    if let Some(principale) = fenetre(app, PRINCIPALE) {
        let _ = principale.clear_all_browsing_data();
    }
    if jete {
        redire(None, Some(coque.texte("erased")))
    } else {
        redire(Some(coque.texte("eraseKept").replace("{dossier}", &cote.to_string_lossy())), None)
    }
}

// ---------- Superviseur ----------

/// Lance le superviseur et écoute ce qu'il dit. Rien d'autre ne démarre Pécule.
fn lancer_superviseur(app: &AppHandle) {
    let coque = app.state::<Coque>();
    // Un superviseur vit déjà (« Réessayer » deux fois de suite) : le second fermerait le premier, et sa base avec.
    if coque.superviseur.lock().unwrap().is_some() {
        return;
    }
    *coque.origine.lock().unwrap() = None;
    coque.adopte.store(false, Ordering::SeqCst);
    dire(app, &coque.texte("starting"), None, false);
    montrer_demarrage(app);

    let mut commande = Command::new(&coque.node);
    commande
        .arg(coque.pecule.join("scripts").join("bureau.mjs"))
        .arg("--mysql")
        .arg(&coque.mysql)
        .args(["--json", "--attache", "--coque"]);
    if let Some(d) = &coque.donnees {
        commande.arg("--donnees").arg(d);
    }
    commande.current_dir(&coque.pecule).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        commande.creation_flags(SANS_FENETRE);
    }
    let mut enfant = match commande.spawn() {
        Ok(e) => e,
        Err(e) => {
            dire(app, &coque.texte("failed"), Some(format!("{} : {e}", coque.node.display())), true);
            montrer_demarrage(app);
            return;
        }
    };
    let (Some(entree), Some(sortie)) = (enfant.stdin.take(), enfant.stdout.take()) else { return };
    let numero = coque.numero.fetch_add(1, Ordering::SeqCst) + 1;
    let voulu = std::sync::Arc::new(AtomicBool::new(false));
    *coque.superviseur.lock().unwrap() = Some(Superviseur { enfant, entree, numero, voulu: voulu.clone() });

    let app = app.clone();
    std::thread::spawn(move || {
        for ligne in BufReader::new(sortie).lines().map_while(Result::ok) {
            if let Ok(evenement) = serde_json::from_str::<Value>(&ligne) {
                evenement_superviseur(&app, evenement);
            }
        }
        // Le superviseur a rendu la main : voulu (on quitte, on change de Pécule), ou non (il le dit alors sur l'écran
        // de démarrage). Ce fil ne reprend que le sien : un autre a pu être lancé depuis.
        let coque = app.state::<Coque>();
        let le_sien = {
            let mut en_place = coque.superviseur.lock().unwrap();
            if en_place.as_ref().is_some_and(|s| s.numero == numero) { en_place.take() } else { None }
        };
        if let Some(mut s) = le_sien {
            let _ = s.enfant.wait();
        }
        if voulu.load(Ordering::SeqCst) || coque.quitte.load(Ordering::SeqCst) || coque.adopte.load(Ordering::SeqCst) {
            return;
        }
        *coque.origine.lock().unwrap() = None;
        if coque.statut()["erreur"] != json!(true) {
            dire(&app, &coque.texte("stopped"), None, true);
        }
        montrer_demarrage(&app);
    });
}

fn evenement_superviseur(app: &AppHandle, e: Value) {
    let coque = app.state::<Coque>();
    match e["etat"].as_str().unwrap_or("") {
        "demarrage" => {
            let etape = match e["etape"].as_str().unwrap_or("") {
                "creation" => coque.texte("stepCreate"),
                "base" => coque.texte("stepDatabase"),
                "serveur" => coque.texte("stepServer"),
                _ => String::new(),
            };
            let titre = if etape.is_empty() { coque.texte("starting") } else { etape };
            dire(app, &titre, None, false);
            montrer_demarrage(app);
        }
        "pret" | "deja" => {
            if e["etat"] == json!("deja") {
                coque.adopte.store(true, Ordering::SeqCst);
            }
            let Some(origine) = e["url"].as_str().and_then(|u| Url::parse(u).ok()) else { return };
            *coque.origine.lock().unwrap() = Some(origine.clone());
            if let Some(d) = e["donnees"].as_str() {
                *coque.dossier.lock().unwrap() = Some(PathBuf::from(d));
                // La taille de l'affichage choisie la dernière fois.
                *coque.zoom.lock().unwrap() = apparence::zoom_garde(Path::new(d));
            }
            appliquer_zoom(app);
            relever_les_notifications(app);
            // Le superviseur dit toujours où ouvrir (« ouvrir ») : à la première ouverture (« premier »), le lien qui
            // porte le code d'installation — il n'y a qu'un prénom à donner — ; ensuite, l'accueil. C'est alors
            // l'écran où la fenêtre était la dernière fois sur ce Pécule qui s'ouvre, s'il y en a un de gardé
            // (`garder_l_ecran`).
            let annonce = e["ouvrir"].as_str().and_then(|u| Url::parse(u).ok());
            let premier = e["premier"] == json!(true);
            let dernier = if premier { None } else { dossier_des_donnees(app).and_then(|d| lieu::ecran_garde(&d, &lieu::Lieu::Local)).and_then(|chemin| origine.join(&chemin).ok()) };
            if let Some(vers) = &dernier {
                coque.noter(json!({ "ecran-rendu": vers.path() }));
            }
            let ouvrir = lieu::premiere_page(premier, annonce, dernier, origine);
            if let Some(principale) = fenetre(app, PRINCIPALE) {
                let _ = principale.navigate(ouvrir);
            }
        }
        "erreur" => {
            let mut detail = e["message"].as_str().unwrap_or("").to_string();
            if let Some(fix) = e["fix"].as_str() {
                detail.push_str("\n→ ");
                detail.push_str(fix);
            }
            if let Some(j) = e["journaux"].as_str() {
                *coque.dossier.lock().unwrap() = PathBuf::from(j).parent().map(PathBuf::from);
            }
            dire(app, &coque.texte("failed"), Some(detail), true);
            montrer_demarrage(app);
        }
        "reponse" => {
            if let Some(id) = e["id"].as_u64() {
                if let Some(attente) = coque.attentes.lock().unwrap().remove(&id) {
                    let _ = attente.send(e);
                }
            }
        }
        _ => {}
    }
}

/// Une demande au superviseur, et sa réponse (ou rien, s'il ne répond pas à temps).
fn demander(app: &AppHandle, mut commande: Value) -> Option<Value> {
    let coque = app.state::<Coque>();
    let id = coque.numero.fetch_add(1, Ordering::SeqCst) + 1;
    commande["id"] = json!(id);
    let (envoi, reception) = channel();
    coque.attentes.lock().unwrap().insert(id, envoi);
    {
        let mut superviseur = coque.superviseur.lock().unwrap();
        let s = superviseur.as_mut()?;
        writeln!(s.entree, "{commande}").ok()?;
        s.entree.flush().ok()?;
    }
    let reponse = reception.recv_timeout(Duration::from_secs(15)).ok();
    coque.attentes.lock().unwrap().remove(&id);
    reponse
}

/// Demande au superviseur de tout arrêter, et attend qu'il l'ait fait : la base écrit ce qu'elle a en mémoire.
fn arreter_superviseur(app: &AppHandle) {
    let coque = app.state::<Coque>();
    let Some(mut s) = coque.superviseur.lock().unwrap().take() else { return };
    s.voulu.store(true, Ordering::SeqCst);
    let _ = writeln!(s.entree, "{}", json!({ "commande": "arreter" }));
    // L'entrée fermée dit la même chose : le superviseur s'arrête même s'il n'a pas lu la ligne.
    drop(s.entree);
    let limite = Instant::now() + Duration::from_secs(80);
    while Instant::now() < limite {
        if let Ok(Some(_)) = s.enfant.try_wait() {
            return;
        }
        std::thread::sleep(Duration::from_millis(50));
    }
}

// ---------- Où la fenêtre a le droit d'aller ----------

fn meme_origine(app: &AppHandle, url: &Url) -> bool {
    app.state::<Coque>().origine().is_some_and(|o| o.origin() == url.origin())
}

/// Le retour de la banque : Enable Banking exige une adresse en https, et l'appli de bureau n'en a pas. L'adresse
/// déclarée chez lui est `https://localhost:<port>/…`, que personne ne sert : la coque la reconnaît avant que la
/// fenêtre n'y aille, et rend le même chemin au serveur local, en http. Aucun certificat, rien sur le réseau.
fn retour_banque(app: &AppHandle, url: &Url) -> Option<Url> {
    let origine = app.state::<Coque>().origine()?;
    // En ligne, le serveur a sa propre adresse en https : la banque y ramène tout droit, et c'est la fenêtre de
    // Pécule — celle qui porte la session — qui doit y aller.
    if matches!(&*app.state::<Coque>().lieu.lock().unwrap(), Some(lieu::Lieu::EnLigne(_))) {
        let chez_pecule = url.scheme() == origine.scheme() && url.host_str() == origine.host_str() && url.port() == origine.port();
        return (chez_pecule && url.path() == RETOUR_BANQUE).then(|| url.clone());
    }
    // Ce chemin-là, et aucun autre : une page ne fait pas rejouer par la fenêtre de Pécule l'adresse de son choix.
    if url.scheme() != "https" || url.host_str() != Some("localhost") || url.port() != origine.port() || url.path() != RETOUR_BANQUE {
        return None;
    }
    let mut local = origine;
    local.set_path(url.path());
    local.set_query(url.query());
    Some(local)
}

/// Une adresse sous celle du retour de la banque (« https://localhost:<port de Pécule> ») qui n'est pas ce retour :
/// personne ne la sert. Quand Pécule est en ligne, il n'y a pas d'adresse de ce genre : le retour est la sienne.
fn retour_sans_suite(app: &AppHandle, url: &Url) -> bool {
    let coque = app.state::<Coque>();
    let Some(origine) = coque.origine() else { return false };
    let en_ligne = matches!(&*coque.lieu.lock().unwrap(), Some(lieu::Lieu::EnLigne(_)));
    !en_ligne && url.scheme() == "https" && url.host_str() == Some("localhost") && url.port() == origine.port() && url.path() != RETOUR_BANQUE
}

/// Ouvre une adresse hors de l'appli, dans le navigateur ou l'appli que le système lui associe.
/// Une adresse du Web ou un courriel, rien d'autre : une page ne fait pas lancer par la coque l'appli de son choix
/// (partage réseau, prise en main à distance, raccourci) par un lien à son schéma.
fn ouvrir_dehors(app: &AppHandle, url: &Url) {
    let coque = app.state::<Coque>();
    if !matches!(url.scheme(), "https" | "http" | "mailto") {
        coque.noter(json!({ "refuse": url.as_str() }));
        return;
    }
    coque.noter(json!({ "dehors": url.as_str() }));
    if !coque.recette {
        let _ = tauri_plugin_opener::open_url(url.as_str(), None::<&str>);
    }
}

fn ouvrir_dossier(app: &AppHandle, sous_dossier: Option<&str>) {
    let coque = app.state::<Coque>();
    let Some(mut dossier) = coque.dossier.lock().unwrap().clone().or_else(|| coque.donnees.clone()) else { return };
    if let Some(s) = sous_dossier {
        dossier.push(s);
    }
    coque.noter(json!({ "dossier": dossier }));
    if !coque.recette {
        let _ = tauri_plugin_opener::open_path(dossier.to_string_lossy().to_string(), None::<&str>);
    }
}

/// Sous Windows, le dossier où une fenêtre range ce que ses pages retiennent quand il doit être à part : celui de la
/// recette en recette, sinon à côté de celui de l'appli (« AppData\Local », jamais copié d'un ordinateur à l'autre).
fn dossier_web(app: &AppHandle, nom: &str) -> Option<PathBuf> {
    app.state::<Coque>().dossier_recette.clone().or_else(|| app.path().app_local_data_dir().ok()).map(|racine| racine.join(nom))
}

/// Garde à part ce que les pages d'une fenêtre retiennent (témoins, réponses gardées) : sur Mac, un magasin de WebKit
/// sous son identifiant ; ailleurs, un dossier de données à elle.
fn a_part<'a, M: Manager<tauri::Wry>>(app: &AppHandle, constructeur: WebviewWindowBuilder<'a, tauri::Wry, M>, magasin: ([u8; 16], &str)) -> WebviewWindowBuilder<'a, tauri::Wry, M> {
    if cfg!(target_os = "macos") {
        return constructeur.data_store_identifier(magasin.0);
    }
    match dossier_web(app, magasin.1) {
        Some(dossier) => constructeur.data_directory(dossier),
        None => constructeur,
    }
}

/// L'accord d'une banque, tel que Pécule le demande à la coque : « pecule-banque://ouvrir?vers=<adresse> ».
fn accord_banque(app: &AppHandle, url: &Url) -> Option<Url> {
    if url.scheme() != SCHEMA_BANQUE {
        return None;
    }
    let vers = url.query_pairs().find(|(nom, _)| nom == "vers").and_then(|(_, valeur)| Url::parse(&valeur).ok())?;
    // Une banque se joint en https. (La fausse banque de la recette est sur la machine, en http.)
    (vers.scheme() == "https" || (vers.scheme() == "http" && app.state::<Coque>().recette)).then_some(vers)
}

/// Ce que décide la fenêtre principale pour une navigation : `true`, elle y va. Elle ne quitte jamais Pécule : un
/// lien vers l'extérieur part dans le navigateur — qu'il demande ou non une nouvelle fenêtre, WebKit pose d'abord la
/// question ici —, et seul l'accord d'une banque, que Pécule demande par son propre schéma, s'ouvre dans l'appli.
fn naviguer_principale(app: &AppHandle, url: &Url) -> bool {
    if est_accueil(url) || meme_origine(app, url) {
        return true;
    }
    // D'où part la demande : les boutons de l'écran de démarrage ne valent que sur lui, l'accord d'une banque que
    // depuis Pécule.
    let ici = fenetre(app, PRINCIPALE).and_then(|f| f.url().ok());
    let sur_accueil = ici.as_ref().is_some_and(est_accueil);
    let sur_pecule = ici.as_ref().is_some_and(|u| meme_origine(app, u));
    match url.scheme() {
        // Contenus que la page fabrique elle-même (aperçu d'un fichier, cadre vide).
        "about" | "blob" | "data" => true,
        // Boutons de l'écran de démarrage.
        "pecule-action" => {
            let (app, quoi) = (app.clone(), url.host_str().unwrap_or("").to_string());
            let demande = |nom: &str| url.query_pairs().find(|(n, _)| n == nom).map(|(_, v)| v.to_string());
            if sur_accueil {
                let (lieu_voulu, adresse) = (demande("lieu").unwrap_or_default(), demande("adresse").unwrap_or_default());
                plus_tard(move || match (quoi.as_str(), lieu_voulu.as_str()) {
                    ("reessayer", _) => demarrer(&app),
                    ("journaux", _) => ouvrir_dossier(&app, Some("journaux")),
                    // « Effacer ce Pécule… », sous « Reprendre le Pécule de cet ordinateur ».
                    ("effacer", _) => effacer_le_pecule(&app),
                    // La réponse à la question du lieu.
                    ("choisir", "ici") => choisir_ici(&app),
                    ("choisir", "en-ligne") => match lieu::adresse_admise(&adresse) {
                        Ok(serveur) => choisir_en_ligne(&app, serveur),
                        Err(refus) => {
                            let coque = app.state::<Coque>();
                            let raison = coque.texte(if refus == lieu::Refus::EnClair { "onlineInsecure" } else { "onlineUnreadable" });
                            let pour_fil = app.clone();
                            let _ = app.run_on_main_thread(move || redire_le_choix(&pour_fil, Some(raison), None));
                        }
                    },
                    // « Y rester » : rien ne change, la fenêtre retourne où elle était.
                    ("revenir", _) => revenir_au_pecule(&app),
                    _ => {}
                });
            } else if sur_pecule && en_attente_de_reconnaissance(&app) {
                // Un serveur pas encore reconnu pour un Pécule n'obtient rien de la coque, sinon de lui rendre sa réponse.
                let sante = demande("sante").unwrap_or_default();
                // La page n'a rien pu demander au serveur (c'est une page d'erreur de la fenêtre) : il ne répond pas.
                let injoignable = demande("injoignable").is_some();
                if quoi == "en-ligne" {
                    plus_tard(move || {
                        let pour_fil = app.clone();
                        let _ = app.run_on_main_thread(move || {
                            if injoignable {
                                let coque = pour_fil.state::<Coque>();
                                let raison = coque.texte("onlineUnreachable").replace("{serveur}", &coque.origine().as_ref().map(lieu::nom_du_serveur).unwrap_or_default());
                                proposer_le_choix(&pour_fil, Some(raison));
                            } else {
                                serveur_reconnu(&pour_fil, &sante);
                            }
                        });
                    });
                }
            } else if sur_pecule {
                // Ce que l'écran de Pécule demande à sa fenêtre : la taille de l'affichage (en pour cent), le logo du Dock,
                // la mise à jour de l'appli, les notifications de cet ordinateur.
                let niveau = demande("niveau").and_then(|n| n.parse::<f64>().ok());
                let logo = demande("id").and_then(|i| apparence::identifiant_de_logo(&i));
                let geste = demande("geste").unwrap_or_default();
                let donnees = demande("d").unwrap_or_default();
                let (defi, etat) = (demande("defi").unwrap_or_default(), demande("etat").unwrap_or_default());
                let (sans, avec) = (demande("sans").unwrap_or_default(), demande("avec").unwrap_or_default());
                let nombre = demande("n").unwrap_or_default();
                plus_tard(move || match (quoi.as_str(), niveau, logo) {
                    // « Activer sur cet ordinateur » : la question du système, puis la page apprend la réponse.
                    ("notifications", _, _) if geste == "demander" => {
                        let pour_page = app.clone();
                        notifications::demander(&app, move |etat| {
                            if let Some(fenetre) = fenetre_sur_pecule(&pour_page) {
                                notifications::dire_a(&pour_page, &fenetre);
                            }
                            // La question n'est restée que quelques secondes : l'accord peut encore venir après coup.
                            notifications::veiller(&pour_page, etat);
                        });
                    }
                    // La page rend ce que le serveur gardait pour cet ordinateur.
                    ("notifications", _, _) if geste == "recues" => notifications::recues(&app, &donnees),
                    // Une notification vient d'être demandée à l'écran (« Envoyer un essai ») : sans attendre la minute.
                    ("notifications", _, _) if geste == "relever" => notifications::relever(&app),
                    // L'appli vient d'être inscrite comme appareil du membre : sa file est neuve, elle la relève du début.
                    ("notifications", _, _) if geste == "inscrit" => {
                        // Le dossier se lit d'abord, son verrou aussitôt rendu : pris dans la condition du « if let »,
                        // il serait tenu jusqu'au bout du bloc — pendant que `file_neuve` attend le verrou des
                        // notifications montrées, qu'une relève tient en attendant celui du dossier pour son journal
                        // (`recues`, `consigner`).
                        let dossier = app.state::<Coque>().dossier.lock().unwrap().clone();
                        if let Some(dossier) = dossier {
                            notifications::file_neuve(&dossier);
                        }
                        notifications::relever(&app);
                    }
                    // Notifications refusées : c'est dans les réglages de l'ordinateur qu'elles se rétablissent.
                    ("notifications", _, _) if geste == "reglages" => {
                        notifications::ouvrir_reglages(&app);
                        notifications::veiller(&app, notifications::Etat::Refusees);
                    }
                    // « Changer de Pécule… », dans les réglages : le même geste que dans le menu, avec sa question.
                    ("changer", _, _) => changer_de_pecule(&app),
                    // Les écrans que le foyer a retirés, les gestes que la page sait faire : le menu grise le reste.
                    ("menu", _, _) => ecrans_retires(&app, &sans, &avec),
                    // Les lignes de « À traiter » : la pastille de l'icône en porte le nombre.
                    ("pastille", _, _) => {
                        if let Some(pastille) = apparence::pastille(&nombre) {
                            poser_pastille(&app, pastille);
                        }
                    }
                    // « Ouvrir Pécule à l'ouverture de session », dans les réglages : le système inscrit l'appli, ou la
                    // retire, et la page apprend où il en est.
                    ("ouverture", _, _) => ouverture::demander(&app, &geste),
                    // « Se connecter avec le navigateur », sur l'écran de connexion d'un Pécule en ligne.
                    ("connexion", _, _) => entrer_par_le_navigateur(&app, &defi, &etat),
                    ("zoom", Some(n), _) => regler_zoom(&app, n / 100.0),
                    ("icone", _, Some(l)) => apparence::poser_icone(&app, l),
                    // « Mettre à jour », dans les réglages : l'écran a montré la version et ses notes, le geste vaut accord.
                    // Sur un Pécule en ligne, ce bouton n'existe pas : la demande d'une page y repasse par la question.
                    ("maj", _, _) => {
                        let ici = matches!(&*app.state::<Coque>().lieu.lock().unwrap(), Some(lieu::Lieu::Local));
                        mise_a_jour(&app, ici);
                    }
                    _ => {}
                });
            }
            false
        }
        SCHEMA_BANQUE => {
            if let (true, Some(vers)) = (sur_pecule, accord_banque(app, url)) {
                let app = app.clone();
                plus_tard(move || ouvrir_banque(&app, vers));
            }
            false
        }
        _ => {
            if let Some(local) = retour_banque(app, url) {
                let app = app.clone();
                plus_tard(move || rendre_a_pecule(&app, local));
            } else if sur_pecule {
                ouvrir_dehors(app, url);
            }
            false
        }
    }
}

/// Un lien qui demande une nouvelle fenêtre : un fichier de Pécule (document, facture) s'ouvre dans une fenêtre de
/// l'appli, tout le reste dans le navigateur.
/// Ce que la page dit à la coque sans geste de la personne — la relève des notifications qu'elle rend, les écrans que
/// le foyer a retirés, le logo choisi, le nombre de lignes de « À traiter » — passe par une demande de fenêtre (`window.open`), jamais par une navigation :
/// même refusée, une navigation chasse celle que la fenêtre a en cours, et un chargement de page demandé au même
/// instant ne mènerait nulle part. Vrai de WebView2 comme de WKWebView (relevé le 05/12/2026 dans la fenêtre du
/// Mac : une demande à la coque partie dans les vingt millisecondes qui suivent un `location.assign` le fait perdre ;
/// la même, par une demande de fenêtre, le laisse aboutir). Rend le nom de ce qui est dit, pour le journal.
fn dit_sans_geste(adresse: &Url) -> Option<&'static str> {
    if notifications::est_un_rendu(adresse) {
        return Some("notifications");
    }
    if adresse.scheme() != "pecule-action" {
        return None;
    }
    ["menu", "icone", "pastille"].into_iter().find(|nom| adresse.host_str() == Some(nom))
}

fn nouvelle_fenetre(app: &AppHandle, url: Url) {
    // Ce que la page dit à la coque sans geste de la personne, et donc sans toucher à ce que fait la fenêtre : lu
    // comme la navigation qui porterait la même adresse. Rien d'autre ne se demande ainsi.
    if let Some(quoi) = dit_sans_geste(&url) {
        app.state::<Coque>().noter(json!({ "dit": quoi }));
        naviguer_principale(app, &url);
        return;
    }
    if !meme_origine(app, &url) {
        // En principe déjà parti dans le navigateur (`naviguer_principale`).
        ouvrir_dehors(app, &url);
        return;
    }
    let app = app.clone();
    plus_tard(move || {
        let coque = app.state::<Coque>();
        let label = format!("document-{}", coque.numero.fetch_add(1, Ordering::SeqCst) + 1);
        let (pour_navigation, pour_telechargement) = (app.clone(), app.clone());
        #[cfg(windows)]
        let pour_demandes = app.clone();
        let mut constructeur = WebviewWindowBuilder::new(&app, label, WebviewUrl::External(url));
        if coque.recette {
            constructeur = a_part(&app, constructeur, MAGASIN_RECETTE);
        }
        let document = constructeur
            .title("Pécule")
            .inner_size(900.0, 1000.0)
            .on_navigation(move |u| {
                if meme_origine(&pour_navigation, u) || matches!(u.scheme(), "about" | "blob" | "data") {
                    return true;
                }
                // Un lien dans un document : il part dans le navigateur.
                ouvrir_dehors(&pour_navigation, u);
                false
            })
            .on_download(move |_, evenement| telechargement(&pour_telechargement, evenement))
            .on_permission_request(|_, _| PermissionResponse::Deny)
            .build();
        if let Ok(document) = document {
            // Un document de Pécule ne demande rien d'autre que Pécule.
            #[cfg(windows)]
            sans_demande_refusee(&document, move |u| hors_du_web(u) || meme_origine(&pour_demandes, u));
            dialogues::pour_les_pages(&document);
            let _ = document.set_zoom(*coque.zoom.lock().unwrap());
        }
    });
}

/// La fenêtre de la banque : elle va où la banque l'envoie, et se referme au retour vers Pécule. Son titre dit
/// toujours chez qui l'on est — elle n'a pas de barre d'adresse.
fn ouvrir_banque(app: &AppHandle, url: Url) {
    app.state::<Coque>().noter(json!({ "banque": url.as_str() }));
    if let Some(deja) = fenetre(app, BANQUE) {
        let _ = deja.navigate(url);
        let _ = deja.set_focus();
        return;
    }
    // Sans dossier où ranger à part ce que la banque dépose, sa fenêtre partagerait les témoins de Pécule : elle ne s'ouvre pas.
    if !cfg!(target_os = "macos") && dossier_web(app, MAGASIN_BANQUE.1).is_none() {
        app.state::<Coque>().noter(json!({ "refuse": url.as_str() }));
        return;
    }
    let (pour_navigation, pour_fenetres, pour_titre) = (app.clone(), app.clone(), app.clone());
    let recette = app.state::<Coque>().recette;
    let banque = a_part(app, WebviewWindowBuilder::new(app, BANQUE, WebviewUrl::External(url)), MAGASIN_BANQUE)
        .title(app.state::<Coque>().texte("bank"))
        .inner_size(980.0, 820.0)
        .on_navigation(move |u| {
            let app = pour_navigation.clone();
            // Le seul retour vers Pécule : son adresse de retour, que la fenêtre principale reprend. Toute autre
            // adresse de Pécule est refusée — la banque ne fait rien rejouer par la fenêtre qui a la session.
            if let Some(local) = retour_banque(&app, u) {
                plus_tard(move || rendre_a_pecule(&app, local));
                return false;
            }
            if meme_origine(&app, u) {
                return false;
            }
            // L'adresse de retour ne vaut que pour son chemin : ailleurs sous « https://localhost:<port de Pécule> »,
            // personne ne répond. La fenêtre n'y va pas — sous Windows, elle y perdrait la page de la banque pour une
            // page d'erreur.
            if retour_sans_suite(&app, u) {
                app.state::<Coque>().noter(json!({ "refuse": u.as_str() }));
                return false;
            }
            match u.scheme() {
                // Une banque se joint en https. (La fausse banque de la recette est sur la machine, en http.)
                "https" | "about" | "blob" | "data" => true,
                "http" => recette,
                // Aucun autre schéma : la fenêtre d'une banque ne fait lancer aucune appli.
                _ => {
                    app.state::<Coque>().noter(json!({ "refuse": u.as_str() }));
                    false
                }
            }
        });
    // Une banque qui ouvre une fenêtre de plus : elle continue dans celle-ci.
    let dans_la_meme = move |u: Url| {
        let app = pour_fenetres.clone();
        plus_tard(move || {
            if let Some(banque) = fenetre(&app, BANQUE) {
                let _ = banque.navigate(u);
            }
        });
    };
    #[cfg(not(windows))]
    let banque = banque.on_new_window(move |u, _| {
        dans_la_meme(u);
        NewWindowResponse::Deny
    });
    let banque = banque
        // Ni micro, ni caméra, ni position pour le site d'une banque.
        .on_permission_request(|_, _| PermissionResponse::Deny)
        // Le titre suit la fenêtre dès qu'elle change d'adresse, sans attendre la fin du chargement.
        .on_page_load(move |window, charge| {
            let hote = charge.url().host_str().unwrap_or("").to_string();
            let _ = window.set_title(&format!("{hote} — {}", pour_titre.state::<Coque>().texte("bank")));
        })
        .build();
    if let Ok(banque) = banque {
        #[cfg(windows)]
        {
            sans_fenetre_de_plus(&banque, dans_la_meme);
            // Rien de Pécule ne se demande depuis la fenêtre d'une banque : ni son retour, que reprend la fenêtre
            // qui porte la session, ni une autre de ses adresses — la règle de navigation ci-dessus.
            let pour_demandes = app.clone();
            sans_demande_refusee(&banque, move |u| {
                let chez_pecule = retour_banque(&pour_demandes, u).is_some() || meme_origine(&pour_demandes, u) || retour_sans_suite(&pour_demandes, u);
                hors_du_web(u) || (!chez_pecule && (u.scheme() == "https" || recette))
            });
        }
        dialogues::pour_les_pages(&banque);
    }
}

/// Sous Windows, ce qu'une fenêtre fait d'une demande de nouvelle fenêtre se décide ici, à même WebView2, dans l'appel
/// qui l'annonce : aucune fenêtre ne s'ouvre, et l'adresse demandée est rendue à `a_la_demande`. Par Tauri
/// (`on_new_window`), le refus ne tomberait qu'au tour suivant de la boucle de la fenêtre, la demande laissée en
/// suspens d'ici là : rien ne dit ce que WebView2 fait pendant ce temps d'une fenêtre demandée sans lien avec celle
/// qui l'ouvre (« noopener », « noreferrer »). Refusée dans l'appel, il n'y a rien à attendre.
#[cfg(windows)]
fn sans_fenetre_de_plus<F: Fn(Url) + Send + Sync + 'static>(fenetre: &WebviewWindow, a_la_demande: F) {
    use webview2_com::{take_pwstr, NewWindowRequestedEventHandler};
    use windows::core::PWSTR;

    let a_la_demande = std::sync::Arc::new(a_la_demande);
    let _ = fenetre.with_webview(move |webview| {
        let Ok(vue) = (unsafe { webview.controller().CoreWebView2() }) else { return };
        let ecoute = NewWindowRequestedEventHandler::create(Box::new(move |_, demande| {
            let Some(demande) = demande else { return Ok(()) };
            unsafe { demande.SetHandled(true) }?;
            let mut adresse = PWSTR::null();
            unsafe { demande.Uri(&mut adresse) }?;
            if let Ok(adresse) = Url::parse(&take_pwstr(adresse)) {
                // Hors de cet appel : WebView2 ne veut rien d'ouvert depuis l'intérieur de son événement.
                let rendre = a_la_demande.clone();
                plus_tard(move || rendre(adresse));
            }
            Ok(())
        }));
        let mut jeton = 0i64;
        let _ = unsafe { vue.add_NewWindowRequested(&ecoute, &mut jeton) };
    });
}

/// Sous Windows, refuser une navigation ne retient pas la demande : WebView2 peut l'avoir envoyée au serveur pendant
/// que la coque tranchait — sa documentation le dit (« for performance reasons, GET HTTP requests may happen, while
/// the host is responding »), et la recette l'a relevé le 05/12/2026 : l'adresse d'un lien extérieur suivi dans la
/// fenêtre de Pécule était demandée par la fenêtre elle-même, avec ce qu'elle garde pour cet hôte, avant de partir
/// dans le navigateur ; et le retour d'une banque, que la fenêtre de la banque rend à celle de Pécule, pouvait être
/// demandé deux fois. Ce que la règle d'une fenêtre refuse est donc refusé aussi là où partent ses demandes de
/// page : la coque y répond elle-même, par un refus vide, et rien ne va au réseau. `admise` ne fait que répondre —
/// elle est appelée pour chaque page et chaque cadre que la fenêtre demande, en plus de sa règle de navigation.
#[cfg(windows)]
fn sans_demande_refusee<F: Fn(&Url) -> bool + Send + 'static>(fenetre: &WebviewWindow, admise: F) {
    use webview2_com::Microsoft::Web::WebView2::Win32::COREWEBVIEW2_WEB_RESOURCE_CONTEXT_DOCUMENT;
    use webview2_com::{take_pwstr, WebResourceRequestedEventHandler};
    use windows::core::{HSTRING, PWSTR};

    let _ = fenetre.with_webview(move |webview| {
        let environnement = webview.environment();
        let Ok(vue) = (unsafe { webview.controller().CoreWebView2() }) else { return };
        // Les pages et les cadres seulement : pas ce qu'une page admise charge ensuite (images, scripts, appels).
        if unsafe { vue.AddWebResourceRequestedFilter(&HSTRING::from("*"), COREWEBVIEW2_WEB_RESOURCE_CONTEXT_DOCUMENT) }.is_err() {
            return;
        }
        let ecoute = WebResourceRequestedEventHandler::create(Box::new(move |_, demande| {
            let Some(demande) = demande else { return Ok(()) };
            let mut adresse = PWSTR::null();
            unsafe { demande.Request()?.Uri(&mut adresse) }?;
            // Une adresse illisible n'est admise par aucune règle.
            if !Url::parse(&take_pwstr(adresse)).is_ok_and(|adresse| admise(&adresse)) {
                let refus = unsafe { environnement.CreateWebResourceResponse(None, 403, &HSTRING::from("Forbidden"), &HSTRING::new()) }?;
                unsafe { demande.SetResponse(&refus) }?;
            }
            Ok(())
        }));
        let mut jeton = 0i64;
        let _ = unsafe { vue.add_WebResourceRequested(&ecoute, &mut jeton) };
    });
}

/// Ce qui n'est pas une adresse du Web ne demande rien à un serveur : une page fabriquée sur place (aperçu d'un
/// fichier, cadre vide), ou un schéma que la règle de navigation de la fenêtre traite seule.
#[cfg(windows)]
fn hors_du_web(url: &Url) -> bool {
    !matches!(url.scheme(), "http" | "https")
}

/// La banque a rendu la main : la fenêtre principale reprend à l'adresse du retour, celle de la banque se ferme.
fn rendre_a_pecule(app: &AppHandle, local: Url) {
    app.state::<Coque>().noter(json!({ "retour": local.as_str() }));
    if let Some(principale) = fenetre(app, PRINCIPALE) {
        let _ = principale.navigate(local);
        let _ = principale.show();
        let _ = principale.set_focus();
    }
    if let Some(banque) = fenetre(app, BANQUE) {
        let _ = banque.close();
    }
}

/// Un téléchargement part dans le dossier Téléchargements ; une fois fini, le Finder le montre (la fenêtre n'a pas
/// de barre de téléchargements).
fn telechargement(app: &AppHandle, evenement: DownloadEvent<'_>) -> bool {
    let coque = app.state::<Coque>();
    match evenement {
        DownloadEvent::Requested { url, destination } => {
            // Le nom vient de la page ; le dossier, jamais : Téléchargements (celui de la recette, en recette).
            let dossier = coque.dossier_recette.clone().or_else(|| app.path().download_dir().ok());
            let (Some(dossier), Some(nom)) = (dossier, destination.file_name().map(|n| n.to_os_string())) else { return false };
            *destination = dossier.join(nom);
            coque.telechargements.lock().unwrap().insert(url.to_string(), destination.clone());
            coque.noter(json!({ "telechargement": url.as_str(), "vers": destination }));
        }
        DownloadEvent::Finished { url, success, .. } => {
            let vers = coque.telechargements.lock().unwrap().remove(url.as_str());
            coque.noter(json!({ "telecharge": url.as_str(), "ok": success, "vers": vers }));
            if let (true, Some(fichier), false) = (success, vers, coque.recette) {
                let _ = tauri_plugin_opener::reveal_item_in_dir(fichier);
            }
        }
        _ => {}
    }
    true
}

fn page_chargee(app: &AppHandle, window: &WebviewWindow, url: &Url) {
    let coque = app.state::<Coque>();
    // Le menu suit ce que la fenêtre montre : un Pécule, ou l'écran de démarrage.
    regler_le_menu(app);
    // Ni l'écran de démarrage, ni Pécule : la fenêtre principale n'a rien à faire là (une adresse que la coque n'a
    // pas su lire, par exemple). Elle revient.
    // En ligne, avant d'être reconnu : un serveur peut renvoyer vers son nom définitif (« www. », le https). C'est là
    // que la fenêtre restera — s'il répond comme un Pécule.
    if en_attente_de_reconnaissance(app) && !est_accueil(url) && !meme_origine(app, url) {
        let donnee = coque.origine();
        // Une page qui n'est pas du Web (page vide ou d'erreur que la fenêtre montre quand rien ne répond, selon la
        // version du système) : le serveur n'a pas répondu. On le dit tout de suite, sans attendre le délai.
        if !matches!(url.scheme(), "http" | "https") {
            // Sous Windows, une page vide ne dit rien de tel : c'est ce que la fenêtre annonce d'un chargement qu'un
            // autre a remplacé, ou de ce qu'elle était avant d'avoir rien chargé. Un serveur qui ne répond pas y donne
            // une page d'erreur à son adresse, et c'est la sonde, posée sur elle, qui le dira.
            if cfg!(windows) {
                return;
            }
            let raison = coque.texte("onlineUnreachable").replace("{serveur}", &donnee.as_ref().map(lieu::nom_du_serveur).unwrap_or_default());
            return proposer_le_choix(app, Some(raison));
        }
        match lieu::adresse_admise(&url.origin().ascii_serialization()) {
            Ok(arrivee) if donnee.as_ref().is_some_and(|d| lieu::meme_serveur(d, &arrivee)) => {
                coque.noter(json!({ "renvoi": arrivee.as_str() }));
                *coque.origine.lock().unwrap() = Some(arrivee.clone());
                *coque.lieu.lock().unwrap() = Some(lieu::Lieu::EnLigne(arrivee));
            }
            // Renvoyée vers un autre site : ce n'est pas le Pécule qu'on a donné.
            _ => {
                let raison = coque.texte("onlineNotPecule").replace("{serveur}", &donnee.as_ref().map(lieu::nom_du_serveur).unwrap_or_default());
                return proposer_le_choix(app, Some(raison));
            }
        }
    }
    if !est_accueil(url) && !meme_origine(app, url) && !matches!(url.scheme(), "about" | "blob" | "data") {
        let retour = coque.origine().or_else(|| coque.accueil.lock().unwrap().clone());
        if let Some(retour) = retour {
            let _ = window.navigate(retour);
        }
        return;
    }
    if est_accueil(url) {
        let _ = window.eval(format!("window.afficher && window.afficher({})", coque.statut()));
        if window.label() == PRINCIPALE {
            // Plus aucun Pécule devant : sa pastille ne dit plus rien.
            poser_pastille(app, None);
            coque.accueil.lock().unwrap().get_or_insert_with(|| url.clone());
            // Le serveur où la fenêtre attendait d'aller (`ouvrir_en_ligne`) : l'écran dit qu'on s'y connecte, elle part.
            let depart = coque.depart.lock().unwrap().take();
            // (`depart` peut porter l'écran où la fenêtre se rouvre : c'est son serveur qui se compare.)
            if let Some(vers) = depart.filter(|vers| en_attente_de_reconnaissance(app) && coque.origine().is_some_and(|origine| origine.origin() == vers.origin())) {
                let _ = window.navigate(vers);
            }
        }
    }
    if meme_origine(app, url) && en_attente_de_reconnaissance(app) {
        // La page vient d'un serveur donné à la main : est-ce un Pécule ? Elle le dira par sa route de santé.
        let _ = window.eval(SONDE_EN_LIGNE);
        return;
    }
    if meme_origine(app, url) {
        dire_a_la_page(app, window);
        notifications::relever(app);
    }
}

/// Ce que la fenêtre écrit sur une page de Pécule : la taille de l'affichage, où en sont les notifications et
/// l'ouverture avec la session, et qu'elle sait porter une pastille — puis elle y lit le logo choisi. À chaque page
/// chargée, et à la page déjà là quand son serveur vient d'être reconnu pour un Pécule : c'est la première d'un
/// Pécule en ligne, et la seule tant qu'on n'en demande pas une autre.
fn dire_a_la_page(app: &AppHandle, window: &WebviewWindow) {
    let zoom = *app.state::<Coque>().zoom.lock().unwrap();
    let _ = window.set_zoom(zoom);
    let _ = window.eval(apparence::dire_zoom(zoom));
    // Les notifications de cet ordinateur : où en est leur autorisation.
    notifications::dire_a(app, window);
    // L'ouverture de session : la page apprend si le système y lance déjà l'appli.
    ouverture::dire_a(app, window);
    // L'icône de l'appli sait porter une pastille : la page peut dire ce qu'il y a à traiter.
    if cfg!(target_os = "macos") {
        let _ = window.eval(apparence::DIRE_PASTILLE);
    }
    // Le logo que la page annonce pour l'écran d'accueil est celui que la personne a choisi : c'est celui du Dock.
    let pour_icone = app.clone();
    let _ = window.eval_with_callback("(document.querySelector('link[rel=\"apple-touch-icon\"]') || {}).href || ''", move |lien| {
        // La fenêtre rend la valeur écrite en JSON.
        if let Some(logo) = serde_json::from_str::<String>(&lien).ok().and_then(|adresse| apparence::logo_de_la_page(&adresse)) {
            apparence::poser_icone(&pour_icone, logo);
        }
    });
}

// ---------- Notifications ----------

/// Toutes les minutes, tant que l'appli tourne, elle demande au serveur ce qui attend cet ordinateur.
fn relever_les_notifications(app: &AppHandle) {
    static LANCE: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);
    if LANCE.swap(true, Ordering::SeqCst) {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(60));
        if app.state::<Coque>().quitte.load(Ordering::SeqCst) {
            continue;
        }
        chaque_minute(&app);
    });
}

/// Ce que la coque fait chaque minute tant qu'un Pécule est ouvert, fenêtre fermée comprise : relever les
/// notifications, garder l'écran où la fenêtre est — une extinction ou une mise à jour ne préviennent pas — et, sur
/// Mac, redire à la page qu'elle porte une pastille : c'est à ce rythme que la page relit ce qu'il y a à traiter
/// (ses propres minuteurs sont ralentis par le système dès que la fenêtre n'est plus à l'écran).
pub fn chaque_minute(app: &AppHandle) {
    notifications::relever(app);
    garder_l_ecran(app);
    if cfg!(target_os = "macos") {
        if let Some(page) = fenetre_sur_pecule(app) {
            let _ = page.eval(apparence::DIRE_PASTILLE);
        }
    }
}

// ---------- Taille de l'affichage ----------

/// Toutes les fenêtres de Pécule à la taille choisie (celle de la banque garde la sienne).
fn appliquer_zoom(app: &AppHandle) {
    let zoom = *app.state::<Coque>().zoom.lock().unwrap();
    for (label, f) in app.webview_windows() {
        if label != BANQUE {
            let _ = f.set_zoom(zoom);
            if f.url().is_ok_and(|u| meme_origine(app, &u)) {
                let _ = f.eval(apparence::dire_zoom(zoom));
            }
        }
    }
}

/// Change la taille de l'affichage, et la garde pour la prochaine ouverture.
fn regler_zoom(app: &AppHandle, voulu: f64) {
    let coque = app.state::<Coque>();
    let zoom = (voulu.clamp(apparence::ZOOM_MIN, apparence::ZOOM_MAX) * 100.0).round() / 100.0;
    *coque.zoom.lock().unwrap() = zoom;
    appliquer_zoom(app);
    // (Le dossier se lit d'abord : son verrou n'a pas à couvrir l'écriture du fichier.)
    let dossier = coque.dossier.lock().unwrap().clone();
    if let Some(dossier) = dossier {
        apparence::garder_zoom(&dossier, zoom);
    }
    coque.noter(json!({ "zoom": zoom }));
}

// ---------- Dernier écran, pastille de l'icône ----------

/// Garde l'écran où la fenêtre de Pécule est, pour s'y rouvrir (`lieu::ecran_garde`, rendu dans
/// `evenement_superviseur` et `ouvrir_en_ligne`). La page ne dit rien : c'est l'adresse de la fenêtre qui est lue —
/// elle suit les écrans que l'appli ouvre sans recharger. Lue quand on passe à autre chose (une autre appli, la
/// fenêtre fermée, « Changer de Pécule… », la sortie) et chaque minute : une extinction, une mise à jour ou un
/// installateur ferment l'appli sans prévenir. Rien hors d'une page de Pécule, ni pour une adresse d'où l'on ne
/// repart pas (la connexion) : l'écran d'avant reste.
fn garder_l_ecran(app: &AppHandle) {
    let coque = app.state::<Coque>();
    let Some(chemin) = fenetre_sur_pecule(app).and_then(|f| f.url().ok()).and_then(|ici| lieu::ecran_valable(ici.path())) else { return };
    let (Some(dossier), Some(ou)) = (dossier_des_donnees(app), coque.lieu.lock().unwrap().clone()) else { return };
    let mut dernier = coque.ecran.lock().unwrap();
    let ici = (ou, chemin);
    // Le même écran d'un autre Pécule n'est pas le même : c'est pour celui-ci qu'il se garde.
    if dernier.as_ref() != Some(&ici) && lieu::garder_ecran(&dossier, &ici.0, &ici.1).is_some() {
        coque.noter(json!({ "ecran": ici.1 }));
        *dernier = Some(ici);
    }
}

/// La pastille de l'icône de l'appli : ce que la page a dit du nombre de lignes de « À traiter »
/// (`apparence::pastille`), ou rien. Sur Mac, c'est celle du Dock ; ailleurs, la page ne le dit pas.
fn poser_pastille(app: &AppHandle, pastille: Option<String>) {
    let coque = app.state::<Coque>();
    {
        let mut posee = coque.pastille.lock().unwrap();
        if *posee == pastille {
            return;
        }
        posee.clone_from(&pastille);
    }
    coque.noter(json!({ "pastille": pastille }));
    #[cfg(target_os = "macos")]
    if let Some(principale) = fenetre(app, PRINCIPALE) {
        let _ = principale.set_badge_label(pastille);
    }
}

// ---------- Taille et place de la fenêtre ----------

/// La taille d'une fenêtre, en points : celle qu'elle dit d'elle-même, et qu'on lui redonne telle quelle en
/// l'ouvrant (sur Mac, la page en a 32 de moins en hauteur). En points et pas en pixels : la même fenêtre garde sa
/// taille d'un écran à l'autre, quelle que soit leur échelle.
pub fn taille_de(f: &WebviewWindow) -> Option<(f64, f64)> {
    let (pixels, echelle) = (f.inner_size().ok()?, f.scale_factor().ok()?);
    (echelle.is_finite() && echelle > 0.0).then(|| ((f64::from(pixels.width) / echelle).round(), (f64::from(pixels.height) / echelle).round()))
}

/// Le coin haut gauche d'une fenêtre, dans les unités du bureau du système (`apparence::place_valable`) : des
/// points sur Mac, où tous les écrans partagent un même plan en points ; des pixels sous Windows, où chaque écran a
/// son échelle. C'est ce qu'on redonne tel quel à la fenêtre pour la reposer au même endroit.
pub fn coin_de(f: &WebviewWindow) -> Option<(f64, f64)> {
    let pixels = f.outer_position().ok()?;
    let echelle = if cfg!(windows) { 1.0 } else { f.scale_factor().ok()? };
    (echelle.is_finite() && echelle > 0.0).then(|| ((f64::from(pixels.x) / echelle).round(), (f64::from(pixels.y) / echelle).round()))
}

/// Les écrans branchés, coin et taille de chacun, dans les mêmes unités que `coin_de`. Aucun quand ils dorment :
/// le système n'en rend pas (relevé le 05/12/2026 sur Mac, écrans en veille).
pub fn ecrans(app: &AppHandle) -> Vec<(f64, f64, f64, f64)> {
    let dits = app.available_monitors().unwrap_or_default();
    dits.iter()
        .filter_map(|ecran| {
            let echelle = if cfg!(windows) { 1.0 } else { ecran.scale_factor() };
            let points = |pixels: f64| pixels / echelle;
            (echelle.is_finite() && echelle > 0.0).then(|| (points(f64::from(ecran.position().x)), points(f64::from(ecran.position().y)), points(f64::from(ecran.size().width)), points(f64::from(ecran.size().height))))
        })
        .collect()
}

/// Pose une fenêtre à cette place, dans les unités de `coin_de`.
pub fn poser_a(f: &WebviewWindow, (x, y): (f64, f64)) {
    let _ = if cfg!(windows) { f.set_position(tauri::PhysicalPosition::new(x as i32, y as i32)) } else { f.set_position(tauri::LogicalPosition::new(x, y)) };
}

/// Garde la taille et la place que la fenêtre de Pécule a maintenant, si ce ne sont plus celles de son ouverture
/// ni les dernières gardées : ce sont celles de sa prochaine ouverture (`apparence::ouverture`, `creer_fenetre`).
/// En plein écran, réduite, ou — sous Windows — agrandie, sa taille et sa place sont celles de l'écran, pas un
/// choix : celles d'avant restent.
fn garder_la_fenetre(app: &AppHandle) {
    let coque = app.state::<Coque>();
    let Some(principale) = fenetre(app, PRINCIPALE) else { return };
    let hors_d_elle = principale.is_fullscreen().unwrap_or(true) || principale.is_minimized().unwrap_or(true) || (cfg!(windows) && principale.is_maximized().unwrap_or(true));
    if hors_d_elle {
        return;
    }
    let Some(dossier) = dossier_des_donnees(app) else { return };
    if let Some(taille) = taille_de(&principale).and_then(apparence::taille_valable) {
        let mut posee = coque.taille.lock().unwrap();
        if *posee != Some(taille) && apparence::garder_taille(&dossier, taille).is_some() {
            *posee = Some(taille);
            coque.noter(json!({ "taille": [taille.0, taille.1] }));
        }
    }
    if let Some(place) = coin_de(&principale).and_then(apparence::place_valable) {
        let mut posee = coque.place.lock().unwrap();
        if *posee != Some(place) && apparence::garder_place(&dossier, place).is_some() {
            *posee = Some(place);
            coque.noter(json!({ "place": [place.0, place.1] }));
        }
    }
}

/// La fenêtre de Pécule change de taille ou de place. La tirer par son bord ou par sa barre de titre l'annonce des
/// dizaines de fois par seconde : rien n'est lu ni écrit à chaque fois — un seul fil attend qu'elle ne bouge plus
/// (`apparence::REPOS`), et garde alors ce qu'elle a. C'est donc gardé dès le geste fini, sans attendre que l'appli
/// quitte : une mise à jour, un installateur ou une extinction la ferment sans revenir par ici.
fn fenetre_changee(app: &AppHandle) {
    let deja = app.state::<Coque>().retaille.lock().unwrap().replace(Instant::now()).is_some();
    if deja {
        return;
    }
    let app = app.clone();
    plus_tard(move || {
        let coque = app.state::<Coque>();
        loop {
            let mut dernier = coque.retaille.lock().unwrap();
            let reste = dernier.map_or(Duration::ZERO, |quand| apparence::REPOS.saturating_sub(quand.elapsed()));
            if reste.is_zero() {
                // Un changement qui arrive maintenant lance son propre fil.
                *dernier = None;
                break;
            }
            drop(dernier);
            std::thread::sleep(reste);
        }
        garder_la_fenetre(&app);
    });
}

// ---------- Menu ----------

fn menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let coque = app.state::<Coque>();
    let t = |id: &str| coque.texte(id);
    let element = |id: &str, texte: String, raccourci: Option<&str>| {
        let mut e = MenuItemBuilder::with_id(id, texte);
        if let Some(r) = raccourci {
            e = e.accelerator(r);
        }
        e.build(app)
    };
    let a_propos = AboutMetadata { name: Some("Pécule".into()), version: Some(app.package_info().version.to_string()), website: Some(SITE.into()), ..Default::default() };
    // Hors du Mac, le menu est la barre de la fenêtre, rangée comme Windows range les siennes : pas de menu au nom de
    // l'appli ni de menu « Fenêtre » — « Fichier » porte ce qui ouvre et ce qui quitte, « Aide » la mise à jour et
    // l'« À propos ». Les éléments sont les mêmes, sous les mêmes noms (`action_menu`) ; seuls changent les
    // raccourcis qui ne sont pas ceux de Windows, et le plein écran, que Windows laisse à l'appli.
    if !cfg!(target_os = "macos") {
        let fichier = SubmenuBuilder::new(app, t("file")).item(&element("changer", t("switch"), None)?).separator().item(&element("quitter", t("quit"), Some("CmdOrCtrl+Q"))?).build()?;
        let edition = SubmenuBuilder::new(app, t("edit"))
            .undo_with_text(t("undo"))
            .redo_with_text(t("redo"))
            .separator()
            .cut_with_text(t("cut"))
            .copy_with_text(t("copy"))
            .paste_with_text(t("paste"))
            .select_all_with_text(t("selectAll"))
            .build()?;
        let affichage = SubmenuBuilder::new(app, t("viewPc"))
            .item(&element("recharger", t("reload"), Some("CmdOrCtrl+R"))?)
            .item(&element("precedente", t("back"), Some("Alt+Left"))?)
            .item(&element("suivante", t("forward"), Some("Alt+Right"))?)
            .separator()
            .item(&element("zoom-reel", t("zoomReset"), Some("CmdOrCtrl+0"))?)
            .item(&element("zoom-plus", t("zoomIn"), Some("CmdOrCtrl+="))?)
            .item(&element("zoom-moins", t("zoomOut"), Some("CmdOrCtrl+-"))?)
            .separator()
            .item(&element("plein-ecran", t("fullscreen"), Some("F11"))?)
            .build()?;
        let aide = SubmenuBuilder::new(app, t("help"))
            .item(&element("manuel", t("manual"), None)?)
            .item(&element("oubli", t("forgot"), None)?)
            .separator()
            .item(&element("donnees", t("dataFolder"), None)?)
            .item(&element("journaux", t("logs"), None)?)
            .separator()
            .item(&element("site", t("site"), None)?)
            .item(&element("maj", t("update"), None)?)
            .separator()
            .about_with_text(t("about"), Some(a_propos))
            .build()?;
        return MenuBuilder::new(app).items(&[&fichier, &edition, &affichage, &aide]).build();
    }
    // Sur Mac, la barre des menus du système, rangée comme macOS range les siennes : le menu de l'appli (ses
    // réglages, « ⌘, »), « Fichier » (ce qui crée, la lecture des banques, l'impression, et la fenêtre qu'on ferme),
    // « Édition », « Présentation » (ce qui change l'allure de l'écran), « Aller » (les écrans de Pécule, dans
    // l'ordre et par familles de son menu — `ecrans.json`), « Fenêtre » et « Aide », que macOS complète de
    // lui-même : la liste des fenêtres, la recherche dans les menus. Un raccourci écrit ici est celui de l'écran
    // (src/client/components/Shortcuts.tsx) quand elle en a un : la page le reçoit d'abord, le menu n'en fait que
    // l'annonce ; les autres (« ⌘N », « ⌘P », « ⌘1 »…) sont au menu seul.
    let appli = SubmenuBuilder::new(app, "Pécule")
        .about_with_text(t("about"), Some(a_propos))
        .item(&element("maj", t("update"), None)?)
        .separator()
        .item(&element("reglages", t("settings"), Some("CmdOrCtrl+,"))?)
        .item(&element("changer", t("switch"), None)?)
        .separator()
        .services_with_text(t("services"))
        .separator()
        .hide_with_text(t("hide"))
        .hide_others_with_text(t("hideOthers"))
        .show_all_with_text(t("showAll"))
        .separator()
        // « Quitter » est un élément de la coque, pas celui du système : c'est lui qui arrête la base proprement.
        .item(&element("quitter", t("quit"), Some("CmdOrCtrl+Q"))?)
        .build()?;
    let fichier = SubmenuBuilder::new(app, t("file"))
        .item(&element("operation", t("newOperation"), Some("CmdOrCtrl+N"))?)
        .item(&element("conversation", t("newConversation"), Some("CmdOrCtrl+Shift+N"))?)
        .item(&element("depot", t("deposit"), Some("CmdOrCtrl+O"))?)
        .separator()
        .item(&element("synchroniser", t("sync"), None)?)
        .separator()
        .item(&element("imprimer", t("print"), Some("CmdOrCtrl+P"))?)
        .separator()
        // « Fermer la fenêtre » est là où macOS la range : la fenêtre se cache, le Dock la ramène.
        .close_window_with_text(t("close"))
        .build()?;
    let edition = SubmenuBuilder::new(app, t("edit"))
        .undo_with_text(t("undo"))
        .redo_with_text(t("redo"))
        .separator()
        .cut_with_text(t("cut"))
        .copy_with_text(t("copy"))
        .paste_with_text(t("paste"))
        .select_all_with_text(t("selectAll"))
        .separator()
        .item(&element("recherche", t("find"), Some("CmdOrCtrl+K"))?)
        .build()?;
    let presentation = SubmenuBuilder::new(app, t("view"))
        .item(&element("recharger", t("reload"), Some("CmdOrCtrl+R"))?)
        .separator()
        .item(&element("zoom-reel", t("zoomReset"), Some("CmdOrCtrl+0"))?)
        .item(&element("zoom-plus", t("zoomIn"), Some("CmdOrCtrl+="))?)
        .item(&element("zoom-moins", t("zoomOut"), Some("CmdOrCtrl+-"))?)
        .separator()
        .item(&element("assistant", t("assistant"), Some("CmdOrCtrl+J"))?)
        .item(&element("assistant-plein", t("assistantFull"), Some("CmdOrCtrl+Shift+J"))?)
        // Sans raccourci annoncé : la page écoute « ⌘\ », que macOS récrirait « ⌘` » pour un clavier français — le
        // raccourci par lequel il passe d'une fenêtre de l'appli à l'autre.
        .item(&element("replier", t("rail"), None)?)
        .item(&element("montants", t("discreet"), None)?)
        .separator()
        .fullscreen_with_text(t("fullscreen"))
        .build()?;
    let mut aller = SubmenuBuilder::new(app, t("go")).item(&element("precedente", t("back"), Some("CmdOrCtrl+["))?).item(&element("suivante", t("forward"), Some("CmdOrCtrl+]"))?);
    let mut famille = String::new();
    for ecran in menus::ecrans() {
        // Un filet entre deux familles, comme les titres du menu de l'appli.
        if ecran.famille != famille {
            aller = aller.separator();
            famille.clone_from(&ecran.famille);
        }
        let raccourci = ecran.touche.as_ref().map(|chiffre| format!("CmdOrCtrl+{chiffre}"));
        aller = aller.item(&element(&menus::element_d_ecran(&ecran.vers), t(&ecran.texte), raccourci.as_deref())?);
    }
    let aller = aller.build()?;
    // Sous ces deux noms, macOS reconnaît ses menus « Fenêtre » et « Aide » : il y range les fenêtres ouvertes, et
    // y pose le champ qui cherche dans tous les menus.
    let fenetres = SubmenuBuilder::with_id(app, WINDOW_SUBMENU_ID, t("window"))
        .minimize_with_text(t("minimize"))
        .maximize_with_text(t("zoomWindow"))
        .separator()
        .bring_all_to_front_with_text(t("front"))
        .build()?;
    let aide = SubmenuBuilder::with_id(app, HELP_SUBMENU_ID, t("help"))
        .item(&element("manuel", t("manual"), None)?)
        .item(&element("raccourcis", t("shortcuts"), None)?)
        .separator()
        .item(&element("oubli", t("forgot"), None)?)
        .separator()
        .item(&element("donnees", t("dataFolder"), None)?)
        .item(&element("journaux", t("logs"), None)?)
        .separator()
        .item(&element("site", t("site"), None)?)
        .build()?;
    MenuBuilder::new(app).items(&[&appli, &fichier, &edition, &presentation, &aller, &fenetres, &aide]).build()
}

/// Le menu suit ce que la fenêtre montre : devant un Pécule, ses écrans et ses gestes ; sur l'écran de démarrage
/// ou celui du lieu, ils sont grisés — comme l'écran que le foyer a retiré, ou le geste qu'il n'a pas
/// (`menus::offert`). Le menu du Dock suit la même règle. Sur Mac seulement : la barre de menus de la fenêtre de
/// Windows ne porte pas ces éléments.
fn regler_le_menu(app: &AppHandle) {
    if !cfg!(target_os = "macos") {
        return;
    }
    let Some(barre) = app.menu() else { return };
    let coque = app.state::<Coque>();
    let sur_pecule = fenetre_sur_pecule(app).is_some();
    // Ce qu'une page a dit d'un autre Pécule ne vaut pas pour celui-ci : tant que la sienne n'a rien dit, aucun
    // écran n'est retiré, et aucun geste qu'elle doit nommer n'est offert.
    let ecrans = menus::ecrans();
    let retires = {
        let (ou, retires) = &*coque.sans.lock().unwrap();
        if *ou == coque.origine() { retires.clone() } else { menus::retires("", "", &ecrans) }
    };
    for menu in barre.items().unwrap_or_default() {
        let MenuItemKind::Submenu(menu) = menu else { continue };
        for element in menu.items().unwrap_or_default() {
            let MenuItemKind::MenuItem(element) = element else { continue };
            if let Some(offert) = menus::offert(element.id().as_ref(), sur_pecule, &retires, &ecrans) {
                let _ = element.set_enabled(offert);
            }
        }
    }
    dock::regler(|id| menus::offert(id, sur_pecule, &retires, &ecrans));
}

/// Ce que la page dit du foyer (`shellNote("menu")`) — les écrans qu'il a retirés (`sans`), les gestes qu'elle sait
/// faire chez lui (`avec`) : seuls comptent ceux que le menu connaît, et ils ne valent que pour le Pécule ouvert.
fn ecrans_retires(app: &AppHandle, sans: &str, avec: &str) {
    let coque = app.state::<Coque>();
    let dit = (coque.origine(), menus::retires(sans, avec, &menus::ecrans()));
    let change = {
        let mut garde = coque.sans.lock().unwrap();
        let change = *garde != dit;
        if change {
            coque.noter(json!({ "menu-sans": dit.1 }));
            *garde = dit;
        }
        change
    };
    if change {
        let pour_fil = app.clone();
        let _ = app.run_on_main_thread(move || regler_le_menu(&pour_fil));
    }
    // La page vient de dire ce qu'elle sait faire : c'est le moment de lui remettre un dépôt qui l'attendait.
    depot::la_page_ecoute(app);
}

/// La page du Pécule ouvert a-t-elle dit savoir faire ce geste (`QUE_LA_PAGE_NOMME`) ? Ce que la fenêtre montre se
/// demande d'abord, aucun verrou tenu : hors du fil principal, la question lui est posée et attend sa réponse — qu'il
/// ne donnerait jamais s'il attendait lui-même ce verrou pour régler le menu (`regler_le_menu` ; la 1.110.0 se
/// figeait ainsi, lancée par un fichier lâché sur son icône).
pub(crate) fn la_page_sait(app: &AppHandle, geste: &str) -> bool {
    if fenetre_sur_pecule(app).is_none() {
        return false;
    }
    let coque = app.state::<Coque>();
    let origine = coque.origine();
    let (ou, retires) = &*coque.sans.lock().unwrap();
    *ou == origine && !retires.iter().any(|retire| retire == geste)
}

/// La fenêtre principale revient devant.
pub(crate) fn montrer_la_principale(app: &AppHandle) {
    if let Some(principale) = fenetre(app, PRINCIPALE) {
        let _ = principale.unminimize();
        let _ = principale.show();
        let _ = principale.set_focus();
    }
}

/// Dit à la page de Pécule ce que le menu lui demande (`menus::script`) : ouvrir un écran sans recharger la page,
/// la recherche, l'assistant… La fenêtre revient devant. Hors d'une page de Pécule, seul un écran peut encore
/// s'ouvrir : par son adresse.
pub(crate) fn demander_a_la_page(app: &AppHandle, demande: &str) {
    let Some(principale) = fenetre_sur_pecule(app) else {
        if let Some(vers) = demande.strip_prefix("aller:") {
            aller(app, vers);
        }
        return;
    };
    let _ = principale.unminimize();
    let _ = principale.show();
    let _ = principale.set_focus();
    let _ = principale.eval(menus::script(demande));
}

/// La fenêtre que la personne regarde (celle de Pécule, à défaut).
fn fenetre_active(app: &AppHandle) -> Option<WebviewWindow> {
    app.webview_windows().into_values().find(|w| w.is_focused().unwrap_or(false)).or_else(|| fenetre(app, PRINCIPALE))
}

/// Ramène la fenêtre principale sur un écran de Pécule.
fn aller(app: &AppHandle, chemin: &str) {
    let Some(origine) = app.state::<Coque>().origine() else { return };
    if let (Some(principale), Ok(url)) = (fenetre(app, PRINCIPALE), origine.join(chemin)) {
        let _ = principale.navigate(url);
        let _ = principale.show();
        let _ = principale.set_focus();
    }
}

/// « Mot de passe oublié… » : le superviseur donne un lien d'inscription, où le membre choisit un nouveau mot de
/// passe. Plusieurs membres : un menu demande lequel.
fn mot_de_passe_oublie(app: &AppHandle, membre: Option<String>) {
    let app = app.clone();
    plus_tard(move || {
        let coque = app.state::<Coque>();
        let Some(reponse) = demander(&app, json!({ "commande": "lien", "membre": membre })) else {
            // Pécule démarre encore, ou ne répond pas : on le dit, plutôt que de ne rien faire.
            coque.noter(json!({ "oubli": "sans réponse" }));
            dialogues::demander_depuis(&app, "Pécule".to_string(), coque.texte("busy"), "OK".to_string(), None);
            return;
        };
        if let Some(erreur) = reponse["erreur"].as_str() {
            coque.noter(json!({ "oubli": "erreur", "detail": erreur }));
            dialogues::demander_depuis(&app, "Pécule".to_string(), erreur.to_string(), "OK".to_string(), None);
            return;
        }
        if let Some(lien) = reponse["lien"].as_str().and_then(|l| Url::parse(l).ok()) {
            if let Some(principale) = fenetre(&app, PRINCIPALE) {
                let _ = principale.navigate(lien);
                let _ = principale.show();
                let _ = principale.set_focus();
            }
            return;
        }
        let Some(membres) = reponse["membres"].as_array().cloned() else { return };
        let pour_menu = app.clone();
        let _ = app.run_on_main_thread(move || {
            let app = pour_menu;
            let titre = app.state::<Coque>().texte("whichMember");
            let Ok(entete) = MenuItemBuilder::with_id("membre-titre", titre).enabled(false).build(&app) else { return };
            let mut choix = MenuBuilder::new(&app).item(&entete).separator();
            for nom in membres.iter().filter_map(|m| m.as_str()) {
                if let Ok(e) = MenuItemBuilder::with_id(format!("membre:{nom}"), nom).build(&app) {
                    choix = choix.item(&e);
                }
            }
            if let (Ok(choix), Some(principale)) = (choix.build(), fenetre(&app, PRINCIPALE)) {
                let _ = principale.popup_menu(&choix);
            }
        });
    });
}

pub fn action_menu(app: &AppHandle, id: &str) {
    let coque = app.state::<Coque>();
    coque.noter(json!({ "menu": id }));
    // Un élément du menu du Dock fait le geste de son jumeau de la barre des menus.
    let id = id.strip_prefix(menus::DU_DOCK).unwrap_or(id);
    // Ce que la page sait faire — ouvrir un écran, la recherche, l'assistant : la coque le lui demande.
    if let Some(demande) = menus::demande(id) {
        return demander_a_la_page(app, &demande);
    }
    let zoomer = |plus_grand: Option<bool>| {
        let voulu = plus_grand.map_or(1.0, |sens| apparence::palier_voisin(*coque.zoom.lock().unwrap(), sens));
        regler_zoom(app, voulu);
    };
    match id {
        "quitter" => quitter(app),
        "maj" => mise_a_jour(app, false),
        "imprimer" => impression::imprimer(app),
        "recharger" => {
            if let Some(w) = fenetre_active(app) {
                let _ = w.eval("window.location.reload()");
            }
        }
        "precedente" | "suivante" => {
            if let Some(w) = fenetre_active(app) {
                let _ = w.eval(if id == "precedente" { "window.history.back()" } else { "window.history.forward()" });
            }
        }
        "zoom-reel" => zoomer(None),
        "zoom-plus" => zoomer(Some(true)),
        "zoom-moins" => zoomer(Some(false)),
        // Sur Mac, le plein écran est un élément du système ; ailleurs, c'est la coque qui le met et le retire.
        "plein-ecran" => {
            if let Some(w) = fenetre_active(app) {
                let _ = w.set_fullscreen(!w.is_fullscreen().unwrap_or(false));
            }
        }
        "oubli" if matches!(&*coque.lieu.lock().unwrap(), Some(lieu::Lieu::EnLigne(_))) => {
            // En ligne, la coque n'a pas la main sur le serveur : c'est son administrateur qui redonne un accès.
            annoncer(app, "oubli-en-ligne", coque.texte("forgotOnline"));
        }
        "oubli" => mot_de_passe_oublie(app, None),
        "changer" => changer_de_pecule(app),
        "donnees" => ouvrir_dossier(app, None),
        "journaux" => ouvrir_dossier(app, Some("journaux")),
        "site" => {
            if let Ok(site) = Url::parse(SITE) {
                ouvrir_dehors(app, &site);
            }
        }
        _ => {
            if let Some(nom) = id.strip_prefix("membre:") {
                mot_de_passe_oublie(app, Some(nom.to_string()));
            }
        }
    }
}

// ---------- Mise à jour ----------

/// Dit quelque chose dans une fenêtre du système (en recette : c'est noté, personne n'est là pour la fermer).
fn annoncer(app: &AppHandle, quoi: &str, texte: String) {
    app.state::<Coque>().noter(json!({ "maj": quoi, "texte": texte }));
    dialogues::demander_depuis(app, "Pécule".to_string(), texte, "OK".to_string(), None);
}

/// « Rechercher une mise à jour… » : l'appli demande à la page des versions s'il y en a une plus récente. Si oui, et
/// si la personne le veut, elle arrête Pécule proprement, télécharge l'appli, vérifie sa signature (la clé publique
/// est dans la coque), la met à la place de celle-ci et se rouvre. Rien ne s'installe sans ce « oui » — donné ici,
/// ou déjà donné à l'écran (`accord_donne` : le bouton « Mettre à jour » des réglages, sous la version et ses notes).
fn mise_a_jour(app: &AppHandle, accord_donne: bool) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let coque = app.state::<Coque>();
        let trouve = match app.updater() {
            Ok(m) => m.check().await,
            Err(e) => Err(e),
        };
        let nouvelle = match trouve {
            Ok(Some(n)) => n,
            Ok(None) => return annoncer(&app, "a-jour", format!("{} ({})", coque.texte("upToDate"), app.package_info().version)),
            Err(e) => {
                coque.noter(json!({ "maj": "erreur", "detail": e.to_string() }));
                return annoncer(&app, "injoignable", coque.texte("updateUnreachable"));
            }
        };
        // Une version trop ancienne ne passe pas d'un coup à la dernière : celle-ci dit depuis laquelle on y vient.
        let palier = nouvelle.raw_json.get("depuis").and_then(|d| d.as_str()).and_then(|d| semver::Version::parse(d).ok());
        if let (Some(palier), Ok(ici)) = (palier, semver::Version::parse(&nouvelle.current_version)) {
            if ici < palier {
                return annoncer(&app, "palier", coque.texte("updateStep").replace("{version}", &nouvelle.version).replace("{palier}", &palier.to_string()));
            }
        }
        let annonce = coque.texte("updateAvailable").replace("{version}", &nouvelle.version);
        coque.noter(json!({ "maj": "disponible", "version": nouvelle.version }));
        // En recette, personne n'a demandé de remplacer l'appli qu'on essaie : ce qui est trouvé est noté, rien n'est
        // téléchargé ni installé. Seul l'essai de la mise à jour elle-même (bureau/essais/maj.mjs) le demande, par
        // PECULE_RECETTE_MAJ=installer — et il fait chercher l'appli sur la machine, pas sur la page des versions.
        if coque.recette && std::env::var("PECULE_RECETTE_MAJ").as_deref() != Ok("installer") {
            coque.noter(json!({ "maj": "non-installee", "version": nouvelle.version }));
            return;
        }
        let accepte = accord_donne || dialogues::demander_depuis(&app, annonce, coque.texte("updateAsk"), coque.texte("updateInstall"), Some(coque.texte("updateLater")));
        if !accepte {
            return;
        }
        // L'appli nouvelle se rouvrira sur l'écran d'où l'on part.
        garder_l_ecran(&app);
        // La base s'arrête avant que l'appli ne soit remplacée : la nouvelle la retrouvera fermée proprement.
        arreter_superviseur(&app);
        dire(&app, &coque.texte("updating"), None, false);
        montrer_demarrage(&app);
        match nouvelle.download_and_install(|_, _| {}, || {}).await {
            Ok(()) => {
                coque.noter(json!({ "maj": "installee", "version": nouvelle.version }));
                app.restart();
            }
            Err(e) => {
                coque.noter(json!({ "maj": "echec", "detail": e.to_string() }));
                // L'appli en place n'a pas été touchée : elle reprend.
                lancer_superviseur(&app);
                annoncer(&app, "echec", coque.texte("updateFailed"));
            }
        }
    });
}

/// Quitter : les fenêtres disparaissent tout de suite, la base est arrêtée proprement, puis l'appli s'en va.
pub fn quitter(app: &AppHandle) {
    // Une taille ou une place données à l'instant, que leur fil n'a pas encore gardées — et l'écran d'où l'on part.
    garder_la_fenetre(app);
    garder_l_ecran(app);
    for w in app.webview_windows().into_values() {
        let _ = w.hide();
    }
    // L'appli s'en va : plus rien n'est relevé ni relancé d'ici là.
    app.state::<Coque>().quitte.store(true, Ordering::SeqCst);
    let app = app.clone();
    plus_tard(move || {
        arreter_superviseur(&app);
        app.exit(0);
    });
}

// ---------- Lancement ----------

/// L'écran dont dépend la taille de la fenêtre à son ouverture, en points (`apparence::ouverture`). Sans taille
/// gardée, l'écran principal : elle prend la largeur qu'il permet. Avec une taille gardée, l'écran qui la borne —
/// sous Windows, le principal encore : c'est là que la fenêtre s'ouvre, et rien ne l'y ramènerait. Sur Mac, aucun :
/// la fenêtre s'ouvre sur l'écran où l'on travaille, qui n'est pas toujours le principal, et macOS ramène de
/// lui-même à cet écran une fenêtre qui n'y tient pas. La borner au principal rendait rétrécie, sur un grand écran,
/// la fenêtre qu'on y avait agrandie — un portable branché à son écran de bureau (relevé le 05/12/2026).
fn ecran_d_ouverture(app: &AppHandle, gardee: bool) -> Option<(f64, f64)> {
    if gardee && !cfg!(windows) {
        return None;
    }
    app.primary_monitor().ok().flatten().map(|m| (f64::from(m.size().width) / m.scale_factor(), f64::from(m.size().height) / m.scale_factor()))
}

fn creer_fenetre(app: &AppHandle) -> tauri::Result<()> {
    let (a, b, c, d, e) = (app.clone(), app.clone(), app.clone(), app.clone(), app.clone());
    let mut constructeur = WebviewWindowBuilder::new(app, PRINCIPALE, WebviewUrl::App("index.html".into()));
    // En recette, la fenêtre garde ses témoins et ses réglages à part : ceux de la vraie appli ne sont ni lus ni touchés.
    if app.state::<Coque>().recette {
        constructeur = a_part(app, constructeur, MAGASIN_RECETTE);
    }
    // La fenêtre s'annonce : un Pécule en ligne n'a pas d'autre moyen de savoir qu'il est dans l'appli (`isShellAgent`,
    // src/lib/desktop.ts). Le début est celui de toute fenêtre du système (`apparence::annonce`).
    let moteur = if cfg!(target_os = "windows") { tauri::webview_version().ok() } else { None };
    let annonce = apparence::annonce(cfg!(target_os = "windows"), moteur.as_deref(), AGENT, &app.package_info().version.to_string());
    // La fenêtre s'ouvre à la taille qu'on lui a donnée la dernière fois, ramenée à l'écran, sinon à la largeur qu'il
    // permet (`apparence::ouverture`). Le dossier des données est connu avant que rien ne soit lancé.
    let gardee = dossier_des_donnees(app).and_then(|d| apparence::taille_gardee(&d));
    let (largeur, hauteur) = apparence::ouverture(ecran_d_ouverture(app, gardee.is_some()), gardee);
    // Elle retrouve aussi la place qu'on lui a donnée, si un écran branché la montre encore (`apparence::en_vue`) —
    // sinon le système la pose, et la place gardée attend que son écran revienne. Sur Mac, la fenêtre naît à cette
    // place : sur le bon écran d'emblée, sans saut. Sous Windows, elle y est posée une fois créée, quand sa largeur
    // se lit en pixels.
    let place = dossier_des_donnees(app).and_then(|d| apparence::place_gardee(&d));
    #[cfg(not(windows))]
    let place = place.filter(|ou| apparence::en_vue(*ou, largeur, &ecrans(app)));
    #[cfg(not(windows))]
    if let Some((x, y)) = place {
        constructeur = constructeur.position(x, y);
    }
    // Un fichier glissé sur la fenêtre est à la page, comme dans un navigateur : la bibliothèque, laissée faire, le
    // retient pour l'appli et la page n'en voit rien — ni la zone de dépôt du Coffre, ni l'assistant.
    let constructeur = constructeur
        .disable_drag_drop_handler()
        .user_agent(&annonce)
        .title("Pécule")
        .inner_size(largeur, hauteur)
        .min_inner_size(apparence::LARGEUR_MIN, apparence::HAUTEUR_MIN)
        .on_navigation(move |url| naviguer_principale(&a, url));
    // Une page qui demande une nouvelle fenêtre n'en obtient pas : la coque décide où va l'adresse. Sous Windows, la
    // demande se lit à même la fenêtre, une fois créée (`sans_fenetre_de_plus`).
    #[cfg(not(windows))]
    let constructeur = constructeur.on_new_window(move |url, _| {
        nouvelle_fenetre(&b, url);
        NewWindowResponse::Deny
    });
    let principale = constructeur
        .on_download(move |_, evenement| telechargement(&c, evenement))
        // Le micro, pour le mode vocal de Pécule, et pour lui seul : ni caméra, ni position, ni rien pour une autre page.
        .on_permission_request(move |webview, quoi| {
            // Un serveur donné à la main n'a rien tant qu'il n'a pas répondu comme un Pécule.
            let chez_nous = webview.url().is_ok_and(|u| meme_origine(&e, &u)) && !en_attente_de_reconnaissance(&e);
            if chez_nous && matches!(quoi, PermissionKind::Microphone) {
                PermissionResponse::Allow
            } else {
                PermissionResponse::Deny
            }
        })
        .on_page_load(move |window, charge| {
            let coque = d.state::<Coque>();
            match charge.event() {
                PageLoadEvent::Started => {
                    coque.commencee.store(true, Ordering::SeqCst);
                    depot::la_page_part();
                }
                PageLoadEvent::Finished => {
                    // Sous Windows, « fini » est dit de toute navigation, même de celle que la coque vient de refuser —
                    // et c'est par une navigation refusée (« pecule-action://… ») que la page lui parle : y voir une
                    // page chargée ferait redemander ce qu'elle vient de rendre, sans fin (la relève des
                    // notifications). Seule une page qui a commencé à s'afficher finit de se charger.
                    let commencee = coque.commencee.swap(false, Ordering::SeqCst);
                    if commencee || !cfg!(windows) {
                        page_chargee(&d, &window, charge.url());
                    }
                }
            }
        })
        .build()?;
    #[cfg(windows)]
    {
        sans_fenetre_de_plus(&principale, move |url| nouvelle_fenetre(&b, url));
        // La fenêtre de Pécule ne demande que son écran de démarrage et Pécule (`naviguer_principale`).
        let pour_demandes = app.clone();
        sans_demande_refusee(&principale, move |url| hors_du_web(url) || est_accueil(url) || meme_origine(&pour_demandes, url));
    }
    dialogues::pour_les_pages(&principale);
    depot::pour_les_pages(&principale);
    if app.state::<Coque>().recette {
        recette::fenetres_sans_geste(&principale);
    }
    // Sous Windows, la barre de menus se pose une fois la fenêtre créée, et prend sa hauteur dans celle qu'on vient de
    // demander : rouverte à la taille gardée, la fenêtre avait vingt points de moins (relevé le 05/12/2026 sur la
    // machine de GitHub). La taille gardée lui est redonnée, menus posés. Sur Mac, une fenêtre plus petite que
    // demandé l'est parce que l'écran n'a pas la place : on n'y revient pas.
    // Sous Windows, la place gardée se contrôle et se redonne ici : la largeur de la fenêtre se lit maintenant, dans
    // les pixels de son bureau.
    #[cfg(windows)]
    if let Some(ou) = place.filter(|ou| principale.outer_size().is_ok_and(|dehors| apparence::en_vue(*ou, f64::from(dehors.width), &ecrans(app)))) {
        poser_a(&principale, ou);
    }
    if cfg!(windows) && gardee.is_some() && taille_de(&principale) != Some((largeur, hauteur)) {
        let _ = principale.set_size(tauri::LogicalSize::new(largeur, hauteur));
    }
    // La taille et la place qu'elle a en s'ouvrant — celles demandées, ou ce que l'écran en laisse — : seules d'autres
    // seront gardées.
    *app.state::<Coque>().taille.lock().unwrap() = taille_de(&principale);
    *app.state::<Coque>().place.lock().unwrap() = coin_de(&principale);
    // L'adresse de l'écran de démarrage, pour y revenir (« Changer de Pécule… », un serveur qui ne répond plus). Sous
    // Windows, la fenêtre ne la dit pas encore à sa création — elle est sur une page vide tant que rien n'est
    // chargé — : c'est son premier chargement qui la donne (`page_chargee`).
    *app.state::<Coque>().accueil.lock().unwrap() = principale.url().ok().filter(est_accueil);
    Ok(())
}

fn main() {
    // Sous Windows, une seule appli par dossier de données (`instance.rs`) : un second lancement — un double clic de
    // trop, ou le navigateur qui rend la main par « pecule://… » — remet ce qu'il porte à la fenêtre déjà ouverte et
    // s'arrête ici, avant d'avoir rien ouvert.
    // « --quitter » : l'installateur, avant de remplacer ou de retirer les fichiers de l'appli, lui demande de se
    // fermer et attend qu'elle l'ait fait. Ce lancement-là n'ouvre jamais rien.
    #[cfg(windows)]
    if std::env::args().any(|a| a == "--quitter") {
        let fermee = option("--donnees").map(PathBuf::from).or_else(lieu::dossier_par_defaut).is_none_or(|dossier| instance::faire_quitter(&dossier));
        std::process::exit(if fermee { 0 } else { 1 });
    }
    #[cfg(windows)]
    let garde = match option("--donnees").map(PathBuf::from).or_else(lieu::dossier_par_defaut) {
        Some(dossier) => match instance::prendre(&dossier, instance::adresse_portee(std::env::args().skip(1))) {
            instance::Prise::Seconde => return,
            instance::Prise::Premiere(garde) => garde,
        },
        None => None,
    };

    let (langue, textes) = charger_textes();
    let recette = option("--recette");
    let pour_recette = recette.clone();

    // Sur Mac, pas d'« instance unique » : macOS ramène de lui-même l'appli déjà ouverte et lui remet les adresses à
    // son schéma, et un second lancement à la main trouve le superviseur du premier (« déjà en marche ») et se
    // branche sur lui, sans rien lancer. Et nulle part par un socket du dossier temporaire, que tout compte de la
    // machine peut prendre : sous Windows, elle tient au dossier des données, fermé aux autres comptes.
    let constructeur = tauri::Builder::default();
    let application = constructeur
        .plugin(tauri_plugin_updater::Builder::new().build())
        .on_menu_event(|app, evenement| action_menu(app, evenement.id().as_ref()))
        .on_window_event(|window, evenement| {
            // Fermer la fenêtre de Pécule ne quitte pas : elle se cache, et le Dock la ramène. La base tourne toujours.
            // Hors du Mac, rien ne ramènerait une fenêtre cachée : la fermer quitte l'appli, qui arrête tout proprement.
            if let (PRINCIPALE, WindowEvent::CloseRequested { api, .. }) = (window.label(), evenement) {
                api.prevent_close();
                garder_l_ecran(window.app_handle());
                if cfg!(target_os = "macos") {
                    let _ = window.hide();
                } else {
                    quitter(window.app_handle());
                }
            }
            // La fenêtre de Pécule change de taille ou de place : celles qu'on lui donne sont gardées pour sa prochaine
            // ouverture.
            if let (PRINCIPALE, WindowEvent::Resized(_) | WindowEvent::Moved(_)) = (window.label(), evenement) {
                fenetre_changee(window.app_handle());
            }
            // La fenêtre revient au premier plan — peut-être des réglages du Mac : la page réapprend où en sont les
            // notifications de cet ordinateur.
            if let (PRINCIPALE, WindowEvent::Focused(true)) = (window.label(), evenement) {
                let app = window.app_handle();
                if let Some(principale) = fenetre_sur_pecule(app) {
                    notifications::dire_a(app, &principale);
                    ouverture::dire_a(app, &principale);
                }
            }
            // On passe à autre chose : l'écran où l'on était est gardé pour la prochaine ouverture.
            if let (PRINCIPALE, WindowEvent::Focused(false)) = (window.label(), evenement) {
                garder_l_ecran(window.app_handle());
            }
        })
        .setup(move |app| {
            // Les ressources de l'appli. Tauri refuse de les situer quand le chemin de l'appli passe par un lien
            // (un dossier temporaire, un disque monté ailleurs) : on les prend alors à côté du binaire, chemin résolu.
            let ressources = app
                .path()
                .resource_dir()
                .ok()
                .or_else(|| std::env::current_exe().ok()?.canonicalize().ok()?.parent()?.parent().map(|contenu| contenu.join("Resources")))
                .unwrap_or_default();
            // Sous Windows, Tauri rend ce dossier sous sa forme longue (« \\?\C:\… ») : le superviseur, puis MySQL, la
            // recevaient telle quelle, et Windows la rendait pour le chemin du programme de la base (relevé le
            // 05/12/2026 sur l'appli installée). Ils reçoivent le chemin courant, celui qu'on lit dans un journal et
            // qu'un message d'erreur peut montrer — quand il dit la même chose, ce que `dunce` vérifie.
            let ressources = dunce::simplified(&ressources).to_path_buf();
            let chemin = |variable: &str, defaut: PathBuf| std::env::var_os(variable).map(PathBuf::from).unwrap_or(defaut);
            app.manage(Coque {
                textes,
                langue,
                // Node pour Windows est à la racine de son dossier, pas dans « bin ».
                node: chemin("PECULE_COQUE_NODE", if cfg!(windows) { ressources.join("node").join("node.exe") } else { ressources.join("node").join("bin").join("node") }),
                mysql: chemin("PECULE_COQUE_MYSQL", ressources.join("mysql")),
                pecule: chemin("PECULE_COQUE_PECULE", ressources.join("appli")),
                donnees: option("--donnees").map(PathBuf::from),
                recette: pour_recette.is_some(),
                dossier_recette: pour_recette.as_ref().and_then(|s| PathBuf::from(s).parent().map(PathBuf::from)),
                superviseur: Mutex::new(None),
                origine: Mutex::new(None),
                dossier: Mutex::new(None),
                accueil: Mutex::new(None),
                statut: Mutex::new(json!({})),
                depart: Mutex::new(None),
                commencee: AtomicBool::new(false),
                attentes: Mutex::new(HashMap::new()),
                numero: AtomicU64::new(0),
                zoom: Mutex::new(1.0),
                taille: Mutex::new(None),
                place: Mutex::new(None),
                retaille: Mutex::new(None),
                lieu: Mutex::new(None),
                reconnu: AtomicBool::new(false),
                entree: Mutex::new(None),
                retour: Mutex::new(None),
                tentative: AtomicU64::new(0),
                icone: Mutex::new(String::new()),
                sans: Mutex::new((None, Vec::new())),
                ecran: Mutex::new(None),
                pastille: Mutex::new(None),
                quitte: AtomicBool::new(false),
                adopte: AtomicBool::new(false),
                journal: Mutex::new(Vec::new()),
                telechargements: Mutex::new(HashMap::new()),
            });
            let app = app.handle().clone();
            dialogues::preparer(&app);
            depot::preparer(&app);
            notifications::preparer(&app);
            app.set_menu(menu(&app)?)?;
            dock::poser(&app);
            // Rien n'est encore ouvert : ce qui demande une page de Pécule attend qu'elle soit là.
            regler_le_menu(&app);
            creer_fenetre(&app)?;
            if let Some(socket) = &pour_recette {
                recette::ecouter(&app, PathBuf::from(socket));
            }
            // La fenêtre est là : les lancements suivants peuvent la ramener.
            #[cfg(windows)]
            if let Some(garde) = garde {
                let premiere = app.clone();
                instance::ecouter(garde, move |message| second_lancement(&premiere, message));
            }
            demarrer(&app);
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("la coque de Pécule n'a pas pu se lancer");

    application.run(|app, evenement| match evenement {
        // Le Dock : la fenêtre cachée revient.
        #[cfg(target_os = "macos")]
        RunEvent::Reopen { .. } => {
            if let Some(principale) = fenetre(app, PRINCIPALE) {
                let _ = principale.show();
                let _ = principale.set_focus();
            }
        }
        // Ce que macOS fait ouvrir à l'appli. Une adresse à son schéma (« pecule://… »), ouverte par le navigateur :
        // le retour d'une connexion. Des fichiers ou un dossier, glissés sur son icône du Dock : un dépôt.
        #[cfg(target_os = "macos")]
        RunEvent::Opened { urls } => {
            let (fichiers, adresses): (Vec<Url>, Vec<Url>) = urls.into_iter().partition(|adresse| adresse.scheme() == "file");
            for adresse in adresses {
                retour_du_navigateur(app, &adresse);
            }
            let deposes: Vec<PathBuf> = fichiers.iter().filter_map(|adresse| adresse.to_file_path().ok()).collect();
            if !deposes.is_empty() {
                depot::arrivent(app, deposes);
            }
        }
        // Tous les chemins de sortie passent ici (menu, Dock, extinction du Mac) : rien ne reste derrière l'appli.
        RunEvent::Exit => arreter_superviseur(app),
        _ => {}
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ne_lit_d_une_demande_de_fenetre_que_ce_que_la_page_dit_sans_geste() {
        let dit = |adresse: &str| dit_sans_geste(&Url::parse(adresse).unwrap());
        assert_eq!(dit("pecule-action://menu?sans=crypto,retraite"), Some("menu"));
        assert_eq!(dit("pecule-action://menu?sans="), Some("menu"));
        assert_eq!(dit("pecule-action://icone?id=noel"), Some("icone"));
        assert_eq!(dit("pecule-action://pastille?n=3"), Some("pastille"));
        assert_eq!(dit("pecule-action://notifications?geste=recues&d=%7B%22notifications%22%3A%5B%5D%7D"), Some("notifications"));
        // Ce qui demande un geste de la personne ne se demande pas ainsi, ni rien d'un autre schéma.
        for autre in [
            "pecule-action://notifications?geste=demander",
            "pecule-action://maj",
            "pecule-action://changer",
            "pecule-action://zoom?niveau=75",
            "pecule-action://connexion?defi=a&etat=b",
            "pecule-action://ouverture?geste=oui",
            "pecule-action://choisir?lieu=ici",
            "pecule-action://effacer",
            "pecule-action://menus?sans=",
            "https://menu/?sans=",
            "pecule://menu?sans=",
        ] {
            assert_eq!(dit(autre), None, "{autre}");
        }
    }
}
