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

/// Ce qu'on laisse au bureau, en millisecondes, pour rendre active la fenêtre qui vient de se présenter, avant de la
/// remontrer (`rappel`) — sa réponse tient en quelques millièmes de seconde.
#[cfg(any(target_os = "linux", test))]
pub const REPONSE_DU_BUREAU: u64 = 500;

/// Ce que devient le guet d'une fenêtre rappelée sous Wayland (`linux::rappeler`).
#[cfg(any(target_os = "linux", test))]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Rappel {
    /// Le bureau l'a rendue active : elle est revenue.
    Revenue,
    /// On l'a fermée depuis — cachée, quand Pécule reste ouvert : la remontrer irait contre ce geste.
    Fermee,
    /// Le bureau n'a pas encore répondu.
    Attendre,
    /// Il n'a pas répondu à temps : la fenêtre est cachée puis montrée de nouveau.
    Remontrer,
}

/// Où en est une fenêtre rappelée sous Wayland, `ecoule` millisecondes après son rappel : `active`, le bureau l'a
/// rendue active ; `montree`, elle est toujours montrée — une fenêtre réduite l'est encore, une fenêtre fermée ne
/// l'est plus. Le repli ne vaut que pour la fenêtre qu'on vient de rappeler, tant qu'elle n'est pas revenue et
/// qu'on ne l'a pas fermée : rappelée par un second lancement puis fermée avant que le bureau ait répondu, elle
/// n'était jamais dite active, et le guet la remontrait une demi-seconde plus tard, contre le geste qu'on venait de
/// faire (relevé le 10/12/2026 sous mutter, sans écran : l'essai ferme plus vite que le bureau ne répond).
#[cfg(any(target_os = "linux", test))]
pub fn rappel(active: bool, montree: bool, ecoule: u64) -> Rappel {
    if active {
        Rappel::Revenue
    } else if !montree {
        Rappel::Fermee
    } else if ecoule < REPONSE_DU_BUREAU {
        Rappel::Attendre
    } else {
        Rappel::Remontrer
    }
}

/// Ce qu'il faut de molette pour un palier, sous Linux, dans l'unité de GDK — un cran d'une souris y vaut 1, un pavé
/// tactile et une molette fine annoncent de petits pas : un cran, à peu de chose près. C'est la marge de la page
/// sous Windows (`WHEEL_STEP` sur `WHEEL_NOTCH`, src/lib/desktop.ts ; un test compare).
#[cfg(any(target_os = "linux", test))]
pub const MOLETTE_PALIER: f64 = 0.7;
/// Passé ce silence, en millisecondes, un geste de molette est fini : ce qui restait du précédent ne compte plus
/// (`WHEEL_REST_MS`, src/lib/desktop.ts ; un test compare).
#[cfg(any(target_os = "linux", test))]
pub const MOLETTE_REPOS: u64 = 400;

/// Où en est un geste de molette : ce qu'elle a tourné depuis le dernier palier, et l'instant de son dernier
/// mouvement, en millisecondes.
#[cfg(any(target_os = "linux", test))]
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Molette {
    pub somme: f64,
    pub a: u64,
}

/// « Ctrl » et la molette, dans la fenêtre de Linux : la taille de l'affichage monte ou descend d'un palier par
/// cran, comme par « Ctrl++ » et « Ctrl+- » — vers le haut, plus grand. C'est la règle que la page applique sous
/// Windows (`wheelZoom`, src/lib/desktop.ts), dans l'unité de GDK : sous Linux, c'est la coque qui lit la molette,
/// à la fenêtre (`linux::molette`). `pas` : ce que la molette vient de tourner, négatif vers le haut. Rend l'état
/// d'après, et le palier à prendre — plus grand ou plus petit —, s'il y en a un. Un cran vaut un palier, si long
/// soit-il ; les petits pas d'un pavé tactile s'ajoutent jusqu'à en faire un ; un geste repris dans l'autre sens,
/// ou après un silence, repart de rien.
#[cfg(any(target_os = "linux", test))]
pub fn molette(etat: Molette, pas: f64, a: u64) -> (Molette, Option<bool>) {
    if !pas.is_finite() || pas == 0.0 {
        return (etat, None);
    }
    let neuf = a.saturating_sub(etat.a) > MOLETTE_REPOS || (etat.somme != 0.0 && etat.somme.signum() != pas.signum());
    let somme = if neuf { 0.0 } else { etat.somme } + pas;
    if somme.abs() < MOLETTE_PALIER {
        return (Molette { somme, a }, None);
    }
    (Molette { somme: 0.0, a }, Some(somme < 0.0))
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

/// Le système d'une fenêtre de l'appli : ce que sa page lit dans son annonce (`shellSystem`, src/lib/desktop.ts).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Systeme {
    Mac,
    Windows,
    Linux,
}

impl Systeme {
    /// Celui pour lequel cette coque est compilée.
    pub const ICI: Systeme = if cfg!(windows) {
        Systeme::Windows
    } else if cfg!(target_os = "macos") {
        Systeme::Mac
    } else {
        Systeme::Linux
    };
}

