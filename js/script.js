/* ==========================================================
   KAMAF — Comportements interactifs
   Les données des produits sont dans js/produits.js
   ========================================================== */
"use strict";

/* ---------- Outils ---------- */
const $ = (selecteur, parent = document) => parent.querySelector(selecteur);
const $$ = (selecteur, parent = document) => [...parent.querySelectorAll(selecteur)];

// Lecture / écriture sécurisées dans le stockage du navigateur
let memoire = {};
function lire(cle, defaut) {
  try { const v = localStorage.getItem(cle); return v ? JSON.parse(v) : defaut; }
  catch (e) { return memoire[cle] ?? defaut; }
}
function ecrire(cle, valeur) {
  memoire[cle] = valeur;
  try { localStorage.setItem(cle, JSON.stringify(valeur)); } catch (e) { /* stockage indisponible */ }
}
const argent = n => n.toLocaleString("fr-CA", { style: "currency", currency: "CAD" });
// Texte sans accents ni majuscules, pour la recherche
const normaliser = t => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function notifier(message) {
  const zone = $("#zone-notifications");
  const toast = document.createElement("div");
  toast.className = "toast";
  toast.setAttribute("role", "status");
  const corps = document.createElement("div");
  corps.className = "toast-body fw-semibold";
  corps.textContent = message;
  toast.append(corps);
  zone.append(toast);
  toast.addEventListener("hidden.bs.toast", () => toast.remove());
  new bootstrap.Toast(toast, { delay: 2500 }).show();
}

/* ---------- Effets visuels ---------- */
// Les cartes apparaissent en douceur pendant le défilement
function initialiserApparitions() {
  if (!("IntersectionObserver" in window)) return;
  const observateur = new IntersectionObserver(entrees => entrees.forEach(entree => {
    if (!entree.isIntersecting) return;
    entree.target.classList.add("visible");
    observateur.unobserve(entree.target);
  }));
  $$(".card, .bloc.carte-anim, .atout").forEach(element => {
    element.classList.add("revele");
    observateur.observe(element);
  });
}
// Ombre sous le menu et bouton de retour en haut
function initialiserDefilement() {
  const nav = $(".barre-nav"), haut = $("#haut-page");
  addEventListener("scroll", () => {
    nav.classList.toggle("defile", scrollY > 10);
    haut.classList.toggle("visible", scrollY > 400);
  }, { passive: true });
  haut.addEventListener("click", () => scrollTo({ top: 0, behavior: "smooth" }));
}

/* ---------- Panier ---------- */
const trouverProduit = id => PRODUITS.find(p => p.id === id);
const lirePanier = () => lire("panier", []).filter(l => trouverProduit(l.id));
const borner = q => Math.min(10, Math.max(1, parseInt(q, 10) || 1));

function enregistrerPanier(panier) {
  ecrire("panier", panier);
  majCompteur(true);
}
function majCompteur(animer) {
  const badge = $("#compteur-panier");
  badge.textContent = lirePanier().reduce((s, l) => s + l.quantite, 0);
  if (animer) { badge.classList.remove("rebond"); void badge.offsetWidth; badge.classList.add("rebond"); }
}
function ajouterAuPanier(id, quantite) {
  const panier = lirePanier();
  const ligne = panier.find(l => l.id === id);
  if (ligne) ligne.quantite = borner(ligne.quantite + quantite);
  else panier.push({ id, quantite: borner(quantite) });
  enregistrerPanier(panier);
  notifier(`« ${trouverProduit(id).titre} » ajouté au panier`);
}
// Boutons « Ajouter au panier » : le texte et le style changent après le clic
function initialiserBoutonsAjout() {
  $$("[data-ajouter]").forEach(bouton => {
    const texteInitial = bouton.textContent;
    let minuterie;
    bouton.addEventListener("click", () => {
      const champ = bouton.dataset.quantite ? $(bouton.dataset.quantite) : null;
      const quantite = champ ? borner(champ.value) : 1;
      if (champ) champ.value = quantite;
      ajouterAuPanier(bouton.dataset.ajouter, quantite);
      bouton.textContent = "✓ Ajouté";
      bouton.classList.add("ajoute");
      clearTimeout(minuterie);
      minuterie = setTimeout(() => { bouton.textContent = texteInitial; bouton.classList.remove("ajoute"); }, 1800);
    });
  });
}

