//! La barre des menus de l'appli : ses règles. Les menus eux-mêmes sont construits dans `main.rs` (`menu`), où leurs
//! gestes sont faits (`action_menu`) ; ici, ce qui se décide sans fenêtre — les écrans du menu « Aller », ce qui se
//! grise, ce que la coque dit à la page — et s'essaie sur toute machine.
//!
//! Un élément qui mène à un écran de Pécule ou demande un geste à sa page ne vaut que devant un Pécule : sur l'écran
//! de démarrage ou celui du lieu, il est grisé. Un écran que le foyer a retiré l'est aussi, comme un geste que sa
//! page ne nomme pas — c'est elle qui dit l'un et l'autre (`shellNote("menu")`, src/client/shellMenu.ts), pour le
//! Pécule ouvert seulement.
//! Le menu de l'icône dans le Dock (`du_dock`, posé par `dock.rs`) reprend quelques-uns de ces éléments, sous la
//! même règle ; sous Windows, c'est le menu de l'icône de la zone de notification qui les reprend (`zone.rs`).
//!
//! Sous Windows, la barre de menus est celle de la fenêtre, et elle est décrite ici (`barre_de_fenetre`) : `menu` la
//! construit d'après cette description, et c'est d'elle aussi que la coque tire les touches qu'elle prend à la page
//! (`raccourcis`). WebView2 ne rend pas à la fenêtre une touche que la page n'a pas voulue : sans cela, un raccourci
//! affiché dans un menu ne jouerait que le clavier hors de la page, c'est-à-dire presque jamais.

use serde_json::{json, Value};

/// Un écran du menu « Aller » (`ecrans.json`, fabriqué par `scripts/bureau-textes.ts` d'après le menu de l'appli).
#[derive(Clone, Debug, PartialEq)]
pub struct Ecran {
    /// Le texte de la coque qui le nomme (`textes.json`).
    pub texte: String,
    /// Son adresse dans Pécule.
    pub vers: String,
    /// Sa famille : un filet sépare deux familles.
    pub famille: String,
    /// Le chiffre de son raccourci, s'il en a un.
    pub touche: Option<String>,
    /// L'écran facultatif dont il dépend : le foyer peut le retirer.
    pub module: Option<String>,
}

/// Les écrans du menu « Aller », dans l'ordre du menu de l'appli.
pub fn ecrans() -> Vec<Ecran> {
    let lus: Vec<Value> = serde_json::from_str(include_str!("../ecrans.json")).unwrap_or_default();
    let texte = |valeur: &Value| valeur.as_str().map(str::to_string);
    lus.iter()
        .filter_map(|e| Some(Ecran { texte: texte(&e["texte"])?, vers: texte(&e["vers"])?, famille: texte(&e["famille"])?, touche: texte(&e["touche"]), module: texte(&e["module"]) }))
        .collect()
}

/// L'identifiant de l'élément de menu qui ouvre un écran : la demande elle-même, telle que la page la lira.
pub fn element_d_ecran(vers: &str) -> String {
    format!("aller:{vers}")
}

/// Les éléments qui demandent un geste à la page de Pécule, hors ceux du menu « Aller ».
pub const A_LA_PAGE: [&str; 12] = ["reglages", "manuel", "recherche", "assistant", "assistant-plein", "replier", "montants", "raccourcis", "operation", "conversation", "synchroniser", "depot"];

/// Les gestes que la coque fait elle-même, mais qui n'ont de sens que devant une page de Pécule : imprimer l'écran.
pub const DEVANT_PECULE: [&str; 1] = ["imprimer"];

/// Les gestes qui ne s'offrent que si la page les nomme (`avec`) : ceux qu'un Pécule en ligne d'avant eux ne sait pas
/// faire — l'appli se met à jour à son rythme, le serveur au sien, et un élément qui ne ferait rien ne se propose
/// pas —, et celui qu'un foyer n'a pas toujours : saisir une opération quand aucun de ses comptes n'est tenu à la main.
pub const QUE_LA_PAGE_NOMME: [&str; 4] = ["operation", "conversation", "synchroniser", "depot"];

/// Les gestes qu'un navigateur réserve au geste d'une personne : ouvrir le choix de fichiers d'une page. Sous
/// Windows, la coque les demande expressément comme un geste (`jouer_comme_un_geste`, `main.rs`) — la personne vient
/// de choisir l'élément du menu, ou de frapper sa touche —, sans compter sur ce que WebView2 laisse passer : relevé
/// le 06/12/2026, il ouvre aussi le choix de fichiers pour un script que la coque joue tel quel, ce que rien ne
/// documente.
#[cfg(any(windows, test))]
pub const PAR_UN_GESTE: [&str; 1] = ["depot"];

/// Ce qu'un élément du menu du Dock a de plus dans son identifiant : le journal de la coque dit d'où vient le geste.
pub const DU_DOCK: &str = "dock:";

/// Ce qu'un élément du menu de l'icône de la zone de notification, sous Windows, a de plus dans le sien.
pub const DE_LA_ZONE: &str = "zone:";

/// Ce qu'un geste venu de la liste de raccourcis de la barre des tâches, sous Windows, a de plus dans le sien.
pub const DE_LA_LISTE: &str = "liste:";

/// Le menu de l'icône de l'appli dans le Dock : la recherche et une conversation neuve, les écrans les plus courants
/// — les cinq premiers raccourcis de « Aller » —, puis la synchronisation. `None` : un filet. Chaque élément porte
/// l'identifiant de son jumeau de la barre des menus et le texte de la coque qui le nomme (`textes.json`).
/// C'est aussi ce que portent l'icône de la zone de notification et la liste de raccourcis de Windows, et, sous
/// Linux, les gestes de l'entrée de l'appli au menu des applications (`liste.rs`).
pub fn du_dock(ecrans: &[Ecran]) -> Vec<Option<(String, String)>> {
    let element = |id: &str, texte: &str| Some((id.to_string(), texte.to_string()));
    let mut menu = vec![element("recherche", "find"), element("conversation", "newConversation"), None];
    menu.extend(ecrans.iter().filter(|e| e.touche.as_deref().is_some_and(|t| ("1"..="5").contains(&t))).map(|e| Some((element_d_ecran(&e.vers), e.texte.clone()))));
    menu.extend([None, element("synchroniser", "sync")]);
    menu
}

/// Ce que la page lit pour un élément du menu (`shellMenuCommand`, src/lib/desktop.ts) ; rien pour un élément dont le
/// geste est celui de la coque.
pub fn demande(id: &str) -> Option<String> {
    match id {
        "reglages" => Some(element_d_ecran("/reglages")),
        "manuel" => Some(element_d_ecran("/manuel")),
        _ if id.starts_with("aller:/") || A_LA_PAGE.contains(&id) => Some(id.to_string()),
        _ => None,
    }
}

/// Un élément du menu est-il offert ? `None` : la règle n'en dit rien, il reste comme il est. `sur_pecule` : la
/// fenêtre montre une page du Pécule ouvert ; `retires` : les écrans facultatifs que son foyer a retirés et les
/// gestes que sa page n'a pas nommés (`retires`).
pub fn offert(id: &str, sur_pecule: bool, retires: &[String], ecrans: &[Ecran]) -> Option<bool> {
    if let Some(vers) = id.strip_prefix("aller:") {
        let module = ecrans.iter().find(|e| e.vers == vers).and_then(|e| e.module.as_ref());
        return Some(sur_pecule && !module.is_some_and(|m| retires.contains(m)));
    }
    if DEVANT_PECULE.contains(&id) {
        return Some(sur_pecule);
    }
    A_LA_PAGE.contains(&id).then_some(sur_pecule && !retires.iter().any(|r| r == id))
}

/// Ce qui ne s'offre pas, d'après ce que la page dit du foyer : les écrans qu'il a retirés (`sans` :
/// « crypto,impots ») — seuls comptent ceux que le menu connaît, dans son ordre —, puis les gestes de
/// `QUE_LA_PAGE_NOMME` qu'elle n'a pas nommés (`avec` : « conversation,synchroniser »). Une page qui n'a rien dit, ou
/// celle d'un Pécule d'avant ces gestes, n'en nomme aucun : aucun ne s'offre.
pub fn retires(sans: &str, avec: &str, ecrans: &[Ecran]) -> Vec<String> {
    let mut retires: Vec<String> = Vec::new();
    for nom in ecrans.iter().filter_map(|e| e.module.clone()) {
        if !retires.contains(&nom) && sans.split(',').any(|nomme| nomme == nom) {
            retires.push(nom);
        }
    }
    retires.extend(QUE_LA_PAGE_NOMME.iter().filter(|geste| !avec.split(',').any(|nomme| nomme == **geste)).map(|geste| geste.to_string()));
    retires
}

/// Une touche et ses modificateurs, telle que Windows la nomme : le code de sa touche virtuelle. Sous Linux, la coque
/// écrit dans ces mêmes codes ce que GDK lui annonce (`touche_de_gdk`) : les règles qui suivent valent pour les deux.
#[cfg(any(windows, target_os = "linux", test))]
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Touche {
    pub ctrl: bool,
    pub maj: bool,
    pub alt: bool,
    pub code: u16,
}