/// Ce que la fenêtre annonce d'elle-même aux pages et au serveur (« User-Agent »). Le début est celui de toute
/// fenêtre du système — WebKit sur Mac ; sous Windows celui d'Edge, dont `moteur` est la version (WebView2) ; sous
/// Linux celui de WebKitGTK —, pour que la page y lise le bon système : ses touches (« ⌘K » ou « Ctrl K »), le nom de
/// l'appareil, les mots de ce que chaque ordinateur appelle à sa façon. La fin est à elle : c'est par elle qu'un
/// Pécule en ligne sait qu'il est dans l'appli (`isShellAgent`, src/lib/desktop.ts). Sous Linux comme sur Mac, le
/// début ne dit rien de la machine — ni son processeur, ni la version de son moteur.
pub fn annonce(systeme: Systeme, moteur: Option<&str>, agent: &str, version: &str) -> String {
    match systeme {
        Systeme::Mac => return format!("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) {agent}/{version}"),
        Systeme::Linux => return format!("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko) {agent}/{version}"),
        Systeme::Windows => {}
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

/// Le plus étroit des écrans branchés (largeur et hauteur, en points) : celui d'après lequel une fenêtre s'ouvre
/// quand rien ne dit sur lequel elle sera posée. Un écran illisible ne compte pas.
pub fn plus_etroit(ecrans: &[(f64, f64)]) -> Option<(f64, f64)> {
    let lisibles = ecrans.iter().copied().filter(|(largeur, hauteur)| largeur.is_finite() && hauteur.is_finite() && *largeur > 0.0 && *hauteur > 0.0);
    lisibles.min_by(|a, b| a.0.total_cmp(&b.0))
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

/// Sous Windows et sous Linux, fermer la fenêtre quitte l'appli, à moins que la personne ait choisi de garder
/// Pécule ouvert, son icône dans la zone de notification — ou des icônes du bureau (`zone.rs`) : vrai seulement si
/// elle l'a choisi.
#[cfg(any(windows, target_os = "linux", test))]
pub fn fermeture_gardee(dossier: &Path) -> bool {
    retenu(dossier).get("fermeture").and_then(Value::as_str) == Some("garder")
}

/// Garde ce choix pour les prochaines ouvertures ; le fichier n'est pas récrit pour celui qu'il porte déjà, ni pour
/// dire « quitter » là où rien n'a jamais été choisi.
#[cfg(any(windows, target_os = "linux", test))]
pub fn garder_fermeture(dossier: &Path, garder: bool) {
    if fermeture_gardee(dossier) != garder {
        retenir(dossier, "fermeture", json!(if garder { "garder" } else { "quitter" }));
    }
}

/// Sous Linux, l'appli lancée depuis son fichier s'inscrit d'elle-même dans le menu des applications du compte
/// (`inscription.rs`) : vrai tant que la personne ne l'a pas coupé — c'est le réglage d'origine.
#[cfg(any(target_os = "linux", test))]
pub fn inscription_voulue(dossier: &Path) -> bool {
    retenu(dossier).get("inscription").and_then(Value::as_str) != Some("non")
}

/// Garde ce choix pour les prochains lancements ; le fichier n'est pas récrit pour celui qu'il porte déjà, ni pour
/// dire « oui » là où rien n'a jamais été coupé.
#[cfg(any(target_os = "linux", test))]
pub fn garder_inscription(dossier: &Path, voulue: bool) {
    if inscription_voulue(dossier) != voulue {
        retenir(dossier, "inscription", json!(if voulue { "oui" } else { "non" }));
    }
}

/// Sous Windows, la fenêtre quittée agrandie se rouvre agrandie : beaucoup la gardent ainsi, et la retrouver en
/// petit à chaque lancement oblige à refaire le geste. Vrai seulement si elle l'était la dernière fois. Sur Mac, la
/// fenêtre agrandie n'est qu'une taille, gardée comme les autres.
#[cfg(any(windows, test))]
pub fn agrandie_gardee(dossier: &Path) -> bool {
    retenu(dossier).get("agrandie").and_then(Value::as_bool) == Some(true)
}

/// Garde si la fenêtre est agrandie. Rend vrai si le fichier a été écrit : il ne l'est pas pour ce qu'il porte
/// déjà, ni pour dire « non » là où elle ne l'a jamais été — tant qu'on ne touche pas à la fenêtre, rien n'est retenu.
#[cfg(any(windows, test))]
pub fn garder_agrandie(dossier: &Path, agrandie: bool) -> bool {
    if agrandie_gardee(dossier) == agrandie {
        return false;
    }
    retenir(dossier, "agrandie", json!(agrandie));
    true
}

/// Sous Windows et sous Linux, la barre de menus est dans la fenêtre, sous sa barre de titre : claires au-dessus d'un
/// Pécule sombre — le thème choisi dans ses réglages, ou un style qui l'impose —, ou sombres au-dessus d'un Pécule
/// clair, elles jurent. La fenêtre prend donc l'allure que la page lui dit : claire, sombre, ou celle du système tant
/// que Pécule le suit. (Sur Mac, la barre des menus est hors de la fenêtre et la barre de titre suit le système : rien
/// à régler.)
#[cfg(any(windows, target_os = "linux", test))]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Allure {
    Systeme,
    Claire,
    Sombre,
}

#[cfg(any(windows, target_os = "linux", test))]
impl Allure {
    /// Ce que la page demande (`wantedWindowTheme`, src/lib/desktop.ts) : rien d'autre ne se lit.
    pub fn lue(dit: &str) -> Option<Self> {
        match dit {
            "auto" => Some(Self::Systeme),
            "clair" => Some(Self::Claire),
            "sombre" => Some(Self::Sombre),
            _ => None,
        }
    }

    pub fn nom(self) -> &'static str {
        match self {
            Self::Systeme => "auto",
            Self::Claire => "clair",
            Self::Sombre => "sombre",
        }
    }

    /// Ce que la fenêtre écrit sur une page de Pécule : l'allure qu'elle porte. C'est ce qui fait dire à la page
    /// celle qu'elle veut, quand ce n'est pas la même — une fenêtre qui n'écrit rien ne reçoit rien.
    pub fn dire(self) -> String {
        format!("document.documentElement.dataset.peculeAllure = '{}'; window.dispatchEvent(new Event('pecule-allure'));", self.nom())
    }
}

/// L'allure gardée pour la fenêtre : celle du système tant que rien d'autre n'a été demandé, ou rien de lisible.
#[cfg(any(windows, target_os = "linux", test))]
pub fn allure_gardee(dossier: &Path) -> Allure {
    retenu(dossier).get("allure").and_then(Value::as_str).and_then(Allure::lue).unwrap_or(Allure::Systeme)
}

/// Garde l'allure pour les prochaines ouvertures : la fenêtre la prend dès sa création, avant que la page ait rien
/// dit — sans quoi un Pécule sombre s'ouvrirait chaque fois sous une barre claire. Le fichier n'est pas récrit pour
/// celle qu'il porte déjà, ni pour dire « celle du système » là où rien n'a jamais été demandé.
#[cfg(any(windows, target_os = "linux", test))]
pub fn garder_allure(dossier: &Path, allure: Allure) {
    if allure_gardee(dossier) != allure {
        retenir(dossier, "allure", json!(allure.nom()));
    }
}

/// Sous Linux, le thème clair qui va avec un thème de GTK sombre par son nom : le même, sans son « dark » —
/// « Adwaita » pour « Adwaita-dark », « Yaru-blue » pour « Yaru-blue-dark », « Mint-Y-Aqua » pour
/// « Mint-Y-Dark-Aqua ». C'est par le nom du thème que plus d'un bureau dit son sombre aux applis de GTK 3, et un tel
/// thème reste sombre quoi que l'appli préfère : une fenêtre à qui Pécule demande le clair prend donc son jumeau
/// clair, s'il est posé sur l'ordinateur (`linux::theme_de_gtk`). Rien pour un nom qui ne se dit pas sombre, ou qui
/// n'est pas celui d'un dossier de thème.
#[cfg(any(target_os = "linux", test))]
pub fn theme_clair(nom: &str) -> Option<String> {
    let propre = nom.len() <= 80 && !nom.starts_with('.') && nom.chars().all(|c| c.is_ascii_alphanumeric() || "-_.+".contains(c));
    let morceaux: Vec<&str> = nom.split('-').collect();
    let sombre = morceaux.iter().position(|morceau| morceau.eq_ignore_ascii_case("dark"))?;
    let reste: Vec<&str> = morceaux.iter().enumerate().filter(|(rang, _)| *rang != sombre).map(|(_, morceau)| *morceau).collect();
    (propre && !reste.is_empty() && reste.iter().all(|morceau| !morceau.is_empty())).then(|| reste.join("-"))
}

/// Sous Linux, une fonctionnalité du moteur de la fenêtre, par son identifiant, est-elle de celles qui font le fondu
/// entre deux états d'une page (« view transition ») : le fondu lui-même, celui d'un document à l'autre, ses classes,
/// ses types. Là où le moteur se passe d'accélération, la coque les lui coupe (`linux::sans_fondu`) — par ce que
/// leur nom porte, pas par une liste : une de plus, dans une version à venir du moteur, serait coupée de même.
#[cfg(any(target_os = "linux", test))]
pub fn est_un_fondu(identifiant: &str) -> bool {
    identifiant.contains("ViewTransition")
}

/// Sous Linux, ce qui retire à une page l'entrée du fondu entre deux écrans, là où le moteur de la fenêtre se passe
/// d'accélération : joué au début de chaque document, avant la page. Une page qui demande d'abord si le fondu
/// existe — celle de Pécule (`passage`, `src/client/passage.ts`), les liens de son menu — change alors d'écran sans
/// lui. C'est le repli pour un moteur qui ne nomme pas le fondu parmi ce qu'on peut lui couper.
#[cfg(any(target_os = "linux", test))]
pub const SANS_FONDU: &str = "try { delete Document.prototype.startViewTransition; } catch (_) {}";

/// Ce que la fenêtre écrit sur une page de Pécule quand l'icône de l'appli sait porter une pastille : c'est ce qui
/// fait dire à la page le nombre de lignes de « À traiter », et proposer le réglage qui la coupe.
pub const DIRE_PASTILLE: &str = "document.documentElement.dataset.peculePastille = '1'; window.dispatchEvent(new Event('pecule-pastille'));";

/// Ce que la pastille de l'icône écrit pour le nombre que dit la page — les lignes de « À traiter » — : rien pour
/// zéro, le nombre, « 999+ » au-delà. `None` : ce n'est pas un nombre, la pastille reste comme elle est.
pub fn pastille(dit: &str) -> Option<Option<String>> {
    if dit.is_empty() || !dit.bytes().all(|c| c.is_ascii_digit()) {
        return None;
    }
    Some(match dit.parse::<u32>().unwrap_or(u32::MAX) {
        0 => None,
        n @ 1..=999 => Some(n.to_string()),
        _ => Some("999+".to_string()),
    })
}

/// Sous Windows, la pastille est une petite icône posée sur le bouton de la barre des tâches : seize points de côté,
/// pas la place de l'étiquette du Dock. Elle écrit le nombre jusqu'à 99, « 99+ » au-delà.
#[cfg(any(windows, test))]
pub fn pastille_de_barre(pastille: &str) -> String {
    match pastille.parse::<u32>() {
        Ok(n @ 1..=99) => n.to_string(),
        _ => "99+".to_string(),
    }
}

/// La couleur de la pastille de Windows : le rouge que le système donne à ce qui attend, lisible sur une barre des
/// tâches claire comme sur une sombre, et sous des chiffres blancs. C'est aussi celle du point que porte l'icône de
/// l'appli restée ouverte, fenêtre fermée, sous Windows et sous Linux (`avec_point`).
#[cfg(any(windows, target_os = "linux", test))]
const ROUGE_PASTILLE: [u8; 3] = [196, 43, 28];

/// Les signes que la pastille sait écrire, sur trois points par cinq : les chiffres et « + ». Une rangée par
/// élément, le point de gauche au bit de poids fort.
#[cfg(any(windows, test))]
fn signe(c: char) -> Option<[u8; 5]> {
    Some(match c {
        '0' => [0b111, 0b101, 0b101, 0b101, 0b111],
        '1' => [0b010, 0b110, 0b010, 0b010, 0b111],
        '2' => [0b111, 0b001, 0b111, 0b100, 0b111],
        '3' => [0b111, 0b001, 0b111, 0b001, 0b111],
        '4' => [0b101, 0b101, 0b111, 0b001, 0b001],
        '5' => [0b111, 0b100, 0b111, 0b001, 0b111],
        '6' => [0b111, 0b100, 0b111, 0b101, 0b111],
        '7' => [0b111, 0b001, 0b010, 0b010, 0b010],
        '8' => [0b111, 0b101, 0b111, 0b101, 0b111],
        '9' => [0b111, 0b101, 0b111, 0b001, 0b111],
        '+' => [0b000, 0b010, 0b111, 0b010, 0b000],
        _ => return None,
    })
}

/// Combien de fois chaque point est sondé, par côté, pour adoucir un bord.
#[cfg(any(windows, target_os = "linux", test))]
const SONDES: usize = 4;

/// Les points de la pastille de Windows : un disque rouge qui va d'un bord à l'autre, ce qu'elle écrit en blanc au
/// milieu, à la taille que le disque laisse (un chiffre seul est grand, « 99+ » tient juste). Rouge, vert, bleu et
/// opacité, de haut en bas ; un signe qu'elle ne sait pas écrire est laissé de côté.
#[cfg(any(windows, test))]
pub fn points_de_pastille(ecrit: &str, cote: usize) -> Vec<u8> {
    let signes: Vec<[u8; 5]> = ecrit.chars().filter_map(signe).collect();
    let rayon = cote as f64 / 2.0;
    // Trois points par signe et un entre deux, cinq de haut : le pas est le plus grand, au demi-point près, qui
    // garde les coins du texte dans le disque — sans dépasser celui d'un chiffre seul.
    let (large, haut) = ((signes.len() * 4).saturating_sub(1) as f64, 5.0);
    let pas = if signes.is_empty() { 0.0 } else { ((0.88 * rayon / (large / 2.0).hypot(haut / 2.0)).min(cote as f64 / 8.0) * 2.0).floor() / 2.0 };
    // Le texte commence sur un point entier : ses bords restent nets.
    let (gauche, dessus) = ((rayon - large * pas / 2.0).round(), (rayon - haut * pas / 2.0).round());
    let blanc = |x: f64, y: f64| {
        if pas <= 0.0 || x < gauche || y < dessus {
            return false;
        }
        let (colonne, rangee) = (((x - gauche) / pas) as usize, ((y - dessus) / pas) as usize);
        rangee < 5 && colonne % 4 < 3 && signes.get(colonne / 4).is_some_and(|s| s[rangee] & (0b100 >> (colonne % 4)) != 0)
    };
    let mut points = Vec::with_capacity(cote * cote * 4);
    for y in 0..cote {
        for x in 0..cote {
            let (mut dans, mut ecrits) = (0usize, 0usize);
            for sonde in 0..SONDES * SONDES {
                let (sx, sy) = (x as f64 + ((sonde % SONDES) as f64 + 0.5) / SONDES as f64, y as f64 + ((sonde / SONDES) as f64 + 0.5) / SONDES as f64);
                if (sx - rayon).hypot(sy - rayon) <= rayon {
                    dans += 1;
                    ecrits += usize::from(blanc(sx, sy));
                }
            }
            // La couleur est celle des sondes tombées dans le disque ; l'opacité, leur part.
            let teinte = |rouge: u8| if dans == 0 { 0 } else { ((255 * ecrits + rouge as usize * (dans - ecrits)) as f64 / dans as f64).round() as u8 };
            points.extend([teinte(ROUGE_PASTILLE[0]), teinte(ROUGE_PASTILLE[1]), teinte(ROUGE_PASTILLE[2]), (255.0 * dans as f64 / (SONDES * SONDES) as f64).round() as u8]);
        }
    }
    points
}

/// L'icône de la zone de notification quand quelque chose attend : la même, un point rouge dans son coin bas droit —
/// fenêtre fermée, le bouton de la barre des tâches n'est plus là pour porter la pastille. Sous Linux de même, dans
/// la zone des icônes du bureau.
#[cfg(any(windows, target_os = "linux", test))]
pub fn avec_point(points: &[u8], cote: usize) -> Vec<u8> {
    let rayon = cote as f64 * 0.3;
    let centre = cote as f64 - rayon;
    let mut marquee = points.to_vec();
    for (i, p) in marquee.chunks_exact_mut(4).enumerate() {
        let (x, y) = (i % cote, i / cote);
        let dans = (0..SONDES * SONDES).filter(|sonde| (x as f64 + ((sonde % SONDES) as f64 + 0.5) / SONDES as f64 - centre).hypot(y as f64 + ((sonde / SONDES) as f64 + 0.5) / SONDES as f64 - centre) <= rayon).count();
        if dans == 0 {
            continue;
        }
        // Le point par-dessus l'image, pour la part de ce point qu'il couvre.
        let (part, dessous) = (dans as f64 / (SONDES * SONDES) as f64, p[3] as f64 / 255.0);
        let opacite = part + dessous * (1.0 - part);
        for (c, rouge) in ROUGE_PASTILLE.into_iter().enumerate() {
            p[c] = ((rouge as f64 * part + p[c] as f64 * dessous * (1.0 - part)) / opacite).round() as u8;
        }
        p[3] = (255.0 * opacite).round() as u8;
    }
    marquee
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

/// Pose dans le Dock (sous Windows : dans la barre des tâches ; sous Linux : sur la fenêtre) le logo choisi à
/// l'écran. Il y reste tant que l'appli est ouverte : quittée, l'ordinateur montre l'icône de l'appli elle-même —
/// celle du logo d'origine.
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
#[cfg(any(windows, target_os = "linux", test))]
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
#[cfg(any(windows, target_os = "linux", test))]
pub fn en_png(points: &[u8], cote: usize) -> Result<Vec<u8>, String> {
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
#[cfg(any(windows, target_os = "linux", test))]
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
#[cfg(any(windows, target_os = "linux", test))]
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
/// nôtres, la petite et la grande ; `image` : les points de la grande et son côté, que la recette relit ; `petite` :
/// ceux de la petite, que prend l'icône de la zone de notification (`zone.rs`).
#[cfg(windows)]
struct Icones {
    origine: Option<(isize, isize)>,
    posees: Option<(isize, isize)>,
    image: Option<(Vec<u8>, usize)>,
    petite: Option<(Vec<u8>, usize)>,
}
#[cfg(windows)]
static ICONES: std::sync::Mutex<Icones> = std::sync::Mutex::new(Icones { origine: None, posees: None, image: None, petite: None });

/// Le logo choisi à l'écran, à la taille des petites icônes de Windows : rouge, vert, bleu et opacité, et son côté.
/// Rien tant que la fenêtre porte l'icône de l'appli.
#[cfg(windows)]
pub fn petite_icone() -> Option<(Vec<u8>, usize)> {
    ICONES.lock().unwrap().petite.clone()
}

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
        let reduite = reduire(&points, cote, petit);
        let petite = icone_de(&reduite, petit)?;
        let Some(grande) = icone_de(&image, grand) else {
            detruire((petite, 0));
            return None;
        };
        Some((petite, grande, image, grand, reduite, petit))
    });
    {
        let mut icones = ICONES.lock().unwrap();
        match nouvelles {
            Some((petite, grande, image, cote, reduite, petit)) => {
                let avant = (poser(ICON_SMALL, petite), poser(ICON_BIG, grande));
                if icones.origine.is_none() {
                    icones.origine = Some(avant);
                }
                if let Some(anciennes) = icones.posees.replace((petite, grande)) {
                    detruire(anciennes);
                }
                icones.image = Some((image, cote));
                icones.petite = Some((reduite, petit));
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
                icones.petite = None;
            }
        }
    }
    // L'icône de la zone de notification, si Pécule y est, prend le même logo.
    crate::zone::suivre(app);
}