/* ---------- Catalogue : recherche par mots-clés, filtres et tri ---------- */
function initialiserCatalogue() {
  const grille = $("#grille-produits");
  if (!grille) return;
  const champ = $("#recherche-catalogue");
  const categorie = $("#filtre-categorie");
  const tri = $("#tri");
  const articles = $$("[data-produit]", grille);
  champ.value = new URLSearchParams(location.search).get("q") || "";

  function actualiser() {
    const mots = normaliser(champ.value).split(/\s+/).filter(Boolean);
    let visibles = 0;
    articles.forEach(article => {
      const p = trouverProduit(article.dataset.produit);
      const texte = normaliser([p.titre, p.resume, p.categorie, p.motsCles].join(" "));
      // Tous les mots saisis doivent être présents
      const ok = mots.every(m => texte.includes(m)) && (!categorie.value || p.categorie === categorie.value);
      article.classList.toggle("d-none", !ok);
      if (ok) visibles++;
    });
    const ordre = [...articles].sort((a, b) => {
      const pa = trouverProduit(a.dataset.produit), pb = trouverProduit(b.dataset.produit);
      if (tri.value === "prix-asc") return pa.prix - pb.prix;
      if (tri.value === "prix-desc") return pb.prix - pa.prix;
      if (tri.value === "nom") return pa.titre.localeCompare(pb.titre, "fr");
      return PRODUITS.indexOf(pa) - PRODUITS.indexOf(pb);
    });
    grille.append(...ordre);
    $("#nombre-resultats").textContent = `${visibles} produit${visibles > 1 ? "s" : ""} affiché${visibles > 1 ? "s" : ""}`;
    $("#aucun-resultat").classList.toggle("d-none", visibles > 0);
  }
  champ.addEventListener("input", actualiser);
  categorie.addEventListener("change", actualiser);
  tri.addEventListener("change", actualiser);
  $("#formulaire-catalogue").addEventListener("submit", e => { e.preventDefault(); actualiser(); });
  $("#reinitialiser").addEventListener("click", () => { champ.value = ""; categorie.value = ""; tri.value = ""; actualiser(); });
  actualiser();
}

/* ---------- Fiche produit ---------- */
function initialiserFiche() {
  $$(".vignette").forEach(v => v.addEventListener("click", () => {
    const image = $("#image-produit");
    image.src = $("img", v).getAttribute("src");
    image.alt = $("img", v).dataset.alt;
    $$(".vignette").forEach(x => { x.classList.toggle("active", x === v); x.setAttribute("aria-pressed", x === v); });
  }));
  const champ = $("#quantite");
  if (!champ) return;
  const maj = valeur => {
    champ.value = borner(valeur);
    $("#sous-total-fiche").textContent = argent(champ.value * trouverProduit(champ.dataset.id).prix);
  };
  $("#moins").addEventListener("click", () => maj(+champ.value - 1));
  $("#plus").addEventListener("click", () => maj(+champ.value + 1));
  champ.addEventListener("change", () => maj(champ.value));
}

/* ---------- Page panier ---------- */
function initialiserPagePanier() {
  const corps = $("#lignes-panier");
  if (!corps) return;
  const boutonMaj = $("#mettre-a-jour");

  function totaux(panier) {
    const sousTotal = panier.reduce((s, l) => s + l.quantite * trouverProduit(l.id).prix, 0);
    const livraison = sousTotal === 0 || sousTotal >= 100 ? 0 : 9.99;
    const arrondi = n => Math.round(n * 100) / 100;
    const tps = arrondi(sousTotal * 0.05);
    const tvq = arrondi(sousTotal * 0.09975);
    return { sousTotal, livraison, tps, tvq, total: sousTotal + livraison + tps + tvq };
  }
  function afficher() {
    const panier = lirePanier();
    $("#panier-vide").classList.toggle("d-none", panier.length > 0);
    $("#panier-plein").classList.toggle("d-none", panier.length === 0);
    corps.innerHTML = panier.map(l => {
      const p = trouverProduit(l.id);
      return `<tr data-id="${p.id}">
        <td><div class="d-flex align-items-center gap-3">
          <img class="miniature" src="images/produits/${p.id}.jpg" alt="">
          <div><a class="fw-semibold text-decoration-none" href="produit-${p.id}.html">${p.titre}</a><br>
          <button type="button" class="btn btn-link btn-sm p-0 text-doux" data-retirer>Retirer</button></div></div></td>
        <td data-titre="Prix unitaire">${argent(p.prix)}</td>
        <td data-titre="Quantité"><input type="number" class="form-control" style="max-width:90px" min="1" max="10" value="${l.quantite}" aria-label="Quantité de ${p.titre}"></td>
        <td data-titre="Total" class="fw-semibold">${argent(p.prix * l.quantite)}</td></tr>`;
    }).join("");
    const t = totaux(panier);
    $("#sous-total").textContent = argent(t.sousTotal);
    $("#livraison").textContent = t.livraison ? argent(t.livraison) : "Gratuite";
    $("#tps").textContent = argent(t.tps);
    $("#tvq").textContent = argent(t.tvq);
    $("#total").textContent = argent(t.total);
    signalerModification(false);
  }
  function signalerModification(modifie) {
    boutonMaj.textContent = modifie ? "Mettre à jour *" : "Mettre à jour";
    boutonMaj.classList.toggle("btn-primaire", modifie);
    boutonMaj.classList.toggle("btn-contour", !modifie);
  }
  function appliquerQuantites() {
    enregistrerPanier($$("tr", corps).map(tr => ({ id: tr.dataset.id, quantite: borner($("input", tr).value) })));
    afficher();
  }
  corps.addEventListener("input", () => signalerModification(true));
  corps.addEventListener("click", e => {
    if (!e.target.matches("[data-retirer]")) return;
    const id = e.target.closest("tr").dataset.id;
    enregistrerPanier(lirePanier().filter(l => l.id !== id));
    afficher();
    notifier("Article retiré du panier");
  });
  boutonMaj.addEventListener("click", () => { appliquerQuantites(); notifier("Panier mis à jour"); });
  $("#commander").addEventListener("click", () => {
    appliquerQuantites();
    const panier = lirePanier();
    if (!panier.length) return;
    $("#numero-commande").textContent = "KM-" + Date.now().toString().slice(-6);
    $("#montant-commande").textContent = argent(totaux(panier).total);
    new bootstrap.Modal("#modale-commande").show();
    enregistrerPanier([]);
    afficher();
  });
  afficher();
}

