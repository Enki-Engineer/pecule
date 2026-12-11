//! Ce que la coque fait à même GTK et WebKitGTK, sous Linux, là où la bibliothèque de la fenêtre ne va pas : les
//! touches lues avant la page, « Ctrl » et la molette, le raccourci affiché à côté d'un élément de la barre de
//! menus, ce que la page dit à la fenêtre sans geste de la personne, et, pour la recette, cette barre telle que GTK
//! la tient, une touche frappée et une molette tournée par le chemin que GTK donne aux siennes.
//!
//! Comme sous Windows, la barre de menus est dans la fenêtre et le clavier est à la page : la barre ne porte aucun
//! raccourci de GTK — il passerait devant la page, jouerait une seconde fois ce qu'elle écoute déjà, et ne
//! reconnaîtrait un chiffre qu'à son signe, qu'un clavier français écrit avec « Maj ». La coque lit chaque touche à
//! la fenêtre, avant tout le monde, et joue l'élément par les règles de `menus` — les mêmes que sous Windows.
//! Tout ici se joue sur le fil de la fenêtre.

use std::cell::Cell;
use std::rc::Rc;
use std::sync::atomic::{AtomicBool, AtomicU8, Ordering};
use std::sync::Mutex;
use std::time::Duration;

use gtk::gdk;
use gtk::glib;
use gtk::glib::translate::{IntoGlib, ToGlibPtr, ToGlibPtrMut};
use gtk::prelude::*;
use serde_json::{json, Value};
use tauri::{AppHandle, Manager, WebviewWindow};

use crate::apparence;
use crate::menus::{self, Piece};

/// Une fenêtre vient d'être créée : ses touches sont lues avant sa page, sa barre de menus affiche ses raccourcis,
/// ce que sa page demande sans geste arrive jusqu'à la coque, et, là où le moteur se passe d'accélération, ses pages
/// changent d'écran sans fondu.
pub fn fenetre_prete(app: &AppHandle, fenetre: &WebviewWindow) {
    sans_geste(fenetre);
    sans_fondu(app, fenetre);
    if fenetre.label() == crate::PRINCIPALE {
        clic_droit(app, fenetre);
    }
    let (app, pour_fil) = (app.clone(), fenetre.clone());
    let _ = fenetre.run_on_main_thread(move || {
        reconnaitre_l_affichage();
        let Ok(tenue) = pour_fil.gtk_window() else { return };
        touches(&app, pour_fil.label(), &tenue);
        suivre_le_devant(pour_fil.label(), &tenue);
        sans_pincement(&pour_fil);
        afficher_les_raccourcis(&pour_fil, 50);
        if pour_fil.label() == crate::PRINCIPALE {
            molette(&app, &pour_fil);
            ouverture(&app, &pour_fil, &tenue);
        }
    });
}

/// Le serveur d'affichage de la session : 1, X11 ; 2, Wayland ; 0, pas encore lu, ou un autre. Lu à chaque fenêtre
/// créée, sur son fil — GDK ne se demande que là —, et gardé pour qui le demande d'un autre fil.
static AFFICHAGE: AtomicU8 = AtomicU8::new(0);

fn reconnaitre_l_affichage() {
    let nom = gdk::Display::default().map(|ecran| ecran.type_().name().to_string());
    AFFICHAGE.store(
        match nom.as_deref() {
            Some("GdkX11Display") => 1,
            Some("GdkWaylandDisplay") => 2,
            _ => 0,
        },
        Ordering::SeqCst,
    );
}

/// La session est-elle sous Wayland ? Une appli n'y lit ni ne choisit la place de sa fenêtre, ne sait pas si elle
/// est réduite et ne s'en ramène pas d'elle-même : c'est le bureau qui tient tout cela, et ne le dit pas.
pub fn sous_wayland() -> bool {
    AFFICHAGE.load(Ordering::SeqCst) == 2
}

/// Pour la recette : « x11 » ou « wayland » — ce qu'un essai peut y jouer et y lire en dépend.
pub fn affichage() -> Option<&'static str> {
    match AFFICHAGE.load(Ordering::SeqCst) {
        1 => Some("x11"),
        2 => Some("wayland"),
        _ => None,
    }
}

/// Le nom d'un geste du menu du clic droit de WebKitGTK, qui ne nomme pas ses éléments : celui que WebView2 donne au
/// même geste, pour que la liste de ce qui reste soit la même sur les deux systèmes (`menus::clic_droit_gtk`). Un
/// geste que la coque ne connaît pas porte un nom qui n'est gardé nulle part.
fn nom_du_geste(geste: webkit2gtk::ContextMenuAction) -> &'static str {
    use webkit2gtk::ContextMenuAction as Geste;
    match geste {
        Geste::Cut => "cut",
        Geste::Copy => "copy",
        Geste::Paste => "paste",
        Geste::PasteAsPlainText => "pasteAsPlainText",
        Geste::Delete => "delete",
        Geste::SelectAll => "selectAll",
        Geste::InsertEmoji => "emoji",
        Geste::InputMethods => "inputMethods",
        Geste::Unicode => "unicode",
        Geste::SpellingGuess | Geste::NoGuessesFound | Geste::IgnoreSpelling | Geste::LearnSpelling | Geste::IgnoreGrammar => "spellCheck",
        Geste::CopyLinkToClipboard => "copyLinkLocation",
        Geste::CopyImageToClipboard => "copyImage",
        Geste::CopyImageUrlToClipboard => "copyImageLocation",
        // Ce qui est d'un navigateur, nommé pour la recette : rien de cela n'est gardé.
        Geste::GoBack => "back",
        Geste::GoForward => "forward",
        Geste::Stop => "stop",
        Geste::Reload => "reload",
        Geste::OpenLink => "openLink",
        Geste::OpenLinkInNewWindow => "openLinkInNewWindow",
        Geste::DownloadLinkToDisk => "saveLinkAs",
        Geste::OpenImageInNewWindow => "openImageInNewWindow",
        Geste::DownloadImageToDisk => "saveImageAs",
        Geste::OpenFrameInNewWindow => "openFrameInNewWindow",
        Geste::FontMenu | Geste::Bold | Geste::Italic | Geste::Underline | Geste::Outline => "font",
        Geste::InspectElement => "inspectElement",
        _ => "other",
    }
}

/// Le menu du clic droit est celui de WebKitGTK : sur le fond d'une page, il propose ce qu'un navigateur propose —
/// page précédente, page suivante, arrêter, actualiser. La coque n'y laisse que ce qui touche au texte, à un lien
/// ou à une image qu'on copie (`menus::clic_droit_gtk`, la liste de Windows) ; s'il n'en reste rien, aucun menu ne
/// s'ouvre. WebKitGTK annonce le menu avant de le montrer (`context-menu`) : ce qui en est retiré là n'est jamais
/// affiché. En recette, ce qu'il proposait et ce qui en reste est noté.
fn clic_droit(app: &AppHandle, fenetre: &WebviewWindow) {
    let app = app.clone();
    let _ = fenetre.with_webview(move |vue| {
        use webkit2gtk::{ContextMenuExt, ContextMenuItemExt, WebViewExt};
        vue.inner().connect_context_menu(move |_, menu, _, _| {
            let elements = menu.items();
            let proposes: Vec<(String, bool)> = elements.iter().map(|element| (nom_du_geste(element.stock_action()).to_string(), element.is_separator())).collect();
            let gardes = menus::clic_droit_gtk(&proposes);
            if gardes.len() != elements.len() {
                menu.remove_all();
                for rang in &gardes {
                    menu.append(&elements[*rang]);
                }
            }
            let coque = app.state::<crate::Coque>();
            if coque.recette {
                let nom = |rang: &usize| if proposes[*rang].1 { "-".to_string() } else { proposes[*rang].0.clone() };
                coque.noter(json!({ "clic-droit": (0..proposes.len()).map(|rang| nom(&rang)).collect::<Vec<_>>(), "reste": gardes.iter().map(nom).collect::<Vec<_>>() }));
            }
            // « Vrai » : le menu est traité, WebKitGTK n'en montre pas.
            gardes.is_empty()
        });
    });
}

/// Une fenêtre demandée par une page sans geste de la personne arrive jusqu'à la coque, qui décide de ce qu'elle en
/// fait — elle n'en ouvre aucune d'elle-même (`on_new_window`). WebKitGTK, laissé à son réglage d'origine, retient
/// une telle demande avant de l'annoncer à qui que ce soit, sans un mot ; or c'est par elle que la page de Pécule
/// parle à sa fenêtre (`shellNote` : les écrans du foyer, les gestes qu'elle sait faire, la pastille) — relevé le
/// 08/12/2026 : rien de ce que la page disait en se montant n'arrivait, et le menu « Aller » ne grisait pas un écran
/// que le foyer avait retiré. C'est le réglage que la fenêtre du Mac a d'origine.
fn sans_geste(fenetre: &WebviewWindow) {
    let _ = fenetre.with_webview(|vue| {
        use webkit2gtk::{SettingsExt, WebViewExt};
        if let Some(reglages) = WebViewExt::settings(&vue.inner()) {
            reglages.set_javascript_can_open_windows_automatically(true);
        }
    });
}

