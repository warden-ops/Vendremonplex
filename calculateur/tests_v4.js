// tests_v4.js — mode Investisseur, programmes SCHL et assureurs. node calculateur/tests_v4.js
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  calculerDmi,
  calculerInvestisseur,
  dossierDepuisExemple,
  doitMarquer,
  droitsParTranches,
  listerProgrammes,
  tauxTaxePrime,
} from "./financement_v4.js";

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

console.log("tests_v4 : ok");
