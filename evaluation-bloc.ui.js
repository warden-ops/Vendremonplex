// Interface du calculateur double mode. Le calcul reste dans le navigateur.
// L'envoi des coordonnées n'a lieu que si la personne coche le consentement.

import { num, PARAMETERS, referencesZonage, evaluerResiduel } from "./calculateur/evaluation_bloc_v3.js";
import {
  AIDES,
  TEXTE_DISCLAIMER,
  calculerDeal,
  parseListing,
  appliquerFiche,
  entreesVides,
  exempleParId,
  encoderEtat,
  decoderEtat,
  construireLeadCalculateur,
  envoyerLeadCalculateur,
  lireUtm,
  graphiqueFlux,
  graphiqueEquite,
  graphiqueFourchette,
} from "./calculateur/calculateur_deal.js";

const CLE_STOCK = "vendremonplex.analyses.v1";
const argent = new Intl.NumberFormat("fr-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 });
const pctFmt = new Intl.NumberFormat("fr-CA", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 2 });
const numFmt = new Intl.NumberFormat("fr-CA", { maximumFractionDigits: 0 });

const TEXTES = new Set(["nomAnalyse", "municipalite", "ville", "frequence", "programmeRetenu"]);
const CASES = new Set(["constructionNeuve", "renovationsFinancees", "normaliser"]);

let etat = entreesVides();
let mode = "vendeur";
let resultat = null;
let timer = 0;

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function $(id) { return document.getElementById(id); }

function argentDe(v) {
  return v == null || !Number.isFinite(v) ? "n.d." : argent.format(Math.round(v));
}
function pctDe(v) {
  return v == null || !Number.isFinite(v) ? "n.d." : pctFmt.format(v);
}
function foisDe(v) {
  return v == null || !Number.isFinite(v) ? "n.d." : `${new Intl.NumberFormat("fr-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v)} ×`;
}

function aide(cle) {
  const texte = AIDES[cle];
  if (!texte) return "";
  const id = `tip-${cle}-${Math.random().toString(36).slice(2, 7)}`;
  return `<span class="porteur-aide"><button type="button" class="aide-btn" aria-expanded="false" aria-controls="${id}" aria-label="Aide">?</button><span id="${id}" class="infobulle" role="tooltip" hidden>${esc(texte)}</span></span>`;
}

function champ(name, label, aideCle, extra = "") {
  return `<div class="champ"><div class="avec-aide"><label for="f_${name}">${esc(label)}</label>${aideCle ? aide(aideCle) : ""}</div><input id="f_${name}" name="${esc(name)}" type="text" inputmode="decimal" autocomplete="off" ${extra}></div>`;
}

function optionsVille() {
  return Object.entries(PARAMETERS.villes).map(([id, v]) => `<option value="${esc(id)}">${esc(v.nom)}</option>`).join("");
}

function optionsPassage() {
  return [1, 2, 3, 4, 5].map((n) => `<option value="${n}">Année ${n}</option>`).join("");
}

