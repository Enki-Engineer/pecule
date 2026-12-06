// Ce que la fenêtre retient et montre d'elle-même : la taille de l'affichage, gardée d'une ouverture à l'autre dans
// le dossier des données, et l'icône du Dock — sous Windows, celle de la barre des tâches —, que l'écran de Pécule
// laisse choisir. L'écran n'a aucune API de la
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

/// La page a-t-elle pris la taille voulue ? Son échelle (`devicePixelRatio`) est celle de l'écran multipliée par la
/// taille de l'affichage : à deux centièmes près, c'est elle — deux paliers voisins sont à plus de six centièmes
/// l'un de l'autre. Une échelle qui ne se lit pas ne prouve rien : rien n'est alors redonné.
#[cfg(any(windows, test))]
pub fn zoom_pris(vue: f64, ecran: f64, voulu: f64) -> bool {
    let attendue = ecran * voulu;
    !(vue.is_finite() && vue > 0.0 && attendue.is_finite() && attendue > 0.0) || (vue / attendue - 1.0).abs() < 0.02
}

/// Combien de fois la fenêtre relit la taille que la page a prise, et la redonne si elle n'y est pas.
#[cfg(any(windows, test))]
pub const ZOOM_RELECTURES: u8 = 4;

/// Le temps laissé avant de relire une taille que la page n'avait pas, en millisecondes : elle met un instant à
/// prendre celle qu'on vient de lui donner, et ce n'est qu'à la seconde lecture de suite qu'on la lui redonne.
#[cfg(any(windows, test))]
pub const ZOOM_DOUTE: u64 = 250;