/// Ce que le moteur de la fenêtre fait de l'accélération graphique : 0, pas encore lu ; 1, il accélère ; 2, il s'en
/// passe — et la coque a retiré le fondu aux pages de ses fenêtres (`sans_fondu`). Le moteur en décide une fois pour
/// le programme : ce qui vaut pour une fenêtre vaut pour toutes.
static ACCELERATION: AtomicU8 = AtomicU8::new(0);

/// Pour la recette : le moteur de la fenêtre accélère-t-il ce qu'il dessine ? Rien tant qu'aucune fenêtre ne l'a dit.
/// Là où il ne le fait pas, une page ne voit plus le fondu entre deux écrans — l'essai contrôle l'un par l'autre.
pub fn acceleree() -> Option<bool> {
    match ACCELERATION.load(Ordering::SeqCst) {
        1 => Some(true),
        2 => Some(false),
        _ => None,
    }
}

/// Là où le moteur de la fenêtre se passe d'accélération graphique, ses pages changent d'écran sans fondu : le fondu
/// entre deux états d'une page (`document.startViewTransition`) y arrête l'appli, sur un accès à une adresse nulle.
/// Relevé le 11/12/2026 sur un vrai ordinateur — une carte NVIDIA sous son pilote propriétaire, KDE Plasma 6 sous
/// Wayland —, dans la 1.112.0 comme dans la 1.113.2 : l'appli s'arrêtait à « Plus tard », au premier fondu, et
/// ensuite à chaque lien du menu ; puis lu dans les sources du moteur (WebKitGTK 2.50.6). Le moteur qu'Ubuntu
/// distribue, celui que le fichier de l'appli porte, renonce à l'accélération devant ce pilote ; il ne crée alors
/// pas le tampon où la page serait composée (`AcceleratedBackingStore::create`) et coupe la composition accélérée
/// dans ses réglages — animations, transformations, WebGL, vidéo : tout cela tient, rendu sans elle. Mais un fondu
/// fait entrer la page en composition accélérée sans le leur demander, et la fenêtre met alors à jour un tampon qui
/// n'existe pas (`webkitWebViewBaseEnterAcceleratedCompositingMode`). Ce n'est pas le pilote qui est en cause : sous
/// un pilote libre, un moteur à qui l'on coupe l'accélération (« WEBKIT_DISABLE_COMPOSITING_MODE=1 », ou
/// « WEBKIT_DISABLE_DMABUF_RENDERER=1 », que plus d'un compte porte pour une carte NVIDIA) s'arrête au même endroit —
/// c'est ainsi que l'essai le joue, sur une machine sans cette carte.
///
/// Le moteur dit lui-même s'il accélère : sa politique d'accélération vaut « jamais » exactement là où ce tampon
/// n'est pas créé (les deux se décident sur la même question, lu dans ses sources). La coque lui coupe alors ce qui
/// fait le fondu, là où il le nomme parmi ses fonctionnalités (`couper_au_moteur` : la page ne voit plus
/// `startViewTransition`, et un document tiers ne fond plus vers le suivant), et retire de toute façon l'entrée du
/// fondu au début de chaque document (`apparence::SANS_FONDU`) : une version à venir du moteur ne la nomme plus
/// (relevé sur la 2.54.4, qui n'en liste aucune). La page de Pécule demande si le fondu existe avant de s'en servir
/// (`passage`, les liens de son menu) : elle change d'écran sans lui, et rien d'autre ne change. Là où le moteur
/// accélère, rien n'est touché : le fondu reste.
fn sans_fondu(app: &AppHandle, fenetre: &WebviewWindow) {
    let (app, nom) = (app.clone(), fenetre.label().to_string());
    let _ = fenetre.with_webview(move |vue| {
        use webkit2gtk::{HardwareAccelerationPolicy, SettingsExt, UserContentInjectedFrames, UserContentManagerExt, UserScript, UserScriptInjectionTime, WebViewExt};
        let page = vue.inner();
        let Some(reglages) = WebViewExt::settings(&page) else { return };
        let sans = reglages.hardware_acceleration_policy() == HardwareAccelerationPolicy::Never;
        ACCELERATION.store(if sans { 2 } else { 1 }, Ordering::SeqCst);
        if !sans {
            return;
        }
        let au_moteur = couper_au_moteur(&reglages);
        if let Some(scripts) = page.user_content_manager() {
            scripts.add_script(&UserScript::new(apparence::SANS_FONDU, UserContentInjectedFrames::AllFrames, UserScriptInjectionTime::Start, &[], &[]));
        }
        // Le document déjà là, s'il y en a un : ce qui précède ne vaut que pour ceux qui viennent.
        page.evaluate_javascript(apparence::SANS_FONDU, None, None, None::<&gtk::gio::Cancellable>, |_| {});
        app.state::<crate::Coque>().noter(json!({ "sans-fondu": nom, "moteur": au_moteur }));
    });
}

/// Coupe, dans les réglages d'une fenêtre, les fonctionnalités du moteur qui font le fondu entre deux états d'une
/// page (`apparence::est_un_fondu`), et rend le nom de celles qu'il a coupées — aucune, si ce moteur n'en nomme pas.
/// La bibliothèque de WebKitGTK pour Rust ne sait pas nommer une fonctionnalité du moteur : ses fonctions, là depuis
/// la 2.42, sont appelées telles quelles. La liste rendue par le moteur est à qui la demande, ses éléments à elle.
fn couper_au_moteur(reglages: &webkit2gtk::Settings) -> Vec<String> {
    use std::ffi::{c_char, c_int, c_void, CStr};
    extern "C" {
        fn webkit_settings_get_all_features() -> *mut c_void;
        fn webkit_feature_list_get_length(liste: *mut c_void) -> usize;
        fn webkit_feature_list_get(liste: *mut c_void, rang: usize) -> *mut c_void;
        fn webkit_feature_list_unref(liste: *mut c_void);
        fn webkit_feature_get_identifier(fonction: *mut c_void) -> *const c_char;
        fn webkit_settings_set_feature_enabled(reglages: *mut c_void, fonction: *mut c_void, active: c_int);
    }
    let tenus = reglages.as_ptr() as *mut c_void;
    let mut coupees = Vec::new();
    // La liste est tenue le temps de la lire et rendue ensuite ; un élément vit autant qu'elle, son nom
    // autant que lui, et il est recopié avant qu'elle soit rendue. Les réglages sont ceux d'une vue vivante, sur le
    // fil de la fenêtre.
    unsafe {
        let liste = webkit_settings_get_all_features();
        if liste.is_null() {
            return coupees;
        }
        for rang in 0..webkit_feature_list_get_length(liste) {
            let fonction = webkit_feature_list_get(liste, rang);
            let nom = if fonction.is_null() { std::ptr::null() } else { webkit_feature_get_identifier(fonction) };
            if nom.is_null() {
                continue;
            }
            let nom = CStr::from_ptr(nom).to_string_lossy().into_owned();
            if apparence::est_un_fondu(&nom) {
                webkit_settings_set_feature_enabled(tenus, fonction, 0);
                coupees.push(nom);
            }
        }
        webkit_feature_list_unref(liste);
    }
    coupees
}

/// La barre de menus d'une fenêtre : la bibliothèque la pose en tête de la boîte qui porte la page.
fn barre_de(fenetre: &WebviewWindow) -> Option<gtk::MenuBar> {
    fenetre.default_vbox().ok()?.children().into_iter().find_map(|enfant| enfant.downcast::<gtk::MenuBar>().ok())
}

/// La page d'une fenêtre : la vue de WebKitGTK, rangée sous la barre de menus.
pub(crate) fn page_de(fenetre: &WebviewWindow) -> Option<gtk::Widget> {
    fn cherche(ici: gtk::Widget) -> Option<gtk::Widget> {
        if ici.type_().name().starts_with("WebKitWebView") {
            return Some(ici);
        }
        ici.downcast::<gtk::Container>().ok()?.children().into_iter().find_map(cherche)
    }
    cherche(fenetre.default_vbox().ok()?.upcast())
}

/// Les éléments d'une barre ou d'un menu, filets compris, dans l'ordre.
fn elements_de(menu: &gtk::Widget) -> Vec<gtk::MenuItem> {
    menu.clone().downcast::<gtk::Container>().map(|m| m.children()).unwrap_or_default().into_iter().filter_map(|e| e.downcast::<gtk::MenuItem>().ok()).collect()
}