function squelette() {
  return `
    <p id="banniere-exemple" class="banniere-exemple" hidden>Exemple chargé. Les chiffres servent à voir l'outil. Remplacez-les par ceux de l'immeuble.</p>
    <section class="coller pas-imprimer" aria-labelledby="titre-fiche">
      <h2 id="titre-fiche">Coller une fiche Centris ou PMML (remplissage automatique)</h2>
      <p class="aide">Collez le texte français ou anglais d'une fiche Centris, PMML ou DuProprio. Seuls les champs reconnus sont remplis.</p>
      <textarea id="fiche" aria-label="Texte de la fiche"></textarea>
      <div class="ligne-boutons"><button type="button" class="bouton" id="btn-fiche">Analyser la fiche</button></div>
      <p id="fiche-resume" class="fiche-resume" hidden></p>
    </section>
    <div class="presets pas-imprimer" role="group" aria-label="Exemples">
      <button type="button" id="btn-ex-4">Exemple 4plex Sherbrooke</button>
      <button type="button" id="btn-ex-6">Exemple 6plex Estrie</button>
      <button type="button" class="bouton-secondaire" id="btn-reset">Réinitialiser</button>
    </div>
    <div class="modes pas-imprimer" role="radiogroup" aria-label="Mode du calculateur">
      <button type="button" id="mode-vendeur" role="radio" aria-checked="true">Mode Vendeur (Valeur &amp; produit net)<small>Fourchette, rôle municipal et produit net</small></button>
      <button type="button" id="mode-investisseur" role="radio" aria-checked="false">Mode Investisseur / Acheteur (Analyse de deal)<small>Flux, rendement et programmes de financement</small></button>
    </div>
    <div class="disposition">
      <form id="form-calc" class="colonne-formulaire pas-imprimer" autocomplete="off">
        <details class="bloc" open>
          <summary>Immeuble</summary>
          <div class="grille cols-2">
            <div class="champ"><label for="f_nomAnalyse">Nom de l'analyse</label><input id="f_nomAnalyse" name="nomAnalyse" type="text" maxlength="80" autocomplete="off"></div>
            <div class="champ"><label for="f_municipalite">Municipalité</label><input id="f_municipalite" name="municipalite" type="text" maxlength="80" autocomplete="off"></div>
            <div class="champ"><label for="f_ville">Ville de référence (loyers et droits de mutation)</label><select id="f_ville" name="ville">${optionsVille()}</select></div>
            <label class="case" for="f_constructionNeuve"><input id="f_constructionNeuve" name="constructionNeuve" type="checkbox"><span>Construction neuve (le palier APH Select 50 points peut aller jusqu'à 95 % du coût)</span></label>
          </div>
        </details>
        <details class="bloc" open>
          <summary>Loyers actuels et loyers potentiels</summary>
          <div class="table-wrap">
            <table class="table-loyers">
              <thead><tr><th>Type</th><th>Nombre</th><th>Loyer actuel</th><th>Loyer potentiel ${aide("loyerPotentiel")}</th><th>J'habite</th><th></th></tr></thead>
              <tbody id="corps-unites"></tbody>
            </table>
          </div>
          <div class="ligne-boutons"><button type="button" class="bouton-secondaire" id="btn-ajout-unite">Ajouter un type de logement</button></div>
          <div class="grille cols-2">
            <div class="champ"><div class="avec-aide"><label for="f_anneePassage">Année de passage aux loyers potentiels</label>${aide("anneePassage")}</div><select id="f_anneePassage" name="anneePassage">${optionsPassage()}</select></div>
            ${champ("autresRev", "Autres revenus ($/an)")}
            ${champ("inoc", "Inoccupation et mauvaises créances (%)")}
          </div>
          <p class="aide" id="note-occupant">« J'habite un logement » sert aux immeubles de 2 à 4 logements. ${AIDES.occupant}</p>
        </details>
        <details class="bloc" open>
          <summary>Dépenses</summary>
          <div class="grille cols-2">
            ${champ("taxesMun", "Taxes municipales ($/an)")}
            ${champ("taxesScol", "Taxes scolaires ($/an)")}
            ${champ("assur", "Assurances ($/an)")}
            ${champ("energie", "Énergie ($/an)")}
            ${champ("entretien", "Entretien ($/an)")}
            ${champ("reserve", "Réserve de remplacement ($/an)")}
            ${champ("autres", "Autres dépenses ($/an)")}
            ${champ("gestion", "Gestion (% du revenu effectif)")}
          </div>
          <label class="case" for="f_normaliser"><input id="f_normaliser" name="normaliser" type="checkbox"><span>Normaliser les dépenses pour 5 logements et plus (normes SCHL / APH Select) ${aide("normaliser")}</span></label>
          ${champ("ratioNorme", "Ratio plancher des dépenses (% du revenu effectif)")}
        </details>
        <details class="bloc" open>
          <summary>Acquisition et financement</summary>
          <div class="grille cols-2">
            ${champ("prix", "Prix d'achat ou prix demandé ($)")}
            ${champ("renovations", "Budget de travaux ($)")}
            <label class="case" for="f_renovationsFinancees"><input id="f_renovationsFinancees" name="renovationsFinancees" type="checkbox"><span>Travaux financés (sinon payés comptant)</span></label>
            ${champ("arv", "Valeur après travaux ($)", "arv")}
            ${champ("misePct", "Mise de fonds (%)")}
            ${champ("taux", "Taux d'intérêt (%)")}
            ${champ("amort", "Amortissement (années)")}
            <div class="champ"><label for="f_frequence">Fréquence des versements</label><select id="f_frequence" name="frequence"><option value="mensuel">Mensuel</option><option value="bihebdo">Aux deux semaines</option><option value="accelere-bihebdo">Accéléré aux deux semaines</option><option value="hebdo">Hebdomadaire</option></select></div>
            <div class="champ"><label for="f_programmeRetenu">Scénario de financement des indicateurs</label><select id="f_programmeRetenu" name="programmeRetenu"><option value="saisi">Financement saisi (sans prime)</option><option value="aph50">APH Select — 50 points</option><option value="aph70">APH Select — 70 points</option><option value="aph100">APH Select — 100 points</option><option value="schl">SCHL Standard</option><option value="conv">Conventionnel</option></select></div>
            ${champ("notaire", "Notaire à l'achat ($)")}
            ${champ("inspection", "Inspection ($)")}
            ${champ("evaluation", "Évaluation pour le prêteur ($)")}
          </div>
          <p class="aide">${AIDES.dmi}</p>
        </details>
        <details class="bloc" open>
          <summary>Hypothèses de projection (horizon de 3 à 20 ans)</summary>
          <div class="grille cols-2">
            ${champ("croissLoyers", "Croissance des loyers (%/an)")}
            ${champ("croissDep", "Croissance des dépenses (%/an)")}
            ${champ("appreciation", "Appréciation (%/an)")}
            ${champ("refiLtv", "Ratio prêt-valeur au refinancement (%)", "refi")}
            ${champ("horizon", "Horizon (années)")}
            ${champ("actu", "Taux d'actualisation pour la VAN (%)", "van")}
            ${champ("tReinv", "Taux de réinvestissement pour le MIRR (%)", "mirr")}
          </div>
          <div class="ligne-boutons">
            <button type="button" class="bouton-secondaire" id="btn-refi-75">Refinancement 75 %</button>
            <button type="button" class="bouton-secondaire" id="btn-refi-80">Refinancement 80 %</button>
          </div>
        </details>
        <details class="bloc" open>
          <summary>Méthodes de valeur</summary>
          <div class="grille cols-2">
            ${champ("tga", "TGA de référence (%)", "tga")}
            ${champ("ecart", "Écart de sensibilité (points de base)")}
            ${champ("prixPorteB", "Prix par logement — bas ($)", "fourchette")}
            ${champ("prixPorteC", "Prix par logement — central ($)")}
            ${champ("prixPorteH", "Prix par logement — haut ($)")}
            ${champ("mrbB", "MRB — bas", "mrb")}
            ${champ("mrbC", "MRB — central")}
            ${champ("mrbH", "MRB — haut")}
            ${champ("mrnB", "MRN — bas", "mrn")}
            ${champ("mrnC", "MRN — central")}
            ${champ("mrnH", "MRN — haut")}
            ${champ("evalTerrain", "Évaluation municipale — terrain ($)")}
            ${champ("evalBat", "Évaluation municipale — bâtiment ($)")}
            ${champ("facteur", "Facteur comparatif (0 = celui de la ville)")}
          </div>
        </details>
        <details class="bloc" id="bloc-vente" open>
          <summary>Produit net vendeur</summary>
          <div class="grille cols-2">
            ${champ("prixVente", "Prix de vente (0 = valeur centrale)", "produitNet")}
            ${champ("solde", "Solde hypothécaire ($)")}
            ${champ("penalite", "Pénalité de remboursement anticipé ($)")}
            ${champ("commission", "Courtage (%)")}
            ${champ("taxesCom", "Taxes sur le courtage (%)")}
            ${champ("notaireV", "Frais légaux à la vente ($)")}
            ${champ("prixAchat", "Prix d'achat historique ($)")}
            ${champ("fraisAchat", "Frais d'achat inclus au prix de base ($)")}
            ${champ("travauxCap", "Travaux en capital ($)")}
            ${champ("quote", "Quote-part détenue (%)")}
            ${champ("incl", "Taux d'inclusion du gain (%)")}
            ${champ("tm", "Taux marginal indicatif (%)")}
          </div>
        </details>
      </form>
      <div class="colonne-resultat" id="resultats">
        <p id="annonce" class="visually-hidden" aria-live="polite"></p>
        <div id="resume-impression" class="resume-impression"></div>
        <div id="cartes-partagees"></div>
        <div id="panneau-vendeur" class="panneau panneau-vendeur"></div>
        <div id="panneau-investisseur" class="panneau panneau-investisseur"></div>
      </div>
    </div>
    <div class="barre-outils pas-imprimer">
      <button type="button" id="btn-sauver">Enregistrer cette analyse</button>
      <button type="button" id="btn-lien">Copier le lien de cette analyse</button>
      <button type="button" id="btn-imprimer">Imprimer / Exporter en PDF</button>
    </div>
    <p id="lien-etat" class="aide pas-imprimer" role="status"></p>
    <div id="liste-analyses" class="pas-imprimer"></div>
  `;
}

