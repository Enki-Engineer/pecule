//! Un dépôt du système joué sans la souris, pour la recette seulement : des fichiers glissés sur la fenêtre, comme
//! depuis le Finder. La vue web reçoit ce que macOS lui dirait d'un glisser — l'entrée, le survol, puis le dépôt ou
//! la sortie —, d'un faux glisser qui porte de vrais fichiers. Son presse-papiers est à lui : jamais celui du
//! glisser du système, que la personne peut avoir en main.
//!
//! Sous Linux, c'est un vrai glisser de GTK, parti d'une fenêtre que la coque crée pour lui et qui porte de vrais
//! fichiers : la vue de WebKitGTK reçoit ce que GTK lui dit d'un glisser venu du gestionnaire de fichiers. La souris
//! de la machine n'est pas déplacée — ses mouvements et son bouton relâché sont fabriqués et remis à GDK comme l'écran
//! lui remet les siens —, mais GTK la prend pour lui le temps du glisser, comme pour tout glisser, avec la sélection
//! du glisser de la session : il n'est joué que sur la machine d'un essai, qui le demande. Sous X11 seulement : sous
//! Wayland, un glisser ne commence que d'un vrai bouton pressé.

use std::path::PathBuf;

use serde_json::{json, Value};
use tauri::AppHandle;

/// Joue le glisser de ces fichiers au milieu de la fenêtre principale ; `lacher` : ils y sont déposés — sinon ils
/// en ressortent. Rend ce que la vue a répondu à chaque temps (l'opération qu'elle accepte, 0 : aucune).
#[cfg(target_os = "macos")]
pub fn jouer(app: &AppHandle, fichiers: Vec<PathBuf>, lacher: bool) -> Value {
    use std::sync::mpsc::channel;
    use std::time::Duration;

    let Some(fenetre) = crate::fenetre(app, crate::PRINCIPALE) else {
        return json!({ "erreur": "pas de fenêtre principale" });
    };
    // Chaque temps se joue sur le fil principal ; entre deux, la page a le temps de répondre, comme sous une souris.
    let temps = |quoi: systeme::Temps, fichiers: Vec<PathBuf>| -> Result<Value, String> {
        let (envoi, reception) = channel();
        fenetre.with_webview(move |vue| {
            let _ = envoi.send(systeme::jouer(vue.inner().cast(), quoi, &fichiers));
        }).map_err(|e| e.to_string())?;
        let rendu = reception.recv_timeout(Duration::from_secs(10)).map_err(|_| "la fenêtre n'a pas répondu".to_string())?;
        std::thread::sleep(Duration::from_millis(150));
        rendu
    };
    let joue = (|| {
        let entree = temps(systeme::Temps::Entree, fichiers)?;
        let mut survols = Vec::new();
        for _ in 0..4 {
            survols.push(temps(systeme::Temps::Survol, Vec::new())?);
        }
        let fin = temps(if lacher { systeme::Temps::Depot } else { systeme::Temps::Sortie }, Vec::new())?;
        Ok::<Value, String>(json!({ "ok": true, "entree": entree, "survols": survols, "fin": fin }))
    })();
    // La page lit le glisser à l'instant du dépôt : une seconde plus tard, son presse-papiers peut être rendu.
    std::thread::sleep(Duration::from_secs(1));
    let _ = temps(systeme::Temps::Rangement, Vec::new());
    joue.unwrap_or_else(|e| json!({ "erreur": e }))
}

#[cfg(windows)]
pub fn jouer(_: &AppHandle, _: Vec<PathBuf>, _: bool) -> Value {
    json!({ "erreur": "sous Windows, un fichier se tire sur la page pour de vrai : { \"tirer\": … }" })
}

