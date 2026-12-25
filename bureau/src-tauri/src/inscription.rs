//! « Pécule dans le menu des applications » : sous Linux, l'appli se donne en un fichier qu'on lance (une
//! AppImage). Rien ne s'installe, et le bureau n'en sait donc rien : pas d'entrée dans son menu, pas d'icône pour
//! sa fenêtre, et personne à qui remettre une adresse « pecule://… » — par quoi le navigateur rend la main à la
//! fenêtre d'un Pécule en ligne. Lancée depuis son fichier, la coque s'inscrit donc elle-même dans le compte, et
//! tient cette inscription à jour d'un lancement à l'autre (le fichier déplacé, une version de plus) :
//!
//! - **l'entrée du bureau** (`applications/pecule.desktop`, dans le dossier des données du compte) : celle que
//!   l'AppImage porte, dont la commande devient le chemin du fichier (`entree`), avec `TryExec` — le fichier
//!   parti, le bureau ne la montre plus — et une clé à elle (`MARQUE`), par quoi elle se reconnaît ;
//! - **ses gestes** (« Actions », `[Desktop Action …]`) : ce qu'un bureau montre au clic droit sur l'icône de l'appli
//!   — dans son dock, sa barre des tâches, son menu des applications. Ils portent ce que porte le menu du Dock sur
//!   Mac et la liste de raccourcis de la barre des tâches sous Windows (`liste.rs`) : chacun relance le fichier avec
//!   le nom de son geste (« --geste aller:/budget »), que l'appli ouverte reçoit par l'instance unique ;
//! - **ses icônes** (`icons/hicolor/…/apps/pecule.png`) ;
//! - **l'appli du schéma « pecule:// »**, donnée à GIO, que la fenêtre charge déjà : aucun outil à trouver sur la
//!   machine (« xdg-mime », « update-desktop-database » ne sont pas partout), et écrire l'entrée ne suffit pas —
//!   sans son index, que seul un de ces outils refait, GIO ne lit pas le « MimeType » d'une entrée (relevé le
//!   09/12/2026 sur Ubuntu 22.04, 24.04 et 26.04 : « Operation not supported »).
//!
//! Jamais par-dessus ce qui n'est pas à elle : une entrée du même nom que Pécule n'a pas écrite, ou une autre
//! entrée qui lance déjà ce fichier — un outil d'intégration des AppImage l'a rangée —, et la coque ne touche à
//! rien, ni ne propose le réglage. Jamais non plus l'appli d'un schéma qu'une autre tient. Elle se retire par
//! Réglages → Cet appareil — le choix est gardé (`fenetre.json`, clé `inscription`) — et par « --desinscrire »,
//! pour qui va supprimer le fichier. Les règles sont pures et s'essaient partout ; ce qui touche au compte est
//! sous `cfg(target_os = "linux")`.
//!
//! **Ce qu'une entrée sait porter** (relevé le 09/12/2026 sur les mêmes machines, un signe à la fois dans le nom
//! d'un dossier). Écrit selon la spécification — entre guillemets dès qu'il porte un signe réservé —, tout chemin
//! passe par GIO, sauf celui qui porte un « % » : GIO contrôle que le programme existe avant d'avoir lu « %% »
//! pour « % », et refuse l'entrée entière. Ce chemin-là passe par « env », dont le programme existe toujours
//! (`commande`) — et c'est alors `TryExec` seul qui retire du menu l'entrée d'un fichier parti. « xdg-open », là
//! où il ne reconnaît pas le bureau, coupe la commande aux espaces sans lire les guillemets : il ne lance que le
//! chemin écrit sans eux — d'où la règle : pas de guillemets quand rien ne les exige.

/// Le nom de l'entrée dans le compte : celui sous lequel un bureau cherche l'appli d'une fenêtre (son identifiant
/// sous Wayland, `StartupWMClass` sous X11 : le nom du programme).
pub const ENTREE: &str = "pecule.desktop";
/// La clé par laquelle une entrée se reconnaît pour écrite par Pécule ; elle dit le fichier qu'elle lance.
pub const MARQUE: &str = "X-Pecule-AppImage";
/// Le type sous lequel un bureau range l'appli d'un schéma d'adresse.
pub const SCHEMA: &str = "x-scheme-handler/pecule";
/// Le nom des icônes de l'appli : celui que dit l'entrée (`Icon`).
pub const ICONE: &str = "pecule.png";

/// Les signes qui obligent à écrire un argument entre guillemets (spécification des entrées du bureau, « Exec »).
const RESERVES: &str = " \t\n\"'\\><~|&;$*?#()`";

/// Où en est l'inscription de l'appli dans le compte.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Etat {
    /// Le compte n'a pas l'entrée de ce fichier : elle manque, ou date d'un autre fichier.
    Non,
    /// Il l'a, telle que la coque l'écrirait.
    Oui,
    /// Rien à régler : l'appli n'est pas lancée depuis une AppImage, son chemin ne s'écrit pas dans une entrée, ou
    /// le compte porte déjà une entrée qui n'est pas à elle.
    Indisponible,
}

impl Etat {
    /// Le mot écrit sur la page ; rien quand il n'y a rien à régler — la page ne propose alors pas le réglage.
    pub fn mot(self) -> Option<&'static str> {
        match self {
            Etat::Non => Some("non"),
            Etat::Oui => Some("oui"),
            Etat::Indisponible => None,
        }
    }
}

/// Ce que la fenêtre écrit sur une page de Pécule, et l'évènement qui lui dit que cela a changé.
pub fn dire(etat: Etat) -> String {
    let ecrire = match etat.mot() {
        Some(mot) => format!("document.documentElement.dataset.peculeInscription = '{mot}';"),
        None => "delete document.documentElement.dataset.peculeInscription;".to_string(),
    };
    format!("{ecrire} window.dispatchEvent(new Event('pecule-inscription'));")
}

/// Ce que la page demande pour l'inscription : s'inscrire, ou se retirer — rien d'autre ne se lit.
pub fn geste(dit: &str) -> Option<bool> {
    match dit {
        "oui" => Some(true),
        "non" => Some(false),
        _ => None,
    }
}

/// Un chemin, tel qu'il s'écrit dans la commande d'une entrée : « % » doublé, et entre guillemets — avec « \ »
/// devant « " », « ` », « $ » et « \ » — seulement s'il porte un signe réservé.
fn argument(chemin: &str) -> String {
    let double = chemin.replace('%', "%%");
    if !double.chars().any(|signe| RESERVES.contains(signe)) {
        return double;
    }
    let mut ecrit = String::with_capacity(double.len() + 2);
    ecrit.push('"');
    for signe in double.chars() {
        if matches!(signe, '"' | '`' | '$' | '\\') {
            ecrit.push('\\');
        }
        ecrit.push(signe);
    }
    ecrit.push('"');
    ecrit
}

/// Ce qui lance ce fichier, dans une commande : son chemin, écrit comme un argument — par « env » quand il porte un
/// « % » (voir en tête). Rien pour un chemin qui ne s'écrit pas dans une entrée : il n'est pas entier, ou porte un
/// saut de ligne ou un autre signe de commande.
pub fn lanceur(fichier: &str) -> Option<String> {
    if !fichier.starts_with('/') || fichier.chars().any(char::is_control) {
        return None;
    }
    let detour = if fichier.contains('%') { "env " } else { "" };
    Some(format!("{detour}{}", argument(fichier)))
}

/// La commande qui lance ce fichier et lui remet les adresses qu'on lui fait ouvrir (« %U »).
pub fn commande(fichier: &str) -> Option<String> {
    Some(format!("{} %U", lanceur(fichier)?))
}

/// Un geste de l'entrée : le nom que la coque lui donne (celui de l'élément de menu qui fait la même chose), et le
/// titre que le bureau montre — celui d'origine, puis par langue (« fr », « de »…).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Geste {
    pub nom: String,
    pub titre: String,
    pub titres: Vec<(String, String)>,
}

/// L'identifiant d'un geste dans une entrée, d'après son nom : ses mots — des lettres et des chiffres —, joints
/// d'un tiret (« aller:/budget » : « aller-budget »). Un nom de geste porte des signes qu'un identifiant ne porte
/// pas, et celui-ci sépare les identifiants entre eux (« ; »).
pub fn identifiant(geste: &str) -> String {
    geste.split(|signe: char| !signe.is_ascii_alphanumeric()).filter(|mot| !mot.is_empty()).collect::<Vec<_>>().join("-")
}

/// Une valeur, telle qu'elle s'écrit dans une entrée : « \ » doublé, et une espace finale dite « \s » — écrite
/// telle quelle, elle ne se distinguerait pas de la fin de la ligne.
pub fn chaine(texte: &str) -> String {
    let ecrit = texte.replace('\\', "\\\\");
    match ecrit.strip_suffix(' ') {
        Some(debut) => format!("{debut}\\s"),
        None => ecrit,
    }
}

