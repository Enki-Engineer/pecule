//! Ce que la coque fait à même GTK et WebKitGTK, sous Linux, là où la bibliothèque de la fenêtre ne va pas : les
//! touches lues avant la page, le raccourci affiché à côté d'un élément de la barre de menus, ce que la page dit à
//! la fenêtre sans geste de la personne, et, pour la recette, cette barre telle que GTK la tient et une touche
//! frappée par le chemin que GTK donne aux siennes.
//!
//! Comme sous Windows, la barre de menus est dans la fenêtre et le clavier est à la page : la barre ne porte aucun
//! raccourci de GTK — il passerait devant la page, jouerait une seconde fois ce qu'elle écoute déjà, et ne
//! reconnaîtrait un chiffre qu'à son signe, qu'un clavier français écrit avec « Maj ». La coque lit chaque touche à
//! la fenêtre, avant tout le monde, et joue l'élément par les règles de `menus` — les mêmes que sous Windows.
//! Tout ici se joue sur le fil de la fenêtre.

use std::cell::Cell;
use std::rc::Rc;
use std::time::Duration;

use gtk::gdk;
use gtk::glib;
use gtk::glib::translate::{IntoGlib, ToGlibPtr, ToGlibPtrMut};
use gtk::prelude::*;
use serde_json::{json, Value};
use tauri::{AppHandle, Manager, WebviewWindow};

use crate::menus::{self, Piece};

/// Une fenêtre vient d'être créée : ses touches sont lues avant sa page, sa barre de menus affiche ses raccourcis,
/// et ce que sa page demande sans geste arrive jusqu'à la coque.
pub fn fenetre_prete(app: &AppHandle, fenetre: &WebviewWindow) {
    sans_geste(fenetre);
    let (app, pour_fil) = (app.clone(), fenetre.clone());
    let _ = fenetre.run_on_main_thread(move || {
        let Ok(tenue) = pour_fil.gtk_window() else { return };
        touches(&app, pour_fil.label(), &tenue);
        afficher_les_raccourcis(&pour_fil, 50);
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

/// La barre de menus d'une fenêtre : la bibliothèque la pose en tête de la boîte qui porte la page.
fn barre_de(fenetre: &WebviewWindow) -> Option<gtk::MenuBar> {
    fenetre.default_vbox().ok()?.children().into_iter().find_map(|enfant| enfant.downcast::<gtk::MenuBar>().ok())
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
/// (clavier français). Les touches du pavé numérique ont leurs signes à elles, et n'en sont pas.
fn chiffre_de(clavier: &gdk::Keymap, touche: u32, groupe: i32) -> Option<u8> {
    let ecrits = clavier.entries_for_keycode(touche);
    [0, 1].into_iter().find_map(|niveau| ecrits.iter().find(|(cle, _)| cle.group() == groupe && cle.level() == niveau).map(|(_, signe)| *signe).filter(|signe| (0x30..=0x39).contains(signe)).map(|signe| (signe - 0x30) as u8))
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
/// tient pour active, sa page a-t-elle le clavier, un menu de la barre est-il ouvert ; et le clavier de la machine,
/// tel que la coque le lit pour ses raccourcis (`menus::Clavier`).
pub fn clavier(app: &AppHandle) -> Value {
    let Some(fenetre) = app.get_webview_window(crate::PRINCIPALE) else { return json!({ "erreur": "aucune fenêtre n'est ouverte" }) };
    let Ok(tenue) = fenetre.gtk_window() else { return json!({ "erreur": "la fenêtre n'est pas à l'écran" }) };
    let menu = barre_de(&fenetre).is_some_and(|barre| elements_de(barre.upcast_ref()).iter().any(|entree| entree.submenu().is_some_and(|sous| sous.is_visible())));
    // Ce qui a le clavier dans la fenêtre : la page, quand c'est la vue de WebKitGTK.
    let page = tenue.focused_widget().is_some_and(|ici| ici.type_().name().starts_with("WebKit"));
    let lu = gdk::Display::default().and_then(|ecran| gdk::Keymap::for_display(&ecran)).map(|clavier| clavier_de_la_personne(&clavier, 0));
    json!({ "devant": tenue.is_active(), "page": page && !menu, "menu": menu, "moins": lu.and_then(|lu| lu.moins).map(|(code, maj)| json!([code, maj])), "chiffres_avec_maj": lu.map(|lu| lu.chiffres_avec_maj) })
}

/// Pour la recette — { "menu-ferme": true } : referme un menu de la barre resté ouvert.
pub fn fermer_le_menu(app: &AppHandle) -> Value {
    let Some(barre) = app.get_webview_window(crate::PRINCIPALE).as_ref().and_then(barre_de) else { return json!({ "erreur": "la fenêtre n'a pas de barre de menus" }) };
    barre.cancel();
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