/// Le libellé d'un élément — son texte, et le raccourci affiché à sa droite. Celui d'un menu de la barre est rangé
/// dans une boîte, à côté d'une image.
fn libelle_de(element: &gtk::MenuItem) -> Option<gtk::AccelLabel> {
    let enfant = element.child()?;
    match enfant.downcast::<gtk::AccelLabel>() {
        Ok(libelle) => Some(libelle),
        Err(boite) => boite.downcast::<gtk::Container>().ok()?.children().into_iter().find_map(|e| e.downcast::<gtk::AccelLabel>().ok()),
    }
}

/// Les touches tenues avec une touche, telles que GDK les compte.
fn tenues(touche: menus::Touche) -> gdk::ModifierType {
    let mut etat = gdk::ModifierType::empty();
    etat.set(gdk::ModifierType::CONTROL_MASK, touche.ctrl);
    etat.set(gdk::ModifierType::SHIFT_MASK, touche.maj);
    etat.set(gdk::ModifierType::MOD1_MASK, touche.alt);
    etat
}

/// Un raccourci tel que GTK le tient pour un libellé, dans les codes de la barre.
fn touche_tenue(signe: u32, etat: gdk::ModifierType) -> Option<menus::Touche> {
    let chiffre = (0x30..=0x39).contains(&signe).then(|| (signe - 0x30) as u8);
    menus::touche_de_gdk(signe, chiffre, etat.contains(gdk::ModifierType::CONTROL_MASK), etat.contains(gdk::ModifierType::SHIFT_MASK), etat.contains(gdk::ModifierType::MOD1_MASK))
}

/// Chaque élément de la barre affiche son raccourci à sa droite, comme dans toute appli : GTK l'écrit à sa façon,
/// dans la langue du système. Ce n'est qu'un affichage — aucun raccourci n'est donné à GTK. Les éléments sont
/// pris à leur place dans la description de la barre (`menus::barre_de_fenetre`), que la bibliothèque suit élément
/// par élément ; une barre qui n'a pas cette forme n'est pas touchée. La bibliothèque pose la barre un instant
/// après la fenêtre : la coque y revient tant qu'elle n'est pas là, cinq secondes au plus.
fn afficher_les_raccourcis(fenetre: &WebviewWindow, reste: u32) {
    let Some(barre) = barre_de(fenetre) else {
        if reste > 0 {
            let encore = fenetre.clone();
            glib::timeout_add_local_once(Duration::from_millis(100), move || afficher_les_raccourcis(&encore, reste - 1));
        }
        return;
    };
    let decrite = menus::barre_de_fenetre(&menus::ecrans());
    let entrees = elements_de(barre.upcast_ref());
    if entrees.len() != decrite.len() {
        return;
    }
    for (entree, (_, pieces)) in entrees.iter().zip(&decrite) {
        let elements = entree.submenu().map(|sous| elements_de(&sous)).unwrap_or_default();
        if elements.len() != pieces.len() {
            continue;
        }
        for (element, piece) in elements.iter().zip(pieces) {
            let Piece::Element(_, _, Some(raccourci)) = piece else { continue };
            let Some(touche) = menus::touche(raccourci) else { continue };
            if let (Some(signe), Some(libelle)) = (menus::signe_gdk(touche.code), libelle_de(element)) {
                libelle.set_accel(signe, tenues(touche));
            }
        }
    }
}

/// Le chiffre que porte une touche, sur le clavier de la personne : celui qu'elle écrit seule, ou avec « Maj »
/// (clavier français). Les touches du pavé numérique ont leurs signes à elles, et n'en sont pas. Ce qu'une touche
/// écrit avec « Maj » se demande pour cet état du clavier (`translate_keyboard_state`), jamais à la liste de ses
/// niveaux (`entries_for_keycode`) : sous Wayland, GDK 3 y rend à chaque niveau le signe du premier (relevé le
/// 10/12/2026 sous KDE Plasma, GTK 3.24.52, clavier français : la touche du « 1 » y disait « & » quatre fois, celle
/// du « 6 » « - » quatre fois) — aucun raccourci d'un chiffre ne jouait là où le chiffre s'écrit avec « Maj ».
fn chiffre_de(clavier: &gdk::Keymap, touche: u32, groupe: i32) -> Option<u8> {
    [gdk::ModifierType::empty(), gdk::ModifierType::SHIFT_MASK].into_iter().find_map(|etat| clavier.translate_keyboard_state(touche, etat, groupe).map(|(signe, ..)| signe).filter(|signe| (0x30..=0x39).contains(signe)).map(|signe| (signe - 0x30) as u8))
}

/// La touche qui écrit un signe sur le clavier de la personne, seule ou avec « Maj » : sans « Maj » si elle le peut.
fn touche_qui_ecrit(clavier: &gdk::Keymap, signe: u32, groupe: i32) -> Option<gdk::KeymapKey> {
    clavier.entries_for_keyval(signe).into_iter().filter(|cle| cle.group() == groupe && (0..=1).contains(&cle.level())).min_by_key(gdk::KeymapKey::level)
}

/// Le clavier de la personne (`menus::Clavier`) : la touche qui écrit « - » quand c'est celle d'un chiffre, et si
/// un chiffre s'y écrit avec « Maj ».
fn clavier_de_la_personne(clavier: &gdk::Keymap, groupe: i32) -> menus::Clavier {
    let moins = touche_qui_ecrit(clavier, 0x2D, groupe).and_then(|cle| chiffre_de(clavier, cle.keycode(), groupe).map(|chiffre| (0x30 + u16::from(chiffre), cle.level() == 1)));
    menus::Clavier { moins, chiffres_avec_maj: touche_qui_ecrit(clavier, 0x31, groupe).is_some_and(|cle| cle.level() == 1) }
}

/// Une touche frappée, dans les codes de la barre, et le clavier sur lequel elle l'est. Rien pour ce qui n'est pas
/// un raccourci : une touche de modification seule, une frappe avec « AltGr » — qui écrit un signe — ou avec la
/// touche du système, qui est au bureau. Sur un clavier qui n'écrit pas en lettres latines, une lettre se lit sur
/// la disposition latine que la personne a aussi, comme GTK le fait de ses propres raccourcis.
fn lue(frappe: &gdk::EventKey) -> Option<(menus::Touche, menus::Clavier)> {
    use gdk::ModifierType as Tenue;
    let etat = frappe.state();
    if frappe.is_modifier() || etat.intersects(Tenue::MOD5_MASK | Tenue::MOD4_MASK | Tenue::SUPER_MASK) {
        return None;
    }
    let clavier = gdk::Display::default().and_then(|ecran| gdk::Keymap::for_display(&ecran))?;
    let (code, groupe) = (u32::from(frappe.hardware_keycode()), i32::from(frappe.group()));
    let lire = |signe: u32, chiffre: Option<u8>| menus::touche_de_gdk(signe, chiffre, etat.contains(Tenue::CONTROL_MASK), etat.contains(Tenue::SHIFT_MASK), etat.contains(Tenue::MOD1_MASK));
    let signe = *frappe.keyval();
    let touche = lire(signe, chiffre_de(&clavier, code, groupe)).or_else(|| {
        let autre_alphabet = frappe.keyval().to_unicode().is_some_and(|lettre| lettre.is_alphabetic() && !lettre.is_ascii());
        let latine = clavier.entries_for_keycode(code).into_iter().filter(|(cle, _)| cle.level() == 0).map(|(_, ecrit)| ecrit).find(|ecrit| (0x61..=0x7A).contains(ecrit));
        lire(latine.filter(|_| autre_alphabet)?, None)
    })?;
    Some((touche, clavier_de_la_personne(&clavier, groupe)))
}

