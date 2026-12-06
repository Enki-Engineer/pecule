//! Un dépôt du système joué sans la souris, pour la recette seulement : des fichiers glissés sur la fenêtre, comme
//! depuis le Finder. La vue web reçoit ce que macOS lui dirait d'un glisser — l'entrée, le survol, puis le dépôt ou
//! la sortie —, d'un faux glisser qui porte de vrais fichiers. Son presse-papiers est à lui : jamais celui du
//! glisser du système, que la personne peut avoir en main.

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

#[cfg(not(target_os = "macos"))]
pub fn jouer(_: &AppHandle, _: Vec<PathBuf>, _: bool) -> Value {
    json!({ "erreur": "le glisser du système ne se joue que sur Mac" })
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
