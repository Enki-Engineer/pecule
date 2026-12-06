// L'écran de démarrage ne sait rien : la coque lui dit quoi montrer (`afficher`), et ses boutons ne sont que des
// liens qu'elle intercepte (« pecule-action://… »). Aucun échange dans l'autre sens.
window.afficher = function (etat) {
  var titre = document.getElementById("titre");
  var detail = document.getElementById("detail");
  var boutons = document.getElementById("boutons");
  document.documentElement.lang = etat.langue || "fr";
  titre.textContent = etat.titre || "";
  titre.className = etat.erreur ? "erreur" : "";
  detail.textContent = etat.detail || "";
  detail.hidden = !etat.erreur || !etat.detail;
  // Les lignes du journal, repliées : la coque les sépare de ce qui dit l'erreur.
  var technique = document.getElementById("technique");
  var montre = !!(etat.erreur && etat.technique);
  document.getElementById("voir").textContent = etat.voir || "";
  document.getElementById("journal").textContent = montre ? etat.technique : "";
  technique.hidden = !montre;
  if (!montre) technique.open = false;
  boutons.hidden = !etat.erreur;
  document.getElementById("reessayer").textContent = etat.reessayer || "";
  document.getElementById("journaux").textContent = etat.journaux || "";
  // L'écran du lieu : où vivent les données — au premier lancement, ou pour changer de Pécule. Les mots viennent de
  // la coque.
  var choix = etat.choix;
  document.getElementById("choix").hidden = !choix;
  document.body.className = choix ? "choisir" : "";
  if (!choix) {
    clearInterval(schema.tour);
    return;
  }
  var erreur = document.getElementById("choix-erreur");
  erreur.textContent = choix.erreur || "";
  erreur.hidden = !choix.erreur;
  // Ce qui vient de se passer (le Pécule de l'ordinateur est parti à la corbeille).
  var info = document.getElementById("choix-info");
  info.textContent = choix.info || "";
  info.hidden = !choix.info;
  // Le Pécule ouvert en ce moment, s'il y en a un : sa carte le dit, et son bouton y ramène sans rien changer.
  var ici = choix.courant === "ici";
  var enLigne = choix.courant === "en-ligne";
  document.getElementById("carte-ici").className = ici ? "courant" : "";
  document.getElementById("carte-ligne").className = enLigne ? "courant" : "";
  document.getElementById("ici-titre").textContent = choix.ici.titre;
  document.getElementById("ici-texte").textContent = choix.ici.texte;
  var bouton = document.getElementById("ici-bouton");
  bouton.textContent = ici ? choix.rester : choix.ici.bouton;
  bouton.href = ici ? "pecule-action://revenir" : "pecule-action://choisir?lieu=ici";
  // Un Pécule vit déjà sur cet ordinateur : il peut aussi être effacé — la coque pose alors sa question.
  var effacer = document.getElementById("ici-effacer");
  effacer.textContent = choix.ici.effacer || "";
  effacer.hidden = !choix.ici.effacer;
  document.getElementById("en-ligne-titre").textContent = choix.enLigne.titre;
  document.getElementById("en-ligne-texte").textContent = choix.enLigne.texte;
  document.getElementById("en-ligne-adresse").placeholder = choix.enLigne.champ;
  document.getElementById("en-ligne-bouton").textContent = choix.enLigne.bouton;
  var rester = document.getElementById("en-ligne-rester");
  rester.textContent = choix.rester || "";
  rester.hidden = !enLigne;
  ["ici-maintenant", "en-ligne-maintenant"].forEach(function (id, rang) {
    var pastille = document.getElementById(id);
    pastille.textContent = choix.maintenant || "";
    pastille.hidden = rang === 0 ? !ici : !enLigne;
  });
  dessiner(choix);
};

// ---------- Le schéma : où l'appli est reliée, et où elle le serait ----------
var schema = { courant: "", legendes: { "": "", ici: "", "en-ligne": "" }, tour: null };

// Chaque lieu a son état : « actuel » (relié en ce moment), « pause » (relié, mais on en désigne un autre),
// « projet » (désigné), « repos ». La feuille de style fait le reste.
function montrer(vers, deSoi) {
  var figure = document.getElementById("schema");
  figure.dataset.vers = vers;
  [
    ["lieu-ici", "ici"],
    ["lieu-ligne", "en-ligne"],
  ].forEach(function (lieu) {
    var actuel = schema.courant === lieu[1];
    var designe = vers === lieu[1];
    var ailleurs = vers && !designe;
    document.getElementById(lieu[0]).dataset.etat = actuel ? (ailleurs ? "pause" : "actuel") : designe ? "projet" : "repos";
  });
  // Quand le schéma passe de lui-même d'un lieu à l'autre (premier lancement), la légende ne bouge pas : seul un
  // lieu qu'on désigne change ce qui est écrit.
  document.getElementById("legende").textContent = (!deSoi && schema.legendes[vers]) || schema.legendes[""];
}

function dessiner(choix) {
  var s = choix.schema || {};
  schema.courant = choix.courant || "";
  schema.legendes = { "": s.repos || "", ici: s.versIci || s.repos || "", "en-ligne": s.versLigne || s.repos || "" };
  document.getElementById("schema").dataset.courant = schema.courant;
  document.getElementById("schema-appli").textContent = s.appli || "";
  document.getElementById("schema-ici").textContent = s.ici || "";
  document.getElementById("schema-ligne").textContent = s.enLigne || "";
  montrer("");
  // Au premier lancement, aucun lieu n'est relié : le schéma montre l'un, puis l'autre, tant qu'on n'en désigne pas.
  clearInterval(schema.tour);
  schema.tour = null;
  if (!schema.courant && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    var suivant = "ici";
    schema.tour = setInterval(function () {
      if (document.getElementById("schema").dataset.tenu) return;
      montrer(suivant, true);
      suivant = suivant === "ici" ? "en-ligne" : "ici";
    }, 3200);
  }
}

// Désigner une carte — la survoler, y entrer au clavier — montre ce que ce serait ; la quitter rend l'état du moment.
[
  ["carte-ici", "ici"],
  ["carte-ligne", "en-ligne"],
].forEach(function (carte) {
  var el = document.getElementById(carte[0]);
  var tenir = function () {
    document.getElementById("schema").dataset.tenu = "1";
    montrer(carte[1]);
  };
  var lacher = function () {
    delete document.getElementById("schema").dataset.tenu;
    montrer("");
  };
  el.addEventListener("mouseenter", tenir);
  el.addEventListener("focusin", tenir);
  el.addEventListener("mouseleave", lacher);
  el.addEventListener("focusout", lacher);
});

// « Me connecter » : l'adresse saisie part à la coque, qui dit si elle la retient.
document.getElementById("en-ligne-formulaire").addEventListener("submit", function (e) {
  e.preventDefault();
  var adresse = document.getElementById("en-ligne-adresse").value.trim();
  if (adresse) window.location.assign("pecule-action://choisir?lieu=en-ligne&adresse=" + encodeURIComponent(adresse));
});
