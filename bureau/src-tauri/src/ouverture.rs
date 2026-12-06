//! « Ouvrir Pécule à l'ouverture de session » : l'appli s'inscrit auprès du système, qui la lance quand la personne
//! ouvre sa session. C'est le système qui tient cette liste (sur Mac : Réglages Système → Général → Ouverture ; sous
//! Windows : Paramètres → Applications → Démarrage) et la personne peut y couper l'appli sans passer par elle : la
//! coque n'en garde donc rien, elle demande au système où il en est, et l'écrit sur la page de Pécule
//! (`data-pecule-ouverture`), dont le réglage en dépend.
//!
//! Sur Mac, c'est le registre des applis lancées avec la session (`SMAppService`). Sous Windows, une commande dans
//! le registre du compte, que Windows lance à l'ouverture de session — pour l'appli installée seulement : celle d'un
//! dossier de fabrication n'y inscrit pas un chemin qui ne durera pas. La commande porte un argument à elle
//! (`PAR_LA_SESSION`) : lancée ainsi, l'appli que la personne garde ouverte, fenêtre fermée, s'ouvre sans montrer sa
//! fenêtre — elle est là, près de l'horloge. Ailleurs (Linux), la coque n'en écrit rien, et la page ne propose pas
//! le réglage.

use std::sync::atomic::{AtomicU8, Ordering};

use serde_json::json;
use tauri::{AppHandle, Manager};

use crate::Coque;

/// Où en est l'ouverture de l'appli avec la session, d'après le système.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Etat {
    /// L'appli n'est pas lancée à l'ouverture de session.
    Non,
    /// Elle l'est.
    Oui,
    /// Elle s'y est inscrite, mais la personne l'a coupée dans les réglages du système : c'est là qu'elle se rétablit.
    AApprouver,
    /// Le système ne le permet pas à cette appli (lancée hors de son paquet, par exemple).
    Indisponible,
}

impl Etat {
    /// Le mot écrit sur la page ; rien quand le système ne le permet pas — la page ne propose alors pas le réglage.
    pub fn mot(self) -> Option<&'static str> {
        match self {
            Etat::Non => Some("non"),
            Etat::Oui => Some("oui"),
            Etat::AApprouver => Some("a-approuver"),
            Etat::Indisponible => None,
        }
    }
    /// L'état que la recette donne au système qu'elle joue (`{ "ouverture": "a-approuver" }`).
    pub fn de(mot: &str) -> Option<Etat> {
        [Etat::Non, Etat::Oui, Etat::AApprouver].into_iter().find(|etat| etat.mot() == Some(mot))
    }
    /// Ce que le système répond de son registre (`SMAppServiceStatus`) : 0, pas inscrite ; 1, lancée à l'ouverture
    /// de session ; 2, inscrite mais coupée par la personne ; 3, « introuvable » — ce qu'il répond aussi d'une appli
    /// qui ne s'est encore jamais inscrite : elle n'est pas lancée, et le réglage se propose (s'il ne peut pas
    /// aboutir, l'inscription le dira). Autre chose : rien à proposer.
    fn du_systeme(statut: isize) -> Etat {
        match statut {
            0 | 3 => Etat::Non,
            1 => Etat::Oui,
            2 => Etat::AApprouver,
            _ => Etat::Indisponible,
        }
    }
}

/// Ce que la fenêtre écrit sur une page de Pécule, et l'évènement qui lui dit que cela a changé.
pub fn dire(etat: Etat) -> String {
    let ecrire = match etat.mot() {
        Some(mot) => format!("document.documentElement.dataset.peculeOuverture = '{mot}';"),
        None => "delete document.documentElement.dataset.peculeOuverture;".to_string(),
    };
    format!("{ecrire} window.dispatchEvent(new Event('pecule-ouverture'));")
}

/// En recette, rien n'est inscrit auprès du vrai système : son registre est joué ici (0 : non ; 1 : oui ; 2 : à
/// approuver). Sauf sur une machine jetable, à qui on le dit (`PECULE_OUVERTURE_REELLE`) : l'essai y inscrit l'appli
/// pour de bon, le lit dans le registre du système, et la retire.
pub static ETAT_RECETTE: AtomicU8 = AtomicU8::new(0);

