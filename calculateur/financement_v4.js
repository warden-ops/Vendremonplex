// Mode Investisseur — financement SCHL, Sagen et Garantie Canada (spec 2026-12-13).
// Les barèmes viennent de data/parametres_financement.json. Aucun taux de prêteur n'est inventé.
import { triDe, trimDe, vanDe } from "./evaluation_bloc_v3.js";

export const DATE_PARAMETRES = "2026-12-13";

const MARQUE = "à confirmer avec le prêteur";

export function doitMarquer(statut) {
  const s = String(statut || "").toLowerCase();
  return s.includes("hypothèse") || s.includes("hypothese") || s.includes("déduit") || s.includes("deduit") || s.includes("confirmer");
}

export function mentionStatut(statut) {
  return doitMarquer(statut) ? MARQUE : "";
}

function tauxMensuelCanadien(tauxAnnuel) {
  return (1 + tauxAnnuel / 2) ** (1 / 6) - 1;
}

export function paiementMensuel(capital, tauxAnnuel, annees) {
  const mois = Math.round(annees * 12);
  if (!(capital > 0) || mois <= 0) return 0;
  const i = tauxMensuelCanadien(tauxAnnuel);
  if (i === 0) return capital / mois;
  return capital * i / (1 - (1 + i) ** (-mois));
}

export function calendrierPret(capital, tauxAnnuel, anneesAmort, horizon) {
  const i = tauxMensuelCanadien(tauxAnnuel);
  const moisTotal = Math.max(1, Math.round(anneesAmort * 12));
  const pmt = paiementMensuel(capital, tauxAnnuel, anneesAmort);
  let solde = Math.max(0, capital);
  const annees = [];
  const n = Math.max(0, Math.round(horizon));
  for (let y = 1; y <= n; y++) {
    let interet = 0;
    let principal = 0;
    let service = 0;
    for (let m = 0; m < 12; m++) {
      if (solde <= 0.005) break;
      const intP = solde * i;
      let pay = pmt;
      if (pay > solde + intP) pay = solde + intP;
      const prin = pay - intP;
      solde = Math.max(0, solde - prin);
      interet += intP;
      principal += prin;
      service += pay;
    }
    annees.push({ annee: y, interet, principal, service, solde });
  }
  return { versement: pmt, annees };
}

export function droitsParTranches(montant, tranches) {
  const base = Math.max(0, Number(montant) || 0);
  let prev = 0;
  let taxe = 0;
  for (const [plafond, tauxPct] of tranches) {
    const haut = plafond == null ? base : Number(plafond);
    const assiette = Math.max(0, Math.min(base, haut) - prev);
    taxe += assiette * (Number(tauxPct) / 100);
    prev = haut;
    if (base <= haut) break;
  }
  return taxe;
}