/// Joue le glisser de ces fichiers au milieu de la page de la fenêtre principale ; `lacher` : ils y sont déposés —
/// sinon ils en ressortent, par la barre de menus, et le glisser est abandonné. Rend l'opération que la page
/// accepte à chaque temps (0 : aucune), et la fin que GTK en dit : vrai, les fichiers ont été remis.
#[cfg(target_os = "linux")]
pub fn jouer(app: &AppHandle, fichiers: Vec<PathBuf>, lacher: bool) -> Value {
    use std::sync::mpsc::channel;
    use std::time::{Duration, Instant};

    type Temps = Box<dyn FnOnce(&AppHandle) -> Result<Value, String> + Send>;
    // Chaque temps se joue sur le fil de la fenêtre ; entre deux, GTK et la page ont le temps de se répondre —
    // l'entrée, la demande des fichiers, ce que la page en accepte —, comme sous une souris.
    let temps = |quoi: Temps| -> Result<Value, String> {
        let (envoi, reception) = channel();
        let pour_fil = app.clone();
        app.run_on_main_thread(move || {
            let _ = envoi.send(quoi(&pour_fil));
        })
        .map_err(|e| e.to_string())?;
        let rendu = reception.recv_timeout(Duration::from_secs(10)).map_err(|_| "la fenêtre n'a pas répondu".to_string())?;
        std::thread::sleep(Duration::from_millis(250));
        rendu
    };
    // Ce que la page accepte, une fois qu'elle l'a dit : à l'entrée, elle demande d'abord les fichiers.
    let accepte = |patience: usize| -> Result<Value, String> {
        let mut dit = json!(0);
        for _ in 0..patience {
            dit = temps(Box::new(|_| systeme::accepte()))?;
            if dit.as_u64().is_some_and(|operation| operation > 0) {
                break;
            }
        }
        Ok(dit)
    };
    let joue = (|| {
        temps(Box::new(move |app| systeme::commencer(app, &fichiers)))?;
        temps(Box::new(|_| systeme::survoler(0)))?;
        let entree = accepte(12)?;
        let mut survols = Vec::new();
        for rang in 1..=4 {
            temps(Box::new(move |_| systeme::survoler(rang)))?;
            survols.push(accepte(1)?);
        }
        if !lacher {
            temps(Box::new(|_| systeme::sortir()))?;
        }
        temps(Box::new(|_| systeme::relacher()))?;
        // GTK dit la fin du glisser : remis à la page, ou abandonné.
        let debut = Instant::now();
        let fin = loop {
            match temps(Box::new(|_| systeme::fini()))? {
                Value::Null if debut.elapsed() < Duration::from_secs(10) => continue,
                dite => break dite,
            }
        };
        let suite = temps(Box::new(|_| systeme::suite()))?;
        Ok::<Value, String>(json!({ "ok": true, "entree": entree, "survols": survols, "fin": fin, "suite": suite }))
    })();
    let _ = app.run_on_main_thread(systeme::ranger);
    joue.unwrap_or_else(|e| json!({ "erreur": e }))
}

#[cfg(target_os = "linux")]
mod systeme {
    use std::cell::{Cell, RefCell};
    use std::path::PathBuf;
    use std::rc::Rc;

    use gtk::gdk;
    use gtk::glib;
    use gtk::glib::translate::{IntoGlib, ToGlibPtr, ToGlibPtrMut};
    use gtk::prelude::*;
    use serde_json::{json, Value};
    use tauri::{AppHandle, Manager};

    /// Le glisser en cours : la fenêtre d'où il part, ce que GTK en tient, sa fin quand GTK l'a dite, le milieu de
    /// la page et un point hors d'elle (à l'écran), et le dernier endroit survolé. `suite` : ce que la destination
    /// a répondu au fil du glisser — l'instant, en millisecondes depuis son départ, et l'opération acceptée.
    struct Glisser {
        source: gtk::Window,
        contexte: gdk::DragContext,
        fin: Rc<Cell<Option<bool>>>,
        suite: Rc<RefCell<Vec<(u128, u32)>>>,
        milieu: (f64, f64),
        hors: (f64, f64),
        ou: Cell<(f64, f64)>,
    }

    thread_local! {
        static EN_COURS: RefCell<Option<Glisser>> = const { RefCell::new(None) };
    }