function peindreUnites() {
  const corps = $("corps-unites");
  corps.innerHTML = etat.unites.map((u, i) => `
    <tr>
      <td><input data-u="${i}" data-k="type" value="${esc(u.type)}" aria-label="Type ${i + 1}"></td>
      <td><input data-u="${i}" data-k="nombre" inputmode="numeric" value="${esc(u.nombre)}" aria-label="Nombre ${i + 1}"></td>
      <td><input data-u="${i}" data-k="actuel" inputmode="decimal" value="${esc(u.actuel)}" aria-label="Loyer actuel ${i + 1}"></td>
      <td><input data-u="${i}" data-k="potentiel" inputmode="decimal" value="${esc(u.potentiel)}" aria-label="Loyer potentiel ${i + 1}"></td>
      <td><input data-u="${i}" data-k="occupe" type="checkbox" ${u.occupe ? "checked" : ""} aria-label="J'habite un logement de ce type"></td>
      <td><button type="button" class="bouton-secondaire" data-retirer="${i}" aria-label="Retirer ce type">×</button></td>
    </tr>`).join("");
}

function peindreChamps() {
  const form = $("form-calc");
  for (const el of form.querySelectorAll("[name]")) {
    if (!(el.name in etat)) continue;
    if (el.type === "checkbox") el.checked = Boolean(etat[el.name]);
    else el.value = etat[el.name] == null ? "" : String(etat[el.name]);
  }
  peindreUnites();
}