/* ---------- Formulaires ---------- */
// Empreinte simple du mot de passe (démonstration seulement, sans serveur)
function empreinte(texte) {
  let h = 2166136261;
  for (const c of texte) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return (h >>> 0).toString(16);
}
function message(zone, texte) {
  zone.textContent = texte;
  zone.classList.remove("d-none");
  zone.scrollIntoView({ block: "nearest" });
}
// Affiche la validation Bootstrap et retourne vrai si tout est valide
function valider(formulaire) {
  $$("input:not([type=radio]):not([type=password]), textarea", formulaire).forEach(c => c.value = c.value.trim());
  formulaire.classList.add("was-validated");
  const ok = formulaire.checkValidity();
  if (!ok) $(":invalid", formulaire).focus();
  return ok;
}
function initialiserMotsDePasse() {
  $$("[data-afficher-mdp]").forEach(case_ => case_.addEventListener("change", () => {
    $$("[data-mdp]", case_.form).forEach(c => c.type = case_.checked ? "text" : "password");
  }));
}

const PAYS = {
  CA: ["Montréal", "Québec", "Toronto", "Ottawa", "Vancouver", "Calgary"],
  US: ["New York", "Boston", "Chicago", "Miami", "Los Angeles"],
  MX: ["Mexico", "Guadalajara", "Monterrey"],
  BR: ["São Paulo", "Rio de Janeiro", "Brasília"],
  FR: ["Paris", "Lyon", "Marseille", "Toulouse"],
  BE: ["Bruxelles", "Liège", "Anvers"],
  CH: ["Genève", "Lausanne", "Zurich"],
  DZ: ["Alger", "Oran", "Constantine"],
  MA: ["Casablanca", "Rabat", "Marrakech"],
  TN: ["Tunis", "Sfax", "Sousse"],
  SN: ["Dakar", "Thiès", "Saint-Louis"],
  LB: ["Beyrouth", "Tripoli", "Sidon"],
  VN: ["Hanoï", "Hô Chi Minh-Ville", "Da Nang"]
};

