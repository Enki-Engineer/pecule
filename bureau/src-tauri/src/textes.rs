//! Les mots de la coque, dans la langue du système. Ils viennent de Pécule (`src/lib/desktop-texts.ts`), par un fichier
//! embarqué, `textes.json` : chaque langue, chaque texte sous son nom.
//!
//! Tout ce que la fenêtre montre passe par là, y compris ce qu'un autre dit : le superviseur, qui ne sait pas dans
//! quelle langue on le lit, écrit ses textes sous leur nom, avec leurs variables (`src/lib/desktop-stops.ts`) — la
//! coque les rend (`dit`) — ; une raison de la coque se montre dans la langue de la fenêtre et se note en français au
//! journal (`Raison`). Ce que le système répond est cité tel quel.

use std::collections::HashMap;
use std::sync::OnceLock;

use serde_json::Value;

/// Les mots d'une langue, par leur nom.
pub type Textes = HashMap<String, String>;

/// La langue où Pécule est écrit : celle du journal, et le repli quand il ne parle pas celle du système.
const FRANCAIS: &str = "fr";

fn tous() -> &'static HashMap<String, Textes> {
    static TOUS: OnceLock<HashMap<String, Textes>> = OnceLock::new();
    TOUS.get_or_init(|| serde_json::from_str(include_str!("../textes.json")).unwrap_or_default())
}

/// Les mots de la coque pour une langue du système (« de_DE », « it-IT ») ; le français quand Pécule ne la parle pas.
pub fn pour(systeme: &str) -> (String, Textes) {
    let voulue = systeme.to_lowercase();
    let langue = voulue.split(['-', '_']).next().unwrap_or(FRANCAIS);
    let langue = if tous().contains_key(langue) { langue } else { FRANCAIS };
    (langue.to_string(), tous().get(langue).cloned().unwrap_or_default())
}

/// Un texte du superviseur, `{ "id": …, "vars": { … } }`, dans ces mots-là ; une de ses variables peut être elle-même
/// un texte (la raison d'un arrêt). Rien si la coque ne connaît pas ce texte, ou s'il lui manque une variable : la
/// phrase française qui l'accompagne vaut mieux qu'une phrase à trous.
pub fn dit(textes: &Textes, quoi: &Value) -> Option<String> {
    let mut reste = textes.get(quoi["id"].as_str()?)?.as_str();
    let mut phrase = String::new();
    // D'une seule passe : une accolade que porterait une valeur — le nom d'un dossier — n'est pas une variable.
    while let Some((avant, suite)) = reste.split_once('{') {
        let (nom, apres) = suite.split_once('}')?;
        phrase.push_str(avant);
        match &quoi["vars"][nom] {
            Value::String(valeur) => phrase.push_str(valeur),
            Value::Number(valeur) => phrase.push_str(&valeur.to_string()),
            texte @ Value::Object(_) => phrase.push_str(&dit(textes, texte)?),
            _ => return None,
        }
        reste = apres;
    }
    phrase.push_str(reste);
    Some(phrase)
}

/// Pourquoi un geste de la coque n'a pas abouti.
#[derive(Debug, PartialEq)]
pub enum Raison {
    /// Une raison de Pécule, par le nom de son texte : sur Mac, c'est toujours le système qui répond.
    #[cfg_attr(target_os = "macos", allow(dead_code))]
    Nous(&'static str),
    /// Ce que le système a répondu, tel quel.
    Systeme(String),
}

impl Raison {
    /// Ce qu'on en montre, dans les mots de la fenêtre.
    pub fn dans(&self, textes: &Textes) -> String {
        match self {
            Raison::Nous(id) => textes.get(*id).cloned().unwrap_or_else(|| id.to_string()),
            Raison::Systeme(reponse) => reponse.clone(),
        }
    }
}

/// Pour le journal : toujours en français.
impl std::fmt::Display for Raison {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        static AUCUN: OnceLock<Textes> = OnceLock::new();
        f.write_str(&self.dans(tous().get(FRANCAIS).unwrap_or_else(|| AUCUN.get_or_init(Textes::new))))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn la_langue_du_systeme_est_suivie_et_le_francais_sert_de_repli() {
        for (systeme, langue) in [("de_DE", "de"), ("IT-it", "it"), ("en", "en"), ("es-419", "es"), ("fr-CA", "fr"), ("pt_PT", "fr"), ("", "fr"), ("C", "fr")] {
            assert_eq!(pour(systeme).0, langue, "« {systeme} »");
        }
        assert_eq!(pour("en").1["retry"], "Try again");
    }

    #[test]
    fn un_texte_du_superviseur_se_dit_dans_la_langue_de_la_fenetre() {
        let port = json!({ "id": "stopPortOther", "vars": { "port": 47800 } });
        assert_eq!(dit(&pour("fr").1, &port).as_deref(), Some("Le port 47800 de cet ordinateur est déjà pris par un autre programme."));
        assert_eq!(dit(&pour("en").1, &port).as_deref(), Some("Port 47800 on this computer is already taken by another program."));
        // Une variable qui est elle-même un texte suit la même langue ; un signal est cité tel quel.
        let arret = |raison: Value| json!({ "id": "stopDatabaseStopped", "vars": { "raison": raison } });
        assert_eq!(dit(&pour("it").1, &arret(json!({ "id": "exitCode", "vars": { "code": 1 } }))).as_deref(), Some("Il database si è fermato (codice 1)."));
        assert_eq!(dit(&pour("de").1, &arret(json!("SIGKILL"))).as_deref(), Some("Die Datenbank ist stehen geblieben (SIGKILL)."));
        // Sans variable, le superviseur n'en écrit aucune.
        assert_eq!(dit(&pour("es").1, &json!({ "id": "linkSilent" })).as_deref(), Some("Pécule no responde."));
    }

    #[test]
    fn une_valeur_ne_se_lit_pas_comme_une_variable() {
        let base = json!({ "id": "stopSettingsLost", "vars": { "base": "/tmp/{reglages}/base", "reglages": "/tmp/x" } });
        assert_eq!(dit(&pour("fr").1, &base).as_deref(), Some("Le dossier des données porte une base (/tmp/{reglages}/base), mais plus ses réglages (/tmp/x) : Pécule ne peut pas l'ouvrir."));
    }

    #[test]
    fn un_texte_inconnu_ou_a_trous_laisse_la_place_a_la_phrase_francaise() {
        let en = pour("en").1;
        for quoi in [
            Value::Null,
            json!("Essai"),
            json!({ "id": "jamaisVu" }),
            json!({ "id": 3 }),
            json!({ "id": "stopPortOther" }),
            json!({ "id": "stopPortOther", "vars": { "porte": 1 } }),
            json!({ "id": "stopPortOther", "vars": { "port": null } }),
            json!({ "id": "stopDatabaseStopped", "vars": { "raison": { "id": "jamaisVu" } } }),
        ] {
            assert_eq!(dit(&en, &quoi), None, "{quoi}");
        }
    }

    #[test]
    fn une_raison_se_montre_dans_la_langue_de_la_fenetre_et_se_note_en_francais() {
        let nous = Raison::Nous("whyOtherEntry");
        assert_eq!(nous.dans(&pour("en").1), "the account already has an entry that isn't Pécule's");
        assert_eq!(nous.to_string(), "le compte porte déjà une entrée qui n'est pas celle de Pécule");
        let systeme = Raison::Systeme("Permission denied (os error 13)".to_string());
        assert_eq!(systeme.dans(&pour("de").1), "Permission denied (os error 13)");
        assert_eq!(systeme.to_string(), "Permission denied (os error 13)");
    }
}