    /// Le glisser part : une fenêtre sans rien à montrer en est la source, qui donne les adresses des fichiers à qui
    /// les demande, et GTK prend la souris pour lui — sans elle, rien ne commence.
    pub fn commencer(app: &AppHandle, fichiers: &[PathBuf]) -> Result<Value, String> {
        let ecran = gdk::Display::default().ok_or("pas d'écran")?;
        if ecran.type_().name() != "GdkX11Display" {
            return Err(format!("le glisser ne se joue que sous X11 (ici : {})", ecran.type_().name()));
        }
        if EN_COURS.with(|tenu| tenu.borrow().is_some()) {
            return Err("un glisser est déjà en cours".into());
        }
        let fenetre = app.get_webview_window(crate::PRINCIPALE).ok_or("pas de fenêtre principale")?;
        let page = crate::linux::page_de(&fenetre).ok_or("pas de page dans la fenêtre")?;
        let cible = page.window().ok_or("la page n'est pas à l'écran")?;
        let (_, gauche, haut) = cible.origin();
        let milieu = (f64::from(gauche) + f64::from(page.allocated_width()) / 2.0, f64::from(haut) + f64::from(page.allocated_height()) / 2.0);
        // Juste au-dessus de la page : la barre de menus de la même fenêtre, où rien ne prend un fichier.
        let hors = (milieu.0, f64::from(haut) - 8.0);

        let source = gtk::Window::new(gtk::WindowType::Popup);
        source.set_default_size(1, 1);
        source.realize();
        let adresses: Vec<String> = fichiers.iter().filter_map(|fichier| glib::filename_to_uri(fichier, None).ok().map(|adresse| adresse.to_string())).collect();
        if adresses.is_empty() {
            return Err("aucun fichier à glisser".into());
        }
        source.connect_drag_data_get(move |_, _, donnees, _, _| {
            donnees.set_uris(&adresses.iter().map(String::as_str).collect::<Vec<_>>());
        });
        let fin = Rc::new(Cell::new(None));
        let (echec, bout) = (fin.clone(), fin.clone());
        // « Stop » : pas de retour animé de l'icône vers sa source, la fin est dite aussitôt.
        source.connect_drag_failed(move |_, _, _| {
            echec.set(Some(false));
            glib::Propagation::Stop
        });
        source.connect_drag_end(move |_, _| {
            if bout.get().is_none() {
                bout.set(Some(true));
            }
        });
        let cibles = gtk::TargetList::new(&[gtk::TargetEntry::new("text/uri-list", gtk::TargetFlags::empty(), 0)]);
        let contexte = source.drag_begin_with_coordinates(&cibles, gdk::DragAction::COPY, 1, None, -1, -1).ok_or("GTK n'a pas pu commencer le glisser : la souris de la session est peut-être prise")?;
        let suite = Rc::new(RefCell::new(Vec::new()));
        let (dite, depart) = (suite.clone(), std::time::Instant::now());
        contexte.connect_action_changed(move |_, operation| dite.borrow_mut().push((depart.elapsed().as_millis(), operation.bits())));
        EN_COURS.with(|tenu| tenu.replace(Some(Glisser { source, contexte, fin, suite, milieu, hors, ou: Cell::new(milieu) })));
        Ok(json!(true))
    }

    /// Un mouvement ou un bouton relâché, fabriqué et remis à GDK comme l'écran lui remet les siens : c'est à ce
    /// niveau que le glisser de GTK suit la souris, à l'endroit que l'évènement dit — la souris elle-même ne bouge pas.
    fn remettre(glisser: &Glisser, genre: gdk::EventType, ou: (f64, f64)) {
        let Some(fenetre) = glisser.source.window() else { return };
        let mut evenement = gdk::Event::new(genre);
        let tenu = gdk::ModifierType::BUTTON1_MASK.into_glib();
        // L'évènement vient d'être créé pour ce genre : c'est bien la structure qu'on y écrit, et il garde sa fenêtre.
        unsafe {
            let brut: *mut gdk::ffi::GdkEvent = evenement.to_glib_none_mut().0;
            if genre == gdk::EventType::MotionNotify {
                let mouvement = brut as *mut gdk::ffi::GdkEventMotion;
                (*mouvement).window = fenetre.to_glib_full();
                (*mouvement).send_event = 1;
                (*mouvement).time = gdk::ffi::GDK_CURRENT_TIME as u32;
                (*mouvement).x_root = ou.0;
                (*mouvement).y_root = ou.1;
                (*mouvement).state = tenu;
            } else {
                let bouton = brut as *mut gdk::ffi::GdkEventButton;
                (*bouton).window = fenetre.to_glib_full();
                (*bouton).send_event = 1;
                (*bouton).time = gdk::ffi::GDK_CURRENT_TIME as u32;
                (*bouton).x_root = ou.0;
                (*bouton).y_root = ou.1;
                (*bouton).state = tenu;
                (*bouton).button = 1;
            }
        }
        evenement.set_device(gdk::Display::default().and_then(|ecran| ecran.default_seat()).and_then(|siege| siege.pointer()).as_ref());
        evenement.put();
        // GDK garde en tête de sa file un mouvement de souris jusqu'à l'image suivante de sa fenêtre — la nôtre n'en
        // a pas, elle n'est jamais montrée — ou jusqu'à ce qu'un autre évènement le suive : sans cet évènement vide,
        // chaque mouvement n'était joué qu'à l'arrivée du suivant, et le glisser avait un temps de retard (relevé le
        // 09/12/2026 : le fichier « ressorti » était lâché sur la page).
        if genre == gdk::EventType::MotionNotify {
            gdk::Event::new(gdk::EventType::Nothing).put();
        }
        glisser.ou.set(ou);
    }