/// Les touches d'une fenêtre, lues avant sa page — GTK les annonce d'abord à la fenêtre, qui les rend ensuite à ses
/// menus puis à ce qui a le clavier. Dans la fenêtre de Pécule, le raccourci d'un élément de la barre le joue
/// (`menus::prise_au_clavier`) — s'il est offert : un élément grisé ne joue pas, comme d'un clic, et sa touche
/// n'est pas rendue à la page pour autant. Dans celle d'un document ou de la banque, la coque ne prend que ce que
/// la barre fait pour cette fenêtre seule (`menus::prise_ailleurs`) : la fermer, le plein écran. Une touche tenue
/// enfoncée ne rejoue rien. Le reste va son chemin : « Alt » et la lettre d'un menu l'ouvrent, par GTK ; ce que la
/// page écoute lui arrive. En recette, chaque touche qui pouvait être un raccourci est notée, avec ce que la
/// coque en fait. Une touche dont ni la coque ni la page n'ont voulu y est notée deux fois : WebKitGTK interroge la
/// page sans attendre, puis rend la touche à la fenêtre, qui la revoit passer (relevé le 08/12/2026) — elle n'est
/// jouée par personne pour autant, une touche que la coque prend n'arrivant jamais jusqu'à la page.
fn touches(app: &AppHandle, label: &str, fenetre: &gtk::ApplicationWindow) {
    // La touche que la coque a prise et qui n'est pas relâchée.
    let enfoncee: Rc<Cell<Option<u16>>> = Rc::default();
    let (app, label, a_l_appui) = (app.clone(), label.to_string(), enfoncee.clone());
    fenetre.connect_key_press_event(move |_, frappe| {
        let Some((touche, clavier)) = lue(frappe) else { return glib::Propagation::Proceed };
        let principale = label == crate::PRINCIPALE;
        let raccourcis = &crate::clavier_de_la_barre(&app).0;
        let prise = if principale { menus::prise_au_clavier(raccourcis, touche, clavier) } else { menus::prise_ailleurs(raccourcis, touche, clavier) };
        let tenue = prise.is_some() && a_l_appui.get() == Some(frappe.hardware_keycode());
        let coque = app.state::<crate::Coque>();
        let frappee = json!([touche.code, touche.ctrl, touche.maj, touche.alt]);
        let Some(id) = prise else {
            // Une lettre ou un chiffre frappés seuls s'écrivent : ils ne sont pas notés.
            if principale && (touche.ctrl || touche.alt || !(0x30..=0x5A).contains(&touche.code)) {
                coque.noter(json!({ "touche": frappee, "ouvre": null, "joue": null }));
            }
            return glib::Propagation::Proceed;
        };
        a_l_appui.set(Some(frappe.hardware_keycode()));
        if tenue {
            return glib::Propagation::Stop;
        }
        let ferme = id == "fermer";
        coque.noter(if principale { json!({ "touche": frappee, "ouvre": null, "joue": id }) } else { json!({ "touche": frappee, if ferme { "ferme" } else { "plein" }: label }) });
        let (app, label, id) = (app.clone(), label.clone(), id.to_string());
        // Une fois la touche rendue à GTK : le geste peut fermer la fenêtre qui la lui annonce.
        glib::idle_add_local_once(move || {
            if principale {
                if crate::offre(&app)(&id) != Some(false) {
                    crate::action_menu(&app, &id);
                }
            } else if let Some(devant) = app.get_webview_window(&label) {
                let _ = if ferme { devant.close() } else { devant.set_fullscreen(!devant.is_fullscreen().unwrap_or(false)) };
            }
        });
        glib::Propagation::Stop
    });
    let au_relachement = enfoncee.clone();
    fenetre.connect_key_release_event(move |_, frappe| {
        if au_relachement.get() == Some(frappe.hardware_keycode()) {
            au_relachement.set(None);
        }
        glib::Propagation::Proceed
    });
    // Le clavier parti ailleurs, la touche sera relâchée sans que la fenêtre l'apprenne.
    fenetre.connect_focus_out_event(move |_, _| {
        enfoncee.set(None);
        glib::Propagation::Proceed
    });
}

/// La fenêtre de Pécule a-t-elle fini de s'ouvrir ? Tant que non, sa taille et sa place sont celles que le bureau
/// lui donne, pas un choix de la personne : rien n'en est gardé (`garder_la_fenetre`, main.rs).
static OUVERTE: AtomicBool = AtomicBool::new(false);

pub fn ouverte() -> bool {
    OUVERTE.load(Ordering::SeqCst)
}

/// La taille et la place que la fenêtre de Pécule a en s'ouvrant : seules d'autres seront gardées. Sous Linux, elles
/// ne se lisent pas à sa création : c'est le bureau qui pose la fenêtre, un instant plus tard, et il la retaille à
/// sa façon — relevé le 08/12/2026 sous openbox, écran de 1 440 × 900 : demandée à 1 440 points de large, elle
/// était montrée à 1 438 × 860, et ce changement, pris pour un geste, était gardé pour la prochaine ouverture sans
/// que personne ait touché à la fenêtre. Elles sont donc notées une fois la fenêtre montrée par le bureau
/// (`map-event`) et restée en place le temps qu'un geste met à finir (`apparence::REPOS`) ; à défaut d'annonce,
/// trois secondes après sa création.
fn ouverture(app: &AppHandle, fenetre: &WebviewWindow, tenue: &gtk::ApplicationWindow) {
    OUVERTE.store(false, Ordering::SeqCst);
    let noter = {
        let (app, fenetre) = (app.clone(), fenetre.clone());
        move || {
            if ouverte() {
                return;
            }
            let coque = app.state::<crate::Coque>();
            let (taille, place) = (crate::taille_de(&fenetre), crate::coin_de(&fenetre));
            *coque.taille.lock().unwrap() = taille;
            *coque.place.lock().unwrap() = place;
            OUVERTE.store(true, Ordering::SeqCst);
            coque.noter(json!({ "ouverte": { "taille": taille.map(|(l, h)| json!([l, h])), "place": place.map(|(x, y)| json!([x, y])) } }));
        }
    };
    let a_la_pose = noter.clone();
    tenue.connect_map_event(move |_, _| {
        glib::timeout_add_local_once(apparence::REPOS, a_la_pose.clone());
        glib::Propagation::Proceed
    });
    // Une fenêtre ouverte sans être montrée — lancée avec la session, quand Pécule reste ouvert fenêtre fermée
    // (`zone::discrete`) — n'a rien à noter tant que le bureau ne l'a pas posée : c'est en venant à l'écran qu'elle
    // l'annoncera.
    let attendue = tenue.clone();
    glib::timeout_add_local_once(Duration::from_secs(3), move || {
        if attendue.is_visible() {
            noter();
        }
    });
}

/// La taille d'une fenêtre, en points, telle que GTK la tient : celle qu'on lui redonne pour la rouvrir de même. La
/// bibliothèque de la fenêtre, elle, lit la taille de ce que la fenêtre couvre à l'écran : sous Wayland, où la
/// fenêtre dessine elle-même sa barre de titre et son ombre, elle les compte — 1 332 × 949 lus pour une fenêtre
/// demandée à 1 280 points de large (relevé le 09/12/2026 sous mutter) —, et cette taille, gardée puis redonnée à
/// l'ouverture, ferait grandir la fenêtre d'autant à chaque fois. GTK retire de ce qu'il rend ce qu'il ajoute à ce
/// qu'on lui demande : les deux se répondent, sous Wayland comme sous X11. Demandée au fil de la fenêtre, d'où
/// qu'on soit.
pub fn taille_de(fenetre: &WebviewWindow) -> Option<(f64, f64)> {
    let (largeur, hauteur) = demander(fenetre, |tenue| tenue.size())?;
    Some((f64::from(largeur), f64::from(hauteur)))
}

/// Pour la recette : la fenêtre est-elle celle que le bureau tient pour active (`active`). Sous Wayland, c'est à
/// cela seul que se lit une fenêtre réduite, puis revenue — et pas à ce que la bibliothèque dit du clavier
/// (`is_focused`), qui ne suit que les entrées et sorties d'un clavier : sans clavier branché, il ne bouge pas.
pub fn est_active(fenetre: &WebviewWindow) -> Option<bool> {
    demander(fenetre, active)
}

/// La dernière fenêtre de l'appli que le bureau a mise devant — son nom. C'est à elle que vaut un geste de la barre
/// de menus (« Fermer la fenêtre », recharger, le plein écran), et cela se retient au fil de l'eau : à l'instant du
/// geste, il n'y a personne à qui le demander. Ce que la bibliothèque dit du clavier (`is_focused`, qui est
/// `is_active` de GTK) ne suit que les entrées et sorties d'un clavier — le menu qu'on déroule le prend à sa
/// fenêtre, et sous Wayland, sans clavier, il ne bouge pas. Et l'état de fenêtre active (`active`) n'est juste que
/// là où le bureau le dit : sous X11, un gestionnaire de fenêtres qui ne l'annonce pas laisse GDK le tenir pour
/// vrai de toutes — la fenêtre de Pécule et celle d'un document l'étaient ensemble, et « Fermer la fenêtre »,
/// devant le document, fermait l'une ou l'autre au hasard : une fois sur deux, c'est Pécule qui quittait (relevé
/// le 10/12/2026 sous openbox, cinq passages sur cinq).
static DEVANT: Mutex<Option<String>> = Mutex::new(None);

/// Retient la fenêtre chaque fois que le bureau la met devant (`DEVANT`) : sous Wayland, quand il la dit active ;
/// sous X11, quand le clavier lui arrive — le menu qu'on y déroule le lui prend, mais ne le donne à aucune autre
/// fenêtre de l'appli. Une fenêtre déjà devant quand on se met à la suivre est retenue aussitôt.
fn suivre_le_devant(label: &str, tenue: &gtk::ApplicationWindow) {
    let retenir = {
        let label = label.to_string();
        move || *DEVANT.lock().unwrap() = Some(label.clone())
    };
    if sous_wayland() {
        if active(tenue) {
            retenir();
        }
        tenue.connect_window_state_event(move |_, etat| {
            let active = gdk::WindowState::FOCUSED;
            if etat.changed_mask().contains(active) && etat.new_window_state().contains(active) {
                retenir();
            }
            glib::Propagation::Proceed
        });
    } else {
        if tenue.is_active() {
            retenir();
        }
        tenue.connect_focus_in_event(move |_, _| {
            retenir();
            glib::Propagation::Proceed
        });
    }
}