/// Pour la recette : l'image de la grande icône donnée à la fenêtre, en PNG — si c'est bien elle que la fenêtre porte.
#[cfg(windows)]
pub fn icone_posee(app: &AppHandle) -> Result<Vec<u8>, String> {
    use windows::Win32::Foundation::{LPARAM, WPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{SendMessageW, ICON_BIG, WM_GETICON};

    let fenetre = app.get_webview_window(crate::PRINCIPALE).and_then(|f| f.hwnd().ok()).ok_or("pas de fenêtre")?;
    // Ce qu'on en retient est sorti d'abord, le verrou rendu : la question est posée au fil de la fenêtre, qui
    // attend peut-être ce verrou pour dessiner une icône (`dessiner`).
    let retenu = {
        let icones = ICONES.lock().unwrap();
        icones.posees.zip(icones.image.clone())
    };
    let Some(((_, grande), (points, cote))) = retenu else { return Err("la fenêtre porte l'icône de l'appli".into()) };
    let portee = unsafe { SendMessageW(fenetre, WM_GETICON, Some(WPARAM(ICON_BIG as usize)), Some(LPARAM(0))) }.0;
    if portee != grande {
        return Err("la fenêtre ne porte pas l'icône que l'appli lui a donnée".into());
    }
    en_png(&points, cote)
}

/// Ce que la coque a donné en dernier à la barre des tâches pour la pastille, ce que Windows en a répondu, et
/// combien de fois elle la lui a donnée : c'est tout ce qui s'en sait — la barre des tâches ne rend pas ce qu'elle
/// montre.
#[cfg(windows)]
static PASTILLE_DE_BARRE: std::sync::Mutex<(Option<serde_json::Value>, u32)> = std::sync::Mutex::new((None, 0));

/// Sous Windows, pose la pastille sur le bouton de la barre des tâches de la fenêtre — une petite icône que le
/// système dessine dans son coin, à la taille de ses petites icônes pour l'écran où elle est —, ou la retire.
/// Windows en garde sa copie : l'icône donnée est détruite aussitôt. `dit` est ce qu'un lecteur d'écran en lit. Sur
/// le fil de la fenêtre. Rend ce qui a été donné et ce que Windows a répondu.
#[cfg(windows)]
pub fn poser_pastille_de_barre(app: &AppHandle, pastille: Option<&str>, dit: &str) -> serde_json::Value {
    use serde_json::json;
    use windows::core::HSTRING;
    use windows::Win32::System::Com::{CoCreateInstance, CLSCTX_INPROC_SERVER};
    use windows::Win32::UI::Shell::{ITaskbarList3, TaskbarList};
    use windows::Win32::UI::WindowsAndMessaging::HICON;

    let ecrit = pastille.map(pastille_de_barre);
    let pose = (|| -> Result<usize, String> {
        let fenetre = app.get_webview_window(crate::PRINCIPALE).ok_or("pas de fenêtre")?;
        let poignee = fenetre.hwnd().map_err(|e| e.to_string())?;
        let cote = ((16.0 * fenetre.scale_factor().unwrap_or(1.0)).round() as usize).clamp(16, 64);
        let icone = match &ecrit {
            Some(ecrit) => icone_de(&points_de_pastille(ecrit, cote), cote).ok_or("Windows n'a pas fait l'icône")?,
            None => 0,
        };
        let donnee = unsafe {
            CoCreateInstance::<_, ITaskbarList3>(&TaskbarList, None, CLSCTX_INPROC_SERVER).and_then(|barre| {
                barre.HrInit()?;
                barre.SetOverlayIcon(poignee, HICON(icone as *mut core::ffi::c_void), &HSTRING::from(dit))
            })
        };
        if icone != 0 {
            detruire((icone, 0));
        }
        donnee.map(|()| cote).map_err(|e| e.to_string())
    })();
    let rendu = match pose {
        Ok(cote) => json!({ "ecrit": ecrit, "cote": cote, "ok": true }),
        Err(erreur) => json!({ "ecrit": ecrit, "ok": false, "erreur": erreur }),
    };
    let mut donnee = PASTILLE_DE_BARRE.lock().unwrap();
    *donnee = (Some(rendu.clone()), donnee.1 + 1);
    rendu
}

/// Pour la recette : ce que la coque a donné en dernier à la barre des tâches pour la pastille.
#[cfg(windows)]
pub fn pastille_de_la_barre() -> serde_json::Value {
    let (donnee, fois) = PASTILLE_DE_BARRE.lock().unwrap().clone();
    let mut rendu = donnee.unwrap_or(serde_json::Value::Null);
    if let Some(objet) = rendu.as_object_mut() {
        objet.insert("fois".into(), fois.into());
    }
    rendu
}

/// Sous Linux, c'est la fenêtre qui porte l'icône : le logo d'un bord à l'autre, coins arrondis comme ceux de
/// l'icône de l'appli, donné à GTK en plusieurs tailles (`linux::icone`). Sur le fil de la fenêtre.
#[cfg(target_os = "linux")]
fn dessiner(app: &AppHandle, octets: Option<&[u8]>) {
    let image = octets.and_then(points_du_logo).map(|(mut points, cote)| {
        arrondir(&mut points, cote);
        TAILLES_D_ICONE.iter().filter(|taille| **taille <= cote).map(|taille| (reduire(&points, cote, *taille), *taille)).collect::<Vec<_>>()
    });
    crate::linux::icone(app, image.filter(|tailles| !tailles.is_empty()));
    // L'icône de l'appli restée ouverte, fenêtre fermée, si le bureau la montre, prend le même logo.
    crate::zone::suivre(app);
}

/// Le côté, en points, de l'image que l'appli donne à l'hôte d'icônes d'un bureau de Linux (`zone.rs`). Elle n'en
/// donne qu'une, que l'hôte met à sa taille : 48 points se réduisent de moitié, tout rond, pour un tableau de bord
/// de 24 points, et vont tels quels à celui d'un écran qui en compte le double. C'est l'une des tailles du logo de
/// la fenêtre (`TAILLES_D_ICONE`).
#[cfg(any(target_os = "linux", test))]
pub const COTE_DE_ZONE: usize = 48;

/// L'icône de l'appli à cette taille, tirée une fois de celle que l'appli embarque : rouge, vert, bleu et opacité,
/// et son côté.
#[cfg(target_os = "linux")]
pub fn icone_de_zone() -> Option<(Vec<u8>, usize)> {
    static TIREE: std::sync::OnceLock<Option<(Vec<u8>, usize)>> = std::sync::OnceLock::new();
    TIREE.get_or_init(|| points_du_logo(include_bytes!("../icons/128x128.png")).map(|(points, cote)| (reduire(&points, cote, COTE_DE_ZONE), COTE_DE_ZONE.min(cote)))).clone()
}

/// Les côtés, en points, des images qu'une fenêtre de Linux reçoit pour son icône, de la plus grande à la plus
/// petite : le bureau prend celle qui va à l'endroit où il la montre — une barre des tâches, un sélecteur de fenêtres.
/// GTK ne remet au serveur d'affichage que ce qui tient dans `ICONE_MAX` nombres, et laisse sans un mot la première
/// image qui en sort avec toutes celles qui la suivent : le logo entier, 512 points de côté, n'y tiendrait pas seul.
#[cfg(any(target_os = "linux", test))]
pub const TAILLES_D_ICONE: [usize; 7] = [256, 128, 64, 48, 32, 24, 16];

/// Ce que GTK 3 remet au plus au serveur d'affichage pour l'icône d'une fenêtre, en nombres de 32 bits : pour
/// chaque image, sa largeur, sa hauteur, puis un nombre par point (`GDK_SELECTION_MAX_SIZE`, gdk/x11).
#[cfg(test)]
const ICONE_MAX: usize = 262_144;

#[cfg(not(any(target_os = "macos", windows, target_os = "linux")))]
fn dessiner(_: &AppHandle, _: Option<&[u8]>) {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ne_remontre_que_la_fenetre_rappelee_qui_n_est_ni_revenue_ni_fermee() {
        // Le bureau l'a rendue active : elle est revenue, tôt ou tard.
        assert_eq!(rappel(true, true, 0), Rappel::Revenue);
        assert_eq!(rappel(true, true, 900), Rappel::Revenue);
        // Il n'a pas encore répondu : on attend ; passé le temps qu'on lui laisse, elle est remontrée — c'est le
        // cas de la fenêtre réduite, toujours montrée, que rien d'autre ne sort de là.
        assert_eq!(rappel(false, true, 100), Rappel::Attendre);
        assert_eq!(rappel(false, true, REPONSE_DU_BUREAU - 1), Rappel::Attendre);
        assert_eq!(rappel(false, true, REPONSE_DU_BUREAU), Rappel::Remontrer);
        // Fermée depuis le rappel, avant que le bureau ait répondu : elle n'est pas active et ne le sera pas — le
        // guet cesse, à son premier pas comme au dernier, et rien ne la remontre.
        assert_eq!(rappel(false, false, 40), Rappel::Fermee);
        assert_eq!(rappel(false, false, REPONSE_DU_BUREAU), Rappel::Fermee);
        assert_eq!(rappel(false, false, 5_000), Rappel::Fermee);
    }

    #[test]
    fn les_images_de_l_icone_tiennent_dans_ce_que_gtk_remet_au_bureau() {
        // De la plus grande à la plus petite, aucune plus grande que le logo, et toutes ensemble sous la borne.
        assert!(TAILLES_D_ICONE.windows(2).all(|paire| paire[0] > paire[1]));
        // L'image donnée à l'hôte d'icônes est l'une d'elles : le logo choisi à l'écran s'y trouve tel quel.
        assert!(TAILLES_D_ICONE.contains(&COTE_DE_ZONE));
        assert!(TAILLES_D_ICONE.iter().all(|taille| (16..=512).contains(taille)));
        assert!(TAILLES_D_ICONE.iter().map(|taille| 2 + taille * taille).sum::<usize>() <= ICONE_MAX);
        // Le logo entier n'y tiendrait pas : c'est pourquoi la plus grande image est sa moitié.
        assert!(2 + 512 * 512 > ICONE_MAX);
    }

    #[test]
    fn la_fenetre_annonce_son_systeme_puis_l_appli() {
        // Sur Mac : l'annonce de toujours, à l'octet près (des sessions gardées la portent).
        assert_eq!(annonce(Systeme::Mac, None, "PeculeBureau", "1.102.0"), "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) PeculeBureau/1.102.0");
        assert_eq!(annonce(Systeme::Mac, Some("143.0.3650.75"), "PeculeBureau", "1.102.0"), annonce(Systeme::Mac, None, "PeculeBureau", "1.102.0"));
        // Sous Linux : celle de WebKitGTK, sans rien de la machine ; rien n'y dit « Mac » ni « Windows ».
        let l = annonce(Systeme::Linux, Some("143.0.3650.75"), "PeculeBureau", "1.102.0");
        assert_eq!(l, "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko) PeculeBureau/1.102.0");
        assert!(!l.contains("Mac") && !l.contains("Windows"));
        // Sous Windows : celle d'Edge, à son numéro majeur ; rien n'y dit « Mac ».
        let w = annonce(Systeme::Windows, Some("143.0.3650.75"), "PeculeBureau", "1.102.0");
        assert_eq!(w, "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0 PeculeBureau/1.102.0");
        assert!(!w.contains("Mac"));
        // Une version illisible ne passe pas telle quelle dans l'annonce.
        for etrange in [None, Some(""), Some("abc"), Some("14 3.0"), Some("99999.1")] {
            let a = annonce(Systeme::Windows, etrange, "PeculeBureau", "1.102.0");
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
    fn ctrl_et_la_molette_un_cran_un_palier() {
        let repos = Molette::default();
        // Un cran vers le haut : plus grand ; vers le bas : plus petit. Le geste repart de rien après chaque palier.
        assert_eq!(molette(repos, -1.0, 1_000), (Molette { somme: 0.0, a: 1_000 }, Some(true)));
        assert_eq!(molette(repos, 1.0, 1_000), (Molette { somme: 0.0, a: 1_000 }, Some(false)));
        // Deux crans rapprochés : deux paliers.
        let (apres, premier) = molette(repos, -1.0, 1_000);
        assert_eq!((premier, molette(apres, -1.0, 1_030).1), (Some(true), Some(true)));
        // Un cran long (une molette qui en annonce trois d'un coup) : un seul palier.
        assert_eq!(molette(repos, -3.0, 1_000).1, Some(true));
        // Les petits pas d'un pavé tactile s'ajoutent jusqu'à un palier, un seul.
        let (mut etat, mut paliers) = (repos, 0);
        for n in 0..9 {
            let (suite, palier) = molette(etat, -0.125, 1_000 + n * 16);
            etat = suite;
            paliers += usize::from(palier == Some(true));
        }
        assert_eq!((paliers, etat.somme), (1, -0.375));
        // Un geste repris dans l'autre sens repart de rien : ce qui restait ne s'en retranche pas.
        let (retour, rien) = molette(Molette { somme: -0.6, a: 1_000 }, 0.3, 1_010);
        assert_eq!(rien, None);
        assert!((retour.somme - 0.3).abs() < 1e-9);
        // Après un silence, ce qui restait du geste d'avant ne compte plus.
        assert_eq!(molette(Molette { somme: -0.6, a: 1_000 }, -0.2, 1_100).1, Some(true));
        assert_eq!(molette(Molette { somme: -0.6, a: 1_000 }, -0.2, 1_401).1, None);
        // Rien tourné, ou un pas illisible : rien, et l'état ne bouge pas.
        let tenu = Molette { somme: -0.4, a: 1_000 };
        assert_eq!(molette(tenu, 0.0, 1_010), (tenu, None));
        assert_eq!(molette(tenu, f64::NAN, 1_010), (tenu, None));
        // Une horloge qui recule ne fait pas un silence.
        assert_eq!(molette(Molette { somme: -0.6, a: 1_000 }, -0.2, 900).1, Some(true));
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
    fn sans_ecran_principal_la_fenetre_s_ouvre_d_apres_le_plus_etroit() {
        // Un seul écran : c'est lui. Deux : le plus étroit, quel que soit leur ordre — la fenêtre tient sur chacun.
        assert_eq!(plus_etroit(&[(1920.0, 1200.0)]), Some((1920.0, 1200.0)));
        assert_eq!(plus_etroit(&[(2560.0, 1440.0), (1366.0, 768.0)]), Some((1366.0, 768.0)));
        assert_eq!(plus_etroit(&[(1366.0, 768.0), (2560.0, 1440.0)]), Some((1366.0, 768.0)));
        // Aucun écran, ou aucun qui se lise : rien — la fenêtre garde sa taille d'avant.
        assert_eq!(plus_etroit(&[]), None);
        assert_eq!(plus_etroit(&[(0.0, 0.0), (f64::NAN, 900.0), (1440.0, f64::INFINITY)]), None);
        assert_eq!(plus_etroit(&[(0.0, 0.0), (1440.0, 900.0)]), Some((1440.0, 900.0)));
        // Et c'est d'après lui que la fenêtre s'ouvre : 1 440 points sur un écran de 1 920, la largeur d'un écran moyen.
        assert_eq!(ouverture(plus_etroit(&[(1920.0, 1200.0)]), None).0, LARGEUR_AISEE);
        assert_eq!(ouverture(plus_etroit(&[(2560.0, 1440.0), (1366.0, 768.0)]), None).0, 1366.0);
        assert_eq!(ouverture(plus_etroit(&[]), None).0, LARGEUR);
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
    fn trouve_le_theme_clair_d_un_theme_sombre_par_son_nom() {
        for (sombre, clair) in [("Adwaita-dark", "Adwaita"), ("Yaru-dark", "Yaru"), ("Yaru-blue-dark", "Yaru-blue"), ("Breeze-Dark", "Breeze"), ("Mint-Y-Dark-Aqua", "Mint-Y-Aqua"), ("Materia-dark-compact", "Materia-compact")] {
            assert_eq!(theme_clair(sombre).as_deref(), Some(clair), "{sombre}");
        }
        // Un thème qui ne se dit pas sombre — ou autrement que par ce mot — n'a pas de jumeau à chercher.
        for autre in ["Adwaita", "Yaru", "HighContrastInverse", "Arc-Darker", "Darkness", "dark", "-dark", "Yaru--dark", ""] {
            assert_eq!(theme_clair(autre), None, "{autre}");
        }
        // Le nom sert à chercher un dossier : rien qui en sorte.
        for etrange in ["../../etc-dark", ".cache-dark", "a/b-dark", "Yaru dark-dark", &format!("{}-dark", "a".repeat(90))] {
            assert_eq!(theme_clair(etrange), None, "{etrange}");
        }
    }

    #[test]
    fn reconnait_ce_qui_fait_le_fondu_parmi_ce_que_le_moteur_nomme() {
        // Les quatre que WebKitGTK 2.50 nomme (`UnifiedWebPreferences.yaml`, sans leur « Enabled »).
        for fondu in ["ViewTransitions", "CrossDocumentViewTransitions", "ViewTransitionClasses", "ViewTransitionTypes"] {
            assert!(est_un_fondu(fondu), "{fondu}");
        }
        // Une de plus, un jour, serait coupée de même ; ce qui n'est pas un fondu ne l'est pas.
        assert!(est_un_fondu("ScopedViewTransitions"));
        for autre in ["WebAnimations", "CSSTransitions", "Viewport", "viewtransitions", "AcceleratedCompositing", ""] {
            assert!(!est_un_fondu(autre), "{autre}");
        }
        // Le repli retire l'entrée du fondu là où la page la cherche, sans rien lever si elle n'y est pas.
        assert!(SANS_FONDU.contains("delete Document.prototype.startViewTransition") && SANS_FONDU.starts_with("try {"));
    }

    #[test]
    fn garde_le_choix_de_l_inscription_au_menu_des_applications() {
        let dossier = std::env::temp_dir().join(format!("pecule-essai-inscription-{}", std::process::id()));
        std::fs::create_dir_all(&dossier).unwrap();
        // Rien n'est choisi : l'appli s'inscrit, et le dire n'écrit rien.
        assert!(inscription_voulue(&dossier));
        garder_inscription(&dossier, true);
        assert!(!dossier.join(FICHIER).exists());
        // Coupée, à côté du reste, sans rien en effacer ; puis rallumée.
        garder_zoom(&dossier, 1.25);
        garder_inscription(&dossier, false);
        assert_eq!((inscription_voulue(&dossier), zoom_garde(&dossier)), (false, 1.25));
        let avant = std::fs::read_to_string(dossier.join(FICHIER)).unwrap();
        garder_inscription(&dossier, false);
        assert_eq!(std::fs::read_to_string(dossier.join(FICHIER)).unwrap(), avant);
        garder_inscription(&dossier, true);
        assert_eq!((inscription_voulue(&dossier), zoom_garde(&dossier)), (true, 1.25));
        // Un fichier qui dit autre chose : le réglage d'origine.
        for abime in ["{\"inscription\": false}", "{\"inscription\": \"Non\"}", "{\"inscription\": null}", "pas du JSON"] {
            std::fs::write(dossier.join(FICHIER), abime).unwrap();
            assert!(inscription_voulue(&dossier), "{abime}");
        }
        let _ = std::fs::remove_dir_all(&dossier);
    }

    #[test]
    fn garde_l_allure_de_la_fenetre() {
        let dossier = std::env::temp_dir().join(format!("pecule-essai-allure-{}", std::process::id()));
        std::fs::create_dir_all(&dossier).unwrap();
        // Rien n'est demandé : l'allure du système, et le dire n'écrit rien.
        assert_eq!(allure_gardee(&dossier), Allure::Systeme);
        garder_allure(&dossier, Allure::Systeme);
        assert!(!dossier.join(FICHIER).exists());
        // L'allure vit à côté du reste, sans rien en effacer — et le reste ne l'efface pas.
        garder_zoom(&dossier, 0.75);
        garder_allure(&dossier, Allure::Sombre);
        garder_fermeture(&dossier, true);
        assert_eq!((allure_gardee(&dossier), zoom_garde(&dossier), fermeture_gardee(&dossier)), (Allure::Sombre, 0.75, true));
        // La même allure ne récrit pas le fichier.
        let avant = std::fs::metadata(dossier.join(FICHIER)).unwrap().modified().unwrap();
        std::thread::sleep(std::time::Duration::from_millis(20));
        garder_allure(&dossier, Allure::Sombre);
        assert_eq!(std::fs::metadata(dossier.join(FICHIER)).unwrap().modified().unwrap(), avant);
        // Claire, puis de nouveau celle du système : gardées aussi.
        garder_allure(&dossier, Allure::Claire);
        assert_eq!(allure_gardee(&dossier), Allure::Claire);
        garder_allure(&dossier, Allure::Systeme);
        assert_eq!((allure_gardee(&dossier), zoom_garde(&dossier)), (Allure::Systeme, 0.75));
        // Un fichier qui dit autre chose : l'allure du système.
        for abime in ["{\"allure\": true}", "{\"allure\": \"Sombre\"}", "{\"allure\": \"dark\"}", "{\"allure\": null}", "pas du JSON"] {
            std::fs::write(dossier.join(FICHIER), abime).unwrap();
            assert_eq!(allure_gardee(&dossier), Allure::Systeme, "{abime}");
        }
        let _ = std::fs::remove_dir_all(&dossier);
        // La page ne demande que trois allures, et la fenêtre lui écrit celle qu'elle porte par les mêmes mots.
        for allure in [Allure::Systeme, Allure::Claire, Allure::Sombre] {
            assert_eq!(Allure::lue(allure.nom()), Some(allure));
            assert!(allure.dire().contains(&format!("peculeAllure = '{}'", allure.nom())) && allure.dire().contains("new Event('pecule-allure')"));
        }
        for autre in ["", "dark", "Sombre", "sombre ", "auto'; alert(1); '"] {
            assert_eq!(Allure::lue(autre), None, "{autre}");
        }
    }

    #[test]
    fn garde_le_choix_de_la_fermeture() {
        let dossier = std::env::temp_dir().join(format!("pecule-essai-fermeture-{}", std::process::id()));
        std::fs::create_dir_all(&dossier).unwrap();
        // Rien n'est choisi : fermer quitte, et le dire n'écrit rien.
        assert!(!fermeture_gardee(&dossier));
        garder_fermeture(&dossier, false);
        assert!(!dossier.join(FICHIER).exists());
        // Le choix vit à côté du reste, sans rien en effacer — et le reste ne l'efface pas.
        garder_zoom(&dossier, 0.75);
        garder_fermeture(&dossier, true);
        assert_eq!(garder_place(&dossier, (60.0, 80.0)), Some((60.0, 80.0)));
        assert_eq!((fermeture_gardee(&dossier), zoom_garde(&dossier), place_gardee(&dossier)), (true, 0.75, Some((60.0, 80.0))));
        // Le même choix ne récrit pas le fichier.
        let avant = std::fs::metadata(dossier.join(FICHIER)).unwrap().modified().unwrap();
        std::thread::sleep(std::time::Duration::from_millis(20));
        garder_fermeture(&dossier, true);
        assert_eq!(std::fs::metadata(dossier.join(FICHIER)).unwrap().modified().unwrap(), avant);
        // Revenir à « quitter » se garde aussi.
        garder_fermeture(&dossier, false);
        assert_eq!((fermeture_gardee(&dossier), zoom_garde(&dossier)), (false, 0.75));
        // Un fichier qui dit autre chose : fermer quitte.
        for abime in ["{\"fermeture\": true}", "{\"fermeture\": \"Garder\"}", "{\"fermeture\": 1}", "{\"fermeture\": null}", "pas du JSON"] {
            std::fs::write(dossier.join(FICHIER), abime).unwrap();
            assert!(!fermeture_gardee(&dossier), "{abime}");
        }
        std::fs::remove_dir_all(&dossier).unwrap();
    }

    #[test]
    fn garde_la_fenetre_agrandie() {
        let dossier = std::env::temp_dir().join(format!("pecule-essai-agrandie-{}", std::process::id()));
        std::fs::create_dir_all(&dossier).unwrap();
        // Tant qu'on ne l'a pas agrandie, rien n'est retenu : dire qu'elle ne l'est pas n'écrit rien.
        assert!(!agrandie_gardee(&dossier));
        assert!(!garder_agrandie(&dossier, false));
        assert!(!dossier.join(FICHIER).exists());
        // Agrandie : gardé à côté de la taille et de la place d'avant, qui restent celles qu'elle reprendra.
        assert_eq!(garder_taille(&dossier, (1100.0, 700.0)), Some((1100.0, 700.0)));
        assert_eq!(garder_place(&dossier, (60.0, 80.0)), Some((60.0, 80.0)));
        assert!(garder_agrandie(&dossier, true));
        assert_eq!((agrandie_gardee(&dossier), taille_gardee(&dossier), place_gardee(&dossier)), (true, Some((1100.0, 700.0)), Some((60.0, 80.0))));
        // Le même état ne récrit pas le fichier.
        assert!(!garder_agrandie(&dossier, true));
        // Rendue à sa taille : elle ne se rouvrira plus agrandie.
        assert!(garder_agrandie(&dossier, false));
        assert_eq!((agrandie_gardee(&dossier), taille_gardee(&dossier)), (false, Some((1100.0, 700.0))));
        // Un fichier qui dit autre chose : elle s'ouvre à sa taille.
        for abime in ["{\"agrandie\": \"oui\"}", "{\"agrandie\": 1}", "{\"agrandie\": null}", "pas du JSON"] {
            std::fs::write(dossier.join(FICHIER), abime).unwrap();
            assert!(!agrandie_gardee(&dossier), "{abime}");
        }
        std::fs::remove_dir_all(&dossier).unwrap();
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

    #[test]
    fn ecrit_sur_la_pastille_le_nombre_que_dit_la_page() {
        assert_eq!(pastille("0"), Some(None));
        assert_eq!(pastille("3"), Some(Some("3".to_string())));
        assert_eq!(pastille("999"), Some(Some("999".to_string())));
        assert_eq!(pastille("1000"), Some(Some("999+".to_string())));
        assert_eq!(pastille("99999999999999999999"), Some(Some("999+".to_string())));
        // Ce qui n'est pas un nombre ne change rien.
        for autre in ["", "-1", "+3", "3.5", " 3", "trois", "3<b>"] {
            assert_eq!(pastille(autre), None, "{autre:?}");
        }
    }

    #[test]
    fn ecrit_moins_sur_la_pastille_de_windows_que_sur_celle_du_dock() {
        assert_eq!(pastille_de_barre("1"), "1");
        assert_eq!(pastille_de_barre("99"), "99");
        // Trois chiffres ne tiennent pas dans seize points : « 99+ » dès cent, et pour ce que le Dock écrit « 999+ ».
        assert_eq!(pastille_de_barre("100"), "99+");
        assert_eq!(pastille_de_barre("999"), "99+");
        assert_eq!(pastille_de_barre("999+"), "99+");
    }

    /// Un point de la pastille : ses trois couleurs et son opacité.
    fn point(points: &[u8], cote: usize, x: usize, y: usize) -> [u8; 4] {
        let i = (y * cote + x) * 4;
        [points[i], points[i + 1], points[i + 2], points[i + 3]]
    }

    #[test]
    fn dessine_la_pastille_de_windows_un_disque_rouge_et_son_nombre_en_blanc() {
        // Aux tailles que Windows demande, de 100 % à 300 %, pour un chiffre, deux, et « 99+ ».
        for cote in [16, 20, 24, 28, 32, 40, 48] {
            let mut blancs_de = Vec::new();
            for ecrit in ["1", "8", "42", "99+"] {
                let points = points_de_pastille(ecrit, cote);
                assert_eq!(points.len(), cote * cote * 4, "{ecrit} à {cote}");
                // Un disque : les coins sont vides, le bord du milieu est plein.
                for (x, y) in [(0, 0), (cote - 1, 0), (0, cote - 1), (cote - 1, cote - 1)] {
                    assert_eq!(point(&points, cote, x, y)[3], 0, "coin de {ecrit} à {cote}");
                }
                assert_eq!(point(&points, cote, 0, cote / 2), [196, 43, 28, 255], "bord de {ecrit} à {cote}");
                // Le texte est écrit, en blanc franc, et tout entier dans le disque : aucun point qui en porte n'est
                // au bord (un point du bord est à moitié vide).
                let blancs = points.chunks_exact(4).filter(|p| p[..3] == [255, 255, 255]).count();
                assert!(blancs >= ecrit.len() * 5, "{ecrit} à {cote} : {blancs} points blancs");
                assert!(points.chunks_exact(4).all(|p| p[3] == 255 || (p[0], p[1], p[2]) == (196, 43, 28) || p[3] == 0), "{ecrit} à {cote} : du texte au bord du disque");
                // Rien que du rouge, du blanc et leurs mélanges.
                assert!(points.chunks_exact(4).filter(|p| p[3] > 0).all(|p| p[0] >= 196 && p[1] >= 43 && p[2] >= 28), "{ecrit} à {cote}");
                blancs_de.push(blancs);
            }
            // Un chiffre seul est écrit plus grand que deux, et deux plus grand que « 99+ » ne l'est par signe.
            assert!(blancs_de[1] / 13 >= blancs_de[3] / 29, "à {cote} : {blancs_de:?}");
        }
        // Deux nombres ne font pas la même image, et un signe inconnu est laissé de côté sans rien casser.
        assert_ne!(points_de_pastille("3", 16), points_de_pastille("8", 16));
        assert_eq!(points_de_pastille("a3b", 16), points_de_pastille("3", 16));
        assert!(points_de_pastille("", 16).chunks_exact(4).all(|p| p[3] == 0 || p[..3] == [196, 43, 28]));
    }

    #[test]
    fn marque_l_icone_de_la_zone_de_notification_d_un_point_rouge() {
        for cote in [16usize, 20, 24, 32] {
            // Une icône bleue, opaque, au coin haut gauche vide.
            let mut icone: Vec<u8> = [20u8, 60, 200, 255].repeat(cote * cote);
            icone[..4].copy_from_slice(&[0, 0, 0, 0]);
            let marquee = avec_point(&icone, cote);
            assert_eq!(marquee.len(), icone.len());
            // Le point est en bas à droite, rouge et opaque ; le reste de l'icône n'a pas bougé.
            let centre = cote - (cote as f64 * 0.3) as usize - 1;
            assert_eq!(point(&marquee, cote, centre, centre), [196, 43, 28, 255], "à {cote}");
            assert_eq!(point(&marquee, cote, 0, 0), [0, 0, 0, 0]);
            assert_eq!(point(&marquee, cote, cote / 4, cote / 4), [20, 60, 200, 255]);
            assert_eq!(point(&marquee, cote, cote - 1, 0), [20, 60, 200, 255]);
            assert_eq!(point(&marquee, cote, 0, cote - 1), [20, 60, 200, 255]);
            // Sur une icône vide, le point se voit quand même.
            let vide = avec_point(&vec![0u8; cote * cote * 4], cote);
            assert_eq!(point(&vide, cote, centre, centre), [196, 43, 28, 255], "icône vide à {cote}");
            assert_eq!(point(&vide, cote, 0, 0)[3], 0);
        }
    }

    /// Pour regarder les pastilles à l'œil : `PECULE_PASTILLES=<dossier> cargo test regarder_les_pastilles -- --ignored`
    /// écrit deux planches, sur une barre des tâches sombre et sur une claire : une rangée par taille (100 %, 125 %,
    /// 150 %, 200 %), chaque point agrandi huit fois sans lissage, et l'icône de la zone de notification au bout.
    #[test]
    #[ignore = "écrit des images pour l'œil, rien à vérifier"]
    fn regarder_les_pastilles() {
        let Some(dossier) = std::env::var_os("PECULE_PASTILLES").map(std::path::PathBuf::from) else { return };
        // Huit fois pour voir chaque point ; `PECULE_PASTILLES_FOIS=2` pour se rapprocher de ce que voit l'œil.
        let fois: usize = std::env::var("PECULE_PASTILLES_FOIS").ok().and_then(|f| f.parse().ok()).unwrap_or(8);
        let (cotes, ecrits) = ([16usize, 20, 24, 32], ["1", "3", "7", "12", "42", "88", "99+"]);
        let case = 32 * fois + 16;
        let (large, haut) = ((ecrits.len() + 1) * case, cotes.len() * case);
        for (nom, fond) in [("planche-sombre.png", [32u8, 32, 32]), ("planche-claire.png", [238u8, 238, 238])] {
            let mut planche: Vec<u8> = [fond[0], fond[1], fond[2], 255].repeat(large * haut);
            let mut poser = |points: &[u8], cote: usize, colonne: usize, rangee: usize| {
                for y in 0..cote * fois {
                    for x in 0..cote * fois {
                        let p = point(points, cote, x / fois, y / fois);
                        let i = ((rangee * case + 8 + y) * large + colonne * case + 8 + x) * 4;
                        for c in 0..3 {
                            planche[i + c] = ((p[c] as usize * p[3] as usize + planche[i + c] as usize * (255 - p[3] as usize)) / 255) as u8;
                        }
                    }
                }
            };
            for (rangee, cote) in cotes.into_iter().enumerate() {
                for (colonne, ecrit) in ecrits.into_iter().enumerate() {
                    poser(&points_de_pastille(ecrit, cote), cote, colonne, rangee);
                }
                let icone: Vec<u8> = [20u8, 96, 110, 255].repeat(cote * cote);
                poser(&avec_point(&icone, cote), cote, ecrits.len(), rangee);
            }
            let mut fichier = Vec::new();
            let mut ecrivain = png::Encoder::new(&mut fichier, large as u32, haut as u32);
            ecrivain.set_color(png::ColorType::Rgba);
            ecrivain.set_depth(png::BitDepth::Eight);
            let mut ecrivain = ecrivain.write_header().unwrap();
            ecrivain.write_image_data(&planche).unwrap();
            ecrivain.finish().unwrap();
            std::fs::write(dossier.join(format!("x{fois}-{nom}")), fichier).unwrap();
        }
    }
}