    fn avec<T>(quoi: impl FnOnce(&Glisser) -> T) -> Result<T, String> {
        EN_COURS.with(|tenu| tenu.borrow().as_ref().map(quoi).ok_or_else(|| "aucun glisser n'est en cours".to_string()))
    }

    /// La souris au milieu de la page, à quelques points près d'un temps à l'autre, comme une main.
    pub fn survoler(rang: i32) -> Result<Value, String> {
        avec(|glisser| remettre(glisser, gdk::EventType::MotionNotify, (glisser.milieu.0 + f64::from(rang) * 3.0, glisser.milieu.1 + f64::from(rang) * 2.0))).map(|()| json!(true))
    }

    /// L'opération que la destination accepte à cet instant (0 : aucune ; 2 : copier).
    pub fn accepte() -> Result<Value, String> {
        avec(|glisser| json!(glisser.contexte.selected_action().bits()))
    }

    /// La souris quitte la page.
    pub fn sortir() -> Result<Value, String> {
        avec(|glisser| remettre(glisser, gdk::EventType::MotionNotify, glisser.hors)).map(|()| json!(true))
    }

    /// Le bouton est relâché là où la souris est : sur la page, c'est le dépôt ; hors d'elle, l'abandon.
    pub fn relacher() -> Result<Value, String> {
        avec(|glisser| remettre(glisser, gdk::EventType::ButtonRelease, glisser.ou.get())).map(|()| json!(true))
    }

    /// Ce que la destination a répondu au fil du glisser : chaque changement de l'opération acceptée, et son instant.
    pub fn suite() -> Result<Value, String> {
        avec(|glisser| json!(*glisser.suite.borrow()))
    }

    /// Ce que GTK a dit de la fin du glisser : rien encore, remis (vrai), ou abandonné (faux).
    pub fn fini() -> Result<Value, String> {
        avec(|glisser| json!(glisser.fin.get()))
    }

    /// Le glisser est rangé — abandonné s'il n'a pas fini —, et sa fenêtre s'en va.
    pub fn ranger() {
        if let Some(glisser) = EN_COURS.with(|tenu| tenu.borrow_mut().take()) {
            if glisser.fin.get().is_none() {
                glisser.contexte.drag_cancel();
            }
            glisser.source.close();
        }
    }
}

#[cfg(target_os = "macos")]
mod systeme {
    use std::cell::{Cell, RefCell};
    use std::ffi::c_void;
    use std::path::PathBuf;

    use objc2::rc::{Allocated, Retained};
    use objc2::runtime::{AnyClass, AnyObject, Bool, NSObject};
    use objc2::{class, define_class, msg_send, DefinedClass, MainThreadMarker, MainThreadOnly};
    use objc2_app_kit::NSWindow;
    use objc2_foundation::{ns_string, NSArray, NSPoint, NSString, NSURL};
    use objc2_web_kit::WKWebView;
    use serde_json::{json, Value};

    /// Ce que la vue fait de chaque fichier qu'elle énumère : l'élément, son rang, et de quoi dire « assez ».
    type Bloc = block2::Block<dyn Fn(*mut AnyObject, isize, *mut Bool)>;

    #[derive(Clone, Copy)]
    pub enum Temps {
        Entree,
        Survol,
        Depot,
        Sortie,
        Rangement,
    }

    /// Ce que le faux glisser porte : la fenêtre visée, son presse-papiers, l'endroit, et ce que la vue y règle.
    struct Porte {
        fenetre: Option<Retained<NSWindow>>,
        presse_papiers: Retained<AnyObject>,
        adresses: Vec<Retained<NSURL>>,
        lieu: NSPoint,
        valides: Cell<isize>,
        formation: Cell<isize>,
    }

