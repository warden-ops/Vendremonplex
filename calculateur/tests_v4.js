// tests_v4.js — mode Investisseur, programmes SCHL et assureurs. node calculateur/tests_v4.js
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  calculerDmi,
  calculerInvestisseur,
  dossierDepuisExemple,
  doitMarquer,
  droitsParTranches,
  lecturePanneaux,
  listerProgrammes,
  tableauPlafondsCinq,
  tauxTaxePrime,
} from "./financement_v4.js";
import { exempleParId } from "./calculateur_deal.js";

const params = JSON.parse(readFileSync(new URL("../data/parametres_financement.json", import.meta.url), "utf8"));
const proche = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b} (tol ${tol})`);

const ex = calculerInvestisseur(dossierDepuisExemple(), params);
assert.equal(ex.ok, true, ex.raison);
proche(ex.exploitation.rbp, 41988);
proche(ex.exploitation.inoc, 1049.70);
proche(ex.exploitation.rbe, 40938.30);
proche(ex.exploitation.dep, 10800);
proche(ex.exploitation.rne, 30138.30);
proche(ex.exploitation.tga * 100, 5.02, 0.01);
proche(ex.financement.pb, 480000);
proche(ex.financement.prime, 13920);
proche(ex.financement.pt, 493920);
proche(ex.mft.taxePrime, 1388.52);
proche(ex.mft.dmi, 8565);
proche(ex.mft.total, 136953.52);
proche(ex.financement.versement, 2969, 0.01);
proche(ex.financement.sd, 35628.04);
proche(ex.financement.interet, 25852.21);
proche(ex.financement.rcd, 0.85, 0.005);
proche(ex.financement.rcdQualif, 0.70, 0.005);
proche(ex.an1.ft, -5489.74);
proche(ex.an1.coc * 100, -4.01, 0.01);
proche(ex.an1.plusValue, 12000);
proche(ex.an1.rt * 100, 11.89, 0.02);
proche(ex.an1.rtSansPv * 100, 3.13, 0.02);
proche(ex.horizon.capitalCumul, 125345.71);
proche(ex.horizon.valeur, 731396.65);
proche(ex.horizon.solde, 368574.29);
proche(ex.horizon.produitNet, 326252.53);
proche(ex.horizon.tri * 100, 8.28, 0.02);
proche(ex.pointsMorts.occupation * 100, 110.6, 0.05);
proche(ex.pointsMorts.loyer, 1322.74);
proche(ex.horizon.flux[0], -5489.74);
proche(ex.horizon.flux[9], 4164.16, 0.05);
assert.equal(doitMarquer(ex.mft.dmiStatut), true, "DMI Sherbrooke 2027 est une hypothèse");
assert.equal(doitMarquer("Confirmé"), false);

const p2026 = params.taxes_et_droits.droits_mutation.provincial_2026.valeur;
proche(droitsParTranches(62900, p2026), 314.5);
proche(droitsParTranches(315000, p2026), 2835.5);
proche(droitsParTranches(500000, p2026), 5610.5);
const p2027 = params.taxes_et_droits.droits_mutation.provincial_2027.valeur;
proche(droitsParTranches(64400, p2027), 322);
proche(droitsParTranches(322600, p2027), 2904);
proche(calculerDmi(600000, "sherbrooke", "2026-06-01", params).montant, 8610.5);
proche(calculerDmi(600000, "montreal", "2026-06-01", params).montant, droitsParTranches(600000, params.taxes_et_droits.droits_mutation.montreal_2026.valeur));
assert.match(calculerDmi(600000, "laval", "2026-06-01", params).avertissement, /municipalité/);

proche(tauxTaxePrime("2026-12-31", params).taux, 0.09, 1e-12);
proche(tauxTaxePrime("2027-01-01", params).taux, 0.09975, 1e-12);

function primePour(rpv, extra = {}) {
  const d = {
    ...dossierDepuisExemple(),
    prix: 400000,
    misePct: (1 - rpv) * 100,
    nombreLogements: 2,
    occupant: true,
    programmeId: "schl-occupant",
    amortAns: 25,
    dateCloture: "2026-06-01",
    ...extra,
  };
  const r = calculerInvestisseur(d, params);
  assert.equal(r.ok, true, r.raison);
  return r.financement.primeTaux * 100;
}
proche(primePour(0.65), 0.6, 0.001);
proche(primePour(0.75), 1.7, 0.001);
proche(primePour(0.8), 2.4, 0.001);
proche(primePour(0.85), 2.8, 0.001);
proche(primePour(0.9), 3.1, 0.001);
proche(primePour(0.95), 4, 0.001);
proche(primePour(0.9, { amortAns: 30, premierAcheteur: true }), 3.3, 0.001);

const prix1m = calculerInvestisseur({ ...dossierDepuisExemple(), prix: 1000000, misePct: 20 }, params);
assert.equal(prix1m.ok, false);
assert.match(prix1m.raison, /1 000 000/);
const prix15 = calculerInvestisseur({
  ...dossierDepuisExemple(),
  prix: 1500000,
  nombreLogements: 3,
  occupant: true,
  misePct: 10,
  programmeId: "schl-occupant",
}, params);
assert.equal(prix15.ok, false);
assert.match(prix15.raison, /1 500 000/);
const unLog = calculerInvestisseur({ ...dossierDepuisExemple(), nombreLogements: 1, occupant: false, programmeId: "schl-locatif" }, params);
assert.equal(unLog.ok, false);
const ans30 = calculerInvestisseur({
  ...dossierDepuisExemple(),
  nombreLogements: 2,
  occupant: true,
  misePct: 10,
  amortAns: 30,
  programmeId: "schl-occupant",
  premierAcheteur: false,
  constructionNeuve: false,
}, params);
assert.equal(ans30.ok, false);
assert.match(ans30.raison, /30 ans/);

const liste = listerProgrammes({ nombreLogements: 6, occupant: false, prix: 900000, misePct: 15, amortAns: 40 }, params);
assert.ok(liste.some((p) => p.id === "aph50" && p.admissible));
assert.ok(liste.some((p) => p.id === "prives-cinq" && p.admissible === false));
assert.equal(liste.some((p) => p.id === "sagen-locatif"), false);

proche(calculerDmi(1050000, "magog", "2027-06-01", params).montant, 17065, 0.01);

const e6 = exempleParId("6plex-estrie");
assert.equal(e6.municipalite, "Magog");
assert.equal(e6.inoc, 2.5);
assert.equal(e6.unites[0].actuel, 1011);
assert.equal(e6.unites[1].actuel, 1376);
assert.equal(e6.prix, 1050000);
const fixes = e6.taxesMun + e6.taxesScol + e6.assur + e6.energie + e6.entretien + e6.reserve + e6.autres;
const dossierMagog = {
  prix: e6.prix,
  nombreLogements: 6,
  loyersMensuels: 1011 * 4 + 1376 * 2,
  autresRev: 0,
  inocPct: e6.inoc,
  depensesFixes: fixes,
  gestionPct: e6.gestion,
  tauxPct: e6.tauxAssure,
  tauxAssurePct: e6.tauxAssure,
  tauxConventionnelPct: e6.tauxConventionnel,
  horizon: 5,
  tauPct: e6.croissLoyers,
  gammaPct: e6.croissDep,
  plusValuePct: 2,
  fraisVentePct: 5,
  dateCloture: e6.dateCloture,
  ville: "magog",
  role: 0,
  facteur: 1,
  notaire: e6.notaire,
  inspection: e6.inspection,
  evaluation: e6.evaluation,
  fraisPreteur: 0,
  fraisDemandeFinances: false,
  occupant: false,
  premierAcheteur: false,
  constructionNeuve: false,
  termeAns: 5,
};
const attendu = {
  "conv-cinq": [606076, 467989, 8744],
  "schl-standard": [840000, 239238, 4851],
  "aph50": [840000, 238811, 5082],
  "aph70": [875282, 204118, 4769],
  "aph100": [902837, 176636, 4769],
};
const table = tableauPlafondsCinq(dossierMagog, params);
for (const ligne of table) {
  assert.equal(ligne.resultat.ok, true, ligne.resultat.raison);
  const [pb, mft, ft] = attendu[ligne.id];
  proche(ligne.resultat.financement.pb, pb, 5);
  proche(ligne.resultat.mft.total, mft, 5);
  proche(ligne.resultat.an1.ft, ft, 5);
  assert.equal(ligne.resultat.contraintParRcd, true);
}
// Le cas type d'origine (loyers bas, inoccupation 3,8 %, RNE 43 429 $, prêt 75 % à 5,34 % sur 25 ans, sans prime)
// donne un RCD d'environ 0,76 avec la capitalisation semestrielle de la spec, et non 0,73.
// 0,73 supposerait un service de la dette plus élevé (prime ou frais ajoutés au prêt, ou un autre taux).
{
  const rbp = (940 * 4 + 1217 * 2) * 12;
  const rne = rbp * (1 - 0.038) - 28075;
  const i = (1 + 0.0534 / 2) ** (1 / 6) - 1;
  const n = 300;
  const capital = 1050000 * 0.75;
  const versement = capital * i / (1 - (1 + i) ** (-n));
  const rcd = rne / (versement * 12);
  proche(rcd, 0.76, 0.01);
  assert.ok(Math.abs(rcd - 0.73) > 0.02);
}

const lecture = lecturePanneaux(e6, params);
assert.equal(lecture.sel.id, "schl-standard");
proche(lecture.sel.resultat.exploitation.rne, 52462, 1);
proche(lecture.sel.resultat.exploitation.tga, 0.05, 0.0005);
proche(lecture.projection[0].cashflow, lecture.sel.resultat.an1.ft, 0.01);
assert.equal(lecture.projection.length, e6.horizon);
proche(lecture.indicateurs.rcd, 1.1, 0.02);
proche(lecture.indicateurs.ft, 4851, 5);
proche(lecture.indicateurs.ftMensuel, 4851 / 12, 1);
proche(lecture.indicateurs.tri, 0.0515, 0.004);
assert.equal(lecture.indicateurs.anneeCashflowPositif, 1);
assert.ok(Math.abs(lecture.indicateurs.tri - 0.1114) > 0.02);
const tris = { "conv-cinq": 0.061, "schl-standard": 0.0515, aph50: 0.056, aph70: 0.051, aph100: 0.050 };
for (const ligne of lecture.table) {
  const [pb, , ft] = attendu[ligne.id];
  proche(ligne.resultat.financement.pb, pb, 5);
  proche(ligne.resultat.an1.ft, ft, 5);
  proche(ligne.resultat.horizon.tri, tris[ligne.id], 0.004);
}
const ui = readFileSync(new URL("../evaluation-bloc.ui.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../evaluation-bloc.css", import.meta.url), "utf8");
assert.match(ui, /ind\.rcd/);
assert.match(ui, /lecture\.table\.map/);
assert.match(ui, /lecture\.projection/);
assert.match(ui, /argentDe\(p\.financement\.pb\)/);
assert.match(ui, /table-programmes/);
assert.match(css, /scroll-padding-top:\s*calc\(var\(--entete\) \+ 4\.75rem\)/);
assert.match(css, /scroll-margin-top:\s*0\.85rem/);
assert.match(css, /\.table-programmes tbody th \{[^}]*position:\s*sticky/);
assert.doesNotMatch(css, /colonne-resultat \{\s*position:\s*sticky/);
assert.doesNotMatch(ui, /\b(meilleur|garantir|maximiser|optimis\w*|experts?|spécialistes?|expertise|solide)\b/i);

console.log("tests_v4 : ok");
