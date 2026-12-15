// Interface du calculateur double mode. Le calcul reste dans le navigateur.
// Le formulaire de suivi est l'iframe GoHighLevel. Le résumé se copie dans le presse-papiers.

import { num, PARAMETERS, referencesZonage, evaluerResiduel } from "./calculateur/evaluation_bloc_v3.js";
import {
  AIDES,
  TEXTE_DISCLAIMER,
  calculerDeal,
  parseAddenda,
  appliquerAddenda,
  lireLienAnnonce,
  analyseIndicativeLien,
  estimationVendeurRapide,
  modeDepuisUrl,
  construireLeadCalculateur,
  envoyerLeadCalculateur,
  entreesVides,
  exempleParId,
  encoderEtat,
  decoderEtat,
  formaterResumeAnalyse,
  graphiqueFlux,
  graphiqueEquite,
  graphiqueFourchette,
} from "./calculateur/calculateur_deal.js";
import { calculerInvestisseur, ctxDepuisEtat, lecturePanneaux, listerProgrammes, mentionStatut, tableauPlafondsCinq, DATE_PARAMETRES } from "./calculateur/financement_v4.js";
import { comparerLoyersSchl, estimerTaxes, municipaliteDepuisNom, trouverAdresse } from "./calculateur/adresse_role.js";
import { texteDepuisPdf } from "./calculateur/lire_pdf.js";

const CLE_STOCK = "vendremonplex.analyses.v1";
const argent = new Intl.NumberFormat("fr-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 });
const cents = new Intl.NumberFormat("fr-CA", { style: "currency", currency: "CAD", minimumFractionDigits: 2, maximumFractionDigits: 2 });
let PARAMS_FIN = null;
const pctFmt = new Intl.NumberFormat("fr-CA", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 2 });
const numFmt = new Intl.NumberFormat("fr-CA", { maximumFractionDigits: 0 });

const TEXTES = new Set(["nomAnalyse", "municipalite", "ville", "frequence", "programmeRetenu", "dateCloture", "plusValue", "programmeV4"]);
const CASES = new Set(["constructionNeuve", "renovationsFinancees", "normaliser"]);
const GLISSIERES = {
  prix: { min: 0, max: 3000000, step: 5000 },
  taux: { min: 0, max: 12, step: 0.05 },
  misePct: { min: 0, max: 100, step: 1 },
};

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

