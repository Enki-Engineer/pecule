//! Le menu de l'icône de l'appli dans le Dock du Mac (clic droit, ou clic maintenu) : la recherche, une conversation
//! neuve, les écrans les plus courants et la synchronisation (`menus::du_dock`). macOS le demande à l'appli chaque
//! fois qu'il le montre, et y ajoute de lui-même les fenêtres ouvertes, « Options », « Masquer » et « Quitter ».
//!
//! Le délégué de l'appli appartient à la bibliothèque de la fenêtre : la coque ajoute à sa classe la réponse qui lui
//! manque (`applicationDockMenu:`), comme `dialogues.rs` le fait pour les questions d'une page. Un élément choisi
//! passe par `action_menu`, sous l'identifiant de son jumeau de la barre des menus précédé de « dock: » — le même
//! geste, et le journal de la coque dit d'où il vient. Ce qui s'y grise suit la même règle (`menus::offert`).
//!
//! Sur Mac seulement : ailleurs, rien n'est posé.

use serde_json::Value;
use tauri::AppHandle;

/// Pose le menu du Dock. Sur le fil principal, une fois l'appli lancée.
pub fn poser(app: &AppHandle) {
    systeme::poser(app);
}

/// Grise ou rend chaque élément du menu du Dock, d'après la règle de la barre des menus. Sur le fil principal.
pub fn regler(offert: impl Fn(&str) -> Option<bool>) {
    systeme::regler(&offert);
}

/// Pour un essai : le menu que macOS reçoit quand il le demande à l'appli — ses éléments, ceux qui sont grisés.
/// Sur le fil principal.
pub fn lire() -> Value {
    systeme::lire()
}

/// Pour un essai : l'élément de ce rang, choisi comme d'un clic — par le chemin d'AppKit, cible et action comprises.
/// Sur le fil principal.
pub fn choisir(rang: usize) -> Value {
    systeme::choisir(rang)
}

#[cfg(target_os = "macos")]
mod systeme {
    use std::sync::OnceLock;

    use objc2::ffi::{class_addMethod, object_getClass};
    use objc2::rc::Retained;
    use objc2::runtime::{AnyObject, Imp, NSObject, Sel};
    use objc2::{define_class, msg_send, sel, MainThreadMarker, MainThreadOnly};
    use objc2_app_kit::{NSApplication, NSMenu, NSMenuItem};
    use objc2_foundation::NSString;
    use serde_json::{json, Value};
    use tauri::{AppHandle, Manager};

    use crate::{menus, Coque};

    define_class!(
        // La cible des éléments du menu : AppKit lui remet celui qu'on choisit.
        #[unsafe(super(NSObject))]
        #[thread_kind = MainThreadOnly]
        #[name = "PeculeDock"]
        struct Cible;

        impl Cible {
            #[unsafe(method(choisi:))]
            fn choisi(&self, element: &NSMenuItem) {
                let Some(pose) = POSE.get() else { return };
                // L'élément porte son rang : l'identifiant est relu dans la liste de la coque, jamais dans le menu.
                let Some(id) = usize::try_from(element.tag()).ok().and_then(|rang| pose.ids.get(rang)) else { return };
                crate::action_menu(&pose.app, &format!("{}{id}", menus::DU_DOCK));
            }
        }
    );

    /// Ce qui vit autant que l'appli : le menu que macOS redemande, la cible de ses éléments (un élément ne la
    /// retient pas), et l'identifiant de chacun, à son rang. Rien n'en est touché hors du fil principal.
    struct Pose {
        app: AppHandle,
        menu: Retained<NSMenu>,
        _cible: Retained<Cible>,
        ids: Vec<String>,
    }
    unsafe impl Send for Pose {}
    unsafe impl Sync for Pose {}
    static POSE: OnceLock<Pose> = OnceLock::new();

    /// La réponse ajoutée au délégué de l'appli : le menu de la coque, qu'elle garde.
    unsafe extern "C-unwind" fn menu_du_dock(_moi: &AnyObject, _sel: Sel, _appli: &AnyObject) -> *mut NSMenu {
        POSE.get().map_or(std::ptr::null_mut(), |pose| Retained::as_ptr(&pose.menu).cast_mut())
    }

