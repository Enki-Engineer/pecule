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
  boutons.hidden = !etat.erreur;
  document.getElementById("reessayer").textContent = etat.reessayer || "";
  document.getElementById("journaux").textContent = etat.journaux || "";
  // La question du premier lancement : où vivront les données. Les mots viennent de la coque.
  var choix = etat.choix;
  document.getElementById("choix").hidden = !choix;
  document.body.className = choix ? "choisir" : "";
  if (!choix) return;
  var erreur = document.getElementById("choix-erreur");
  erreur.textContent = choix.erreur || "";
  erreur.hidden = !choix.erreur;
  // Ce qui vient de se passer (le Pécule de l'ordinateur est parti à la corbeille).
  var info = document.getElementById("choix-info");
  info.textContent = choix.info || "";
  info.hidden = !choix.info;
  document.getElementById("ici-titre").textContent = choix.ici.titre;
  document.getElementById("ici-texte").textContent = choix.ici.texte;
  document.getElementById("ici-bouton").textContent = choix.ici.bouton;
  // Un Pécule vit déjà sur cet ordinateur : il peut aussi être effacé — la coque pose alors sa question.
  var effacer = document.getElementById("ici-effacer");
  effacer.textContent = choix.ici.effacer || "";
  effacer.hidden = !choix.ici.effacer;
  document.getElementById("en-ligne-titre").textContent = choix.enLigne.titre;
  document.getElementById("en-ligne-texte").textContent = choix.enLigne.texte;
  document.getElementById("en-ligne-adresse").placeholder = choix.enLigne.champ;
  document.getElementById("en-ligne-bouton").textContent = choix.enLigne.bouton;
};

// « Me connecter » : l'adresse saisie part à la coque, qui dit si elle la retient.
document.getElementById("en-ligne-formulaire").addEventListener("submit", function (e) {
  e.preventDefault();
  var adresse = document.getElementById("en-ligne-adresse").value.trim();
  if (adresse) window.location.assign("pecule-action://choisir?lieu=en-ligne&adresse=" + encodeURIComponent(adresse));
});