function lireChamp(el) {
  if (el.dataset.u != null) {
    const i = Number(el.dataset.u);
    const unite = etat.unites[i];
    if (!unite) return;
    if (el.dataset.k === "occupe") {
      etat.unites.forEach((u, j) => { u.occupe = j === i && el.checked; });
      for (const autre of $("corps-unites").querySelectorAll('[data-k="occupe"]')) {
        if (autre !== el) autre.checked = false;
      }
      return;
    }
    if (el.dataset.k === "type") unite.type = el.value.slice(0, 40);
    else if (el.dataset.k === "nombre") unite.nombre = Math.max(0, Math.round(num(el.value)));
    else unite[el.dataset.k] = Math.max(0, num(el.value));
    return;
  }
  if (!el.name || !(el.name in etat)) return;
  if (el.name === "ville") {
    const avant = PARAMETERS.villes[etat.ville];
    const apres = PARAMETERS.villes[el.value];
    etat.ville = el.value;
    if (avant && apres && etat.inoc === avant.inoc.value) {
      etat.inoc = apres.inoc.value;
      const champInoc = $("f_inoc");
      if (champInoc) champInoc.value = String(etat.inoc);
    }
    return;
  }
  if (CASES.has(el.name)) etat[el.name] = el.checked;
  else if (TEXTES.has(el.name)) etat[el.name] = el.value;
  else etat[el.name] = num(el.value);
}

function fixerMode(suivant) {
  mode = suivant === "investisseur" ? "investisseur" : "vendeur";
  $("calculateur").dataset.mode = mode;
  $("mode-vendeur").setAttribute("aria-checked", mode === "vendeur" ? "true" : "false");
  $("mode-investisseur").setAttribute("aria-checked", mode === "investisseur" ? "true" : "false");
  if (resultat) annoncer(resultat);
}

function kpi(label, valeur, aideCle, fort = false) {
  return `<div class="kpi${fort ? " fort" : ""}"><span class="avec-aide">${esc(label)} ${aideCle ? aide(aideCle) : ""}</span><b>${esc(valeur)}</b></div>`;
}