    pub fn poser(app: &AppHandle) {
        let Some(fil) = MainThreadMarker::new() else { return };
        if POSE.get().is_some() {
            return;
        }
        let coque = app.state::<Coque>();
        let cible: Retained<Cible> = unsafe { msg_send![super(Cible::alloc(fil).set_ivars(())), init] };
        let menu = NSMenu::new(fil);
        // C'est la coque qui grise (`regler`) : AppKit ne le refait pas d'après la cible.
        menu.setAutoenablesItems(false);
        let mut ids = Vec::new();
        for element in menus::du_dock(&menus::ecrans()) {
            let Some((id, texte)) = element else {
                menu.addItem(&NSMenuItem::separatorItem(fil));
                continue;
            };
            let pose = unsafe { NSMenuItem::initWithTitle_action_keyEquivalent(NSMenuItem::alloc(fil), &NSString::from_str(&coque.texte(&texte)), Some(sel!(choisi:)), &NSString::from_str("")) };
            unsafe { pose.setTarget(Some(&cible)) };
            pose.setTag(ids.len() as isize);
            menu.addItem(&pose);
            ids.push(id);
        }
        let appli = NSApplication::sharedApplication(fil);
        let Some(delegue) = appli.delegate() else {
            coque.noter(json!({ "dock": "sans délégué" }));
            return;
        };
        let ajoutee = unsafe {
            let classe = object_getClass((&*delegue as *const _ as *const AnyObject).cast()).cast_mut();
            class_addMethod(classe.cast(), sel!(applicationDockMenu:), std::mem::transmute::<unsafe extern "C-unwind" fn(&AnyObject, Sel, &AnyObject) -> *mut NSMenu, Imp>(menu_du_dock), c"@@:@".as_ptr())
        };
        let _ = POSE.set(Pose { app: app.clone(), menu, _cible: cible, ids });
        coque.noter(json!({ "dock": if ajoutee.as_bool() { "posé" } else { "déjà porté par le délégué" } }));
    }

    pub fn regler(offert: &dyn Fn(&str) -> Option<bool>) {
        let (Some(_), Some(pose)) = (MainThreadMarker::new(), POSE.get()) else { return };
        for element in pose.menu.itemArray().iter().filter(|e| !e.isSeparatorItem()) {
            let id = usize::try_from(element.tag()).ok().and_then(|rang| pose.ids.get(rang));
            if let Some(oui) = id.and_then(|id| offert(id)) {
                element.setEnabled(oui);
            }
        }
    }

    /// Le menu tel qu'AppKit l'obtient : demandé au délégué de l'appli, par le nom qu'il emploie.
    fn demande(fil: MainThreadMarker) -> Option<Retained<NSMenu>> {
        let appli = NSApplication::sharedApplication(fil);
        let delegue = appli.delegate()?;
        let delegue: &AnyObject = unsafe { &*(&*delegue as *const _ as *const AnyObject) };
        let repond: bool = unsafe { msg_send![delegue, respondsToSelector: sel!(applicationDockMenu:)] };
        if !repond {
            return None;
        }
        unsafe { msg_send![delegue, applicationDockMenu: &*appli] }
    }

    pub fn lire() -> Value {
        let Some(fil) = MainThreadMarker::new() else { return json!({ "erreur": "hors du fil principal" }) };
        let Some(menu) = demande(fil) else { return json!({ "erreur": "l'appli ne rend pas de menu au Dock" }) };
        let elements: Vec<Value> = menu.itemArray().iter().map(|e| json!({ "titre": e.title().to_string(), "actif": e.isEnabled(), "filet": e.isSeparatorItem() })).collect();
        json!({ "elements": elements })
    }

    pub fn choisir(rang: usize) -> Value {
        let Some(fil) = MainThreadMarker::new() else { return json!({ "erreur": "hors du fil principal" }) };
        let Some(menu) = demande(fil) else { return json!({ "erreur": "l'appli ne rend pas de menu au Dock" }) };
        if rang >= menu.numberOfItems() as usize {
            return json!({ "erreur": "pas d'élément à ce rang" });
        }
        let element = menu.itemAtIndex(rang as isize);
        let Some(element) = element else { return json!({ "erreur": "pas d'élément à ce rang" }) };
        if element.isSeparatorItem() || !element.isEnabled() {
            return json!({ "erreur": "cet élément ne se choisit pas", "titre": element.title().to_string() });
        }
        // Le chemin d'un clic : AppKit envoie l'action de l'élément à sa cible.
        menu.performActionForItemAtIndex(rang as isize);
        json!({ "ok": true, "titre": element.title().to_string() })
    }
}

#[cfg(not(target_os = "macos"))]
mod systeme {
    use serde_json::Value;
    use tauri::AppHandle;

    pub fn poser(_: &AppHandle) {}
    pub fn regler(_: &dyn Fn(&str) -> Option<bool>) {}
    pub fn lire() -> Value {
        Value::Null
    }
    pub fn choisir(_: usize) -> Value {
        Value::Null
    }
}
