//! La barre des menus de l'appli : ses règles. Les menus eux-mêmes sont construits dans `main.rs` (`menu`), où leurs
//! gestes sont faits (`action_menu`) ; ici, ce qui se décide sans fenêtre — les écrans du menu « Aller », ce qui se
//! grise, ce que la coque dit à la page — et s'essaie sur toute machine.
//!
//! Un élément qui mène à un écran de Pécule ou demande un geste à sa page ne vaut que devant un Pécule : sur l'écran
//! de démarrage ou celui du lieu, il est grisé. Un écran que le foyer a retiré l'est aussi, comme un geste que sa
//! page ne nomme pas — c'est elle qui dit l'un et l'autre (`shellNote("menu")`, src/client/shellMenu.ts), pour le
//! Pécule ouvert seulement.
//! Le menu de l'icône dans le Dock (`du_dock`, posé par `dock.rs`) reprend quelques-uns de ces éléments, sous la
//! même règle.

use serde_json::{json, Value};

/// Un écran du menu « Aller » (`ecrans.json`, fabriqué par `scripts/bureau-textes.ts` d'après le menu de l'appli).
#[derive(Clone, Debug, PartialEq)]
pub struct Ecran {
    /// Le texte de la coque qui le nomme (`textes.json`).
    pub texte: String,
    /// Son adresse dans Pécule.
    pub vers: String,
    /// Sa famille : un filet sépare deux familles.
    pub famille: String,
    /// Le chiffre de son raccourci, s'il en a un.
    pub touche: Option<String>,
    /// L'écran facultatif dont il dépend : le foyer peut le retirer.
    pub module: Option<String>,
}

/// Les écrans du menu « Aller », dans l'ordre du menu de l'appli.
pub fn ecrans() -> Vec<Ecran> {
    let lus: Vec<Value> = serde_json::from_str(include_str!("../ecrans.json")).unwrap_or_default();
    let texte = |valeur: &Value| valeur.as_str().map(str::to_string);
    lus.iter()
        .filter_map(|e| Some(Ecran { texte: texte(&e["texte"])?, vers: texte(&e["vers"])?, famille: texte(&e["famille"])?, touche: texte(&e["touche"]), module: texte(&e["module"]) }))
        .collect()
}

/// L'identifiant de l'élément de menu qui ouvre un écran : la demande elle-même, telle que la page la lira.
pub fn element_d_ecran(vers: &str) -> String {
    format!("aller:{vers}")
}

/// Les éléments qui demandent un geste à la page de Pécule, hors ceux du menu « Aller ».
pub const A_LA_PAGE: [&str; 12] = ["reglages", "manuel", "recherche", "assistant", "assistant-plein", "replier", "montants", "raccourcis", "operation", "conversation", "synchroniser", "depot"];

/// Les gestes que la coque fait elle-même, mais qui n'ont de sens que devant une page de Pécule : imprimer l'écran.
pub const DEVANT_PECULE: [&str; 1] = ["imprimer"];

/// Les gestes qui ne s'offrent que si la page les nomme (`avec`) : ceux qu'un Pécule en ligne d'avant eux ne sait pas
/// faire — l'appli se met à jour à son rythme, le serveur au sien, et un élément qui ne ferait rien ne se propose
/// pas —, et celui qu'un foyer n'a pas toujours : saisir une opération quand aucun de ses comptes n'est tenu à la main.
pub const QUE_LA_PAGE_NOMME: [&str; 4] = ["operation", "conversation", "synchroniser", "depot"];

/// Ce qu'un élément du menu du Dock a de plus dans son identifiant : le journal de la coque dit d'où vient le geste.
pub const DU_DOCK: &str = "dock:";

/// Le menu de l'icône de l'appli dans le Dock : la recherche et une conversation neuve, les écrans les plus courants
/// — les cinq premiers raccourcis de « Aller » —, puis la synchronisation. `None` : un filet. Chaque élément porte
/// l'identifiant de son jumeau de la barre des menus et le texte de la coque qui le nomme (`textes.json`).
pub fn du_dock(ecrans: &[Ecran]) -> Vec<Option<(String, String)>> {
    let element = |id: &str, texte: &str| Some((id.to_string(), texte.to_string()));
    let mut menu = vec![element("recherche", "find"), element("conversation", "newConversation"), None];
    menu.extend(ecrans.iter().filter(|e| e.touche.as_deref().is_some_and(|t| ("1"..="5").contains(&t))).map(|e| Some((element_d_ecran(&e.vers), e.texte.clone()))));
    menu.extend([None, element("synchroniser", "sync")]);
    menu
}