/// La valeur que dit une ligne d'une entrée : l'inverse de `chaine`.
pub fn dechaine(valeur: &str) -> String {
    let mut lu = String::with_capacity(valeur.len());
    let mut signes = valeur.chars();
    while let Some(signe) = signes.next() {
        if signe != '\\' {
            lu.push(signe);
            continue;
        }
        match signes.next() {
            Some('s') => lu.push(' '),
            Some('n') => lu.push('\n'),
            Some('t') => lu.push('\t'),
            Some('r') => lu.push('\r'),
            Some(autre) => lu.push(autre),
            None => lu.push('\\'),
        }
    }
    lu
}

/// Les mots d'une commande (la valeur d'« Exec », une fois lue par `dechaine`) : ce qu'elle lance, puis ses
/// arguments, guillemets retirés et « %% » rendu à « % » ; un champ (« %U », « %f ») reste tel quel. Rien pour une
/// commande dont un guillemet ne se referme pas. Plus large que la spécification — l'apostrophe y vaut des
/// guillemets, comme GIO la lit — : cette lecture sert à reconnaître l'entrée qu'un autre outil a écrite.
pub fn mots(commande: &str) -> Option<Vec<String>> {
    let mut lus = Vec::new();
    let mut mot: Option<String> = None;
    let mut signes = commande.chars().peekable();
    while let Some(signe) = signes.next() {
        match signe {
            ' ' | '\t' | '\n' => {
                if let Some(fini) = mot.take() {
                    lus.push(fini);
                }
            }
            '"' => {
                let ici = mot.get_or_insert_with(String::new);
                loop {
                    match signes.next()? {
                        '"' => break,
                        '\\' => ici.push(signes.next()?),
                        '%' if signes.peek() == Some(&'%') => {
                            signes.next();
                            ici.push('%');
                        }
                        autre => ici.push(autre),
                    }
                }
            }
            '\'' => {
                let ici = mot.get_or_insert_with(String::new);
                loop {
                    match signes.next()? {
                        '\'' => break,
                        autre => ici.push(autre),
                    }
                }
            }
            '\\' => mot.get_or_insert_with(String::new).push(signes.next()?),
            '%' if signes.peek() == Some(&'%') => {
                signes.next();
                mot.get_or_insert_with(String::new).push('%');
            }
            autre => mot.get_or_insert_with(String::new).push(autre),
        }
    }
    if let Some(fini) = mot {
        lus.push(fini);
    }
    Some(lus)
}

/// Le nom d'une clé, si cette ligne en pose une.
fn nom_de(ligne: &str) -> Option<&str> {
    if ligne.starts_with('#') {
        return None;
    }
    ligne.split_once('=').map(|(nom, _)| nom.trim())
}

/// Les lignes d'un groupe d'une entrée du bureau, par son titre (« [Desktop Entry] »).
fn d_un_groupe<'a>(contenu: &'a str, titre: &str) -> impl Iterator<Item = &'a str> {
    let titre = titre.to_string();
    let mut dedans = false;
    contenu.lines().filter(move |ligne| {
        if ligne.starts_with('[') {
            dedans = ligne.trim_end() == titre;
            return false;
        }
        dedans
    })
}

/// Les lignes du groupe « [Desktop Entry] » d'une entrée du bureau.
fn du_groupe(contenu: &str) -> impl Iterator<Item = &str> {
    d_un_groupe(contenu, "[Desktop Entry]")
}

/// La valeur d'une clé d'une entrée, telle qu'elle y est écrite (à lire par `dechaine`).
pub fn cle<'a>(contenu: &'a str, nom: &str) -> Option<&'a str> {
    du_groupe(contenu).find(|ligne| nom_de(ligne) == Some(nom)).and_then(|ligne| ligne.split_once('=')).map(|(_, valeur)| valeur.trim_start())
}

/// L'entrée du bureau à écrire dans le compte pour ce fichier, d'après celle que l'AppImage porte (`modele`) : la
/// même — son nom, sa phrase dans chaque langue, son icône, ce qu'elle sait ouvrir —, dont la commande lance le
/// fichier, avec `TryExec` et la marque de Pécule. Rien si le chemin ne s'y écrit pas, ou si le modèle ne lance rien.
#[cfg(test)]
pub fn entree(modele: &str, fichier: &str) -> Option<String> {
    entree_avec(modele, fichier, &[])
}

/// La même, avec ses gestes : nommés dans son groupe (« Actions »), puis un groupe chacun — son titre, dans chaque
/// langue, et la commande qui relance le fichier avec le nom du geste. Ceux que le modèle porterait ne sont pas
/// repris.
pub fn entree_avec(modele: &str, fichier: &str, gestes: &[Geste]) -> Option<String> {
    let (lanceur, lance) = (lanceur(fichier)?, chaine(&commande(fichier)?));
    let chemin = chaine(fichier);
    let mut lignes = vec!["[Desktop Entry]".to_string()];
    let mut commandee = false;
    for ligne in du_groupe(modele).filter(|ligne| !ligne.trim().is_empty()) {
        match nom_de(ligne) {
            Some("Exec") if !commandee => {
                commandee = true;
                lignes.push(format!("Exec={lance}"));
                lignes.push(format!("TryExec={chemin}"));
            }
            Some("Exec" | "TryExec" | "Actions" | MARQUE) => {}
            _ => lignes.push(ligne.to_string()),
        }
    }
    if !commandee {
        return None;
    }
    if !gestes.is_empty() {
        lignes.push(format!("Actions={};", gestes.iter().map(|geste| identifiant(&geste.nom)).collect::<Vec<_>>().join(";")));
    }
    lignes.push(format!("{MARQUE}={chemin}"));
    for geste in gestes {
        lignes.push(String::new());
        lignes.push(format!("[Desktop Action {}]", identifiant(&geste.nom)));
        lignes.push(format!("Name={}", chaine(&geste.titre)));
        lignes.extend(geste.titres.iter().map(|(langue, titre)| format!("Name[{langue}]={}", chaine(titre))));
        lignes.push(format!("Exec={}", chaine(&format!("{lanceur} {} {}", crate::instance::OPTION_DU_GESTE, argument(&geste.nom)))));
    }
    Some(lignes.join("\n") + "\n")
}

/// Les gestes que porte une entrée, par le nom que la coque leur donne : celui que leur commande remet au fichier.
/// Ce qu'elle nomme sans le décrire, ou dont la commande ne remet pas de nom de geste, n'en est pas un.
pub fn gestes_de(contenu: &str) -> Vec<String> {
    let Some(nommes) = cle(contenu, "Actions") else { return Vec::new() };
    let d_un = |identifiant: &str| {
        let lance = d_un_groupe(contenu, &format!("[Desktop Action {identifiant}]")).find(|ligne| nom_de(ligne) == Some("Exec")).and_then(|ligne| ligne.split_once('=')).map(|(_, valeur)| valeur.trim_start())?;
        let lus = mots(&dechaine(lance))?;
        let rang = lus.iter().position(|mot| mot == crate::instance::OPTION_DU_GESTE)?;
        lus.get(rang + 1).cloned()
    };
    dechaine(nommes).split(';').filter(|identifiant| !identifiant.is_empty()).filter_map(d_un).collect()
}

/// Cette entrée a-t-elle été écrite par Pécule ?
pub fn la_notre(contenu: &str) -> bool {
    cle(contenu, MARQUE).is_some()
}

/// Cette entrée lance-t-elle ce fichier ? Par ce qu'elle dit lancer (`TryExec`), ou par un mot de sa commande.
pub fn lance(contenu: &str, fichier: &str) -> bool {
    cle(contenu, "TryExec").is_some_and(|valeur| dechaine(valeur) == fichier) || cle(contenu, "Exec").and_then(|valeur| mots(&dechaine(valeur))).is_some_and(|lus| lus.iter().any(|mot| mot == fichier))
}

/// Où en est le compte, pour ce fichier. `voulue` : l'entrée que la coque écrirait (`entree`) ; `la` : celle que le
/// compte porte sous le nom de Pécule ; `voisines` : ses autres entrées.
pub fn situation(voulue: Option<&str>, la: Option<&str>, voisines: &[String], fichier: &str) -> Etat {
    let Some(voulue) = voulue else { return Etat::Indisponible };
    // Une entrée du même nom que Pécule n'a pas écrite, ou ce fichier déjà rangé par un autre outil : pas touché.
    if la.is_some_and(|contenu| !la_notre(contenu)) || voisines.iter().any(|contenu| lance(contenu, fichier)) {
        return Etat::Indisponible;
    }
    if la == Some(voulue) {
        Etat::Oui
    } else {
        Etat::Non
    }
}

