//! « Ouvrir Pécule à l'ouverture de session » : l'appli s'inscrit auprès du système, qui la lance quand la personne
//! ouvre sa session. C'est le système qui tient cette liste (sur Mac : Réglages Système → Général → Ouverture) et la
//! personne peut y retirer l'appli sans passer par elle : la coque n'en garde donc rien, elle demande au système où
//! il en est, et l'écrit sur la page de Pécule (`data-pecule-ouverture`), dont le réglage en dépend.
//!
//! Sur Mac seulement, pour l'instant : ailleurs la coque n'en écrit rien, et la page ne propose pas le réglage.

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
pub fn dire_a(app: &AppHandle, fenetre: &tauri::WebviewWindow) {
    if cfg!(not(target_os = "macos")) {
        return;
    }
    let (app, fenetre) = (app.clone(), fenetre.clone());
    std::thread::spawn(move || {
        let _ = fenetre.eval(dire(etat(&app)));
    });
}

/// Ce que la page demande (`shellAction("ouverture")`) : « oui », l'appli s'inscrit ; « non », elle se retire ;
/// « reglages », les réglages du système s'ouvrent là où l'on rétablit ce qu'on y a coupé. Puis la page apprend où
/// en est le système — c'est lui qui a le dernier mot, pas le geste.
pub fn demander(app: &AppHandle, geste: &str) {
    if cfg!(not(target_os = "macos")) {
        return;
    }
    let coque = app.state::<Coque>();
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

#[cfg(not(target_os = "macos"))]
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