/// Le nom de la dernière fenêtre de l'appli que le bureau a mise devant (`DEVANT`) — elle peut s'être fermée
/// depuis : c'est à l'appelant de le voir (`menus::derniere_devant`).
pub fn devant() -> Option<String> {
    DEVANT.lock().unwrap().clone()
}

/// Ce que GTK sait d'une fenêtre, demandé sur son fil — GTK ne se lit que là — et attendu ici.
fn demander<T: Send + 'static>(fenetre: &WebviewWindow, quoi: impl FnOnce(&gtk::ApplicationWindow) -> T + Send + 'static) -> Option<T> {
    let (envoi, reception) = std::sync::mpsc::channel();
    let pour_fil = fenetre.clone();
    let lance = fenetre.run_on_main_thread(move || {
        let _ = envoi.send(pour_fil.gtk_window().ok().map(|tenue| quoi(&tenue)));
    });
    lance.ok()?;
    reception.recv_timeout(Duration::from_secs(5)).ok().flatten()
}

/// Le pas auquel on guette la fenêtre qui vient de se présenter (`rappeler`), le temps laissé au bureau pour la
/// rendre active (`apparence::REPONSE_DU_BUREAU`).
const GUET: Duration = Duration::from_millis(100);

/// La fenêtre de Pécule rappelée devant — par un second lancement, par un geste venu d'ailleurs que d'elle
/// (`ramener`, main.rs). Sur le fil de la fenêtre.
///
/// Elle se présente, avec le jeton d'activation du lancement s'il en portait un. GTK le remet au bureau à sa
/// façon : sous Wayland, la demande d'activation de la fenêtre avec ce jeton, que le compositeur honore s'il le
/// reconnaît — passer devant, revenir de là où elle est réduite — ; sous X11, l'instant du geste que le jeton porte
/// devient celui de la fenêtre, et un bureau qui retient les fenêtres venues d'elles-mêmes laisse passer celle-ci.
///
/// Sous Wayland, cela ne suffit pas toujours : sans jeton — lancée d'un terminal —, ou avec un jeton que le bureau
/// ne reconnaît plus, la fenêtre réduite le reste. Rien de ce qu'une appli peut demander ne l'en sort (relevé le
/// 09/12/2026 sous mutter 43, fenêtre GTK nue : ni `present`, ni `deiconify`, ni un jeton inventé), et tant
/// qu'elle l'est le compositeur ne la dessine plus : une taille qu'on lui donne n'est pas prise. La personne vient
/// pourtant de la demander. Si le bureau ne l'a toujours pas rendue active une demi-seconde plus tard, elle est
/// donc cachée puis montrée de nouveau : le bureau la pose comme une fenêtre qui s'ouvre — à l'écran, devant, à la
/// taille qu'elle avait, agrandie ou en plein écran si elle l'était. C'est lui qui choisit où, comme toujours sous
/// Wayland. La fenêtre active se lit dans ce que le compositeur dit d'elle (`active`) : c'est le seul état qu'il
/// annonce — il ne dit pas une fenêtre réduite.
///
/// Ce repli ne vaut que pour la fenêtre qu'on vient de rappeler, tant qu'elle n'est pas revenue et qu'on ne l'a pas
/// fermée (`apparence::rappel`) : déjà active, elle n'arme rien ; le guet cesse dès que le bureau l'a rendue
/// active, et dès qu'elle n'est plus montrée. Une seule attente d'une demi-seconde agissait sur ce que la fenêtre
/// était devenue entre-temps — rappelée alors qu'elle était devant, puis réduite aussitôt, elle était remontrée
/// contre le geste qu'on venait de faire (relevé le 09/12/2026 : l'essai enchaîne plus vite qu'une main) ; et
/// rappelée alors qu'elle était cachée, puis fermée avant que le bureau l'ait rendue active, elle revenait de même
/// (relevé le 10/12/2026 sur une machine de GitHub, une fois sur des dizaines de passages).
///
/// Quand le guet s'arme (relevé le 10/12/2026, GTK 3.24.38 et 3.24.41, mutter 43 et 46) : GDK tient pour active
/// une fenêtre qu'il vient de montrer, jusqu'à ce que le compositeur dise le contraire, et une fenêtre cachée garde
/// l'état qu'elle avait. Une fenêtre cachée que ce rappel montre lui-même n'arme donc rien. Mais `ramener_par`
/// demande d'abord à la bibliothèque de la montrer, et l'ordre des deux sur le fil de la fenêtre n'est pas fixe :
/// montrée la première, et dite « pas active » par le compositeur avant que ce rappel ne passe, elle est guettée
/// comme une fenêtre réduite — c'est là qu'une fermeture venue dans la demi-seconde était défaite.
pub fn rappeler(app: &AppHandle, fenetre: &WebviewWindow, jeton: Option<&str>) {
    let Ok(tenue) = fenetre.gtk_window() else { return };
    if let Some(jeton) = jeton {
        tenue.set_startup_id(jeton);
    }
    tenue.present();
    if !sous_wayland() || active(&tenue) {
        return;
    }
    let (app, depuis) = (app.clone(), std::time::Instant::now());
    glib::timeout_add_local(GUET, move || {
        let ecoule = u64::try_from(depuis.elapsed().as_millis()).unwrap_or(u64::MAX);
        match apparence::rappel(active(&tenue), tenue.is_visible(), ecoule) {
            apparence::Rappel::Attendre => return glib::ControlFlow::Continue,
            apparence::Rappel::Revenue => {}
            apparence::Rappel::Fermee => app.state::<crate::Coque>().noter(json!({ "rappel": "fermee-depuis" })),
            apparence::Rappel::Remontrer => {
                tenue.hide();
                tenue.show();
                app.state::<crate::Coque>().noter(json!({ "rappel": "remontree" }));
            }
        }
        glib::ControlFlow::Break
    });
}

/// La fenêtre est celle que le bureau tient pour active — celle qui reçoit le clavier.
fn active(tenue: &gtk::ApplicationWindow) -> bool {
    tenue.window().is_some_and(|dessous| dessous.state().contains(gdk::WindowState::FOCUSED))
}

/// « Ctrl » et la molette, dans la fenêtre de Pécule : la taille de l'affichage monte ou descend d'un palier par
/// cran, comme dans toute appli (`apparence::molette`). La coque lit la molette à la vue de WebKitGTK, avant elle,
/// comme elle lit les touches à la fenêtre : la page, à qui Windows laisse ce soin, n'y pourrait rien de juste —
/// WebKitGTK lui compte un cran en points qui ne suivent pas la taille de l'affichage (88 à 75 % comme à 200 %,
/// relevé le 08/12/2026 dans WebKitGTK 2.50.6, là où WebView2 en compte 100 qui rapetissent quand l'affichage
/// grandit) et dont rien ne dit qu'ils valent d'un système à l'autre, et il fait défiler la page sans attendre sa
/// réponse. GDK, lui, compte en crans : un cran franc d'une souris, ou les pas qu'annoncent un pavé tactile et
/// toute souris sous Wayland, où un cran vaut 1. « Ctrl » seul : avec une autre touche tenue, la molette est à la
/// page ; de côté, elle n'est à personne. Le geste pris ne va pas plus loin : la page ne défile pas.
fn molette(app: &AppHandle, fenetre: &WebviewWindow) {
    let Some(page) = page_de(fenetre) else { return };
    let (app, etat, depart) = (app.clone(), Cell::new(apparence::Molette::default()), std::time::Instant::now());
    page.connect_scroll_event(move |_, tour| {
        if tour.state() & gtk::accelerator_get_default_mod_mask() != gdk::ModifierType::CONTROL_MASK {
            return glib::Propagation::Proceed;
        }
        let pas = match tour.direction() {
            gdk::ScrollDirection::Up => -1.0,
            gdk::ScrollDirection::Down => 1.0,
            gdk::ScrollDirection::Smooth => tour.delta().1,
            _ => 0.0,
        };
        let (suite, palier) = apparence::molette(etat.get(), pas, u64::try_from(depart.elapsed().as_millis()).unwrap_or(u64::MAX));
        etat.set(suite);
        if let Some(plus_grand) = palier {
            let coque = app.state::<crate::Coque>();
            let zoom = *coque.zoom.lock().unwrap();
            coque.noter(json!({ "molette": if plus_grand { "plus" } else { "moins" } }));
            crate::regler_zoom(&app, apparence::palier_voisin(zoom, plus_grand));
        }
        glib::Propagation::Stop
    });
}