function peindreResultats(r) {
  const p = r.potentiel;
  const cartes = [];
  if (p.ajoutNoi !== 0) {
    cartes.push(`<section class="carte carte-potentiel"><h2>Potentiel d'amélioration des revenus</h2><div class="kpis">
      ${kpi("Revenu brut actuel", argentDe(p.rbpActuel))}
      ${kpi("Revenu brut potentiel", argentDe(p.rbpPotentiel), "loyerPotentiel")}
      ${kpi("RNE actuel", argentDe(p.rneActuel))}
      ${kpi("RNE potentiel", argentDe(p.rnePotentiel))}
      ${kpi("RNE annuel ajouté", argentDe(p.ajoutNoi), "", true)}
      ${kpi("Valeur créée au TGA saisi", argentDe(p.creationValeur), "tga")}
    </div><p class="aide">Le passage est à l'année ${esc(r.entrees.anneePassage)}. La valeur créée reprend le RNE ajouté divisé par le TGA saisi. Ce n'est pas un prix de vente.</p></section>`);
  }
  if (r.occupant.actif) {
    const cout = r.occupant.coutMensuelNet;
    const lib = cout < 0 ? "Surplus mensuel après les loyers" : "Coût net mensuel de logement";
    cartes.push(`<section class="carte"><h2>J'habite un logement</h2><div class="kpis">${kpi(lib, argentDe(Math.abs(cout)), "occupant", true)}</div><p class="aide">${esc(AIDES.occupant)}</p></section>`);
  }
  $("cartes-partagees").innerHTML = cartes.join("");

  const f = r.valeur.fourchette;
  const lignesMeth = f.methodes.map((m) => `<tr><td>${esc(m.nom)}</td><td>${argentDe(m.b)}</td><td>${argentDe(m.c)}</td><td>${argentDe(m.h)}</td><td>${m.utilisee ? pctDe(m.poids) : "—"}</td></tr>`).join("");
  const matrice = r.valeur.matrice.filter((c) => c.ecartPb === 0 || c.chocNoi === 0).slice(0, 9);
  const sens = `<table><caption>Sensibilité revenu / TGA</caption><thead><tr><th>Écart de RNE</th><th>TGA</th><th>Valeur</th></tr></thead><tbody>${matrice.map((c) => `<tr><td>${pctDe(c.chocNoi)}</td><td>${pctDe(c.tga)}</td><td>${argentDe(c.valeur)}</td></tr>`).join("")}</tbody></table>`;
  const mun = r.valeur.municipale;
  const v = r.vendeur;
  $("panneau-vendeur").innerHTML = `
    <h2>Mode Vendeur (Valeur &amp; produit net)</h2>
    <div class="fourchette-chiffres">
      <div><span>Bas</span><b>${argentDe(f.bas)}</b></div>
      <div class="centrale"><span>Central</span><b>${argentDe(f.central)}</b></div>
      <div><span>Haut</span><b>${argentDe(f.haut)}</b></div>
    </div>
    <p class="aide">${esc(AIDES.fourchette)} ${f.nbMethodes} méthode(s) dans le rapprochement.</p>
    ${graphiqueFourchette(r.valeur)}
    <div class="table-wrap"><table><thead><tr><th>Méthode</th><th>Bas</th><th>Central</th><th>Haut</th><th>Poids</th></tr></thead><tbody>${lignesMeth}</tbody></table></div>
    <h3>Évaluation municipale (référence, hors rapprochement)</h3>
    <div class="kpis">
      ${kpi("Rôle total", argentDe(mun.total))}
      ${kpi("Facteur", mun.facteur ? String(mun.facteur).replace(".", ",") : "n.d.")}
      ${kpi("Rôle × facteur", argentDe(mun.marche))}
    </div>
    <div class="table-wrap">${sens}</div>
    <h3>Produit net vendeur ${aide("produitNet")}</h3>
    <div class="kpis">
      ${kpi("Prix de vente retenu", argentDe(v.prixVente), "", true)}
      ${kpi("Courtage et frais", argentDe(v.fraisVente))}
      ${kpi("Solde et pénalité", argentDe(v.dette))}
      ${kpi("Prix de base rajusté", argentDe(v.prixBaseRajuste))}
      ${kpi("Gain en capital indicatif", argentDe(v.gainCapital))}
      ${kpi("Impôt indicatif", v.impotCalcule ? argentDe(v.impot) : "Non calculé")}
      ${kpi("Produit net", argentDe(v.produitNet), "", true)}
    </div>
    <p class="aide">${esc(v.avertissement)}</p>
  `;

  const k = r.kpis;
  const fin = r.acquisition.financement;
  const lignesProg = r.programmes.map((p) => `<tr>
    <td>${esc(p.nom)}<br><span class="aide">${pctDe(p.ltvMax)} · ${esc(p.amort)} ans · RCD min. ${String(p.dcrMin).replace(".", ",")}</span></td>
    <td>${argentDe(p.lb)}</td>
    <td>${argentDe(p.prime)}<br><span class="aide">${pctDe(p.tauxPrime)}</span></td>
    <td>${argentDe(p.mise)}</td>
    <td>${argentDe(p.liquidites)}</td>
    <td>${argentDe(p.versementMensuel)}</td>
    <td>${argentDe(p.cashflowAn1)}</td>
    <td>${pctDe(p.coc)}</td>
    <td>${p.dcr == null ? "n.d." : p.dcr.toLocaleString("fr-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
  </tr>`).join("");
  const progTable = r.nb >= 5 ? `
    <h3>Cinq programmes, côte à côte ${aide("aph")}</h3>
    <p class="aide">Prêt maximal = le plus petit entre le plafond de prêt-valeur et le prêt que le RCD permet. Même taux saisi (${esc(String(r.entrees.taux).replace(".", ","))} %) pour comparer la structure. Le taux assuré peut différer. À confirmer avec le prêteur. ${r.entrees.normaliser ? "Les dépenses normalisées servent au RNE de souscription." : ""}</p>
    <div class="table-wrap"><table>
      <thead><tr><th>Programme</th><th>Prêt</th><th>Prime SCHL</th><th>Mise de fonds</th><th>Liquidités</th><th>Versement / mois</th><th>Flux an 1</th><th>Cash-on-cash</th><th>RCD</th></tr></thead>
      <tbody>${lignesProg}</tbody>
    </table></div>` : `<p class="aide">Le tableau APH Select, SCHL standard et conventionnel s'affiche à partir de 5 logements.</p>`;
  const lignesAns = r.projection.map((an) => `<tr>
    <td>${an.annee}</td>
    <td>${argentDe(an.rbp)}</td>
    <td>${argentDe(an.rne)}</td>
    <td class="masquer-impression">${argentDe(an.service)}</td>
    <td>${argentDe(an.cashflow)}</td>
    <td>${argentDe(an.fluxCumul)}</td>
    <td class="masquer-impression">${argentDe(an.principal)}</td>
    <td class="masquer-impression">${argentDe(an.solde)}</td>
    <td>${argentDe(an.valeur)}</td>
    <td>${argentDe(an.equite)}</td>
    <td>${argentDe(an.refinancable)}</td>
    <td class="masquer-impression">${argentDe(an.enrichissement)}</td>
  </tr>`).join("");
  $("panneau-investisseur").innerHTML = `
    <h2>Mode Investisseur / Acheteur (Analyse de deal)</h2>
    <p class="aide">Scénario : ${esc(fin.nom)}. Liquidités à la clôture ${argentDe(r.acquisition.liquidites)}, dont droits de mutation ${argentDe(r.acquisition.dmi.montant)} (${esc(r.acquisition.dmi.nom)}).</p>
    <div class="kpis">
      ${kpi("TGA", pctDe(k.tga), "tga", true)}
      ${kpi("MRB", foisDe(k.mrb), "mrb")}
      ${kpi("MRN", foisDe(k.mrn), "mrn")}
      ${kpi("Prix par logement", argentDe(k.prixParLogement))}
      ${kpi("RCD", k.rcd == null ? "n.d." : k.rcd.toLocaleString("fr-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }), "rcd")}
      ${kpi("Flux mensuel", argentDe(k.cashflowMensuel))}
      ${kpi("Flux annuel", argentDe(k.cashflowAnnuel), "", true)}
      ${kpi("Cash-on-cash", pctDe(k.coc), "coc")}
      ${kpi("Enrichissement An 1", argentDe(k.enrichissementAn1), "enrichissement", true)}
      ${kpi("Enrichissement An 1 (%)", pctDe(k.enrichissementAn1Pct))}
      ${kpi("Équité à l'an " + k.horizon, argentDe(k.equiteHorizon))}
      ${kpi("Montant refinançable", argentDe(k.refinancableHorizon), "refi")}
      ${kpi("Liquidités requises", argentDe(k.liquidites), "liquidites")}
      ${kpi("Année de flux positif", k.anneeCashflowPositif ? `An ${k.anneeCashflowPositif}` : "Au-delà de l'horizon")}
      ${kpi("TRI", pctDe(k.tri), "tri", true)}
      ${kpi("VAN", argentDe(k.van), "van")}
      ${kpi("MIRR", pctDe(k.mirr), "mirr")}
    </div>
    <h3>Flux de trésorerie et enrichissement cumulé</h3>
    ${graphiqueFlux(r.projection)}
    <h3>Équité créée et montant refinançable</h3>
    ${graphiqueEquite(r.projection)}
    ${progTable}
    <h3>Projection année par année</h3>
    <div class="table-wrap"><table>
      <thead><tr><th>Année</th><th>Revenu brut</th><th>RNE</th><th class="masquer-impression">Service de la dette</th><th>Flux</th><th>Flux cumulé</th><th class="masquer-impression">Capital remboursé</th><th class="masquer-impression">Solde</th><th>Valeur</th><th>Équité</th><th>Refinançable</th><th class="masquer-impression">Enrichissement</th></tr></thead>
      <tbody>${lignesAns}</tbody>
    </table></div>
    <p class="aide">${esc(TEXTE_DISCLAIMER)}</p>
  `;
  const villeNom = PARAMETERS.villes[r.entrees.ville]?.nom || r.entrees.ville;
  $("resume-impression").innerHTML = `<p><strong>${esc(r.entrees.nomAnalyse || "Analyse")}</strong> — ${esc(r.entrees.municipalite || villeNom)} — ${esc(r.nb)} logement(s) — prix ${argentDe(r.entrees.prix)}</p>`;
  annoncer(r);
}