    define_class!(
        // Ce que la vue web demande à un glisser (`NSDraggingInfo`) : la classe y répond sans se dire du protocole,
        // que personne ne contrôle.
        #[unsafe(super(NSObject))]
        #[thread_kind = MainThreadOnly]
        #[name = "PeculeGlisserDEssai"]
        #[ivars = Porte]
        struct Glisser;

        impl Glisser {
            #[unsafe(method_id(draggingDestinationWindow))]
            fn fenetre(&self) -> Option<Retained<NSWindow>> {
                self.ivars().fenetre.clone()
            }
            /// Copier, ou ce que la destination préfère : ce que le Finder permet d'un fichier.
            #[unsafe(method(draggingSourceOperationMask))]
            fn permis(&self) -> usize {
                1 | 4
            }
            #[unsafe(method(draggingLocation))]
            fn lieu(&self) -> NSPoint {
                self.ivars().lieu
            }
            #[unsafe(method(draggedImageLocation))]
            fn lieu_de_l_image(&self) -> NSPoint {
                self.ivars().lieu
            }
            #[unsafe(method_id(draggedImage))]
            fn image(&self) -> Option<Retained<AnyObject>> {
                None
            }
            #[unsafe(method_id(draggingPasteboard))]
            fn presse_papiers(&self) -> Retained<AnyObject> {
                self.ivars().presse_papiers.clone()
            }
            #[unsafe(method_id(draggingSource))]
            fn source(&self) -> Option<Retained<AnyObject>> {
                None
            }
            #[unsafe(method(draggingSequenceNumber))]
            fn rang(&self) -> isize {
                1
            }
            #[unsafe(method(slideDraggedImageTo:))]
            fn glisser_l_image(&self, _vers: NSPoint) {}
            #[unsafe(method(draggingFormation))]
            fn formation(&self) -> isize {
                self.ivars().formation.get()
            }
            #[unsafe(method(setDraggingFormation:))]
            fn regler_la_formation(&self, formation: isize) {
                self.ivars().formation.set(formation);
            }
            #[unsafe(method(animatesToDestination))]
            fn anime(&self) -> bool {
                false
            }
            #[unsafe(method(setAnimatesToDestination:))]
            fn regler_l_animation(&self, _anime: bool) {}
            #[unsafe(method(numberOfValidItemsForDrop))]
            fn valides(&self) -> isize {
                self.ivars().valides.get()
            }
            #[unsafe(method(setNumberOfValidItemsForDrop:))]
            fn regler_les_valides(&self, valides: isize) {
                self.ivars().valides.set(valides);
            }
            /// Les fichiers du glisser, un à un : la vue les demande pour savoir ce qu'on lui apporte.
            #[unsafe(method(enumerateDraggingItemsWithOptions:forView:classes:searchOptions:usingBlock:))]
            fn enumerer(&self, _comment: usize, _vue: *mut AnyObject, classes: *mut AnyObject, _recherche: *mut AnyObject, bloc: &Bloc) {
                let adresse: *const AnyObject = (class!(NSURL) as *const AnyClass).cast();
                let en_veut: bool = !classes.is_null() && unsafe { msg_send![classes, containsObject: adresse] };
                if !en_veut {
                    return;
                }
                for (rang, fichier) in self.ivars().adresses.iter().enumerate() {
                    let element: Retained<AnyObject> = unsafe {
                        let neuf: Allocated<AnyObject> = msg_send![class!(NSDraggingItem), alloc];
                        msg_send![neuf, initWithPasteboardWriter: &**fichier]
                    };
                    let mut assez = Bool::NO;
                    bloc.call((Retained::as_ptr(&element).cast_mut(), rang as isize, &mut assez));
                    if assez.as_bool() {
                        break;
                    }
                }
            }
            #[unsafe(method(springLoadingHighlight))]
            fn ressort(&self) -> isize {
                0
            }
            #[unsafe(method(resetSpringLoading))]
            fn sans_ressort(&self) {}
        }
    );

    thread_local! {
        /// Le glisser en cours, d'un temps au suivant : il ne quitte pas le fil principal.
        static EN_COURS: RefCell<Option<Retained<Glisser>>> = const { RefCell::new(None) };
    }