/// Deux doigts qui s'écartent sur un pavé tactile : laissée faire, la vue de WebKitGTK grossit la page d'elle-même,
/// d'une à trois fois — hors des paliers de Pécule, sans que rien n'en soit gardé ni que la page ait son mot à dire
/// (relevé le 09/12/2026 dans WebKitGTK 2.50.6, sous X11 comme sous Wayland : un pincement de 1,6 sur l'accueil
/// ramenait la page de 1 917 à 1 198 points de large). Aucune fenêtre de la coque ne zoome d'elle-même : sur Mac
/// la vue n'en a pas le réglage, sous Windows la bibliothèque le coupe. Ici le pincement est retenu avant la vue,
/// qui le lit dans le traitement d'origine de ses évènements, joué après ce qu'on lui branche. Rien d'autre n'est
/// retenu : défiler à deux doigts est une molette, et « Ctrl » avec elle suit les paliers (`molette`).
fn sans_pincement(fenetre: &WebviewWindow) {
    let Some(page) = page_de(fenetre) else { return };
    page.connect_event(|_, geste| if geste.event_type() == gdk::EventType::TouchpadPinch { glib::Propagation::Stop } else { glib::Propagation::Proceed });
}

/// Pour la recette — { "barre": true } : la barre de menus de la fenêtre, telle que GTK la tient. Ses menus, leurs
/// éléments, ceux qui sont grisés, la lettre d'accès de chaque texte, et le raccourci que chacun affiche : `touche`
/// l'écrit comme la coque l'écrit sous Windows, dans la langue de la recette ; `affiche` est ce que GTK en montre.
pub fn barre(app: &AppHandle) -> Value {
    let Some(barre) = app.get_webview_window(crate::PRINCIPALE).as_ref().and_then(barre_de) else { return json!({ "erreur": "la fenêtre n'a pas de barre de menus" }) };
    let coque = app.state::<crate::Coque>();
    let (ctrl, maj) = (coque.texte("keyCtrl"), coque.texte("keyShift"));
    // Le libellé porte sa lettre d'accès à la façon de GTK (« _Budget ») : rendu à celle des menus de la coque.
    let lu = |element: &gtk::MenuItem| menus::lettre_de(&menus::de_gtk(&libelle_de(element).map(|libelle| libelle.label().to_string()).unwrap_or_default()));
    let menus: Vec<Value> = elements_de(barre.upcast_ref())
        .iter()
        .map(|entree| {
            let (titre, lettre) = lu(entree);
            let sous = entree.submenu();
            let elements: Vec<Value> = sous
                .as_ref()
                .map(elements_de)
                .unwrap_or_default()
                .iter()
                .map(|element| {
                    let (titre, lettre) = lu(element);
                    let tenu = libelle_de(element).map(|libelle| libelle.accel()).filter(|(signe, _)| *signe != 0);
                    let touche = tenu.and_then(|(signe, etat)| touche_tenue(signe, etat)).map(|touche| menus::ecrit_touche(touche, &ctrl, &maj)).unwrap_or_default();
                    let affiche = tenu.and_then(|(signe, etat)| gtk::accelerator_get_label(signe, etat)).map(|ecrit| ecrit.to_string()).unwrap_or_default();
                    json!({ "titre": titre, "lettre": lettre.map(String::from), "actif": element.is_sensitive(), "touche": touche, "affiche": affiche, "filet": element.is::<gtk::SeparatorMenuItem>() })
                })
                .collect();
            json!({ "titre": titre, "lettre": lettre.map(String::from), "ouvert": sous.is_some_and(|sous| sous.is_visible()), "elements": elements })
        })
        .collect();
    json!({ "menus": menus })
}

/// Pour la recette — { "clavier": true } : où en est le clavier. La fenêtre de Pécule est-elle celle que le bureau
/// tient pour active, sa page a-t-elle le clavier, un menu — de la barre, ou du clic droit — est-il ouvert ; et le
/// clavier de la machine, tel que la coque le lit pour ses raccourcis (`menus::Clavier`).
pub fn clavier(app: &AppHandle) -> Value {
    let Some(fenetre) = app.get_webview_window(crate::PRINCIPALE) else { return json!({ "erreur": "aucune fenêtre n'est ouverte" }) };
    let Ok(tenue) = fenetre.gtk_window() else { return json!({ "erreur": "la fenêtre n'est pas à l'écran" }) };
    let menu = barre_de(&fenetre).is_some_and(|barre| elements_de(barre.upcast_ref()).iter().any(|entree| entree.submenu().is_some_and(|sous| sous.is_visible())))
        || menus_de_la_page(&fenetre).iter().any(|menu| menu.is_visible());
    // Ce qui a le clavier dans la fenêtre : la page, quand c'est la vue de WebKitGTK.
    let page = tenue.focused_widget().is_some_and(|ici| ici.type_().name().starts_with("WebKit"));
    let lu = gdk::Display::default().and_then(|ecran| gdk::Keymap::for_display(&ecran)).map(|clavier| clavier_de_la_personne(&clavier, 0));
    json!({ "devant": tenue.is_active(), "page": page && !menu, "menu": menu, "moins": lu.and_then(|lu| lu.moins).map(|(code, maj)| json!([code, maj])), "chiffres_avec_maj": lu.map(|lu| lu.chiffres_avec_maj) })
}

/// Un thème de GTK 3 de ce nom est-il posé sur l'ordinateur ? Là où GTK les cherche : dans le compte, puis dans les
/// dossiers du système. « Adwaita » et « HighContrast » sont dans GTK lui-même.
fn theme_pose(nom: &str) -> bool {
    if ["Adwaita", "HighContrast"].contains(&nom) {
        return true;
    }
    let mut dossiers = vec![glib::user_data_dir().join("themes"), glib::home_dir().join(".themes")];
    dossiers.extend(glib::system_data_dirs().into_iter().map(|dossier| dossier.join("themes")));
    dossiers.iter().any(|dossier| dossier.join(nom).join("gtk-3.0").join("gtk.css").is_file())
}

/// Le thème de GTK qui va avec l'allure de la fenêtre. Le sombre que l'appli préfère — ce que règle la bibliothèque
/// de la fenêtre — ne dit pas tout : plus d'un bureau annonce son sombre par le nom du thème (« Adwaita-dark »,
/// « Yaru-dark » : c'est ainsi que GNOME y passe les applis de GTK 3), et un thème sombre par son nom le reste quoi
/// que l'appli préfère — relevé le 09/12/2026 : Pécule en clair y gardait sa barre de menus sombre, au-dessus d'un
/// écran clair. Une fenêtre claire prend donc, pour l'appli seule, le jumeau clair du thème de la session, s'il est
/// posé (`apparence::theme_clair`) ; toute autre allure rend le thème de la session. Le nom de la session se relit
/// à chaque fois, une fois retiré celui que la coque avait posé : le bureau a pu en changer. Sur le fil de la fenêtre.
pub fn theme_de_gtk(claire: bool) {
    let Some(reglages) = gtk::Settings::default() else { return };
    reglages.reset_property("gtk-theme-name");
    if !claire {
        return;
    }
    let clair = reglages.gtk_theme_name().and_then(|nom| apparence::theme_clair(&nom)).filter(|nom| theme_pose(nom));
    if let Some(nom) = clair {
        reglages.set_gtk_theme_name(Some(&nom));
    }
}

/// Pour la recette — { "allure": true } : ce que GTK tient pour l'appli. Le sombre qu'elle préfère ou non — c'est
/// lui que la barre de menus, les fenêtres de question et la vue de WebKitGTK prennent, et que la vue annonce à sa
/// page —, et le nom de son thème.
pub fn allure(_: &AppHandle) -> Value {
    let Some(reglages) = gtk::Settings::default() else { return json!({ "erreur": "GTK n'a pas de réglages" }) };
    json!({ "sombre": reglages.is_gtk_application_prefer_dark_theme(), "theme": reglages.gtk_theme_name().map(|nom| nom.to_string()) })
}

thread_local! {
    /// Les icônes de la fenêtre : celles qu'elle portait avant le premier logo choisi — l'icône de l'appli —, et le
    /// logo que la coque lui a donné (ses points à chaque taille, la plus grande d'abord). Sur le fil de la fenêtre.
    static ICONES: std::cell::RefCell<(Option<Vec<gtk::gdk_pixbuf::Pixbuf>>, Option<Vec<(Vec<u8>, usize)>>)> = const { std::cell::RefCell::new((None, None)) };
}