fn jouee(coque: &Coque) -> bool {
    coque.recette && std::env::var_os("PECULE_OUVERTURE_REELLE").is_none()
}

/// Où en est le système.
pub fn etat(app: &AppHandle) -> Etat {
    if jouee(&app.state::<Coque>()) {
        return Etat::du_jeu(ETAT_RECETTE.load(Ordering::SeqCst));
    }
    systeme::statut().map_or(Etat::Indisponible, Etat::du_systeme)
}

/// Pour un essai : ce que la coque lit (`jouee` : le registre joué par la recette, pas celui du système), le mot
/// qu'elle en écrit sur la page, et la réponse du système telle quelle (`brut`).
pub fn releve(app: &AppHandle) -> serde_json::Value {
    json!({ "jouee": jouee(&app.state::<Coque>()), "etat": etat(app).mot(), "brut": systeme::statut() })
}

impl Etat {
    fn du_jeu(note: u8) -> Etat {
        match note {
            1 => Etat::Oui,
            2 => Etat::AApprouver,
            _ => Etat::Non,
        }
    }
    pub fn pour_le_jeu(self) -> u8 {
        match self {
            Etat::Oui => 1,
            Etat::AApprouver => 2,
            _ => 0,
        }
    }
}

/// Dit à une page de Pécule où en est l'ouverture de session. Le système est interrogé hors du fil de la fenêtre.
/// Là où il n'y a rien à en dire (un système sans ce registre, une appli qui n'est pas installée), rien n'est écrit.
pub fn dire_a(app: &AppHandle, fenetre: &tauri::WebviewWindow) {
    let (app, fenetre) = (app.clone(), fenetre.clone());
    std::thread::spawn(move || {
        let _ = fenetre.eval(dire(etat(&app)));
    });
}

/// Ce que la page demande (`shellAction("ouverture")`) : « oui », l'appli s'inscrit ; « non », elle se retire ;
/// « reglages », les réglages du système s'ouvrent là où l'on rétablit ce qu'on y a coupé. Puis la page apprend où
/// en est le système — c'est lui qui a le dernier mot, pas le geste.
pub fn demander(app: &AppHandle, geste: &str) {
    let coque = app.state::<Coque>();
    // Le réglage n'a pas été proposé : il n'y a rien à régler.
    if etat(app) == Etat::Indisponible {
        return;
    }
    coque.noter(json!({ "ouverture": geste }));
    match geste {
        "oui" | "non" => {
            let voulu = geste == "oui";
            if jouee(&coque) {
                // Ce que la personne a coupé dans les réglages du système ne se rétablit que là.
                if Etat::du_jeu(ETAT_RECETTE.load(Ordering::SeqCst)) != Etat::AApprouver || !voulu {
                    ETAT_RECETTE.store(if voulu { Etat::Oui } else { Etat::Non }.pour_le_jeu(), Ordering::SeqCst);
                }
            } else if let Err(raison) = systeme::regler(voulu) {
                crate::notifications::consigner_sous("ouverture", &format!("le système a refusé ({geste}) : {raison}"));
                coque.noter(json!({ "ouverture-refusee": raison }));
                crate::dialogues::demander_depuis(app, "Pécule".to_string(), coque.texte("loginItemFailed").replace("{raison}", &raison), "OK".to_string(), None);
            }
        }
        "reglages" if !coque.recette => systeme::ouvrir_reglages(),
        _ => {}
    }
    if let Some(fenetre) = crate::fenetre_sur_pecule(app) {
        let _ = fenetre.eval(dire(etat(app)));
    }
}

#[cfg(target_os = "macos")]
mod systeme {
    use objc2::rc::Retained;
    use objc2::runtime::{AnyClass, AnyObject};
    use objc2::msg_send;
    use objc2_foundation::NSError;

    // Le registre des applis lancées à l'ouverture de session (macOS 13 et suivants) : sans ce lien, sa classe
    // n'est pas chargée.
    #[link(name = "ServiceManagement", kind = "framework")]
    extern "C" {}

    /// L'appli elle-même, telle que le registre du système la connaît.
    fn service() -> Option<Retained<AnyObject>> {
        let classe = AnyClass::get(c"SMAppService")?;
        unsafe { msg_send![classe, mainAppService] }
    }