    /// Un presse-papiers à part, qui porte ces fichiers comme le Finder les porte : leurs adresses, et leurs chemins
    /// sous l'ancien type que la vue web lit encore pour ouvrir ces fichiers à la page.
    unsafe fn presse_papiers(fichiers: &[PathBuf]) -> Result<(Retained<AnyObject>, Vec<Retained<NSURL>>), String> {
        let porte: Retained<AnyObject> = msg_send![class!(NSPasteboard), pasteboardWithUniqueName];
        let _: isize = msg_send![&*porte, clearContents];
        let chemins: Vec<Retained<NSString>> = fichiers.iter().map(|f| NSString::from_str(&f.to_string_lossy())).collect();
        let adresses: Vec<Retained<NSURL>> = chemins.iter().map(|c| NSURL::fileURLWithPath(c)).collect();
        let ecrit: bool = msg_send![&*porte, writeObjects: &*NSArray::from_retained_slice(&adresses)];
        if !ecrit {
            return Err("le presse-papiers d'essai n'a pas pris les fichiers".into());
        }
        let ancien = ns_string!("NSFilenamesPboardType");
        let types: Option<Retained<NSArray<NSString>>> = msg_send![&*porte, types];
        if !types.is_some_and(|types| types.containsObject(ancien)) {
            let _: isize = msg_send![&*porte, addTypes: &*NSArray::from_slice(&[ancien]), owner: std::ptr::null::<AnyObject>()];
            let _: bool = msg_send![&*porte, setPropertyList: &*NSArray::from_retained_slice(&chemins), forType: ancien];
        }
        Ok((porte, adresses))
    }

    /// Un temps du glisser, dit à la vue web. Sur le fil principal.
    pub fn jouer(vue: *mut c_void, quoi: Temps, fichiers: &[PathBuf]) -> Result<Value, String> {
        let fil = MainThreadMarker::new().ok_or("hors du fil principal")?;
        unsafe {
            let vue: &WKWebView = &*vue.cast();
            if let Temps::Entree = quoi {
                let cadre = vue.bounds();
                let lieu = vue.convertPoint_toView(NSPoint::new(cadre.size.width / 2.0, cadre.size.height / 2.0), None);
                let (presse_papiers, adresses) = presse_papiers(fichiers)?;
                let porte = Porte { fenetre: vue.window(), presse_papiers, adresses, lieu, valides: Cell::new(fichiers.len() as isize), formation: Cell::new(0) };
                let glisser: Retained<Glisser> = msg_send![super(Glisser::alloc(fil).set_ivars(porte)), init];
                EN_COURS.with(|en_cours| *en_cours.borrow_mut() = Some(glisser));
            }
            let Some(glisser) = EN_COURS.with(|en_cours| en_cours.borrow().clone()) else {
                return Err("aucun glisser en cours".into());
            };
            let dire = || match quoi {
                Temps::Entree => {
                    let accepte: usize = msg_send![vue, draggingEntered: &*glisser];
                    json!(accepte)
                }
                Temps::Survol => {
                    let accepte: usize = msg_send![vue, draggingUpdated: &*glisser];
                    json!(accepte)
                }
                Temps::Depot => {
                    let pris: bool = msg_send![vue, performDragOperation: &*glisser];
                    json!(pris)
                }
                Temps::Sortie => {
                    let _: () = msg_send![vue, draggingExited: &*glisser];
                    json!(true)
                }
                // La page a lu ce qu'elle voulait du glisser : son presse-papiers est rendu au système.
                Temps::Rangement => {
                    let _: () = msg_send![&*glisser.ivars().presse_papiers, releaseGlobally];
                    EN_COURS.with(|en_cours| *en_cours.borrow_mut() = None);
                    json!(true)
                }
            };
            // Ce que la vue demanderait à un glisser et que le faux ne sait pas dire arrête l'essai, pas l'appli.
            let rendu = objc2::exception::catch(std::panic::AssertUnwindSafe(dire)).map_err(|refus| {
                EN_COURS.with(|en_cours| *en_cours.borrow_mut() = None);
                format!("la vue a refusé le glisser d'essai : {}", refus.map(|r| format!("{r:?}")).unwrap_or_default())
            })?;
            Ok(rendu)
        }
    }
}