/// L'icône de la fenêtre de Pécule : le logo choisi à l'écran, à chaque taille (ses points, rouge, vert, bleu et
/// opacité, et son côté) — ou, sans image, l'icône de l'appli, que la fenêtre portait. C'est ce que GTK remet au
/// bureau, qui la montre où il montre l'icône d'une fenêtre : la barre des tâches, le sélecteur de fenêtres. Sous
/// Wayland, GTK 3 n'a rien pour la dire : le bureau y montre l'icône de l'appli installée. Sur le fil de la fenêtre.
pub fn icone(app: &AppHandle, image: Option<Vec<(Vec<u8>, usize)>>) {
    let Some(tenue) = app.get_webview_window(crate::PRINCIPALE).and_then(|fenetre| fenetre.gtk_window().ok()) else { return };
    ICONES.with(|icones| {
        let mut icones = icones.borrow_mut();
        match image {
            Some(tailles) => {
                let liste: Vec<gtk::gdk_pixbuf::Pixbuf> = tailles
                    .iter()
                    .filter(|(points, cote)| points.len() == cote * cote * 4)
                    .map(|(points, cote)| gtk::gdk_pixbuf::Pixbuf::from_bytes(&glib::Bytes::from(points.as_slice()), gtk::gdk_pixbuf::Colorspace::Rgb, true, 8, *cote as i32, *cote as i32, (*cote * 4) as i32))
                    .collect();
                if liste.is_empty() {
                    return;
                }
                if icones.0.is_none() {
                    icones.0 = Some(tenue.icon_list());
                }
                tenue.set_icon_list(&liste);
                icones.1 = Some(tailles);
            }
            None => {
                if let Some(origine) = &icones.0 {
                    tenue.set_icon_list(origine);
                }
                icones.1 = None;
            }
        }
    });
}

/// Le logo que la coque a donné à la fenêtre, à ce côté — à défaut, à sa plus grande taille : ses points et son
/// côté. Rien tant que la fenêtre porte l'icône de l'appli. Sur le fil de la fenêtre.
pub fn logo_a(cote: usize) -> Option<(Vec<u8>, usize)> {
    ICONES.with(|icones| icones.borrow().1.as_ref().and_then(|tailles| tailles.iter().find(|(_, taille)| *taille == cote).or(tailles.first()).cloned()))
}

/// Pour la recette : l'icône que la fenêtre porte, relue dans GTK — sa plus grande image, en PNG —, si c'est bien
/// le logo que la coque lui a donné, à toutes ses tailles. Sur le fil de la fenêtre.
pub fn icone_posee(app: &AppHandle) -> Result<Vec<u8>, String> {
    let tenue = app.get_webview_window(crate::PRINCIPALE).and_then(|fenetre| fenetre.gtk_window().ok()).ok_or("pas de fenêtre")?;
    let donnees = ICONES.with(|icones| icones.borrow().1.clone()).ok_or("la fenêtre porte l'icône de l'appli")?;
    let portees = tenue.icon_list();
    let memes = portees.len() == donnees.len()
        && portees.iter().zip(&donnees).all(|(portee, (points, cote))| {
            portee.width() as usize == *cote && portee.height() as usize == *cote && portee.has_alpha() && portee.rowstride() as usize == cote * 4 && portee.read_pixel_bytes().as_ref() == points.as_slice()
        });
    if !memes {
        return Err("la fenêtre ne porte pas l'icône que l'appli lui a donnée".into());
    }
    let (points, cote) = donnees.first().ok_or("aucune image")?;
    apparence::en_png(points, *cote)
}

/// Les menus que WebKitGTK tient pour sa page — celui du clic droit, qu'il attache à sa vue.
fn menus_de_la_page(fenetre: &WebviewWindow) -> Vec<gtk::Widget> {
    page_de(fenetre).map(|page| gtk::Menu::for_attach_widget(&page)).unwrap_or_default()
}

/// Pour la recette — { "menu-ferme": true } : referme un menu resté ouvert, de la barre ou du clic droit.
pub fn fermer_le_menu(app: &AppHandle) -> Value {
    let Some(fenetre) = app.get_webview_window(crate::PRINCIPALE) else { return json!({ "erreur": "aucune fenêtre n'est ouverte" }) };
    let Some(barre) = barre_de(&fenetre) else { return json!({ "erreur": "la fenêtre n'a pas de barre de menus" }) };
    barre.cancel();
    for menu in menus_de_la_page(&fenetre).into_iter().filter_map(|menu| menu.downcast::<gtk::Menu>().ok()) {
        menu.popdown();
    }
    json!({ "ok": true })
}

/// Pour la recette — { "frappe": ["Aller", "Budget"] } frappe le raccourci de cet élément, { "frappe": "Alt+L" }
/// cette touche-là, dans la fenêtre nommée : une touche fabriquée, remise à GTK comme l'écran lui remet les siennes
/// (`gtk_main_do_event`). Elle suit donc le chemin d'une vraie touche — la fenêtre, où la coque la lit ; les menus
/// de GTK ; ce qui a le clavier, la page —, sans passer par le clavier de la machine : rien n'est pris à quelqu'un
/// qui travaille à autre chose. La touche est celle qui écrit ce signe sur le clavier de la machine, et porte ce
/// qu'elle y écrit : celle d'un chiffre est frappée sans « Maj », même là où le chiffre en demande.
pub fn frapper(app: &AppHandle, quoi: &Value, label: &str) -> Value {
    let ecrit = match (quoi.as_str(), quoi[0].as_str(), quoi[1].as_str()) {
        (Some(ecrit), _, _) => ecrit.to_string(),
        // Le raccourci de l'élément qui porte ce titre, à sa place dans la description de la barre.
        (None, Some(menu), Some(element)) => {
            let lue = barre(app);
            let place = lue["menus"].as_array().and_then(|menus| {
                let rang = menus.iter().position(|m| m["titre"] == menu)?;
                Some((rang, menus[rang]["elements"].as_array()?.iter().position(|e| e["titre"] == element)?))
            });
            let Some((rang, place)) = place else { return json!({ "erreur": "cet élément n'est pas dans la barre de menus" }) };
            match menus::barre_de_fenetre(&menus::ecrans()).get(rang).and_then(|(_, pieces)| pieces.get(place)) {
                Some(Piece::Element(_, _, Some(raccourci))) => raccourci.clone(),
                _ => return json!({ "erreur": "cet élément n'a pas de raccourci" }),
            }
        }
        _ => return json!({ "erreur": "frappe illisible" }),
    };
    let Some(touche) = menus::touche(&ecrit) else { return json!({ "erreur": "ce raccourci ne se lit pas", "touche": ecrit }) };
    let Some(cible) = app.get_webview_window(label).and_then(|fenetre| fenetre.gtk_window().ok()).and_then(|fenetre| fenetre.window()) else {
        return json!({ "erreur": format!("pas de fenêtre « {label} » à l'écran") });
    };
    let Some(ecran) = gdk::Display::default() else { return json!({ "erreur": "pas d'écran" }) };
    let Some(clavier) = gdk::Keymap::for_display(&ecran) else { return json!({ "erreur": "pas de clavier à lire" }) };
    let Some(cle) = menus::signe_gdk(touche.code).and_then(|signe| touche_qui_ecrit(&clavier, signe, 0)) else {
        return json!({ "erreur": "aucune touche de ce clavier n'écrit ce raccourci", "touche": ecrit });
    };
    let mut etat = tenues(touche);
    // Un signe que la touche n'écrit qu'avec « Maj » se frappe avec elle, comme une personne le ferait — sauf un
    // chiffre : c'est sa touche qui compte.
    if cle.level() == 1 && !(0x30..=0x39).contains(&touche.code) {
        etat |= gdk::ModifierType::SHIFT_MASK;
    }
    let signe = clavier.translate_keyboard_state(cle.keycode(), etat, cle.group()).map_or(0, |(signe, ..)| signe);
    let au_clavier = ecran.default_seat().and_then(|siege| siege.keyboard());
    for genre in [gdk::EventType::KeyPress, gdk::EventType::KeyRelease] {
        let mut frappe = gdk::Event::new(genre);
        // L'évènement vient d'être créé pour une touche : c'est bien un « GdkEventKey », et il garde sa fenêtre.
        unsafe {
            let evenement: *mut gdk::ffi::GdkEvent = frappe.to_glib_none_mut().0;
            let brut = evenement as *mut gdk::ffi::GdkEventKey;
            (*brut).window = cible.to_glib_full();
            (*brut).send_event = 1;
            (*brut).time = gdk::ffi::GDK_CURRENT_TIME as u32;
            (*brut).state = etat.into_glib();
            (*brut).keyval = signe;
            (*brut).hardware_keycode = cle.keycode() as u16;
            (*brut).group = cle.group() as u8;
        }
        frappe.set_device(au_clavier.as_ref());
        gtk::main_do_event(&mut frappe);
    }
    let coque = app.state::<crate::Coque>();
    json!({ "ok": true, "touche": menus::ecrit_touche(touche, &coque.texte("keyCtrl"), &coque.texte("keyShift")), "chemin": "celui que GTK donne à une touche de la fenêtre", "code": cle.keycode(), "signe": signe, "fenetre": label })
}