function annoncer(r) {
  const f = r.valeur.fourchette;
  const texte = mode === "vendeur"
    ? `Mode vendeur. Valeur centrale ${argentDe(f.central)}. Produit net ${argentDe(r.vendeur.produitNet)}. ${r.nb} logements.`
    : `Mode investisseur. Flux annuel ${argentDe(r.kpis.cashflowAnnuel)}. TRI ${pctDe(r.kpis.tri)}. Liquidités ${argentDe(r.kpis.liquidites)}.`;
  $("annonce").textContent = texte;
}

function peindreZonage() {
  try {
  const ref = referencesZonage(etat.municipalite || etat.ville);
  const liens = (ref.entrees || []).slice(0, 8).map((e) => `<li><a href="${esc(e.url)}">${esc(e.typeDocument)} — ${esc(e.municipalite)}</a></li>`).join("");
  $("zonage-corps").innerHTML = `
    <p>${esc(ref.texteVerification)}</p>
    ${liens ? `<ul>${liens}</ul>` : "<p>Aucune référence cataloguée pour cette municipalité. Le règlement municipal a préséance.</p>"}
  `;
  const lireZ = (id) => num($(id)?.value);
  const tM2 = lireZ("z_tM2");
  if (!(tM2 > 0)) {
    $("residuel-corps").innerHTML = "<p class=\"aide\">Saisissez la superficie du terrain et au moins un maximum de la grille pour voir une valeur résiduelle.</p>";
    return;
  }
  const res = evaluerResiduel({
    ville: etat.ville,
    tM2,
    prixT: lireZ("z_prixT"),
    supLog: lireZ("z_supLog"),
    loyerT: lireZ("z_loyerT"),
    inocT: lireZ("z_inocT"),
    depT: lireZ("z_depT"),
    tgaT: lireZ("z_tgaT"),
    coutT: lireZ("z_coutT"),
    mousT: 0,
    redevT: 0,
    tauxCT: 0,
    dureeCT: 0,
    margeT: 0,
    valAgri: 0,
    taxesT: 0,
    tauxPort: 0,
    dureePort: 0,
    s1Nom: "Grille saisie",
    s1Grille: lireZ("z_grille"),
    s1Cos: lireZ("z_cos"),
    s1Empr: lireZ("z_empr"),
    s1Et: lireZ("z_et"),
  });
  const scenario = res.best || res.scen?.[0];
  const nLog = scenario ? scenario.n : null;
  const residuel = scenario ? scenario.res : res.prixMax;
  $("residuel-corps").innerHTML = `<div class="kpis">${kpi("Logements selon la grille saisie", nLog == null ? "n.d." : numFmt.format(nLog))}${kpi("Valeur résiduelle", argentDe(residuel))}${kpi("Prix maximal indicatif", argentDe(res.prixMax))}</div><p class="aide">Vérifiez la grille auprès de la municipalité avant d'en tirer une conclusion. Ce chiffre n'est pas une évaluation agréée.</p>`;
  } catch {
    $("residuel-corps").textContent = "La valeur résiduelle n'a pas pu être calculée avec les chiffres saisis.";
  }
}

