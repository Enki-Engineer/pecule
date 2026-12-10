//! Ce que la coque fait de plus quand Pécule est une AppImage — le fichier unique par lequel l'appli se donne
//! sous Linux — et ce qu'elle attend du système avant d'ouvrir sa fenêtre.
//!
//! Une AppImage se monte dans un dossier temporaire et lance son programme dans un environnement à elle : ses
//! bibliothèques passent devant celles du système (« LD_LIBRARY_PATH »), GTK, GIO et GStreamer y sont réglés sur
//! ses propres fichiers, et son dossier courant est le sien — la bibliothèque de WebKit y est retouchée pour
//! chercher ses programmes par un chemin relatif (« /usr » y devient « ././ » : « ././/lib/… », le greffon GTK de
//! l'outil de Tauri). Tout cela vaut pour la coque et sa fenêtre, et pour rien d'autre :
//!
//! - **le superviseur, Node et MySQL** tournent dans l'environnement de la personne (`environnement`), comme
//!   lancés à la main : sous celui de l'AppImage, MySQL chargerait les bibliothèques qu'elle porte pour la
//!   fenêtre avant les siennes — le chargeur lit « LD_LIBRARY_PATH » avant le dossier qu'un programme désigne ;
//! - **ce qui s'ouvre hors de l'appli** — le navigateur, le gestionnaire de fichiers — de même, et depuis le
//!   dossier du compte (`ouvrir`) : un navigateur lancé avec les bibliothèques d'une autre appli ne démarre
//!   pas toujours, et il garderait le dossier de l'AppImage monté après elle ;
//! - **la coque garde son dossier courant** : le changer ferait perdre à WebKit ses programmes.
//!
//! Les règles sont pures, sur des octets — un nom de fichier de Linux n'est pas toujours de l'Unicode —, et
//! s'essaient partout ; ce qui touche au système est sous `cfg(target_os = "linux")`.

/// Ce que le lanceur de l'AppImage et ses accroches posent pour elle seule : jamais remis à un programme lancé hors
/// d'elle, quoi qu'ils contiennent. « GTK_PATH » y mêle aux dossiers de l'AppImage ceux d'un système qui n'est pas
/// forcément celui de la personne ; « GTK_THEME » y est un thème choisi pour l'AppImage.
const A_ELLE: [&[u8]; 8] = [b"APPDIR", b"APPIMAGE", b"ARGV0", b"OWD", b"PYTHONDONTWRITEBYTECODE", b"GTK_THEME", b"GTK_PATH", b"GST_REGISTRY_REUSE_PLUGIN_SCANNER"];

/// Ce que WebKitGTK ouvre de lui-même en cours de route, par son nom, sans que le programme le demande au
/// chargement — et que l'AppImage laisse au système, puisque c'est le pilote graphique de la machine qui les
/// fournit. Un bureau les a ; un système réduit, pas toujours — et la fenêtre resterait blanche sans un mot : la
/// coque le contrôle avant d'ouvrir quoi que ce soit (`LINUX_GRAPHICS`, src/lib/desktop.ts : un test compare).
pub const GRAPHIQUES: [&str; 2] = ["libGLESv2.so.2", "libEGL.so.1"];

fn sans_barre(chemin: &[u8]) -> &[u8] {
    let mut fin = chemin.len();
    while fin > 1 && chemin[fin - 1] == b'/' {
        fin -= 1;
    }
    &chemin[..fin]
}

/// Ce chemin est-il le dossier de l'AppImage, ou dedans ? `appdir` : ce dossier, sans barre finale.
pub fn dedans(chemin: &[u8], appdir: &[u8]) -> bool {
    !appdir.is_empty() && chemin.starts_with(appdir) && (chemin.len() == appdir.len() || chemin[appdir.len()] == b'/')
}

/// L'environnement d'un programme lancé hors de l'AppImage, d'après celui de la coque : ce que l'AppImage a posé
/// pour elle en est retiré, le reste est rendu tel quel, à l'octet près.
///
/// - une variable de `A_ELLE`, ou que la coque a posée elle-même (`posees`), n'y est plus ;
/// - une variable qui ne nomme rien de l'AppImage n'est pas touchée (« DISPLAY=:0 » garde son entrée vide) ;
/// - d'une liste de dossiers qui en nomme, il reste les dossiers d'avant : ceux de l'AppImage s'en vont, et les
///   entrées vides avec eux — le lanceur colle l'ancienne valeur à la suite des siennes, même vide, et une entrée
///   vide dit « le dossier courant » au chargeur ; s'il ne reste rien, la variable n'est plus posée ;
/// - dans « XDG_DATA_DIRS », l'accroche de GTK glisse « /usr/share » à la suite du dossier de l'AppImage : il
///   s'en va avec lui. Sans cela, quelqu'un qui n'avait pas cette variable — le cas ordinaire — en aurait une qui
///   ne dit plus que « /usr/share », et les programmes lancés ne chercheraient plus dans « /usr/local/share ».
pub fn dehors(env: &[(Vec<u8>, Vec<u8>)], appdir: &[u8], posees: &[&[u8]]) -> Vec<(Vec<u8>, Vec<u8>)> {
    let appdir = sans_barre(appdir);
    let mut propre = Vec::with_capacity(env.len());
    for (nom, valeur) in env {
        if A_ELLE.contains(&nom.as_slice()) || posees.contains(&nom.as_slice()) {
            continue;
        }
        if !valeur.split(|octet| *octet == b':').any(|entree| dedans(entree, appdir)) {
            propre.push((nom.clone(), valeur.clone()));
            continue;
        }
        let mut gardees: Vec<&[u8]> = Vec::new();
        let mut suit_l_appimage = false;
        for entree in valeur.split(|octet| *octet == b':') {
            if dedans(entree, appdir) {
                suit_l_appimage = true;
            } else if !entree.is_empty() {
                let glissee = suit_l_appimage && nom == b"XDG_DATA_DIRS" && sans_barre(entree) == b"/usr/share";
                suit_l_appimage = false;
                if !glissee {
                    gardees.push(entree);
                }
            }
        }
        if !gardees.is_empty() {
            propre.push((nom.clone(), gardees.join(&b':')));
        }
    }
    propre
}