/// Pour les essais : l'entrée que l'AppImage porte, telle que l'outil de Tauri la remplit
/// (bureau/src-tauri/linux/pecule.desktop).
#[cfg(test)]
const MODELE: &str = "[Desktop Entry]\nType=Application\nName=Pécule\nComment=All your household's finances, in a vault that belongs to you\nComment[fr]=Toutes les finances de ton foyer, dans un coffre qui t'appartient\nExec=pecule %U\nIcon=pecule\nCategories=Office;Finance;\nTerminal=false\nStartupNotify=true\nStartupWMClass=pecule\nMimeType=x-scheme-handler/pecule;\n";

#[cfg(target_os = "linux")]
pub use systeme::*;

#[cfg(target_os = "linux")]
mod systeme {
    use std::ffi::{CString, OsStr};
    use std::os::unix::ffi::OsStrExt;
    use std::path::{Path, PathBuf};
    use std::sync::Mutex;

    use gtk::gio;
    use gtk::gio::prelude::*;
    use gtk::glib::translate::from_glib_full;
    use serde_json::json;
    use tauri::{AppHandle, Manager};

    use super::{dire, entree_avec, gestes_de, la_notre, lance, situation, Etat, Geste, ENTREE, ICONE, SCHEMA};
    use crate::appimage::dossier_dit;
    use crate::textes::Raison;
    use crate::Coque;

    extern "C" {
        /// L'entrée du bureau que porte ce fichier, lue par GIO ; rien si elle ne se lit pas, ou si ce qu'elle
        /// lance n'existe pas. La bibliothèque de GIO pour Rust ne la donne plus (elle est partie dans un paquet à
        /// part, que la fenêtre ne charge pas) : la fonction est celle de GIO lui-même.
        fn g_desktop_app_info_new_from_filename(fichier: *const std::os::raw::c_char) -> *mut gio::ffi::GAppInfo;
    }

    /// En recette, rien n'est écrit dans le compte — sauf si l'essai le demande (`PECULE_INSCRIPTION_REELLE`), dans
    /// un compte à lui : il donne à l'appli ses propres dossiers (« XDG_DATA_HOME », « XDG_CONFIG_HOME »).
    const REELLE: &str = "PECULE_INSCRIPTION_REELLE";

    /// Une écriture à la fois : le lancement qui tient l'inscription à jour, le geste des réglages, et la page qui
    /// dit ce qu'elle sait faire.
    static UNE_A_LA_FOIS: Mutex<()> = Mutex::new(());

    /// Les gestes que la page du Pécule ouvert a dit savoir faire, par leur nom (`porter`) ; rien tant qu'aucune
    /// n'a parlé.
    static GESTES: Mutex<Option<Vec<String>>> = Mutex::new(None);

    /// Le dossier des données du compte, où un bureau cherche les entrées et les icônes qu'on y pose.
    fn donnees_du_compte() -> Option<PathBuf> {
        dossier_dit("XDG_DATA_HOME").or_else(|| Some(dossier_dit("HOME")?.join(".local").join("share")))
    }

    /// Les icônes d'un dossier d'icônes, par leur chemin sous lui (« hicolor/128x128/apps/pecule.png »).
    fn icones(racine: &Path) -> Vec<PathBuf> {
        let Ok(tailles) = std::fs::read_dir(racine.join("hicolor")) else { return Vec::new() };
        tailles.flatten().map(|taille| Path::new("hicolor").join(taille.file_name()).join("apps").join(ICONE)).filter(|icone| racine.join(icone).is_file()).collect()
    }

    /// Un bureau ne relit les icônes d'un thème que si le dossier du thème a changé : il est daté de maintenant.
    fn dater(racine: &Path) {
        let _ = std::fs::File::open(racine.join("hicolor")).and_then(|dossier| dossier.set_modified(std::time::SystemTime::now()));
    }

    /// Ce que la coque sait de son inscription : le fichier qu'elle est, et où le compte range ses entrées.
    struct Vue {
        /// L'AppImage, par son chemin.
        fichier: String,
        /// Le dossier où elle est montée.
        appdir: PathBuf,
        /// Le dossier des données du compte (« ~/.local/share »).
        donnees: PathBuf,
    }

    impl Vue {
        fn applications(&self) -> PathBuf {
            self.donnees.join("applications")
        }
        fn la(&self) -> PathBuf {
            self.applications().join(ENTREE)
        }
        /// L'entrée que l'AppImage porte : la seule de son dossier d'applications.
        fn modele(&self) -> Option<String> {
            let mut portees = std::fs::read_dir(self.appdir.join("usr").join("share").join("applications")).ok()?.flatten().map(|entree| entree.path()).filter(|chemin| chemin.extension() == Some(OsStr::new("desktop")));
            let seule = portees.next()?;
            if portees.next().is_some() {
                return None;
            }
            std::fs::read_to_string(seule).ok()
        }
        /// Les gestes que l'entrée du compte porte, si elle est à Pécule et en porte.
        fn gestes_portes(&self) -> Option<Vec<String>> {
            std::fs::read_to_string(self.la()).ok().filter(|contenu| la_notre(contenu)).map(|contenu| gestes_de(&contenu)).filter(|noms| !noms.is_empty())
        }
        /// Les gestes à écrire dans l'entrée : ceux que la page du Pécule ouvert a dit savoir faire ; avant qu'une
        /// page ait parlé, ceux que l'entrée du compte porte déjà — elle n'est pas récrite à chaque lancement pour
        /// être refaite l'instant d'après — ; à défaut, tous.
        fn gestes(&self) -> Vec<Geste> {
            let dits = GESTES.lock().unwrap().clone();
            crate::liste::gestes_de_l_entree(dits.or_else(|| self.gestes_portes()).as_deref())
        }
        fn voulue(&self) -> Option<String> {
            entree_avec(&self.modele()?, &self.fichier, &self.gestes())
        }
        /// Les autres entrées du compte.
        fn voisines(&self) -> Vec<String> {
            let Ok(posees) = std::fs::read_dir(self.applications()) else { return Vec::new() };
            posees.flatten().map(|entree| entree.path()).filter(|chemin| chemin.extension() == Some(OsStr::new("desktop")) && chemin.file_name() != Some(OsStr::new(ENTREE))).filter_map(|chemin| std::fs::read_to_string(chemin).ok()).collect()
        }
        /// Où en est le compte. L'entrée voulue y est celle qui porterait les gestes que le compte porte déjà : ce
        /// que la page vient de dire savoir faire ne fait pas d'une appli inscrite une appli qui ne l'est plus — ses
        /// gestes sont récrits (`porter`), son inscription n'a pas bougé, et le réglage ne clignote pas.
        fn etat(&self) -> Etat {
            let gestes = match self.gestes_portes() {
                Some(noms) => crate::liste::gestes_de_l_entree(Some(&noms)),
                None => self.gestes(),
            };
            let voulue = self.modele().and_then(|modele| entree_avec(&modele, &self.fichier, &gestes));
            situation(voulue.as_deref(), std::fs::read_to_string(self.la()).ok().as_deref(), &self.voisines(), &self.fichier)
        }
    }

    /// La coque lancée depuis son fichier, que son lanceur a monté (`appimage::fichier` : jamais la seule variable
    /// « APPIMAGE », qu'un terminal ouvert par une autre AppImage laisse en héritage — c'est le fichier de celle-ci
    /// que le menu des applications aurait lancé sous le nom de Pécule), dans un compte qui a un dossier pour ses
    /// données ; rien sinon.
    fn vue() -> Option<Vue> {
        let appdir = PathBuf::from(OsStr::from_bytes(crate::appimage::montee()?));
        let fichier = crate::appimage::fichier()?.to_path_buf().into_os_string().into_string().ok()?;
        Some(Vue { fichier, appdir, donnees: donnees_du_compte()? })
    }

    fn jouee(coque: &Coque) -> bool {
        coque.recette && std::env::var_os(REELLE).is_none()
    }

    /// Où en est le compte.
    pub fn etat(app: &AppHandle) -> Etat {
        if jouee(&app.state::<Coque>()) {
            return Etat::Indisponible;
        }
        vue().map_or(Etat::Indisponible, |vue| vue.etat())
    }

    /// L'appli à qui GIO remet une adresse « pecule://… », par le nom de son entrée.
    fn par_defaut() -> Option<String> {
        gio::AppInfo::default_for_uri_scheme("pecule").and_then(|appli| appli.id()).map(|nom| nom.to_string())
    }