    /// La réponse du registre, telle quelle ; rien sur un système qui n'a pas ce registre.
    pub fn statut() -> Option<isize> {
        let service = service()?;
        Some(unsafe { msg_send![&*service, status] })
    }

    pub fn regler(oui: bool) -> Result<(), String> {
        let service = service().ok_or_else(|| "SMAppService".to_string())?;
        let fait: Result<(), Retained<NSError>> = if oui { unsafe { msg_send![&*service, registerAndReturnError: _] } } else { unsafe { msg_send![&*service, unregisterAndReturnError: _] } };
        fait.map_err(|erreur| erreur.localizedDescription().to_string())
    }

    /// Réglages Système → Général → Ouverture.
    pub fn ouvrir_reglages() {
        if let Some(classe) = AnyClass::get(c"SMAppService") {
            let _: () = unsafe { msg_send![classe, openSystemSettingsLoginItems] };
        }
    }
}

/// Sous Windows, l'argument de la commande que le système lance à l'ouverture de session : l'appli sait ainsi que
/// personne ne vient de l'ouvrir.
#[cfg(any(windows, test))]
pub const PAR_LA_SESSION: &str = "--session";

/// L'appli vient-elle d'être lancée par l'ouverture de session ?
#[cfg(windows)]
pub fn par_la_session() -> bool {
    std::env::args_os().skip(1).any(|argument| argument == PAR_LA_SESSION)
}

/// La commande inscrite au registre de Windows : le programme, entre guillemets — son chemin porte des espaces dès
/// que le nom du compte en a —, et l'argument qui dit d'où vient le lancement.
#[cfg(any(windows, test))]
fn commande(programme: &str) -> String {
    format!("\"{programme}\" {PAR_LA_SESSION}")
}

/// Cette commande lance-t-elle ce programme ? Une commande restée d'une autre copie de l'appli n'est pas la sienne.
#[cfg(any(windows, test))]
fn lance(commande: &str, programme: &str) -> bool {
    let commande = commande.trim();
    let premier = match commande.strip_prefix('"') {
        Some(suite) => suite.split('"').next().unwrap_or_default(),
        None => commande.split(' ').next().unwrap_or_default(),
    };
    // Windows ne distingue pas les majuscules dans un chemin.
    !premier.is_empty() && premier.to_lowercase() == programme.to_lowercase()
}

/// Ce que Windows retient quand la personne coupe ou rétablit une appli dans ses réglages (Paramètres →
/// Applications → Démarrage, ou le Gestionnaire des tâches) : une valeur à part, dont le premier octet est impair
/// pour une appli coupée (3), pair pour une appli rétablie (2). Sans cette valeur, rien n'a été coupé.
#[cfg(any(windows, test))]
fn coupee(retenu: Option<&[u8]>) -> bool {
    retenu.and_then(<[u8]>::first).is_some_and(|octet| octet & 1 == 1)
}

/// Ce que le registre de Windows dit de l'ouverture de session, dans les mots du registre du Mac (`du_systeme`) :
/// 0, pas de commande pour cette appli ; 1, elle est lancée ; 2, inscrite, mais coupée par la personne.
#[cfg(any(windows, test))]
fn statut_de(inscrite: Option<&str>, programme: &str, retenu: Option<&[u8]>) -> isize {
    match inscrite {
        Some(commande) if lance(commande, programme) => {
            if coupee(retenu) {
                2
            } else {
                1
            }
        }
        _ => 0,
    }
}

#[cfg(windows)]
mod systeme {
    use windows::core::{w, PCWSTR};
    use windows::Win32::Foundation::{ERROR_FILE_NOT_FOUND, ERROR_SUCCESS};
    use windows::Win32::System::Registry::{RegDeleteKeyValueW, RegGetValueW, RegSetKeyValueW, HKEY_CURRENT_USER, REG_ROUTINE_FLAGS, REG_SZ, RRF_RT_REG_BINARY, RRF_RT_REG_SZ};