/// Ce que la page lit pour un élément du menu (`shellMenuCommand`, src/lib/desktop.ts) ; rien pour un élément dont le
/// geste est celui de la coque.
pub fn demande(id: &str) -> Option<String> {
    match id {
        "reglages" => Some(element_d_ecran("/reglages")),
        "manuel" => Some(element_d_ecran("/manuel")),
        _ if id.starts_with("aller:/") || A_LA_PAGE.contains(&id) => Some(id.to_string()),
        _ => None,
    }
}

/// Un élément du menu est-il offert ? `None` : la règle n'en dit rien, il reste comme il est. `sur_pecule` : la
/// fenêtre montre une page du Pécule ouvert ; `retires` : les écrans facultatifs que son foyer a retirés et les
/// gestes que sa page n'a pas nommés (`retires`).
pub fn offert(id: &str, sur_pecule: bool, retires: &[String], ecrans: &[Ecran]) -> Option<bool> {
    if let Some(vers) = id.strip_prefix("aller:") {
        let module = ecrans.iter().find(|e| e.vers == vers).and_then(|e| e.module.as_ref());
        return Some(sur_pecule && !module.is_some_and(|m| retires.contains(m)));
    }
    if DEVANT_PECULE.contains(&id) {
        return Some(sur_pecule);
    }
    A_LA_PAGE.contains(&id).then_some(sur_pecule && !retires.iter().any(|r| r == id))
}

/// Ce qui ne s'offre pas, d'après ce que la page dit du foyer : les écrans qu'il a retirés (`sans` :
/// « crypto,impots ») — seuls comptent ceux que le menu connaît, dans son ordre —, puis les gestes de
/// `QUE_LA_PAGE_NOMME` qu'elle n'a pas nommés (`avec` : « conversation,synchroniser »). Une page qui n'a rien dit, ou
/// celle d'un Pécule d'avant ces gestes, n'en nomme aucun : aucun ne s'offre.
pub fn retires(sans: &str, avec: &str, ecrans: &[Ecran]) -> Vec<String> {
    let mut retires: Vec<String> = Vec::new();
    for nom in ecrans.iter().filter_map(|e| e.module.clone()) {
        if !retires.contains(&nom) && sans.split(',').any(|nomme| nomme == nom) {
            retires.push(nom);
        }
    }
    retires.extend(QUE_LA_PAGE_NOMME.iter().filter(|geste| !avec.split(',').any(|nomme| nomme == **geste)).map(|geste| geste.to_string()));
    retires
}