    /// Écrit un fichier du compte d'une pièce — dans un voisin, puis mis à sa place — s'il ne dit pas déjà cela.
    /// Rend vrai s'il a été écrit.
    pub fn poser(fichier: &Path, contenu: &[u8]) -> std::io::Result<bool> {
        if std::fs::read(fichier).is_ok_and(|la| la == contenu) {
            return Ok(false);
        }
        let dossier = fichier.parent().ok_or(std::io::ErrorKind::InvalidInput)?;
        std::fs::create_dir_all(dossier)?;
        let voisin = dossier.join(format!(".{}.{}.tmp", fichier.file_name().unwrap_or_default().to_string_lossy(), std::process::id()));
        std::fs::write(&voisin, contenu).and_then(|()| std::fs::rename(&voisin, fichier)).inspect_err(|_| {
            let _ = std::fs::remove_file(&voisin);
        })?;
        Ok(true)
    }

    /// Écrit l'entrée de l'appli telle qu'elle doit être ; celle qui l'est déjà n'est pas récrite.
    fn ecrire_l_entree(vue: &Vue) -> Result<(), Raison> {
        let voulue = vue.voulue().ok_or(Raison::Nous("whyPathUnwritable"))?;
        poser(&vue.la(), voulue.as_bytes()).map(|_| ()).map_err(|erreur| Raison::Systeme(erreur.to_string()))
    }

    /// Inscrit l'appli, ou complète son inscription : son entrée, ses icônes, puis l'appli du schéma — si personne
    /// ne la tient. Ce qui est déjà là, tel quel, n'est pas récrit.
    fn inscrire(vue: &Vue) -> Result<(), Raison> {
        ecrire_l_entree(vue)?;
        // Les icônes : celles que l'AppImage porte, sous le même chemin.
        let portees = vue.appdir.join("usr").join("share").join("icons");
        let au_compte = vue.donnees.join("icons");
        let mut posees = false;
        for icone in icones(&portees) {
            if let Ok(octets) = std::fs::read(portees.join(&icone)) {
                posees |= poser(&au_compte.join(&icone), &octets).unwrap_or(false);
            }
        }
        if posees {
            dater(&au_compte);
        }
        // L'appli du schéma. L'entrée se lit dans son fichier, pas dans ce que GIO a déjà relevé du compte — il ne
        // l'apprend qu'un instant après qu'elle y est écrite —, et GIO la note sous le nom de ce fichier.
        if par_defaut().is_none() {
            let chemin = CString::new(vue.la().as_os_str().as_bytes()).map_err(|erreur| Raison::Systeme(erreur.to_string()))?;
            let lue = unsafe { g_desktop_app_info_new_from_filename(chemin.as_ptr()) };
            if lue.is_null() {
                return Err(Raison::Nous("whyEntryUnread"));
            }
            let appli: gio::AppInfo = unsafe { from_glib_full(lue) };
            appli.set_as_default_for_type(SCHEMA).map_err(|erreur| Raison::Systeme(erreur.to_string()))?;
        }
        Ok(())
    }

    /// Retire ce que l'inscription a posé dans ce compte ; dit s'il y avait quelque chose. L'entrée d'un autre, et
    /// l'appli du schéma quand une autre la tient, ne sont pas touchées.
    fn desinscrire(donnees: &Path) -> bool {
        let la = donnees.join("applications").join(ENTREE);
        if !std::fs::read_to_string(&la).is_ok_and(|contenu| la_notre(&contenu)) {
            return false;
        }
        // Avant de retirer l'entrée : sans elle, GIO ne dirait plus que l'appli du schéma est la nôtre. Il ne sait
        // retirer que toutes les associations d'un type à la fois (relevé le 09/12/2026) : rien n'est donc retiré
        // quand une autre appli tient le schéma. Quand GIO n'en voit aucune, c'est la nôtre, dont le fichier est
        // parti — il ne compte pas une entrée dont le programme manque — : son association s'en va aussi.
        if par_defaut().is_none_or(|nom| nom == ENTREE) {
            gio::AppInfo::reset_type_associations(SCHEMA);
        }
        let _ = std::fs::remove_file(&la);
        let racine = donnees.join("icons");
        for icone in icones(&racine) {
            let la = racine.join(&icone);
            let _ = std::fs::remove_file(&la);
            // Les dossiers que l'icône laisse vides s'en vont avec elle ; un dossier qui porte autre chose reste.
            for dossier in la.ancestors().skip(1).take(2) {
                let _ = std::fs::remove_dir(dossier);
            }
        }
        dater(&racine);
        true
    }

    /// Au lancement : l'inscription est tenue à jour — écrite si le compte ne l'a pas, récrite si elle date d'un
    /// autre fichier, complétée s'il lui manque une icône ou l'appli du schéma —, sauf si la personne l'a coupée.
    /// Hors du fil de la fenêtre : GIO relit les entrées du compte.
    pub fn tenir(app: &AppHandle) {
        let app = app.clone();
        std::thread::spawn(move || {
            let coque = app.state::<Coque>();
            if jouee(&coque) {
                return;
            }
            let Some(vue) = vue() else { return };
            let dossier = coque.dossier.lock().unwrap().clone();
            let voulue = dossier.as_deref().is_none_or(crate::apparence::inscription_voulue);
            let (avant, apres) = {
                let _une = UNE_A_LA_FOIS.lock().unwrap_or_else(|e| e.into_inner());
                let avant = vue.etat();
                if voulue && avant != Etat::Indisponible {
                    if let Err(raison) = inscrire(&vue) {
                        crate::notifications::consigner_sous("inscription", &format!("le compte n'a pas pris l'entrée de l'appli : {raison}"));
                    }
                }
                (avant, vue.etat())
            };
            coque.noter(json!({ "inscription-tenue": { "voulue": voulue, "avant": avant.mot(), "apres": apres.mot() } }));
            // La page a pu arriver entre-temps, et lire l'état d'avant.
            if let Some(fenetre) = crate::fenetre_sur_pecule(&app) {
                let _ = fenetre.eval(dire(apres));
            }
            // C'est par son entrée qu'un lanceur du bureau retrouve l'appli : la pastille de son icône en dépend.
            if avant != apres {
                crate::pastille::revoir(&app);
            }
        });
    }

    /// La page du Pécule ouvert vient de dire ce qu'elle sait faire : l'entrée du compte porte ces gestes-là,
    /// récrite si elle en portait d'autres. Seulement une entrée déjà là, à Pécule, et qui lance ce fichier :
    /// l'inscription elle-même se décide au lancement et dans les réglages — une entrée que la personne a retirée
    /// ne revient pas par ici, et celle d'un autre fichier n'est pas reprise. Hors du fil de la fenêtre, comme
    /// `tenir`.
    pub fn porter(app: &AppHandle, noms: Vec<String>) {
        {
            let mut gestes = GESTES.lock().unwrap();
            if gestes.as_ref() == Some(&noms) {
                return;
            }
            *gestes = Some(noms);
        }
        let app = app.clone();
        std::thread::spawn(move || {
            let coque = app.state::<Coque>();
            if jouee(&coque) {
                return;
            }
            let Some(vue) = vue() else { return };
            let (avant, apres) = {
                let _une = UNE_A_LA_FOIS.lock().unwrap_or_else(|e| e.into_inner());
                let avant = vue.etat();
                if avant == Etat::Indisponible || !std::fs::read_to_string(vue.la()).is_ok_and(|contenu| la_notre(&contenu) && lance(&contenu, &vue.fichier)) {
                    return;
                }
                if let Err(raison) = ecrire_l_entree(&vue) {
                    crate::notifications::consigner_sous("inscription", &format!("le compte n'a pas pris les gestes de l'entrée de l'appli : {raison}"));
                }
                (avant, vue.etat())
            };
            coque.noter(json!({ "inscription-gestes": { "avant": avant.mot(), "apres": apres.mot() } }));
            if let Some(fenetre) = crate::fenetre_sur_pecule(&app) {
                let _ = fenetre.eval(dire(apres));
            }
        });
    }

    /// Dit à une page de Pécule où en est l'inscription ; rien là où il n'y a rien à régler.
    pub fn dire_a(app: &AppHandle, fenetre: &tauri::WebviewWindow) {
        let (app, fenetre) = (app.clone(), fenetre.clone());
        std::thread::spawn(move || {
            let _ = fenetre.eval(dire(etat(&app)));
        });
    }

