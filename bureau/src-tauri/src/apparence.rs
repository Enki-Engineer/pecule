// Ce que la fenêtre retient et montre d'elle-même : la taille de l'affichage, gardée d'une ouverture à l'autre dans
// le dossier des données, et l'icône du Dock, que l'écran de Pécule laisse choisir. L'écran n'a aucune API de la
// coque : il demande par une adresse à elle (« pecule-action://zoom », « pecule-action://icone »), depuis une page
// de Pécule seulement.
use std::path::Path;

use serde_json::{json, Value};
use tauri::{AppHandle, Manager};

use crate::Coque;

/// Les tailles par lesquelles passe le menu « Présentation » ; celles que proposent les réglages de Pécule en sont
/// (`ZOOM_LEVELS`, `src/lib/desktop.ts`).
pub const PALIERS: [f64; 11] = [0.5, 0.67, 0.75, 0.8, 0.9, 1.0, 1.1, 1.25, 1.5, 1.75, 2.0];
/// Bornes de la taille de l'affichage.
pub const ZOOM_MIN: f64 = PALIERS[0];
pub const ZOOM_MAX: f64 = PALIERS[PALIERS.len() - 1];

/// La taille au-dessus (ou au-dessous) de celle en cours.
pub fn palier_voisin(zoom: f64, plus_grand: bool) -> f64 {
    let voisin = if plus_grand { PALIERS.iter().find(|p| **p > zoom + 0.005) } else { PALIERS.iter().rev().find(|p| **p < zoom - 0.005) };
    voisin.copied().unwrap_or(if plus_grand { ZOOM_MAX } else { ZOOM_MIN })
}

/// Ce que la fenêtre écrit sur une page de Pécule pour lui dire la taille en cours : la page n'a pas d'autre moyen
/// de la connaître, et ses réglages la montrent.
pub fn dire_zoom(zoom: f64) -> String {
    format!("document.documentElement.dataset.peculeZoom = '{}'; window.dispatchEvent(new Event('pecule-zoom'));", (zoom * 100.0).round())
}

/// La fenêtre à son ouverture, en points : la largeur que l'écran permet, entre celle d'avant (1 280) et 1 440.
/// À 1 280 points, le panneau de l'assistant ouvert (400 points, proposé à partir de cette largeur) ne laissait à
/// la page que 578 points — la mise en page d'une fenêtre étroite : chiffres clés par deux, réglages en une
/// colonne. À 1 440, elle en garde 738 et ses écrans restent ceux d'un ordinateur.
pub const LARGEUR: f64 = 1280.0;
pub const LARGEUR_AISEE: f64 = 1440.0;
pub const HAUTEUR: f64 = 860.0;

/// Ce que la fenêtre annonce d'elle-même aux pages et au serveur (« User-Agent »). Le début est celui de toute
/// fenêtre du système — WebKit sur Mac ; sous Windows celui d'Edge, dont `moteur` est la version (WebView2) —, pour
/// que la page y lise le bon système : ses touches (« ⌘K » ou « Ctrl K »), le nom de l'appareil. La fin est à elle :
/// c'est par elle qu'un Pécule en ligne sait qu'il est dans l'appli (`isShellAgent`, src/lib/desktop.ts).
pub fn annonce(windows: bool, moteur: Option<&str>, agent: &str, version: &str) -> String {
    if !windows {
        return format!("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) {agent}/{version}");
    }
    // Edge ne dit que son numéro majeur ; une version illisible : celui d'un Edge récent, sans rien inventer de plus.
    let majeur = moteur.and_then(|m| m.split('.').next()).filter(|m| !m.is_empty() && m.len() <= 4 && m.bytes().all(|c| c.is_ascii_digit())).unwrap_or("140");
    format!("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/{majeur}.0.0.0 Safari/537.36 Edg/{majeur}.0.0.0 {agent}/{version}")
}

/// La taille de la fenêtre à son ouverture, d'après la largeur de l'écran (en points) quand elle est connue : toute
/// sa largeur s'il a entre 1 280 et 1 440 points, 1 440 au-delà. Un écran plus étroit, ou inconnu : la taille d'avant.
pub fn ouverture(ecran: Option<f64>) -> (f64, f64) {
    match ecran {
        Some(largeur) if largeur.is_finite() => (largeur.clamp(LARGEUR, LARGEUR_AISEE), HAUTEUR),
        _ => (LARGEUR, HAUTEUR),
    }
}