function affixes(label) {
  if (/\(\$/.test(label)) return { prefix: "$", suffix: "" };
  if (/\(%\)/.test(label)) return { prefix: "", suffix: "%" };
  if (/années/.test(label)) return { prefix: "", suffix: "ans" };
  return { prefix: "", suffix: "" };
}

function champ(name, label, aideCle, extra = "") {
  const aff = affixes(label);
  const g = GLISSIERES[name];
  const slider = g
    ? `<input type="range" class="glissiere" id="g_${name}" data-pour="${name}" min="${g.min}" max="${g.max}" step="${g.step}" aria-label="${esc(label)}">`
    : "";
  return `<div class="champ"><div class="avec-aide"><label for="f_${name}">${esc(label)}</label>${aideCle ? aide(aideCle) : ""}</div><div class="saisie">${aff.prefix ? `<span class="affixe" aria-hidden="true">${aff.prefix}</span>` : ""}<input id="f_${name}" name="${esc(name)}" type="text" inputmode="decimal" autocomplete="off" ${extra}>${aff.suffix ? `<span class="affixe" aria-hidden="true">${aff.suffix}</span>` : ""}</div>${slider}</div>`;
}

function champTexte(name, label, extra = "") {
  return `<div class="champ"><label for="f_${name}">${esc(label)}</label><div class="saisie"><input id="f_${name}" name="${esc(name)}" type="text" autocomplete="off" ${extra}></div></div>`;
}

function optionsVille() {
  return Object.entries(PARAMETERS.villes).map(([id, v]) => `<option value="${esc(id)}">${esc(v.nom)}</option>`).join("");
}

function optionsPassage() {
  return [1, 2, 3, 4, 5].map((n) => `<option value="${n}">Année ${n}</option>`).join("");
}

function squelette() {
  return `
    <section id="choix-parcours" class="choix-parcours pas-imprimer">
      <h2>Vous êtes</h2>
      <div class="cartes-choix">
        <button type="button" id="choix-vendeur">
          <strong>Propriétaire qui pense vendre</strong>
          <span lang="en">Owner thinking of selling</span>
        </button>
        <button type="button" id="choix-investisseur">
          <strong>Investisseur ou acheteur</strong>
          <span lang="en">Investor or buyer</span>
        </button>
      </div>
    </section>
    <p id="ligne-changer" class="ligne-changer pas-imprimer" hidden><button type="button" id="btn-changer">Changer</button></p>
    <section id="parcours-vendeur" class="parcours-vendeur pas-imprimer" hidden>
      <h2>Votre immeuble</h2>
      <p class="aide">Quatre renseignements suffisent pour une estimation indicative. L'adresse remplit le rôle lorsqu'il est dans l'index.</p>
      <div class="champ"><label for="adresse-vendeur">Adresse</label><div class="saisie"><input id="adresse-vendeur" type="text" autocomplete="off" placeholder="Numéro et rue"></div><ul id="suggestions-vendeur" class="suggestions" hidden></ul></div>
      <div id="role-vendeur"></div>
      <div id="schl-vendeur"></div>
      <div class="grille cols-2">
        <div class="champ"><label for="rap-ville">Ville</label><div class="saisie"><select id="rap-ville">${optionsVille()}</select></div></div>
        <div class="champ"><label for="rap-nb">Nombre de logements</label><div class="saisie"><input id="rap-nb" inputmode="numeric" type="text" autocomplete="off"></div></div>
        <div class="champ"><label for="rap-revenu">Revenus de loyers</label><div class="saisie"><span class="affixe">$</span><input id="rap-revenu" inputmode="decimal" type="text" autocomplete="off"><select id="rap-periode" aria-label="Période des revenus"><option value="mensuel">/ mois</option><option value="annuel">/ an</option></select></div></div>
        <div class="champ"><label for="rap-taxes">Taxes municipales (facultatif)</label><div class="saisie"><span class="affixe">$</span><input id="rap-taxes" inputmode="decimal" type="text" autocomplete="off"><span class="affixe">/ an</span></div></div>
      </div>
      <div id="resultat-vendeur" hidden></div>
      <section id="offre-vendeur" class="offre-analyse" hidden>
        <p class="pourquoi">Ces quelques chiffres ne remplacent pas une lecture des baux et des comptes. L'équipe peut préparer l'analyse complète de votre immeuble.</p>
        <h3>Recevez l'analyse complète de votre immeuble par l'Équipe Chiasson De Francesco</h3>
        <form id="forme-vendeur" autocomplete="on">
          <div class="grille cols-2">
            <div class="champ"><label for="vend-prenom">Prénom</label><div class="saisie"><input id="vend-prenom" type="text" autocomplete="given-name" required></div></div>
            <div class="champ"><label for="vend-courriel">Courriel</label><div class="saisie"><input id="vend-courriel" type="email" autocomplete="email" required></div></div>
            <div class="champ"><label for="vend-telephone">Téléphone (facultatif)</label><div class="saisie"><input id="vend-telephone" type="tel" autocomplete="tel"></div></div>
          </div>
          <label class="case" for="vend-consentement"><input id="vend-consentement" type="checkbox" required><span>J'accepte que l'Équipe Chiasson De Francesco utilise ces renseignements pour me transmettre l'analyse de mon immeuble.</span></label>
          <div class="ligne-boutons"><button type="submit" class="bouton">Recevoir l'analyse</button></div>
          <p id="vend-etat" class="aide" role="status"></p>
        </form>
      </section>
      <details id="affiner-vendeur" class="affiner">
        <summary>Affiner moi-même (facultatif)</summary>
        <p class="aide">Le calculateur détaillé reprend vos chiffres. Les autres postes restent à leur valeur estimée tant que vous ne les changez pas.</p>
      </details>
    </section>
    <div class="barre-controle pas-imprimer">
      <div class="modes" role="radiogroup" aria-label="Mode du calculateur">
        <button type="button" id="mode-vendeur" role="radio" aria-checked="true" aria-label="Mode Vendeur, valeur et produit net">Mode Vendeur</button>
        <button type="button" id="mode-investisseur" role="radio" aria-checked="false" aria-label="Mode Investisseur ou acheteur, analyse de deal">Mode Investisseur / Acheteur</button>
      </div>
      <div class="presets" role="group" aria-label="Exemples">
        <button type="button" id="btn-ex-4">4plex Sherbrooke</button>
        <button type="button" id="btn-ex-6">6 logements Magog</button>
        <button type="button" id="btn-reset">Réinitialiser</button>
      </div>
    </div>
    <div id="bande-kpi" class="bande-kpi pas-imprimer" aria-live="polite"></div>
    <p id="banniere-exemple" class="banniere-exemple" hidden>Exemple chargé. Les chiffres servent à voir l'outil. Remplacez-les par ceux de l'immeuble.</p>
    <section class="parcours-annonce tiroir-fiche pas-imprimer" id="parcours-annonce">
      <h2>Collez le lien de l'annonce</h2>
      <p class="aide">Une seule étape. Le lien suffit pour une estimation indicative. Rien n'est téléchargé.</p>
      <div class="champ"><label for="adresse-investisseur">Adresse</label><div class="saisie"><input id="adresse-investisseur" type="text" autocomplete="off" placeholder="Numéro et rue"></div><ul id="suggestions-investisseur" class="suggestions" hidden></ul></div>
      <div id="role-investisseur"></div>
      <div id="schl-investisseur"></div>
      <div class="ligne-lien">
        <label class="visually-hidden" for="lien-annonce">Lien de l'annonce</label>
        <input id="lien-annonce" type="url" inputmode="url" autocomplete="off" placeholder="https://">
        <button type="button" class="bouton" id="btn-analyser">Analyser</button>
      </div>
      <p id="lien-annonce-etat" class="aide" role="status"></p>
      <div id="resultat-lien" hidden></div>
      <section id="offre-analyse" class="offre-analyse" hidden>
        <p class="pourquoi">Le lien ne contient ni le prix ni les loyers de cet immeuble. L'équipe peut préparer l'analyse complète à partir de l'annonce.</p>
        <h3>Recevez l'analyse complète de cet immeuble par l'Équipe Chiasson De Francesco</h3>
        <form id="forme-analyse" autocomplete="on">
          <div class="grille cols-2">
            <div class="champ"><label for="lead-prenom">Prénom</label><div class="saisie"><input id="lead-prenom" name="prenom" type="text" autocomplete="given-name" required></div></div>
            <div class="champ"><label for="lead-courriel">Courriel</label><div class="saisie"><input id="lead-courriel" name="courriel" type="email" autocomplete="email" required></div></div>
            <div class="champ"><label for="lead-telephone">Téléphone (facultatif)</label><div class="saisie"><input id="lead-telephone" name="telephone" type="tel" autocomplete="tel"></div></div>
          </div>
          <label class="case" for="lead-consentement"><input id="lead-consentement" type="checkbox" required><span>J'accepte que l'Équipe Chiasson De Francesco utilise ces renseignements pour me transmettre l'analyse de cet immeuble.</span></label>
          <div class="ligne-boutons"><button type="submit" class="bouton">Recevoir l'analyse</button></div>
          <p id="lead-etat" class="aide" role="status"></p>
        </form>
      </section>
      <details id="affiner" class="affiner">
        <summary>Affiner moi-même (facultatif)</summary>
        <label for="fichier-fiche">Déposer une fiche PDF</label>
        <input id="fichier-fiche" type="file" accept="application/pdf,.pdf">
        <label for="addenda">Collez la section Addenda de l'annonce (et Inclusions/Exclusions si utile)</label>
        <p class="aide">Sélectionnez le texte de l'Addenda sur l'annonce, copiez, collez ici. <span lang="en">Select the Addenda text on the listing, copy it, and paste it here.</span></p>
        <textarea id="addenda" aria-label="Section Addenda de l'annonce" spellcheck="false"></textarea>
        <div class="ligne-boutons"><button type="button" class="bouton" id="btn-addenda">Lire l'addenda</button></div>
        <div id="issu-addenda"></div>
      </details>
    </section>
    <div class="disposition">
      <form id="form-calc" class="colonne-formulaire pas-imprimer" autocomplete="off">
        <details class="bloc" open>
          <summary>Votre immeuble</summary>
          <p class="aide">Commencez par la ville, le nombre de logements et le loyer de chacun. Ce que vous ne connaissez pas peut rester vide ou à la valeur estimée.</p>
          <div class="grille cols-2">
            ${champTexte("nomAnalyse", "Nom de l'analyse", 'maxlength="80"')}
            ${champTexte("municipalite", "Adresse ou ville", 'maxlength="80"')}
            <div class="champ"><label for="f_ville">Ville de référence (loyers et droits de mutation)</label><div class="saisie"><select id="f_ville" name="ville">${optionsVille()}</select></div></div>
            <label class="case seulement-investisseur" for="f_constructionNeuve"><input id="f_constructionNeuve" name="constructionNeuve" type="checkbox"><span>Construction neuve (le palier APH Select 50 points peut aller jusqu'à 95 % du coût)</span></label>
          </div>
        </details>
        <details class="bloc" open>
          <summary>Logements et loyers</summary>
          <div class="table-wrap">
            <table class="table-loyers">
              <thead><tr><th>Type</th><th>Nombre</th><th>Loyer actuel</th><th>Loyer potentiel ${aide("loyerPotentiel")}</th><th>J'habite</th><th></th></tr></thead>
              <tbody id="corps-unites"></tbody>
            </table>
          </div>
          <div class="ligne-boutons"><button type="button" class="bouton-secondaire" id="btn-ajout-unite">Ajouter un type de logement</button></div>
          <div class="champ">
            <label for="f_revenusBruts">Revenus bruts annuels (loyers actuels)</label>
            <div class="saisie"><span class="affixe" aria-hidden="true">$</span><input id="f_revenusBruts" type="text" inputmode="decimal" autocomplete="off" aria-describedby="note-revenus"><span class="affixe" aria-hidden="true">/ an</span></div>
            <input type="range" class="glissiere" id="g_revenus" min="0" max="250000" step="500" aria-label="Revenus bruts annuels">
            <p class="aide" id="note-revenus">Le curseur répartit le total sur les loyers actuels, au prorata. Les autres revenus restent à part.</p>
          </div>
          <div class="grille cols-2">
            <div class="champ"><div class="avec-aide"><label for="f_anneePassage">Année de passage aux loyers potentiels</label>${aide("anneePassage")}</div><div class="saisie"><select id="f_anneePassage" name="anneePassage">${optionsPassage()}</select></div></div>
            ${champ("autresRev", "Autres revenus ($/an)")}
            ${champ("inoc", "Inoccupation et mauvaises créances (%, estimé)")}
          </div>
          <p class="aide" id="note-occupant">« J'habite un logement » sert aux immeubles de 2 à 4 logements. ${AIDES.occupant}</p>
        </details>
        <details class="bloc" open>
          <summary>Dépenses que vous connaissez</summary>
          <div class="grille cols-2">
            ${champ("taxesMun", "Taxes municipales ($/an)")}
            ${champ("taxesScol", "Taxes scolaires ($/an)")}
            ${champ("assur", "Assurances ($/an)")}
            ${champ("energie", "Énergie ($/an)")}
            ${champ("entretien", "Entretien ($/an)")}
            ${champ("reserve", "Réserve de remplacement ($/an, estimé)")}
            ${champ("autres", "Autres dépenses ($/an)")}
            ${champ("gestion", "Gestion (% du revenu effectif, estimé)")}
          </div>
          <div class="seulement-investisseur">
            <label class="case" for="f_normaliser"><input id="f_normaliser" name="normaliser" type="checkbox"><span>Normaliser les dépenses pour 5 logements et plus (normes SCHL / APH Select) ${aide("normaliser")}</span></label>
            ${champ("ratioNorme", "Ratio plancher des dépenses (% du revenu effectif, estimé)")}
          </div>
        </details>
        <details class="bloc" open>
          <summary>Évaluation municipale (rôle), si vous la connaissez</summary>
          <p class="aide">Facultatif. Laissez vide si vous n'avez pas le rôle.</p>
          <div class="grille cols-2">
            ${champ("evalTerrain", "Évaluation municipale — terrain ($)")}
            ${champ("evalBat", "Évaluation municipale — bâtiment ($)")}
          </div>
        </details>
        <details class="bloc bloc-investisseur">
          <summary>Acquisition et financement</summary>
          <div class="grille cols-2">
            ${champ("prix", "Prix d'achat ou prix demandé ($)")}
            ${champ("renovations", "Budget de travaux ($)")}
            <label class="case" for="f_renovationsFinancees"><input id="f_renovationsFinancees" name="renovationsFinancees" type="checkbox"><span>Travaux financés (sinon payés comptant)</span></label>
            ${champ("arv", "Valeur après travaux ($)", "arv")}
            ${champ("misePct", "Mise de fonds (%)")}
            ${champ("taux", "Taux d'intérêt (%, estimé)")}
            ${champ("amort", "Amortissement (années)")}
            <div class="champ"><label for="f_frequence">Fréquence des versements</label><div class="saisie"><select id="f_frequence" name="frequence"><option value="mensuel">Mensuel</option><option value="bihebdo">Aux deux semaines</option><option value="accelere-bihebdo">Accéléré aux deux semaines</option><option value="hebdo">Hebdomadaire</option></select></div></div>
            <div class="champ"><label for="f_programmeRetenu">Scénario de financement des indicateurs</label><div class="saisie"><select id="f_programmeRetenu" name="programmeRetenu"><option value="saisi">Financement saisi (sans prime)</option><option value="aph50">APH Select — 50 points</option><option value="aph70">APH Select — 70 points</option><option value="aph100">APH Select — 100 points</option><option value="schl">SCHL Standard</option><option value="conv">Conventionnel</option></select></div></div>
            ${champ("notaire", "Notaire à l'achat ($)")}
            ${champ("inspection", "Inspection ($)")}
            ${champ("evaluation", "Évaluation pour le prêteur ($)")}
          </div>
          <p class="aide">${AIDES.dmi}</p>
        </details>
        <details class="bloc">
          <summary>Hypothèses de projection (estimées, horizon de 3 à 20 ans)</summary>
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
        <details class="bloc">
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
            ${champ("facteur", "Facteur comparatif (estimé : celui de la ville si 0)")}
          </div>
        </details>
        <details class="bloc" id="bloc-vente">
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
      <td data-label="Type"><input data-u="${i}" data-k="type" value="${esc(u.type)}" aria-label="Type ${i + 1}"></td>
      <td data-label="Nombre"><input data-u="${i}" data-k="nombre" inputmode="numeric" value="${esc(u.nombre)}" aria-label="Nombre ${i + 1}"></td>
      <td data-label="Loyer actuel"><input data-u="${i}" data-k="actuel" inputmode="decimal" value="${esc(u.actuel)}" aria-label="Loyer actuel ${i + 1}"></td>
      <td data-label="Loyer potentiel"><input data-u="${i}" data-k="potentiel" inputmode="decimal" value="${esc(u.potentiel)}" aria-label="Loyer potentiel ${i + 1}"></td>
      <td data-label="J'habite"><input data-u="${i}" data-k="occupe" type="checkbox" ${u.occupe ? "checked" : ""} aria-label="J'habite un logement de ce type"></td>
      <td data-label="Retirer"><button type="button" class="bouton-secondaire" data-retirer="${i}" aria-label="Retirer ce type">×</button></td>
    </tr>`).join("");
}