    /// Ce que la page demande (`shellAction("inscription")`) : « oui », l'appli s'inscrit ; « non », elle se retire
    /// — et le choix est gardé pour les lancements suivants. Puis la page apprend où en est le compte : c'est lui
    /// qui a le dernier mot, pas le geste.
    pub fn demander(app: &AppHandle, dit: &str) {
        let Some(voulu) = super::geste(dit) else { return };
        let coque = app.state::<Coque>();
        // Le réglage n'a pas été proposé : il n'y a rien à régler.
        if jouee(&coque) {
            return;
        }
        let Some(vue) = vue().filter(|vue| vue.etat() != Etat::Indisponible) else { return };
        coque.noter(json!({ "inscription": dit }));
        let dossier = coque.dossier.lock().unwrap().clone();
        if let Some(dossier) = dossier {
            crate::apparence::garder_inscription(&dossier, voulu);
        }
        let fait = {
            let _une = UNE_A_LA_FOIS.lock().unwrap_or_else(|e| e.into_inner());
            if voulu {
                inscrire(&vue)
            } else {
                desinscrire(&vue.donnees);
                Ok(())
            }
        };
        if let Err(raison) = fait {
            crate::notifications::consigner_sous("inscription", &format!("le compte n'a pas pris l'entrée de l'appli : {raison}"));
            coque.noter(json!({ "inscription-refusee": raison.to_string() }));
            crate::dialogues::demander_depuis(app, "Pécule".to_string(), coque.texte("menuEntryFailed").replace("{raison}", &raison.dans(&coque.textes)), "OK".to_string(), None);
        }
        if let Some(fenetre) = crate::fenetre_sur_pecule(app) {
            let _ = fenetre.eval(dire(vue.etat()));
        }
        // La pastille de l'icône ne se propose qu'à l'appli inscrite : elle suit.
        crate::pastille::revoir(app);
    }

    /// « --desinscrire » : pour qui va supprimer le fichier de l'appli. Ce qu'elle a posé dans le compte s'en va —
    /// son entrée et ses gestes, ses icônes, l'appli du schéma si c'est elle, son entrée d'ouverture de session
    /// (`ouverture::retirer`), le registre de GStreamer qu'elle tient dans le cache —, et le choix est gardé :
    /// relancée, elle ne s'inscrit pas de nouveau. Les données ne sont pas touchées. Dit s'il y avait quelque chose
    /// à retirer.
    pub fn retirer(dossier: Option<&Path>) -> bool {
        let au_menu = donnees_du_compte().is_some_and(|donnees| desinscrire(&donnees));
        let retiree = crate::ouverture::retirer() || au_menu;
        if let Some(dossier) = dossier.filter(|dossier| dossier.is_dir()) {
            crate::apparence::garder_inscription(dossier, false);
        }
        crate::appimage::oublier_le_registre();
        retiree
    }

    /// Les gestes que l'entrée du compte porte ; rien en recette, où rien n'y est écrit, ni pour une appli qui
    /// n'y est pas inscrite.
    pub fn gestes_du_compte(app: &AppHandle) -> Option<Vec<String>> {
        if jouee(&app.state::<Coque>()) {
            return None;
        }
        vue()?.gestes_portes()
    }

    /// Pour un essai : ce que la coque lit du compte.
    pub fn releve(app: &AppHandle) -> serde_json::Value {
        let coque = app.state::<Coque>();
        let vue = vue();
        json!({
            "jouee": jouee(&coque),
            "etat": etat(app).mot(),
            "fichier": vue.as_ref().map(|vue| vue.fichier.clone()),
            "entree": vue.as_ref().map(|vue| vue.la()),
            "gestes": vue.as_ref().and_then(|vue| vue.gestes_portes()),
            "schema": par_defaut(),
        })
    }

    #[cfg(test)]
    mod tests {
        use std::os::unix::fs::PermissionsExt;
        use std::time::{Duration, Instant};

        use super::*;
        use crate::inscription::{cle, dechaine, MARQUE, MODELE};

        /// GIO apprend ce qui change dans le compte un instant après : ce qu'on y relit s'attend.
        fn attendu(quoi: &str, vrai: impl Fn() -> bool) {
            let debut = Instant::now();
            while !vrai() {
                assert!(debut.elapsed() < Duration::from_secs(10), "jamais vu : {quoi}");
                std::thread::sleep(Duration::from_millis(50));
            }
        }

