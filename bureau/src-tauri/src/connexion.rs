// Entrer dans la fenêtre par sa clé d'accès, en passant par le navigateur (`src/lib/window-login.ts`).
//
// Ouverte sur un Pécule en ligne, la fenêtre ne sait pas présenter une clé d'accès ; le navigateur, si. La page de
// connexion demande donc à la coque d'ouvrir le navigateur sur le serveur — à une adresse que la coque fabrique
// elle-même, sur le Pécule qu'elle a reconnu — et, quand le navigateur rend la main à l'appli par son schéma
// d'adresse (« pecule://connexion?code=…&etat=… »), la coque rend le code à la page. Elle ne sait rien de plus :
// ni la preuve qui fait valoir le code (la page la garde), ni qui est connecté. Ce que n'importe quel site ou
// programme lui envoie par ce schéma ne touche la page que si c'est le retour d'une demande partie d'elle, il y a peu.
use std::time::Duration;

use tauri::Url;

/// Le schéma d'adresse que l'appli déclare au système (`Info.plist`).
pub const SCHEMA: &str = "pecule";
/// La page d'accord, sur le serveur.
const PAGE_D_ACCORD: &str = "/ouvrir-appli";
/// Combien de temps une demande attend son retour : le temps de se connecter dans le navigateur.
pub const ATTENTE: Duration = Duration::from_secs(600);

/// Une valeur tirée au hasard (numéro de demande, code) : de 43 à 128 signes, de ceux qui s'écrivent dans une adresse.
pub fn jeton(texte: &str) -> bool {
    (43..=128).contains(&texte.len()) && texte.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

/// Le défi : l'empreinte de la preuve que garde la page — 43 signes, ni plus ni moins.
pub fn defi(texte: &str) -> bool {
    texte.len() == 43 && jeton(texte)
}

/// L'adresse de la page d'accord, sur le serveur reconnu ; rien si la demande n'a pas la forme attendue.
pub fn page_d_accord(origine: &Url, defi: &str, etat: &str) -> Option<Url> {
    if !self::defi(defi) || !jeton(etat) {
        return None;
    }
    let mut adresse = origine.join(PAGE_D_ACCORD).ok()?;
    adresse.query_pairs_mut().append_pair("defi", defi).append_pair("etat", etat);
    Some(adresse)
}

/// Ce que le navigateur rend à l'appli : le code et le numéro de la demande ; rien si ce n'est pas un retour bien formé.
pub fn retour(adresse: &Url) -> Option<(String, String)> {
    if adresse.scheme() != SCHEMA || adresse.host_str() != Some("connexion") {
        return None;
    }
    let valeur = |nom: &str| adresse.query_pairs().find(|(n, _)| n == nom).map(|(_, v)| v.to_string()).filter(|v| jeton(v));
    Some((valeur("code")?, valeur("etat")?))
}

/// Ce que la coque dit à la page au retour du navigateur : un événement qui porte « code.numéro de demande », et rien
/// d'écrit sur la page — si personne n'écoute plus (demande annulée), le code ne reste nulle part.
/// À n'appeler qu'avec ce que `retour` a rendu : rien là-dedans ne sort d'une chaîne.
pub fn dire(code: &str, etat: &str) -> String {
    format!("window.dispatchEvent(new CustomEvent('pecule-connexion', {{ detail: '{code}.{etat}' }}));")
}

/// La demande en cours est-elle celle de ce retour ? Même numéro, même serveur — la fenêtre a pu changer de Pécule
/// entre-temps —, et pas trop tard.
pub fn attendu(demande: &(String, Url, std::time::Instant), etat: &str, ici: &Url) -> bool {
    demande.0 == etat && demande.1.origin() == ici.origin() && demande.2.elapsed() <= ATTENTE
}

#[cfg(test)]
mod tests {
    use super::*;

    const DEFI: &str = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
    const ETAT: &str = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
    const CODE: &str = "3q2-7wAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

    #[test]
    fn fabrique_la_page_d_accord_sur_le_serveur_reconnu() {
        let origine = Url::parse("https://pecule.exemple.fr/").unwrap();
        let adresse = page_d_accord(&origine, DEFI, ETAT).unwrap();
        assert_eq!(adresse.as_str(), format!("https://pecule.exemple.fr/ouvrir-appli?defi={DEFI}&etat={ETAT}"));
        // La page ne choisit ni le serveur, ni le chemin : seulement deux valeurs, de la forme attendue.
        for faux in ["", "court", "a b", "../ailleurs", "https://autre.exemple", &format!("{DEFI}&vers=x"), &format!("{DEFI}x")] {
            assert!(page_d_accord(&origine, faux, ETAT).is_none(), "défi « {faux} »");
        }
        for faux in ["", "court", "é".repeat(43).as_str(), &"a".repeat(129), &format!("{ETAT}#x")] {
            assert!(page_d_accord(&origine, DEFI, faux).is_none(), "numéro « {faux} »");
        }
    }

    #[test]
    fn ne_lit_qu_un_retour_bien_forme() {
        let lu = retour(&Url::parse(&format!("pecule://connexion?code={CODE}&etat={ETAT}")).unwrap());
        assert_eq!(lu, Some((CODE.to_string(), ETAT.to_string())));
        for faux in [
            format!("pecule://ailleurs?code={CODE}&etat={ETAT}"),
            format!("https://connexion/?code={CODE}&etat={ETAT}"),
            format!("pecule-action://connexion?code={CODE}&etat={ETAT}"),
            format!("pecule://connexion?code={CODE}"),
            format!("pecule://connexion?etat={ETAT}"),
            format!("pecule://connexion?code=court&etat={ETAT}"),
            format!("pecule://connexion?code={CODE}%27%3Balert(1)%2F%2F&etat={ETAT}"),
            "pecule://connexion".to_string(),
        ] {
            assert_eq!(retour(&Url::parse(&faux).unwrap()), None, "{faux}");
        }
    }

    #[test]
    fn ne_dit_a_la_page_que_des_signes_d_adresse() {
        let dit = dire(CODE, ETAT);
        assert!(dit.contains(&format!("detail: '{CODE}.{ETAT}'")));
        assert_eq!(dit.matches('\'').count(), 4);
        assert!(!dit.contains("dataset"), "rien ne reste écrit sur la page");
    }

    #[test]
    fn ne_rend_que_le_retour_de_la_demande_en_cours_sur_le_meme_serveur() {
        let ici = Url::parse("https://pecule.exemple.fr/connexion").unwrap();
        let demande = (ETAT.to_string(), Url::parse("https://pecule.exemple.fr/").unwrap(), std::time::Instant::now());
        assert!(attendu(&demande, ETAT, &ici));
        assert!(!attendu(&demande, CODE, &ici), "un autre numéro de demande");
        // La fenêtre a changé de Pécule depuis la demande : le retour de l'ancien n'est pas pour le nouveau.
        assert!(!attendu(&demande, ETAT, &Url::parse("https://autre.exemple.fr/connexion").unwrap()));
        assert!(!attendu(&demande, ETAT, &Url::parse("http://pecule.exemple.fr/connexion").unwrap()));
        if let Some(ancienne) = std::time::Instant::now().checked_sub(ATTENTE + Duration::from_secs(1)) {
            assert!(!attendu(&(ETAT.to_string(), Url::parse("https://pecule.exemple.fr/").unwrap(), ancienne), ETAT, &ici), "une demande trop ancienne");
        }
    }
}