/// Le chemin du dossier où l'AppImage est montée se lit-il partout dans l'appli ? Le lanceur nomme ce dossier
/// d'après les six premiers octets du nom de son fichier : rangé sous « Mon Pécule.AppImage », le « é » y est coupé
/// en deux et le chemin n'est plus de l'Unicode. La coque s'en accommode, pas Node, qui ne lit un chemin qu'en
/// Unicode : le superviseur ne trouverait pas son propre fichier.
pub fn lisible(appdir: &[u8]) -> bool {
    std::str::from_utf8(appdir).is_ok()
}

/// Celles des bibliothèques attendues que le système n'ouvre pas.
pub fn manquantes<'a>(attendues: &[&'a str], ouvre: impl Fn(&str) -> bool) -> Vec<&'a str> {
    attendues.iter().copied().filter(|nom| !ouvre(nom)).collect()
}

/// Un chemin tel que le noyau l'écrit dans sa table des montages : une espace, une tabulation, un saut de ligne et
/// une barre oblique inverse y sont dits par leur code, en octal (« \040 ») — le reste à l'octet près.
fn de_la_table(ecrit: &[u8]) -> Vec<u8> {
    let mut chemin = Vec::with_capacity(ecrit.len());
    let mut reste = ecrit;
    while let Some((&octet, suite)) = reste.split_first() {
        let code = (octet == b'\\' && suite.len() >= 3 && suite[..3].iter().all(|chiffre| (b'0'..=b'7').contains(chiffre)))
            .then(|| suite[..3].iter().fold(0u32, |code, chiffre| code * 8 + u32::from(chiffre - b'0')))
            .and_then(|code| u8::try_from(code).ok());
        match code {
            Some(code) => {
                chemin.push(code);
                reste = &suite[3..];
            }
            None => {
                chemin.push(octet);
                reste = suite;
            }
        }
    }
    chemin
}

/// Ce dossier est-il, dans la table des montages du noyau (« /proc/self/mountinfo »), celui où un système de
/// fichiers FUSE est monté ? C'est ce que fait le lanceur d'une AppImage : il monte son fichier sur le dossier qu'il
/// annonce (relevé le 10/12/2026 : « … / /tmp/.mount_Pé\040cuXXXXXX ro,nosuid,nodev,relatime - fuse.Pé\040cule.AppImage
/// Pé\040cule.AppImage ro,… »). Le cinquième champ d'une ligne est le dossier, et le type suit le tiret seul ; le
/// dernier montage posé sur un dossier est celui qu'on y voit.
pub fn monte_par_fuse(table: &[u8], dossier: &[u8]) -> bool {
    let dossier = sans_barre(dossier);
    let mut genre: Option<&[u8]> = None;
    for ligne in table.split(|octet| *octet == b'\n') {
        let mut champs = ligne.split(|octet| *octet == b' ');
        if champs.nth(4).is_some_and(|point| de_la_table(point) == dossier) {
            genre = champs.skip_while(|champ| *champ != b"-".as_slice()).nth(1);
        }
    }
    genre.is_some_and(|genre| genre == b"fuse" || genre.starts_with(b"fuse."))
}

/// Ces octets commencent-ils comme une AppImage ? Un programme de Linux (ELF) dont l'en-tête porte la marque du
/// format : « AI », puis 2 — ce que l'appli contrôle avant de mettre quoi que ce soit à la place de son fichier.
pub fn est_une_appimage(octets: &[u8]) -> bool {
    octets.len() > 11 && octets.starts_with(b"\x7fELF") && &octets[8..11] == b"AI\x02"
}

#[cfg(target_os = "linux")]
pub use systeme::*;

#[cfg(target_os = "linux")]
mod systeme {
    use std::ffi::OsString;
    use std::os::unix::ffi::{OsStrExt, OsStringExt};
    use std::path::{Path, PathBuf};
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::OnceLock;

    use gtk::prelude::*;
    use gtk::{gdk, gio, glib};

    use super::{dedans, dehors, sans_barre};

    /// Le code de sortie de la coque quand le système n'ouvre pas une des bibliothèques de `GRAPHIQUES`.
    pub const SANS_GRAPHIQUE: i32 = 3;

    /// Le registre des greffons de GStreamer, quand c'est la coque qui l'a posé (`preparer`).
    const REGISTRE: &str = "GST_REGISTRY_1_0";
    static REGISTRE_POSE: AtomicBool = AtomicBool::new(false);