function recalculer() {
  resultat = calculerDeal(etat);
  etat.ville = resultat.entrees.ville;
  peindreResultats(resultat);
  peindreZonage();
}

function planifier() {
  const b = $("banniere-exemple");
  if (b) b.hidden = true;
  clearTimeout(timer);
  timer = setTimeout(recalculer, 80);
}

function charger(nouvelEtat, estExemple) {
  etat = nouvelEtat;
  $("banniere-exemple").hidden = !estExemple;
  peindreChamps();
  recalculer();
}

function lireSauvegardes() {
  try {
    const liste = JSON.parse(localStorage.getItem(CLE_STOCK) || "[]");
    return Array.isArray(liste) ? liste : [];
  } catch {
    return [];
  }
}

function peindreSauvegardes() {
  const liste = lireSauvegardes();
  const hote = $("liste-analyses");
  hote.innerHTML = "";
  if (!liste.length) return;
  const titre = document.createElement("h2");
  titre.textContent = "Analyses enregistrées sur cet appareil";
  hote.appendChild(titre);
  const ul = document.createElement("ul");
  for (const item of liste) {
    const li = document.createElement("li");
    const nom = document.createElement("button");
    nom.type = "button";
    nom.className = "bouton-secondaire";
    const quand = item.date ? new Date(item.date).toLocaleString("fr-CA") : "";
    nom.textContent = `${item.nom || "Analyse"} — ${quand}`;
    nom.addEventListener("click", () => charger({ ...entreesVides(), ...(item.etat || {}) }, false));
    const del = document.createElement("button");
    del.type = "button";
    del.className = "bouton-secondaire";
    del.textContent = "Supprimer";
    del.addEventListener("click", () => {
      const reste = lireSauvegardes().filter((x) => x.id !== item.id);
      localStorage.setItem(CLE_STOCK, JSON.stringify(reste));
      peindreSauvegardes();
    });
    li.append(nom, document.createTextNode(" "), del);
    ul.appendChild(li);
  }
  hote.appendChild(ul);
}

function sauver() {
  try {
    const liste = lireSauvegardes();
    const item = {
      id: `${Date.now()}`,
      nom: etat.nomAnalyse || `Analyse du ${new Date().toLocaleDateString("fr-CA")}`,
      date: new Date().toISOString(),
      etat,
    };
    liste.unshift(item);
    localStorage.setItem(CLE_STOCK, JSON.stringify(liste.slice(0, 20)));
    peindreSauvegardes();
    $("lien-etat").textContent = "Analyse enregistrée sur cet appareil.";
  } catch {
    $("lien-etat").textContent = "L'enregistrement sur cet appareil n'a pas abouti. Vous pouvez copier le lien de l'analyse.";
  }
}

async function copierLien() {
  const code = encoderEtat(etat);
  const url = `${location.origin}${location.pathname}${location.search}#analyse=${code}`;
  history.replaceState(null, "", `#analyse=${code}`);
  try {
    await navigator.clipboard.writeText(url);
    $("lien-etat").textContent = "Lien copié.";
  } catch {
    $("lien-etat").textContent = url;
  }
}