function initialiserInscription() {
  const formulaire = $("#formulaire-inscription");
  if (!formulaire) return;
  const pays = $("#pays"), ville = $("#ville");
  const mdp = $("#mdp"), confirmation = $("#mdp2");

  // La ville s'affiche automatiquement selon le pays choisi
  function afficherVilles() {
    const villes = PAYS[pays.value] || [];
    ville.replaceChildren(...(villes.length ? villes : ["Choisissez d'abord un pays"]).map((v, i) =>
      new Option(v, villes.length ? v : "", i === 0, i === 0)));
    ville.disabled = !villes.length;
  }
  pays.addEventListener("change", afficherVilles);
  afficherVilles();

  const verifier = () => confirmation.setCustomValidity(confirmation.value === mdp.value ? "" : "différent");
  mdp.addEventListener("input", verifier);
  confirmation.addEventListener("input", verifier);

  formulaire.addEventListener("submit", e => {
    e.preventDefault();
    const zone = $("#message-inscription");
    zone.classList.add("d-none");
    verifier();
    if (!valider(formulaire)) return;
    const comptes = lire("comptes", []);
    const courriel = $("#courriel").value.toLowerCase();
    const utilisateur = $("#utilisateur").value.toLowerCase();
    if (comptes.some(c => c.courriel === courriel || (utilisateur && c.utilisateur === utilisateur))) {
      message(zone, "Un compte existe déjà avec ce courriel ou ce nom d'utilisateur.");
      return;
    }
    const donnees = Object.fromEntries(new FormData(formulaire));
    delete donnees.mdp; delete donnees.mdp2;
    comptes.push({ ...donnees, courriel, utilisateur, empreinte: empreinte(mdp.value) });
    ecrire("comptes", comptes);
    const prenom = $("#prenom").value;
    formulaire.reset();
    formulaire.classList.remove("was-validated");
    afficherVilles();
    message(zone, `✓ Bienvenue ${prenom} ! Votre compte est créé. Vous pouvez maintenant vous connecter.`);
  });
  // Bouton « Annuler » : vide le formulaire
  formulaire.addEventListener("reset", () => {
    formulaire.classList.remove("was-validated");
    $("#message-inscription").classList.add("d-none");
    confirmation.setCustomValidity("");
    setTimeout(afficherVilles);
  });
}

function initialiserConnexion() {
  const formulaire = $("#formulaire-connexion");
  if (!formulaire) return;
  const mdp = $("#mdp"), confirmation = $("#mdp2"), zone = $("#message-connexion");
  const verifier = () => confirmation.setCustomValidity(confirmation.value === mdp.value ? "" : "différent");
  mdp.addEventListener("input", verifier);
  confirmation.addEventListener("input", verifier);

  function afficherSession() {
    const session = lire("session", null);
    $("#zone-session").classList.toggle("d-none", !session);
    formulaire.classList.toggle("d-none", !!session);
    if (session) $("#nom-session").textContent = session.prenom;
  }
  formulaire.addEventListener("submit", e => {
    e.preventDefault();
    zone.classList.add("d-none");
    verifier();
    if (!valider(formulaire)) return;
    const identifiant = $("#identifiant").value.toLowerCase();
    const compte = lire("comptes", []).find(c =>
      (c.courriel === identifiant || c.utilisateur === identifiant) && c.empreinte === empreinte(mdp.value));
    if (!compte) { message(zone, "Identifiant ou mot de passe incorrect. Créez un compte si vous n'en avez pas."); return; }
    ecrire("session", { prenom: compte.prenom });
    formulaire.reset();
    formulaire.classList.remove("was-validated");
    afficherSession();
    majLienCompte();
  });
  $("#deconnexion").addEventListener("click", () => { ecrire("session", null); afficherSession(); majLienCompte(); });
  afficherSession();
}
function majLienCompte() {
  const session = lire("session", null);
  $("#lien-connexion").textContent = session ? `Bonjour, ${session.prenom}` : "Connexion";
}

function initialiserContact() {
  const formulaire = $("#formulaire-contact");
  if (!formulaire) return;
  const texte = $("#texte-message");
  texte.addEventListener("input", () => $("#compteur-caracteres").textContent = `${texte.value.length} / 500`);
  formulaire.addEventListener("submit", e => {
    e.preventDefault();
    if (!valider(formulaire)) return;
    formulaire.reset();
    formulaire.classList.remove("was-validated");
    $("#compteur-caracteres").textContent = "0 / 500";
    message($("#message-contact"), "✓ Merci ! Votre message a bien été pris en compte (démonstration : rien n'est envoyé).");
  });
}

function initialiserFaq() {
  const champ = $("#recherche-faq");
  if (!champ) return;
  champ.addEventListener("input", () => {
    const q = normaliser(champ.value.trim());
    let visibles = 0;
    $$(".accordion-item").forEach(item => {
      const ok = normaliser(item.textContent).includes(q);
      item.classList.toggle("d-none", !ok);
      if (ok) visibles++;
    });
    $("#aucune-question").classList.toggle("d-none", visibles > 0);
  });
}

/* ---------- Démarrage ---------- */
document.addEventListener("DOMContentLoaded", () => {
  initialiserApparitions();
  initialiserDefilement();
  majCompteur(false);
  majLienCompte();
  initialiserBoutonsAjout();
  initialiserCatalogue();
  initialiserFiche();
  initialiserPagePanier();
  initialiserMotsDePasse();
  initialiserInscription();
  initialiserConnexion();
  initialiserContact();
  initialiserFaq();
});
// Synchronise le panier entre plusieurs onglets
addEventListener("storage", () => majCompteur(false));