const FICHIER: &str = "fenetre.json";

/// Taille au-delà de laquelle une réponse du serveur n'est pas lue comme un logo.
const LOGO_MAX: u64 = 4 * 1024 * 1024;

/// Le logo d'origine de Pécule : c'est l'icône de l'appli elle-même, que le Dock sait déjà montrer.
const LOGO_D_ORIGINE: &str = "sable";

/// Ce que la fenêtre retient d'une ouverture à l'autre (`fenetre.json`, dans le dossier des données).
fn retenu(dossier: &Path) -> serde_json::Map<String, Value> {
    std::fs::read_to_string(dossier.join(FICHIER)).ok().and_then(|texte| serde_json::from_str::<Value>(&texte).ok()).and_then(|v| v.as_object().cloned()).unwrap_or_default()
}

fn retenir(dossier: &Path, cle: &str, valeur: Value) {
    let mut tout = retenu(dossier);
    tout.insert(cle.to_string(), valeur);
    crate::lieu::ecrire_prive(dossier, FICHIER, &format!("{}\n", Value::Object(tout)));
}

/// La taille de l'affichage gardée dans le dossier des données ; 1 (taille réelle) s'il n'y en a pas.
pub fn zoom_garde(dossier: &Path) -> f64 {
    retenu(dossier).get("zoom").and_then(Value::as_f64).filter(|z| (ZOOM_MIN..=ZOOM_MAX).contains(z)).unwrap_or(1.0)
}

pub fn garder_zoom(dossier: &Path, zoom: f64) {
    retenir(dossier, "zoom", json!(zoom));
}

/// Des octets tirés au sort, sans paquet de plus : ceux du système sur Mac et Linux ; ailleurs (Windows), ce que la
/// bibliothèque standard tire elle-même du système pour ses tables de hachage — une clé neuve à chaque appel.
pub fn hasard(octets: &mut [u8]) {
    #[cfg(unix)]
    {
        use std::io::Read;
        if std::fs::File::open("/dev/urandom").and_then(|mut f| f.read_exact(octets)).is_ok() {
            return;
        }
    }
    use std::hash::{BuildHasher, Hasher};
    for morceau in octets.chunks_mut(8) {
        let tire = std::collections::hash_map::RandomState::new().build_hasher().finish().to_le_bytes();
        morceau.copy_from_slice(&tire[..morceau.len()]);
    }
}

/// L'identifiant de cet ordinateur pour les notifications : tiré une fois, gardé avec le reste. Il ne donne aucun
/// droit — le serveur ne rend les notifications qu'au membre connecté — : il distingue cette appli d'une autre.
pub fn appareil(dossier: &Path) -> String {
    if let Some(garde) = retenu(dossier).get("appareil").and_then(Value::as_str).filter(|a| a.len() == 32 && a.chars().all(|c| c.is_ascii_hexdigit())) {
        return garde.to_string();
    }
    let mut octets = [0u8; 16];
    hasard(&mut octets);
    let identifiant: String = octets.iter().map(|o| format!("{o:02x}")).collect();
    retenir(dossier, "appareil", json!(identifiant));
    identifiant
}

/// Le numéro de la dernière notification que l'appli a relevée ; rien tant qu'elle n'a jamais relevé.
pub fn vues(dossier: &Path) -> Option<u64> {
    retenu(dossier).get("notifications_vues").and_then(Value::as_u64)
}

pub fn garder_vues(dossier: &Path, dernier: u64) {
    if vues(dossier) != Some(dernier) {
        retenir(dossier, "notifications_vues", json!(dernier));
    }
}

/// Un identifiant de logo, tel que Pécule les nomme (« sable », « 14-juillet ») : rien d'autre n'entre dans une adresse.
pub fn identifiant_de_logo(texte: &str) -> Option<String> {
    let propre = !texte.is_empty() && texte.len() <= 40 && texte.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-');
    propre.then(|| texte.to_string())
}

/// Le logo que la page annonce pour l'écran d'accueil (« /icons/coffre/<logo>-180.png ») : c'est celui du Dock.
pub fn logo_de_la_page(lien: &str) -> Option<String> {
    let nom = lien.rsplit('/').next()?.strip_suffix("-180.png")?;
    lien.contains("/icons/coffre/").then(|| identifiant_de_logo(nom)).flatten()
}