    /// Ce que Windows lance à l'ouverture de session de ce compte, et ce qu'il retient de ce que la personne y coupe.
    const LANCEMENTS: PCWSTR = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Run");
    const RETENUS: PCWSTR = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\Run");
    /// Le nom de la valeur de Pécule dans ces deux clés : sans accent, comme son dossier.
    const NOM: PCWSTR = w!("Pecule");

    /// Le programme de l'appli, par son chemin courant — celui qu'on lit dans le registre.
    fn programme() -> Option<String> {
        std::env::current_exe().ok().map(|chemin| dunce::simplified(&chemin).to_string_lossy().into_owned())
    }

    /// La valeur de Pécule dans une clé du registre du compte, telle quelle ; rien si elle n'y est pas.
    fn lue(cle: PCWSTR, genre: REG_ROUTINE_FLAGS) -> Option<Vec<u8>> {
        let mut taille = 0u32;
        if unsafe { RegGetValueW(HKEY_CURRENT_USER, cle, NOM, genre, None, None, Some(&mut taille)) } != ERROR_SUCCESS {
            return None;
        }
        let mut octets = vec![0u8; taille as usize];
        let lue = unsafe { RegGetValueW(HKEY_CURRENT_USER, cle, NOM, genre, None, Some(octets.as_mut_ptr().cast()), Some(&mut taille)) };
        (lue == ERROR_SUCCESS).then(|| {
            octets.truncate(taille as usize);
            octets
        })
    }

    /// Le texte d'une valeur du registre : des mots de seize bits, jusqu'au zéro qui la finit.
    fn texte(octets: &[u8]) -> String {
        let mots: Vec<u16> = octets.chunks_exact(2).map(|mot| u16::from_le_bytes([mot[0], mot[1]])).take_while(|mot| *mot != 0).collect();
        String::from_utf16_lossy(&mots)
    }

    /// Où en est le registre de Windows ; rien pour une appli qui n'est pas installée — le réglage ne se propose pas.
    pub fn statut() -> Option<isize> {
        if !crate::notifications::installee() {
            return None;
        }
        let inscrite = lue(LANCEMENTS, RRF_RT_REG_SZ).map(|octets| texte(&octets));
        Some(super::statut_de(inscrite.as_deref(), &programme()?, lue(RETENUS, RRF_RT_REG_BINARY).as_deref()))
    }

    pub fn regler(oui: bool) -> Result<(), String> {
        let fait = if oui {
            let commande: Vec<u16> = super::commande(&programme().ok_or("le programme de l'appli ne se situe pas")?).encode_utf16().chain([0]).collect();
            unsafe { RegSetKeyValueW(HKEY_CURRENT_USER, LANCEMENTS, NOM, REG_SZ.0, Some(commande.as_ptr().cast()), (commande.len() * 2) as u32) }
        } else {
            // Ce que la personne avait coupé dans les réglages de Windows s'en va avec la commande : rallumé ici
            // plus tard, le réglage repart de neuf, au lieu de rester coupé là-bas sans qu'elle sache pourquoi.
            let _ = unsafe { RegDeleteKeyValueW(HKEY_CURRENT_USER, RETENUS, NOM) };
            match unsafe { RegDeleteKeyValueW(HKEY_CURRENT_USER, LANCEMENTS, NOM) } {
                ERROR_FILE_NOT_FOUND => ERROR_SUCCESS,
                autre => autre,
            }
        };
        fait.ok().map_err(|erreur| erreur.message())
    }

    /// Paramètres → Applications → Démarrage.
    pub fn ouvrir_reglages() {
        let _ = tauri_plugin_opener::open_url("ms-settings:startupapps", None::<&str>);
    }
}

#[cfg(not(any(target_os = "macos", windows)))]
mod systeme {
    pub fn statut() -> Option<isize> {
        None
    }
    pub fn regler(_: bool) -> Result<(), String> {
        Err(String::new())
    }
    pub fn ouvrir_reglages() {}
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lit_le_registre_du_systeme() {
        assert_eq!(Etat::du_systeme(0), Etat::Non);
        assert_eq!(Etat::du_systeme(1), Etat::Oui);
        assert_eq!(Etat::du_systeme(2), Etat::AApprouver);
        // « Introuvable » : ce que le système dit aussi d'une appli jamais inscrite — le réglage se propose.
        assert_eq!(Etat::du_systeme(3), Etat::Non);
        // Il répond autre chose : rien à proposer.
        assert_eq!(Etat::du_systeme(4), Etat::Indisponible);
        assert_eq!(Etat::du_systeme(-1), Etat::Indisponible);
    }

