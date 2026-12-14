// tests_deal.js — calculateur double mode. Exécution : node tests_deal.js
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  calculerDeal,
  parseListing,
  appliquerFiche,
  entreesVides,
  exempleParId,
  encoderEtat,
  decoderEtat,
  construireLeadCalculateur,
  envoyerLeadCalculateur,
  formaterResumeAnalyse,
  primeEffective,
  PROGRAMMES,
  LEAD_ENDPOINT,
  droitsPourVille,
  graphiqueFlux,
  graphiqueEquite,
  graphiqueFourchette,
  AIDES,
} from "./calculateur_deal.js";

let ok = 0;
let ko = 0;
const echecs = [];
async function t(nom, fn) {
  try { await fn(); ok++; console.log("  ✓", nom); }
  catch (e) { ko++; echecs.push(nom); console.log("  ✗", nom, "\n    ", String(e.message).split("\n").slice(0, 8).join("\n     ")); }
}
const proche = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≠ ${b}`);
function marquesAnnonce() {
  const noms = [
    String.fromCharCode(112, 109, 109, 108),
    String.fromCharCode(100, 117, 112, 114, 111, 112, 114, 105, 111),
    String.fromCharCode(100, 117, 32, 112, 114, 111, 112, 114, 105, 111),
  ];
  return new RegExp(noms.join("|"), "i");
}
function fichiersServis(dir) {
  const out = [];
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === "node_modules" || ent.name.startsWith(".")) continue;
    const chemin = join(dir, ent.name);
    if (ent.isDirectory()) out.push(...fichiersServis(chemin));
    else if (/\.(html|js|json)$/i.test(ent.name)) out.push(chemin);
  }
  return out;
}

const FICHE_FR = `
Centris no 12345678
Quadruplex à vendre — Sherbrooke (Brompton)
Prix demandé : 749 000 $
Revenus bruts potentiels : 55 488 $
Logement 1 (4 1/2) : 1 062 $ / mois
Logement 2 (4 1/2) : 1 062 $ / mois
Logement 3 (5 1/2) : 1 250 $ / mois
Logement 4 (5 1/2) : 1 250 $ / mois
Taxes municipales : 5 800 $
Taxes scolaires : 620 $
Assurances : 2 600 $
Électricité / chauffage : 800 $
Évaluation municipale : 525 000 $
Terrain : 145 000 $
Bâtiment : 380 000 $
`;

const FICHE_EN = `
Residential listing
Triplex for sale in Magog
Asking price: $549,000
Gross annual revenue: $42,600
Unit 1 (3 1/2): $900/month
Unit 2 (4 1/2): $1,150/month
Unit 3 (5 1/2): $1,500/month
Municipal taxes: $4,200
School taxes: $480
Insurance: $1,800
Heating: $1,200
Municipal assessment: $410,000
Land: $90,000
Building: $320,000
`;

console.log("A. parseListing");
await t("fiche française Centris : prix, quadruplex, loyers, taxes, énergie, Sherbrooke, rôle", () => {
  const f = parseListing(FICHE_FR);
  assert.equal(f.champs.prixDemande, 749000);
  assert.equal(f.champs.nbUnites, 4);
  assert.equal(f.champs.loyers.length, 4);
  assert.equal(f.champs.loyers[0].actuel, 1062);
  assert.equal(f.champs.loyers[3].actuel, 1250);
  assert.equal(f.champs.revenusBruts, 55488);
  assert.equal(f.champs.taxesMun, 5800);
  assert.equal(f.champs.taxesScol, 620);
  assert.equal(f.champs.assur, 2600);
  assert.equal(f.champs.energie, 800);
  assert.equal(f.champs.municipalite, "Sherbrooke");
  assert.equal(f.champs.ville, "sherbrooke");
  assert.equal(f.champs.evalMunicipale, 525000);
  assert.equal(f.champs.evalTerrain, 145000);
  assert.equal(f.champs.evalBatiment, 380000);
  assert.ok(f.resume.includes("Prix demandé"));
});

await t("fiche anglaise : prix, triplex, Magog, revenus et dépenses", () => {
  const f = parseListing(FICHE_EN);
  assert.equal(f.champs.prixDemande, 549000);
  assert.equal(f.champs.nbUnites, 3);
  assert.equal(f.champs.loyers.length, 3);
  assert.equal(f.champs.loyers[1].actuel, 1150);
  assert.equal(f.champs.revenusBruts, 42600);
  assert.equal(f.champs.taxesMun, 4200);
  assert.equal(f.champs.taxesScol, 480);
  assert.equal(f.champs.assur, 1800);
  assert.equal(f.champs.energie, 1200);
  assert.equal(f.champs.ville, "magog");
  assert.equal(f.champs.evalMunicipale, 410000);
  assert.equal(f.champs.evalTerrain, 90000);
  assert.equal(f.champs.evalBatiment, 320000);
});

await t("duplex / 6 plex : le nombre de logements suit le libellé quand les loyers ne sont pas détaillés", () => {
  const d = parseListing("Duplex à vendre à Coaticook. Prix de vente : 399 000 $. Revenu brut annuel : 28 800 $.");
  assert.equal(d.champs.nbUnites, 2);
  assert.equal(d.champs.ville, "sherbrooke");
  const six = parseListing("6 plex à Windsor. Asking price: $890,000. Gross income: $72,000.");
  assert.equal(six.champs.nbUnites, 6);
  assert.equal(six.champs.prixDemande, 890000);
  const applique = appliquerFiche(entreesVides(), six);
  assert.equal(applique.unites[0].nombre, 6);
  assert.equal(applique.ville, "sherbrooke");
  proche(applique.unites[0].actuel, 72000 / 12 / 6);
});

console.log("B. Loyers actuels et potentiels, occupant, droits de mutation");
await t("écart de loyer : NOI ajouté et valeur créée au TGA saisi", () => {
  const e = entreesVides();
  e.unites = [{ type: "4 ½", nombre: 2, actuel: 1000, potentiel: 1200, occupe: false }];
  e.anneePassage = 3;
  e.croissLoyers = 0;
  e.inoc = 0;
  e.gestion = 0;
  e.taxesMun = 0;
  e.tga = 5;
  e.prix = 400000;
  e.notaire = 0; e.inspection = 0; e.evaluation = 0;
  const r = calculerDeal(e);
  assert.equal(r.potentiel.rbpActuel, 24000);
  assert.equal(r.potentiel.rbpPotentiel, 28800);
  assert.equal(r.potentiel.rneActuel, 24000);
  assert.equal(r.potentiel.rnePotentiel, 28800);
  assert.equal(r.potentiel.ajoutNoi, 4800);
  assert.equal(r.potentiel.creationValeur, 4800 / 0.05);
  assert.equal(r.projection[0].rbp, 24000, "l'an 1 reste aux loyers actuels");
  assert.equal(r.projection[2].rbp, 28800, "l'an 3 passe aux loyers potentiels");
});

await t("occupant : coût mensuel net après les loyers des autres logements", () => {
  const e = entreesVides();
  e.unites = [
    { type: "4 ½", nombre: 1, actuel: 1000, potentiel: 1000, occupe: true },
    { type: "5 ½", nombre: 1, actuel: 1200, potentiel: 1200, occupe: false },
  ];
  e.inoc = 0;
  e.gestion = 0;
  e.taxesMun = 6000;
  e.prix = 300000;
  e.misePct = 20;
  e.taux = 0;
  e.amort = 25;
  e.frequence = "mensuel";
  e.notaire = 0; e.inspection = 0; e.evaluation = 0;
  e.renovations = 0;
  e.croissLoyers = 0; e.croissDep = 0; e.appreciation = 0;
  const r = calculerDeal(e);
  assert.equal(r.occupe, true);
  assert.equal(r.nb, 2);
  const service = 240000 / 25;
  const coutAnnuel = service + 6000 - 1200 * 12;
  proche(r.occupant.coutMensuelNet, coutAnnuel / 12);
  assert.equal(r.occupant.coutMensuelNet, 100);
});

await t("droits de mutation de Sherbrooke sur 749 000 $", () => {
  const d = droitsPourVille(749000, "sherbrooke");
  const attendu = 62900 * 0.005 + (315000 - 62900) * 0.01 + (500000 - 315000) * 0.015 + (749000 - 500000) * 0.03;
  proche(d.montant, attendu);
  const r = calculerDeal({ ...exempleParId("4plex-sherbrooke"), notaire: 0, inspection: 0, evaluation: 0, renovations: 0 });
  proche(r.acquisition.dmi.montant, attendu);
});

console.log("C. Cinq programmes et enrichissement");
function dossierCinq() {
  const e = entreesVides();
  e.unites = [{ type: "4 ½", nombre: 6, actuel: 1100, potentiel: 1100, occupe: false }];
  e.inoc = 0;
  e.gestion = 0;
  e.taxesMun = 0;
  e.prix = 800000;
  e.taux = 5;
  e.amort = 25;
  e.misePct = 20;
  e.constructionNeuve = false;
  e.normaliser = false;
  e.notaire = 2000;
  e.inspection = 1500;
  e.evaluation = 3500;
  e.renovations = 0;
  e.autresRev = 200000 - 6 * 1100 * 12;
  return e;
}

await t("5 programmes : prêt = min(plafond de prêt-valeur, prêt selon le RCD), prime, mise, flux, cash-on-cash", () => {
  const r = calculerDeal(dossierCinq());
  assert.equal(r.programmes.length, 5);
  assert.equal(r.an1Cash.rne, 200000);
  const parId = Object.fromEntries(r.programmes.map((p) => [p.id, p]));
  assert.deepEqual(r.programmes.map((p) => p.nom), PROGRAMMES.map((p) => p.nom));
  assert.equal(parId.aph50.ltvMax, 0.85);
  assert.equal(parId.aph50.amort, 40);
  assert.equal(parId.aph50.dcrMin, 1.1);
  assert.equal(parId.aph70.ltvMax, 0.95);
  assert.equal(parId.aph70.amort, 45);
  assert.equal(parId.aph100.amort, 50);
  assert.equal(parId.aph100.ltvMax, 0.95);
  assert.equal(parId.schl.ltvMax, 0.85);
  assert.equal(parId.schl.dcrMin, 1.2);
  assert.equal(parId.schl.amort, 40);
  assert.equal(parId.conv.ltvMax, 0.75);
  assert.equal(parId.conv.amort, 25);
  assert.equal(parId.conv.dcrMin, 1.25);
  assert.equal(parId.conv.prime, 0);
  const aph50 = PROGRAMMES.find((p) => p.id === "aph50");
  const primeTaux = primeEffective({ ...aph50, amort: 40 }, 0.85);
  proche(primeTaux, (0.0535 + 0.0075) * 0.9);
  proche(parId.aph50.lb, 0.85 * 800000, 1e-6);
  proche(parId.aph50.prime, parId.aph50.lb * primeTaux, 1e-4);
  for (const p of r.programmes) {
    assert.ok(p.lb <= p.ltvMax * 800000 + 1);
    assert.ok(p.dcr + 1e-6 >= p.dcrMin);
    assert.equal(p.mise, 800000 - p.lb);
    proche(p.cashflowAn1, 200000 - p.service);
    proche(p.coc, p.cashflowAn1 / p.liquidites);
    assert.ok(p.liquidites > p.mise);
    assert.ok(p.versementMensuel > 0);
  }
  const neuf = calculerDeal({ ...dossierCinq(), constructionNeuve: true });
  const aph50neuf = neuf.programmes.find((p) => p.id === "aph50");
  assert.equal(aph50neuf.ltvMax, 0.95);
  proche(aph50neuf.lb, 0.95 * 800000, 1e-4);
});

await t("enrichissement de l'an 1 = flux + capital remboursé + appréciation", () => {
  const e = entreesVides();
  e.unites = [{ type: "4 ½", nombre: 2, actuel: 1000, potentiel: 1000, occupe: false }];
  e.inoc = 0;
  e.gestion = 0;
  e.taxesMun = 6000;
  e.prix = 300000;
  e.arv = 0;
  e.misePct = 20;
  e.taux = 0;
  e.amort = 25;
  e.appreciation = 2;
  e.croissLoyers = 0;
  e.croissDep = 0;
  e.notaire = 0; e.inspection = 0; e.evaluation = 0;
  e.horizon = 5;
  e.refiLtv = 75;
  const r = calculerDeal(e);
  const noi = 24000 - 6000;
  const appreciation = 300000 * 0.02;
  proche(r.kpis.enrichissementAn1, noi + appreciation);
  const solde0 = 240000;
  const solde5 = solde0 * (1 - 5 / 25);
  const valeur5 = 300000 * (1.02 ** 5);
  proche(r.projection[4].solde, solde5);
  proche(r.projection[4].equite, valeur5 - solde5);
  proche(r.projection[4].refinancable, valeur5 * 0.75 - solde5);
  proche(r.kpis.equiteHorizon, valeur5 - solde5);
  proche(r.kpis.refinancableHorizon, valeur5 * 0.75 - solde5);
});

console.log("D. Produit net vendeur, partage, prospect, graphiques");
await t("produit net vendeur : courtage, solde, prix de base rajusté et impôt indicatif", () => {
  const e = entreesVides();
  e.prixVente = 700000;
  e.commission = 4;
  e.taxesCom = 14.975;
  e.notaireV = 1500;
  e.solde = 200000;
  e.penalite = 0;
  e.quote = 100;
  e.prixAchat = 400000;
  e.fraisAchat = 10000;
  e.travauxCap = 0;
  e.incl = 50;
  e.tm = 53.31;
  e.prix = 700000;
  e.unites = [{ type: "4 ½", nombre: 2, actuel: 1, potentiel: 0, occupe: false }];
  const r = calculerDeal(e);
  const commission = 700000 * 0.04 * 1.14975;
  const frais = commission + 1500;
  const disposition = 700000 - frais;
  const avant = disposition - 200000;
  const pbr = 410000;
  const gain = disposition - pbr;
  const imposable = gain * 0.5;
  const impot = imposable * 0.5331;
  proche(r.vendeur.commission, commission);
  proche(r.vendeur.prixBaseRajuste, pbr);
  proche(r.vendeur.gainCapital, gain);
  proche(r.vendeur.impot, impot);
  proche(r.vendeur.produitNet, avant - impot);
  assert.match(r.vendeur.avertissement, /CPA/);
  assert.match(r.vendeur.avertissement, /évaluation agréée/);
});

await t("lien d'analyse : encodage et décodage des paramètres", () => {
  const e = exempleParId("4plex-sherbrooke");
  const code = encoderEtat(e);
  const relu = decoderEtat(`#analyse=${code}`);
  assert.equal(relu.prix, 749000);
  assert.equal(relu.municipalite, "Sherbrooke");
  assert.equal(relu.unites[0].actuel, 1062);
  assert.equal(relu.unites[1].potentiel, 1400);
  assert.equal(decoderEtat("#analyse=@@@"), null);
});