/// La lettre que désigne une touche frappée avec « Alt » seul, pour ouvrir le menu de la barre qui la souligne — rien
/// si ce n'est pas la touche d'une lettre. Le code d'une touche n'est pas un caractère : ceux du pavé numérique (0x61
/// à 0x69) se liraient « a » à « i », ceux de « F1 » à « F11 » (0x70 à 0x7A) « p » à « z ». « Alt » et les chiffres du
/// pavé, par lesquels on écrit « É » ou « Ç » sous Windows, ouvriraient un menu au lieu d'écrire le signe, et
/// « Alt+F4 » aussi dans une langue dont un menu souligne « s ».
#[cfg(any(windows, test))]
pub fn lettre_d_acces(frappee: Touche) -> Option<char> {
    let lettre = frappee.alt && !frappee.ctrl && !frappee.maj && (0x41..=0x5A).contains(&frappee.code);
    lettre.then(|| char::from(frappee.code as u8).to_ascii_lowercase())
}

/// Lit un raccourci, écrit comme la bibliothèque des menus les écrit (« CmdOrCtrl+Shift+J », « Alt+Left », « F11 » ;
/// « Ctrl » vaut « CmdOrCtrl »). Rien pour une touche que ni la barre de menus ni la recette n'emploient.
#[cfg(any(windows, target_os = "linux", test))]
pub fn touche(raccourci: &str) -> Option<Touche> {
    let mut lue = Touche { ctrl: false, maj: false, alt: false, code: 0 };
    let mut parts = raccourci.split('+').map(str::trim).peekable();
    while let Some(part) = parts.next() {
        if parts.peek().is_some() {
            match part {
                "CmdOrCtrl" | "Ctrl" | "Control" => lue.ctrl = true,
                "Shift" => lue.maj = true,
                "Alt" => lue.alt = true,
                _ => return None,
            }
            continue;
        }
        lue.code = match part {
            "Enter" => 0x0D,
            "Escape" => 0x1B,
            "Left" => 0x25,
            "Up" => 0x26,
            "Right" => 0x27,
            "Down" => 0x28,
            "," => 0xBC,
            "=" => 0xBB,
            "-" => 0xBD,
            // Les touches « page précédente », « page suivante » et « actualiser » d'un clavier qui les porte.
            "BrowserBack" => 0xA6,
            "BrowserForward" => 0xA7,
            "BrowserRefresh" => 0xA8,
            _ => {
                let mut signes = part.chars();
                match (signes.next(), signes.as_str()) {
                    (Some(signe), "") if signe.is_ascii_alphanumeric() => signe.to_ascii_uppercase() as u16,
                    // « F1 » à « F24 ».
                    (Some('F'), rang) => 0x6F + rang.parse::<u16>().ok().filter(|r| (1..=24).contains(r))?,
                    _ => return None,
                }
            }
        };
    }
    (lue.code != 0).then_some(lue)
}

/// Écrit un raccourci comme une appli de Windows l'affiche dans un menu, ses touches nommées dans la langue de la
/// personne — « Ctrl+Maj+J », « Strg+Umschalt+J », « Alt+← » —, comme les écrit l'écran de Pécule (`keys`,
/// src/client/keys.ts). La bibliothèque des menus les écrirait en anglais (« Ctrl+Shift+J », « Alt+Left »).
pub fn ecrit(raccourci: &str, ctrl: &str, maj: &str) -> String {
    let nom = |part: &str| match part {
        "CmdOrCtrl" | "Ctrl" | "Control" => ctrl.to_string(),
        "Shift" => maj.to_string(),
        "Left" => "←".to_string(),
        "Right" => "→".to_string(),
        "Up" => "↑".to_string(),
        "Down" => "↓".to_string(),
        autre => autre.to_string(),
    };
    raccourci.split('+').map(|part| nom(part.trim())).collect::<Vec<_>>().join("+")
}

/// Le signe par lequel GDK nomme une touche (son « keysym »), pour le code que Windows lui donne : c'est par lui que
/// la barre de menus affiche un raccourci à côté de son élément, sous Linux, et que la recette y frappe une touche.
/// Rien pour une touche que ni la barre ni la recette n'emploient.
#[cfg(any(target_os = "linux", test))]
pub fn signe_gdk(code: u16) -> Option<u32> {
    let rang = |premier: u16| u32::from(code - premier);
    Some(match code {
        // Les lettres, en minuscules ; les chiffres ; « , », « = » et « - ».
        0x41..=0x5A => 0x61 + rang(0x41),
        0x30..=0x39 => u32::from(code),
        0xBC => 0x2C,
        0xBB => 0x3D,
        0xBD => 0x2D,
        // « Entrée », « Échap », les flèches (gauche, haut, droite, bas), « F1 » à « F24 ».
        0x0D => 0xFF0D,
        0x1B => 0xFF1B,
        0x25..=0x28 => 0xFF51 + rang(0x25),
        0x70..=0x87 => 0xFFBE + rang(0x70),
        // Le pavé numérique : plus, moins, zéro.
        0x6B => 0xFFAB,
        0x6D => 0xFFAD,
        0x60 => 0xFFB0,
        // Les touches « page précédente », « page suivante » et « actualiser » d'un clavier qui les porte.
        0xA6 => 0x1008_FF26,
        0xA7 => 0x1008_FF27,
        0xA8 => 0x1008_FF29,
        _ => return None,
    })
}

/// Une touche frappée sous Linux, dans les codes de Windows. `signe` est ce que la touche écrit, tel que GDK le
/// nomme ; `chiffre`, le chiffre que porte la touche quand elle en porte un — celle du « 1 » écrit « & » sur un
/// clavier français : comme sous Windows, un raccourci d'un chiffre se reconnaît à sa touche, pas à son signe
/// (`prise_au_clavier` dit ensuite ce qu'il en est sur le clavier de la personne). « + » vaut la touche du « = » :
/// « Ctrl » et le signe plus agrandissent l'affichage, que ce clavier l'écrive d'une touche ou avec « Maj ». Le zéro
/// du pavé numérique ne compte que verrouillé : sans cela sa touche est « Inser », et « Ctrl+Inser » copie. Rien
/// pour une touche qui n'est le raccourci de rien.
#[cfg(any(target_os = "linux", test))]
pub fn touche_de_gdk(signe: u32, chiffre: Option<u8>, ctrl: bool, maj: bool, alt: bool) -> Option<Touche> {
    let rang = |premier: u32| (signe - premier) as u16;
    let code = match (chiffre, signe) {
        (Some(chiffre @ 0..=9), _) => 0x30 + u16::from(chiffre),
        (_, 0x61..=0x7A) => 0x41 + rang(0x61),
        (_, 0x41..=0x5A) => 0x41 + rang(0x41),
        (_, 0x2C) => 0xBC,
        (_, 0x3D | 0x2B) => 0xBB,
        (_, 0x2D) => 0xBD,
        // « Entrée », celle du pavé numérique aussi.
        (_, 0xFF0D | 0xFF8D) => 0x0D,
        (_, 0xFF1B) => 0x1B,
        (_, 0xFF51..=0xFF54) => 0x25 + rang(0xFF51),
        (_, 0xFFBE..=0xFFD5) => 0x70 + rang(0xFFBE),
        (_, 0xFFAB) => 0x6B,
        (_, 0xFFAD) => 0x6D,
        (_, 0xFFB0) => 0x60,
        (_, 0x1008_FF26) => 0xA6,
        (_, 0x1008_FF27) => 0xA7,
        // « Actualiser », sous ses deux noms.
        (_, 0x1008_FF29 | 0x1008_FF73) => 0xA8,
        _ => return None,
    };
    Some(Touche { ctrl, maj, alt, code })
}

/// Écrit une touche comme `ecrit` écrit le raccourci qui la désigne (« Ctrl+Maj+N », « Alt+← ») : ce que la recette
/// rend, sous Linux, d'un raccourci lu là où GTK le tient — GTK, lui, l'affiche à sa façon et dans la langue du
/// système (« Maj+Ctrl+N »).
#[cfg(any(target_os = "linux", test))]
pub fn ecrit_touche(touche: Touche, ctrl: &str, maj: &str) -> String {
    let nom = match touche.code {
        0x25 => "←".to_string(),
        0x26 => "↑".to_string(),
        0x27 => "→".to_string(),
        0x28 => "↓".to_string(),
        0xBC => ",".to_string(),
        0xBB => "=".to_string(),
        0xBD => "-".to_string(),
        0x0D => "Enter".to_string(),
        0x1B => "Escape".to_string(),
        0x70..=0x87 => format!("F{}", touche.code - 0x6F),
        0x30..=0x39 | 0x41..=0x5A => char::from(touche.code as u8).to_string(),
        autre => format!("0x{autre:02X}"),
    };
    let tenues = [(touche.ctrl, ctrl), (touche.alt, "Alt"), (touche.maj, maj)];
    tenues.iter().filter(|(tenue, _)| *tenue).map(|(_, nom)| nom.to_string()).chain([nom]).collect::<Vec<_>>().join("+")
}

/// Un élément de la barre de menus de la fenêtre, sous Windows et sous Linux.
#[derive(Clone, Debug, PartialEq)]
pub enum Piece {
    /// Un élément de la coque : son identifiant (`action_menu`), le texte qui le nomme (`textes.json`), son raccourci.
    Element(String, String, Option<String>),
    /// Un élément que la bibliothèque des menus fournit tout fait (annuler, copier, « À propos »…), et son texte.
    Fait(&'static str, &'static str),
    Filet,
}