/// L'image d'un logo, prise dans l'appli elle-même : Pécule y est embarqué avec ses logos, que ses données vivent
/// sur cet ordinateur ou sur un serveur. Au-delà de la borne, ce n'est pas un logo.
fn lire_logo(pecule: &Path, logo: &str) -> Option<Vec<u8>> {
    let fichier = pecule.join("dist").join("client").join("icons").join("coffre").join(format!("{logo}-512.png"));
    let taille = std::fs::metadata(&fichier).ok()?.len();
    (taille > 0 && taille < LOGO_MAX).then(|| std::fs::read(&fichier).ok()).flatten()
}

/// Pose dans le Dock le logo choisi à l'écran. Il y reste tant que l'appli est ouverte : quittée, le Dock montre
/// l'icône de l'appli elle-même — celle du logo d'origine.
pub fn poser_icone(app: &AppHandle, logo: String) {
    let coque = app.state::<Coque>();
    {
        let mut en_place = coque.icone.lock().unwrap();
        if *en_place == logo {
            return;
        }
        *en_place = logo.clone();
    }
    let app = app.clone();
    if logo == LOGO_D_ORIGINE {
        // Rien à dessiner : le Dock reprend l'icône de l'appli.
        let rendue = app.run_on_main_thread(|| dessiner(None)).is_ok();
        coque.noter(json!({ "icone": logo, "ok": rendue }));
        return;
    }
    let pecule = coque.pecule.clone();
    std::thread::spawn(move || {
        let image = lire_logo(&pecule, &logo);
        let trouvee = image.is_some();
        if let Some(octets) = image {
            let _ = app.run_on_main_thread(move || dessiner(Some(&octets)));
        }
        app.state::<Coque>().noter(json!({ "icone": logo, "ok": trouvee }));
    });
}

