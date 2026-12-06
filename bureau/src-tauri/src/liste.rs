//! La liste de raccourcis de Windows : ce que montre un clic droit sur le bouton de Pécule dans la barre des tâches,
//! ou sur son icône épinglée, au-dessus de « Fermer la fenêtre ». Le Mac a le menu de l'icône du Dock (`dock.rs`) ;
//! Windows range ces gestes là. Elle porte ce que porte ce menu (`menus::du_dock`) : la recherche, une conversation
//! neuve, les écrans les plus courants, la lecture des banques.
//!
//! Une tâche de la liste n'est pas un élément de menu : c'est un raccourci que Windows garde et lance lui-même, que
//! l'appli soit ouverte ou non — le programme, avec le nom du geste (« pecule.exe --geste aller:/budget »). Ouverte,
//! ce lancement de plus remet le nom à la fenêtre et s'arrête (`instance.rs`) ; fermée, l'appli s'ouvre et le geste
//! attend la page de Pécule, comme un dépôt. Rien n'y est grisé : la liste ne porte que ce que la page du Pécule
//! ouvert a dit savoir faire (`taches`), refaite quand cela change. Et un nom reçu ne vaut que s'il est celui d'une
//! tâche (`connu`) — n'importe quel programme du compte peut lancer l'appli avec un autre — et si la fenêtre l'offre
//! à cet instant, comme l'élément de menu du même nom.
//!
//! Windows range la liste sous l'identifiant de l'appli, hors de son dossier : elle n'est donc donnée pour de bon
//! qu'à l'appli installée (`reelle`) — en recette, ce que la coque aurait donné est seulement retenu. C'est son
//! désinstallateur qui la retire : le modèle de Tauri le fait de lui-même, sous le même identifiant
//! (« DeleteAppUserModelId », quand l'appli s'en va pour de bon ; un essai de l'installateur le contrôle).

use crate::menus::{self, Ecran};

/// Une tâche de la liste : le nom du geste, et le titre qu'elle montre.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Tache {
    pub geste: String,
    pub titre: String,
}

/// Les tâches de la liste, dans l'ordre du menu du Dock — `None` : un filet. Seulement ce qui s'offre devant le
/// Pécule ouvert (`retires` : les gestes que sa page n'a pas nommés) ; aucun filet en tête, en queue, ni redoublé.
pub fn taches(ecrans: &[Ecran], retires: &[String], texte: impl Fn(&str) -> String) -> Vec<Option<Tache>> {
    let mut taches: Vec<Option<Tache>> = Vec::new();
    for piece in menus::du_dock(ecrans) {
        match piece {
            Some((geste, cle)) if menus::offert(&geste, true, retires, ecrans) != Some(false) => taches.push(Some(Tache { geste, titre: texte(&cle) })),
            Some(_) => {}
            None if taches.last().is_some_and(Option::is_some) => taches.push(None),
            None => {}
        }
    }
    while taches.last().is_some_and(Option::is_none) {
        taches.pop();
    }
    taches
}

/// Ce nom est-il celui d'une tâche de la liste ? Rien d'autre ne se joue par la ligne de commande : ni « quitter »,
/// ni un geste que seul un menu propose.
pub fn connu(geste: &str, ecrans: &[Ecran]) -> bool {
    menus::du_dock(ecrans).iter().flatten().any(|(id, _)| id == geste)
}

/// Un argument de la ligne de commande de Windows : entre guillemets s'il porte un blanc — et les barres obliques
/// inverses qui précèdent un guillemet doublées, comme le programme les relira.
fn argument(texte: &str) -> String {
    if !texte.is_empty() && !texte.contains([' ', '\t', '"']) {
        return texte.to_string();
    }
    let (mut ecrit, mut barres) = (String::from('"'), 0);
    for signe in texte.chars() {
        match signe {
            '\\' => barres += 1,
            '"' => {
                ecrit.push_str(&"\\".repeat(barres * 2 + 1));
                ecrit.push('"');
                barres = 0;
            }
            _ => {
                ecrit.push_str(&"\\".repeat(barres));
                ecrit.push(signe);
                barres = 0;
            }
        }
    }
    ecrit.push_str(&"\\".repeat(barres * 2));
    ecrit.push('"');
    ecrit
}

/// Ce que la tâche d'un geste donne au programme : le dossier des données, si l'appli a été lancée avec le sien —
/// la tâche rouvre le même Pécule —, puis le nom du geste.
pub fn arguments(donnees: Option<&str>, geste: &str) -> String {
    let mut ecrits: Vec<String> = Vec::new();
    if let Some(dossier) = donnees {
        ecrits.extend(["--donnees".to_string(), argument(dossier)]);
    }
    ecrits.extend([crate::instance::OPTION_DU_GESTE.to_string(), argument(geste)]);
    ecrits.join(" ")
}