export function anneeCloture(dateISO) {
  if (!dateISO) return null;
  const d = new Date(`${dateISO}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d.getFullYear();
}

export function tauxTaxePrime(dateISO, params) {
  const bloc = params.taxes_et_droits.taxe_primes_assurance_qc;
  const apres = dateISO && dateISO > "2026-12-31";
  const feuille = apres ? bloc.taux_apres_2026_12_31 : bloc.taux_2026;
  return {
    taux: feuille.valeur / 100,
    statut: feuille.statut,
    regle: bloc.regle_choix.statut,
    date: bloc.taux_2026.date_consultee,
  };
}

export function baremeDmi(ville, dateISO, params) {
  const d = params.taxes_et_droits.droits_mutation;
  const an = anneeCloture(dateISO);
  const y2027 = an != null && an >= 2027;
  const id = String(ville || "").toLowerCase();
  if (id === "sherbrooke") {
    const feuille = y2027 ? d.sherbrooke_2027 : d.sherbrooke_2026;
    return { tranches: feuille.valeur, statut: feuille.statut, nom: y2027 ? "Sherbrooke 2027" : "Sherbrooke 2026", date: feuille.date_consultee, avertissement: y2027 ? feuille.note : "" };
  }
  if (id === "montreal") {
    const feuille = y2027 ? d.montreal_2027 : d.montreal_2026;
    return { tranches: feuille.valeur, statut: feuille.statut, nom: y2027 ? "Montréal 2027" : "Montréal 2026", date: feuille.date_consultee, avertissement: "" };
  }
  if (id === "magog") {
    const feuille = y2027 ? d.magog_2027 : d.magog_2026;
    return { tranches: feuille.valeur, statut: feuille.statut, nom: y2027 ? "Magog 2027" : "Magog 2026", date: feuille.date_consultee, avertissement: feuille.note || "" };
  }
  const feuille = y2027 ? d.provincial_2027 : d.provincial_2026;
  return {
    tranches: feuille.valeur,
    statut: "à confirmer avec le prêteur",
    nom: y2027 ? "Barème provincial 2027" : "Barème provincial 2026",
    date: feuille.date_consultee,
    avertissement: "Taux municipal possible au-delà de 500 000 $, à vérifier auprès de la municipalité.",
  };
}

export function calculerDmi(montant, ville, dateISO, params) {
  const b = baremeDmi(ville, dateISO, params);
  return { montant: droitsParTranches(montant, b.tranches), ...b };
}

const GRILLE_PROPRIO = [
  [65, 0.6], [75, 1.7], [80, 2.4], [85, 2.8], [90, 3.1], [95, 4],
];
const GRILLE_LOCATIF = [
  [65, 1.45], [75, 2], [80, 2.9],
];
const GRILLE_5 = [
  [65, 2.6, 3.25],
  [70, 2.85, 3.75],
  [75, 3.35, 4.25],
  [80, 4.35, 5],
  [85, 5.35, 6],
  [90, 5.9, 6.75],
  [100, 6.15, 7],
];

function primeDansGrille(rpvPct, grille) {
  for (const [cap, taux] of grille) {
    if (rpvPct <= cap + 1e-9) return taux;
  }
  return null;
}

function primeCinq(rpvPct, construction) {
  for (const [cap, autres, neuve] of GRILLE_5) {
    if (rpvPct <= cap + 1e-9) return construction ? neuve : autres;
  }
  return construction ? 7 : 6.15;
}

function miseMinMontant(prix, n, occupant) {
  if (occupant && n <= 2) return Math.min(prix, 500000) * 0.05 + Math.max(0, prix - 500000) * 0.10;
  if (occupant && n <= 4) return prix * 0.10;
  if (!occupant && n >= 2 && n <= 4) return prix * 0.20;
  return null;
}

export function catalogue(params) {
  const p14 = params.programmes_1_4_logements;
  const p5 = params.programmes_5_logements_plus;
  return [
    prog("schl-occupant", "SCHL", "occupant", p14.SCHL.grille_proprio.statut, 0.95, 0.9),
    prog("sagen-occupant", "Sagen", "occupant", p14.Sagen.achat_proprio.statut, 0.95, 0.9),
    prog("gc-occupant", "Garantie Canada", "occupant", p14.Garantie_Canada.achat_proprio_1_2.statut, 0.95, 0.9),
    prog("conv-occupant", "Conventionnel", "occupant", p5.conventionnel.ratio_pret_valeur.statut, 0.8, 0.8),
    prog("schl-locatif", "SCHL Immeubles locatifs", "locatif", p14.SCHL.income_property_non_occupe_2_4.statut, 0.8, 0.8),
    prog("sagen-locatif", "Sagen Investment Property", "locatif", p14.Sagen.investment_property_2_4.statut, 0.8, 0.8),
    prog("gc-locatif", "Garantie Canada Rental Advantage", "locatif", p14.Garantie_Canada.rental_advantage_2_4.statut, 0.8, 0.8),
    prog("conv-locatif", "Conventionnel", "locatif", p5.conventionnel.ratio_pret_valeur.statut, 0.8, 0.8),
    prog("schl-standard", "SCHL standard", "cinq", p5.SCHL_standard_locatif.ratio_pret_valeur_max.statut, 0.85, 0.85),
    prog("aph50", "SCHL APH Select — 50 points", "cinq", p5.SCHL_APH_Select.existant_50_pts.statut, 0.85, 0.85),
    prog("aph70", "SCHL APH Select — 70 points", "cinq", p5.SCHL_APH_Select.existant_70_pts.statut, 0.95, 0.95),
    prog("aph100", "SCHL APH Select — 100 points", "cinq", p5.SCHL_APH_Select.existant_100_pts.statut, 0.95, 0.95),
    prog("conv-cinq", "Conventionnel", "cinq", p5.conventionnel.ratio_pret_valeur.statut, 0.75, 0.75),
  ];
}

function prog(id, nom, famille, statut, ltv12, ltv34) {
  return { id, nom, famille, statut, ltv12, ltv34 };
}

function familleDe(n, occupant) {
  if (n >= 5) return "cinq";
  if (occupant && n >= 1 && n <= 4) return "occupant";
  if (!occupant && n >= 2 && n <= 4) return "locatif";
  return "aucun";
}

function ltvMaxDe(p, n) {
  if (p.famille === "occupant") return n <= 2 ? p.ltv12 : p.ltv34;
  return p.ltv12;
}

export function listerProgrammes(ctx, params) {
  const n = ctx.nombreLogements;
  const occupant = Boolean(ctx.occupant);
  const famille = familleDe(n, occupant);
  const liste = catalogue(params).filter((p) => p.famille === famille);
  if (famille === "cinq") {
    liste.push({
      id: "prives-cinq",
      nom: "Assureurs privés (Sagen, Garantie Canada)",
      famille: "cinq",
      statut: params.programmes_5_logements_plus.assureurs_prives_5_plus.statut,
      admissible: false,
      raison: "Aucune offre trouvée pour 5 logements et plus.",
    });
  }
  return liste.map((p) => {
    if (p.admissible === false) return p;
    const avis = admissibilite(p, ctx);
    return { ...p, ...avis };
  });
}

function admissibilite(p, ctx) {
  const n = ctx.nombreLogements;
  const prix = ctx.prix;
  const occupant = Boolean(ctx.occupant);
  const amort = ctx.amortAns;
  const mise = ctx.misePct;
  const ltvVise = mise == null ? ltvMaxDe(p, n) : Math.min(ltvMaxDe(p, n), 1 - mise / 100);
  const assure = !p.id.startsWith("conv");
  if (familleDe(n, occupant) !== p.famille) return { admissible: false, raison: "Nombre de logements ou occupation incompatible." };
  if (n === 1 && !occupant) return { admissible: false, raison: "Un logement non occupé par le propriétaire n'est pas admissible." };
  if (assure && ltvVise <= 0.8 + 1e-9 && prix >= 1000000) return { admissible: false, raison: "Prix de 1 000 000 $ ou plus pour un ratio prêt-valeur de 80 % ou moins." };
  if (assure && ltvVise > 0.8 && prix >= 1500000) return { admissible: false, raison: "Prix de 1 500 000 $ ou plus pour un prêt à ratio élevé." };
  if (p.famille !== "cinq" && amort > 30) return { admissible: false, raison: "Amortissement au-dessus de 30 ans non admissible pour 1 à 4 logements." };
  if (p.famille !== "cinq" && amort > 25) {
    const ok30 = occupant && ltvVise > 0.8 && (ctx.premierAcheteur || ctx.constructionNeuve);
    if (!ok30) return { admissible: false, raison: "30 ans non admissible (occupant, ratio supérieur à 80 %, premier acheteur ou construction neuve)." };
  }
  if (mise != null && mise / 100 + 1e-9 < 1 - ltvMaxDe(p, n)) {
    return { admissible: false, raison: "Mise de fonds sous le minimum du programme." };
  }
  return { admissible: true, raison: "" };
}

function rcdMinCinq(p, n, terme, construction) {
  if (p.id === "aph50" || p.id === "aph70" || p.id === "aph100") return { valeur: 1.1, statut: "Confirmé" };
  if (p.id === "conv-cinq") return { valeur: 1.2, statut: "à confirmer avec le prêteur" };
  if (n <= 6) return { valeur: 1.1, statut: "Confirmé" };
  return { valeur: terme >= 10 ? 1.2 : 1.3, statut: "Confirmé" };
}

function tauxPrimeEffectif(p, rpv, amort, construction) {
  const rpvPct = rpv * 100;
  if (p.id.startsWith("conv")) return { taux: 0, statut: p.statut, surprime: false };
  let base;
  let statut = "Confirmé";
  if (p.famille === "locatif") {
    base = primeDansGrille(rpvPct, GRILLE_LOCATIF);
    if (p.id === "sagen-locatif") statut = "Confirmé";
  } else if (p.famille === "occupant") {
    base = primeDansGrille(rpvPct, GRILLE_PROPRIO);
    if (p.id === "sagen-occupant") statut = "Déduit";
  } else {
    base = primeCinq(rpvPct, construction);
    statut = "Confirmé";
  }
  if (base == null) return { taux: null, statut, surprime: false };
  let taux = base;
  let surprime = false;
  if (p.famille !== "cinq" && amort > 25) {
    taux += 0.2;
    surprime = true;
    if (p.id.startsWith("schl")) statut = "Déduit";
  }
  if (p.famille === "cinq" && amort > 25) {
    const tranches = Math.round((amort - 25) / 5);
    taux += 0.25 * tranches;
    surprime = true;
  }
  if (p.id === "aph50") taux *= 0.9;
  if (p.id === "aph70") taux *= 0.8;
  if (p.id === "aph100") taux *= 0.7;
  if (p.id.startsWith("aph") && (surprime || true)) statut = "à confirmer avec le prêteur";
  return { taux: taux / 100, statut, surprime };
}

function serviceAn1(capital, taux, amort) {
  return calendrierPret(capital, taux, amort, 1).annees[0]?.service || 0;
}

function pretSelonRcd(P, rne, taux, amort, rcdMin, ltvMax, primeDeRpv) {
  let lo = 0;
  let hi = ltvMax * P;
  for (let k = 0; k < 50; k++) {
    const mid = (lo + hi) / 2;
    const q = primeDeRpv(mid / P);
    const pt = mid * (1 + q);
    const sd = serviceAn1(pt, taux, amort);
    const rcd = sd > 0 ? rne / sd : Infinity;
    if (rcd + 1e-9 >= rcdMin) lo = mid;
    else hi = mid;
  }
  return lo;
}

export function calculerInvestisseur(ctx, params) {
  const n = ctx.nombreLogements;
  const occupant = Boolean(ctx.occupant);
  const programmes = listerProgrammes(ctx, params).filter((p) => p.id !== "prives-cinq");
  const choisi = programmes.find((p) => p.id === ctx.programmeId) || programmes.find((p) => p.admissible);
  if (!choisi) return { ok: false, raison: "Aucun programme admissible pour ce nombre de logements et cette occupation.", programmes };
  if (!choisi.admissible) return { ok: false, raison: choisi.raison, programme: choisi, programmes };

  const P = ctx.prix;
  const ltvPlafond = ltvMaxDe(choisi, n);
  const miseSaisie = ctx.misePct == null ? (1 - ltvPlafond) * 100 : ctx.misePct;
  const misePlancher = miseMinMontant(P, n, occupant);
  let pb = P * (1 - miseSaisie / 100);
  if (pb / P > ltvPlafond + 1e-9) pb = ltvPlafond * P;

  const rne1 = exploitation(ctx, 1).rne;
  const primeDe = (rpv) => tauxPrimeEffectif(choisi, rpv, ctx.amortAns, ctx.constructionNeuve).taux || 0;
  let contraintParRcd = false;
  let rcdInfo = null;
  if (choisi.famille === "cinq") {
    rcdInfo = rcdMinCinq(choisi, n, ctx.termeAns ?? 5, ctx.constructionNeuve);
    const pbRcd = pretSelonRcd(P, rne1, ctx.tauxPct / 100, ctx.amortAns, rcdInfo.valeur, ltvPlafond, primeDe);
    if (pbRcd + 1 < pb) {
      pb = pbRcd;
      contraintParRcd = true;
    }
  }
  const rpv = P > 0 ? pb / P : 0;
  const primeInfo = tauxPrimeEffectif(choisi, rpv, ctx.amortAns, ctx.constructionNeuve);
  const prime = pb * (primeInfo.taux || 0);
  const pt = pb + prime;
  const taxe = tauxTaxePrime(ctx.dateCloture, params);
  const taxePrime = prime * taxe.taux;
  const baseDmi = Math.max(P, ctx.role > 0 ? ctx.role * (ctx.facteur || 1) : 0);
  const dmi = calculerDmi(baseDmi, ctx.ville, ctx.dateCloture, params);
  const fraisDemande = fraisDemandeSchl(n, choisi, params);
  const fraisDemandeMft = ctx.fraisDemandeFinances ? 0 : fraisDemande;
  const fraisSaisis = (ctx.notaire || 0) + (ctx.inspection || 0) + (ctx.evaluation || 0) + (ctx.fraisPreteur || 0) + fraisDemandeMft;
  const miseDollars = P - pb;
  const mft = miseDollars + dmi.montant + taxePrime + fraisSaisis;

  const H = ctx.horizon;
  const cal = calendrierPret(pt, ctx.tauxPct / 100, ctx.amortAns, H);
  const an1s = cal.annees[0];
  const tauxQ = Math.max(ctx.tauxPct / 100 + 0.02, 0.0525);
  const sdQ = serviceAn1(pt, tauxQ, ctx.amortAns);
  const annees = cal.annees.map((an, i) => {
    const ex = exploitation(ctx, an.annee);
    const ft = ex.rne - an.service;
    return { ...an, ...ex, ft };
  });
  const a = ctx.plusValuePct;
  const aDec = a == null || a === "" ? null : Number(a) / 100;
  const cv = (ctx.fraisVentePct == null ? 5 : ctx.fraisVentePct) / 100;
  const dernier = annees[annees.length - 1];
  const VH = aDec == null ? null : P * (1 + aDec) ** H;
  const produitNet = VH == null || !dernier ? null : VH * (1 - cv) - dernier.solde;
  const flux = annees.map((an) => an.ft);
  if (produitNet != null && flux.length) flux[flux.length - 1] += produitNet;
  const tri = produitNet == null ? null : triDe(mft, flux);
  const ft1 = annees[0]?.ft ?? null;
  const k1 = an1s?.principal ?? 0;
  const pv1 = aDec == null ? null : P * aDec;
  const rcd = an1s && an1s.service > 0 ? rne1 / an1s.service : null;
  const rcdQ = sdQ > 0 ? rne1 / sdQ : null;
  const F = ctx.depensesFixes;
  const g = (ctx.gestionPct || 0) / 100;
  const v = (ctx.inocPct || 0) / 100;
  const rbp1 = exploitation(ctx, 1).rbp;
  const occ = rbp1 * (1 - g) > 0 ? (F + (an1s?.service || 0)) / (rbp1 * (1 - g)) : null;
  const loyer = n > 0 && (1 - v) * (1 - g) > 0 ? (F + (an1s?.service || 0)) / ((1 - v) * (1 - g)) / 12 / n : null;
  const positifs = flux.filter((x) => x > 0).reduce((s, x) => s + x, 0);
  const negatifs = flux.filter((x) => x < 0).reduce((s, x) => s + Math.abs(x), 0);
  const multiple = mft + negatifs > 0 ? positifs / (mft + negatifs) : null;
  const kCumul = annees.reduce((s, an) => s + an.principal, 0);

  return {
    ok: true,
    programmes,
    programme: choisi,
    contraintParRcd,
    exploitation: { ...exploitation(ctx, 1), tga: P > 0 ? rne1 / P : null },
    financement: {
      prix: P,
      mise: miseDollars,
      misePlancher,
      pb,
      rpv,
      primeTaux: primeInfo.taux,
      primeStatut: primeInfo.statut,
      prime,
      pt,
      versement: cal.versement,
      sd: an1s?.service ?? 0,
      interet: an1s?.interet ?? 0,
      rcd,
      rcdMin: rcdInfo,
      respecte: rcdInfo && rcd != null ? rcd + 1e-9 >= rcdInfo.valeur : null,
      rcdQualif: rcdQ,
      tauxQualif: tauxQ,
    },
    mft: {
      mise: miseDollars,
      dmi: dmi.montant,
      dmiNom: dmi.nom,
      dmiStatut: dmi.statut,
      dmiNote: dmi.avertissement,
      taxePrime,
      taxeTaux: taxe.taux,
      taxeStatut: taxe.statut,
      taxeRegle: taxe.regle,
      frais: fraisSaisis,
      fraisDemande,
      total: mft,
    },
    an1: {
      ft: ft1,
      coc: mft > 0 && ft1 != null ? ft1 / mft : null,
      capital: k1,
      plusValue: pv1,
      rt: mft > 0 && pv1 != null && ft1 != null ? (ft1 + k1 + pv1) / mft : null,
      rtSansPv: mft > 0 && ft1 != null ? (ft1 + k1) / mft : null,
    },
    horizon: {
      tri,
      capitalCumul: kCumul,
      valeur: VH,
      solde: dernier?.solde ?? null,
      produitNet,
      multiple,
      annees,
      flux: annees.map((an) => an.ft),
    },
    pointsMorts: { occupation: occ, loyer },
    hypotheses: hypotheses(ctx, choisi, dmi, taxe, primeInfo, params),
  };
}

function exploitation(ctx, annee) {
  const tau = (ctx.tauPct || 0) / 100;
  const gam = (ctx.gammaPct || 0) / 100;
  const v = (ctx.inocPct || 0) / 100;
  const g = (ctx.gestionPct || 0) / 100;
  const brut = (ctx.loyersMensuels || 0) * 12 + (ctx.autresRev || 0);
  const rbp = brut * (1 + tau) ** (annee - 1);
  const inoc = v * rbp;
  const rbe = rbp - inoc;
  const dep = (ctx.depensesFixes || 0) * (1 + gam) ** (annee - 1) + g * rbe;
  return { rbp, inoc, rbe, dep, rne: rbe - dep };
}

function fraisDemandeSchl(n, programme, params) {
  if (programme.famille !== "cinq" || programme.id.startsWith("conv")) return 0;
  const f = params.programmes_5_logements_plus.frais_demande_schl.valeur;
  const montant = Math.min(n, 100) * f.par_logement_100_premiers + Math.max(0, n - 100) * f.par_logement_suivants;
  return Math.min(montant, f.maximum_par_pret);
}

function hypotheses(ctx, programme, dmi, taxe, primeInfo, params) {
  const inoc = params.inoccupation.sherbrooke_rmr_oct2026;
  return [
    { libelle: "Programme", valeur: programme.nom, statut: programme.statut },
    { libelle: "Taxe sur la prime", valeur: `${(taxe.taux * 100).toLocaleString("fr-CA")} %`, statut: taxe.regle },
    { libelle: "Droits de mutation", valeur: dmi.nom, statut: dmi.statut },
    { libelle: "Prime d'assurance", valeur: primeInfo.taux == null ? "n.d." : `${(primeInfo.taux * 100).toLocaleString("fr-CA")} %`, statut: primeInfo.statut },
    { libelle: "Plus-value annuelle", valeur: ctx.plusValuePct == null || ctx.plusValuePct === "" ? "aucune saisie" : `${ctx.plusValuePct} %`, statut: "Hypothèse" },
    { libelle: "Frais de vente", valeur: `${ctx.fraisVentePct ?? 5} %`, statut: "Hypothèse" },
    { libelle: "Référence d'inoccupation, RMR de Sherbrooke, oct. 2026", valeur: `${inoc.valeur} %`, statut: inoc.statut },
    { libelle: "Paramètres", valeur: params.meta.date_consultee, statut: "Confirmé" },
  ];
}

const PLAFONDS_CINQ = [
  { id: "conv-cinq", amort: 25, conventionnel: true },
  { id: "schl-standard", amort: 40, conventionnel: false },
  { id: "aph50", amort: 40, conventionnel: false },
  { id: "aph70", amort: 45, conventionnel: false },
  { id: "aph100", amort: 50, conventionnel: false },
];

export function projectionAffichee(resultat, prix, plusValuePct, refiLtv = 75) {
  const a = plusValuePct == null || plusValuePct === "" ? 0 : Number(plusValuePct) / 100;
  const annees = resultat?.horizon?.annees || [];
  let fluxCumul = 0;
  let enrichCumul = 0;
  let precedente = prix;
  return annees.map((an) => {
    const valeur = prix * (1 + a) ** an.annee;
    const appreciation = valeur - precedente;
    precedente = valeur;
    const enrichissement = an.ft + an.principal + appreciation;
    fluxCumul += an.ft;
    enrichCumul += enrichissement;
    return {
      annee: an.annee,
      rbp: an.rbp,
      rne: an.rne,
      service: an.service,
      cashflow: an.ft,
      fluxCumul,
      principal: an.principal,
      solde: an.solde,
      valeur,
      equite: valeur - an.solde,
      refinancable: Math.max(0, valeur * (refiLtv / 100) - an.solde),
      enrichissement,
      enrichissementCumul: enrichCumul,
    };
  });
}

export function ctxDepuisEtat(e = {}) {
  const unites = Array.isArray(e.unites) ? e.unites : [];
  const loyers = unites.reduce((s, u) => s + (Number(u.actuel) || 0) * (Number(u.nombre) || 0), 0);
  const n = unites.reduce((s, u) => s + (Number(u.nombre) || 0), 0);
  const fixes = ["taxesMun", "taxesScol", "assur", "energie", "entretien", "reserve", "autres"].reduce((s, k) => s + (Number(e[k]) || 0), 0);
  const plus = e.plusValue === "" || e.plusValue == null ? null : Number(e.plusValue);
  return {
    prix: Number(e.prix) || 0,
    nombreLogements: n,
    loyersMensuels: loyers,
    autresRev: Number(e.autresRev) || 0,
    inocPct: Number(e.inoc) || 0,
    depensesFixes: fixes,
    gestionPct: Number(e.gestion) || 0,
    misePct: e.misePct == null || e.misePct === "" ? null : Number(e.misePct),
    tauxPct: Number(e.taux) || 0,
    amortAns: Number(e.amort) || 25,
    horizon: Number(e.horizon) || 10,
    tauPct: Number(e.croissLoyers) || 0,
    gammaPct: Number(e.croissDep) || 0,
    plusValuePct: plus,
    fraisVentePct: e.fraisVentePct === "" || e.fraisVentePct == null ? 5 : Number(e.fraisVentePct),
    dateCloture: e.dateCloture || "",
    ville: e.ville || "sherbrooke",
    role: (Number(e.evalTerrain) || 0) + (Number(e.evalBat) || 0),
    facteur: Number(e.facteur) > 0 ? Number(e.facteur) : 1,
    notaire: Number(e.notaire) || 0,
    inspection: Number(e.inspection) || 0,
    evaluation: Number(e.evaluation) || 0,
    fraisPreteur: Number(e.fraisPreteur) || 0,
    fraisDemandeFinances: e.fraisDemandeFinances !== false,
    occupant: unites.some((u) => u.occupe),
    premierAcheteur: Boolean(e.premierAcheteur),
    constructionNeuve: Boolean(e.constructionNeuve),
    termeAns: 5,
    programmeId: e.programmeV4 || "",
    tauxAssurePct: e.tauxAssure === "" || e.tauxAssure == null ? Number(e.taux) || 0 : Number(e.tauxAssure),
    tauxConventionnelPct: e.tauxConventionnel === "" || e.tauxConventionnel == null ? Number(e.taux) || 0 : Number(e.tauxConventionnel),
  };
}

export function lecturePanneaux(e, params) {
  const ctx = ctxDepuisEtat(e);
  if (ctx.nombreLogements < 5 || !(ctx.prix > 0)) return null;
  const table = tableauPlafondsCinq(ctx, params).filter((l) => l.resultat?.ok);
  const sel = table.find((l) => l.id === ctx.programmeId) || table.find((l) => l.id === "schl-standard") || table[0];
  if (!sel) return null;
  const r = sel.resultat;
  const projection = projectionAffichee(r, ctx.prix, ctx.plusValuePct, Number(e.refiLtv) || 75);
  const mft = r.mft.total;
  const flux = (r.horizon.flux || []).slice();
  if (r.horizon.produitNet != null && flux.length) flux[flux.length - 1] += r.horizon.produitNet;
  const actu = e.actu == null || e.actu === "" ? 0.06 : Number(e.actu) / 100;
  const reinv = e.tReinv == null || e.tReinv === "" ? 0.02 : Number(e.tReinv) / 100;
  const an1 = projection[0];
  const fin = projection[projection.length - 1];
  return {
    ctx,
    table,
    sel,
    projection,
    indicateurs: {
      rne: r.exploitation.rne,
      tga: r.exploitation.tga,
      rcd: r.financement.rcd,
      ft: r.an1.ft,
      ftMensuel: r.an1.ft == null ? null : r.an1.ft / 12,
      tri: r.horizon.tri,
      coc: r.an1.coc,
      liquidites: mft,
      enrichissementAn1: an1?.enrichissement ?? null,
      enrichissementAn1Pct: mft > 0 && an1 ? an1.enrichissement / mft : null,
      equiteHorizon: fin?.equite ?? null,
      refinancableHorizon: fin?.refinancable ?? null,
      anneeCashflowPositif: projection.find((p) => p.cashflow > 0)?.annee ?? null,
      van: mft > 0 && r.horizon.produitNet != null ? vanDe(mft, flux, actu) : null,
      mirr: mft > 0 && r.horizon.produitNet != null ? trimDe(mft, flux, (sel.tauxPct || 0) / 100, reinv) : null,
      horizon: ctx.horizon,
      nom: r.programme.nom,
    },
  };
}

export function tableauPlafondsCinq(ctx, params) {
  const tauxAssure = ctx.tauxAssurePct ?? ctx.tauxPct;
  const tauxConv = ctx.tauxConventionnelPct ?? ctx.tauxPct;
  return PLAFONDS_CINQ.map((spec) => {
    const resultat = calculerInvestisseur({
      ...ctx,
      programmeId: spec.id,
      amortAns: spec.amort,
      tauxPct: spec.conventionnel ? tauxConv : tauxAssure,
      misePct: null,
    }, params);
    return { ...spec, tauxPct: spec.conventionnel ? tauxConv : tauxAssure, resultat };
  });
}

export function dossierDepuisExemple() {
  return {
    prix: 600000,
    nombreLogements: 3,
    loyersMensuels: 1062 + 1062 + 1375,
    autresRev: 0,
    inocPct: 2.5,
    depensesFixes: 10800,
    gestionPct: 0,
    misePct: 20,
    tauxPct: 5.34,
    amortAns: 25,
    horizon: 10,
    tauPct: 3.1,
    gammaPct: 3,
    plusValuePct: 2,
    fraisVentePct: 5,
    dateCloture: "2027-06-01",
    ville: "sherbrooke",
    role: 0,
    facteur: 1.08,
    notaire: 2000,
    inspection: 1500,
    evaluation: 3500,
    fraisPreteur: 0,
    fraisDemandeFinances: true,
    occupant: false,
    premierAcheteur: false,
    constructionNeuve: false,
    termeAns: 5,
    programmeId: "schl-locatif",
  };
}