function loyersActuelsAnnuels() {
  return etat.unites.reduce((total, u) => total + (Number(u.actuel) || 0) * (Number(u.nombre) || 0) * 12, 0);
}

function appliquerRevenusBruts(cibleAnnuelle) {
  const autres = Number(etat.autresRev) || 0;
  const cibleLoyers = Math.max(0, num(cibleAnnuelle) - autres);
  const portes = etat.unites.reduce((total, u) => total + (Number(u.nombre) || 0), 0);
  if (portes <= 0) return;
  const actuel = loyersActuelsAnnuels();
  if (actuel <= 0) {
    const mensuel = Math.round(cibleLoyers / 12 / portes);
    for (const u of etat.unites) if (u.nombre > 0) u.actuel = mensuel;
  } else {
    const ratio = cibleLoyers / actuel;
    for (const u of etat.unites) u.actuel = Math.max(0, Math.round((Number(u.actuel) || 0) * ratio));
  }
  for (const input of document.querySelectorAll('#corps-unites [data-k="actuel"]')) {
    const unite = etat.unites[Number(input.dataset.u)];
    if (unite) input.value = String(unite.actuel);
  }
}

function syncGlissieres() {
  for (const [name, g] of Object.entries(GLISSIERES)) {
    const range = $(`g_${name}`);
    if (!range || document.activeElement === range) continue;
    const val = Number(etat[name]) || 0;
    range.max = String(val > g.max ? Math.ceil(val * 1.15) : g.max);
    range.value = String(val);
  }
  const rangeR = $("g_revenus");
  const inputR = $("f_revenusBruts");
  if (!rangeR || !inputR) return;
  const annuel = Math.round(loyersActuelsAnnuels() + (Number(etat.autresRev) || 0));
  const max = Math.max(200000, Math.ceil(Math.max(annuel, 1) * 1.6 / 1000) * 1000);
  rangeR.max = String(max);
  if (document.activeElement !== rangeR) rangeR.value = String(annuel);
  if (document.activeElement !== inputR) inputR.value = String(annuel);
}

function lectureCourante() {
  if (!PARAMS_FIN || PARAMS_FIN === false) return null;
  return lecturePanneaux(etat, PARAMS_FIN);
}

function peindreBande(r) {
  const hote = $("bande-kpi");
  if (!hote) return;
  const vendeur = mode === "vendeur";
  const lecture = vendeur ? null : lectureCourante();
  const flux = lecture?.sel?.resultat?.an1?.ft ?? r.kpis.cashflowAnnuel;
  const rne = lecture?.sel?.resultat?.exploitation?.rne ?? r.an1Eco.rne;
  const tga = lecture?.sel?.resultat?.exploitation?.tga ?? r.kpis.tga;
  const quatrieme = vendeur ? argentDe(r.vendeur.produitNet) : argentDe(flux);
  const libelle = vendeur ? "Produit net" : "Flux annuel";
  const classe = !vendeur && flux > 0 ? " positif" : "";
  hote.innerHTML = `
    <div class="or"><span>Valeur estimée</span><b>${argentDe(r.valeur.fourchette.central)}</b></div>
    <div><span>RNE</span><b>${argentDe(rne)}</b></div>
    <div><span>TGA</span><b>${pctDe(tga)}</b></div>
    <div class="${classe.trim()}"><span>${esc(libelle)}</span><b>${quatrieme}</b></div>`;
}