/// Le temps laissé à la page avant de relire sa taille, en millisecondes : de plus en plus long — une page qui n'a
/// pas fini de se charger ne prend pas mieux la taille au second coup qu'au premier.
#[cfg(any(windows, test))]
pub fn zoom_relu_apres(reste: u8) -> u64 {
    250 << u32::from(ZOOM_RELECTURES.saturating_sub(reste).min(3))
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

/// La plus petite taille que la fenêtre accepte : celle d'un téléphone étroit, où Pécule tient encore.
pub const LARGEUR_MIN: f64 = 380.0;
pub const HAUTEUR_MIN: f64 = 560.0;

/// Au-delà, ce n'est pas une taille de fenêtre : un fichier abîmé, pas un choix.
const TAILLE_MAX: f64 = 20_000.0;

/// Le temps sans changement après lequel une taille est tenue pour choisie : tirer sur le bord d'une fenêtre en
/// annonce des dizaines par seconde, et seule la dernière compte.
pub const REPOS: std::time::Duration = std::time::Duration::from_millis(400);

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

/// Une taille de fenêtre qui vaut d'être gardée, en points entiers : lisible, et pas plus petite que la fenêtre ne
/// peut l'être — une fenêtre réduite dans la barre des tâches s'annonce à zéro point sous Windows.
pub fn taille_valable((largeur, hauteur): (f64, f64)) -> Option<(f64, f64)> {
    let (largeur, hauteur) = (largeur.round(), hauteur.round());
    let lisible = largeur.is_finite() && hauteur.is_finite();
    (lisible && (LARGEUR_MIN..=TAILLE_MAX).contains(&largeur) && (HAUTEUR_MIN..=TAILLE_MAX).contains(&hauteur)).then_some((largeur, hauteur))
}

/// La taille de la fenêtre à son ouverture, en points. Celle que la personne lui a donnée la dernière fois
/// (`taille_gardee`), ramenée à l'écran quand on en donne un — elle l'a peut-être choisie sur un autre, plus grand ;
/// sans écran, telle quelle. Sans taille gardée, d'après la largeur de l'écran quand elle est connue : toute sa
/// largeur s'il a entre 1 280 et 1 440 points, 1 440 au-delà ; un écran plus étroit, ou inconnu : la taille d'avant.
pub fn ouverture(ecran: Option<(f64, f64)>, gardee: Option<(f64, f64)>) -> (f64, f64) {
    let ecran = ecran.filter(|(largeur, hauteur)| largeur.is_finite() && hauteur.is_finite() && *largeur > 0.0 && *hauteur > 0.0);
    match (gardee.and_then(taille_valable), ecran) {
        (Some((largeur, hauteur)), Some((ecran_l, ecran_h))) => (largeur.min(ecran_l).max(LARGEUR_MIN), hauteur.min(ecran_h).max(HAUTEUR_MIN)),
        (Some(taille), None) => taille,
        (None, Some((ecran_l, _))) => (ecran_l.clamp(LARGEUR, LARGEUR_AISEE), HAUTEUR),
        (None, None) => (LARGEUR, HAUTEUR),
    }
}

/// Sous Windows, la taille et le coin d'une fenêtre pour qu'elle tienne dans la zone de travail de son écran —
/// l'écran sans la barre des tâches. Rien ne l'y ramène d'office comme sur Mac : sur un écran de 1 024 points, elle
/// s'ouvrait à 1 028, le bas sous la barre des tâches (relevé le 05/12/2026 sur la machine de GitHub). `zone` : le
/// coin et la taille de cette zone ; `cadre` : ce que la fenêtre ajoute autour de sa page (titre, menus, bords) ;
/// `voulue` : la taille demandée pour la page ; `coin` : où est la fenêtre ; `choisi` : c'est la place qu'on lui
/// avait donnée (`place_gardee`), pas celle où Windows vient de la poser. Tout en points. La page garde la taille
/// voulue si la zone en a la place, sinon ce que la zone en laisse — jamais moins que la plus petite fenêtre. Le
/// coin que Windows a choisi ne bouge que s'il laissait la fenêtre dépasser ; celui qu'on a choisi ne bouge pas :
/// `en_vue` a dit que la fenêtre s'y laisse reprendre, et c'est là qu'on l'attend. Une mesure illisible ne change
/// rien.
#[cfg(any(windows, test))]
pub fn dans_la_zone(zone: (f64, f64, f64, f64), cadre: (f64, f64), voulue: (f64, f64), coin: (f64, f64), choisi: bool) -> ((f64, f64), (f64, f64)) {
    let (zone_x, zone_y, zone_l, zone_h) = zone;
    let lisible = [zone_x, zone_y, zone_l, zone_h, cadre.0, cadre.1, voulue.0, voulue.1, coin.0, coin.1].iter().all(|mesure| mesure.is_finite());
    if !lisible || zone_l <= 0.0 || zone_h <= 0.0 || cadre.0 < 0.0 || cadre.1 < 0.0 {
        return (voulue, coin);
    }
    let largeur = voulue.0.min(zone_l - cadre.0).max(LARGEUR_MIN).round();
    let hauteur = voulue.1.min(zone_h - cadre.1).max(HAUTEUR_MIN).round();
    if choisi {
        return ((largeur, hauteur), coin);
    }
    // Le coin le plus loin où la fenêtre tient encore ; dans une zone plus petite qu'elle, le coin de la zone.
    let x = coin.0.min(zone_x + zone_l - (largeur + cadre.0)).max(zone_x).round();
    let y = coin.1.min(zone_y + zone_h - (hauteur + cadre.1)).max(zone_y).round();
    ((largeur, hauteur), (x, y))
}

/// Au-delà, ce n'est pas le coin d'une fenêtre : un fichier abîmé, pas une place.
const PLACE_MAX: f64 = 100_000.0;

/// Ce qu'un écran doit montrer de la barre de titre d'une fenêtre pour qu'on puisse la reprendre : sa hauteur, et
/// de quoi la saisir en largeur. `BORD` : ce dont le haut d'une fenêtre de Windows dépasse de son écran quand elle
/// le touche (ses bords invisibles).
const BARRE: f64 = 28.0;
const PRISE: f64 = 120.0;
const BORD: f64 = 8.0;

/// La place d'une fenêtre qui vaut d'être gardée : son coin haut gauche, en unités entières du bureau du système —
/// des points sur Mac, des pixels sous Windows, où deux écrans n'ont pas toujours la même échelle : c'est ce que le
/// système dit de la fenêtre, et ce qu'on lui redonne tel quel. Un écran à gauche du principal, ou au-dessus, a des
/// coordonnées négatives.
pub fn place_valable((x, y): (f64, f64)) -> Option<(f64, f64)> {
    let (x, y) = (x.round(), y.round());
    (x.is_finite() && y.is_finite() && x.abs() <= PLACE_MAX && y.abs() <= PLACE_MAX).then_some((x, y))
}

/// Une fenêtre large de `largeur`, posée à cette place, se laisse-t-elle reprendre ? Il faut qu'un des écrans
/// branchés (`ecrans` : coin et taille de chacun, mêmes unités) montre sa barre de titre : toute sa hauteur, et de
/// quoi la saisir. Sinon la place n'est pas rendue — l'écran où la fenêtre vivait n'est plus là, ou a changé de
/// côté —, et le système la pose où il veut. Sans écran à lire, rien n'est rendu non plus : une fenêtre posée hors
/// de vue ne se rattrape pas.
pub fn en_vue(place: (f64, f64), largeur: f64, ecrans: &[(f64, f64, f64, f64)]) -> bool {
    let Some((x, y)) = place_valable(place) else { return false };
    if !(largeur.is_finite() && largeur > 0.0) {
        return false;
    }
    ecrans.iter().any(|&(ecran_x, ecran_y, ecran_l, ecran_h)| {
        let lisible = [ecran_x, ecran_y, ecran_l, ecran_h].iter().all(|mesure| mesure.is_finite()) && ecran_l > 0.0 && ecran_h > 0.0;
        // Ce que cet écran montre de la barre de titre, en largeur.
        let montre = (x + largeur).min(ecran_x + ecran_l) - x.max(ecran_x);
        lisible && montre >= PRISE.min(largeur) && y >= ecran_y - BORD && y + BARRE <= ecran_y + ecran_h
    })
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
    // Le fichier est relu, complété, puis récrit : une écriture à la fois, ou celle d'un autre fil y perdrait sa clé.
    let _une_a_la_fois = crate::lieu::ECRITURE.lock().unwrap_or_else(|e| e.into_inner());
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

/// La taille que la personne a donnée à la fenêtre, en points ; rien tant qu'elle ne l'a pas changée, ou si ce qui
/// est écrit n'est pas une taille.
pub fn taille_gardee(dossier: &Path) -> Option<(f64, f64)> {
    let tout = retenu(dossier);
    let taille = tout.get("taille").and_then(Value::as_array).filter(|t| t.len() == 2)?;
    taille_valable((taille[0].as_f64()?, taille[1].as_f64()?))
}

/// Garde la taille de la fenêtre pour la prochaine ouverture. Rend ce qui est gardé ; rien si ce n'est pas une
/// taille, et le fichier n'est pas récrit pour celle qu'il porte déjà.
pub fn garder_taille(dossier: &Path, taille: (f64, f64)) -> Option<(f64, f64)> {
    let (largeur, hauteur) = taille_valable(taille)?;
    if taille_gardee(dossier) != Some((largeur, hauteur)) {
        // En points entiers : ce que relit `taille_gardee`, et rien qui change d'un écran à l'autre.
        retenir(dossier, "taille", json!([largeur as u32, hauteur as u32]));
    }
    Some((largeur, hauteur))
}

/// La place que la personne a donnée à la fenêtre (`place_valable`) ; rien tant qu'elle ne l'a pas déplacée, ou si
/// ce qui est écrit n'est pas une place.
pub fn place_gardee(dossier: &Path) -> Option<(f64, f64)> {
    let tout = retenu(dossier);
    let place = tout.get("place").and_then(Value::as_array).filter(|p| p.len() == 2)?;
    place_valable((place[0].as_f64()?, place[1].as_f64()?))
}

/// Garde la place de la fenêtre pour la prochaine ouverture. Rend ce qui est gardé ; rien si ce n'est pas une
/// place, et le fichier n'est pas récrit pour celle qu'il porte déjà.
pub fn garder_place(dossier: &Path, place: (f64, f64)) -> Option<(f64, f64)> {
    let (x, y) = place_valable(place)?;
    if place_gardee(dossier) != Some((x, y)) {
        retenir(dossier, "place", json!([x as i64, y as i64]));
    }
    Some((x, y))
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

/// Pose dans le Dock (sous Windows : dans la barre des tâches) le logo choisi à l'écran. Il y reste tant que l'appli
/// est ouverte : quittée, l'ordinateur montre l'icône de l'appli elle-même — celle du logo d'origine.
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
        let pour_dessin = app.clone();
        let rendue = app.run_on_main_thread(move || dessiner(&pour_dessin, None)).is_ok();
        coque.noter(json!({ "icone": logo, "ok": rendue }));
        return;
    }
    let pecule = coque.pecule.clone();
    std::thread::spawn(move || {
        let image = lire_logo(&pecule, &logo);
        let trouvee = image.is_some();
        if let Some(octets) = image {
            let pour_dessin = app.clone();
            let _ = app.run_on_main_thread(move || dessiner(&pour_dessin, Some(&octets)));
        }
        app.state::<Coque>().noter(json!({ "icone": logo, "ok": trouvee }));
    });
}

/// L'icône d'une appli de Mac laisse une marge autour d'elle et a les coins ronds ; le logo de Pécule est un carré
/// plein, d'un bord à l'autre. Il est redessiné avec la marge et l'arrondi de l'icône de l'appli
/// (`bureau/fabriquer.mjs`, et le « rx » de `public/icons/icon.svg`).
#[cfg(target_os = "macos")]
fn dessiner(_: &AppHandle, octets: Option<&[u8]>) {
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

/// Les points d'un logo de Pécule — un PNG carré —, en rouge, vert, bleu et opacité, et son côté. Rien si ce n'est
/// pas une image carrée lisible.
#[cfg(any(windows, test))]
fn points_du_logo(octets: &[u8]) -> Option<(Vec<u8>, usize)> {
    let mut lecteur = png::Decoder::new(std::io::Cursor::new(octets));
    lecteur.set_transformations(png::Transformations::normalize_to_color8() | png::Transformations::ALPHA);
    let mut lecteur = lecteur.read_info().ok()?;
    let mut points = vec![0u8; lecteur.output_buffer_size()?];
    let image = lecteur.next_frame(&mut points).ok()?;
    let (largeur, hauteur) = (image.width as usize, image.height as usize);
    if largeur != hauteur || !(16..=2048).contains(&largeur) || image.bit_depth != png::BitDepth::Eight {
        return None;
    }
    let points = match image.color_type {
        png::ColorType::Rgba => points.get(..largeur * hauteur * 4)?.to_vec(),
        png::ColorType::GrayscaleAlpha => points.get(..largeur * hauteur * 2)?.chunks_exact(2).flat_map(|p| [p[0], p[0], p[0], p[1]]).collect(),
        _ => return None,
    };
    Some((points, largeur))
}

/// Des points (rouge, vert, bleu, opacité) écrits en PNG.
#[cfg(any(windows, test))]
fn en_png(points: &[u8], cote: usize) -> Result<Vec<u8>, String> {
    let mut fichier = Vec::new();
    let mut ecrivain = png::Encoder::new(&mut fichier, cote as u32, cote as u32);
    ecrivain.set_color(png::ColorType::Rgba);
    ecrivain.set_depth(png::BitDepth::Eight);
    let mut ecrivain = ecrivain.write_header().map_err(|e| e.to_string())?;
    ecrivain.write_image_data(points).map_err(|e| e.to_string())?;
    ecrivain.finish().map_err(|e| e.to_string())?;
    Ok(fichier)
}

/// Arrondit les coins d'une image carrée comme ceux de l'icône de l'appli (le « rx » de `public/icons/icon.svg` :
/// 114 pour 512). Hors de l'arrondi un point devient transparent ; sur son bord, il l'est pour la part qui dépasse.
#[cfg(any(windows, test))]
fn arrondir(points: &mut [u8], cote: usize) {
    if cote < 8 || points.len() != cote * cote * 4 {
        return;
    }
    let rayon = cote as f64 * 114.0 / 512.0;
    let coin = rayon.ceil() as usize;
    for y in 0..cote {
        for x in 0..cote {
            let (a_gauche, a_droite, en_haut, en_bas) = (x < coin, x >= cote - coin, y < coin, y >= cote - coin);
            if !((a_gauche || a_droite) && (en_haut || en_bas)) {
                continue;
            }
            // Le centre de l'arrondi de ce coin ; seize sondes par point, pour un bord sans escalier.
            let (cx, cy) = (if a_gauche { rayon } else { cote as f64 - rayon }, if en_haut { rayon } else { cote as f64 - rayon });
            let mut dedans = 0u32;
            for sonde in 0..16 {
                let (px, py) = (x as f64 + ((sonde % 4) as f64 + 0.5) / 4.0, y as f64 + ((sonde / 4) as f64 + 0.5) / 4.0);
                let (dx, dy) = (px - cx, py - cy);
                let vers_le_coin = (if a_gauche { dx < 0.0 } else { dx > 0.0 }) && (if en_haut { dy < 0.0 } else { dy > 0.0 });
                if !vers_le_coin || dx * dx + dy * dy <= rayon * rayon {
                    dedans += 1;
                }
            }
            let opacite = (y * cote + x) * 4 + 3;
            points[opacite] = ((points[opacite] as u32 * dedans + 8) / 16) as u8;
        }
    }
}

/// Réduit une image carrée à un côté plus petit : chaque point est la moyenne de ceux qu'il recouvre, les couleurs
/// pesées par leur opacité — un bord transparent ne les ternit pas.
#[cfg(any(windows, test))]
fn reduire(points: &[u8], cote: usize, vers: usize) -> Vec<u8> {
    if vers == 0 || vers >= cote || points.len() != cote * cote * 4 {
        return points.to_vec();
    }
    let mut rendu = Vec::with_capacity(vers * vers * 4);
    for y in 0..vers {
        let (y0, y1) = (y * cote / vers, ((y + 1) * cote).div_ceil(vers).min(cote));
        for x in 0..vers {
            let (x0, x1) = (x * cote / vers, ((x + 1) * cote).div_ceil(vers).min(cote));
            let (mut rouge, mut vert, mut bleu, mut opacite, mut nombre) = (0u64, 0u64, 0u64, 0u64, 0u64);
            for sy in y0..y1 {
                for sx in x0..x1 {
                    let p = &points[(sy * cote + sx) * 4..][..4];
                    let poids = p[3] as u64;
                    rouge += p[0] as u64 * poids;
                    vert += p[1] as u64 * poids;
                    bleu += p[2] as u64 * poids;
                    opacite += poids;
                    nombre += 1;
                }
            }
            if opacite == 0 {
                rendu.extend_from_slice(&[0, 0, 0, 0]);
            } else {
                let moyenne = |somme: u64| ((somme + opacite / 2) / opacite) as u8;
                rendu.extend_from_slice(&[moyenne(rouge), moyenne(vert), moyenne(bleu), ((opacite + nombre / 2) / nombre) as u8]);
            }
        }
    }
    rendu
}

/// Les icônes que la coque a données à sa fenêtre sous Windows, qui ne les copie pas : elles vivent tant qu'elles
/// servent. `origine` : celles que la fenêtre portait avant le premier choix (l'icône de l'appli) ; `posees` : les
/// nôtres, la petite et la grande ; `image` : les points de la grande et son côté, que la recette relit.
#[cfg(windows)]
struct Icones {
    origine: Option<(isize, isize)>,
    posees: Option<(isize, isize)>,
    image: Option<(Vec<u8>, usize)>,
}
#[cfg(windows)]
static ICONES: std::sync::Mutex<Icones> = std::sync::Mutex::new(Icones { origine: None, posees: None, image: None });

/// Une icône de Windows faite de ces points : bleu, vert, rouge et opacité, de haut en bas, et le masque d'un bit
/// par point (1 : transparent), aux rangées alignées sur seize bits.
#[cfg(windows)]
fn icone_de(points: &[u8], cote: usize) -> Option<isize> {
    use windows::Win32::UI::WindowsAndMessaging::CreateIcon;
    let couleurs: Vec<u8> = points.chunks_exact(4).flat_map(|p| [p[2], p[1], p[0], p[3]]).collect();
    let rangee = cote.div_ceil(16) * 2;
    let mut masque = vec![0u8; rangee * cote];
    for (i, p) in points.chunks_exact(4).enumerate() {
        if p[3] == 0 {
            masque[(i / cote) * rangee + (i % cote) / 8] |= 0x80 >> ((i % cote) % 8);
        }
    }
    unsafe { CreateIcon(None, cote as i32, cote as i32, 1, 32, masque.as_ptr(), couleurs.as_ptr()) }.ok().map(|icone| icone.0 as isize)
}

#[cfg(windows)]
fn detruire(icones: (isize, isize)) {
    use windows::Win32::UI::WindowsAndMessaging::{DestroyIcon, HICON};
    for icone in [icones.0, icones.1] {
        unsafe {
            let _ = DestroyIcon(HICON(icone as *mut core::ffi::c_void));
        }
    }
}

/// Sous Windows, l'icône de la barre des tâches est celle de la fenêtre : la petite (sa barre de titre) et la grande
/// (la barre des tâches, le passage d'une fenêtre à l'autre). Le logo y va d'un bord à l'autre, les coins arrondis
/// comme l'icône de l'appli, réduit aux tailles que Windows demande. Sans image, la fenêtre reprend les icônes
/// qu'elle portait : celles de l'appli.
#[cfg(windows)]
fn dessiner(app: &AppHandle, octets: Option<&[u8]>) {
    use windows::Win32::Foundation::{LPARAM, WPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{GetSystemMetrics, SendMessageW, ICON_BIG, ICON_SMALL, SM_CXICON, SM_CXSMICON, WM_SETICON};

    let Some(fenetre) = app.get_webview_window(crate::PRINCIPALE).and_then(|f| f.hwnd().ok()) else { return };
    // Rend l'icône que la fenêtre portait jusque-là.
    let poser = |genre: u32, icone: isize| unsafe { SendMessageW(fenetre, WM_SETICON, Some(WPARAM(genre as usize)), Some(LPARAM(icone))).0 };
    let nouvelles = octets.and_then(points_du_logo).and_then(|(mut points, cote)| {
        arrondir(&mut points, cote);
        let taille = |mesure| (unsafe { GetSystemMetrics(mesure) }.max(16) as usize).min(cote);
        let (petit, grand) = (taille(SM_CXSMICON), taille(SM_CXICON));
        let image = reduire(&points, cote, grand);
        let petite = icone_de(&reduire(&points, cote, petit), petit)?;
        let Some(grande) = icone_de(&image, grand) else {
            detruire((petite, 0));
            return None;
        };
        Some((petite, grande, image, grand))
    });
    let mut icones = ICONES.lock().unwrap();
    match nouvelles {
        Some((petite, grande, image, cote)) => {
            let avant = (poser(ICON_SMALL, petite), poser(ICON_BIG, grande));
            if icones.origine.is_none() {
                icones.origine = Some(avant);
            }
            if let Some(anciennes) = icones.posees.replace((petite, grande)) {
                detruire(anciennes);
            }
            icones.image = Some((image, cote));
        }
        None => {
            if let Some((petite, grande)) = icones.origine {
                poser(ICON_SMALL, petite);
                poser(ICON_BIG, grande);
            }
            if let Some(anciennes) = icones.posees.take() {
                detruire(anciennes);
            }
            icones.image = None;
        }
    }
}

/// Pour la recette : l'image de la grande icône donnée à la fenêtre, en PNG — si c'est bien elle que la fenêtre porte.
#[cfg(windows)]
pub fn icone_posee(app: &AppHandle) -> Result<Vec<u8>, String> {
    use windows::Win32::Foundation::{LPARAM, WPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{SendMessageW, ICON_BIG, WM_GETICON};

    let fenetre = app.get_webview_window(crate::PRINCIPALE).and_then(|f| f.hwnd().ok()).ok_or("pas de fenêtre")?;
    let icones = ICONES.lock().unwrap();
    let (Some((_, grande)), Some((points, cote))) = (icones.posees, icones.image.as_ref()) else { return Err("la fenêtre porte l'icône de l'appli".into()) };
    let portee = unsafe { SendMessageW(fenetre, WM_GETICON, Some(WPARAM(ICON_BIG as usize)), Some(LPARAM(0))) }.0;
    if portee != grande {
        return Err("la fenêtre ne porte pas l'icône que l'appli lui a donnée".into());
    }
    en_png(points, *cote)
}

#[cfg(not(any(target_os = "macos", windows)))]
fn dessiner(_: &AppHandle, _: Option<&[u8]>) {}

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
    fn fait_d_un_logo_une_icone_de_fenetre() {
        // Un vrai logo de Pécule : un carré plein de 512 points, sans transparence.
        let logo = std::fs::read(concat!(env!("CARGO_MANIFEST_DIR"), "/../../public/icons/coffre/noel-512.png")).unwrap();
        let (mut points, cote) = points_du_logo(&logo).unwrap();
        assert_eq!((cote, points.len()), (512, 512 * 512 * 4));
        assert!(points.chunks_exact(4).all(|p| p[3] == 255));
        // Les coins s'arrondissent : le coin lui-même devient transparent, le centre et le milieu des bords restent pleins.
        arrondir(&mut points, cote);
        let opacite = |points: &[u8], cote: usize, x: usize, y: usize| points[(y * cote + x) * 4 + 3];
        for (x, y) in [(0, 0), (511, 0), (0, 511), (511, 511), (20, 20), (491, 491)] {
            assert_eq!(opacite(&points, cote, x, y), 0, "{x},{y}");
        }
        for (x, y) in [(256, 256), (256, 0), (0, 256), (511, 256), (256, 511), (114, 114), (40, 40)] {
            assert_eq!(opacite(&points, cote, x, y), 255, "{x},{y}");
        }
        // Le bord de l'arrondi est adouci : des points ni pleins ni vides.
        assert!(points.chunks_exact(4).any(|p| p[3] > 0 && p[3] < 255));
        // Réduite aux tailles de Windows, l'image garde ses coins.
        for vers in [16, 20, 24, 32, 40, 48, 64] {
            let petite = reduire(&points, cote, vers);
            assert_eq!(petite.len(), vers * vers * 4);
            assert_eq!(opacite(&petite, vers, 0, 0), 0, "{vers}");
            assert_eq!(opacite(&petite, vers, vers / 2, vers / 2), 255, "{vers}");
        }
        // Une couleur unie reste la même, et un bord transparent ne la ternit pas.
        let mut uni = [200u8, 100, 50, 255].repeat(64 * 64);
        arrondir(&mut uni, 64);
        assert!(reduire(&uni, 64, 16).chunks_exact(4).filter(|p| p[3] > 0).all(|p| p[..3] == [200, 100, 50]));
        // Écrite en PNG, elle se relit telle quelle.
        let grande = reduire(&points, cote, 32);
        assert_eq!(points_du_logo(&en_png(&grande, 32).unwrap()), Some((grande, 32)));
        // Ce qui n'est pas un logo n'est pas lu.
        assert_eq!(points_du_logo(b"pas une image"), None);
        assert_eq!(points_du_logo(&en_png(&[0u8; 8 * 8 * 4], 8).unwrap()), None);
        // Rien à réduire : l'image est rendue telle quelle.
        assert_eq!(reduire(&uni, 64, 64), uni);
    }

    #[test]
    fn s_ouvre_a_la_largeur_que_l_ecran_permet() {
        let sur = |largeur: f64| ouverture(Some((largeur, 1000.0)), None);
        // Un écran de 13 pouces d'aujourd'hui (1 470 points), un grand écran : 1 440 points.
        assert_eq!(sur(1470.0), (1440.0, 860.0));
        assert_eq!(sur(2560.0), (1440.0, 860.0));
        // Entre les deux, toute la largeur de l'écran.
        assert_eq!(sur(1440.0), (1440.0, 860.0));
        assert_eq!(sur(1366.0), (1366.0, 860.0));
        // Un écran plus étroit, inconnu ou illisible : la taille d'avant.
        assert_eq!(sur(1280.0), (1280.0, 860.0));
        assert_eq!(sur(1024.0), (1280.0, 860.0));
        assert_eq!(ouverture(None, None), (1280.0, 860.0));
        assert_eq!(sur(f64::NAN), (1280.0, 860.0));
        assert_eq!(ouverture(Some((1470.0, f64::NAN)), None), (1280.0, 860.0));
        assert_eq!(ouverture(Some((0.0, 0.0)), None), (1280.0, 860.0));
        // La hauteur de l'écran ne change rien à une première ouverture : c'est le système qui y ramène la fenêtre.
        assert_eq!(ouverture(Some((1470.0, 700.0)), None), (1440.0, 860.0));
    }

    #[test]
    fn s_ouvre_a_la_taille_gardee() {
        let grand = Some((2560.0, 1440.0));
        // La taille choisie la dernière fois, plus étroite ou plus large que celle d'une première ouverture.
        assert_eq!(ouverture(grand, Some((1100.0, 720.0))), (1100.0, 720.0));
        assert_eq!(ouverture(grand, Some((1900.0, 1200.0))), (1900.0, 1200.0));
        assert_eq!(ouverture(grand, Some((380.0, 560.0))), (380.0, 560.0));
        // Choisie sur un écran plus grand que celui du moment : ramenée à lui, en largeur comme en hauteur.
        assert_eq!(ouverture(Some((1470.0, 956.0)), Some((1900.0, 1200.0))), (1470.0, 956.0));
        assert_eq!(ouverture(Some((1470.0, 956.0)), Some((1100.0, 1200.0))), (1100.0, 956.0));
        // Un écran plus petit que la fenêtre ne peut l'être : elle garde sa plus petite taille.
        assert_eq!(ouverture(Some((320.0, 480.0)), Some((1100.0, 720.0))), (380.0, 560.0));
        // Sans écran qui la borne (sur Mac, c'est le système qui ramène la fenêtre à son écran) : telle quelle.
        assert_eq!(ouverture(None, Some((2000.0, 1200.0))), (2000.0, 1200.0));
        assert_eq!(ouverture(None, Some((1100.0, 720.0))), (1100.0, 720.0));
        assert_eq!(ouverture(Some((f64::NAN, 900.0)), Some((1100.0, 720.0))), (1100.0, 720.0));
        // Ce qui n'est pas une taille ne compte pas : la fenêtre s'ouvre comme la première fois.
        for fausse in [(0.0, 0.0), (379.0, 720.0), (1100.0, 559.0), (f64::NAN, 720.0), (1100.0, f64::INFINITY), (-1100.0, 720.0), (30_000.0, 720.0)] {
            assert_eq!(ouverture(grand, Some(fausse)), (1440.0, 860.0), "{fausse:?}");
        }
    }

    #[test]
    fn tient_dans_la_zone_de_travail_de_l_ecran() {
        // Un cadre de Windows : seize points de bords, le titre, les menus et le bord du bas.
        let cadre = (16.0, 59.0);
        // Un grand écran (1 920 × 1 080, barre des tâches de 40 points) : la taille voulue, là où Windows l'a posée.
        let grand = (0.0, 0.0, 1920.0, 1040.0);
        assert_eq!(dans_la_zone(grand, cadre, (1440.0, 860.0), (26.0, 26.0), false), ((1440.0, 860.0), (26.0, 26.0)));
        // … ramenée dans l'écran si son coin la faisait dépasser, sans changer de taille.
        assert_eq!(dans_la_zone(grand, cadre, (1440.0, 860.0), (600.0, 400.0), false), ((1440.0, 860.0), (464.0, 121.0)));
        // L'écran de la machine d'essai (1 024 × 768) : ce que la zone laisse à la page, cadre déduit.
        let petit = (0.0, 0.0, 1024.0, 728.0);
        assert_eq!(dans_la_zone(petit, cadre, (1280.0, 860.0), (26.0, 26.0), false), ((1008.0, 669.0), (0.0, 0.0)));
        // Un portable de 1 366 × 768 : toute la largeur moins le cadre, et la hauteur qui reste.
        assert_eq!(dans_la_zone((0.0, 0.0, 1366.0, 728.0), cadre, (1366.0, 860.0), (52.0, 52.0), false), ((1350.0, 669.0), (0.0, 0.0)));
        // Une taille gardée qui tient : rien ne bouge.
        assert_eq!(dans_la_zone(petit, cadre, (900.0, 620.0), (40.0, 30.0), false), ((900.0, 620.0), (40.0, 30.0)));
        // Une barre des tâches posée à gauche ou en haut décale la zone : le coin la suit.
        assert_eq!(dans_la_zone((60.0, 0.0, 1860.0, 1080.0), cadre, (1440.0, 860.0), (0.0, 0.0), false), ((1440.0, 860.0), (60.0, 0.0)));
        assert_eq!(dans_la_zone((0.0, 48.0, 1920.0, 1032.0), cadre, (1440.0, 860.0), (26.0, 0.0), false), ((1440.0, 860.0), (26.0, 48.0)));
        // Un second écran, à gauche du principal : ses points sont négatifs.
        assert_eq!(dans_la_zone((-1280.0, 0.0, 1280.0, 984.0), cadre, (1440.0, 860.0), (-1200.0, 300.0), false), ((1264.0, 860.0), (-1280.0, 65.0)));
        // Une zone plus petite que la plus petite fenêtre : celle-ci, au coin de la zone.
        assert_eq!(dans_la_zone((0.0, 0.0, 320.0, 480.0), cadre, (1280.0, 860.0), (10.0, 10.0), false), ((LARGEUR_MIN, HAUTEUR_MIN), (0.0, 0.0)));
        // Une place qu'on lui avait donnée ne bouge pas, même si la fenêtre y dépasse : seule sa taille est bornée.
        assert_eq!(dans_la_zone(grand, cadre, (1440.0, 860.0), (600.0, 400.0), true), ((1440.0, 860.0), (600.0, 400.0)));
        assert_eq!(dans_la_zone(petit, cadre, (1280.0, 860.0), (41.0, 31.0), true), ((1008.0, 669.0), (41.0, 31.0)));
        // Une télévision réglée à 300 % (1 280 × 672 points sous sa barre des tâches, cadre de 12 × 54) : 900 × 620
        // gardés s'y rouvrent à 900 × 618, là où on avait posé la fenêtre — ou ramenés en haut, posés par Windows.
        let tele = (0.0, 0.0, 1280.0, 672.0);
        assert_eq!(dans_la_zone(tele, (12.0, 54.0), (900.0, 620.0), (51.0, 29.0), true), ((900.0, 618.0), (51.0, 29.0)));
        assert_eq!(dans_la_zone(tele, (12.0, 54.0), (900.0, 620.0), (51.0, 29.0), false), ((900.0, 618.0), (51.0, 0.0)));
        // Une mesure illisible, une zone vide : rien n'est changé.
        for zone in [(0.0, 0.0, 0.0, 0.0), (0.0, 0.0, f64::NAN, 728.0), (0.0, f64::INFINITY, 1024.0, 728.0)] {
            assert_eq!(dans_la_zone(zone, cadre, (1280.0, 860.0), (26.0, 26.0), false), ((1280.0, 860.0), (26.0, 26.0)));
        }
        assert_eq!(dans_la_zone(petit, (-1.0, 59.0), (1280.0, 860.0), (26.0, 26.0), false), ((1280.0, 860.0), (26.0, 26.0)));
    }

    #[test]
    fn ne_retient_qu_une_taille_de_fenetre() {
        assert_eq!(taille_valable((1100.0, 720.0)), Some((1100.0, 720.0)));
        // En points entiers : une taille lue sur un écran à 125 ou 150 % ne tombe pas juste.
        assert_eq!(taille_valable((1100.4, 719.6)), Some((1100.0, 720.0)));
        assert_eq!(taille_valable((379.6, 559.5)), Some((380.0, 560.0)));
        // Une fenêtre réduite (zéro point sous Windows), plus petite qu'elle ne peut l'être, ou illisible.
        for fausse in [(0.0, 0.0), (379.4, 720.0), (1100.0, 559.4), (f64::NAN, 720.0), (f64::INFINITY, 720.0), (1100.0, -720.0), (1100.0, 20_001.0)] {
            assert_eq!(taille_valable(fausse), None, "{fausse:?}");
        }
    }

    #[test]
    fn garde_la_taille_de_la_fenetre() {
        let dossier = std::env::temp_dir().join(format!("pecule-essai-taille-{}", std::process::id()));
        std::fs::create_dir_all(&dossier).unwrap();
        // Rien n'est gardé tant que la fenêtre n'a pas changé de taille.
        assert_eq!(taille_gardee(&dossier), None);
        assert_eq!(garder_taille(&dossier, (1100.4, 719.6)), Some((1100.0, 720.0)));
        assert_eq!(taille_gardee(&dossier), Some((1100.0, 720.0)));
        assert_eq!(std::fs::read_to_string(dossier.join(FICHIER)).unwrap(), "{\"taille\":[1100,720]}\n");
        // Ce qui n'est pas une taille n'est pas écrit : celle d'avant reste.
        assert_eq!(garder_taille(&dossier, (0.0, 0.0)), None);
        assert_eq!(garder_taille(&dossier, (f64::NAN, 720.0)), None);
        assert_eq!(taille_gardee(&dossier), Some((1100.0, 720.0)));
        // La même taille ne récrit pas le fichier.
        let avant = std::fs::metadata(dossier.join(FICHIER)).unwrap().modified().unwrap();
        std::thread::sleep(std::time::Duration::from_millis(20));
        assert_eq!(garder_taille(&dossier, (1100.0, 720.0)), Some((1100.0, 720.0)));
        assert_eq!(std::fs::metadata(dossier.join(FICHIER)).unwrap().modified().unwrap(), avant);
        // Elle vit à côté du reste, sans rien en effacer — et le reste ne l'efface pas.
        garder_zoom(&dossier, 0.75);
        let identifiant = appareil(&dossier);
        garder_vues(&dossier, 12);
        assert_eq!(garder_taille(&dossier, (1500.0, 900.0)), Some((1500.0, 900.0)));
        assert_eq!((zoom_garde(&dossier), appareil(&dossier), vues(&dossier), taille_gardee(&dossier)), (0.75, identifiant, Some(12), Some((1500.0, 900.0))));
        // Un fichier qui dit autre chose qu'une taille : rien, comme une première ouverture.
        for abime in ["{\"taille\": 1100}", "{\"taille\": [1100]}", "{\"taille\": [1100, 720, 3]}", "{\"taille\": [\"1100\", \"720\"]}", "{\"taille\": [200, 100]}", "{\"taille\": null}", "pas du JSON"] {
            std::fs::write(dossier.join(FICHIER), abime).unwrap();
            assert_eq!(taille_gardee(&dossier), None, "{abime}");
        }
        std::fs::remove_dir_all(&dossier).unwrap();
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
    fn la_taille_que_la_page_a_prise_se_lit_a_son_echelle() {
        // Un écran à 300 % : à 75 %, la page a une échelle de 2,25 ; restée à 3, elle n'a pas pris la taille.
        assert!(zoom_pris(2.25, 3.0, 0.75));
        assert!(!zoom_pris(3.0, 3.0, 0.75));
        assert!(zoom_pris(1.0, 1.0, 1.0) && zoom_pris(0.7500001, 1.0, 0.75) && zoom_pris(1.875, 1.25, 1.5));
        // Deux paliers voisins ne se confondent jamais, à aucune échelle d'écran.
        for ecran in [1.0, 1.25, 1.5, 2.0, 3.0] {
            for paire in PALIERS.windows(2) {
                assert!(!zoom_pris(ecran * paire[0], ecran, paire[1]) && !zoom_pris(ecran * paire[1], ecran, paire[0]), "{ecran} {paire:?}");
            }
        }
        // Une échelle qui ne se lit pas ne fait rien redonner.
        assert!(zoom_pris(f64::NAN, 1.0, 0.75) && zoom_pris(0.0, 1.0, 0.75) && zoom_pris(1.0, 0.0, 0.75));
        // Quatre tailles redonnées au plus, après des lectures de plus en plus espacées, chacune confirmée par une
        // seconde : sept secondes en tout, au plus.
        let lectures = (0..=ZOOM_RELECTURES).rev().map(zoom_relu_apres).collect::<Vec<_>>();
        assert_eq!(lectures, vec![250, 500, 1000, 2000, 2000]);
        assert_eq!(lectures.iter().map(|attente| attente + ZOOM_DOUTE).sum::<u64>(), 7000);
    }

    #[test]
    fn ne_rend_sa_place_qu_a_une_fenetre_en_vue() {
        // Un portable (1 512 × 982) et, à sa droite, un écran de bureau (2 880 × 1 620).
        let portable = (0.0, 0.0, 1512.0, 982.0);
        let bureau = (1512.0, -300.0, 2880.0, 1620.0);
        let deux = [portable, bureau];
        // Sur l'un ou sur l'autre, la fenêtre retrouve sa place.
        assert!(en_vue((200.0, 120.0), 1100.0, &deux));
        assert!(en_vue((2400.0, 40.0), 1440.0, &deux));
        // … sur un écran à gauche du principal aussi, dont les coordonnées sont négatives.
        assert!(en_vue((-1500.0, 200.0), 1100.0, &[portable, (-1920.0, 0.0, 1920.0, 1080.0)]));
        // À cheval sur deux écrans : l'un des deux montre de quoi la saisir.
        assert!(en_vue((1000.0, 100.0), 1100.0, &deux));
        // L'écran de bureau débranché : la place qu'elle y avait n'est plus à l'écran, elle n'est pas rendue.
        assert!(!en_vue((2400.0, 40.0), 1440.0, &[portable]));
        // Presque sortie par la droite : il reste 100 points de sa barre de titre, pas de quoi la saisir ; 120 suffisent.
        assert!(!en_vue((1412.0, 100.0), 1100.0, &[portable]));
        assert!(en_vue((1392.0, 100.0), 1100.0, &[portable]));
        // Sortie par la gauche : c'est la fin de sa barre de titre qui compte.
        assert!(en_vue((-980.0, 100.0), 1100.0, &[portable]));
        assert!(!en_vue((-1000.0, 100.0), 1100.0, &[portable]));
        // Trop bas : sa barre de titre ne tient plus dans l'écran ; juste au-dessus du bas, elle y est.
        assert!(!en_vue((200.0, 960.0), 1100.0, &[portable]));
        assert!(en_vue((200.0, 954.0), 1100.0, &[portable]));
        // Au-dessus de l'écran : pas rendue — sauf des bords invisibles d'une fenêtre de Windows collée en haut.
        assert!(!en_vue((200.0, -40.0), 1100.0, &[portable]));
        assert!(en_vue((-7.0, -7.0), 1100.0, &[portable]));
        // Aucun écran à lire (ils dorment), un écran illisible, une largeur ou une place qui n'en sont pas : rien.
        assert!(!en_vue((200.0, 120.0), 1100.0, &[]));
        assert!(!en_vue((200.0, 120.0), 1100.0, &[(0.0, 0.0, f64::NAN, 982.0), (0.0, 0.0, 0.0, 0.0)]));
        assert!(!en_vue((200.0, 120.0), 0.0, &[portable]));
        assert!(!en_vue((f64::NAN, 120.0), 1100.0, &[portable]));
        assert!(!en_vue((200.0, 1e9), 1100.0, &[portable]));
    }

    #[test]
    fn garde_la_place_de_la_fenetre() {
        let dossier = std::env::temp_dir().join(format!("pecule-essai-place-{}", std::process::id()));
        std::fs::create_dir_all(&dossier).unwrap();
        // Rien n'est gardé tant que la fenêtre n'a pas été déplacée.
        assert_eq!(place_gardee(&dossier), None);
        // Des unités entières, négatives à gauche ou au-dessus de l'écran principal.
        assert_eq!(garder_place(&dossier, (-1499.6, 200.4)), Some((-1500.0, 200.0)));
        assert_eq!(place_gardee(&dossier), Some((-1500.0, 200.0)));
        assert_eq!(std::fs::read_to_string(dossier.join(FICHIER)).unwrap(), "{\"place\":[-1500,200]}\n");
        // Ce qui n'est pas une place n'est pas écrit : celle d'avant reste.
        assert_eq!(garder_place(&dossier, (f64::NAN, 200.0)), None);
        assert_eq!(garder_place(&dossier, (200.0, f64::INFINITY)), None);
        assert_eq!(garder_place(&dossier, (1e9, 0.0)), None);
        assert_eq!(place_gardee(&dossier), Some((-1500.0, 200.0)));
        // La même place ne récrit pas le fichier.
        let avant = std::fs::metadata(dossier.join(FICHIER)).unwrap().modified().unwrap();
        std::thread::sleep(std::time::Duration::from_millis(20));
        assert_eq!(garder_place(&dossier, (-1500.0, 200.0)), Some((-1500.0, 200.0)));
        assert_eq!(std::fs::metadata(dossier.join(FICHIER)).unwrap().modified().unwrap(), avant);
        // Elle vit à côté de la taille et du reste, sans rien en effacer — et le reste ne l'efface pas.
        garder_zoom(&dossier, 0.75);
        assert_eq!(garder_taille(&dossier, (1100.0, 720.0)), Some((1100.0, 720.0)));
        assert_eq!(garder_place(&dossier, (60.0, 80.0)), Some((60.0, 80.0)));
        garder_vues(&dossier, 12);
        assert_eq!((zoom_garde(&dossier), vues(&dossier), taille_gardee(&dossier), place_gardee(&dossier)), (0.75, Some(12), Some((1100.0, 720.0)), Some((60.0, 80.0))));
        // Un fichier qui dit autre chose qu'une place : rien, et la fenêtre s'ouvre où le système la pose.
        for abime in ["{\"place\": 60}", "{\"place\": [60]}", "{\"place\": [60, 80, 3]}", "{\"place\": [\"60\", \"80\"]}", "{\"place\": [1e9, 80]}", "{\"place\": null}", "pas du JSON"] {
            std::fs::write(dossier.join(FICHIER), abime).unwrap();
            assert_eq!(place_gardee(&dossier), None, "{abime}");
        }
        std::fs::remove_dir_all(&dossier).unwrap();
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