/// L'icône d'une appli de Mac laisse une marge autour d'elle et a les coins ronds ; le logo de Pécule est un carré
/// plein, d'un bord à l'autre. Il est redessiné avec la marge et l'arrondi de l'icône de l'appli
/// (`bureau/fabriquer.mjs`, et le « rx » de `public/icons/icon.svg`).
#[cfg(target_os = "macos")]
fn dessiner(octets: Option<&[u8]>) {
    use objc2::{AnyThread, MainThreadMarker};
    use objc2_app_kit::{NSApplication, NSBezierPath, NSCompositingOperation, NSImage};
    use objc2_foundation::{NSData, NSPoint, NSRect, NSSize};

    let Some(fil) = MainThreadMarker::new() else { return };
    let Some(octets) = octets else {
        // Sans image, le Dock montre l'icône de l'appli.
        unsafe { NSApplication::sharedApplication(fil).setApplicationIconImage(None) };
        return;
    };
    let Some(logo) = NSImage::initWithData(NSImage::alloc(), &NSData::with_bytes(octets)) else { return };
    let cote = 1024.0;
    let icone = NSImage::initWithSize(NSImage::alloc(), NSSize::new(cote, cote));
    #[allow(deprecated)]
    unsafe {
        icone.lockFocus();
        let cadre = NSRect::new(NSPoint::new(100.0, 100.0), NSSize::new(824.0, 824.0));
        let arrondi = 824.0 * 114.0 / 512.0;
        NSBezierPath::bezierPathWithRoundedRect_xRadius_yRadius(cadre, arrondi, arrondi).addClip();
        logo.drawInRect_fromRect_operation_fraction(cadre, NSRect::ZERO, NSCompositingOperation::SourceOver, 1.0);
        icone.unlockFocus();
        NSApplication::sharedApplication(fil).setApplicationIconImage(Some(&icone));
    }
}
#[cfg(not(target_os = "macos"))]
fn dessiner(_: Option<&[u8]>) {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn la_fenetre_annonce_son_systeme_puis_l_appli() {
        // Sur Mac : l'annonce de toujours, à l'octet près (des sessions gardées la portent).
        assert_eq!(annonce(false, None, "PeculeBureau", "1.102.0"), "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) PeculeBureau/1.102.0");
        assert_eq!(annonce(false, Some("143.0.3650.75"), "PeculeBureau", "1.102.0"), annonce(false, None, "PeculeBureau", "1.102.0"));
        // Sous Windows : celle d'Edge, à son numéro majeur ; rien n'y dit « Mac ».
        let w = annonce(true, Some("143.0.3650.75"), "PeculeBureau", "1.102.0");
        assert_eq!(w, "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0 PeculeBureau/1.102.0");
        assert!(!w.contains("Mac"));
        // Une version illisible ne passe pas telle quelle dans l'annonce.
        for etrange in [None, Some(""), Some("abc"), Some("14 3.0"), Some("99999.1")] {
            let a = annonce(true, etrange, "PeculeBureau", "1.102.0");
            assert!(a.contains("Chrome/140.0.0.0") && a.ends_with(" PeculeBureau/1.102.0"), "{a}");
        }
    }

    #[test]
    fn ne_retient_qu_un_identifiant_de_logo() {
        assert_eq!(identifiant_de_logo("sable").as_deref(), Some("sable"));
        assert_eq!(identifiant_de_logo("14-juillet").as_deref(), Some("14-juillet"));
        for faux in ["", "../secret", "sable.png", "Sable", "a/b", "sable?x=1", &"a".repeat(41)] {
            assert_eq!(identifiant_de_logo(faux), None, "{faux}");
        }
    }

    #[test]
    fn lit_le_logo_que_la_page_annonce() {
        assert_eq!(logo_de_la_page("/icons/coffre/noel-180.png").as_deref(), Some("noel"));
        assert_eq!(logo_de_la_page("http://127.0.0.1:47800/icons/coffre/sable-180.png").as_deref(), Some("sable"));
        assert_eq!(logo_de_la_page("/apple-touch-icon.png"), None);
        assert_eq!(logo_de_la_page("/ailleurs/sable-180.png"), None);
    }

    #[test]
    fn s_ouvre_a_la_largeur_que_l_ecran_permet() {
        // Un écran de 13 pouces d'aujourd'hui (1 470 points), un grand écran : 1 440 points.
        assert_eq!(ouverture(Some(1470.0)), (1440.0, 860.0));
        assert_eq!(ouverture(Some(2560.0)), (1440.0, 860.0));
        // Entre les deux, toute la largeur de l'écran.
        assert_eq!(ouverture(Some(1440.0)), (1440.0, 860.0));
        assert_eq!(ouverture(Some(1366.0)), (1366.0, 860.0));
        // Un écran plus étroit, inconnu ou illisible : la taille d'avant.
        assert_eq!(ouverture(Some(1280.0)), (1280.0, 860.0));
        assert_eq!(ouverture(Some(1024.0)), (1280.0, 860.0));
        assert_eq!(ouverture(None), (1280.0, 860.0));
        assert_eq!(ouverture(Some(f64::NAN)), (1280.0, 860.0));
    }

    #[test]
    fn passe_d_une_taille_a_sa_voisine() {
        assert_eq!(palier_voisin(1.0, true), 1.1);
        assert_eq!(palier_voisin(1.0, false), 0.9);
        assert_eq!(palier_voisin(0.75, true), 0.8);
        assert_eq!(palier_voisin(0.77, false), 0.75);
        assert_eq!(palier_voisin(2.0, true), 2.0);
        assert_eq!(palier_voisin(0.5, false), 0.5);
        assert_eq!(dire_zoom(0.75), "document.documentElement.dataset.peculeZoom = '75'; window.dispatchEvent(new Event('pecule-zoom'));");
    }

    #[test]
    fn garde_la_taille_de_l_affichage() {
        let dossier = std::env::temp_dir().join(format!("pecule-essai-fenetre-{}", std::process::id()));
        std::fs::create_dir_all(&dossier).unwrap();
        assert_eq!(zoom_garde(&dossier), 1.0);
        garder_zoom(&dossier, 0.75);
        assert_eq!(zoom_garde(&dossier), 0.75);
        std::fs::write(dossier.join(FICHIER), "{\"zoom\": 12}").unwrap();
        assert_eq!(zoom_garde(&dossier), 1.0);
        // L'identifiant de l'ordinateur se tire une fois, et la taille choisie ensuite ne l'efface pas.
        let identifiant = appareil(&dossier);
        assert_eq!(identifiant.len(), 32);
        garder_zoom(&dossier, 0.9);
        assert_eq!(appareil(&dossier), identifiant);
        assert_eq!(zoom_garde(&dossier), 0.9);
        std::fs::remove_dir_all(&dossier).unwrap();
    }
}