    #[test]
    fn lit_dans_le_registre_de_windows_si_l_appli_s_ouvre_avec_la_session() {
        let programme = "C:\\Users\\Alex Martin\\AppData\\Local\\Pecule\\pecule.exe";
        let inscrite = commande(programme);
        assert_eq!(inscrite, "\"C:\\Users\\Alex Martin\\AppData\\Local\\Pecule\\pecule.exe\" --session");
        // Pas de commande : l'appli n'est pas lancée. Sa commande : elle l'est.
        assert_eq!(Etat::du_systeme(statut_de(None, programme, None)), Etat::Non);
        assert_eq!(Etat::du_systeme(statut_de(Some(&inscrite), programme, None)), Etat::Oui);
        // Windows ne distingue pas les majuscules d'un chemin.
        assert_eq!(statut_de(Some(&inscrite.to_uppercase().replace("--SESSION", "--session")), programme, None), 1);
        // Coupée dans les réglages de Windows (premier octet impair), puis rétablie (pair) : la commande est restée.
        let coupe = [3u8, 0, 0, 0, 0x5c, 0x1f, 0x9a, 0x33, 0x4e, 0x27, 0xdc, 0x01];
        let retabli = [2u8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
        assert_eq!(Etat::du_systeme(statut_de(Some(&inscrite), programme, Some(&coupe))), Etat::AApprouver);
        assert_eq!(Etat::du_systeme(statut_de(Some(&inscrite), programme, Some(&retabli))), Etat::Oui);
        assert_eq!(statut_de(Some(&inscrite), programme, Some(&[7])), 2);
        assert_eq!(statut_de(Some(&inscrite), programme, Some(&[6])), 1);
        assert_eq!(statut_de(Some(&inscrite), programme, Some(&[])), 1);
        // Ce que Windows a retenu ne dit rien d'une appli qui n'a pas de commande.
        assert_eq!(statut_de(None, programme, Some(&coupe)), 0);
        // La commande d'une autre copie de l'appli n'est pas la sienne ; ni un chemin qui ne fait que commencer pareil.
        for autre in ["\"D:\\essai\\pecule.exe\" --session", "\"C:\\Users\\Alex Martin\\AppData\\Local\\Pecule\\pecule.exe.old\" --session", "C:\\Users\\Alex Martin\\AppData\\Local\\Pecule\\pecule.exe --session", "", "\"\""] {
            assert_eq!(statut_de(Some(autre), programme, None), 0, "{autre}");
        }
        // Sans guillemets, un chemin sans espace se lit quand même.
        assert_eq!(statut_de(Some("C:\\Pecule\\pecule.exe --session"), "C:\\Pecule\\pecule.exe", None), 1);
        assert_eq!(statut_de(Some("  \"C:\\Pecule\\pecule.exe\"  "), "C:\\Pecule\\pecule.exe", None), 1);
    }

    #[test]
    fn ecrit_sur_la_page_ou_en_est_le_systeme_et_rien_s_il_ne_le_permet_pas() {
        assert_eq!(dire(Etat::Oui), "document.documentElement.dataset.peculeOuverture = 'oui'; window.dispatchEvent(new Event('pecule-ouverture'));");
        assert!(dire(Etat::AApprouver).contains("= 'a-approuver';"));
        assert!(dire(Etat::Indisponible).starts_with("delete document.documentElement.dataset.peculeOuverture;"));
        // La recette ne joue que ce que le système peut dire d'une appli qu'il connaît.
        assert_eq!(Etat::de("oui"), Some(Etat::Oui));
        assert_eq!(Etat::de("a-approuver"), Some(Etat::AApprouver));
        assert_eq!(Etat::de("indisponible"), None);
        for etat in [Etat::Non, Etat::Oui, Etat::AApprouver] {
            assert_eq!(Etat::du_jeu(etat.pour_le_jeu()), etat);
        }
    }
}