function peindreChamps() {
  const form = $("form-calc");
  for (const el of form.querySelectorAll("[name]")) {
    if (!(el.name in etat)) continue;
    if (el.type === "checkbox") el.checked = Boolean(etat[el.name]);
    else el.value = etat[el.name] == null ? "" : String(etat[el.name]);
  }
  peindreUnites();
  marquerAddenda();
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

function marquerAddenda() {
  document.querySelectorAll(".badge-addenda").forEach((el) => el.remove());
  const cles = new Set(etat.champsAddenda || []);
  if (cles.has("unites")) {
    const sommaire = document.querySelector("#corps-unites")?.closest("details")?.querySelector("summary");
    if (sommaire && !sommaire.querySelector(".badge-addenda")) {
      const badge = document.createElement("span");
      badge.className = "badge-addenda";
      badge.textContent = "tiré de l'addenda";
      sommaire.append(" ", badge);
    }
  }
  for (const cle of cles) {
    if (cle === "unites") continue;
    const label = document.querySelector(`label[for="f_${cle}"]`);
    if (!label || label.querySelector(".badge-addenda")) continue;
    const badge = document.createElement("span");
    badge.className = "badge-addenda";
    badge.textContent = "tiré de l'addenda";
    label.append(" ", badge);
  }
}

function peindreIssuAddenda(parsed) {
  const hote = $("issu-addenda");
  if (!hote) return;
  if (!parsed) { hote.innerHTML = ""; return; }
  if (parsed.coupe) {
    hote.innerHTML = `<p class="alerte-annonce">${esc(parsed.messageCoupe)}</p>`;
    return;
  }
  const groupe = parsed.venteGroupee && parsed.venteGroupee.immeubles?.length
    ? `<div class="alerte-annonce"><strong>Vente groupée : ${parsed.venteGroupee.immeubles.length} immeubles doivent être vendus ensemble</strong><ul>${parsed.venteGroupee.immeubles.map((ligne) => `<li>${esc(ligne)}</li>`).join("")}</ul></div>`
    : "";
  const depenses = parsed.depensesAVenir
    ? `<p class="alerte-annonce">Dépenses à venir : les montants ne sont pas dans l'addenda. Les dépenses restent aux valeurs estimées par défaut.</p>`
    : "";
  const points = (parsed.points || []).length
    ? `<div class="points-verifier"><h3>Points à vérifier</h3><ul>${parsed.points.map((p) => `<li>${esc(p)}</li>`).join("")}</ul></div>`
    : "";
  const loyers = (parsed.loyers || []).filter((l) => l.montant > 0);
  const sommaire = loyers.length
    ? `<p class="aide">${loyers.length} logement(s) reconnu(s), ${loyers.map((l) => `${esc(l.type)} ${String(l.montant).replace(".", ",")} $`).join(", ")}. Total ${String(parsed.mensuel).replace(".", ",")} $ / mois.</p>`
    : "";
  hote.innerHTML = `${groupe}${depenses}${sommaire}${points}`;
}

function analyserLien() {
  const lien = lireLienAnnonce($("lien-annonce").value);
  const etatLien = $("lien-annonce-etat");
  const boite = $("resultat-lien");
  const offre = $("offre-analyse");
  if (!lien.ok) {
    etatLien.textContent = "Collez le lien complet de l'annonce. Il commence par https.";
    boite.hidden = true;
    offre.hidden = true;
    return;
  }
  etat.ville = lien.villeId || etat.ville;
  etat.municipalite = [lien.villeNom, lien.quartier].filter(Boolean).join(" — ").slice(0, 80);
  etat.typeAnnonce = lien.typeAnnonce || "";
  etat.quartier = lien.quartier || "";
  etat.noInscription = lien.noInscription || "";
  etat.urlAnnonce = lien.url || "";
  etat.nomAnalyse = [lien.typeAnnonce, lien.villeNom].filter(Boolean).join(", ").slice(0, 80);
  if (lien.nb) {
    etat.unites = Array.from({ length: lien.nb }, () => ({ type: "Logement", nombre: 1, actuel: 0, potentiel: 0, occupe: false }));
  }
  if (lien.villeId && PARAMETERS.villes[lien.villeId]) etat.inoc = PARAMETERS.villes[lien.villeId].inoc.value;
  const lecture = analyseIndicativeLien(lien);
  const ligne = (items) => items.map((item) => `<div><span>${esc(item.libelle)}</span><b>${esc(item.valeur)}</b>${item.note ? `<p class="aide">${esc(item.note)}</p>` : ""}</div>`).join("");
  boite.innerHTML = `
    <p class="libelle-indicatif">${esc(lecture.libelle)}</p>
    <div class="faits-lien">${ligne(lecture.faits)}</div>
    ${lecture.references.length ? `<div class="faits-lien references-lien">${ligne(lecture.references)}</div>` : ""}
    <ul class="absents-lien">${lecture.absents.map((texte) => `<li>${esc(texte)}</li>`).join("")}</ul>`;
  boite.hidden = false;
  offre.hidden = false;
  etatLien.textContent = "";
  peindreChamps();
  recalculer();
}

async function envoyerAnalyseAnnonce(ev) {
  ev.preventDefault();
  const statut = $("lead-etat");
  const construit = construireLeadCalculateur({
    prenom: $("lead-prenom").value,
    nomFacultatif: true,
    courriel: $("lead-courriel").value,
    telephone: $("lead-telephone").value,
    consentement: $("lead-consentement").checked,
    mode: "investisseur",
  }, calculerDeal(etat), { source: "vendremonplex – investisseur" });
  if (!construit.ok) {
    statut.textContent = construit.erreurs[0] || "Le formulaire est incomplet.";
    return;
  }
  statut.textContent = "Envoi en cours.";
  const rep = await envoyerLeadCalculateur(construit.payload);
  statut.textContent = rep.envoye
    ? "C'est envoyé. L'équipe peut préparer l'analyse complète de cet immeuble."
    : "L'envoi n'a pas abouti. Vous pouvez appeler le 819-919-4631 ou écrire à info@vendremonplex.com.";
}

function lireAddendaColle() {
  const parsed = parseAddenda($("addenda").value);
  peindreIssuAddenda(parsed);
  if (!parsed.coupe) {
    etat = appliquerAddenda(etat, parsed);
    peindreChamps();
    marquerAddenda();
    peindreSchl("schl-investisseur");
    recalculer();
  }
}

let catalogueRole = null;
let tauxTaxes = null;
const indexesRole = new Map();

async function chargerCatalogueRole() {
  if (catalogueRole) return catalogueRole;
  const rep = await fetch(new URL("./data/role/index.json", import.meta.url));
  catalogueRole = await rep.json();
  return catalogueRole;
}

async function chargerTauxTaxes() {
  if (tauxTaxes) return tauxTaxes;
  const rep = await fetch(new URL("./data/taux_taxes_municipales.json", import.meta.url));
  tauxTaxes = await rep.json();
  return tauxTaxes;
}

async function chargerIndexRole(id) {
  if (indexesRole.has(id)) return indexesRole.get(id);
  const rep = await fetch(new URL(`./data/role/${id}.json`, import.meta.url));
  const index = await rep.json();
  indexesRole.set(id, index);
  return index;
}

async function suggererAdresses(texte) {
  const url = new URL("https://geoegl.msp.gouv.qc.ca/apis/icherche/geocode");
  url.searchParams.set("type", "adresses");
  url.searchParams.set("q", texte);
  const rep = await fetch(url, { headers: { Accept: "application/json" } });
  if (!rep.ok) return [];
  const data = await rep.json();
  return (data.features || []).slice(0, 5).map((f) => f.properties?.nom).filter(Boolean);
}

function htmlRole(fiche, index, taxes) {
  const ligne = (libelle, valeur) => valeur == null || valeur === "" ? "" : `<div><span>${esc(libelle)}</span><b>${esc(String(valeur))}</b></div>`;
  const taxesHtml = taxes?.ok
    ? `<p>Taxes foncières estimées : <strong>${argentDe(taxes.montant)}</strong> (estimation indicative, taux ${String(taxes.tauxPar100).replace(".", ",")} $ / 100 $, ${esc(String(taxes.annee))}). Eau et égout : ${esc(taxes.eauEgout)}.</p>`
    : `<p>Taxes foncières : taux inconnu pour cette municipalité. Le champ reste manuel.</p>`;
  return `<article class="carte-role">
    <h3>Évaluation municipale</h3>
    <p>Ce n'est pas une valeur marchande.</p>
    <div class="faits-lien">
      ${ligne("Adresse", fiche.adresse)}
      ${ligne("Logements", fiche.logements)}
      ${ligne("Année de construction", fiche.annee)}
      ${ligne("Superficie du terrain (m²)", fiche.superficie)}
      ${ligne("Terrain (RL0402A)", fiche.terrain == null ? null : argentDe(fiche.terrain))}
      ${ligne("Bâtiment (RL0403A)", fiche.batiment == null ? null : argentDe(fiche.batiment))}
      ${ligne("Immeuble (RL0404A)", fiche.immeuble == null ? null : argentDe(fiche.immeuble))}
      ${ligne("Valeur antérieure (RL0405A)", fiche.anterieur == null ? null : argentDe(fiche.anterieur))}
    </div>
    ${taxesHtml}
    <p class="aide">${esc(index.source)}. ${esc(index.licence)}. Exercice ${esc(index.exercice)}. ${esc(index.filtre || "")}</p>
  </article>`;
}

function peindreSchl(hoteId) {
  const hote = $(hoteId);
  if (!hote) return;
  const lecture = comparerLoyersSchl(PARAMETERS, etat.ville, etat.unites);
  if (!lecture.disponible) { hote.innerHTML = ""; return; }
  const moyennes = lecture.moyennes.filter((m) => m.moyenne != null).map((m) => `${esc(m.taille)} ${argentDe(m.moyenne)}`).join(", ");
  const ecarts = lecture.ecarts.map((e) => `<li>${esc(e.type)} : ${argentDe(e.actuel)} saisi, moyenne ${argentDe(e.moyenne)}, écart ${argentDe(e.ecart)}. Potentiel locatif indicatif.</li>`).join("");
  hote.innerHTML = `<article class="carte-role"><h3>Loyers moyens du secteur</h3><p>${moyennes}. Inoccupation ${esc(String(lecture.inoc).replace(".", ","))} %.</p>${ecarts ? `<ul>${ecarts}</ul>` : ""}<p class="aide">Source : ${esc(lecture.source)}</p></article>`;
}

function brancherAdresse(inputId, listeId, hoteId, schlId, apres) {
  const champ = $(inputId);
  const liste = $(listeId);
  let delai = 0;
  const fermer = () => { liste.hidden = true; liste.innerHTML = ""; };
  champ.addEventListener("input", () => {
    clearTimeout(delai);
    const texte = champ.value.trim();
    if (texte.length < 4) { fermer(); return; }
    delai = setTimeout(async () => {
      try {
        const noms = await suggererAdresses(texte);
        liste.innerHTML = noms.map((nom) => `<li><button type="button">${esc(nom)}</button></li>`).join("");
        liste.hidden = noms.length === 0;
        liste.querySelectorAll("button").forEach((btn) => btn.addEventListener("click", () => choisirAdresse(btn.textContent, champ, hoteId, schlId, apres, fermer)));
      } catch {
        fermer();
      }
    }, 250);
  });
}

async function choisirAdresse(nom, champ, hoteId, schlId, apres, fermer) {
  champ.value = nom;
  fermer();
  const catalogue = await chargerCatalogueRole();
  const mun = municipaliteDepuisNom(catalogue, nom);
  const hote = $(hoteId);
  if (!mun) {
    hote.innerHTML = `<p class="aide">Cette municipalité n'est pas encore dans l'index du rôle. Sherbrooke et Magog sont couvertes.</p>`;
    return;
  }
  const index = await chargerIndexRole(mun.id);
  const fiche = trouverAdresse(index, nom);
  if (!fiche) {
    hote.innerHTML = `<p class="aide">Aucune unité de 2 logements ou plus à cette adresse dans le rôle indexé.</p>`;
    return;
  }
  const config = await chargerTauxTaxes();
  const taxes = estimerTaxes(config, mun.id, fiche.logements, fiche.immeuble);
  hote.innerHTML = htmlRole(fiche, index, taxes);
  etat.ville = mun.id;
  etat.municipalite = index.nom;
  if (PARAMETERS.villes[mun.id]) etat.inoc = PARAMETERS.villes[mun.id].inoc.value;
  etat.evalTerrain = fiche.terrain || 0;
  etat.evalBat = fiche.batiment || 0;
  if (fiche.logements >= 2) {
    const actuel = etat.unites?.[0]?.actuel || 0;
    etat.unites = [{ type: "Logement", nombre: fiche.logements, actuel, potentiel: 0, occupe: false }];
  }
  if (taxes.ok) etat.taxesMun = Math.round(taxes.montant);
  apres(fiche, taxes);
  peindreSchl(schlId);
}

function apresAdresseVendeur(fiche, taxes) {
  $("rap-ville").value = etat.ville;
  $("rap-nb").value = String(fiche.logements);
  if (taxes.ok) $("rap-taxes").value = String(Math.round(taxes.montant));
  synchroniserVendeurRapide();
}

function apresAdresseInvestisseur() {
  peindreChamps();
  recalculer();
}

const CLE_PARCOURS = "vendremonplex.parcours";

function revenuAnnuelSaisi() {
  const montant = num($("rap-revenu").value);
  if (!(montant > 0)) return 0;
  return $("rap-periode").value === "annuel" ? montant : montant * 12;
}

function synchroniserVendeurRapide() {
  const ville = $("rap-ville").value;
  const nb = Math.max(0, Math.round(num($("rap-nb").value)));
  const annuel = revenuAnnuelSaisi();
  const taxes = Math.max(0, num($("rap-taxes").value));
  const mensuelPorte = nb > 0 && annuel > 0 ? annuel / 12 / nb : 0;
  etat.ville = ville || etat.ville;
  etat.municipalite = PARAMETERS.villes[etat.ville]?.nom || "";
  if (PARAMETERS.villes[etat.ville]) etat.inoc = PARAMETERS.villes[etat.ville].inoc.value;
  etat.taxesMun = taxes;
  if (nb > 0) {
    etat.unites = [{ type: "Logement", nombre: nb, actuel: Math.round(mensuelPorte * 100) / 100, potentiel: 0, occupe: false }];
  }
  const lecture = estimationVendeurRapide({ ville: etat.ville, nb, revenuAnnuel: annuel, taxesMun: taxes });
  const boite = $("resultat-vendeur");
  const offre = $("offre-vendeur");
  const pret = lecture.revenuAnnuel != null && lecture.logements;
  if (!pret) {
    boite.hidden = true;
    offre.hidden = true;
    return;
  }
  const argentLocal = (v) => v == null ? "n.d." : argentDe(v);
  boite.innerHTML = `
    <p class="libelle-indicatif">${esc(lecture.libelle)}</p>
    <p class="aide">${esc(lecture.avertissement)}</p>
    <div class="faits-lien">
      <div><span>Revenu de loyers</span><b>${argentLocal(lecture.revenuAnnuel)} / an</b></div>
      <div><span>Logements</span><b>${esc(String(lecture.logements))}</b></div>
      ${lecture.inoc != null ? `<div><span>Inoccupation de la ville</span><b>${esc(String(lecture.inoc).replace(".", ","))} %</b><p class="aide">Taux déjà dans l'outil pour cette ville. Ce n'est pas le taux de votre immeuble.</p></div>` : ""}
      ${lecture.apresInoc != null ? `<div><span>Revenu après cette inoccupation</span><b>${argentLocal(lecture.apresInoc)}</b></div>` : ""}
      ${lecture.taxes != null ? `<div><span>Taxes municipales</span><b>${argentLocal(lecture.taxes)}</b></div>` : ""}
      ${lecture.apresTaxes != null ? `<div><span>Après inoccupation et taxes</span><b>${argentLocal(lecture.apresTaxes)}</b></div>` : ""}
    </div>
    <p class="alerte-annonce"><strong>Fourchette de valeur non affichée.</strong> ${esc(lecture.manques.join(" "))}</p>`;
  boite.hidden = false;
  offre.hidden = false;
  peindreChamps();
  peindreSchl("schl-vendeur");
  recalculer();
}

function appliquerParcours(suivant, memoriser) {
  const choix = suivant === "investisseur" ? "investisseur" : "vendeur";
  if (memoriser) {
    try { localStorage.setItem(CLE_PARCOURS, choix); } catch { /* appareil sans stockage */ }
  }
  $("calculateur").dataset.parcours = choix;
  $("choix-parcours").hidden = true;
  $("ligne-changer").hidden = false;
  $("banniere-exemple").hidden = true;
  $("parcours-vendeur").hidden = choix !== "vendeur";
  $("parcours-annonce").hidden = choix !== "investisseur";
  fixerMode(choix);
}

function revenirAuChoix() {
  try { localStorage.removeItem(CLE_PARCOURS); } catch { /* appareil sans stockage */ }
  const url = new URL(window.location.href);
  url.searchParams.delete("mode");
  history.replaceState(null, "", url.pathname + url.search + url.hash);
  $("calculateur").dataset.parcours = "";
  $("choix-parcours").hidden = false;
  $("ligne-changer").hidden = true;
  $("parcours-vendeur").hidden = true;
  $("parcours-annonce").hidden = true;
  $("calculateur").classList.remove("montre-precision");
}

async function envoyerAnalyseVendeur(ev) {
  ev.preventDefault();
  synchroniserVendeurRapide();
  const statut = $("vend-etat");
  const construit = construireLeadCalculateur({
    prenom: $("vend-prenom").value,
    nomFacultatif: true,
    courriel: $("vend-courriel").value,
    telephone: $("vend-telephone").value,
    consentement: $("vend-consentement").checked,
    mode: "vendeur",
  }, calculerDeal(etat), { source: "vendremonplex – vendeur" });
  if (!construit.ok) {
    statut.textContent = construit.erreurs[0] || "Le formulaire est incomplet.";
    return;
  }
  statut.textContent = "Envoi en cours.";
  const rep = await envoyerLeadCalculateur(construit.payload);
  statut.textContent = rep.envoye
    ? "C'est envoyé. L'équipe peut préparer l'analyse complète de votre immeuble."
    : "L'envoi n'a pas abouti. Vous pouvez appeler le 819-919-4631 ou écrire à info@vendremonplex.com.";
}

function fixerMode(suivant) {
  mode = suivant === "investisseur" ? "investisseur" : "vendeur";
  $("calculateur").dataset.mode = mode;
  $("mode-vendeur").setAttribute("aria-checked", mode === "vendeur" ? "true" : "false");
  $("mode-investisseur").setAttribute("aria-checked", mode === "investisseur" ? "true" : "false");
  const tiroir = document.querySelector(".tiroir-fiche");
  if (tiroir && mode !== "investisseur") {
    const affiner = $("affiner");
    if (affiner) affiner.removeAttribute("open");
    $("calculateur").classList.remove("montre-precision");
  }
  if (mode === "investisseur") {
    document.querySelectorAll(".bloc-investisseur").forEach((bloc) => bloc.setAttribute("open", ""));
  }
  if (resultat) {
    peindreBande(resultat);
    annoncer(resultat);
  }
}

function kpi(label, valeur, aideCle, fort = false, extra = "") {
  return `<div class="kpi${fort ? " fort" : ""}${extra ? ` ${extra}` : ""}"><span class="avec-aide">${esc(label)} ${aideCle ? aide(aideCle) : ""}</span><b>${esc(valeur)}</b></div>`;
}

function ctxInvestisseur() {
  return ctxDepuisEtat(etat);
}

function ligneStatut(texte, statut) {
  const marque = mentionStatut(statut);
  return `${texte}${marque ? ` — ${marque}` : ""}`;
}

function tableauHtml(ctx) {
  if (!PARAMS_FIN || ctx.nombreLogements < 5) return "";
  const lignes = tableauPlafondsCinq(ctx, PARAMS_FIN);
  const rows = lignes.map((l) => {
    const r = l.resultat;
    if (!r.ok) return `<tr><td>${esc(l.id)}</td><td colspan="7">${esc(r.raison || "Non admissible")}</td></tr>`;
    const rcd = r.financement.rcd == null ? "n.d." : r.financement.rcd.toLocaleString("fr-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return `<tr><td>${esc(r.programme.nom)}</td><td>${esc(String(l.amort))} ans</td><td>${esc(String(l.tauxPct).replace(".", ","))} %</td><td>${cents.format(r.financement.pb)}</td><td>${cents.format(r.mft.total)}</td><td>${cents.format(r.an1.ft)}</td><td>${rcd}</td><td>${r.contraintParRcd ? "RCD" : "Ratio prêt-valeur"}</td></tr>`;
  }).join("");
  return `<h3 id="tableau-programmes">Plafonds par programme</h3>
    <p class="aide">Prêt le plus élevé permis par le ratio prêt-valeur et par le ratio de couverture. Exemple fictif parmi d'autres au Québec. Taux affiché, à confirmer avec le prêteur. Le conventionnel est estimé.</p>
    <div class="table-wrap"><table>
      <thead><tr><th>Programme</th><th>Amort.</th><th>Taux</th><th>Prêt de base</th><th>Mise de fonds totale</th><th>Flux an 1</th><th>RCD</th><th>Contrainte</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>`;
}

function blocFinancementV4() {
  if (PARAMS_FIN == null) return `<section class="carte bloc-v4"><p class="aide">Chargement des paramètres de financement…</p></section>`;
  if (PARAMS_FIN === false) return `<section class="carte bloc-v4"><p class="aide">Les paramètres de financement n'ont pas pu être chargés.</p></section>`;
  const ctx = ctxInvestisseur();
  const calc = calculerInvestisseur(ctx, PARAMS_FIN);
  const tous = listerProgrammes(ctx, PARAMS_FIN);
  const choisiId = calc.ok ? calc.programme.id : (etat.programmeV4 || "");
  if (calc.ok && etat.programmeV4 !== calc.programme.id) etat.programmeV4 = calc.programme.id;
  const options = tous.map((p) => `<option value="${esc(p.id)}"${p.admissible ? "" : " disabled"}${p.id === choisiId ? " selected" : ""}>${esc(p.nom)}${p.admissible ? "" : ` — ${esc(p.raison)}`}</option>`).join("");
  const cad = (v) => v == null || !Number.isFinite(v) ? "n.d." : cents.format(v);
  const pct = (v) => v == null || !Number.isFinite(v) ? "n.d." : pctFmt.format(v);
  let corps = "";
  if (!calc.ok) {
    corps = `<p class="aide">${esc(calc.raison || "Programme non admissible.")}</p>`;
  } else {
    const e = calc.exploitation;
    const f = calc.financement;
    const m = calc.mft;
    const a = calc.an1;
    const h = calc.horizon;
    const feu = f.rcdMin
      ? `<p class="${f.respecte ? "feu-ok" : "feu-non"}">${f.respecte ? "Respecte le minimum du programme" : "Ne respecte pas le minimum du programme"} (${esc(String(f.rcdMin.valeur).replace(".", ","))})</p>`
      : "";
    const hyps = calc.hypotheses.map((x) => `<li>${esc(ligneStatut(`${x.libelle} : ${x.valeur}`, x.statut))}</li>`).join("");
    corps = `
      <h3>Exploitation</h3>
      <div class="kpis">
        ${kpi("Revenus bruts", cad(e.rbp))}
        ${kpi("Inoccupation", cad(e.inoc))}
        ${kpi("Revenu effectif", cad(e.rbe))}
        ${kpi("Dépenses", cad(e.dep))}
        ${kpi("RNE", cad(e.rne), "", true)}
        ${kpi("TGA", pct(e.tga), "tga")}
      </div>
      <h3>Financement</h3>
      <div class="kpis">
        ${kpi("Mise de fonds", cad(f.mise))}
        ${kpi("Prêt de base", cad(f.pb))}
        ${kpi("Ratio prêt-valeur", pct(f.rpv))}
        ${kpi("Prime", cad(f.prime))}
        ${kpi("Prêt total", cad(f.pt))}
        ${kpi("Versement mensuel", cad(f.versement))}
        ${kpi("Service annuel", cad(f.sd))}
        ${kpi("RCD", f.rcd == null ? "n.d." : f.rcd.toLocaleString("fr-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }), "rcd", true)}
      </div>
      ${feu}
      <p class="aide">${esc(ligneStatut(`RCD au taux de qualification ${pctFmt.format(f.tauxQualif)} : ${f.rcdQualif == null ? "n.d." : f.rcdQualif.toLocaleString("fr-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, "Confirmé"))}. ${f.contraintParRcd ? "Le prêt est limité par le ratio de couverture de la dette." : ""}</p>
      <h3>Mise de fonds totale</h3>
      <div class="kpis">
        ${kpi("Mise", cad(m.mise))}
        ${kpi("Taxe de bienvenue", cad(m.dmi))}
        ${kpi("Taxe sur la prime", cad(m.taxePrime))}
        ${kpi("Frais saisis", cad(m.frais))}
        ${kpi("Total", cad(m.total), "", true)}
      </div>
      <p class="aide">${esc(m.dmiNom)}. ${esc(ligneStatut("Droits de mutation", m.dmiStatut))}${m.dmiNote ? ` ${esc(m.dmiNote)}` : ""} ${esc(ligneStatut(`Taxe sur la prime ${(m.taxeTaux * 100).toLocaleString("fr-CA")} %`, m.taxeRegle))}</p>
      <h3>Rendement de l'an 1</h3>
      <div class="kpis">
        ${kpi("Flux de trésorerie", cad(a.ft), "", false, a.ft > 0 ? "positif" : "")}
        ${kpi("Rendement sur mise de fonds", pct(a.coc))}
        ${kpi("Capital remboursé", cad(a.capital))}
        ${kpi("Plus-value", a.plusValue == null ? "Saisie requise" : cad(a.plusValue))}
        ${kpi("Rendement total", a.rt == null ? "Saisie requise" : pct(a.rt))}
        ${kpi("Rendement total sans plus-value", pct(a.rtSansPv))}
      </div>
      <h3>Horizon de ${esc(String(ctx.horizon))} ans</h3>
      <div class="kpis">
        ${kpi("TRI", h.tri == null ? "Saisie requise" : pct(h.tri), "tri", true)}
        ${kpi("Capital remboursé cumulé", cad(h.capitalCumul))}
        ${kpi("Valeur de revente", h.valeur == null ? "Saisie requise" : cad(h.valeur))}
        ${kpi("Produit net de vente", h.produitNet == null ? "Saisie requise" : cad(h.produitNet))}
        ${kpi("Multiple des capitaux", h.multiple == null ? "n.d." : h.multiple.toLocaleString("fr-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }))}
      </div>
      <h3>Points morts</h3>
      <div class="kpis">
        ${kpi("Occupation", pct(calc.pointsMorts.occupation))}
        ${kpi("Loyer", cad(calc.pointsMorts.loyer))}
      </div>
      <p class="aide">${(calc.pointsMorts.occupation || 0) > 1 ? "Le point mort d'occupation dépasse 100 % : le flux reste négatif même si tous les logements sont loués." : "Le point mort d'occupation est la part du revenu brut qui couvre les dépenses fixes et le service de la dette."}</p>
      <h3>Hypothèses</h3>
      <ul>${hyps}</ul>
      ${tableauHtml(ctx)}`;
  }
  return `<section class="carte bloc-v4" id="bloc-v4">
    <p class="aide">${esc(TEXTE_DISCLAIMER)}</p>
    <h3>Programme de financement</h3>
    <div class="champ"><label for="programme-v4">Programme selon les logements et l'occupation</label><div class="saisie"><select id="programme-v4">${options}</select></div></div>
    <div class="grille cols-2">
      <div class="champ"><label for="date-cloture-v4">Date de clôture</label><div class="saisie"><input id="date-cloture-v4" type="date" value="${esc(etat.dateCloture || "")}"></div></div>
      <div class="champ"><label for="plus-value-v4">Plus-value annuelle (%)</label><div class="saisie"><input id="plus-value-v4" type="text" inputmode="decimal" value="${esc(etat.plusValue || "")}" placeholder="Hypothèse à saisir"></div><p class="aide">Hypothèse. À confirmer avec le prêteur.</p></div>
    </div>
    <p class="aide">Sources et date des paramètres : ${esc(DATE_PARAMETRES)}. <button type="button" class="aide-btn" id="btn-sources-v4" aria-expanded="false" aria-controls="sources-v4">i</button></p>
    <p id="sources-v4" class="aide" hidden>Barèmes de la SCHL, de Sagen, de Garantie Canada, de Revenu Québec et des droits de mutation, consultés le ${esc(DATE_PARAMETRES)}. Les valeurs au statut Hypothèse, Déduit ou à confirmer sont marquées dans la liste.</p>
    ${corps}
  </section>`;
}

function brancherBlocV4() {
  const sel = $("programme-v4");
  if (sel) sel.addEventListener("change", () => { etat.programmeV4 = sel.value; peindreResultats(resultat); });
  const date = $("date-cloture-v4");
  if (date) date.addEventListener("change", () => { etat.dateCloture = date.value; peindreResultats(resultat); });
  const pv = $("plus-value-v4");
  if (pv) pv.addEventListener("change", () => { etat.plusValue = pv.value; peindreResultats(resultat); });
  const btn = $("btn-sources-v4");
  const note = $("sources-v4");
  if (btn && note) btn.addEventListener("click", () => { note.hidden = !note.hidden; btn.setAttribute("aria-expanded", note.hidden ? "false" : "true"); });
}

function peindreResultats(r) {
  peindreBande(r);
  syncGlissieres();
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
  const maxMeth = Math.max(1, ...f.methodes.map((m) => Number(m.c) || 0));
  const lignesMeth = f.methodes.map((m) => `<tr><td>${esc(m.nom)}${m.c > 0 ? `<meter min="0" max="${maxMeth}" value="${Number(m.c)}"></meter>` : ""}</td><td>${argentDe(m.b)}</td><td>${argentDe(m.c)}</td><td>${argentDe(m.h)}</td><td>${m.utilisee ? pctDe(m.poids) : "—"}</td></tr>`).join("");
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
  const lecture = lectureCourante();
  const selR = lecture?.sel?.resultat;
  const ind = lecture?.indicateurs;
  const rcdAff = ind ? ind.rcd : k.rcd;
  const ftAff = ind ? ind.ft : k.cashflowAnnuel;
  const triAff = ind ? ind.tri : k.tri;
  const cocAff = ind ? ind.coc : k.coc;
  const liqAff = ind ? ind.liquidites : k.liquidites;
  const enrichAff = ind ? ind.enrichissementAn1 : k.enrichissementAn1;
  const enrichPctAff = ind ? ind.enrichissementAn1Pct : k.enrichissementAn1Pct;
  const equiteAff = ind ? ind.equiteHorizon : k.equiteHorizon;
  const refiAff = ind ? ind.refinancableHorizon : k.refinancableHorizon;
  const anneePos = ind ? ind.anneeCashflowPositif : k.anneeCashflowPositif;
  const vanAff = ind ? ind.van : k.van;
  const mirrAff = ind ? ind.mirr : k.mirr;
  const horizonAff = ind ? ind.horizon : k.horizon;
  const nomScenario = ind ? ind.nom : fin.nom;
  const projection = lecture ? lecture.projection : r.projection;
  const celluleProgramme = (nom, detail) => `<th scope="row"><span class="prog-nom">${esc(nom)}</span><span class="prog-detail">${esc(detail)}</span></th>`;
  const lignesProg = lecture ? lecture.table.map((l) => {
    const p = l.resultat;
    const triTxt = p.horizon.tri == null ? "n.d." : pctDe(p.horizon.tri);
    const rcdTxt = p.financement.rcd == null ? "n.d." : p.financement.rcd.toLocaleString("fr-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return `<tr>
      ${celluleProgramme(p.programme.nom, `${l.amort} ans · ${String(l.tauxPct).replace(".", ",")} %`)}
      <td>${argentDe(p.financement.pb)}</td>
      <td>${argentDe(p.financement.prime)}</td>
      <td>${argentDe(p.mft.mise)}</td>
      <td>${argentDe(p.mft.total)}</td>
      <td>${argentDe(p.financement.versement)}</td>
      <td>${argentDe(p.an1.ft)}</td>
      <td>${pctDe(p.an1.coc)}</td>
      <td>${rcdTxt}</td>
      <td>${triTxt}</td>
    </tr>`;
  }).join("") : r.programmes.map((p) => `<tr>
    ${celluleProgramme(p.nom, `${p.amort} ans`)}
    <td>${argentDe(p.lb)}</td>
    <td>${argentDe(p.prime)}</td>
    <td>${argentDe(p.mise)}</td>
    <td>${argentDe(p.liquidites)}</td>
    <td>${argentDe(p.versementMensuel)}</td>
    <td>${argentDe(p.cashflowAn1)}</td>
    <td>${pctDe(p.coc)}</td>
    <td>${p.dcr == null ? "n.d." : p.dcr.toLocaleString("fr-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
    <td>${pctDe(k.tri)}</td>
  </tr>`).join("");
  const progTable = (lecture || r.nb >= 5) ? `
    <h3>Cinq programmes, côte à côte ${aide("aph")}</h3>
    <p class="aide">Même scénario que les plafonds : le prêt retenu est limité par le ratio de couverture lorsque celui-ci est plus bas que le ratio prêt-valeur. Taux affiché, à confirmer avec le prêteur. Le TRI est celui de l'horizon saisi, avec la plus-value saisie. Montants arrondis au dollar.</p>
    <div class="table-wrap" id="cinq-programmes"><table class="table-programmes">
      <thead><tr><th>Programme</th><th>Prêt de base</th><th>Prime</th><th>Mise</th><th>Mise de fonds totale</th><th>Versement / mois</th><th>Flux an 1</th><th>Rendement sur mise de fonds</th><th>RCD</th><th>TRI</th></tr></thead>
      <tbody>${lignesProg}</tbody>
    </table></div>` : `<p class="aide">Le tableau APH Select, SCHL standard et conventionnel s'affiche à partir de 5 logements.</p>`;
  const lignesAns = projection.map((an) => `<tr>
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
    ${blocFinancementV4()}
    <p class="aide">Graphiques et projection : ${esc(nomScenario)}. ${selR ? "Même prêt que la ligne de ce programme dans le tableau des plafonds." : `Liquidités à la clôture ${argentDe(r.acquisition.liquidites)}, dont droits de mutation ${argentDe(r.acquisition.dmi.montant)} (${esc(r.acquisition.dmi.nom)}).`}</p>
    <div class="kpis" id="grille-indicateurs">
      ${kpi("TGA", pctDe(selR ? selR.exploitation.tga : k.tga), "tga", true)}
      ${kpi("MRB", foisDe(k.mrb), "mrb")}
      ${kpi("MRN", foisDe(k.mrn), "mrn")}
      ${kpi("Prix par logement", argentDe(k.prixParLogement))}
      ${kpi("RCD", rcdAff == null ? "n.d." : rcdAff.toLocaleString("fr-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }), "rcd")}
      ${kpi("Flux mensuel", argentDe(ftAff == null ? null : ftAff / 12))}
      ${kpi("Flux annuel", argentDe(ftAff), "", false, ftAff > 0 ? "positif" : "")}
      ${kpi("Cash-on-cash", pctDe(cocAff), "coc")}
      ${kpi("Enrichissement An 1", argentDe(enrichAff), "enrichissement", true)}
      ${kpi("Enrichissement An 1 (%)", pctDe(enrichPctAff))}
      ${kpi("Équité à l'an " + horizonAff, argentDe(equiteAff))}
      ${kpi("Montant refinançable", argentDe(refiAff), "refi")}
      ${kpi("Liquidités requises", argentDe(liqAff), "liquidites")}
      ${kpi("Année de flux positif", anneePos ? `An ${anneePos}` : "Au-delà de l'horizon")}
      ${kpi("TRI", pctDe(triAff), "tri", true)}
      ${kpi("VAN", argentDe(vanAff), "van")}
      ${kpi("MIRR", pctDe(mirrAff), "mirr")}
    </div>
    <h3>Flux de trésorerie et enrichissement cumulé</h3>
    ${graphiqueFlux(projection)}
    <h3>Équité créée et montant refinançable</h3>
    ${graphiqueEquite(projection)}
    ${progTable}
    <h3>Projection année par année</h3>
    <div class="table-wrap"><table>
      <thead><tr><th>Année</th><th>Revenu brut</th><th>RNE</th><th class="masquer-impression">Service de la dette</th><th>Flux</th><th>Flux cumulé</th><th class="masquer-impression">Capital remboursé</th><th class="masquer-impression">Solde</th><th>Valeur</th><th>Équité</th><th>Refinançable</th><th class="masquer-impression">Enrichissement</th></tr></thead>
      <tbody>${lignesAns}</tbody>
    </table></div>
    <p class="aide">${esc(TEXTE_DISCLAIMER)}</p>
  `;
  brancherBlocV4();
  const villeNom = PARAMETERS.villes[r.entrees.ville]?.nom || r.entrees.ville;
  $("resume-impression").innerHTML = `<p><strong>${esc(r.entrees.nomAnalyse || "Analyse")}</strong> — ${esc(r.entrees.municipalite || villeNom)} — ${esc(r.nb)} logement(s) — prix ${argentDe(r.entrees.prix)}</p>`;
  annoncer(r);
}

function annoncer(r) {
  const f = r.valeur.fourchette;
  const texte = mode === "vendeur"
    ? `Mode vendeur. Valeur centrale ${argentDe(f.central)}. Produit net ${argentDe(r.vendeur.produitNet)}. ${r.nb} logements.`
    : `Mode investisseur. Flux annuel ${argentDe(lectureCourante()?.sel?.resultat?.an1?.ft ?? r.kpis.cashflowAnnuel)}. TRI ${pctDe(lectureCourante()?.sel?.resultat?.horizon?.tri ?? r.kpis.tri)}.`;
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

async function copierTexte(texte) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(texte);
      return true;
    }
  } catch { /* repli ci-dessous */ }
  try {
    const zone = document.createElement("textarea");
    zone.value = texte;
    zone.setAttribute("readonly", "");
    zone.style.position = "fixed";
    zone.style.left = "-9999px";
    document.body.appendChild(zone);
    zone.select();
    const ok = document.execCommand("copy");
    zone.remove();
    return ok;
  } catch {
    return false;
  }
}

function brancherCopieResume() {
  const bouton = $("btn-copier-resume");
  const message = $("copie-resume-etat");
  if (!bouton || !message) return;
  bouton.addEventListener("click", async () => {
    if (!resultat) {
      message.textContent = "Le résumé sera disponible dès que l'analyse est affichée.";
      return;
    }
    const texte = formaterResumeAnalyse(resultat, mode);
    const ok = await copierTexte(texte);
    if (ok) {
      message.textContent = "Résumé copié!";
      return;
    }
    message.textContent = "La copie automatique n'a pas abouti. Sélectionnez le résumé ci-dessous, puis collez-le dans le formulaire.";
    let zone = $("copie-resume-secours");
    if (!zone) {
      zone = document.createElement("textarea");
      zone.id = "copie-resume-secours";
      zone.readOnly = true;
      zone.rows = 12;
      message.insertAdjacentElement("afterend", zone);
    }
    zone.value = texte;
    zone.focus();
    zone.select();
  });
}

function brancherRepliFormulaire(iframeId, repliId) {
  const frame = $(iframeId);
  const repli = $(repliId);
  if (!frame || !repli) return;
  let vu = false;
  const montrer = () => {
    if (vu) return;
    vu = true;
    const hote = frame.closest(".cdf-form-embed");
    if (hote) hote.hidden = true;
    repli.hidden = false;
  };
  frame.addEventListener("error", montrer);
  frame.addEventListener("load", () => { vu = true; });
  window.setTimeout(() => { if (!vu) montrer(); }, 15000);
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
    const el = ev.target;
    if (el.id === "g_revenus" || el.id === "f_revenusBruts") {
      appliquerRevenusBruts(el.value);
      planifier();
      return;
    }
    if (el.classList.contains("glissiere") && el.dataset.pour) {
      const champLie = $(`f_${el.dataset.pour}`);
      if (champLie) {
        champLie.value = el.value;
        lireChamp(champLie);
      }
      planifier();
      return;
    }
    lireChamp(el);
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
  $("choix-vendeur").addEventListener("click", () => appliquerParcours("vendeur", true));
  $("choix-investisseur").addEventListener("click", () => appliquerParcours("investisseur", true));
  $("btn-changer").addEventListener("click", revenirAuChoix);
  ["rap-ville", "rap-nb", "rap-revenu", "rap-periode", "rap-taxes"].forEach((id) => {
    $(id).addEventListener("input", synchroniserVendeurRapide);
    $(id).addEventListener("change", synchroniserVendeurRapide);
  });
  $("forme-vendeur").addEventListener("submit", envoyerAnalyseVendeur);
  $("affiner-vendeur").addEventListener("toggle", () => {
    $("calculateur").classList.toggle("montre-precision", $("affiner-vendeur").open && mode === "vendeur");
  });
  const modeUrl = modeDepuisUrl(window.location.search);
  let modeMem = "";
  try { modeMem = localStorage.getItem(CLE_PARCOURS) || ""; } catch { modeMem = ""; }
  const depart = modeUrl || (modeMem === "vendeur" || modeMem === "investisseur" ? modeMem : "");
  if (depart) appliquerParcours(depart, Boolean(modeUrl));
  $("btn-analyser").addEventListener("click", analyserLien);
  $("lien-annonce").addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") { ev.preventDefault(); analyserLien(); }
  });
  $("forme-analyse").addEventListener("submit", envoyerAnalyseAnnonce);
  $("btn-addenda").addEventListener("click", lireAddendaColle);
  $("fichier-fiche").addEventListener("change", async () => {
    const fichier = $("fichier-fiche").files && $("fichier-fiche").files[0];
    if (!fichier) return;
    const texte = await texteDepuisPdf(new Uint8Array(await fichier.arrayBuffer()));
    $("addenda").value = texte;
    lireAddendaColle();
  });
  brancherAdresse("adresse-vendeur", "suggestions-vendeur", "role-vendeur", "schl-vendeur", apresAdresseVendeur);
  brancherAdresse("adresse-investisseur", "suggestions-investisseur", "role-investisseur", "schl-investisseur", apresAdresseInvestisseur);
  $("affiner").addEventListener("toggle", () => {
    $("calculateur").classList.toggle("montre-precision", $("affiner").open && mode === "investisseur");
  });
  $("btn-ex-4").addEventListener("click", () => charger(exempleParId("4plex-sherbrooke"), true));
  $("btn-ex-6").addEventListener("click", () => charger(exempleParId("6plex-estrie"), true));
  $("btn-reset").addEventListener("click", () => {
    const lienChamp = $("lien-annonce");
    if (lienChamp) lienChamp.value = "";
    const addendaChamp = $("addenda");
    if (addendaChamp) addendaChamp.value = "";
    const issu = $("issu-addenda");
    if (issu) issu.innerHTML = "";
    const resultatLien = $("resultat-lien");
    if (resultatLien) resultatLien.hidden = true;
    const offre = $("offre-analyse");
    if (offre) offre.hidden = true;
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
  brancherCopieResume();
  brancherRepliFormulaire("inline-aPBFp2Ved0if0rWkUWTx-calculateur", "ghl-repli-calculateur");
  const burger = document.querySelector(".nav-burger");
  const nav = document.getElementById("nav-principale");
  if (burger && nav) {
    burger.addEventListener("click", () => {
      const ouvert = burger.getAttribute("aria-expanded") === "true";
      burger.setAttribute("aria-expanded", ouvert ? "false" : "true");
      burger.setAttribute("aria-label", ouvert ? "Ouvrir le menu" : "Fermer le menu");
      nav.classList.toggle("nav-ouvert", !ouvert);
    });
  }
}

demarrer();
fetch(new URL("./data/parametres_financement.json", import.meta.url))
  .then((rep) => { if (!rep.ok) throw new Error("paramètres"); return rep.json(); })
  .then((data) => { PARAMS_FIN = data; if (resultat) peindreResultats(resultat); })
  .catch(() => { PARAMS_FIN = false; if (resultat) peindreResultats(resultat); });