function brancherLead() {
  const form = $("formulaire-lead");
  const message = $("lead-message");
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    message.className = "";
    const saisie = {
      prenom: $("lead-prenom").value,
      nom: $("lead-nom").value,
      telephone: $("lead-telephone").value,
      courriel: $("lead-courriel").value,
      consentement: $("consentement").checked,
      hp: $("hp").value,
      mode,
    };
    const construit = construireLeadCalculateur(saisie, resultat, {
      utm: lireUtm(location.search),
      pageOrigine: "https://vendremonplex.com/evaluation-bloc.html",
    });
    if (!construit.ok && construit.raison === "hp") {
      message.className = "lead-ok";
      message.textContent = "Merci. Un courtier peut vous revenir si une relecture est utile.";
      return;
    }
    if (!construit.ok) {
      message.className = "lead-err";
      message.textContent = construit.erreurs.join(" ");
      return;
    }
    const bouton = form.querySelector('button[type="submit"]');
    bouton.disabled = true;
    const envoi = await envoyerLeadCalculateur(construit.payload, { fetchImpl: fetch });
    bouton.disabled = false;
    if (envoi.envoye) {
      message.className = "lead-ok";
      message.textContent = "Analyse transmise. Un courtier de l'Équipe Chiasson De Francesco peut vous contacter pour la relecture. Rien ne vous oblige à poursuivre.";
      form.reset();
      return;
    }
    message.className = "lead-err";
    message.textContent = "La transmission n'a pas abouti. Vous pouvez joindre l'Équipe Chiasson De Francesco au 819-919-4631 ou à info@vendremonplex.com.";
  });
}

function fermerAides(sauf) {
  for (const tip of document.querySelectorAll(".infobulle")) {
    if (tip !== sauf) tip.hidden = true;
  }
  for (const btn of document.querySelectorAll(".aide-btn")) {
    if (!sauf || btn.getAttribute("aria-controls") !== sauf.id) btn.setAttribute("aria-expanded", "false");
  }
}

function demarrer() {
  const racine = $("calculateur");
  racine.innerHTML = squelette();
  const depuisLien = decoderEtat(location.hash);
  if (depuisLien) charger(depuisLien, false);
  else charger(exempleParId("4plex-sherbrooke"), true);

  $("form-calc").addEventListener("submit", (ev) => ev.preventDefault());
  $("form-calc").addEventListener("input", (ev) => {
    if (!(ev.target instanceof HTMLElement)) return;
    lireChamp(ev.target);
    planifier();
  });
  $("form-calc").addEventListener("click", (ev) => {
    const retirer = ev.target.closest("[data-retirer]");
    if (!retirer) return;
    const i = Number(retirer.dataset.retirer);
    etat.unites.splice(i, 1);
    if (!etat.unites.length) etat.unites.push({ type: "Logement", nombre: 1, actuel: 0, potentiel: 0, occupe: false });
    peindreUnites();
    planifier();
  });
  $("btn-ajout-unite").addEventListener("click", () => {
    etat.unites.push({ type: "Logement", nombre: 1, actuel: 0, potentiel: 0, occupe: false });
    peindreUnites();
    planifier();
  });
  $("btn-fiche").addEventListener("click", () => {
    const fiche = parseListing($("fiche").value);
    const resume = $("fiche-resume");
    resume.hidden = false;
    if (fiche.vide) {
      resume.textContent = "Aucun champ reconnu. Collez le prix, le nombre de logements ou les loyers, les taxes et la municipalité.";
      return;
    }
    etat = appliquerFiche(etat, fiche);
    resume.textContent = fiche.resume;
    $("banniere-exemple").hidden = true;
    peindreChamps();
    recalculer();
  });
  $("btn-ex-4").addEventListener("click", () => charger(exempleParId("4plex-sherbrooke"), true));
  $("btn-ex-6").addEventListener("click", () => charger(exempleParId("6plex-estrie"), true));
  $("btn-reset").addEventListener("click", () => {
    $("fiche").value = "";
    $("fiche-resume").hidden = true;
    charger(entreesVides(), false);
    $("lien-etat").textContent = "Champs remis à zéro.";
  });
  $("mode-vendeur").addEventListener("click", () => fixerMode("vendeur"));
  $("mode-investisseur").addEventListener("click", () => fixerMode("investisseur"));
  $("btn-refi-75").addEventListener("click", () => { etat.refiLtv = 75; $("f_refiLtv").value = "75"; planifier(); });
  $("btn-refi-80").addEventListener("click", () => { etat.refiLtv = 80; $("f_refiLtv").value = "80"; planifier(); });
  $("btn-sauver").addEventListener("click", sauver);
  $("btn-lien").addEventListener("click", () => { copierLien(); });
  $("btn-imprimer").addEventListener("click", () => window.print());
  $("champs-residuel").addEventListener("input", () => planifier());
  racine.addEventListener("click", (ev) => {
    const btn = ev.target.closest(".aide-btn");
    if (!btn) return;
    const tip = document.getElementById(btn.getAttribute("aria-controls"));
    const ouvrir = tip?.hidden;
    fermerAides(ouvrir ? tip : null);
    if (tip && ouvrir) {
      tip.hidden = false;
      btn.setAttribute("aria-expanded", "true");
    }
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") fermerAides(null);
  });
  peindreSauvegardes();
  brancherLead();
}

demarrer();