await t("prospect : consentement, pot de miel, sommaire et envoi", async () => {
  const analyse = calculerDeal(exempleParId("6plex-estrie"));
  const refuse = construireLeadCalculateur({ prenom: "Ada", nom: "Lavoie", courriel: "ada@example.com", consentement: false }, analyse);
  assert.equal(refuse.ok, false);
  const miel = construireLeadCalculateur({ prenom: "Ada", nom: "Lavoie", courriel: "ada@example.com", consentement: true, hp: "http://spam" }, analyse);
  assert.equal(miel.payload, null);
  const construit = construireLeadCalculateur(
    { prenom: "Ada", nom: "Lavoie", telephone: "8195550148", consentement: true, mode: "investisseur" },
    analyse,
    { utm: { source: "test", medium: "", campaign: "", content: "", term: "" }, pageOrigine: "https://vendremonplex.com/evaluation-bloc.html" },
  );
  assert.equal(construit.ok, true);
  assert.equal(construit.payload.leadType, "plex-calculateur");
  assert.equal(construit.payload.consentementLoi25, true);
  assert.equal(construit.payload.hp, "");
  assert.equal(construit.payload.sommaire.nbLogements, 6);
  assert.equal(construit.payload.utm.source, "test");
  let appele = 0;
  const envoi = await envoyerLeadCalculateur(construit.payload, {
    fetchImpl: async (url, opts) => {
      appele += 1;
      assert.equal(url, LEAD_ENDPOINT);
      assert.equal(opts.method, "POST");
      assert.equal(JSON.parse(opts.body).leadType, "plex-calculateur");
      return { ok: true, status: 200 };
    },
  });
  assert.equal(appele, 1);
  assert.equal(envoi.envoye, true);
  const rate = await envoyerLeadCalculateur(construit.payload, { fetchImpl: async () => { throw new Error("réseau"); } });
  assert.equal(rate.envoye, false);
  assert.equal(rate.raison, "reseau");
});