/// La barre de menus de la fenêtre, rangée comme Windows range les siennes : pas de menu au nom de l'appli ni de
/// menu « Fenêtre » — « Fichier » porte ce qu'on crée (une opération, une conversation), la lecture des banques,
/// l'impression, les réglages, ce qui ouvre, ce qui ferme et ce qui quitte, « Affichage » ce qui change l'allure de
/// l'écran, « Aller » les écrans de Pécule (les mêmes que sur Mac, dans l'ordre de son menu), « Aide » le manuel
/// (F1, comme partout sous Windows), la mise à jour et l'« À propos ». Les éléments sont ceux du Mac, sous les
/// mêmes identifiants. Chaque menu : le texte de son titre, puis ses éléments.
pub fn barre_de_fenetre(ecrans: &[Ecran]) -> Vec<(&'static str, Vec<Piece>)> {
    let element = |id: &str, texte: &str, raccourci: Option<&str>| Piece::Element(id.to_string(), texte.to_string(), raccourci.map(str::to_string));
    let mut aller = vec![element("precedente", "back", Some("Alt+Left")), element("suivante", "forward", Some("Alt+Right"))];
    let mut famille = "";
    for ecran in ecrans {
        // Un filet entre deux familles, comme les titres du menu de l'appli.
        if ecran.famille != famille {
            aller.push(Piece::Filet);
            famille = &ecran.famille;
        }
        let raccourci = ecran.touche.as_ref().map(|chiffre| format!("CmdOrCtrl+{chiffre}"));
        aller.push(element(&element_d_ecran(&ecran.vers), &ecran.texte, raccourci.as_deref()));
    }
    vec![
        (
            "file",
            vec![
                element("operation", "newOperation", Some("CmdOrCtrl+N")),
                element("conversation", "newConversation", Some("CmdOrCtrl+Shift+N")),
                element("depot", "deposit", Some("CmdOrCtrl+O")),
                Piece::Filet,
                element("synchroniser", "sync", None),
                Piece::Filet,
                element("imprimer", "print", Some("CmdOrCtrl+P")),
                Piece::Filet,
                element("reglages", "settings", Some("CmdOrCtrl+,")),
                Piece::Filet,
                element("changer", "switch", None),
                Piece::Filet,
                // « Fermer la fenêtre » fait ce que fait sa croix : elle quitte, ou cache la fenêtre quand la personne
                // a choisi de garder Pécule ouvert (`zone.rs`).
                element("fermer", "close", Some("CmdOrCtrl+W")),
                element("quitter", "quit", Some("CmdOrCtrl+Q")),
            ],
        ),
        (
            "edit",
            vec![
                Piece::Fait("annuler", "undo"),
                Piece::Fait("retablir", "redo"),
                Piece::Filet,
                Piece::Fait("couper", "cut"),
                Piece::Fait("copier", "copy"),
                Piece::Fait("coller", "paste"),
                Piece::Fait("tout", "selectAll"),
                Piece::Filet,
                element("recherche", "find", Some("CmdOrCtrl+K")),
            ],
        ),
        (
            "viewPc",
            vec![
                element("recharger", "reload", Some("CmdOrCtrl+R")),
                Piece::Filet,
                element("zoom-reel", "zoomReset", Some("CmdOrCtrl+0")),
                element("zoom-plus", "zoomIn", Some("CmdOrCtrl+=")),
                element("zoom-moins", "zoomOut", Some("CmdOrCtrl+-")),
                Piece::Filet,
                element("assistant", "assistant", Some("CmdOrCtrl+J")),
                element("assistant-plein", "assistantFull", Some("CmdOrCtrl+Shift+J")),
                // Sans raccourci annoncé, comme sur Mac : celui que la page écoute (« Ctrl+\ ») ne se frappe pas d'un
                // geste sur un clavier français.
                element("replier", "rail", None),
                element("montants", "discreet", None),
                Piece::Filet,
                element("plein-ecran", "fullscreen", Some("F11")),
            ],
        ),
        ("go", aller),
        (
            "help",
            vec![
                element("manuel", "manual", Some("F1")),
                element("raccourcis", "shortcuts", None),
                Piece::Filet,
                element("oubli", "forgot", None),
                Piece::Filet,
                element("donnees", "dataFolder", None),
                element("journaux", "logs", None),
                Piece::Filet,
                element("site", "site", None),
                element("maj", "update", None),
                Piece::Filet,
                Piece::Fait("a-propos", "about"),
            ],
        ),
    ]
}

/// Les raccourcis que la page de Pécule écoute déjà (src/client/components/Shortcuts.tsx) : le menu les annonce, la
/// coque ne les lui prend pas — elle les jouerait à sa façon, pas à celle de la page (la recherche qui se referme
/// à la seconde frappe, l'assistant qui bascule).
#[cfg(any(windows, target_os = "linux", test))]
pub const ECOUTES_PAR_LA_PAGE: [&str; 3] = ["recherche", "assistant", "assistant-plein"];

/// Les touches que la coque prend à la page, sous Windows et sous Linux, et l'élément que chacune joue : les
/// raccourcis de la barre de menus, moins ceux que la page écoute, plus les touches du pavé numérique pour la taille
/// de l'affichage et « Ctrl + » tel qu'il se frappe sur un clavier où le signe plus demande Maj. Et deux touches
/// qu'on frappe d'habitude dans une fenêtre, que celle de Windows ne laisse plus à WebView2
/// (`sans_touches_de_navigateur`, main.rs) : « F5 » recharge, comme « Ctrl+R » ; « Ctrl+F » ouvre la recherche de
/// Pécule — celle d'un navigateur ne chercherait que dans ce que l'écran montre.
#[cfg(any(windows, target_os = "linux", test))]
pub fn raccourcis(barre: &[(&'static str, Vec<Piece>)]) -> Vec<(Touche, String)> {
    let elements = || barre.iter().flat_map(|(_, pieces)| pieces);
    let mut pris: Vec<(Touche, String)> = elements()
        .filter_map(|piece| match piece {
            Piece::Element(id, _, Some(raccourci)) if !ECOUTES_PAR_LA_PAGE.contains(&id.as_str()) => Some((touche(raccourci)?, id.clone())),
            _ => None,
        })
        .collect();
    let seule = |code: u16| Touche { ctrl: false, maj: false, alt: false, code };
    let ctrl = |code: u16, maj: bool| Touche { ctrl: true, maj, alt: false, code };
    // Pavé numérique : plus (0x6B), moins (0x6D), zéro (0x60) ; la touche « = + » avec Maj ; « F5 » (0x74) ; « F » ;
    // les touches « page précédente » (0xA6), « page suivante » (0xA7) et « actualiser » (0xA8) d'un clavier qui les
    // porte — la fenêtre ne les laisse plus à WebView2 (`sans_touches_de_navigateur`, main.rs).
    let de_plus = [
        (ctrl(0x6B, false), "zoom-plus"),
        (ctrl(0xBB, true), "zoom-plus"),
        (ctrl(0x6D, false), "zoom-moins"),
        (ctrl(0x60, false), "zoom-reel"),
        (seule(0x74), "recharger"),
        (ctrl(0x46, false), "recherche"),
        (seule(0xA6), "precedente"),
        (seule(0xA7), "suivante"),
        (seule(0xA8), "recharger"),
    ];
    for (touche, id) in de_plus {
        // Seulement pour un élément que la barre porte, et jamais à la place d'une touche déjà prise.
        let porte = elements().any(|piece| matches!(piece, Piece::Element(connu, _, _) if connu == id));
        if porte && !pris.iter().any(|(prise, _)| *prise == touche) {
            pris.push((touche, id.to_string()));
        }
    }
    pris
}

/// L'élément que joue une touche frappée dans la page, s'il y en a un : les modificateurs comptent tous — « AltGr »,
/// que Windows annonce comme Ctrl et Alt ensemble, écrit un signe et n'est le raccourci de rien.
#[cfg(any(windows, target_os = "linux", test))]
pub fn prise<'a>(raccourcis: &'a [(Touche, String)], frappee: Touche) -> Option<&'a str> {
    raccourcis.iter().find(|(touche, _)| *touche == frappee).map(|(_, id)| id.as_str())
}

/// Ce que le clavier de la personne change à la lecture d'un raccourci : la touche qui écrit « - », et si les chiffres
/// s'y écrivent avec « Maj ». Le clavier français fait les deux : « - » est sur la touche du « 6 », sans « Maj ».
#[cfg(any(windows, target_os = "linux", test))]
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Clavier {
    /// La touche qui écrit « - », et si c'est avec « Maj » ; rien si ce clavier ne l'écrit pas d'une seule touche.
    pub moins: Option<(u16, bool)>,
    /// Les chiffres s'écrivent avec « Maj ».
    pub chiffres_avec_maj: bool,
}

/// L'élément que joue une touche frappée, sur le clavier de la personne. Un raccourci se reconnaît à sa touche
/// (`prise`) — sauf là où ce clavier pose deux raccourcis du menu sur la même frappe : sur un clavier français, « - »
/// s'écrit par la touche du « 6 », et « Ctrl+- » y était « Ctrl+6 » — les factures s'ouvraient au lieu que
/// l'affichage se réduise (relevé le 06/12/2026 ; beaucoup d'applis ont ce défaut sur ce clavier). La frappe va au
/// signe que la touche écrit : « Ctrl+- » réduit l'affichage, comme le menu l'écrit. Et là où un chiffre s'écrit
/// avec « Maj », « Ctrl+Maj » et sa touche valent aussi le raccourci de ce chiffre — « Ctrl+6 » frappé à la lettre,
/// seul chemin au clavier de l'écran dont la touche écrit « - » —, à moins que cette frappe soit déjà un raccourci.
#[cfg(any(windows, target_os = "linux", test))]
pub fn prise_au_clavier<'a>(raccourcis: &'a [(Touche, String)], frappee: Touche, clavier: Clavier) -> Option<&'a str> {
    if (0x30..=0x39).contains(&frappee.code) && frappee.ctrl && !frappee.alt {
        if clavier.moins == Some((frappee.code, frappee.maj)) {
            if let Some(id) = prise(raccourcis, Touche { code: 0xBD, maj: false, ..frappee }) {
                return Some(id);
            }
        }
        if clavier.chiffres_avec_maj && frappee.maj {
            return prise(raccourcis, frappee).or_else(|| prise(raccourcis, Touche { maj: false, ..frappee }));
        }
    }
    prise(raccourcis, frappee)
}