    /// Le dossier où l'AppImage est montée, si la coque tourne dans une AppImage : son lanceur le dit
    /// (« APPDIR »), et le programme est bien dedans — lancée d'un terminal qu'une autre AppImage a ouvert, la
    /// coque hériterait du sien.
    pub fn montee() -> Option<&'static [u8]> {
        static MONTEE: OnceLock<Option<Vec<u8>>> = OnceLock::new();
        MONTEE
            .get_or_init(|| {
                let dit = std::env::var_os("APPDIR")?.into_vec();
                let dit = sans_barre(&dit).to_vec();
                let programme = std::env::current_exe().ok()?;
                (dit.first() == Some(&b'/') && dedans(programme.as_os_str().as_bytes(), &dit)).then_some(dit)
            })
            .as_deref()
    }

    /// Un dossier que dit une variable : rien si elle est vide ou ne dit pas un chemin entier.
    pub fn dossier_dit(nom: &str) -> Option<PathBuf> {
        std::env::var_os(nom).map(PathBuf::from).filter(|dossier| dossier.is_absolute())
    }

    /// Le dossier que Pécule tient dans le cache du compte : le registre de GStreamer de l'AppImage y est.
    fn cache_du_compte() -> Option<PathBuf> {
        Some(dossier_dit("XDG_CACHE_HOME").or_else(|| Some(dossier_dit("HOME")?.join(".cache")))?.join("pecule"))
    }

    /// Le nom du registre de GStreamer dans ce dossier.
    const FICHIER_DU_REGISTRE: &str = "gstreamer.bin";

    /// Retire du cache du compte le registre de GStreamer que l'AppImage y tient (`preparer`), et son dossier s'il
    /// ne porte rien d'autre : pour qui retire l'appli de son compte (« --desinscrire », `inscription::retirer`).
    pub fn oublier_le_registre() {
        if let Some(dossier) = cache_du_compte() {
            let _ = std::fs::remove_file(dossier.join(FICHIER_DU_REGISTRE));
            let _ = std::fs::remove_dir(dossier);
        }
    }

    /// Le nom sous lequel la coque relance son fichier : le lanceur en tire celui du dossier où il le monte.
    const NOM_SUR: &str = "Pecule";
    /// Posée par la coque sur le lancement qu'elle refait, pour ne le refaire qu'une fois.
    const RELANCEE: &str = "PECULE_APPIMAGE_RELANCEE";

    /// Le fichier d'où l'appli tourne : son AppImage, que son lanceur a montée. Le lanceur le dit (« APPIMAGE »), mais
    /// une variable se reçoit en héritage : l'appli dépliée dans un dossier et lancée d'un terminal qu'une autre
    /// AppImage a ouvert tiendrait le fichier de celle-ci pour le sien — et c'est ce fichier qu'elle relance, inscrit
    /// au menu des applications et remplace par une version plus récente. Il n'est donc cru que si le dossier de
    /// l'appli est bien celui où un lanceur a monté son fichier (`monte_par_fuse`), ce que le noyau dit. Lancée
    /// dépliée — par son « AppRun », ou par le lanceur à qui l'on demande de la déplier d'abord
    /// (« --appimage-extract-and-run » : il pose « APPIMAGE » aussi, sans rien monter, relevé le 10/12/2026) —,
    /// l'appli n'a pas de fichier à elle. Lu une fois, au premier appel.
    pub fn fichier() -> Option<&'static Path> {
        static FICHIER: OnceLock<Option<PathBuf>> = OnceLock::new();
        FICHIER
            .get_or_init(|| {
                // Le noyau écrit le chemin tel qu'il est, liens suivis : le dossier annoncé se compare de même.
                let appdir = Path::new(std::ffi::OsStr::from_bytes(montee()?)).canonicalize().ok()?;
                let table = std::fs::read("/proc/self/mountinfo").ok()?;
                if !super::monte_par_fuse(&table, appdir.as_os_str().as_bytes()) {
                    return None;
                }
                dossier_dit("APPIMAGE").filter(|fichier| fichier.is_file())
            })
            .as_deref()
    }

    /// Remplace le programme, sur place, par un lancement de ce fichier : même numéro, même sortie, et qui l'avait
    /// lancé n'y voit rien. L'environnement est celui d'avant l'AppImage, le dossier celui d'où on l'avait lancée,
    /// et le nom un nom sûr (`NOM_SUR`). Ce que le programme tenait du montage en cours n'est pas remis au suivant —
    /// le lanceur garde son fichier monté tant qu'un programme tient ce qu'il lui a ouvert, et ce dossier resterait
    /// monté aussi longtemps que l'appli. Ne rend la main que si le remplacement n'a pas eu lieu : tout est alors
    /// comme avant.
    fn relancer(fichier: &Path, arguments: impl IntoIterator<Item = OsString>, propre: Vec<(OsString, OsString)>) {
        use std::os::raw::c_int;
        use std::os::unix::process::CommandExt;
        extern "C" {
            fn fcntl(descripteur: c_int, commande: c_int, ...) -> c_int;
            fn signal(signal: c_int, traitement: usize) -> usize;
        }
        const F_GETFD: c_int = 1;
        const F_SETFD: c_int = 2;
        const FD_CLOEXEC: c_int = 1;
        const SIGPIPE: c_int = 13;
        const SIG_IGN: usize = 1;

        let Ok(ici) = std::env::current_dir() else { return };
        // Tout ce que le programme tient d'ouvert, hors son entrée et ses deux sorties, se ferme au remplacement.
        let mut fermes: Vec<c_int> = Vec::new();
        if let Ok(ouverts) = std::fs::read_dir("/proc/self/fd") {
            for descripteur in ouverts.flatten().filter_map(|entree| entree.file_name().to_str()?.parse::<c_int>().ok()).filter(|descripteur| *descripteur > 2) {
                let reglages = unsafe { fcntl(descripteur, F_GETFD) };
                if reglages >= 0 && reglages & FD_CLOEXEC == 0 && unsafe { fcntl(descripteur, F_SETFD, reglages | FD_CLOEXEC) } == 0 {
                    fermes.push(descripteur);
                }
            }
        }
        let la = dossier_dit("OWD").filter(|dossier| dossier.is_dir()).unwrap_or_else(|| PathBuf::from("/"));
        if std::env::set_current_dir(&la).is_ok() {
            let erreur = std::process::Command::new(fichier).arg0(NOM_SUR).args(arguments).env_clear().envs(propre).env(RELANCEE, "1").exec();
            eprintln!("Pécule : son fichier ne se relance pas ({erreur}).");
        }
        // Le remplacement n'a pas eu lieu : la coque continue là où elle est, comme si de rien n'était — son
        // dossier courant, que WebKit attend ; ce qu'elle tenait d'ouvert, par quoi le fichier reste monté pour les
        // programmes qu'elle lancera ; et une écriture dans un tuyau fermé, qui redevient une erreur (Rust l'avait
        // réglé ainsi, la tentative de remplacement l'a défait).
        let _ = std::env::set_current_dir(ici);
        for descripteur in fermes {
            let reglages = unsafe { fcntl(descripteur, F_GETFD) };
            if reglages >= 0 {
                unsafe { fcntl(descripteur, F_SETFD, reglages & !FD_CLOEXEC) };
            }
        }
        unsafe { signal(SIGPIPE, SIG_IGN) };
    }

    /// À faire en tout premier, avant tout fil d'exécution : montée dans un dossier dont le chemin ne se lit pas
    /// partout (`lisible`), l'AppImage est lancée de nouveau, sous un nom sûr — même fichier, mêmes arguments
    /// (`relancer`). Une seule fois : si le second chemin ne se lit pas mieux (un dossier temporaire au nom abîmé),
    /// l'appli continue, et son écran dit ce qui ne démarre pas.
    pub fn relancer_au_besoin() {
        let deja = std::env::var_os(RELANCEE).is_some();
        std::env::remove_var(RELANCEE);
        let Some(appdir) = montee() else { return };
        if deja || super::lisible(appdir) {
            return;
        }
        let (Some(fichier), Some(propre)) = (fichier(), environnement()) else { return };
        relancer(fichier, std::env::args_os().skip(1), propre);
    }

    /// Le fichier voisin par lequel passe ce qui s'écrit à la place de celui de l'appli : même dossier, donc même
    /// volume, et un nom que les bureaux ne montrent pas.
    fn voisin(fichier: &Path, suite: &str) -> Option<PathBuf> {
        let mut nom = OsString::from(".");
        nom.push(fichier.file_name()?);
        nom.push(suite);
        Some(fichier.with_file_name(nom))
    }

    /// Le fichier que l'appli peut remplacer elle-même par une version plus récente : le sien (`fichier`), encore
    /// à sa place — on a pu le déplacer ou le renommer pendant qu'elle est ouverte —, dans un dossier où le compte
    /// écrit — un fichier s'y crée, et en repart aussitôt. À demander avant d'arrêter quoi que ce soit : rangée dans
    /// un dossier du système, sur un disque en lecture seule, ou lancée dépliée, l'appli le dit et ne touche à rien.
    pub fn remplacable() -> Option<&'static Path> {
        let fichier = fichier().filter(|fichier| fichier.is_file())?;
        let essai = voisin(fichier, &format!(".essai-{}", std::process::id()))?;
        let cree = std::fs::OpenOptions::new().write(true).create_new(true).open(&essai).is_ok();
        let _ = std::fs::remove_file(&essai);
        cree.then_some(fichier)
    }

    /// Met ces octets à la place du fichier de l'appli, d'une pièce : écrits dans un fichier voisin, aux droits du
    /// fichier en place, remis au disque, puis mis à sa place. Le fichier d'avant n'est jamais à moitié récrit — il
    /// est là, entier, jusqu'à l'instant où le nouveau prend son nom —, et l'appli ouverte ne perd rien : le lanceur
    /// qui l'a monté le tient ouvert. Rien n'est écrit si ce n'est pas une AppImage (`est_une_appimage`) : la
    /// signature dit de qui viennent les octets, pas ce qu'ils sont.
    pub fn remplacer(fichier: &Path, octets: &[u8]) -> std::io::Result<()> {
        use std::io::Write;
        use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};
        if !super::est_une_appimage(octets) {
            return Err(std::io::Error::new(std::io::ErrorKind::InvalidData, "ce qui a été téléchargé n'est pas une AppImage"));
        }
        let droits = std::fs::metadata(fichier)?.permissions().mode() & 0o777;
        let neuf = voisin(fichier, ".maj").ok_or_else(|| std::io::Error::new(std::io::ErrorKind::InvalidInput, "le fichier de l'appli n'a pas de nom"))?;
        // Ce qu'une mise à jour coupée aurait laissé là.
        let _ = std::fs::remove_file(&neuf);
        let pose = (|| {
            let mut ecrit = std::fs::OpenOptions::new().write(true).create_new(true).mode(0o600).open(&neuf)?;
            ecrit.write_all(octets)?;
            ecrit.set_permissions(std::fs::Permissions::from_mode(droits))?;
            ecrit.sync_all()?;
            drop(ecrit);
            std::fs::rename(&neuf, fichier)
        })();
        if pose.is_err() {
            let _ = std::fs::remove_file(&neuf);
            return pose;
        }
        // Le nom neuf est remis au disque avec son dossier : une coupure de courant ne rend pas l'ancien fichier.
        if let Some(dossier) = fichier.parent().and_then(|dossier| std::fs::File::open(dossier).ok()) {
            let _ = dossier.sync_all();
        }
        Ok(())
    }

    /// L'appli vient de remplacer son fichier : en s'en allant, elle se rouvrira d'elle-même (`rouvrir`).
    static A_ROUVRIR: AtomicBool = AtomicBool::new(false);

    pub fn rouvrir_en_quittant() {
        A_ROUVRIR.store(true, Ordering::SeqCst);
    }

    pub fn a_rouvrir() -> bool {
        A_ROUVRIR.load(Ordering::SeqCst)
    }

    /// Rouvre l'appli depuis son fichier, qui vient d'être remplacé : le dernier geste d'une mise à jour, une fois
    /// le serveur et la base arrêtés et l'appli prête à s'en aller. Le programme est remplacé sur place
    /// (`relancer`), il n'en lance pas un autre avant de partir : la nouvelle appli arriverait pendant que
    /// l'ancienne tient encore le verrou du dossier des données, lui « rendrait la main » et s'en irait — et elle
    /// naîtrait dans l'environnement de l'ancienne AppImage, dont le dossier n'est plus. Elle ne garde de la ligne
    /// de commande que ce qui dit où l'appli travaille (`instance::a_garder`) : ce que ce lancement portait — une
    /// adresse, des fichiers — a déjà été remis. Rend la main si le remplacement n'a pas eu lieu.
    pub fn rouvrir() {
        let (Some(fichier), Some(propre)) = (fichier(), environnement()) else { return };
        let arguments: Vec<OsString> = std::env::args_os().skip(1).collect();
        relancer(fichier, crate::instance::a_garder(&arguments), propre);
    }

    /// À faire avant tout fil d'exécution et toute fenêtre : ce que le lanceur de l'AppImage a réglé pour la coque
    /// et qui ne lui va pas. Hors d'une AppImage, rien.
    ///
    /// - **Le thème.** L'accroche de GTK impose « Adwaita », clair ou sombre d'après une lecture du bureau faite
    ///   une fois, au lancement (« GTK_THEME »). La fenêtre de Pécule suit le thème de la session et son passage
    ///   du clair au sombre (`linux::theme_de_gtk`, `tenir_l_allure`) : imposé, il ne bougerait plus. La coque le
    ///   retire, sauf si la personne l'a voulu (« APPIMAGE_GTK_THEME », que l'accroche lit).
    /// - **Le registre de GStreamer.** GStreamer note dans un fichier du compte les greffons qu'il a trouvés. Celui
    ///   de l'AppImage y écrirait les siens, à l'adresse d'un dossier qui change à chaque lancement, à la place de
    ///   ceux du système : toute autre appli les chercherait de nouveau à son lancement, et Pécule au sien. Il a
    ///   donc son fichier à lui, dans le cache du compte — dans le dossier de la recette quand c'en est une —,
    ///   sauf si la personne en a déjà désigné un.
    pub fn preparer(dossier_recette: Option<&Path>) {
        if montee().is_none() {
            return;
        }
        if std::env::var_os("APPIMAGE_GTK_THEME").is_none() {
            std::env::remove_var("GTK_THEME");
        }
        if std::env::var_os(REGISTRE).is_none() && std::env::var_os("GST_REGISTRY").is_none() {
            let cache = dossier_recette.map(Path::to_path_buf).or_else(cache_du_compte);
            if let Some(dossier) = cache.filter(|dossier| std::fs::create_dir_all(dossier).is_ok()) {
                std::env::set_var(REGISTRE, dossier.join(FICHIER_DU_REGISTRE));
                REGISTRE_POSE.store(true, Ordering::SeqCst);
            }
        }
    }

    /// Les pièces de l'appli — Node, MySQL, Pécule — telles que la fabrication les pose dans l'AppImage : à côté
    /// du programme, hors de ce que l'outil de Tauri range et retouche (`buildLinux`, bureau/fabriquer.mjs). Rien
    /// si le programme n'est pas rangé ainsi — compilé pour un essai, il les reçoit par des variables.
    pub fn pieces() -> Option<PathBuf> {
        let pieces = std::env::current_exe().ok()?.parent()?.parent()?.join("lib").join("pecule");
        pieces.is_dir().then_some(pieces)
    }

    /// L'environnement à donner à un programme que la coque lance hors de l'AppImage (`dehors`) ; rien quand la
    /// coque n'est pas dans une AppImage — le sien convient.
    pub fn environnement() -> Option<Vec<(OsString, OsString)>> {
        let appdir = montee()?;
        let env: Vec<(Vec<u8>, Vec<u8>)> = std::env::vars_os().map(|(nom, valeur)| (nom.into_vec(), valeur.into_vec())).collect();
        let posees: &[&[u8]] = if REGISTRE_POSE.load(Ordering::SeqCst) { &[REGISTRE.as_bytes()] } else { &[] };
        Some(dehors(&env, appdir, posees).into_iter().map(|(nom, valeur)| (OsString::from_vec(nom), OsString::from_vec(valeur))).collect())
    }

    /// Le temps d'un lancement, la coque quitte le dossier de l'AppImage pour celui du compte : un programme lancé
    /// naît dans le dossier de celui qui le lance, et GIO n'offre pas d'en choisir un autre. Elle y revient
    /// aussitôt — WebKit y cherche ses programmes. Tout se passe sur le fil de la fenêtre, d'où WebKit lance les
    /// siens : il n'en lance aucun entre-temps.
    struct Ailleurs(Option<PathBuf>);
    impl Ailleurs {
        fn aller() -> Self {
            if montee().is_none() {
                return Self(None);
            }
            let Ok(ici) = std::env::current_dir() else { return Self(None) };
            let la = dossier_dit("HOME").filter(|maison| maison.is_dir()).unwrap_or_else(|| PathBuf::from("/"));
            Self(std::env::set_current_dir(la).is_ok().then_some(ici))
        }
    }
    impl Drop for Ailleurs {
        fn drop(&mut self) {
            if let Some(ici) = self.0.take() {
                let _ = std::env::set_current_dir(ici);
            }
        }
    }

    /// Ouvre une adresse — du Web, d'un courriel, d'un dossier — dans l'appli que la personne a choisie pour elle.
    /// Par GIO, que la fenêtre charge déjà : aucun outil à trouver sur la machine (« xdg-open » n'est pas partout),
    /// et le bureau apprend d'où vient la demande — c'est ce qui lui fait passer le navigateur devant, là où il
    /// ne laisse passer que ce qui vient d'un geste. À appeler sur le fil de la fenêtre.
    pub fn ouvrir(adresse: &str) -> Result<(), String> {
        let contexte: gio::AppLaunchContext = match gdk::Display::default().and_then(|affichage| affichage.app_launch_context()) {
            Some(contexte) => contexte.upcast(),
            None => gio::AppLaunchContext::new(),
        };
        if let Some(propre) = environnement() {
            // Le contexte part de l'environnement de la coque : ce qui n'est pas à remettre en sort, le reste y
            // prend sa valeur d'avant l'AppImage.
            for (nom, _) in std::env::vars_os() {
                if !propre.iter().any(|(garde, _)| *garde == nom) {
                    contexte.unsetenv(&nom);
                }
            }
            for (nom, valeur) in &propre {
                contexte.setenv(nom, valeur);
            }
        }
        let _ailleurs = Ailleurs::aller();
        gio::AppInfo::launch_default_for_uri(adresse, Some(&contexte)).map_err(|erreur| erreur.to_string())
    }

    /// L'adresse d'un dossier, telle que GIO l'ouvre dans le gestionnaire de fichiers.
    pub fn adresse_de(dossier: &Path) -> String {
        gio::File::for_path(dossier).uri().to_string()
    }

    /// Le jour et l'heure de l'ordinateur, tels qu'ils s'écrivent dans un nom de dossier (« 2026-12-04 21h07 ») :
    /// demandés à GLib, dans le fuseau de la session — « /bin/date » n'est pas sur toute machine.
    pub fn maintenant() -> String {
        glib::DateTime::now_local().ok().and_then(|instant| instant.format("%Y-%m-%d %Hh%M").ok()).map(|ecrit| ecrit.to_string()).unwrap_or_default()
    }

    /// Le système ouvre-t-il cette bibliothèque, comme WebKit la demandera ?
    pub fn s_ouvre(nom: &str) -> bool {
        extern "C" {
            fn dlopen(nom: *const std::os::raw::c_char, mode: std::os::raw::c_int) -> *mut std::os::raw::c_void;
        }
        /// « RTLD_LAZY » : la bibliothèque est chargée, ses fonctions ne sont résolues qu'à l'usage.
        const PARESSEUX: std::os::raw::c_int = 1;
        let Ok(nom) = std::ffi::CString::new(nom) else { return false };
        // Elle reste chargée : WebKit la demandera de toute façon.
        !unsafe { dlopen(nom.as_ptr(), PARESSEUX) }.is_null()
    }

    /// Une annonce avant toute fenêtre de l'appli — il lui manque de quoi en ouvrir une — : une fenêtre de GTK, à
    /// un seul bouton, nommé par la coque. Rend la main quand on l'a fermée.
    pub fn annoncer(titre: &str, message: &str, bouton: &str) {
        if gtk::init().is_err() {
            return;
        }
        let annonce = gtk::MessageDialog::new(None::<&gtk::Window>, gtk::DialogFlags::MODAL, gtk::MessageType::Error, gtk::ButtonsType::None, message);
        annonce.set_title(titre);
        annonce.add_button(bouton, gtk::ResponseType::Close);
        annonce.run();
        annonce.close();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn env(lignes: &[(&str, &str)]) -> Vec<(Vec<u8>, Vec<u8>)> {
        lignes.iter().map(|(nom, valeur)| (nom.as_bytes().to_vec(), valeur.as_bytes().to_vec())).collect()
    }
    fn lu(env: &[(Vec<u8>, Vec<u8>)], nom: &str) -> Option<String> {
        env.iter().find(|(n, _)| n == nom.as_bytes()).map(|(_, valeur)| String::from_utf8_lossy(valeur).into_owned())
    }

    const A: &str = "/tmp/.mount_PeculeAbCdEf";

    #[test]
    fn un_chemin_est_dans_l_appimage_ou_n_y_est_pas() {
        let a = A.as_bytes();
        assert!(dedans(a, a));
        assert!(dedans(format!("{A}/usr/lib").as_bytes(), a));
        // L'accroche de GTK écrit deux barres.
        assert!(dedans(format!("{A}//usr/share/glib-2.0/schemas").as_bytes(), a));
        // Un dossier voisin au nom plus long n'est pas dedans, ni un chemin qui ne fait que le citer.
        assert!(!dedans(format!("{A}2/usr/lib").as_bytes(), a));
        assert!(!dedans(format!("/home/alex{A}").as_bytes(), a));
        assert!(!dedans(b"/usr/lib", a));
        assert!(!dedans(b"", a));
        // Sans dossier d'AppImage, rien n'y est.
        assert!(!dedans(b"/usr/lib", b""));
    }

    #[test]
    fn un_programme_lance_dehors_retrouve_l_environnement_d_avant_l_appimage() {
        // Ce que le lanceur et ses accroches écrivent (relevé dans l'AppImage fabriquée par l'outil de Tauri, le
        // 09/12/2026), autour de ce que la personne avait.
        let avant = env(&[
            ("HOME", "/home/alex"),
            ("DISPLAY", ":0"),
            ("DBUS_SESSION_BUS_ADDRESS", "unix:path=/run/user/1000/bus"),
            ("APPDIR", A),
            ("APPIMAGE", "/home/alex/Applications/Pecule-linux-x86_64.AppImage"),
            ("ARGV0", "./Pecule-linux-x86_64.AppImage"),
            ("OWD", "/home/alex/Applications"),
            ("LD_LIBRARY_PATH", &format!("{A}/usr/lib/:{A}/usr/lib/i386-linux-gnu/:{A}/usr/lib/x86_64-linux-gnu/:{A}/usr/lib32/:{A}/usr/lib64/:{A}/lib/:{A}/lib/i386-linux-gnu/:{A}/lib/x86_64-linux-gnu/:{A}/lib32/:{A}/lib64/:")),
            ("PATH", &format!("{A}/usr/bin/:{A}/usr/sbin/:{A}/usr/games/:{A}/bin/:{A}/sbin/:/home/alex/.local/bin:/usr/local/bin:/usr/bin:/bin")),
            ("PYTHONHOME", &format!("{A}/usr/")),
            ("PYTHONDONTWRITEBYTECODE", "1"),
            ("XDG_DATA_DIRS", &format!("{A}/usr/share/:{A}/usr/share:/usr/share:/usr/share/gnome:/usr/local/share:/usr/share")),
            ("GSETTINGS_SCHEMA_DIR", &format!("{A}//usr/share/glib-2.0/schemas")),
            ("GTK_DATA_PREFIX", A),
            ("GTK_EXE_PREFIX", &format!("{A}//usr")),
            ("GTK_PATH", &format!("{A}//usr/lib/gtk-3.0")),
            ("GTK_THEME", "Adwaita:dark"),
            ("GIO_MODULE_DIR", &format!("{A}//usr/lib/gio/modules")),
            ("GDK_PIXBUF_MODULE_FILE", &format!("{A}//usr/lib/gdk-pixbuf-2.0/2.10.0/loaders.cache")),
            ("GST_PLUGIN_SYSTEM_PATH_1_0", &format!("{A}/usr/lib/gstreamer-1.0")),
            ("GST_REGISTRY_REUSE_PLUGIN_SCANNER", "no"),
            ("GST_REGISTRY_1_0", "/home/alex/.cache/pecule/gstreamer.bin"),
        ]);
        let apres = dehors(&avant, A.as_bytes(), &[b"GST_REGISTRY_1_0"]);
        // Ce qui n'est pas de l'AppImage est rendu tel quel, entrée vide comprise.
        assert_eq!(lu(&apres, "HOME").as_deref(), Some("/home/alex"));
        assert_eq!(lu(&apres, "DISPLAY").as_deref(), Some(":0"));
        assert_eq!(lu(&apres, "DBUS_SESSION_BUS_ADDRESS").as_deref(), Some("unix:path=/run/user/1000/bus"));
        // Les listes retrouvent ce qu'elles disaient avant.
        assert_eq!(lu(&apres, "PATH").as_deref(), Some("/home/alex/.local/bin:/usr/local/bin:/usr/bin:/bin"));
        assert_eq!(lu(&apres, "XDG_DATA_DIRS").as_deref(), Some("/usr/share/gnome:/usr/local/share:/usr/share"));
        // Ce qui n'existait pas avant n'existe plus.
        for nom in ["APPDIR", "APPIMAGE", "ARGV0", "OWD", "LD_LIBRARY_PATH", "PYTHONHOME", "PYTHONDONTWRITEBYTECODE", "GSETTINGS_SCHEMA_DIR", "GTK_DATA_PREFIX", "GTK_EXE_PREFIX", "GTK_PATH", "GTK_THEME", "GIO_MODULE_DIR", "GDK_PIXBUF_MODULE_FILE", "GST_PLUGIN_SYSTEM_PATH_1_0", "GST_REGISTRY_REUSE_PLUGIN_SCANNER", "GST_REGISTRY_1_0"] {
            assert_eq!(lu(&apres, nom), None, "{nom}");
        }
        // Rien de ce qui reste ne nomme le dossier de l'AppImage.
        for (nom, valeur) in &apres {
            assert!(!String::from_utf8_lossy(valeur).contains(A), "{}", String::from_utf8_lossy(nom));
        }
    }

    #[test]
    fn qui_n_avait_pas_de_dossiers_de_donnees_n_en_a_pas_davantage() {
        // Sans « XDG_DATA_DIRS », un programme cherche dans « /usr/local/share » puis « /usr/share » : la variable
        // que l'accroche a fabriquée ne doit pas lui en laisser une qui ne dit que le second.
        let avant = env(&[("XDG_DATA_DIRS", &format!("{A}/usr/share/:{A}/usr/share:/usr/share:"))]);
        assert_eq!(lu(&dehors(&avant, A.as_bytes(), &[]), "XDG_DATA_DIRS"), None);
        // Mais un « /usr/share » que la personne avait mis en tête de sa liste y reste.
        let avant = env(&[("XDG_DATA_DIRS", &format!("{A}/usr/share/:{A}/usr/share:/usr/share:/usr/share:/opt/share"))]);
        assert_eq!(lu(&dehors(&avant, A.as_bytes(), &[]), "XDG_DATA_DIRS").as_deref(), Some("/usr/share:/opt/share"));
        // Ailleurs que dans cette variable, « /usr/share » n'a rien de particulier.
        let avant = env(&[("AUTRE", &format!("{A}/usr/share:/usr/share"))]);
        assert_eq!(lu(&dehors(&avant, A.as_bytes(), &[]), "AUTRE").as_deref(), Some("/usr/share"));
    }

    #[test]
    fn l_environnement_se_lit_a_l_octet_pres() {
        // Un nom de dossier qui n'est pas de l'Unicode — un compte créé sous un autre codage — passe tel quel.
        let maison = vec![b'/', b'h', 0xe9, b'l', b'o'];
        let avant = vec![(b"HOME".to_vec(), maison.clone()), (b"LD_LIBRARY_PATH".to_vec(), [A.as_bytes(), b"/usr/lib:", maison.as_slice(), b"/lib"].concat())];
        let apres = dehors(&avant, A.as_bytes(), &[]);
        assert_eq!(apres[0].1, maison);
        assert_eq!(apres[1].1, [maison.as_slice(), b"/lib"].concat());
        // Le dossier de l'AppImage donné avec sa barre finale est le même dossier.
        let avant = env(&[("LD_LIBRARY_PATH", &format!("{A}/usr/lib:/opt/lib"))]);
        assert_eq!(lu(&dehors(&avant, format!("{A}/").as_bytes(), &[]), "LD_LIBRARY_PATH").as_deref(), Some("/opt/lib"));
    }

    #[test]
    fn un_dossier_de_montage_au_nom_coupe_ne_se_lit_pas_partout() {
        // Le lanceur garde six octets du nom du fichier : « Pecule-linux-x86_64.AppImage » donne « Pecule ».
        assert!(lisible(A.as_bytes()));
        // « Pé cule.AppImage » : l'accent et l'espace tiennent dans les six octets, le chemin reste de l'Unicode.
        assert!(lisible("/tmp/.mount_Pé cuAbCdEf".as_bytes()));
        // « Mon Pécule.AppImage » : le sixième octet est la première moitié du « é ».
        let coupe = [b"/tmp/.mount_Mon P".as_slice(), &[0xc3], b"AbCdEf"].concat();
        assert_eq!(&"Mon Pécule.AppImage".as_bytes()[..6], &coupe[12..18]);
        assert!(!lisible(&coupe));
    }

    #[test]
    fn reconnait_le_dossier_ou_un_lanceur_a_monte_son_fichier() {
        // Telle que le noyau l'écrit (relevé le 10/12/2026) : l'espace du nom y est dite par son code.
        let table = "224 166 0:69 / / rw,relatime - overlay overlay rw\n\
            226 224 0:78 / /proc rw,nosuid,nodev,noexec,relatime - proc proc rw\n\
            179 224 0:71 / /tmp/.mount_Pé\\040cunAGKcA ro,nosuid,nodev,relatime - fuse.Pé\\040cule.AppImage Pé\\040cule.AppImage ro,user_id=1000,group_id=1000\n\
            180 224 0:72 / /tmp/.mount_PeculeAbCdEf ro,nosuid,nodev,relatime shared:12 master:3 - fuse Pecule ro,user_id=1000,group_id=1000\n\
            181 224 0:73 / /tmp/deplie rw,relatime - tmpfs tmpfs rw\n\
            182 224 8:17 / /media/disque rw,relatime - fuseblk /dev/sdb1 rw\n";
        let monte = |dossier: &str| monte_par_fuse(table.as_bytes(), dossier.as_bytes());
        assert!(monte("/tmp/.mount_Pé cunAGKcA"));
        assert!(monte("/tmp/.mount_Pé cunAGKcA/"));
        // Des champs de plus avant le tiret, et un type sans rien à sa suite.
        assert!(monte("/tmp/.mount_PeculeAbCdEf"));
        // Un dossier déplié, même posé sur un montage à lui, n'est pas le fichier monté par son lanceur ; ni un
        // disque dont le pilote passe par FUSE.
        assert!(!monte("/tmp/deplie"));
        assert!(!monte("/media/disque"));
        // Ni un dossier dans le montage, ni celui qui le porte, ni un dossier que la table ne nomme pas.
        assert!(!monte("/tmp/.mount_PeculeAbCdEf/usr"));
        assert!(!monte("/tmp"));
        assert!(!monte("/tmp/appimage_extracted_520a663f0942aac0a4e5dead25538466"));
        assert!(!monte(""));
        // Le nom écrit avec son code n'est pas le nom du dossier.
        assert!(!monte("/tmp/.mount_Pé\\040cunAGKcA"));
        // Le dernier montage posé sur un dossier est celui qu'on y voit.
        let recouvert = format!("{table}183 224 0:74 / /tmp/.mount_PeculeAbCdEf rw - tmpfs tmpfs rw\n");
        assert!(!monte_par_fuse(recouvert.as_bytes(), b"/tmp/.mount_PeculeAbCdEf"));
        // Un nom coupé au milieu d'un signe se compare à l'octet près, et une ligne sans type ne dit rien.
        let coupe = b"179 224 0:71 / /tmp/.mount_Mon\\040P\xc3AbCdEf ro - fuse.x x ro\n190 1 0:1 / /tmp/sans ro\n";
        assert!(monte_par_fuse(coupe, b"/tmp/.mount_Mon P\xc3AbCdEf"));
        assert!(!monte_par_fuse(coupe, b"/tmp/sans"));
        assert_eq!(de_la_table(b"a\\040b\\011c\\134d\\12\\999\\"), b"a b\tc\\d\\12\\999\\");
    }

    #[test]
    fn ne_prend_pour_une_appimage_que_ce_qui_en_porte_la_marque() {
        assert!(est_une_appimage(b"\x7fELF\x02\x01\x01\x00AI\x02\x00\x00\x00\x00\x00suite"));
        // Un programme ordinaire, une archive, un script, une page d'erreur, un fichier coupé.
        assert!(!est_une_appimage(b"\x7fELF\x02\x01\x01\x00\x00\x00\x00\x00\x00\x00\x00\x00suite"));
        assert!(!est_une_appimage(b"\x7fELF\x02\x01\x01\x00AI\x01\x00\x00\x00\x00\x00suite"));
        assert!(!est_une_appimage(b"\x1f\x8b\x08\x00\x00\x00\x00\x00AI\x02\x00"));
        assert!(!est_une_appimage(b"#!/bin/sh\nexec pecule\n"));
        assert!(!est_une_appimage(b"<!doctype html>"));
        assert!(!est_une_appimage(b"\x7fELF\x02\x01\x01\x00AI\x02"));
        assert!(!est_une_appimage(b""));
    }

    /// La pose du fichier d'une version plus récente, sur un vrai disque : d'une pièce, aux droits de l'ancien, sans
    /// rien laisser à côté — et rien n'est touché quand ce qui arrive n'est pas une AppImage.
    #[cfg(target_os = "linux")]
    #[test]
    fn met_le_fichier_d_une_version_a_la_place_de_l_ancien() {
        use std::os::unix::fs::PermissionsExt;
        let dossier = std::env::temp_dir().join(format!("pecule-essai-remplacer-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dossier);
        std::fs::create_dir_all(&dossier).unwrap();
        let fichier = dossier.join("Mon Pécule.AppImage");
        let voisins = || {
            let mut noms: Vec<String> = std::fs::read_dir(&dossier).unwrap().flatten().map(|entree| entree.file_name().to_string_lossy().into_owned()).collect();
            noms.sort();
            noms
        };
        std::fs::write(&fichier, b"l'ancienne").unwrap();
        std::fs::set_permissions(&fichier, std::fs::Permissions::from_mode(0o750)).unwrap();
        // Ce qu'une mise à jour coupée aurait laissé à côté.
        std::fs::write(dossier.join(".Mon Pécule.AppImage.maj"), b"une moiti\xc3").unwrap();

        // Une page d'erreur, un programme ordinaire : refusés, et l'ancien fichier est là, entier.
        for octets in [b"<!doctype html>".as_slice(), b"\x7fELF\x02\x01\x01\x00\x00\x00\x00\x00\x00\x00\x00\x00suite".as_slice()] {
            let refus = remplacer(&fichier, octets).unwrap_err();
            assert_eq!(refus.kind(), std::io::ErrorKind::InvalidData);
            assert_eq!(std::fs::read(&fichier).unwrap(), b"l'ancienne");
        }

        let neuve = b"\x7fELF\x02\x01\x01\x00AI\x02\x00\x00\x00\x00\x00la nouvelle";
        remplacer(&fichier, neuve).unwrap();
        assert_eq!(std::fs::read(&fichier).unwrap(), neuve);
        assert_eq!(std::fs::metadata(&fichier).unwrap().permissions().mode() & 0o777, 0o750);
        assert_eq!(voisins(), vec!["Mon Pécule.AppImage".to_string()]);

        // Le fichier parti — déplacé pendant que l'appli est ouverte — : rien n'est écrit à son ancien nom.
        std::fs::remove_file(&fichier).unwrap();
        assert!(remplacer(&fichier, neuve).is_err());
        assert_eq!(voisins(), Vec::<String>::new());
        std::fs::remove_dir_all(&dossier).unwrap();
    }

    #[test]
    fn dit_les_bibliotheques_que_le_systeme_n_ouvre_pas() {
        assert_eq!(manquantes(&GRAPHIQUES, |_| true), Vec::<&str>::new());
        assert_eq!(manquantes(&GRAPHIQUES, |nom| nom != "libGLESv2.so.2"), vec!["libGLESv2.so.2"]);
        assert_eq!(manquantes(&GRAPHIQUES, |_| false), GRAPHIQUES.to_vec());
    }
}