await t("graphiques SVG autonomes et aides des indicateurs", () => {
  const r = calculerDeal(exempleParId("4plex-sherbrooke"));
  for (const svg of [graphiqueFlux(r.projection), graphiqueEquite(r.projection), graphiqueFourchette(r.valeur)]) {
    assert.match(svg, /<svg/);
    assert.doesNotMatch(svg, /https?:\/\//);
  }
  for (const cle of ["tga", "mrb", "mrn", "rcd", "coc", "tri", "aph"]) assert.ok(AIDES[cle].length > 40);
});

await t("les exemples étiquetés produisent une fourchette, un TRI et un tableau de projection", () => {
  for (const id of ["4plex-sherbrooke", "6plex-estrie"]) {
    const r = calculerDeal(exempleParId(id));
    assert.ok(r.valeur.fourchette.central > 0);
    assert.equal(r.projection.length, 5);
    assert.ok(Number.isFinite(r.kpis.tri));
    assert.ok(r.kpis.liquidites > 0);
  }
  assert.equal(calculerDeal(exempleParId("6plex-estrie")).programmes.length, 5);
  assert.equal(calculerDeal(exempleParId("4plex-sherbrooke")).programmes.length, 0);
});

console.log("E. Page : JSON-LD, CSP, mots à éviter");
await t("evaluation-bloc.html : JSON-LD valide, CSP, canonique et FAQ visibles", () => {
  const html = readFileSync(new URL("../evaluation-bloc.html", import.meta.url), "utf8");
  assert.match(html, /rel="canonical" href="https:\/\/vendremonplex\.com\/evaluation-bloc\.html"/);
  assert.match(html, /connect-src 'self' https:\/\/leads\.devis-expert\.ca/);
  assert.match(html, /form-action 'self' https:\/\/leads\.devis-expert\.ca/);
  assert.match(html, /chiassondefrancesco\.ca\/plex-sherbrooke\.html/);
  assert.match(html, /immobilier-commercial-sherbrooke/);
  assert.match(html, /chiassondefrancesco\.ca\/regions-desservies\.html/);
  const blocs = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  assert.ok(blocs.length >= 3);
  const types = blocs.map((b) => b["@type"]);
  assert.ok(types.includes("WebApplication"));
  assert.ok(types.includes("FAQPage"));
  assert.ok(types.includes("BreadcrumbList"));
  assert.ok(types.includes("RealEstateAgent") || types.includes("Organization"));
  const org = blocs.find((b) => b["@type"] === "RealEstateAgent" || b["@type"] === "Organization");
  assert.match(JSON.stringify(org), /RE\/MAX D'ABORD/);
  assert.match(JSON.stringify(org), /\+1-819-919-4631/);
  const faq = blocs.find((b) => b["@type"] === "FAQPage");
  assert.equal(faq.mainEntity.length, 8);
  assert.match(JSON.stringify(blocs.find((b) => b["@type"] === "WebApplication")), /2026-12-13/);
  assert.match(JSON.stringify(blocs.find((b) => b["@type"] === "WebApplication")), /Pierre-Olivier Chiasson, Courtier immobilier résidentiel et commercial, RE\/MAX D'ABORD/);
  for (const q of faq.mainEntity) {
    assert.equal(q["@type"], "Question");
    assert.ok(html.includes(q.name));
    assert.ok(html.includes(q.acceptedAnswer.text.slice(0, 80)));
  }
  const visible = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/\shref="[^"]*"/gi, " ")
    .replace(/<[^>]+>/g, " ");
  assert.doesNotMatch(visible, /\b(meilleur|garantir|maximiser|optimis\w*|experts?|spécialistes?|expertise|solide|sans stress ni surprise)\b/i);
  assert.doesNotMatch(visible, /Pierre-Luc Giroux|RE\/MAX D'ABORD INC|valeurs par défaut fictives|\bLimites\b/i);
  const ui = readFileSync(new URL("../evaluation-bloc.ui.js", import.meta.url), "utf8");
  const css = readFileSync(new URL("../evaluation-bloc.css", import.meta.url), "utf8");
  for (const src of [ui, css]) {
    assert.doesNotMatch(src, /\b(meilleur|garantir|maximiser|optimis\w*|experts?|spécialistes?|expertise|solide|sans stress ni surprise)\b/i);
    assert.doesNotMatch(src, /Pierre-Luc Giroux/);
  }
  assert.match(html, /frame-src https:\/\/api\.leadconnectorhq\.com/);
  assert.match(html, /script-src 'self' https:\/\/link\.msgsndr\.com/);
  assert.match(html, /api\.leadconnectorhq\.com\/widget\/form\/aPBFp2Ved0if0rWkUWTx/);
  assert.match(html, /link\.msgsndr\.com\/js\/form_embed\.js/);
  assert.match(html, /Copier le résumé de mon analyse/);
  assert.match(html, /Calculateur de plex/);
  assert.match(html, /819-919-4631/);
  assert.match(html, /info@vendremonplex\.com/);
  assert.doesNotMatch(html, /id="formulaire-lead"/);
  assert.match(ui, /Coller une fiche Centris ou le texte d'une annonce \(remplissage automatique\)/);
  assert.match(ui, /Collez le texte français ou anglais d'une fiche Centris ou d'une annonce\. Seuls les champs reconnus sont remplis\./);
  assert.match(ui, /Paste the French or English text of a Centris listing or an ad\. Only recognized fields are filled in\./);
  assert.doesNotMatch(html, marquesAnnonce());
  assert.doesNotMatch(ui, marquesAnnonce());
  assert.doesNotMatch(css, marquesAnnonce());
});

await t("résumé d'analyse : texte collable, mode vendeur et investisseur", () => {
  const r = calculerDeal(exempleParId("4plex-sherbrooke"));
  const texte = formaterResumeAnalyse(r, "vendeur");
  assert.match(texte, /Mode : Vendeur/);
  assert.match(texte, /4 logements/);
  assert.match(texte, /4 ½/);
  assert.match(texte, /5 ½/);
  assert.match(texte, /Revenus bruts/);
  assert.match(texte, /Dépenses/);
  assert.match(texte, /\nRNE :/);
  assert.match(texte, /TGA :/);
  assert.match(texte, /MRB :/);
  assert.match(texte, /MRN :/);
  assert.match(texte, /Scénario de financement/);
  assert.match(texte, /Produit net/);
  assert.match(texte, /avis de valeur marchande/);
  assert.match(texte, /évaluation agréée/);
  assert.match(texte, /Équipe Chiasson De Francesco/);
  assert.match(texte, /RE\/MAX D'ABORD/);
  assert.doesNotMatch(texte, /INC\./);
  assert.match(formaterResumeAnalyse(r, "investisseur"), /Mode : Investisseur/);
  assert.equal(formaterResumeAnalyse(null, "vendeur"), "");
  assert.doesNotMatch(texte, /\b(meilleur|garantir|maximiser|optimis\w*|experts?|spécialistes?|expertise|solide|sans stress ni surprise)\b/i);
});

await t("index.html : iframe GoHighLevel, repli et bouton calculateur, sans simulation", () => {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(html, /frame-src https:\/\/api\.leadconnectorhq\.com/);
  assert.match(html, /script-src 'self' 'unsafe-inline' 'unsafe-eval' https:\/\/cdn\.tailwindcss\.com https:\/\/link\.msgsndr\.com/);
  assert.match(html, /id="inline-aPBFp2Ved0if0rWkUWTx-accueil"/);
  assert.match(html, /id="wealthLeadForm"/);
  assert.match(html, /819-919-4631/);
  assert.match(html, /info@vendremonplex\.com/);
  assert.match(html, /Calculateur de plex/);
  assert.match(html, /avis de valeur marchande/);
  assert.match(html, /évaluation agréée/);
  assert.doesNotMatch(html, /Dossier transmis en toute sécurité/);
  assert.doesNotMatch(html, /addEventListener\('submit'/);
  assert.doesNotMatch(html, marquesAnnonce());
  assert.doesNotMatch(html, /RE\/MAX D'ABORD INC/);
});

await t("fichiers servis : aucune marque d'annonce interdite dans le HTML, le JS et le JSON", () => {
  const racine = new URL("..", import.meta.url);
  const trouvailles = [];
  for (const chemin of fichiersServis(racine.pathname)) {
    const texte = readFileSync(chemin, "utf8");
    if (marquesAnnonce().test(texte)) trouvailles.push(chemin);
  }
  assert.deepEqual(trouvailles, []);
});

if (ko) {
  console.log(`\n${ok} réussites, ${ko} échecs`);
  process.exit(1);
}
console.log(`\n${ok} réussites`);