/// La fenêtre de l'appli à qui vaut un geste de sa barre de menus, sous Windows — « Fermer la fenêtre », recharger,
/// le plein écran : celle qui est au premier plan, ou dont dépend ce qui y est (la recherche de WebView2, le dialogue
/// d'une page) ; à défaut celle que le fil de l'appli tient pour active, quand rien de l'appli n'est au premier
/// plan. Jamais la fenêtre d'un autre programme, et une poignée nulle ne désigne personne. Ce n'est pas à Tauri
/// qu'on le demande : il dit sans clavier une fenêtre dont la page l'a pris — c'est-à-dire presque toujours —, et
/// « Fermer la fenêtre », devant un document, fermait Pécule derrière lui (relevé le 06/12/2026).
#[cfg(any(windows, test))]
pub fn fenetre_devant<'a>(premier_plan: isize, active: isize, fenetres: &'a [(String, isize)]) -> Option<&'a str> {
    [premier_plan, active].into_iter().filter(|poignee| *poignee != 0).find_map(|poignee| fenetres.iter().find(|(_, tenue)| *tenue == poignee).map(|(label, _)| label.as_str()))
}

/// La fenêtre de l'appli à qui vaut un geste de sa barre de menus, sous Linux : la dernière que le bureau a mise
/// devant, si elle est toujours là et montrée. Personne sinon — aucune ne l'a encore été, ou celle-là s'est fermée
/// sans qu'une autre lui succède : c'est à l'appelant de dire ce qu'il fait alors (la fenêtre de Pécule).
#[cfg(any(target_os = "linux", test))]
pub fn derniere_devant<'a>(derniere: Option<&str>, montrees: &'a [String]) -> Option<&'a str> {
    let derniere = derniere?;
    montrees.iter().map(String::as_str).find(|label| *label == derniere)
}

/// Ce qu'une fenêtre de document, ou celle de la banque, prend à sa page sous Windows : les raccourcis de ce que sa
/// barre de menus fait pour elle seule — « Fermer la fenêtre », et le plein écran, d'où l'on revient par la touche
/// qui y mène. Tout le reste est à la page : chercher dans un document, l'imprimer, le lire à une autre taille.
#[cfg(any(windows, target_os = "linux", test))]
pub fn prise_ailleurs<'a>(raccourcis: &'a [(Touche, String)], frappee: Touche, clavier: Clavier) -> Option<&'a str> {
    prise_au_clavier(raccourcis, frappee, clavier).filter(|id| matches!(*id, "fermer" | "plein-ecran"))
}

/// Ce que le menu du clic droit garde, sous Windows, de ce que WebView2 y met : ce qui touche au texte, à un lien ou
/// à une image qu'on copie. Le nom est celui que WebView2 donne à l'élément, le même dans toutes les langues. Le
/// reste est d'un navigateur — page précédente, actualiser, enregistrer sous, imprimer, partager, chercher sur le
/// web, inspecter — : l'appli a ses menus pour ce qui a un sens chez elle. Un nom que la coque ne connaît pas n'est
/// pas gardé : une version de WebView2 n'ajoute rien au menu de Pécule d'elle-même.
#[cfg(any(windows, target_os = "linux", test))]
const GARDES_AU_CLIC_DROIT: [&str; 14] =
    ["undo", "redo", "cut", "copy", "paste", "pasteAsPlainText", "pasteAndMatchStyle", "selectAll", "spellCheck", "emoji", "copyLink", "copyLinkLocation", "copyImage", "copyImageLocation"];

/// Sous Linux, WebKitGTK ne nomme pas les éléments de son menu : chacun dit le geste qu'il porte, que la coque
/// écrit sous le nom que WebView2 donne au même geste (`linux::nom_du_geste`) — la liste de ce qui reste est donc
/// la même. S'y ajoute « Supprimer », qui touche au texte et n'existe que dans ce menu-là. Ses sous-menus de
/// saisie — les méthodes de saisie, « Insérer un caractère de contrôle Unicode », que WebKitGTK met dans tout
/// champ (relevé le 09/12/2026) — n'y sont pas : ce n'est pas ce qu'on attend du champ d'un montant ou d'un nom.
#[cfg(any(target_os = "linux", test))]
const GARDES_DE_PLUS_SOUS_GTK: [&str; 1] = ["delete"];

/// Les éléments que garde le menu du clic droit, par leur rang dans celui du moteur — chacun dit son nom, ou
/// qu'il est un filet. Un filet ne reste qu'entre deux éléments gardés : ni en tête, ni en fin, ni doublé. Rien
/// de gardé : il n'y a pas de menu à montrer.
#[cfg(any(windows, target_os = "linux", test))]
fn gardes_parmi(elements: &[(String, bool)], garde: impl Fn(&str) -> bool) -> Vec<usize> {
    let mut gardes: Vec<usize> = Vec::new();
    let mut filet: Option<usize> = None;
    for (rang, (nom, est_filet)) in elements.iter().enumerate() {
        if *est_filet {
            // Un filet attend l'élément gardé qui le suivra, et ne compte qu'après un élément gardé.
            if !gardes.is_empty() && filet.is_none() {
                filet = Some(rang);
            }
        } else if garde(nom) {
            gardes.extend(filet.take());
            gardes.push(rang);
        }
    }
    gardes
}

/// Ce que garde le menu du clic droit de WebView2, par rang.
#[cfg(any(windows, test))]
pub fn clic_droit(elements: &[(String, bool)]) -> Vec<usize> {
    gardes_parmi(elements, |nom| GARDES_AU_CLIC_DROIT.contains(&nom))
}

/// Ce que garde le menu du clic droit de WebKitGTK, par rang.
#[cfg(any(target_os = "linux", test))]
pub fn clic_droit_gtk(elements: &[(String, bool)]) -> Vec<usize> {
    gardes_parmi(elements, |nom| GARDES_AU_CLIC_DROIT.contains(&nom) || GARDES_DE_PLUS_SOUS_GTK.contains(&nom))
}

/// Donne à chaque texte d'un menu sa lettre d'accès — celle que Windows souligne et que « Alt » puis la lettre
/// choisit : la première lettre sans accent du texte qu'aucun autre texte du même menu n'a prise. Un « & » du texte
/// est doublé, pour rester un signe. Un texte dont toutes les lettres sont prises reste sans lettre.
pub fn avec_lettres(textes: &[String]) -> Vec<String> {
    let mut prises: Vec<char> = Vec::new();
    textes
        .iter()
        .map(|texte| {
            let libre = texte.char_indices().find(|(_, signe)| signe.is_ascii_alphabetic() && !prises.contains(&signe.to_ascii_lowercase()));
            let double = |part: &str| part.replace('&', "&&");
            match libre {
                Some((rang, signe)) => {
                    prises.push(signe.to_ascii_lowercase());
                    format!("{}&{}", double(&texte[..rang]), double(&texte[rang..]))
                }
                None => double(texte),
            }
        })
        .collect()
}

/// Un texte de menu tel que GTK le tient (« A_ller », un « _ » du texte doublé), rendu à la façon de la coque
/// (« A&ller », un « & » du texte doublé) : `lettre_de` y lit sa lettre d'accès.
#[cfg(any(target_os = "linux", test))]
pub fn de_gtk(texte: &str) -> String {
    let (mut rendu, mut signes) = (String::with_capacity(texte.len()), texte.chars().peekable());
    while let Some(signe) = signes.next() {
        match signe {
            '&' => rendu.push_str("&&"),
            '_' if signes.peek() == Some(&'_') => {
                signes.next();
                rendu.push('_');
            }
            '_' => rendu.push('&'),
            autre => rendu.push(autre),
        }
    }
    rendu
}

/// La lettre d'accès d'un texte tel que Windows le tient (« A&ller » : « l »), et ce texte sans elle.
#[cfg(any(windows, target_os = "linux", test))]
pub fn lettre_de(texte: &str) -> (String, Option<char>) {
    let (mut nu, mut lettre, mut signes) = (String::new(), None, texte.chars().peekable());
    while let Some(signe) = signes.next() {
        if signe != '&' {
            nu.push(signe);
        } else if let Some(suivant) = signes.next() {
            if suivant != '&' && lettre.is_none() {
                lettre = Some(suivant.to_ascii_lowercase());
            }
            nu.push(suivant);
        }
    }
    (nu, lettre)
}