/// Combien de fois de suite les mêmes tâches sont redonnées à un Windows qui les refuse, dans un lancement.
#[cfg(any(windows, test))]
const ESSAIS: u32 = 3;

/// Faut-il donner ces tâches à Windows ? Oui si elles ont changé depuis celles qu'il tient ; oui encore si ce sont
/// les mêmes et qu'il les a refusées — à la page qui arrive ensuite, quelques fois au plus. Tenir pour donnée une
/// liste refusée la laissait sans tâche jusqu'au lancement suivant.
#[cfg(any(windows, test))]
pub fn a_donner(memes: bool, refusee: bool, refus: u32) -> bool {
    !memes || (refusee && refus < ESSAIS)
}

#[cfg(windows)]
pub use systeme::*;

#[cfg(windows)]
mod systeme {
    use std::path::Path;
    use std::sync::atomic::{AtomicU32, Ordering};
    use std::sync::Mutex;
    use std::time::{Duration, Instant};

    use serde_json::{json, Value};
    use tauri::{AppHandle, Manager};
    use windows::core::{Interface, GUID, HSTRING};
    use windows::Win32::Foundation::{PROPERTYKEY, VARIANT_TRUE};
    use windows::Win32::System::Com::StructuredStorage::{PropVariantClear, PROPVARIANT};
    use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_INPROC_SERVER};
    use windows::Win32::System::Variant::{VT_BOOL, VT_LPWSTR};
    use windows::Win32::UI::Shell::Common::{IObjectArray, IObjectCollection};
    use windows::Win32::UI::Shell::PropertiesSystem::IPropertyStore;
    use windows::Win32::UI::Shell::{DestinationList, EnumerableObjectCollection, ICustomDestinationList, IShellLinkW, SHStrDupW, ShellLink};

    use super::Tache;
    use crate::{menus, notifications, Coque};

    /// Le titre d'un raccourci (`System.Title`) et ce qui en fait un filet de la liste
    /// (`System.AppUserModel.IsDestListSeparator`) : les clés de propriété de Windows, écrites ici pour ne pas
    /// charger tout le module qui les nomme.
    const TITRE: PROPERTYKEY = PROPERTYKEY { fmtid: GUID::from_u128(0xf29f85e0_4ff9_1068_ab91_08002b27b3d9), pid: 2 };
    const FILET: PROPERTYKEY = PROPERTYKEY { fmtid: GUID::from_u128(0x9f4c2855_9f79_4b39_a8d0_e1d42de1d5f3), pid: 6 };

    /// Le temps qu'un geste demandé au lancement attend une page de Pécule qui sache le jouer : celui d'un
    /// démarrage et d'une connexion, comme un dépôt.
    const PATIENCE: Duration = Duration::from_secs(180);
    /// Ce qu'on laisse à la page qui vient de dire ce qu'elle sait faire avant de lui demander le geste du
    /// lancement : la coquille de Pécule parle dès qu'elle est montée, et ce qui retient certains gestes — la
    /// recherche, l'assistant — se pose un instant après elle. Un écran, lui, s'ouvrirait de toute façon.
    const ELAN: Duration = Duration::from_millis(1200);

    /// Ce que la coque a donné à Windows en dernier — ou lui aurait donné, en recette : les tâches, si c'était pour
    /// de bon, et ce qu'il en a répondu.
    static DONNEE: Mutex<Option<(Vec<Option<Tache>>, bool, Option<String>)>> = Mutex::new(None);
    /// Combien de fois de suite Windows a refusé les tâches qu'on lui donne (`a_donner`).
    static REFUS: AtomicU32 = AtomicU32::new(0);
    /// Le geste que portait le lancement de l'appli, et depuis quand il attend.
    static ATTENDU: Mutex<Option<(String, Instant)>> = Mutex::new(None);

    /// La liste est-elle donnée à Windows pour de bon ? Hors recette, et seulement à l'appli installée : c'est son
    /// désinstallateur qui la retire. `PECULE_LISTE_REELLE=1` le demande pour un essai, sur une machine jetable.
    /// Et jamais une liste sans tâche : il n'y aurait rien à donner.
    fn reelle(app: &AppHandle) -> bool {
        let forcee = std::env::var("PECULE_LISTE_REELLE").is_ok_and(|v| v == "1");
        (forcee || !app.state::<Coque>().recette) && notifications::installee()
    }

    /// Une tâche, ou un filet : un raccourci vers le programme, qui n'est écrit nulle part — Windows le garde dans
    /// sa liste.
    unsafe fn raccourci(programme: &Path, donnees: Option<&str>, tache: Option<&Tache>) -> windows::core::Result<IShellLinkW> {
        let lien: IShellLinkW = CoCreateInstance(&ShellLink, None, CLSCTX_INPROC_SERVER)?;
        let proprietes: IPropertyStore = lien.cast()?;
        let mut valeur = PROPVARIANT::default();
        let posee = match tache {
            Some(tache) => {
                let chemin = HSTRING::from(programme.as_os_str());
                lien.SetPath(&chemin)?;
                lien.SetArguments(&HSTRING::from(super::arguments(donnees, &tache.geste)))?;
                lien.SetIconLocation(&chemin, 0)?;
                lien.SetDescription(&HSTRING::from(tache.titre.as_str()))?;
                // Le titre est une chaîne que la valeur possède : elle la rend quand on la vide.
                (*valeur.Anonymous.Anonymous).vt = VT_LPWSTR;
                (*valeur.Anonymous.Anonymous).Anonymous.pwszVal = SHStrDupW(&HSTRING::from(tache.titre.as_str()))?;
                proprietes.SetValue(&TITRE, &valeur)
            }
            None => {
                (*valeur.Anonymous.Anonymous).vt = VT_BOOL;
                (*valeur.Anonymous.Anonymous).Anonymous.boolVal = VARIANT_TRUE;
                proprietes.SetValue(&FILET, &valeur)
            }
        };
        let _ = PropVariantClear(&mut valeur);
        posee?;
        proprietes.Commit()?;
        Ok(lien)
    }

    /// Donne la liste à Windows, sous l'identifiant de l'appli : ses tâches, rien d'autre — ni fichiers récents, ni
    /// catégorie. Sur le fil de la fenêtre.
    fn ecrire(identifiant: &str, programme: &Path, donnees: Option<&str>, taches: &[Option<Tache>]) -> windows::core::Result<()> {
        unsafe {
            let liste: ICustomDestinationList = CoCreateInstance(&DestinationList, None, CLSCTX_INPROC_SERVER)?;
            liste.SetAppID(&HSTRING::from(identifiant))?;
            // Windows rend ce que la personne a retiré de la liste : rien ici, des tâches ne se retirent pas.
            let mut places = 0u32;
            let _retires: IObjectArray = liste.BeginList(&mut places)?;
            let collection: IObjectCollection = CoCreateInstance(&EnumerableObjectCollection, None, CLSCTX_INPROC_SERVER)?;
            for tache in taches {
                collection.AddObject(&raccourci(programme, donnees, tache.as_ref())?)?;
            }
            liste.AddUserTasks(&collection)?;
            liste.CommitList()
        }
    }

    /// La page du Pécule ouvert vient de dire ce qu'elle sait faire : la liste suit — refaite si ses tâches ont
    /// changé depuis celle que Windows tient de ce lancement. Ce qu'une page a dit d'un autre Pécule ne compte pas.
    fn suivre(app: &AppHandle) {
        let coque = app.state::<Coque>();
        let origine = coque.origine();
        let (ou, retires) = coque.sans.lock().unwrap().clone();
        if origine.is_none() || ou != origine {
            return;
        }
        let taches = super::taches(&menus::ecrans(), &retires, |cle| coque.texte(cle));
        let (memes, refusee) = DONNEE.lock().unwrap().as_ref().map_or((false, false), |(donnees, _, refus)| (*donnees == taches, refus.is_some()));
        if !memes {
            REFUS.store(0, Ordering::SeqCst);
        }
        if !super::a_donner(memes, refusee, REFUS.load(Ordering::SeqCst)) {
            return;
        }
        let pour_fil = app.clone();
        let _ = app.run_on_main_thread(move || {
            let coque = pour_fil.state::<Coque>();
            let reelle = !taches.is_empty() && reelle(&pour_fil);
            let refus = if reelle {
                let donnees = coque.donnees.as_ref().map(|dossier| dossier.to_string_lossy().into_owned());
                match std::env::current_exe() {
                    Ok(programme) => ecrire(&notifications::identifiant_des_reglages(), &programme, donnees.as_deref(), &taches).err().map(|erreur| erreur.to_string()),
                    Err(erreur) => Some(erreur.to_string()),
                }
            } else {
                None
            };
            if refus.is_some() {
                REFUS.fetch_add(1, Ordering::SeqCst);
            } else {
                REFUS.store(0, Ordering::SeqCst);
            }
            coque.noter(json!({ "liste": taches.iter().flatten().count(), "reelle": reelle, "refus": refus }));
            *DONNEE.lock().unwrap() = Some((taches, reelle, refus));
        });
    }

    /// L'appli vient d'être lancée par une tâche de la liste : son geste attend la page de Pécule.
    pub fn attendre(app: &AppHandle, geste: String) {
        app.state::<Coque>().noter(json!({ "liste-attend": super::connu(&geste, &menus::ecrans()) }));
        if super::connu(&geste, &menus::ecrans()) {
            *ATTENDU.lock().unwrap() = Some((geste, Instant::now()));
        }
    }

    /// La page vient de dire ce qu'elle sait faire : la liste la suit, et le geste qui l'attendait depuis le
    /// lancement lui est demandé — une fois, et pas s'il a trop attendu.
    pub fn la_page_ecoute(app: &AppHandle) {
        suivre(app);
        let attendu = ATTENDU.lock().unwrap().take();
        match attendu {
            Some((geste, depuis)) if depuis.elapsed() <= PATIENCE => {
                let pour_fil = app.clone();
                std::thread::spawn(move || {
                    std::thread::sleep(ELAN);
                    jouer(&pour_fil, &geste);
                });
            }
            Some(_) => app.state::<Coque>().noter(json!({ "liste-oublie": true })),
            None => {}
        }
    }

    /// Joue le geste d'une tâche de la liste, comme l'élément de menu du même nom : s'il est celui d'une tâche, et
    /// si la fenêtre l'offre à cet instant — sur l'écran de démarrage ou celui du lieu, rien ne se joue.
    pub fn jouer(app: &AppHandle, geste: &str) {
        let coque = app.state::<Coque>();
        if !super::connu(geste, &menus::ecrans()) {
            // Jamais le nom reçu au journal : il vient de la ligne de commande, de n'importe qui.
            coque.noter(json!({ "liste-geste": "inconnu" }));
            return;
        }
        if crate::offre(app)(geste) != Some(true) {
            coque.noter(json!({ "liste-geste": "pas-offert", "geste": geste }));
            return;
        }
        let (pour_fil, id) = (app.clone(), format!("{}{geste}", menus::DE_LA_LISTE));
        let _ = app.run_on_main_thread(move || crate::action_menu(&pour_fil, &id));
    }

    /// Pour la recette : ce que la coque a donné à Windows en dernier — ses tâches, leur ligne de commande, si
    /// c'était pour de bon, et ce qu'il a refusé. Windows ne rend pas la liste qu'il tient.
    pub fn etat(app: &AppHandle) -> Value {
        let coque = app.state::<Coque>();
        let donnees = coque.donnees.as_ref().map(|dossier| dossier.to_string_lossy().into_owned());
        let attend = ATTENDU.lock().unwrap().is_some();
        let donnee = DONNEE.lock().unwrap().clone();
        match donnee {
            Some((taches, reelle, refus)) => {
                let ecrites: Vec<Value> = taches.iter().map(|tache| tache.as_ref().map_or(Value::Null, |t| json!({ "geste": t.geste, "titre": t.titre, "arguments": super::arguments(donnees.as_deref(), &t.geste) }))).collect();
                json!({ "donnee": true, "taches": ecrites, "reelle": reelle, "refus": refus, "attend": attend })
            }
            None => json!({ "donnee": false, "attend": attend }),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn nomme(cle: &str) -> String {
        format!("« {cle} »")
    }

    #[test]
    fn la_liste_porte_ce_que_porte_le_menu_du_dock() {
        let ecrans = menus::ecrans();
        // Une page qui nomme tous ses gestes : la recherche et une conversation, les cinq écrans, les banques.
        let gestes = |retires: &[String]| -> Vec<Option<String>> { taches(&ecrans, retires, nomme).into_iter().map(|tache| tache.map(|t| t.geste)).collect() };
        let tout = gestes(&[]);
        let attendu: Vec<Option<String>> = menus::du_dock(&ecrans).into_iter().map(|piece| piece.map(|(id, _)| id)).collect();
        assert_eq!(tout, attendu);
        assert_eq!(tout.iter().flatten().count(), 8);
        assert_eq!(tout.iter().filter(|tache| tache.is_none()).count(), 2);
        // Chaque tâche porte le texte de la coque qui nomme son jumeau du menu.
        let titres: Vec<String> = taches(&ecrans, &[], nomme).into_iter().flatten().map(|t| t.titre).collect();
        assert_eq!(titres[0], "« find »");
        assert!(titres.iter().all(|titre| titre.starts_with('«')));
    }

    #[test]
    fn la_liste_ne_porte_que_ce_que_la_page_sait_faire() {
        let ecrans = menus::ecrans();
        let gestes = |retires: &[&str]| -> Vec<Option<String>> {
            let retires: Vec<String> = retires.iter().map(|r| r.to_string()).collect();
            taches(&ecrans, &retires, nomme).into_iter().map(|tache| tache.map(|t| t.geste)).collect()
        };
        // Une page qui n'a rien nommé (un Pécule en ligne d'avant ces gestes) : ni conversation, ni banques — et pas
        // de filet resté seul en queue.
        let sans = gestes(&["operation", "conversation", "synchroniser", "depot"]);
        assert!(!sans.contains(&Some("conversation".into())) && !sans.contains(&Some("synchroniser".into())));
        assert_eq!(sans.first(), Some(&Some("recherche".to_string())));
        assert!(sans.last().is_some_and(Option::is_some));
        assert_eq!(sans.iter().filter(|tache| tache.is_none()).count(), 1);
        // Jamais deux filets de suite, ni un filet en tête.
        for liste in [gestes(&[]), sans.clone(), gestes(&["conversation"]), gestes(&["synchroniser"])] {
            assert!(liste.first().is_some_and(Option::is_some) && liste.last().is_some_and(Option::is_some), "{liste:?}");
            assert!(liste.windows(2).all(|paire| paire[0].is_some() || paire[1].is_some()), "{liste:?}");
        }
        // Un écran facultatif que le foyer a retiré n'y change rien : la liste ne porte que des écrans de toujours.
        assert_eq!(gestes(&["crypto", "immobilier"]), gestes(&[]));
    }

    #[test]
    fn seul_le_nom_d_une_tache_se_joue() {
        let ecrans = menus::ecrans();
        for geste in ["recherche", "conversation", "synchroniser", "aller:/", "aller:/budget", "aller:/operations"] {
            assert!(connu(geste, &ecrans), "{geste}");
        }
        // Ni ce qui quitte, ni un geste d'un autre menu, ni un écran que la liste ne porte pas, ni un nom approchant.
        for autre in ["quitter", "maj", "fermer", "imprimer", "depot", "operation", "reglages", "aller:/reglages", "aller:/factures", "aller:/budget/", "Recherche", "liste:recherche", ""] {
            assert!(!connu(autre, &ecrans), "{autre}");
        }
    }

    #[test]
    fn une_liste_refusee_est_redonnee_quelques_fois() {
        // Des tâches nouvelles sont toujours données ; les mêmes, déjà prises, ne le sont pas de nouveau.
        assert!(a_donner(false, false, 0));
        assert!(a_donner(false, true, ESSAIS));
        assert!(!a_donner(true, false, 0));
        // Les mêmes, refusées : redonnées à la page suivante, puis plus — Windows n'en veut pas.
        assert!(a_donner(true, true, 1));
        assert!(a_donner(true, true, ESSAIS - 1));
        assert!(!a_donner(true, true, ESSAIS));
    }

    #[test]
    fn ecrit_la_ligne_de_commande_d_une_tache() {
        assert_eq!(arguments(None, "aller:/budget"), "--geste aller:/budget");
        assert_eq!(arguments(Some("C:\\Pecule\\essai"), "recherche"), "--donnees C:\\Pecule\\essai --geste recherche");
        // Un dossier dont le nom porte un blanc : entre guillemets ; s'il finit par une barre, elle est doublée —
        // sans quoi elle ferait du guillemet un signe du chemin.
        assert_eq!(arguments(Some("C:\\Users\\Alex Martin\\Pecule"), "recherche"), "--donnees \"C:\\Users\\Alex Martin\\Pecule\" --geste recherche");
        assert_eq!(arguments(Some("C:\\Mes papiers\\"), "aller:/"), "--donnees \"C:\\Mes papiers\\\\\" --geste aller:/");
        assert_eq!(argument("dit \"oui\""), "\"dit \\\"oui\\\"\"");
        assert_eq!(argument(""), "\"\"");
        // Ce que le programme relira : l'option que lit `instance::geste_porte`, et le même nom.
        let relu: Vec<String> = arguments(None, "aller:/operations").split(' ').map(str::to_string).collect();
        assert_eq!(crate::instance::geste_porte(&relu).as_deref(), Some("aller:/operations"));
    }
}