/// Ce que la coque fait jouer à la page pour lui dire une demande du menu : un évènement, que le composant qui sait
/// faire le geste retient. Personne ne l'a retenu — la page d'un Pécule d'avant ce menu, un écran sans coquille — :
/// pour un écran, la fenêtre y va par son adresse ; pour le reste, rien.
pub fn script(demande: &str) -> String {
    let repli = demande.strip_prefix("aller:").map(|vers| format!("location.assign({})", json!(vers))).unwrap_or_default();
    format!("(()=>{{const e=new CustomEvent('pecule-menu',{{detail:{},cancelable:true}});if(window.dispatchEvent(e)){{{repli}}}}})()", json!(demande))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    #[test]
    fn le_menu_aller_porte_des_ecrans_que_la_coque_sait_nommer() {
        let ecrans = ecrans();
        assert!(ecrans.len() >= 10, "le fichier des écrans se lit");
        let textes: HashMap<String, HashMap<String, String>> = serde_json::from_str(include_str!("../textes.json")).unwrap();
        for ecran in &ecrans {
            assert!(textes["fr"].contains_key(&ecran.texte), "{} n'a pas de texte", ecran.texte);
            assert!(ecran.vers.starts_with('/') && !ecran.vers.starts_with("//"), "{} n'est pas un chemin de Pécule", ecran.vers);
            // Un écran que le foyer peut retirer ne porte pas de raccourci : il se retrouverait grisé.
            assert!(ecran.touche.is_none() || ecran.module.is_none(), "{} porte un raccourci et peut être retiré", ecran.vers);
        }
        assert_eq!(ecrans[0].vers, "/");
        let touches: Vec<&String> = ecrans.iter().filter_map(|e| e.touche.as_ref()).collect();
        assert!(touches.iter().all(|t| t.len() == 1 && t.chars().all(|c| ('1'..='9').contains(&c))));
        assert!(touches.iter().enumerate().all(|(rang, t)| !touches[..rang].contains(t)), "un raccourci ne sert qu'un écran");
    }

    #[test]
    fn ne_propose_les_ecrans_que_devant_un_pecule_et_grise_ceux_que_le_foyer_a_retires() {
        let ecrans = ecrans();
        let aucun: Vec<String> = Vec::new();
        let crypto = vec!["crypto".to_string()];
        // Devant un Pécule : tout, sauf ce que le foyer a retiré.
        assert_eq!(offert("aller:/budget", true, &aucun, &ecrans), Some(true));
        assert_eq!(offert("aller:/patrimoine/crypto", true, &aucun, &ecrans), Some(true));
        assert_eq!(offert("aller:/patrimoine/crypto", true, &crypto, &ecrans), Some(false));
        assert_eq!(offert("aller:/patrimoine", true, &crypto, &ecrans), Some(true));
        assert_eq!(offert("recherche", true, &crypto, &ecrans), Some(true));
        // Hors d'un Pécule (écran de démarrage, choix du lieu) : rien de ce qui parle à sa page.
        for id in ["aller:/", "aller:/budget", "reglages", "manuel", "recherche", "assistant", "assistant-plein", "replier", "montants", "raccourcis", "operation", "conversation", "synchroniser", "depot", "imprimer"] {
            assert_eq!(offert(id, false, &aucun, &ecrans), Some(false), "{id}");
            assert_eq!(offert(id, true, &aucun, &ecrans), Some(true), "{id}");
        }
        // Un geste que la page n'a pas nommé — saisir une opération sans compte tenu à la main — est grisé, lui seul.
        let sans_saisie = retires("", "conversation,synchroniser,depot", &ecrans);
        assert_eq!(offert("operation", true, &sans_saisie, &ecrans), Some(false));
        assert_eq!(offert("conversation", true, &sans_saisie, &ecrans), Some(true));
        assert_eq!(offert("aller:/operations", true, &sans_saisie, &ecrans), Some(true));
        // La page d'un Pécule d'avant ces gestes n'en nomme aucun : aucun ne s'offre, le reste si.
        let d_avant = retires("crypto", "", &ecrans);
        for id in QUE_LA_PAGE_NOMME {
            assert_eq!(offert(id, true, &d_avant, &ecrans), Some(false), "{id}");
            assert!(A_LA_PAGE.contains(&id), "{id} : un geste que la page nomme lui est demandé");
        }
        for id in ["recherche", "assistant", "reglages", "aller:/budget", "imprimer"] {
            assert_eq!(offert(id, true, &d_avant, &ecrans), Some(true), "{id}");
        }
        // Imprimer est le geste de la coque : la page n'a rien à en dire.
        assert_eq!(offert("imprimer", true, &vec!["imprimer".to_string()], &ecrans), Some(true));
        assert_eq!(demande("imprimer"), None);
        // Ce qui est le geste de la coque ne dépend pas de la page.
        for id in ["quitter", "maj", "changer", "recharger", "zoom-plus", "oubli", "donnees", "journaux", "site"] {
            assert_eq!(offert(id, false, &aucun, &ecrans), None, "{id}");
            assert_eq!(demande(id), None, "{id}");
        }
    }

    #[test]
    fn ne_retient_des_ecrans_retires_que_ceux_que_le_menu_connait_et_des_gestes_que_ceux_que_la_page_nomme() {
        let ecrans = ecrans();
        let tous = "operation,conversation,synchroniser,depot";
        assert_eq!(retires("", tous, &ecrans), Vec::<String>::new());
        assert_eq!(retires("crypto", tous, &ecrans), vec!["crypto"]);
        // Dans l'ordre du menu, une fois chacun, sans ce qui n'est pas un écran facultatif.
        assert_eq!(retires("retraite,crypto,crypto,budget,../ailleurs,", tous, &ecrans), vec!["crypto", "retraite"]);
        assert_eq!(retires("Crypto, impots", tous, &ecrans), Vec::<String>::new());
        // Un geste ne se retire pas par `sans` : il s'offre s'il est nommé, quel que soit l'ordre, et rien d'autre
        // ne se nomme ainsi.
        assert_eq!(retires("operation,crypto,recherche,imprimer", "synchroniser,recherche,conversation,", &ecrans), vec!["crypto", "operation", "depot"]);
        // Rien de dit — pas encore, ou un Pécule d'avant ces gestes — : aucun.
        assert_eq!(retires("", "", &ecrans), vec!["operation", "conversation", "synchroniser", "depot"]);
        assert_eq!(retires("", "Operation, conversation", &ecrans), vec!["operation", "conversation", "synchroniser", "depot"]);
        // Un Pécule en ligne de la 1.109.0, qui ne connaît pas le dépôt : lui seul est grisé.
        assert_eq!(retires("", "operation,conversation,synchroniser", &ecrans), vec!["depot"]);
    }

    #[test]
    fn le_menu_du_dock_porte_la_recherche_une_conversation_les_ecrans_courants_et_la_synchronisation() {
        let ecrans = ecrans();
        let menu = du_dock(&ecrans);
        let ids: Vec<&str> = menu.iter().map(|e| e.as_ref().map_or("—", |(id, _)| id.as_str())).collect();
        assert_eq!(ids, ["recherche", "conversation", "—", "aller:/", "aller:/operations", "aller:/mois", "aller:/budget", "aller:/soldes", "—", "synchroniser"]);
        let textes: HashMap<String, HashMap<String, String>> = serde_json::from_str(include_str!("../textes.json")).unwrap();
        let aucun: Vec<String> = Vec::new();
        for (id, texte) in menu.iter().flatten() {
            // Chacun a son texte, parle à la page de Pécule — grisé hors d'elle —, et rien n'y dépend d'un écran facultatif.
            assert!(textes["fr"].contains_key(texte), "{texte} n'a pas de texte");
            assert!(demande(id).is_some(), "{id}");
            assert_eq!(offert(id, false, &aucun, &ecrans), Some(false), "{id}");
            assert_eq!(offert(id, true, &vec!["crypto".to_string(), "retraite".to_string(), "operation".to_string()], &ecrans), Some(true), "{id}");
        }
    }

    #[test]
    fn dit_a_la_page_ce_que_le_menu_demande() {
        assert_eq!(demande("reglages").as_deref(), Some("aller:/reglages"));
        assert_eq!(demande("manuel").as_deref(), Some("aller:/manuel"));
        assert_eq!(demande("operation").as_deref(), Some("operation"));
        assert_eq!(demande("conversation").as_deref(), Some("conversation"));
        assert_eq!(demande("synchroniser").as_deref(), Some("synchroniser"));
        assert_eq!(demande("depot").as_deref(), Some("depot"));
        assert_eq!(demande("aller:/budget").as_deref(), Some("aller:/budget"));
        assert_eq!(demande("recherche").as_deref(), Some("recherche"));
        // Un écran : la fenêtre y va d'elle-même si personne n'a pris la demande.
        let ecran = script("aller:/budget");
        assert!(ecran.contains("detail:\"aller:/budget\"") && ecran.contains("cancelable:true"));
        assert!(ecran.contains("if(window.dispatchEvent(e)){location.assign(\"/budget\")}"));
        // Un geste de l'écran : rien d'autre que la demande.
        assert!(script("recherche").ends_with("if(window.dispatchEvent(e)){}})()"));
        // Ce qui est écrit dans le script l'est comme une valeur, jamais comme du code.
        let force = script("aller:/a\"+alert(1)+\"");
        assert!(force.contains("detail:\"aller:/a\\\"+alert(1)+\\\"\"") && force.contains("location.assign(\"/a\\\"+alert(1)+\\\"\")"));
    }
}