        /// Inscrit et retire pour de vrai, par GIO. Mis de côté : il écrit dans le dossier des données et dans celui
        /// des réglages du compte — à ne jouer que dans un compte fait pour lui, « XDG_DATA_HOME » et
        /// « XDG_CONFIG_HOME » donnés sous le dossier temporaire, et en le disant (`PECULE_COMPTE_A_L_ESSAI`).
        #[test]
        #[ignore]
        fn inscrit_et_retire_l_appli_dans_un_compte_a_l_essai() {
            assert!(std::env::var_os("PECULE_COMPTE_A_L_ESSAI").is_some(), "cet essai écrit dans le compte : PECULE_COMPTE_A_L_ESSAI le lui permet");
            let temporaire = std::env::temp_dir();
            let donnees = dossier_dit("XDG_DATA_HOME").filter(|dossier| dossier.starts_with(&temporaire)).expect("XDG_DATA_HOME, sous le dossier temporaire");
            let reglages = dossier_dit("XDG_CONFIG_HOME").filter(|dossier| dossier.starts_with(&temporaire)).expect("XDG_CONFIG_HOME, sous le dossier temporaire");
            assert_eq!(donnees_du_compte().as_deref(), Some(donnees.as_path()));
            let racine = temporaire.join(format!("pecule-essai-inscription-reelle-{}", std::process::id()));
            // Une fausse AppImage dépliée : son entrée du bureau, deux icônes — et le fichier qu'on lance.
            let appdir = racine.join("appdir");
            std::fs::create_dir_all(appdir.join("usr/share/applications")).unwrap();
            std::fs::write(appdir.join("usr/share/applications/Pécule.desktop"), MODELE).unwrap();
            for (taille, octets) in [("32x32", b"petite".as_slice()), ("256x256@2", b"grande".as_slice())] {
                std::fs::create_dir_all(appdir.join("usr/share/icons/hicolor").join(taille).join("apps")).unwrap();
                std::fs::write(appdir.join("usr/share/icons/hicolor").join(taille).join("apps").join(ICONE), octets).unwrap();
            }
            let fichier_en = |dossier: &str| {
                let fichier = racine.join(dossier).join("Pecule.AppImage");
                std::fs::create_dir_all(fichier.parent().unwrap()).unwrap();
                std::fs::write(&fichier, "#!/bin/sh\n").unwrap();
                std::fs::set_permissions(&fichier, std::fs::Permissions::from_mode(0o755)).unwrap();
                fichier.into_os_string().into_string().unwrap()
            };
            let vue_de = |fichier: &str| Vue { fichier: fichier.to_string(), appdir: appdir.clone(), donnees: donnees.clone() };
            let associations = || std::fs::read_to_string(reglages.join("mimeapps.list")).unwrap_or_default();
            let la_date = |fichier: &Path| std::fs::metadata(fichier).unwrap().modified().unwrap();

            // Un compte neuf : rien à retirer, tout à inscrire.
            let vue = vue_de(&fichier_en("simple"));
            assert!(!desinscrire(&donnees));
            assert_eq!((vue.etat(), par_defaut()), (Etat::Non, None));
            inscrire(&vue).unwrap();
            assert_eq!(vue.etat(), Etat::Oui);
            let ecrite = std::fs::read_to_string(vue.la()).unwrap();
            assert_eq!(cle(&ecrite, "Exec"), Some(format!("{} %U", vue.fichier).as_str()));
            assert_eq!(std::fs::metadata(vue.la()).unwrap().permissions().mode() & 0o777, 0o644);
            assert_eq!(std::fs::read(donnees.join("icons/hicolor/32x32/apps").join(ICONE)).unwrap(), b"petite");
            assert_eq!(std::fs::read(donnees.join("icons/hicolor/256x256@2/apps").join(ICONE)).unwrap(), b"grande");
            assert!(associations().contains(&format!("{SCHEMA}={ENTREE}")), "{}", associations());
            attendu("l'appli du schéma est Pécule", || par_defaut().as_deref() == Some(ENTREE));

            // Tenue à jour sans rien changer : rien n'est récrit, ni l'entrée, ni une icône, ni les associations.
            let dates = (la_date(&vue.la()), la_date(&donnees.join("icons/hicolor/32x32/apps").join(ICONE)), la_date(&reglages.join("mimeapps.list")));
            std::thread::sleep(Duration::from_millis(30));
            inscrire(&vue).unwrap();
            assert_eq!((la_date(&vue.la()), la_date(&donnees.join("icons/hicolor/32x32/apps").join(ICONE)), la_date(&reglages.join("mimeapps.list"))), dates);

            // Le fichier déplacé, sous un nom que seuls des guillemets portent ; puis sous un nom à « % ».
            for dossier in ["Mes applis à moi", "100 % Pécule"] {
                let deplacee = vue_de(&fichier_en(dossier));
                assert_eq!(deplacee.etat(), Etat::Non);
                inscrire(&deplacee).unwrap();
                assert_eq!(deplacee.etat(), Etat::Oui);
                let ecrite = std::fs::read_to_string(deplacee.la()).unwrap();
                assert_eq!(dechaine(cle(&ecrite, MARQUE).unwrap()), deplacee.fichier);
                assert_eq!(cle(&ecrite, "Exec").unwrap().starts_with("env "), dossier.contains('%'));
                // GIO lit cette entrée, et c'est toujours à elle qu'il remet une adresse.
                attendu("l'appli du schéma est Pécule, déplacée", || gio::AppInfo::default_for_uri_scheme("pecule").is_some_and(|appli| appli.id().as_deref() == Some(ENTREE) && appli.commandline().is_some_and(|commande| commande.to_string_lossy().contains("Pecule.AppImage"))));
            }
            inscrire(&vue).unwrap();

            // Ce fichier déjà rangé par un autre outil : rien à régler.
            let voisine = donnees.join("applications/appimagekit-pecule.desktop");
            std::fs::write(&voisine, format!("[Desktop Entry]\nType=Application\nName=Pécule\nExec={} %U\n", vue.fichier)).unwrap();
            assert_eq!(vue.etat(), Etat::Indisponible);
            std::fs::remove_file(&voisine).unwrap();
            assert_eq!(vue.etat(), Etat::Oui);

            // Retirée : l'entrée, les icônes et leurs dossiers, l'association ; une seconde fois, plus rien à retirer.
            assert!(desinscrire(&donnees));
            assert!(!vue.la().exists() && !donnees.join("icons/hicolor/32x32").exists() && !donnees.join("icons/hicolor/256x256@2").exists());
            assert!(!associations().contains(ENTREE), "{}", associations());
            assert!(!desinscrire(&donnees));

            // Inscrite de nouveau dans l'instant — sans laisser à GIO le temps d'apprendre que l'entrée était partie :
            // l'association revient.
            inscrire(&vue).unwrap();
            assert!(associations().contains(&format!("{SCHEMA}={ENTREE}")), "{}", associations());
            attendu("l'appli du schéma est de nouveau Pécule", || par_defaut().as_deref() == Some(ENTREE));

            // Le fichier de l'appli parti : GIO ne voit plus d'appli pour le schéma — l'association s'en va tout de même.
            let partie = vue_de(&fichier_en("parti"));
            inscrire(&partie).unwrap();
            attendu("l'appli du schéma est Pécule, sous son nouveau chemin", || gio::AppInfo::default_for_uri_scheme("pecule").is_some_and(|appli| appli.commandline().is_some_and(|commande| commande.to_string_lossy().contains("/parti/"))));
            std::fs::remove_file(&partie.fichier).unwrap();
            attendu("le schéma n'a plus d'appli, son fichier parti", || par_defaut().is_none());
            assert!(associations().contains(&format!("{SCHEMA}={ENTREE}")), "{}", associations());
            assert!(desinscrire(&donnees));
            assert!(!associations().contains(ENTREE), "{}", associations());
            inscrire(&vue).unwrap();
            attendu("l'appli du schéma est Pécule, revenue", || par_defaut().as_deref() == Some(ENTREE));

            // Une autre appli tient le schéma : retirée, Pécule ne lui prend rien.
            let autre = donnees.join("applications/autre.desktop");
            std::fs::write(&autre, format!("[Desktop Entry]\nType=Application\nName=Autre\nExec={} %U\nMimeType={SCHEMA};\n", racine.join("simple/Pecule.AppImage").display())).unwrap();
            let chemin = CString::new(autre.as_os_str().as_bytes()).unwrap();
            let lue: gio::AppInfo = unsafe { from_glib_full(g_desktop_app_info_new_from_filename(chemin.as_ptr())) };
            lue.set_as_default_for_type(SCHEMA).unwrap();
            attendu("l'appli du schéma est l'autre", || par_defaut().as_deref() == Some("autre.desktop"));
            // … mais elle lance ce fichier : pour Pécule, il n'y a alors rien à régler. Sous un autre programme, si.
            assert_eq!(vue.etat(), Etat::Indisponible);
            std::fs::write(&autre, format!("[Desktop Entry]\nType=Application\nName=Autre\nExec=true %U\nMimeType={SCHEMA};\n")).unwrap();
            assert_eq!(vue.etat(), Etat::Oui);
            attendu("l'appli du schéma est toujours l'autre", || par_defaut().as_deref() == Some("autre.desktop"));
            assert!(desinscrire(&donnees));
            assert!(!vue.la().exists());
            assert!(associations().contains(&format!("{SCHEMA}=autre.desktop")), "{}", associations());
            // Et inscrite là où une autre tient le schéma : elle ne le lui prend pas.
            inscrire(&vue).unwrap();
            assert_eq!(vue.etat(), Etat::Oui);
            assert!(associations().contains(&format!("{SCHEMA}=autre.desktop")), "{}", associations());

            // Une entrée du même nom que Pécule n'a pas écrite : ni récrite, ni retirée.
            let etrangere = "[Desktop Entry]\nType=Application\nName=Pécule\nExec=pecule %U\n";
            std::fs::write(vue.la(), etrangere).unwrap();
            assert_eq!(vue.etat(), Etat::Indisponible);
            assert!(!desinscrire(&donnees));
            assert_eq!(std::fs::read_to_string(vue.la()).unwrap(), etrangere);
            let _ = std::fs::remove_dir_all(&racine);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Les chemins de la sonde du 09/12/2026 : un signe à la fois dans le nom d'un dossier, puis tous ensemble.
    const SIGNES: [&str; 21] = [" ", "é", "$", "\"", "%", "'", "`", "\\", "&", "()", "#", ";", "=", "~", "[]", "*", "?", "|", "<>", "日本", "Mon dossier é $1 \"x\" l'été `y` (a&b);#=~[*]?"];

    #[test]
    fn porte_les_noms_que_le_bureau_cherche() {
        // Un bureau rattache une fenêtre à son entrée par le nom du programme ; l'icône et le schéma sont ceux que
        // dit le lanceur que l'outil de Tauri remplit (tauri.conf.json, tauri.linux.conf.json).
        let reglages: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        let linux: serde_json::Value = serde_json::from_str(include_str!("../tauri.linux.conf.json")).unwrap();
        let programme = reglages["mainBinaryName"].as_str().unwrap();
        assert_eq!(ENTREE, format!("{programme}.desktop"));
        assert_eq!(ICONE, format!("{programme}.png"));
        let schemas: Vec<String> = linux["plugins"]["deep-link"]["desktop"]["schemes"].as_array().unwrap().iter().map(|schema| format!("x-scheme-handler/{}", schema.as_str().unwrap())).collect();
        assert_eq!(schemas, [SCHEMA]);
        // Le modèle de ces essais est celui du dépôt, une fois rempli : mêmes clés, dans le même ordre.
        let du_depot: Vec<&str> = du_groupe(include_str!("../linux/pecule.desktop")).filter_map(nom_de).collect();
        let d_ici: Vec<&str> = du_groupe(MODELE).filter_map(nom_de).collect();
        assert_eq!(du_depot.iter().filter(|nom| !nom.starts_with("Comment[")).collect::<Vec<_>>(), d_ici.iter().filter(|nom| !nom.starts_with("Comment[")).collect::<Vec<_>>());
    }

    #[test]
    fn ecrit_la_commande_sans_guillemets_quand_rien_ne_les_exige() {
        // « xdg-open », là où il ne reconnaît pas le bureau, ne lit pas les guillemets : un chemin simple n'en a pas.
        assert_eq!(commande("/home/alex/Applications/Pecule-linux-x86_64.AppImage").as_deref(), Some("/home/alex/Applications/Pecule-linux-x86_64.AppImage %U"));
        // Un accent, un idéogramme, un signe égal : rien de réservé.
        assert_eq!(commande("/home/léa/Applis=1/日本/Pecule.AppImage").as_deref(), Some("/home/léa/Applis=1/日本/Pecule.AppImage %U"));
        // Une espace, un signe réservé : entre guillemets, et « \ » devant ce que les guillemets ne protègent pas.
        assert_eq!(commande("/home/alex/Mes applis/Pecule.AppImage").as_deref(), Some("\"/home/alex/Mes applis/Pecule.AppImage\" %U"));
        assert_eq!(commande("/home/alex/a$b/c\"d/e`f/g\\h/Pecule.AppImage").as_deref(), Some("\"/home/alex/a\\$b/c\\\"d/e\\`f/g\\\\h/Pecule.AppImage\" %U"));
        assert_eq!(commande("/home/alex/l'été/Pecule.AppImage").as_deref(), Some("\"/home/alex/l'été/Pecule.AppImage\" %U"));
    }

    #[test]
    fn passe_par_env_quand_le_chemin_porte_un_pour_cent() {
        // GIO refuse une entrée dont le programme s'écrit avec « %% » : il le cherche avant de l'avoir lu.
        assert_eq!(commande("/home/alex/100%/Pecule.AppImage").as_deref(), Some("env /home/alex/100%%/Pecule.AppImage %U"));
        assert_eq!(commande("/home/alex/100 % à moi/Pecule.AppImage").as_deref(), Some("env \"/home/alex/100 %% à moi/Pecule.AppImage\" %U"));
        assert!(!commande("/home/alex/Pecule.AppImage").unwrap().starts_with("env "));
    }

    #[test]
    fn n_ecrit_pas_un_chemin_qu_une_entree_ne_porte_pas() {
        for chemin in ["", "Pecule.AppImage", "./Pecule.AppImage", "/home/alex/a\nb/Pecule.AppImage", "/home/alex/a\tb/Pecule.AppImage", "/home/alex/a\u{7f}b/Pecule.AppImage"] {
            assert_eq!(commande(chemin), None, "{chemin:?}");
            assert_eq!(entree(MODELE, chemin), None, "{chemin:?}");
        }
    }

    #[test]
    fn relit_le_chemin_de_toute_commande_qu_elle_ecrit() {
        for signe in SIGNES {
            for chemin in [format!("/home/alex/a{signe}b/Pecule.AppImage"), format!("/home/alex/{signe}/Pé cule.AppImage"), format!("/home/alex/Pecule{signe}")] {
                let ecrite = commande(&chemin).unwrap();
                let lus = mots(&ecrite).unwrap();
                let attendus: Vec<String> = if chemin.contains('%') { vec!["env".into(), chemin.clone(), "%U".into()] } else { vec![chemin.clone(), "%U".into()] };
                assert_eq!(lus, attendus, "{ecrite}");
                // … et par la valeur écrite dans l'entrée, relue comme un bureau la lit.
                let ecrite = entree(MODELE, &chemin).unwrap();
                assert_eq!(mots(&dechaine(cle(&ecrite, "Exec").unwrap())).unwrap(), attendus, "{ecrite}");
                assert_eq!(dechaine(cle(&ecrite, "TryExec").unwrap()), chemin);
                assert_eq!(dechaine(cle(&ecrite, MARQUE).unwrap()), chemin);
                assert!(lance(&ecrite, &chemin) && la_notre(&ecrite));
            }
        }
    }

    #[test]
    fn ecrit_les_valeurs_d_une_entree() {
        // « \ » doublé dans toute valeur, par-dessus celui que la commande pose déjà.
        let ecrite = entree(MODELE, "/home/alex/a\\b $/Pecule.AppImage").unwrap();
        assert_eq!(cle(&ecrite, "Exec"), Some("\"/home/alex/a\\\\\\\\b \\\\$/Pecule.AppImage\" %U"));
        assert_eq!(cle(&ecrite, "TryExec"), Some("/home/alex/a\\\\b $/Pecule.AppImage"));
        // Une espace finale ne se distinguerait pas de la fin de la ligne : elle est dite.
        assert_eq!(chaine("/home/alex/Pecule "), "/home/alex/Pecule\\s");
        assert_eq!(dechaine("/home/alex/Pecule\\s"), "/home/alex/Pecule ");
        assert_eq!(dechaine("a\\\\b\\sc\\nd\\te\\rf"), "a\\b c\nd\te\rf");
        assert_eq!(dechaine("fin\\"), "fin\\");
    }

    #[test]
    fn fait_l_entree_du_compte_d_apres_celle_de_l_appimage() {
        let ecrite = entree(MODELE, "/home/alex/Applications/Pecule.AppImage").unwrap();
        assert_eq!(
            ecrite,
            "[Desktop Entry]\nType=Application\nName=Pécule\nComment=All your household's finances, in a vault that belongs to you\nComment[fr]=Toutes les finances de ton foyer, dans un coffre qui t'appartient\nExec=/home/alex/Applications/Pecule.AppImage %U\nTryExec=/home/alex/Applications/Pecule.AppImage\nIcon=pecule\nCategories=Office;Finance;\nTerminal=false\nStartupNotify=true\nStartupWMClass=pecule\nMimeType=x-scheme-handler/pecule;\nX-Pecule-AppImage=/home/alex/Applications/Pecule.AppImage\n"
        );
        // Refaite d'après elle-même, elle ne change pas : ni commande, ni marque en double.
        assert_eq!(entree(&ecrite, "/home/alex/Applications/Pecule.AppImage").as_deref(), Some(ecrite.as_str()));
        // Ce qui n'est pas du groupe de l'entrée n'y entre pas ; un modèle qui ne lance rien ne donne rien.
        let avec_action = format!("# en tête\n{MODELE}\n[Desktop Action Autre]\nName=Autre\nExec=autre\n");
        assert_eq!(entree(&avec_action, "/home/alex/Applications/Pecule.AppImage").as_deref(), Some(ecrite.as_str()));
        assert_eq!(entree("[Desktop Entry]\nName=Pécule\n", "/home/alex/Pecule.AppImage"), None);
        assert_eq!(entree("Exec=pecule %U\n", "/home/alex/Pecule.AppImage"), None);
    }

    /// Trois gestes, comme la coque les donne : leur nom, leur titre d'origine, et dans une langue.
    fn trois_gestes() -> Vec<Geste> {
        let geste = |nom: &str, titre: &str, fr: &str| Geste { nom: nom.to_string(), titre: titre.to_string(), titres: vec![("fr".to_string(), fr.to_string())] };
        vec![geste("recherche", "Search…", "Rechercher…"), geste("aller:/operations", "Transactions", "Opérations"), geste("synchroniser", "Sync bank accounts", "Synchroniser les banques")]
    }

    #[test]
    fn ecrit_les_gestes_de_l_entree() {
        let fichier = "/home/alex/Applications/Pecule.AppImage";
        let (sans, ecrite) = (entree(MODELE, fichier).unwrap(), entree_avec(MODELE, fichier, &trois_gestes()).unwrap());
        // Son groupe est celui de l'entrée sans geste, plus la ligne qui les nomme ; puis un groupe par geste : son
        // titre, dans chaque langue, et la commande qui relance le fichier avec son nom.
        let (groupe, suite) = ecrite.split_once("\n\n").unwrap();
        assert_eq!(format!("{groupe}\n"), sans.replace(&format!("{MARQUE}="), &format!("Actions=recherche;aller-operations;synchroniser;\n{MARQUE}=")));
        assert_eq!(
            suite,
            "[Desktop Action recherche]\nName=Search…\nName[fr]=Rechercher…\nExec=/home/alex/Applications/Pecule.AppImage --geste recherche\n\n[Desktop Action aller-operations]\nName=Transactions\nName[fr]=Opérations\nExec=/home/alex/Applications/Pecule.AppImage --geste aller:/operations\n\n[Desktop Action synchroniser]\nName=Sync bank accounts\nName[fr]=Synchroniser les banques\nExec=/home/alex/Applications/Pecule.AppImage --geste synchroniser\n"
        );
        // Refaite d'après elle-même avec les mêmes gestes, elle ne change pas ; avec d'autres, ou sans, les anciens
        // s'en vont.
        assert_eq!(entree_avec(&ecrite, fichier, &trois_gestes()).as_deref(), Some(ecrite.as_str()));
        assert_eq!(entree_avec(&ecrite, fichier, &[]).as_deref(), Some(sans.as_str()));
        let un = entree_avec(&ecrite, fichier, &trois_gestes()[1..2]).unwrap();
        assert!(un.contains("\nActions=aller-operations;\n") && un.matches("[Desktop Action ").count() == 1);
        // Elle reste celle de Pécule, pour ce fichier : son groupe se lit comme avant.
        assert!(la_notre(&ecrite) && lance(&ecrite, fichier));
        assert_eq!(cle(&ecrite, "Exec"), Some("/home/alex/Applications/Pecule.AppImage %U"));
        assert_eq!(situation(Some(&ecrite), Some(&ecrite), &[], fichier), Etat::Oui);
        // La commande d'un geste lance le fichier comme celle de l'entrée : entre guillemets, par « env ».
        let espace = entree_avec(MODELE, "/home/alex/Mes applis/Pécule.AppImage", &trois_gestes()).unwrap();
        assert!(espace.contains("\nExec=\"/home/alex/Mes applis/Pécule.AppImage\" --geste aller:/operations\n"), "{espace}");
        let pour_cent = entree_avec(MODELE, "/home/alex/100%/Pecule.AppImage", &trois_gestes()).unwrap();
        assert!(pour_cent.contains("\nExec=env /home/alex/100%%/Pecule.AppImage --geste recherche\n"), "{pour_cent}");
        // Un titre s'écrit comme toute valeur d'une entrée.
        let barre = [Geste { nom: "recherche".to_string(), titre: "Chercher \\ trouver ".to_string(), titres: Vec::new() }];
        assert!(entree_avec(MODELE, fichier, &barre).unwrap().contains("\nName=Chercher \\\\ trouver\\s\n"));
    }

    #[test]
    fn relit_les_gestes_qu_une_entree_porte() {
        let fichier = "/home/alex/Applications/Pecule.AppImage";
        // Les noms que la coque a donnés, dans l'ordre — quel que soit le chemin du fichier.
        for chemin in [fichier, "/home/alex/Mes applis/Pécule.AppImage", "/home/alex/100%/Pecule.AppImage", "/home/alex/a$b`c/Pecule.AppImage"] {
            assert_eq!(gestes_de(&entree_avec(MODELE, chemin, &trois_gestes()).unwrap()), ["recherche", "aller:/operations", "synchroniser"], "{chemin}");
        }
        assert_eq!(gestes_de(&entree(MODELE, fichier).unwrap()), Vec::<String>::new());
        // Ce qu'elle nomme sans le décrire, ou dont la commande ne remet pas de nom de geste, n'en est pas un.
        let ecrite = entree_avec(MODELE, fichier, &trois_gestes()).unwrap();
        assert_eq!(gestes_de(&ecrite.replace("Actions=recherche;", "Actions=inconnu;recherche;")), ["recherche", "aller:/operations", "synchroniser"]);
        assert_eq!(gestes_de(&ecrite.replace(" --geste recherche", " --autre recherche")), ["aller:/operations", "synchroniser"]);
        assert_eq!(gestes_de(&ecrite.replace(" --geste synchroniser", " --geste")), ["recherche", "aller:/operations"]);
        // Un groupe que l'entrée ne nomme pas n'est pas lu.
        assert_eq!(gestes_de(&ecrite.replace("Actions=recherche;aller-operations;synchroniser;", "Actions=synchroniser;")), ["synchroniser"]);
    }

    #[test]
    fn donne_a_chaque_geste_un_identifiant_d_entree() {
        assert_eq!(identifiant("recherche"), "recherche");
        assert_eq!(identifiant("aller:/"), "aller");
        assert_eq!(identifiant("aller:/operations"), "aller-operations");
        assert_eq!(identifiant("aller:/reglages/appareil"), "aller-reglages-appareil");
        // Ceux du menu de l'icône : tous différents, et rien que des lettres, des chiffres et des tirets — un
        // identifiant ne porte ni blanc ni « ; », qui les sépare.
        let noms: Vec<String> = crate::menus::du_dock(&crate::menus::ecrans()).into_iter().flatten().map(|(nom, _)| nom).collect();
        let identifiants: std::collections::HashSet<String> = noms.iter().map(|nom| identifiant(nom)).collect();
        assert_eq!(identifiants.len(), noms.len(), "{identifiants:?}");
        assert!(identifiants.iter().all(|id| !id.is_empty() && id.bytes().all(|signe| signe.is_ascii_alphanumeric() || signe == b'-')), "{identifiants:?}");
    }

    #[test]
    fn lit_les_cles_du_groupe_de_l_entree() {
        let contenu = "[Autre]\nExec=ailleurs\n[Desktop Entry]\n# Exec=en commentaire\nName = Pécule\nExec=pecule %U\n\n[Desktop Action X]\nTryExec=/x\n";
        assert_eq!(cle(contenu, "Exec"), Some("pecule %U"));
        assert_eq!(cle(contenu, "Name"), Some("Pécule"));
        assert_eq!(cle(contenu, "TryExec"), None);
        assert_eq!(cle(contenu, "Icon"), None);
    }

    #[test]
    fn lit_les_mots_d_une_commande() {
        assert_eq!(mots("pecule %U").unwrap(), ["pecule", "%U"]);
        assert_eq!(mots("  env  \"/a b/c\"   %U ").unwrap(), ["env", "/a b/c", "%U"]);
        assert_eq!(mots("'/a b/c' --x=\"y z\"").unwrap(), ["/a b/c", "--x=y z"]);
        assert_eq!(mots("/a\\ b/c").unwrap(), ["/a b/c"]);
        assert_eq!(mots("\"\" x").unwrap(), ["", "x"]);
        assert_eq!(mots("").unwrap(), Vec::<String>::new());
        // Un guillemet qui ne se referme pas : la commande ne se lit pas.
        for abimee in ["\"/a b/c %U", "'/a", "/a\\", "\"a\\"] {
            assert_eq!(mots(abimee), None, "{abimee}");
        }
    }

    #[test]
    fn reconnait_l_entree_qui_lance_ce_fichier() {
        let fichier = "/home/alex/Applications/Pecule-linux-x86_64.AppImage";
        // Celle qu'un outil d'intégration écrit : la commande seule, ou avec ce qu'elle dit lancer.
        assert!(lance(&format!("[Desktop Entry]\nName=Pécule\nExec={fichier} %U\n"), fichier));
        assert!(lance(&format!("[Desktop Entry]\nName=Pécule\nExec=\"{fichier}\" %U\nIcon=x\n"), fichier));
        assert!(lance(&format!("[Desktop Entry]\nTryExec={fichier}\nExec=autre-chose %U\n"), fichier));
        assert!(lance(&format!("[Desktop Entry]\nExec=env VAR=1 '{fichier}' %U\n"), fichier));
        // Un autre fichier, un chemin qui ne fait que commencer pareil, une entrée sans commande.
        assert!(!lance("[Desktop Entry]\nExec=/home/alex/Applications/Autre.AppImage %U\n", fichier));
        assert!(!lance(&format!("[Desktop Entry]\nExec={fichier}.old %U\n"), fichier));
        assert!(!lance("[Desktop Entry]\nName=Pécule\n", fichier));
        assert!(!lance(&format!("[Desktop Action X]\nExec={fichier}\n"), fichier));
    }

    #[test]
    fn dit_ou_en_est_le_compte() {
        let fichier = "/home/alex/Applications/Pecule.AppImage";
        let voulue = entree(MODELE, fichier).unwrap();
        // Rien dans le compte : à inscrire. L'entrée voulue : inscrite.
        assert_eq!(situation(Some(&voulue), None, &[], fichier), Etat::Non);
        assert_eq!(situation(Some(&voulue), Some(&voulue), &[], fichier), Etat::Oui);
        // La nôtre, écrite pour un autre fichier — l'appli a été déplacée — : à récrire.
        let ancienne = entree(MODELE, "/home/alex/Téléchargements/Pecule.AppImage").unwrap();
        assert_eq!(situation(Some(&voulue), Some(&ancienne), &[], fichier), Etat::Non);
        // Une entrée du même nom que Pécule n'a pas écrite : pas touchée, rien à régler.
        assert_eq!(situation(Some(&voulue), Some("[Desktop Entry]\nName=Pécule\nExec=pecule %U\n"), &[], fichier), Etat::Indisponible);
        // Ce fichier déjà rangé par un autre outil, sous un autre nom : de même, que la nôtre soit là ou non.
        let outil = vec!["[Desktop Entry]\nName=Autre\nExec=autre\n".to_string(), format!("[Desktop Entry]\nName=Pécule\nExec={fichier} %U\nTryExec={fichier}\n")];
        assert_eq!(situation(Some(&voulue), None, &outil, fichier), Etat::Indisponible);
        assert_eq!(situation(Some(&voulue), Some(&voulue), &outil, fichier), Etat::Indisponible);
        // Les entrées d'autres applis n'y changent rien.
        assert_eq!(situation(Some(&voulue), Some(&voulue), &outil[..1], fichier), Etat::Oui);
        // Un chemin qui ne s'écrit pas : rien à régler.
        assert_eq!(situation(None, None, &[], "/home/alex/a\nb/Pecule.AppImage"), Etat::Indisponible);
    }

    #[test]
    fn ecrit_sur_la_page_ou_en_est_le_compte_et_rien_s_il_n_y_a_rien_a_regler() {
        assert_eq!(dire(Etat::Oui), "document.documentElement.dataset.peculeInscription = 'oui'; window.dispatchEvent(new Event('pecule-inscription'));");
        assert!(dire(Etat::Non).contains("= 'non';"));
        assert!(dire(Etat::Indisponible).starts_with("delete document.documentElement.dataset.peculeInscription;"));
        assert_eq!((geste("oui"), geste("non"), geste("reglages"), geste("")), (Some(true), Some(false), None, None));
    }
}