/// Ce que la coque fait jouer à la page pour lui dire une demande du menu : un évènement, que le composant qui sait
/// faire le geste retient. Personne ne l'a retenu — la page d'un Pécule d'avant ce menu, un écran sans coquille — :
/// pour un écran, la fenêtre y va par son adresse ; pour le reste, rien.
pub fn script(demande: &str) -> String {
    let repli = demande.strip_prefix("aller:").map(|vers| format!("location.assign({})", json!(vers))).unwrap_or_default();
    format!("(()=>{{const e=new CustomEvent('pecule-menu',{{detail:{},cancelable:true}});if(window.dispatchEvent(e)){{{repli}}}}})()", json!(demande))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    #[test]
    fn le_menu_aller_porte_des_ecrans_que_la_coque_sait_nommer() {
        let ecrans = ecrans();
        assert!(ecrans.len() >= 10, "le fichier des écrans se lit");
        let textes: HashMap<String, HashMap<String, String>> = serde_json::from_str(include_str!("../textes.json")).unwrap();
        for ecran in &ecrans {
            assert!(textes["fr"].contains_key(&ecran.texte), "{} n'a pas de texte", ecran.texte);
            assert!(ecran.vers.starts_with('/') && !ecran.vers.starts_with("//"), "{} n'est pas un chemin de Pécule", ecran.vers);
            // Un écran que le foyer peut retirer ne porte pas de raccourci : il se retrouverait grisé.
            assert!(ecran.touche.is_none() || ecran.module.is_none(), "{} porte un raccourci et peut être retiré", ecran.vers);
        }
        assert_eq!(ecrans[0].vers, "/");
        let touches: Vec<&String> = ecrans.iter().filter_map(|e| e.touche.as_ref()).collect();
        assert!(touches.iter().all(|t| t.len() == 1 && t.chars().all(|c| ('1'..='9').contains(&c))));
        assert!(touches.iter().enumerate().all(|(rang, t)| !touches[..rang].contains(t)), "un raccourci ne sert qu'un écran");
    }

    #[test]
    fn ne_propose_les_ecrans_que_devant_un_pecule_et_grise_ceux_que_le_foyer_a_retires() {
        let ecrans = ecrans();
        let aucun: Vec<String> = Vec::new();
        let crypto = vec!["crypto".to_string()];
        // Devant un Pécule : tout, sauf ce que le foyer a retiré.
        assert_eq!(offert("aller:/budget", true, &aucun, &ecrans), Some(true));
        assert_eq!(offert("aller:/patrimoine/crypto", true, &aucun, &ecrans), Some(true));
        assert_eq!(offert("aller:/patrimoine/crypto", true, &crypto, &ecrans), Some(false));
        assert_eq!(offert("aller:/patrimoine", true, &crypto, &ecrans), Some(true));
        assert_eq!(offert("recherche", true, &crypto, &ecrans), Some(true));
        // Hors d'un Pécule (écran de démarrage, choix du lieu) : rien de ce qui parle à sa page.
        for id in ["aller:/", "aller:/budget", "reglages", "manuel", "recherche", "assistant", "assistant-plein", "replier", "montants", "raccourcis", "operation", "conversation", "synchroniser", "depot", "imprimer"] {
            assert_eq!(offert(id, false, &aucun, &ecrans), Some(false), "{id}");
            assert_eq!(offert(id, true, &aucun, &ecrans), Some(true), "{id}");
        }
        // Un geste que la page n'a pas nommé — saisir une opération sans compte tenu à la main — est grisé, lui seul.
        let sans_saisie = retires("", "conversation,synchroniser,depot", &ecrans);
        assert_eq!(offert("operation", true, &sans_saisie, &ecrans), Some(false));
        assert_eq!(offert("conversation", true, &sans_saisie, &ecrans), Some(true));
        assert_eq!(offert("aller:/operations", true, &sans_saisie, &ecrans), Some(true));
        // La page d'un Pécule d'avant ces gestes n'en nomme aucun : aucun ne s'offre, le reste si.
        let d_avant = retires("crypto", "", &ecrans);
        for id in QUE_LA_PAGE_NOMME {
            assert_eq!(offert(id, true, &d_avant, &ecrans), Some(false), "{id}");
            assert!(A_LA_PAGE.contains(&id), "{id} : un geste que la page nomme lui est demandé");
        }
        for id in ["recherche", "assistant", "reglages", "aller:/budget", "imprimer"] {
            assert_eq!(offert(id, true, &d_avant, &ecrans), Some(true), "{id}");
        }
        // Imprimer est le geste de la coque : la page n'a rien à en dire.
        assert_eq!(offert("imprimer", true, &vec!["imprimer".to_string()], &ecrans), Some(true));
        assert_eq!(demande("imprimer"), None);
        // Ce qui est le geste de la coque ne dépend pas de la page.
        for id in ["quitter", "maj", "changer", "recharger", "zoom-plus", "oubli", "donnees", "journaux", "site"] {
            assert_eq!(offert(id, false, &aucun, &ecrans), None, "{id}");
            assert_eq!(demande(id), None, "{id}");
        }
    }

    #[test]
    fn ne_retient_des_ecrans_retires_que_ceux_que_le_menu_connait_et_des_gestes_que_ceux_que_la_page_nomme() {
        let ecrans = ecrans();
        let tous = "operation,conversation,synchroniser,depot";
        assert_eq!(retires("", tous, &ecrans), Vec::<String>::new());
        assert_eq!(retires("crypto", tous, &ecrans), vec!["crypto"]);
        // Dans l'ordre du menu, une fois chacun, sans ce qui n'est pas un écran facultatif.
        assert_eq!(retires("retraite,crypto,crypto,budget,../ailleurs,", tous, &ecrans), vec!["crypto", "retraite"]);
        assert_eq!(retires("Crypto, impots", tous, &ecrans), Vec::<String>::new());
        // Un geste ne se retire pas par `sans` : il s'offre s'il est nommé, quel que soit l'ordre, et rien d'autre
        // ne se nomme ainsi.
        assert_eq!(retires("operation,crypto,recherche,imprimer", "synchroniser,recherche,conversation,", &ecrans), vec!["crypto", "operation", "depot"]);
        // Rien de dit — pas encore, ou un Pécule d'avant ces gestes — : aucun.
        assert_eq!(retires("", "", &ecrans), vec!["operation", "conversation", "synchroniser", "depot"]);
        assert_eq!(retires("", "Operation, conversation", &ecrans), vec!["operation", "conversation", "synchroniser", "depot"]);
        // Un Pécule en ligne de la 1.109.0, qui ne connaît pas le dépôt : lui seul est grisé.
        assert_eq!(retires("", "operation,conversation,synchroniser", &ecrans), vec!["depot"]);
    }

    #[test]
    fn le_menu_du_dock_porte_la_recherche_une_conversation_les_ecrans_courants_et_la_synchronisation() {
        let ecrans = ecrans();
        let menu = du_dock(&ecrans);
        let ids: Vec<&str> = menu.iter().map(|e| e.as_ref().map_or("—", |(id, _)| id.as_str())).collect();
        assert_eq!(ids, ["recherche", "conversation", "—", "aller:/", "aller:/operations", "aller:/mois", "aller:/budget", "aller:/soldes", "—", "synchroniser"]);
        let textes: HashMap<String, HashMap<String, String>> = serde_json::from_str(include_str!("../textes.json")).unwrap();
        let aucun: Vec<String> = Vec::new();
        for (id, texte) in menu.iter().flatten() {
            // Chacun a son texte, parle à la page de Pécule — grisé hors d'elle —, et rien n'y dépend d'un écran facultatif.
            assert!(textes["fr"].contains_key(texte), "{texte} n'a pas de texte");
            assert!(demande(id).is_some(), "{id}");
            assert_eq!(offert(id, false, &aucun, &ecrans), Some(false), "{id}");
            assert_eq!(offert(id, true, &vec!["crypto".to_string(), "retraite".to_string(), "operation".to_string()], &ecrans), Some(true), "{id}");
        }
    }

    #[test]
    fn lit_les_raccourcis_de_la_barre_de_menus() {
        let t = |ctrl, maj, alt, code| Some(Touche { ctrl, maj, alt, code });
        assert_eq!(touche("CmdOrCtrl+1"), t(true, false, false, 0x31));
        assert_eq!(touche("CmdOrCtrl+,"), t(true, false, false, 0xBC));
        assert_eq!(touche("CmdOrCtrl+="), t(true, false, false, 0xBB));
        assert_eq!(touche("CmdOrCtrl+-"), t(true, false, false, 0xBD));
        assert_eq!(touche("CmdOrCtrl+Shift+J"), t(true, true, false, 0x4A));
        assert_eq!(touche("Alt+Left"), t(false, false, true, 0x25));
        assert_eq!(touche("F1"), t(false, false, false, 0x70));
        assert_eq!(touche("F11"), t(false, false, false, 0x7A));
        assert_eq!(touche("Ctrl+Shift+J"), touche("CmdOrCtrl+Shift+J"));
        assert_eq!(touche("Ctrl+q"), t(true, false, false, 0x51));
        assert_eq!(touche("Escape"), t(false, false, false, 0x1B));
        assert_eq!(touche("Alt+L"), t(false, false, true, 0x4C));
        // Ce qui n'est pas un raccourci de la barre.
        for illisible in ["", "Ctrl", "Ctrl+", "Hyper+K", "F0", "F25", "Ctrl+Entrée", "K+Ctrl"] {
            assert_eq!(touche(illisible), None, "{illisible}");
        }
    }

    #[test]
    fn ecrit_un_raccourci_dans_la_langue_de_la_personne() {
        assert_eq!(ecrit("CmdOrCtrl+Shift+J", "Ctrl", "Maj"), "Ctrl+Maj+J");
        assert_eq!(ecrit("CmdOrCtrl+Shift+J", "Strg", "Umschalt"), "Strg+Umschalt+J");
        assert_eq!(ecrit("CmdOrCtrl+,", "Ctrl", "Maj"), "Ctrl+,");
        assert_eq!(ecrit("CmdOrCtrl+=", "Ctrl", "Maj"), "Ctrl+=");
        assert_eq!(ecrit("CmdOrCtrl+-", "Ctrl", "Maj"), "Ctrl+-");
        assert_eq!(ecrit("Alt+Left", "Ctrl", "Maj"), "Alt+←");
        assert_eq!(ecrit("Alt+Right", "Ctrl", "Maj"), "Alt+→");
        assert_eq!(ecrit("F11", "Ctrl", "Maj"), "F11");
        // Chaque raccourci de la barre s'écrit, sans rien garder du nom que lui donne la bibliothèque des menus.
        for (_, pieces) in barre_de_fenetre(&ecrans()) {
            for piece in pieces {
                if let Piece::Element(id, _, Some(raccourci)) = piece {
                    let ecrit = ecrit(&raccourci, "Ctrl", "Maj");
                    assert!(!ecrit.contains("CmdOrCtrl") && !ecrit.contains("Shift") && !ecrit.contains("Left") && !ecrit.contains("Right"), "{id} : {ecrit}");
                }
            }
        }
    }

    #[test]
    fn la_barre_de_la_fenetre_porte_les_ecrans_et_les_gestes_du_mac() {
        let ecrans = ecrans();
        let barre = barre_de_fenetre(&ecrans);
        assert_eq!(barre.iter().map(|(titre, _)| *titre).collect::<Vec<_>>(), ["file", "edit", "viewPc", "go", "help"]);
        let textes: HashMap<String, HashMap<String, String>> = serde_json::from_str(include_str!("../textes.json")).unwrap();
        let elements: Vec<(&String, &String, &Option<String>)> = barre.iter().flat_map(|(_, p)| p).filter_map(|p| if let Piece::Element(id, texte, raccourci) = p { Some((id, texte, raccourci)) } else { None }).collect();
        // Chaque titre et chaque élément a son texte, et un raccourci écrit se lit.
        for cle in barre.iter().map(|(titre, _)| titre.to_string()).chain(elements.iter().map(|(_, texte, _)| texte.to_string())) {
            assert!(textes["fr"].contains_key(&cle), "{cle} n'a pas de texte");
        }
        for (id, _, raccourci) in &elements {
            assert!(raccourci.as_ref().is_none_or(|r| touche(r).is_some()), "le raccourci de {id} ne se lit pas");
        }
        // Un identifiant ne sert qu'un élément.
        assert!(elements.iter().enumerate().all(|(rang, (id, _, _))| !elements[..rang].iter().any(|(autre, _, _)| autre == id)));
        // Tout ce qui parle à la page sur Mac est là, et chaque écran du menu « Aller ».
        for id in A_LA_PAGE.iter().chain(&DEVANT_PECULE) {
            assert!(elements.iter().any(|(connu, _, _)| connu == id), "{id} manque à la barre de la fenêtre");
        }
        // « Fichier » finit par ce qui ferme la fenêtre, puis ce qui quitte.
        let fichier: Vec<&str> = barre[0].1.iter().filter_map(|p| if let Piece::Element(id, _, _) = p { Some(id.as_str()) } else { None }).collect();
        assert_eq!(fichier, ["operation", "conversation", "depot", "synchroniser", "imprimer", "reglages", "changer", "fermer", "quitter"]);
        let aller = &barre[3].1;
        assert_eq!(aller.iter().filter(|p| matches!(p, Piece::Element(id, _, _) if id.starts_with("aller:"))).count(), ecrans.len());
        assert_eq!(aller.iter().filter(|p| **p == Piece::Filet).count(), 5);
        assert!(matches!(&aller[0], Piece::Element(id, _, Some(r)) if id == "precedente" && r == "Alt+Left"));
        // Un menu ne commence ni ne finit par un filet, et n'en porte pas deux de suite.
        for (titre, pieces) in &barre {
            assert!(pieces.first() != Some(&Piece::Filet) && pieces.last() != Some(&Piece::Filet), "{titre}");
            assert!(pieces.windows(2).all(|deux| deux[0] != Piece::Filet || deux[1] != Piece::Filet), "{titre}");
        }
    }

    #[test]
    fn ne_prend_a_la_page_que_les_touches_de_la_barre_qu_elle_n_ecoute_pas() {
        let pris = raccourcis(&barre_de_fenetre(&ecrans()));
        let frappe = |raccourci: &str| prise(&pris, touche(raccourci).unwrap());
        assert_eq!(frappe("Ctrl+1"), Some("aller:/"));
        assert_eq!(frappe("Ctrl+2"), Some("aller:/operations"));
        assert_eq!(frappe("Ctrl+9"), Some("aller:/echeancier"));
        assert_eq!(frappe("Ctrl+,"), Some("reglages"));
        assert_eq!(frappe("Ctrl+Q"), Some("quitter"));
        assert_eq!(frappe("Ctrl+W"), Some("fermer"));
        assert_eq!(frappe("Ctrl+N"), Some("operation"));
        assert_eq!(frappe("Ctrl+Shift+N"), Some("conversation"));
        assert_eq!(frappe("Ctrl+P"), Some("imprimer"));
        assert_eq!(frappe("Ctrl+R"), Some("recharger"));
        // « F5 » et « Ctrl+F », que la fenêtre ne laisse plus à WebView2 : recharger, et la recherche de Pécule.
        assert_eq!(frappe("F5"), Some("recharger"));
        assert_eq!(frappe("Ctrl+F"), Some("recherche"));
        assert_eq!(frappe("Ctrl+0"), Some("zoom-reel"));
        assert_eq!(frappe("Ctrl+="), Some("zoom-plus"));
        assert_eq!(frappe("Ctrl+Shift+="), Some("zoom-plus"));
        assert_eq!(frappe("Ctrl+-"), Some("zoom-moins"));
        assert_eq!(frappe("F1"), Some("manuel"));
        assert_eq!(frappe("F11"), Some("plein-ecran"));
        assert_eq!(frappe("Alt+Left"), Some("precedente"));
        // Les touches de navigation d'un clavier qui les porte : la coque les joue, WebView2 ne les reçoit plus.
        assert_eq!(frappe("BrowserBack"), Some("precedente"));
        assert_eq!(frappe("BrowserForward"), Some("suivante"));
        assert_eq!(frappe("BrowserRefresh"), Some("recharger"));
        // Le pavé numérique, pour la taille de l'affichage.
        assert_eq!(prise(&pris, Touche { ctrl: true, maj: false, alt: false, code: 0x6B }), Some("zoom-plus"));
        assert_eq!(prise(&pris, Touche { ctrl: true, maj: false, alt: false, code: 0x6D }), Some("zoom-moins"));
        assert_eq!(prise(&pris, Touche { ctrl: true, maj: false, alt: false, code: 0x60 }), Some("zoom-reel"));
        // Sur le clavier de la personne. Un clavier américain écrit « - » par sa touche, les chiffres sans « Maj » :
        // rien ne change. Un clavier français écrit « - » par la touche du « 6 » : « Ctrl+- » réduit l'affichage,
        // « Ctrl+Maj » et la touche d'un chiffre — le chiffre, frappé à la lettre — ouvre son écran.
        let lue = |ecrit: &str, clavier: Clavier| prise_au_clavier(&pris, touche(ecrit).unwrap(), clavier);
        let americain = Clavier { moins: Some((0xBD, false)), chiffres_avec_maj: false };
        let francais = Clavier { moins: Some((0x36, false)), chiffres_avec_maj: true };
        let sixieme = frappe("Ctrl+6").expect("le sixième écran a son raccourci");
        assert!(sixieme.starts_with("aller:"), "{sixieme}");
        assert_eq!(lue("Ctrl+6", americain), Some(sixieme));
        assert_eq!(lue("Ctrl+-", americain), Some("zoom-moins"));
        assert_eq!(lue("Ctrl+Shift+6", americain), None);
        assert_eq!(lue("Ctrl+6", francais), Some("zoom-moins"));
        assert_eq!(lue("Ctrl+Shift+6", francais), Some(sixieme));
        assert_eq!(lue("Ctrl+1", francais), frappe("Ctrl+1"));
        assert_eq!(lue("Ctrl+Shift+1", francais), frappe("Ctrl+1"));
        assert_eq!(lue("Ctrl+0", francais), Some("zoom-reel"));
        assert_eq!(lue("Ctrl+Shift+0", francais), Some("zoom-reel"));
        // Le pavé numérique et les raccourcis qui portent déjà « Maj » ne changent pas ; « AltGr » n'est toujours rien.
        assert_eq!(prise_au_clavier(&pris, Touche { ctrl: true, maj: false, alt: false, code: 0x6D }, francais), Some("zoom-moins"));
        assert_eq!(lue("Ctrl+Shift+N", francais), Some("conversation"));
        assert_eq!(prise_au_clavier(&pris, Touche { ctrl: true, maj: false, alt: true, code: 0x36 }, francais), None);
        // Un clavier dont on ne sait rien : la touche seule, comme avant.
        assert_eq!(lue("Ctrl+6", Clavier::default()), Some(sixieme));
        // Ce que la page écoute lui reste : la recherche, l'assistant.
        for raccourci in ["Ctrl+K", "Ctrl+J", "Ctrl+Shift+J"] {
            assert_eq!(frappe(raccourci), None, "{raccourci}");
        }
        // Les modificateurs comptent tous : « AltGr » (Ctrl et Alt) écrit un signe, il n'ouvre pas un écran ; et
        // une touche seule, ou ce que la page édite, n'est à personne.
        assert_eq!(prise(&pris, Touche { ctrl: true, maj: false, alt: true, code: 0x31 }), None);
        assert_eq!(prise(&pris, Touche { ctrl: true, maj: true, alt: false, code: 0x31 }), None);
        // « Ctrl+O » est à la barre : « Déposer un document… ».
        assert_eq!(frappe("Ctrl+O"), Some("depot"));
        for raccourci in ["Ctrl+C", "Ctrl+V", "Ctrl+Z", "Ctrl+A", "Ctrl+S", "Ctrl+G", "Ctrl+Shift+P", "Alt+F4", "F3", "F12"] {
            assert_eq!(frappe(raccourci), None, "{raccourci}");
        }
        // Une touche ne joue qu'un élément.
        assert!(pris.iter().enumerate().all(|(rang, (touche, _))| !pris[..rang].iter().any(|(autre, _)| autre == touche)));
    }

    #[test]
    fn seule_la_touche_d_une_lettre_ouvre_un_menu_avec_alt() {
        let alt = |code: u16| lettre_d_acces(Touche { ctrl: false, maj: false, alt: true, code });
        // « Alt+F », « Alt+A » : la lettre que le menu souligne.
        assert_eq!(alt(0x46), Some('f'));
        assert_eq!(alt(0x41), Some('a'));
        assert_eq!(alt(0x5A), Some('z'));
        // « Alt » et les chiffres du pavé numérique écrivent un signe (« Alt+144 » : É) : leurs codes, 0x61 à 0x69,
        // sont ceux des caractères « a » à « i », pas ceux de ces lettres.
        for code in 0x60..=0x69 {
            assert_eq!(alt(code), None, "pavé numérique {code:#x}");
        }
        // « Alt+F4 » ferme la fenêtre : 0x73 est aussi le caractère « s ». Ni une touche de fonction, ni un chiffre,
        // ni une flèche ne désignent un menu.
        for code in [0x70, 0x73, 0x76, 0x7A, 0x31, 0x25, 0x20, 0x0D] {
            assert_eq!(alt(code), None, "{code:#x}");
        }
        // « Alt » seul avec la lettre : « AltGr » (Ctrl et Alt) écrit un signe, « Alt+Maj » change de clavier.
        assert_eq!(lettre_d_acces(Touche { ctrl: true, maj: false, alt: true, code: 0x45 }), None);
        assert_eq!(lettre_d_acces(Touche { ctrl: false, maj: true, alt: true, code: 0x46 }), None);
        assert_eq!(lettre_d_acces(Touche { ctrl: false, maj: false, alt: false, code: 0x46 }), None);
    }

    #[test]
    fn ne_garde_du_clic_droit_que_ce_qui_touche_au_texte() {
        let menu = |noms: &[&str]| noms.iter().map(|nom| (nom.to_string(), *nom == "-")).collect::<Vec<_>>();
        let gardes = |noms: &[&str]| clic_droit(&menu(noms)).into_iter().map(|rang| noms[rang].to_string()).collect::<Vec<_>>();
        // Sur le fond d'une page : rien que d'un navigateur. Il n'y a pas de menu.
        assert!(gardes(&["back", "forward", "reload", "-", "saveAs", "print", "-", "share", "-", "inspectElement"]).is_empty());
        // Sur un texte choisi : copier, sans la recherche sur le web ni l'impression.
        assert_eq!(gardes(&["copy", "-", "searchWeb", "print", "-", "inspectElement"]), ["copy"]);
        // Dans un champ de saisie : tout ce qui touche au texte, et un seul filet entre deux groupes gardés.
        assert_eq!(gardes(&["emoji", "-", "undo", "redo", "-", "cut", "copy", "paste", "pasteAsPlainText", "selectAll", "-", "print", "-", "-", "inspectElement"]), ["emoji", "-", "undo", "redo", "-", "cut", "copy", "paste", "pasteAsPlainText", "selectAll"]);
        // Les filets ne restent ni en tête, ni doublés quand ce qui les séparait est retiré.
        assert_eq!(gardes(&["-", "back", "-", "copy", "-", "print", "-", "share", "-", "selectAll", "-"]), ["copy", "-", "selectAll"]);
        // Sur un lien, sur une image : les copier, pas les ouvrir ailleurs ni les enregistrer.
        assert_eq!(gardes(&["openLinkInNewWindow", "saveLinkAs", "copyLink", "-", "copyImage", "saveImageAs", "-", "inspectElement"]), ["copyLink", "-", "copyImage"]);
        // Un nom que la coque ne connaît pas n'entre pas dans le menu de Pécule.
        assert!(gardes(&["readAloud", "translate", "extension", "custom", "other"]).is_empty());
        assert!(gardes(&[]).is_empty());
        // Sous Linux, les menus que WebKitGTK propose (relevés le 09/12/2026), sous les noms que la coque donne à
        // ses gestes : rien sur le fond d'une page ; dans un champ, ce qui touche au texte — « Supprimer » compris,
        // que WebView2 n'a pas —, sans les caractères de contrôle ni l'inspecteur.
        let gardes_gtk = |noms: &[&str]| clic_droit_gtk(&menu(noms)).into_iter().map(|rang| noms[rang].to_string()).collect::<Vec<_>>();
        assert!(gardes_gtk(&["back", "forward", "stop", "reload", "-", "inspectElement"]).is_empty());
        assert_eq!(gardes_gtk(&["cut", "copy", "paste", "delete", "-", "selectAll", "emoji", "-", "unicode", "-", "inspectElement"]), ["cut", "copy", "paste", "delete", "-", "selectAll", "emoji"]);
        assert_eq!(gardes_gtk(&["openLink", "openLinkInNewWindow", "saveLinkAs", "copyLinkLocation", "-", "openImageInNewWindow", "saveImageAs", "copyImage", "copyImageLocation"]), ["copyLinkLocation", "-", "copyImage", "copyImageLocation"]);
        assert!(gardes_gtk(&["inputMethods", "unicode", "font", "other"]).is_empty());
        assert!(gardes(&["delete"]).is_empty());
    }

    #[test]
    fn donne_a_chaque_texte_d_un_menu_sa_lettre_d_acces() {
        let textes = |liste: &[&str]| liste.iter().map(|t| t.to_string()).collect::<Vec<_>>();
        assert_eq!(avec_lettres(&textes(&["Fichier", "Édition", "Affichage", "Aller", "Aide"])), ["&Fichier", "É&dition", "&Affichage", "A&ller", "A&ide"]);
        // Une lettre ne sert qu'un texte, sans égard à la casse ; un « & » du texte reste un signe.
        assert_eq!(avec_lettres(&textes(&["Aa", "aA", "A & a", "a"])), ["&Aa", "aA", "A && a", "a"]);
        assert_eq!(avec_lettres(&textes(&["R&D", "Rd"])), ["&R&&D", "R&d"]);
        assert_eq!(avec_lettres(&textes(&["…", ""])), ["…", ""]);
        // Dans chaque langue, chaque menu de la barre a sa lettre, et elle ne sert qu'à lui.
        let fichier: HashMap<String, HashMap<String, String>> = serde_json::from_str(include_str!("../textes.json")).unwrap();
        let barre = barre_de_fenetre(&ecrans());
        for (langue, mots) in &fichier {
            let titres = avec_lettres(&barre.iter().map(|(titre, _)| mots[*titre].split("##").next().unwrap().to_string()).collect::<Vec<_>>());
            let lettres: Vec<char> = titres.iter().filter_map(|t| lettre_de(t).1).collect();
            assert_eq!(lettres.len(), barre.len(), "{langue} : {titres:?}");
            assert!(lettres.iter().enumerate().all(|(rang, l)| !lettres[..rang].contains(l)), "{langue} : {titres:?}");
        }
        assert_eq!(lettre_de("A&ller"), ("Aller".to_string(), Some('l')));
        assert_eq!(lettre_de("R && D"), ("R & D".to_string(), None));
        assert_eq!(lettre_de("&R&&D"), ("R&D".to_string(), Some('r')));
        assert_eq!(lettre_de("Recharger"), ("Recharger".to_string(), None));
    }

    #[test]
    fn lit_un_texte_de_menu_tel_que_gtk_le_tient() {
        // GTK souligne par « _ » et double un « _ » du texte ; la coque écrit « & » et double un « & » du texte.
        assert_eq!(de_gtk("A_ller"), "A&ller");
        assert_eq!(de_gtk("R & D"), "R && D");
        assert_eq!(de_gtk("a__b _c"), "a_b &c");
        assert_eq!(de_gtk("Recharger"), "Recharger");
        assert_eq!(lettre_de(&de_gtk("_Fichier")), ("Fichier".to_string(), Some('f')));
        assert_eq!(lettre_de(&de_gtk("R & _D")), ("R & D".to_string(), Some('d')));
        // Ce que la coque donne à la bibliothèque des menus revient tel quel de GTK : chaque texte de la barre, dans
        // chaque langue, par la conversion que la bibliothèque fait à l'aller (« & » en « _ », « && » en « & »,
        // « _ » en « __ »).
        let vers_gtk = |texte: &str| {
            let (mut rendu, mut signes) = (String::new(), texte.chars().peekable());
            while let Some(signe) = signes.next() {
                match signe {
                    '_' => rendu.push_str("__"),
                    '&' if signes.peek() == Some(&'&') => {
                        signes.next();
                        rendu.push('&');
                    }
                    '&' => rendu.push('_'),
                    autre => rendu.push(autre),
                }
            }
            rendu
        };
        for texte in ["&Fichier", "A&ller", "&R&&D", "Taille_réelle", "…"] {
            assert_eq!(de_gtk(&vers_gtk(texte)), texte);
        }
    }

    #[test]
    fn une_touche_de_gdk_se_lit_dans_les_codes_de_la_barre() {
        let barre = barre_de_fenetre(&ecrans());
        // Chaque touche que la coque prend à la page a son signe chez GDK, et se relit telle quelle : c'est par ce
        // signe que la barre l'affiche et que la recette la frappe.
        let pris = raccourcis(&barre);
        assert!(pris.len() >= 25, "{} touches", pris.len());
        for (touche, id) in &pris {
            let signe = signe_gdk(touche.code).unwrap_or_else(|| panic!("{id} : pas de signe pour {:#04X}", touche.code));
            let chiffre = (0x30..=0x39).contains(&touche.code).then(|| (touche.code - 0x30) as u8);
            assert_eq!(touche_de_gdk(signe, chiffre, touche.ctrl, touche.maj, touche.alt), Some(*touche), "{id}");
        }
        // Et chaque raccourci annoncé par la barre s'écrit, relu de sa touche, comme la coque l'écrit sous Windows.
        let annonces: Vec<&String> = barre.iter().flat_map(|(_, pieces)| pieces).filter_map(|piece| if let Piece::Element(_, _, Some(raccourci)) = piece { Some(raccourci) } else { None }).collect();
        assert!(annonces.len() >= 20);
        for raccourci in annonces {
            let lue = touche(raccourci).unwrap_or_else(|| panic!("{raccourci} ne se lit pas"));
            assert_eq!(ecrit_touche(lue, "Ctrl", "Maj"), ecrit(raccourci, "Ctrl", "Maj"), "{raccourci}");
        }
        // Une lettre se lit de son signe, en capitale comme en minuscule (verrouillage des majuscules).
        let ctrl = |code: u16, maj: bool| Touche { ctrl: true, maj, alt: false, code };
        assert_eq!(touche_de_gdk(0x6E, None, true, false, false), Some(ctrl(0x4E, false)));
        assert_eq!(touche_de_gdk(0x4E, None, true, true, false), Some(ctrl(0x4E, true)));
        // « + », frappé avec « Maj » sur la touche du « = » ou d'une touche à lui : la touche du plus.
        assert_eq!(touche_de_gdk(0x2B, None, true, true, false), Some(ctrl(0xBB, true)));
        assert_eq!(touche_de_gdk(0x2B, None, true, false, false), Some(ctrl(0xBB, false)));
        // Le zéro du pavé numérique, verrouillé ; déverrouillé, sa touche est « Inser » : rien.
        assert_eq!(touche_de_gdk(0xFFB0, None, true, false, false), Some(ctrl(0x60, false)));
        assert_eq!(touche_de_gdk(0xFF9E, None, true, false, false), None);
        // Une touche de modification seule, un signe qui n'est d'aucun raccourci : rien.
        assert_eq!(touche_de_gdk(0xFFE3, None, true, false, false), None);
        assert_eq!(touche_de_gdk(0x06D4, None, true, false, false), None);
    }

    #[test]
    fn sous_linux_un_chiffre_se_reconnait_a_sa_touche() {
        let pris = raccourcis(&barre_de_fenetre(&ecrans()));
        // Clavier français : la touche du « 1 » écrit « & », celle du « 6 » écrit « - », les chiffres demandent « Maj ».
        let francais = Clavier { moins: Some((0x36, false)), chiffres_avec_maj: true };
        let americain = Clavier { moins: None, chiffres_avec_maj: false };
        let frappe = |signe: u32, chiffre: Option<u8>, maj: bool, clavier: Clavier| touche_de_gdk(signe, chiffre, true, maj, false).and_then(|touche| prise_au_clavier(&pris, touche, clavier));
        // « Ctrl » et la touche du « 1 », sans « Maj » : le premier écran, sur les deux claviers.
        assert_eq!(frappe(0x26, Some(1), false, francais), Some("aller:/"));
        assert_eq!(frappe(0x31, Some(1), false, americain), Some("aller:/"));
        // « Ctrl » et la touche du « 6 » : l'affichage se réduit sur le clavier français, où elle écrit « - » ; le
        // sixième écran s'y ouvre par « Ctrl+Maj+6 », et par « Ctrl+6 » sur le clavier américain.
        let sixieme = frappe(0x36, Some(6), false, americain);
        assert!(sixieme.is_some_and(|id| id.starts_with("aller:")), "{sixieme:?}");
        assert_eq!(frappe(0x2D, Some(6), false, francais), Some("zoom-moins"));
        assert_eq!(frappe(0x36, Some(6), true, francais), sixieme);
        // « Ctrl » et « - » sur la touche à lui du clavier américain.
        assert_eq!(frappe(0x2D, None, false, americain), Some("zoom-moins"));
        // Ce que la page écoute lui est laissé.
        assert_eq!(frappe(0x6B, None, false, americain), None);
        assert_eq!(frappe(0x6A, None, false, americain), None);
    }

    #[test]
    fn un_geste_de_la_barre_vaut_pour_la_fenetre_de_devant() {
        let fenetres = vec![("main".to_string(), 100), ("document-1".to_string(), 200), ("banque".to_string(), 300)];
        // Celle qui est au premier plan, d'abord.
        assert_eq!(fenetre_devant(200, 100, &fenetres), Some("document-1"));
        assert_eq!(fenetre_devant(100, 200, &fenetres), Some("main"));
        // Un autre programme est devant, ou rien (un bureau à part n'a pas de premier plan) : celle que le fil de
        // l'appli tient pour active.
        assert_eq!(fenetre_devant(999, 300, &fenetres), Some("banque"));
        assert_eq!(fenetre_devant(0, 200, &fenetres), Some("document-1"));
        // Personne : c'est à l'appelant de dire ce qu'il fait alors (la fenêtre de Pécule).
        assert_eq!(fenetre_devant(0, 0, &fenetres), None);
        assert_eq!(fenetre_devant(999, 998, &fenetres), None);
        // Une poignée nulle ne désigne jamais une fenêtre, même mal lue.
        assert_eq!(fenetre_devant(0, 0, &[("main".to_string(), 0)]), None);
    }

    #[test]
    fn sous_linux_un_geste_de_la_barre_vaut_pour_la_derniere_fenetre_mise_devant() {
        let montrees = vec!["main".to_string(), "document-2".to_string()];
        // Le document vient de passer devant : c'est lui, jamais la fenêtre de Pécule derrière lui.
        assert_eq!(derniere_devant(Some("document-2"), &montrees), Some("document-2"));
        assert_eq!(derniere_devant(Some("main"), &montrees), Some("main"));
        // Aucune ne l'a encore été, ou celle qui l'était s'est fermée — ou n'est plus montrée — sans qu'une autre
        // lui succède : personne, et l'appelant prend la fenêtre de Pécule.
        assert_eq!(derniere_devant(None, &montrees), None);
        assert_eq!(derniere_devant(Some("document-1"), &montrees), None);
        assert_eq!(derniere_devant(Some("main"), &["document-2".to_string()]), None);
        assert_eq!(derniere_devant(Some("main"), &[]), None);
    }

    #[test]
    fn une_fenetre_de_document_ne_prend_que_ce_qui_vaut_pour_elle() {
        let pris = raccourcis(&barre_de_fenetre(&ecrans()));
        let (americain, francais) = (Clavier { moins: None, chiffres_avec_maj: false }, Clavier { moins: Some((0x36, false)), chiffres_avec_maj: true });
        for clavier in [americain, francais] {
            assert_eq!(prise_ailleurs(&pris, touche("Ctrl+W").unwrap(), clavier), Some("fermer"));
            assert_eq!(prise_ailleurs(&pris, touche("F11").unwrap(), clavier), Some("plein-ecran"));
            // Imprimer, chercher, recharger, la taille, un écran de Pécule : à la page du document.
            for autre in ["Ctrl+P", "Ctrl+F", "F5", "Ctrl+R", "Ctrl+N", "Ctrl+1", "Ctrl+6", "Ctrl+-", "Ctrl+Q", "Ctrl+Shift+W", "W"] {
                assert_eq!(prise_ailleurs(&pris, touche(autre).unwrap(), clavier), None, "{autre}");
            }
        }
    }

    #[test]
    fn dit_a_la_page_ce_que_le_menu_demande() {
        assert_eq!(demande("reglages").as_deref(), Some("aller:/reglages"));
        assert_eq!(demande("manuel").as_deref(), Some("aller:/manuel"));
        assert_eq!(demande("operation").as_deref(), Some("operation"));
        assert_eq!(demande("conversation").as_deref(), Some("conversation"));
        assert_eq!(demande("synchroniser").as_deref(), Some("synchroniser"));
        assert_eq!(demande("depot").as_deref(), Some("depot"));
        // Ce qui se joue comme un geste est une demande faite à la page.
        assert!(PAR_UN_GESTE.iter().all(|geste| A_LA_PAGE.contains(geste)));
        assert_eq!(demande("aller:/budget").as_deref(), Some("aller:/budget"));
        assert_eq!(demande("recherche").as_deref(), Some("recherche"));
        // Un écran : la fenêtre y va d'elle-même si personne n'a pris la demande.
        let ecran = script("aller:/budget");
        assert!(ecran.contains("detail:\"aller:/budget\"") && ecran.contains("cancelable:true"));
        assert!(ecran.contains("if(window.dispatchEvent(e)){location.assign(\"/budget\")}"));
        // Un geste de l'écran : rien d'autre que la demande.
        assert!(script("recherche").ends_with("if(window.dispatchEvent(e)){}})()"));
        // Ce qui est écrit dans le script l'est comme une valeur, jamais comme du code.
        let force = script("aller:/a\"+alert(1)+\"");
        assert!(force.contains("detail:\"aller:/a\\\"+alert(1)+\\\"\"") && force.contains("location.assign(\"/a\\\"+alert(1)+\\\"\")"));
    }
}