/// Pour la recette — { "molette": 1, "ctrl": true, "sur": [0.5, 0.5] } : la molette tournée d'autant de crans sur
/// la page de la fenêtre nommée (vers le haut : positif), « Ctrl » tenu ou non. Un évènement fabriqué, remis à GTK
/// comme l'écran lui remet les siens : il arrive à la vue de WebKitGTK, qui en fait pour la page ce qu'elle ferait
/// de la molette d'une souris — sans passer par la souris de la machine. `douce` : le pas d'un appareil qui annonce
/// ses pas au lieu de crans francs (un pavé tactile, toute souris sous Wayland), où un cran de souris vaut 1.
pub fn tourner(app: &AppHandle, crans: i64, ctrl: bool, sur: (f64, f64), douce: Option<f64>, label: &str) -> Value {
    let Some(page) = app.get_webview_window(label).as_ref().and_then(page_de) else { return json!({ "erreur": format!("pas de page dans la fenêtre « {label} »") }) };
    let Some(cible) = page.window() else { return json!({ "erreur": "la page n'est pas à l'écran" }) };
    let (x, y) = (f64::from(page.allocated_width()) * sur.0, f64::from(page.allocated_height()) * sur.1);
    let (_, gauche, haut) = cible.origin();
    let souris = gdk::Display::default().and_then(|ecran| ecran.default_seat()).and_then(|siege| siege.pointer());
    let tenues = if ctrl { gdk::ModifierType::CONTROL_MASK } else { gdk::ModifierType::empty() };
    for _ in 0..crans.unsigned_abs() {
        let mut tour = gdk::Event::new(gdk::EventType::Scroll);
        // L'évènement vient d'être créé pour la molette : c'est bien un « GdkEventScroll », et il garde sa fenêtre.
        unsafe {
            let evenement: *mut gdk::ffi::GdkEvent = tour.to_glib_none_mut().0;
            let brut = evenement as *mut gdk::ffi::GdkEventScroll;
            (*brut).window = cible.to_glib_full();
            (*brut).send_event = 1;
            (*brut).time = gdk::ffi::GDK_CURRENT_TIME as u32;
            (*brut).x = x;
            (*brut).y = y;
            (*brut).x_root = f64::from(gauche) + x;
            (*brut).y_root = f64::from(haut) + y;
            (*brut).state = tenues.into_glib();
            (*brut).direction = match douce {
                Some(_) => gdk::ffi::GDK_SCROLL_SMOOTH,
                None if crans > 0 => gdk::ffi::GDK_SCROLL_UP,
                None => gdk::ffi::GDK_SCROLL_DOWN,
            };
            (*brut).delta_x = 0.0;
            (*brut).delta_y = douce.map_or(0.0, |pas| if crans > 0 { -pas } else { pas });
        }
        tour.set_device(souris.as_ref());
        gtk::main_do_event(&mut tour);
    }
    json!({ "ok": true, "crans": crans, "ctrl": ctrl, "douce": douce, "chemin": "celui que GTK donne à la molette d'une souris", "fenetre": label })
}

/// Pour la recette — { "souris": "droit" | "gauche" | "precedent" | "suivant", "sur": [0.5, 0.5] } : un clic sur la
/// page de la fenêtre nommée, au point donné (en parts de la page) — « precedent » et « suivant » sont les boutons
/// du pouce d'une souris qui en a (les boutons 8 et 9 de GDK, sous X11 comme sous Wayland). Un bouton pressé puis
/// relâché, fabriqués et remis à GTK comme l'écran lui remet les siens : la vue de WebKitGTK en fait ce qu'elle
/// ferait du clic d'une souris, sans passer par celle de la machine.
pub fn cliquer(app: &AppHandle, bouton: &str, sur: (f64, f64), label: &str) -> Value {
    let numero: u32 = match bouton {
        "gauche" => 1,
        "droit" => 3,
        "precedent" => 8,
        "suivant" => 9,
        _ => return json!({ "erreur": "ce bouton de la souris n'est pas connu" }),
    };
    let Some(page) = app.get_webview_window(label).as_ref().and_then(page_de) else { return json!({ "erreur": format!("pas de page dans la fenêtre « {label} »") }) };
    let Some(cible) = page.window() else { return json!({ "erreur": "la page n'est pas à l'écran" }) };
    let (x, y) = (f64::from(page.allocated_width()) * sur.0, f64::from(page.allocated_height()) * sur.1);
    let (_, gauche, haut) = cible.origin();
    let souris = gdk::Display::default().and_then(|ecran| ecran.default_seat()).and_then(|siege| siege.pointer());
    for genre in [gdk::EventType::ButtonPress, gdk::EventType::ButtonRelease] {
        let mut clic = gdk::Event::new(genre);
        // L'évènement vient d'être créé pour un bouton : c'est bien un « GdkEventButton », et il garde sa fenêtre.
        unsafe {
            let evenement: *mut gdk::ffi::GdkEvent = clic.to_glib_none_mut().0;
            let brut = evenement as *mut gdk::ffi::GdkEventButton;
            (*brut).window = cible.to_glib_full();
            (*brut).send_event = 1;
            (*brut).time = gdk::ffi::GDK_CURRENT_TIME as u32;
            (*brut).x = x;
            (*brut).y = y;
            (*brut).x_root = f64::from(gauche) + x;
            (*brut).y_root = f64::from(haut) + y;
            (*brut).state = 0;
            (*brut).button = numero;
        }
        clic.set_device(souris.as_ref());
        gtk::main_do_event(&mut clic);
    }
    json!({ "ok": true, "bouton": bouton, "chemin": "celui que GTK donne au clic d'une souris", "fenetre": label })
}

/// Pour la recette — { "pincement": 1.6, "sur": [0.5, 0.5] } : deux doigts qui s'écartent sur un pavé tactile (ou se
/// resserrent, sous 1), au-dessus de la page de la fenêtre nommée, jusqu'à ce rapport. Le geste entier — son début,
/// six pas, sa fin —, fabriqué et remis à GTK comme l'écran lui remet les siens, sans passer par le pavé de la
/// machine. Ses pas sont espacés, un par tour de minuterie, comme ceux d'une main : la vue de WebKitGTK applique un
/// grossissement au tour de boucle qui suit, et d'un geste remis d'un bloc elle ne retenait rien, ou seulement la
/// fin (relevé le 09/12/2026 sur une vue nue : le même geste, espacé, grossit la page à chaque fois). La réponse
/// part donc avant la fin du geste, qui dure deux dixièmes de seconde.
pub fn pincer(app: &AppHandle, jusqu_a: f64, sur: (f64, f64), label: &str) -> Value {
    let Some(page) = app.get_webview_window(label).as_ref().and_then(page_de) else { return json!({ "erreur": format!("pas de page dans la fenêtre « {label} »") }) };
    let Some(cible) = page.window() else { return json!({ "erreur": "la page n'est pas à l'écran" }) };
    let (x, y) = (f64::from(page.allocated_width()) * sur.0, f64::from(page.allocated_height()) * sur.1);
    let (_, gauche, haut) = cible.origin();
    let souris = gdk::Display::default().and_then(|ecran| ecran.default_seat()).and_then(|siege| siege.pointer());
    const PAS: i32 = 6;
    const ENTRE_DEUX: Duration = Duration::from_millis(25);
    let debut = (gdk::ffi::GDK_TOUCHPAD_GESTURE_PHASE_BEGIN, 1.0);
    let pas = (1..=PAS).map(|rang| (gdk::ffi::GDK_TOUCHPAD_GESTURE_PHASE_UPDATE, 1.0 + (jusqu_a - 1.0) * f64::from(rang) / f64::from(PAS)));
    let fin = (gdk::ffi::GDK_TOUCHPAD_GESTURE_PHASE_END, jusqu_a);
    let mut suite = std::iter::once(debut).chain(pas).chain(std::iter::once(fin)).collect::<Vec<_>>().into_iter();
    glib::timeout_add_local(ENTRE_DEUX, move || {
        let Some((phase, rapport)) = suite.next() else { return glib::ControlFlow::Break };
        let mut geste = gdk::Event::new(gdk::EventType::TouchpadPinch);
        // L'évènement vient d'être créé pour un pincement : c'est bien un « GdkEventTouchpadPinch », et il garde sa fenêtre.
        unsafe {
            let evenement: *mut gdk::ffi::GdkEvent = geste.to_glib_none_mut().0;
            let brut = evenement as *mut gdk::ffi::GdkEventTouchpadPinch;
            (*brut).window = cible.to_glib_full();
            (*brut).send_event = 1;
            (*brut).phase = phase as i8;
            (*brut).n_fingers = 2;
            (*brut).time = gdk::ffi::GDK_CURRENT_TIME as u32;
            (*brut).x = x;
            (*brut).y = y;
            (*brut).dx = 0.0;
            (*brut).dy = 0.0;
            (*brut).angle_delta = 0.0;
            (*brut).scale = rapport;
            (*brut).x_root = f64::from(gauche) + x;
            (*brut).y_root = f64::from(haut) + y;
            (*brut).state = 0;
        }
        geste.set_device(souris.as_ref());
        gtk::main_do_event(&mut geste);
        glib::ControlFlow::Continue
    });
    json!({ "ok": true, "rapport": jusqu_a, "pas": PAS, "chemin": "celui que GTK donne au pincement d'un pavé tactile", "fenetre": label })
}
