// Calculateur double mode (vendeur + investisseur / acheteur).
// Fonctions pures, sans réseau (sauf envoyerLeadCalculateur). Aucune donnée fictive n'est
// présentée comme une mesure de marché : les exemples sont étiquetés et le calcul suit les saisies.
import {
  PARAMETERS,
  droitsMutation,
  triDe,
  trimDe,
  vanDe,
  zonageReferencesCatalog,
  RE_COURRIEL,
  RE_TELEPHONE,
} from "./evaluation_bloc_v3.js";

export const LEAD_ENDPOINT = "https://leads.devis-expert.ca/cdf/api/lead";
export const LEAD_TYPE = "plex-calculateur";

const TVQ_PRIME = 9; // Revenu Québec, taxe sur les primes d'assurance, en vigueur avant le 31 déc. 2026
const TAXES_COURTAGE = 14.975;

// Grille SCHL « logement locatif standard », autres fins (achats). Source : barème multi-logements
// SCHL applicable aux demandes déposées à compter du 14 juillet 2025. À confirmer avant un prêt.
const GRILLE_PRIME_AUTRES_FINS = [
  [0.65, 0.026],
  [0.70, 0.0285],
  [0.75, 0.0335],
  [0.80, 0.0435],
  [0.85, 0.0535],
  [0.90, 0.059],
  [1, 0.0615],
];

export const PROGRAMMES = [
  {
    id: "aph50",
    nom: "APH Select — 50 points",
    ltvMax: 0.95,
    ltvExistant: 0.85,
    amort: 40,
    dcrMin: 1.10,
    rabais: 0.10,
    assure: true,
    note: "Immeuble existant : jusqu'à 85 % du prêt-valeur et 40 ans. Construction neuve : jusqu'à 95 % du coût. RCD minimal 1,10. Rabais de prime de 10 % sur la prime de base et la surprime d'amortissement. À confirmer avec le prêteur.",
  },
  {
    id: "aph70",
    nom: "APH Select — 70 points",
    ltvMax: 0.95,
    ltvExistant: 0.95,
    amort: 45,
    dcrMin: 1.10,
    rabais: 0.20,
    assure: true,
    note: "Jusqu'à 95 % et 45 ans, RCD minimal 1,10, rabais de prime de 20 %. À confirmer avec le prêteur.",
  },
  {
    id: "aph100",
    nom: "APH Select — 100 points",
    ltvMax: 0.95,
    ltvExistant: 0.95,
    amort: 50,
    dcrMin: 1.10,
    rabais: 0.30,
    assure: true,
    note: "Jusqu'à 95 % et 50 ans, RCD minimal 1,10, rabais de prime de 30 %. À confirmer avec le prêteur.",
  },
  {
    id: "schl",
    nom: "SCHL Standard",
    ltvMax: 0.85,
    ltvExistant: 0.85,
    amort: 40,
    dcrMin: 1.20,
    rabais: 0,
    assure: true,
    note: "Logement locatif standard : jusqu'à 85 % et 40 ans. RCD minimal de travail 1,20 pour ce tableau comparatif. La prime suit la grille publiée, sans rabais APH Select.",
  },
  {
    id: "conv",
    nom: "Conventionnel",
    ltvMax: 0.75,
    ltvExistant: 0.75,
    amort: 25,
    amortMin: 25,
    amortMax: 30,
    dcrMin: 1.25,
    rabais: 0,
    assure: false,
    note: "Sans assurance SCHL : jusqu'à 75 %, amortissement de 25 à 30 ans, RCD minimal de travail 1,25. Le taux et l'amortissement réels varient selon le prêteur.",
  },
];

export const AIDES = {
  tga: "Taux global d'actualisation : revenu net d'exploitation divisé par le prix. À revenus égaux, un TGA plus élevé correspond à un prix plus bas. Ce chiffre n'est ni un avis de valeur marchande ni une évaluation agréée.",
  mrb: "Multiplicateur de revenu brut : prix divisé par le revenu brut potentiel. Il ne tient pas compte des dépenses. On le lit avec le revenu net.",
  mrn: "Multiplicateur de revenu net : prix divisé par le revenu net d'exploitation. C'est l'inverse du TGA.",
  rcd: "Ratio de couverture de la dette (RCD) : revenu net divisé par le service annuel de la dette. Chaque programme du tableau a un plancher. Le prêteur confirme le ratio exigé pour le dossier.",
  coc: "Cash-on-cash : flux de trésorerie de l'an 1 divisé par les liquidités requises à l'achat.",
  tri: "Taux de rendement interne (TRI) : taux qui ramène à zéro la valeur actuelle des flux et du produit de revente estimé sur l'horizon choisi. Le résultat suit les hypothèses saisies.",
  van: "Valeur actuelle nette (VAN) : flux actualisés au taux saisi, moins les liquidités investies.",
  mirr: "TRI modifié (MIRR) : les flux négatifs sont financés au taux du prêt et les flux positifs sont réinvestis au taux de réinvestissement saisi.",
  aph: "APH Select (MLI Select, SCHL) : assurance prêt pour les immeubles de 5 logements et plus. Les points viennent de l'abordabilité, de l'efficacité énergétique ou de l'accessibilité. Plafonds, prime et RCD suivent le barème publié et restent à confirmer avec le prêteur.",
  enrichissement: "Enrichissement de l'an 1 : flux de trésorerie + capital remboursé + appréciation estimée. Ce n'est pas une somme encaissée.",
  produitNet: "Produit net vendeur : prix de vente moins courtage, frais, solde, pénalité de remboursement anticipé et, si le prix d'achat est saisi, un impôt indicatif sur le gain en capital. Un CPA valide le prix de base rajusté. Ce n'est ni un avis de valeur marchande ni une évaluation agréée.",
  loyerPotentiel: "Loyer visé après travaux, fin de bail ou mise à niveau, selon votre hypothèse. Tant que le bail n'est pas signé, ce n'est pas un revenu en place.",
  anneePassage: "Année du scénario (1 à 5) où les loyers potentiels remplacent les loyers actuels.",
  occupant: "Pour un immeuble de 2 à 4 logements que vous habitez : coût mensuel du logement occupé après les loyers encaissés des autres logements.",
  dmi: "Droits de mutation (taxe de bienvenue) calculés sur le prix selon le barème de la ville retenue. Sherbrooke, Montréal et Québec suivent leur barème publié. Les autres villes utilisent le barème de base du Québec, à vérifier auprès de la municipalité.",
  arv: "Valeur après travaux : votre estimation du prix une fois les travaux faits. Elle sert de valeur de départ pour l'appréciation et, si les travaux sont financés, de valeur retenue pour le prêt. Ce n'est pas une évaluation agréée.",
  refi: "Montant refinançable à l'horizon : valeur estimée × ratio prêt-valeur choisi, moins le solde du prêt. 75 % et 80 % sont des hypothèses de travail, à confirmer avec un prêteur.",
  normaliser: "Pour 5 logements et plus : retient le plus élevé entre les dépenses saisies et un ratio du revenu effectif, dans l'esprit des normes de souscription SCHL et APH Select. Le ratio est une hypothèse modifiable.",
  liquidites: "Liquidités requises à la clôture : mise de fonds, travaux payés comptant, droits de mutation, notaire, inspection, évaluation et taxe sur la prime d'assurance s'il y en a une.",
  fourchette: "Fourchette indicative à partir des méthodes retenues (revenu / TGA, prix par logement, MRB, MRN). L'évaluation municipale est montrée à part et n'entre pas dans le rapprochement. Ce n'est ni un avis de valeur marchande préparé par un courtier ni une évaluation agréée.",
};

const FREQ = {
  mensuel: { ppy: 12 },
  bihebdo: { ppy: 26 },
  "accelere-bihebdo": { ppy: 26, accelere: "bihebdo" },
  hebdo: { ppy: 52 },
};

export function tauxPeriodique(tauxAnnuel, ppy) {
  if (!(tauxAnnuel > 0) || !(ppy > 0)) return 0;
  return (1 + tauxAnnuel / 2) ** (2 / ppy) - 1;
}

export function versementPour(capital, tauxAnnuel, annees, ppy = 12) {
  if (!(capital > 0) || !(annees > 0) || !(ppy > 0)) return 0;
  const i = tauxPeriodique(tauxAnnuel, ppy);
  const n = Math.max(1, Math.round(annees * ppy));
  if (!(i > 0)) return capital / n;
  return (capital * i) / (1 - (1 + i) ** -n);
}

export function capitalDepuisVersement(versement, tauxAnnuel, annees, ppy = 12) {
  if (!(versement > 0) || !(annees > 0)) return 0;
  const i = tauxPeriodique(tauxAnnuel, ppy);
  const n = Math.max(1, Math.round(annees * ppy));
  if (!(i > 0)) return versement * n;
  return (versement * (1 - (1 + i) ** -n)) / i;
}

export function primeBaseAutresFins(ltv) {
  if (!(ltv > 0)) return 0;
  for (const [plafond, taux] of GRILLE_PRIME_AUTRES_FINS) {
    if (ltv <= plafond + 1e-9) return taux;
  }
  return GRILLE_PRIME_AUTRES_FINS[GRILLE_PRIME_AUTRES_FINS.length - 1][1];
}

export function surprimeAmortissement(annees) {
  const tranches = Math.max(0, Math.ceil((annees - 25) / 5 - 1e-9));
  return tranches * 0.0025;
}

export function primeEffective(programme, ltv) {
  if (!programme?.assure || !(ltv > 0)) return 0;
  const brut = primeBaseAutresFins(ltv) + surprimeAmortissement(programme.amort);
  const rabais = Math.min(0.9, Math.max(0, programme.rabais || 0));
  return brut * (1 - rabais);
}

function n(v, defaut = 0) {
  if (v === undefined || v === null || v === "") return defaut;
  if (typeof v === "number") return Number.isFinite(v) ? v : defaut;
  const s = String(v).replace(/[\s\u00a0\u202f$%]/g, "").replace(",", ".");
  const x = parseFloat(s);
  return Number.isFinite(x) ? x : defaut;
}

function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }

function villeOuDefaut(id) {
  return PARAMETERS.villes[id] ? id : "sherbrooke";
}

export function droitsPourVille(prix, villeId) {
  const id = villeOuDefaut(villeId);
  const bareme = PARAMETERS.villes[id].droitsMutation.value;
  return {
    montant: prix > 0 ? droitsMutation(prix, bareme) : 0,
    statut: PARAMETERS.villes[id].droitsMutation.status,
    ville: id,
    nom: PARAMETERS.villes[id].nom,
  };
}

function normaliserUnite(u = {}, i = 0) {
  const nombre = Math.max(0, Math.round(n(u.nombre, 1)));
  return {
    type: String(u.type || `Logement ${i + 1}`).slice(0, 40),
    nombre: nombre || 0,
    actuel: Math.max(0, n(u.actuel)),
    potentiel: Math.max(0, n(u.potentiel)),
    occupe: Boolean(u.occupe) && nombre > 0,
  };
}

export function entreesVides() {
  return {
    nomAnalyse: "",
    municipalite: "",
    ville: "sherbrooke",
    constructionNeuve: false,
    programmeRetenu: "saisi",
    unites: [
      { type: "4 ½", nombre: 0, actuel: 0, potentiel: 0, occupe: false },
      { type: "5 ½", nombre: 0, actuel: 0, potentiel: 0, occupe: false },
    ],
    anneePassage: 3,
    autresRev: 0,
    inoc: PARAMETERS.villes.sherbrooke.inoc.value,
    taxesMun: 0,
    taxesScol: 0,
    assur: 0,
    energie: 0,
    entretien: 0,
    reserve: 0,
    autres: 0,
    gestion: 5,
    normaliser: false,
    ratioNorme: 35,
    prix: 0,
    renovations: 0,
    renovationsFinancees: false,
    arv: 0,
    misePct: 20,
    taux: 5.34,
    amort: 25,
    frequence: "mensuel",
    notaire: 2000,
    inspection: 1500,
    evaluation: 3500,
    prixVente: 0,
    solde: 0,
    penalite: 0,
    commission: 4,
    taxesCom: TAXES_COURTAGE,
    notaireV: 1500,
    prixAchat: 0,
    fraisAchat: 0,
    travauxCap: 0,
    quote: 100,
    tm: 53.31,
    incl: 50,
    tga: 5.5,
    ecart: 50,
    prixPorteB: 0,
    prixPorteC: 0,
    prixPorteH: 0,
    mrbB: 0,
    mrbC: 0,
    mrbH: 0,
    mrnB: 0,
    mrnC: 0,
    mrnH: 0,
    wRev: 40,
    wPar: 30,
    wMrb: 15,
    wMrn: 15,
    arrondi: 5000,
    evalTerrain: 0,
    evalBat: 0,
    facteur: 0,
    urlAnnonce: "",
    noInscription: "",
    quartier: "",
    typeAnnonce: "",
    echeanceBaux: "",
    pointsVerifier: [],
    champsAddenda: [],
    venteGroupee: null,
    depensesAVenir: false,
    croissLoyers: 2,
    croissDep: 2,
    appreciation: 2,
    refiLtv: 75,
    horizon: 5,
    actu: 6,
    tReinv: 2,
  };
}

function exemple4plex() {
  const e = entreesVides();
  Object.assign(e, {
    nomAnalyse: "Exemple 4plex Sherbrooke",
    municipalite: "Sherbrooke",
    ville: "sherbrooke",
    unites: [
      { type: "4 ½", nombre: 2, actuel: 1062, potentiel: 1180, occupe: false },
      { type: "5 ½", nombre: 2, actuel: 1250, potentiel: 1400, occupe: false },
    ],
    anneePassage: 3,
    inoc: 2.7,
    taxesMun: 5800,
    taxesScol: 620,
    assur: 2600,
    energie: 800,
    entretien: 2000,
    reserve: 1100,
    gestion: 5,
    prix: 749000,
    renovations: 15000,
    renovationsFinancees: false,
    arv: 810000,
    misePct: 20,
    taux: 5.34,
    amort: 25,
    solde: 310000,
    penalite: 4500,
    prixAchat: 520000,
    fraisAchat: 18000,
    travauxCap: 12000,
    tga: 5.5,
    ecart: 50,
    prixPorteB: 175000,
    prixPorteC: 190000,
    prixPorteH: 210000,
    mrbB: 12.5,
    mrbC: 14,
    mrbH: 15.5,
    mrnB: 16,
    mrnC: 18,
    mrnH: 20,
    evalTerrain: 145000,
    evalBat: 380000,
    croissLoyers: 2.5,
    croissDep: 2,
    appreciation: 2,
    refiLtv: 75,
    horizon: 5,
  });
  return e;
}

function exemple6plex() {
  const e = entreesVides();
  Object.assign(e, {
    nomAnalyse: "Exemple fictif — 6 logements à Magog",
    municipalite: "Magog",
    ville: "magog",
    unites: [
      { type: "4 ½", nombre: 4, actuel: 1011, potentiel: 1011, occupe: false },
      { type: "5 ½", nombre: 2, actuel: 1376, potentiel: 1376, occupe: false },
    ],
    anneePassage: 3,
    inoc: 2.5,
    taxesMun: 10812,
    taxesScol: 810,
    assur: 3300,
    energie: 2000,
    entretien: 3660,
    reserve: 1800,
    autres: 1290,
    gestion: 4.25,
    normaliser: false,
    ratioNorme: 35,
    prix: 1050000,
    renovations: 0,
    renovationsFinancees: false,
    arv: 0,
    misePct: 15,
    taux: 4.54,
    tauxAssure: 4.54,
    tauxConventionnel: 5.34,
    amort: 40,
    dateCloture: "2027-06-01",
    fraisDemandeFinances: false,
    plusValue: "2",
    programmeV4: "schl-standard",
    solde: 0,
    prixAchat: 0,
    tga: 5.25,
    ecart: 50,
    prixPorteB: 160000,
    prixPorteC: 175000,
    prixPorteH: 195000,
    mrbB: 11,
    mrbC: 12.5,
    mrbH: 14,
    mrnB: 15,
    mrnC: 17,
    mrnH: 19,
    evalTerrain: 180000,
    evalBat: 620000,
    croissLoyers: 3.1,
    croissDep: 3,
    appreciation: 2,
    refiLtv: 75,
    horizon: 5,
  });
  return e;
}

export const EXEMPLES = {
  "4plex-sherbrooke": { id: "4plex-sherbrooke", etiquette: "Exemple 4plex Sherbrooke", construire: exemple4plex },
  "6plex-estrie": { id: "6plex-estrie", etiquette: "Exemple fictif, 6 logements à Magog", construire: exemple6plex },
};

export function exempleParId(id) {
  const ex = EXEMPLES[id];
  return ex ? ex.construire() : entreesVides();
}

function normaliserEntrees(brut) {
  const base = entreesVides();
  const src = brut && typeof brut === "object" ? brut : {};
  const e = { ...base, ...src };
  e.ville = villeOuDefaut(e.ville);
  e.municipalite = String(e.municipalite || "").slice(0, 80);
  e.nomAnalyse = String(e.nomAnalyse || "").slice(0, 80);
  e.unites = (Array.isArray(src.unites) ? src.unites : base.unites).map(normaliserUnite).filter((u) => u.nombre > 0 || u.actuel > 0 || u.potentiel > 0);
  if (!e.unites.length) e.unites = base.unites.map(normaliserUnite);
  let occupeVu = false;
  e.unites = e.unites.map((u) => {
    if (u.occupe && !occupeVu) { occupeVu = true; return u; }
    return { ...u, occupe: false };
  });
  e.anneePassage = clamp(Math.round(n(e.anneePassage, 3)), 1, 5);
  e.horizon = clamp(Math.round(n(e.horizon, 5)), 3, 20);
  e.frequence = FREQ[e.frequence] ? e.frequence : "mensuel";
  e.programmeRetenu = ["saisi", ...PROGRAMMES.map((p) => p.id)].includes(e.programmeRetenu) ? e.programmeRetenu : "saisi";
  e.constructionNeuve = Boolean(e.constructionNeuve);
  e.renovationsFinancees = Boolean(e.renovationsFinancees);
  e.normaliser = Boolean(e.normaliser);
  const cles = ["autresRev", "inoc", "taxesMun", "taxesScol", "assur", "energie", "entretien", "reserve", "autres", "gestion", "ratioNorme", "prix", "renovations", "arv", "misePct", "taux", "amort", "notaire", "inspection", "evaluation", "prixVente", "solde", "penalite", "commission", "taxesCom", "notaireV", "prixAchat", "fraisAchat", "travauxCap", "quote", "tm", "incl", "tga", "ecart", "prixPorteB", "prixPorteC", "prixPorteH", "mrbB", "mrbC", "mrbH", "mrnB", "mrnC", "mrnH", "wRev", "wPar", "wMrb", "wMrn", "arrondi", "evalTerrain", "evalBat", "facteur", "croissLoyers", "croissDep", "appreciation", "refiLtv", "actu", "tReinv"];
  for (const k of cles) e[k] = n(e[k], base[k] ?? 0);
  e.misePct = clamp(e.misePct, 0, 100);
  e.quote = clamp(e.quote, 0, 100);
  e.incl = clamp(e.incl, 0, 100);
  e.gestion = clamp(e.gestion, 0, 100);
  e.inoc = clamp(e.inoc, 0, 100);
  e.ratioNorme = clamp(e.ratioNorme, 0, 100);
  e.refiLtv = clamp(e.refiLtv, 0, 95);
  e.amort = clamp(e.amort, 1, 50);
  e.taux = clamp(e.taux, 0, 25);
  e.urlAnnonce = String(e.urlAnnonce || "").slice(0, 400);
  e.noInscription = String(e.noInscription || "").replace(/\D/g, "").slice(0, 12);
  e.quartier = String(e.quartier || "").slice(0, 80);
  e.typeAnnonce = String(e.typeAnnonce || "").slice(0, 40);
  e.echeanceBaux = /^\d{4}-\d{2}-\d{2}$/.test(String(e.echeanceBaux || "")) ? e.echeanceBaux : "";
  e.pointsVerifier = Array.isArray(e.pointsVerifier) ? e.pointsVerifier.map((x) => String(x).slice(0, 240)).slice(0, 16) : [];
  e.champsAddenda = Array.isArray(e.champsAddenda) ? e.champsAddenda.map((x) => String(x).slice(0, 40)).slice(0, 24) : [];
  e.venteGroupee = e.venteGroupee && typeof e.venteGroupee === "object" ? e.venteGroupee : null;
  e.depensesAVenir = Boolean(e.depensesAVenir);
  return e;
}

function compter(unites) {
  let nb = 0;
  let occupe = false;
  for (const u of unites) {
    nb += u.nombre;
    if (u.occupe) occupe = true;
  }
  return { nb, occupe: occupe && nb >= 2 && nb <= 4 };
}

function loyerRetenu(u, annee, passage, croissance) {
  const base = annee >= passage && u.potentiel > 0 ? u.potentiel : u.actuel;
  return base * (1 + croissance) ** (annee - 1);
}

function roleLoyers(unites, annee, passage, croissance, encaissement) {
  let brut = 0;
  let brutActuel = 0;
  let brutPotentiel = 0;
  const g = (1 + croissance) ** (annee - 1);
  for (const u of unites) {
    const actuel = u.actuel * u.nombre * 12 * g;
    const potUnit = u.potentiel > 0 ? u.potentiel : u.actuel;
    const potentiel = potUnit * u.nombre * 12 * g;
    brutActuel += actuel;
    brutPotentiel += potentiel;
    const retenu = loyerRetenu(u, annee, passage, croissance);
    const portes = encaissement && u.occupe ? Math.max(0, u.nombre - 1) : u.nombre;
    brut += retenu * portes * 12;
  }
  return { brut, brutActuel, brutPotentiel };
}

function depensesDe(rbp, e, annee, nb) {
  const g = (1 + e.croissDep / 100) ** (annee - 1);
  const vac = e.inoc / 100;
  const rbe = rbp * (1 - vac);
  const fixe = (e.taxesMun + e.taxesScol + e.assur + e.energie + e.entretien + e.reserve + e.autres) * g;
  const gestion = rbe * (e.gestion / 100);
  let dep = fixe + gestion;
  let normalise = false;
  if (e.normaliser && nb >= 5) {
    const plancher = rbe * (e.ratioNorme / 100);
    if (plancher > dep) {
      dep = plancher;
      normalise = true;
    }
  }
  return { rbe, dep, rne: rbe - dep, fixe, gestion, normalise };
}

function stack(e, annee, encaissement, nb) {
  const loy = roleLoyers(e.unites, annee, e.anneePassage, e.croissLoyers / 100, encaissement);
  const autres = e.autresRev * (1 + e.croissLoyers / 100) ** (annee - 1);
  const rbp = loy.brut + autres;
  const dep = depensesDe(rbp, e, annee, nb);
  return { ...loy, autres, rbp, ...dep };
}

export function calendrier(capital, tauxAnnuel, anneesAmort, freq, horizon) {
  const f = FREQ[freq] || FREQ.mensuel;
  const ppy = f.ppy;
  const i = tauxPeriodique(tauxAnnuel, ppy);
  let versement;
  if (f.accelere === "bihebdo") versement = versementPour(capital, tauxAnnuel, anneesAmort, 12) / 2;
  else versement = versementPour(capital, tauxAnnuel, anneesAmort, ppy);
  let solde = Math.max(0, capital);
  const annees = [];
  for (let y = 1; y <= horizon; y++) {
    let interet = 0;
    let principal = 0;
    let service = 0;
    for (let p = 0; p < ppy; p++) {
      if (solde <= 0.005) break;
      const intP = solde * i;
      let pay = versement;
      if (pay > solde + intP) pay = solde + intP;
      const prin = pay - intP;
      solde = Math.max(0, solde - prin);
      interet += intP;
      principal += prin;
      service += pay;
    }
    annees.push({ annee: y, interet, principal, service, solde });
  }
  return { versement, ppy, annees };
}

function ltvProgramme(prog, constructionNeuve) {
  if (constructionNeuve) return prog.ltvMax;
  return prog.ltvExistant ?? prog.ltvMax;
}

function amortProgramme(prog, amortSaisi) {
  if (prog.amortMin != null) return clamp(amortSaisi || prog.amort, prog.amortMin, prog.amortMax);
  return prog.amort;
}

function programmeEffectif(prog, e) {
  return {
    ...prog,
    ltvUtilise: ltvProgramme(prog, e.constructionNeuve),
    amort: amortProgramme(prog, e.amort),
  };
}

export function tailleProgramme(prog, noe, valeur, tauxAnnuel) {
  const ltvMax = prog.ltvUtilise ?? prog.ltvMax;
  const amort = prog.amort;
  let lb = Math.max(0, ltvMax * valeur);
  let tauxPrime = primeEffective(prog, valeur > 0 ? Math.min(ltvMax, 1) : 0);
  for (let k = 0; k < 10; k++) {
    tauxPrime = primeEffective(prog, valeur > 0 ? lb / valeur : 0);
    const assurable = capitalDepuisVersement(noe > 0 && prog.dcrMin > 0 ? noe / prog.dcrMin / 12 : 0, tauxAnnuel, amort, 12);
    const lbDcr = assurable / (1 + tauxPrime);
    lb = Math.max(0, Math.min(ltvMax * Math.max(0, valeur), lbDcr));
  }
  tauxPrime = primeEffective(prog, valeur > 0 ? lb / valeur : 0);
  const prime = lb * tauxPrime;
  const solde = lb + prime;
  const versementM = versementPour(solde, tauxAnnuel, amort, 12);
  const service = versementM * 12;
  const dcr = service > 0 ? noe / service : null;
  return {
    id: prog.id,
    nom: prog.nom,
    note: prog.note,
    ltvMax,
    amort,
    dcrMin: prog.dcrMin,
    lb,
    prime,
    tauxPrime,
    solde,
    versementMensuel: versementM,
    service,
    dcr,
    ltv: valeur > 0 ? lb / valeur : 0,
    contraintParDcr: valeur > 0 && lb + 1 < ltvMax * valeur,
  };
}

function valeurRetenue(e) {
  if (e.renovationsFinancees) return e.arv > 0 ? e.arv : e.prix + e.renovations;
  return e.prix;
}

function financerScenario(e, noe, valeur) {
  const taux = e.taux / 100;
  const besoin = e.prix + (e.renovationsFinancees ? e.renovations : 0);
  if (e.programmeRetenu !== "saisi") {
    const brut = PROGRAMMES.find((p) => p.id === e.programmeRetenu);
    if (brut) {
      const prog = programmeEffectif(brut, e);
      const t = tailleProgramme(prog, noe, valeur, taux);
      if (besoin > 0 && t.lb > besoin) {
        const ratio = besoin / t.lb;
        const lb = besoin;
        const tauxPrime = primeEffective(prog, valeur > 0 ? lb / valeur : 0);
        const prime = lb * tauxPrime;
        const solde = lb + prime;
        const versementM = versementPour(solde, taux, prog.amort, 12);
        return { ...t, lb, prime, tauxPrime, solde, versementMensuel: versementM, service: versementM * 12, dcr: versementM > 0 ? noe / (versementM * 12) : null, ltv: valeur > 0 ? lb / valeur : 0, plafondBesoin: true, ratio };
      }
      return { ...t, amort: prog.amort };
    }
  }
  let lb = e.prix * (1 - e.misePct / 100);
  if (e.renovationsFinancees) lb += e.renovations;
  lb = Math.max(0, lb);
  return {
    id: "saisi",
    nom: "Financement saisi",
    note: "Mise de fonds, taux et amortissement saisis. Prime d'assurance non ajoutée dans ce scénario.",
    lb,
    prime: 0,
    tauxPrime: 0,
    solde: lb,
    amort: e.amort,
    versementMensuel: versementPour(lb, taux, e.amort, 12),
    service: versementPour(lb, taux, e.amort, 12) * 12,
    dcr: null,
    ltv: valeur > 0 ? lb / valeur : 0,
    dcrMin: null,
    ltvMax: 1 - e.misePct / 100,
  };
}

function rapprocher(methodes, arrondi) {
  const dispo = methodes.filter((m) => m.ok && m.w > 0 && m.c > 0 && Number.isFinite(m.c));
  const wTot = dispo.reduce((a, m) => a + m.w, 0);
  const pond = (k) => (wTot > 0 ? dispo.reduce((a, m) => a + m[k] * m.w, 0) / wTot : null);
  const rnd = (v) => (v == null || !Number.isFinite(v) ? null : arrondi > 0 ? Math.round(v / arrondi) * arrondi : v);
  const b = pond("b");
  const c = pond("c");
  const h = pond("h");
  return {
    bas: rnd(b),
    central: rnd(c),
    haut: rnd(h),
    brut: { bas: b, central: c, haut: h },
    nbMethodes: dispo.length,
    methodes: methodes.map((m) => ({ ...m, utilisee: dispo.includes(m), poids: dispo.includes(m) && wTot > 0 ? m.w / wTot : 0 })),
  };
}

function evaluerValeur(e, rbp, rne, nb) {
  const tga = e.tga / 100;
  const ec = e.ecart / 10000;
  const cap = (g) => (rne > 0 && g > 0 ? rne / g : null);
  const bande = (bas, central, haut) => ({
    b: bas > 0 ? bas : central,
    c: central,
    h: haut > 0 ? haut : central,
  });
  const revC = cap(tga);
  const rev = bande(cap(tga + ec), revC, cap(tga - ec));
  const par = bande(e.prixPorteB * nb, e.prixPorteC * nb, e.prixPorteH * nb);
  const mrb = bande(e.mrbB * rbp, e.mrbC * rbp, e.mrbH * rbp);
  const mrn = bande(e.mrnB * rne, e.mrnC * rne, e.mrnH * rne);
  const methodes = [
    { id: "rev", nom: "Revenu : RNE / TGA", ...rev, w: e.wRev, ok: rne > 0 && tga - ec > 0 && revC > 0 },
    { id: "par", nom: "Prix par logement", ...par, w: e.wPar, ok: nb > 0 && e.prixPorteC > 0 },
    { id: "mrb", nom: "MRB × revenu brut", ...mrb, w: e.wMrb, ok: rbp > 0 && e.mrbC > 0 },
    { id: "mrn", nom: "MRN × revenu net", ...mrn, w: e.wMrn, ok: rne > 0 && e.mrnC > 0 },
  ];
  const fourchette = rapprocher(methodes, e.arrondi);
  const sensibilite = [-50, -25, 0, 25, 50].map((pb) => {
    const g = tga + pb / 10000;
    return { ecartPb: pb, tga: g, valeur: cap(g) };
  });
  const matrice = [];
  for (const choc of [-0.1, -0.05, 0, 0.05, 0.1]) {
    for (const pb of [-50, 0, 50]) {
      const g = tga + pb / 10000;
      const noi = rne * (1 + choc);
      matrice.push({ chocNoi: choc, ecartPb: pb, tga: g, noi, valeur: noi > 0 && g > 0 ? noi / g : null });
    }
  }
  const evalTot = e.evalTerrain + e.evalBat;
  const facteur = e.facteur > 0 ? e.facteur : PARAMETERS.villes[e.ville].facteurComparatif.value;
  return {
    fourchette,
    sensibilite,
    matrice,
    municipale: {
      terrain: e.evalTerrain,
      batiment: e.evalBat,
      total: evalTot,
      facteur,
      marche: evalTot * facteur,
      referenceSeulement: true,
      statutFacteur: PARAMETERS.villes[e.ville].facteurComparatif.status,
    },
  };
}

function produitNet(e, valeurCentrale) {
  const prixVente = e.prixVente > 0 ? e.prixVente : (valeurCentrale > 0 ? valeurCentrale : 0);
  const quote = e.quote / 100;
  const commission = prixVente * (e.commission / 100) * (1 + e.taxesCom / 100);
  const fraisVente = commission + e.notaireV;
  const produitDisposition = prixVente - fraisVente;
  const dette = (e.solde + e.penalite) * quote;
  const avantImpot = produitDisposition * quote - dette;
  const pbr = e.prixAchat + e.fraisAchat + e.travauxCap;
  const impotCalcule = e.prixAchat > 0 && prixVente > 0;
  const gainCapital = impotCalcule ? produitDisposition - pbr : null;
  const gainImposable = gainCapital > 0 ? gainCapital * (e.incl / 100) * quote : 0;
  const impot = impotCalcule ? Math.max(0, gainImposable) * (e.tm / 100) : null;
  const net = prixVente > 0 ? avantImpot - (impot || 0) : null;
  return {
    prixVente,
    prixVenteSource: e.prixVente > 0 ? "saisi" : "valeur_centrale",
    commission,
    fraisVente,
    produitDisposition,
    solde: e.solde,
    penalite: e.penalite,
    dette,
    avantImpot,
    prixBaseRajuste: pbr,
    gainCapital,
    gainImposable,
    tauxInclusion: e.incl / 100,
    tauxMarginal: e.tm / 100,
    impot,
    impotCalcule,
    produitNet: net,
    avertissement: "Montant indicatif seulement. Un CPA valide le prix de base rajusté, la récupération de déduction pour amortissement, l'exemption pour résidence principale et le taux applicable. Ce n'est pas un avis fiscal, ni un avis de valeur marchande, ni une évaluation agréée.",
  };
}

export function calculerDeal(brut) {
  const e = normaliserEntrees(brut);
  const { nb, occupe } = compter(e.unites);
  const type = nb >= 5 ? "multi" : "plex";
  const an1Eco = stack(e, 1, false, nb);
  const an1Cash = stack(e, 1, true, nb);
  const figéActuel = roleLoyers(e.unites, 1, 99, 0, false);
  const figéPotentiel = roleLoyers(e.unites, 1, 1, 0, false);
  const depActuel = depensesDe(figéActuel.brut + e.autresRev, e, 1, nb);
  const depPotentiel = depensesDe(figéPotentiel.brut + e.autresRev, e, 1, nb);
  const ajoutNoi = depPotentiel.rne - depActuel.rne;
  const tgaDec = e.tga / 100;
  const creationValeur = ajoutNoi > 0 && tgaDec > 0 ? ajoutNoi / tgaDec : ajoutNoi > 0 ? null : 0;
  const rbpActuelFigé = figéActuel.brut + e.autresRev;
  const rbpPotentielFigé = figéPotentiel.brut + e.autresRev;

  const valeur = valeurRetenue(e);
  const financement = financerScenario(e, an1Cash.rne, valeur);
  const dmi = droitsPourVille(e.prix, e.ville);
  const taxePrime = financement.prime * (TVQ_PRIME / 100);
  const mise = Math.max(0, e.prix + (e.renovationsFinancees ? e.renovations : 0) - financement.lb);
  const renoCash = e.renovationsFinancees ? 0 : e.renovations;
  const fraisFixes = e.notaire + e.inspection + e.evaluation;
  const liquidites = mise + renoCash + dmi.montant + fraisFixes + taxePrime;

  const taux = e.taux / 100;
  const calendrierPret = calendrier(financement.solde, taux, financement.amort || e.amort, e.frequence, e.horizon);
  const valeurDepart = e.arv > 0 ? e.arv : e.prix;
  const appr = e.appreciation / 100;
  const projection = [];
  let fluxCumul = 0;
  let enrichCumul = 0;
  let precedente = valeurDepart;
  for (let y = 1; y <= e.horizon; y++) {
    const st = stack(e, y, true, nb);
    const serv = calendrierPret.annees[y - 1] || { service: 0, principal: 0, interet: 0, solde: financement.solde };
    const cashflow = st.rne - serv.service;
    fluxCumul += cashflow;
    const valeurAn = valeurDepart * (1 + appr) ** y;
    const appreciationAn = valeurAn - precedente;
    precedente = valeurAn;
    const enrich = cashflow + serv.principal + appreciationAn;
    enrichCumul += enrich;
    const equite = valeurAn - serv.solde;
    const refinancable = Math.max(0, valeurAn * (e.refiLtv / 100) - serv.solde);
    projection.push({
      annee: y,
      rbp: st.rbp,
      rbe: st.rbe,
      dep: st.dep,
      rne: st.rne,
      service: serv.service,
      interet: serv.interet,
      principal: serv.principal,
      solde: serv.solde,
      cashflow,
      fluxCumul,
      valeur: valeurAn,
      appreciation: appreciationAn,
      equite,
      refinancable,
      enrichissement: enrich,
      enrichissementCumul: enrichCumul,
    });
  }
  const an1 = projection[0] || null;
  const serviceAn1 = an1 ? an1.service : 0;
  const cashflowAn1 = an1 ? an1.cashflow : null;
  const rcd = serviceAn1 > 0 ? an1Cash.rne / serviceAn1 : null;
  const coc = liquidites > 0 && cashflowAn1 != null ? cashflowAn1 / liquidites : null;
  const enrichAn1 = an1 ? an1.enrichissement : null;
  const enrichPct = liquidites > 0 && enrichAn1 != null ? enrichAn1 / liquidites : null;
  const anneePositive = projection.find((p) => p.cashflow > 0)?.annee ?? null;

  const valeurEco = evaluerValeur(e, an1Eco.rbp, an1Eco.rne, nb);
  const vendeur = produitNet(e, valeurEco.fourchette.central);

  const ratioFrais = vendeur.prixVente > 0 ? vendeur.fraisVente / vendeur.prixVente : (e.commission / 100) * (1 + e.taxesCom / 100);
  const fluxTri = projection.map((p, i) => {
    if (i < projection.length - 1) return p.cashflow;
    const netRevente = p.valeur * (1 - ratioFrais) - p.solde;
    return p.cashflow + netRevente;
  });
  const tri = liquidites > 0 ? triDe(liquidites, fluxTri) : null;
  const van = liquidites > 0 ? vanDe(liquidites, fluxTri, e.actu / 100) : null;
  const mirr = liquidites > 0 ? trimDe(liquidites, fluxTri, taux, e.tReinv / 100) : null;

  let coutMensuel = null;
  if (occupe) {
    const annuel = serviceAn1 + an1Cash.dep - (an1Cash.rbp);
    // an1Cash.rbp est le revenu encaissé (loyers hors logement occupé + autres). Les dépenses sont celles du bâtiment.
    // Le service de la dette s'ajoute. Le revenu net cash est déjà rbp*(1-vac) - dep. On veut :
    // coût = service + dépenses - loyers encaissés bruts (sans enlever la vacance une deuxième fois).
    // Formule retenue : (service de la dette + dépenses d'exploitation - loyers bruts encaissés) / 12.
    const loyersBrutsEncaisses = an1Cash.brut;
    coutMensuel = (serviceAn1 + an1Cash.dep - loyersBrutsEncaisses) / 12;
  }

  const programmes = nb >= 5 ? PROGRAMMES.map((p) => {
    const prog = programmeEffectif(p, e);
    const t = tailleProgramme(prog, an1Cash.rne, valeur, taux);
    const miseP = Math.max(0, e.prix + (e.renovationsFinancees ? e.renovations : 0) - t.lb);
    const taxe = t.prime * (TVQ_PRIME / 100);
    const cash = miseP + renoCash + dmi.montant + fraisFixes + taxe;
    const cf = an1Cash.rne - t.service;
    return {
      ...t,
      mise: miseP,
      liquidites: cash,
      cashflowAn1: cf,
      cashflowMensuel: cf / 12,
      coc: cash > 0 ? cf / cash : null,
      taxePrime: taxe,
    };
  }) : [];

  const prix = e.prix;
  return {
    entrees: e,
    nb,
    type,
    occupe,
    an1Eco,
    an1Cash,
    potentiel: {
      rbpActuel: rbpActuelFigé,
      rbpPotentiel: rbpPotentielFigé,
      rneActuel: depActuel.rne,
      rnePotentiel: depPotentiel.rne,
      ajoutNoi,
      creationValeur,
      tga: tgaDec,
    },
    occupant: occupe ? {
      actif: true,
      coutMensuelNet: coutMensuel,
      surplus: coutMensuel != null && coutMensuel < 0,
    } : { actif: false, coutMensuelNet: null, surplus: false },
    acquisition: {
      prix,
      valeurRetenue: valeur,
      valeurDepart,
      arv: e.arv,
      renovations: e.renovations,
      renovationsFinancees: e.renovationsFinancees,
      dmi,
      fraisFixes,
      taxePrime,
      tvqPrime: TVQ_PRIME,
      mise,
      liquidites,
      financement,
    },
    kpis: {
      tga: prix > 0 ? an1Eco.rne / prix : null,
      mrb: an1Eco.rbp > 0 ? prix / an1Eco.rbp : null,
      mrn: an1Eco.rne > 0 ? prix / an1Eco.rne : null,
      prixParLogement: nb > 0 ? prix / nb : null,
      rcd,
      cashflowMensuel: cashflowAn1 != null ? cashflowAn1 / 12 : null,
      cashflowAnnuel: cashflowAn1,
      coc,
      enrichissementAn1: enrichAn1,
      enrichissementAn1Pct: enrichPct,
      equiteHorizon: projection.length ? projection[projection.length - 1].equite : null,
      refinancableHorizon: projection.length ? projection[projection.length - 1].refinancable : null,
      liquidites,
      anneeCashflowPositif: anneePositive,
      tri,
      van,
      mirr,
      horizon: e.horizon,
    },
    projection,
    programmes,
    valeur: valeurEco,
    vendeur,
    ratioFraisSortie: ratioFrais,
    fluxTri,
  };
}

// ───────────────────────────── Fiche immobilière (français ou anglais) ─────────────────────────────

function normNom(s) {
  return String(s || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function montantTexte(brut) {
  if (brut == null) return null;
  let s = String(brut).replace(/[$]/g, "").replace(/[\u00a0\u202f]/g, " ").trim();
  if (!s) return null;
  s = s.replace(/\s/g, "");
  const hasComma = s.includes(",");
  const hasDot = s.includes(".");
  if (hasComma && hasDot) {
    if (s.lastIndexOf(",") > s.lastIndexOf(".")) s = s.replace(/\./g, "").replace(",", ".");
    else s = s.replace(/,/g, "");
  } else if (hasComma) {
    const parts = s.split(",");
    if (parts.every((p, i) => i === 0 || p.length === 3)) s = parts.join("");
    else if (parts.length === 2 && parts[1].length <= 2) s = `${parts[0]}.${parts[1]}`;
    else s = parts.join("");
  } else if (hasDot) {
    const parts = s.split(".");
    if (parts.length === 2 && parts[1].length === 3) s = parts.join("");
  }
  const v = parseFloat(s);
  return Number.isFinite(v) ? v : null;
}

const ALIAS_VILLES = [
  ["saint-denis-de-brompton", "sherbrooke", "Saint-Denis-de-Brompton"],
  ["val-des-sources", "sherbrooke", "Val-des-Sources"],
  ["asbestos", "sherbrooke", "Val-des-Sources"],
  ["trois-rivieres", "troisrivieres", "Trois-Rivières"],
  ["trois rivieres", "troisrivieres", "Trois-Rivières"],
  ["north hatley", "sherbrooke", "North Hatley"],
  ["lac-megantic", "sherbrooke", "Lac-Mégantic"],
  ["lac megantic", "sherbrooke", "Lac-Mégantic"],
  ["cookshire-eaton", "sherbrooke", "Cookshire-Eaton"],
  ["cookshire", "sherbrooke", "Cookshire-Eaton"],
  ["east angus", "sherbrooke", "East Angus"],
  ["ascot corner", "sherbrooke", "Ascot Corner"],
  ["coaticook", "sherbrooke", "Coaticook"],
  ["waterville", "sherbrooke", "Waterville"],
  ["windsor", "sherbrooke", "Windsor"],
  ["compton", "sherbrooke", "Compton"],
  ["stoke", "sherbrooke", "Stoke"],
  ["val-joli", "sherbrooke", "Val-Joli"],
  ["orford", "magog", "Orford"],
  ["sherbrooke", "sherbrooke", "Sherbrooke"],
  ["montreal", "montreal", "Montréal"],
  ["quebec", "quebec", "Québec"],
  ["gatineau", "gatineau", "Gatineau"],
  ["saguenay", "saguenay", "Saguenay"],
  ["magog", "magog", "Magog"],
];

function villesConnues() {
  const extra = (zonageReferencesCatalog.municipalites || []).map((nom) => [normNom(nom), "sherbrooke", nom]);
  const tous = [...ALIAS_VILLES.map(([a, id, nom]) => [normNom(a), id, nom]), ...extra];
  const vus = new Set();
  const out = [];
  for (const row of tous.sort((a, b) => b[0].length - a[0].length)) {
    if (vus.has(row[0])) continue;
    vus.add(row[0]);
    out.push(row);
  }
  return out;
}

function premierMontant(re, texte) {
  const m = re.exec(texte);
  if (!m) return null;
  return montantTexte(m[1]);
}

function surtoutUnLien(texte) {
  const mots = String(texte || "").trim().split(/\s+/).filter(Boolean);
  if (!mots.length || mots.length > 3) return false;
  const urls = mots.filter((mot) => /^https?:\/\//i.test(mot) || /^www\./i.test(mot));
  if (!urls.length) return false;
  const reste = mots.filter((mot) => !urls.includes(mot)).join(" ");
  return reste.length < 24;
}

export function parseListing(texte) {
  const brut = String(texte || "");
  const lien = surtoutUnLien(brut);
  const t = brut.replace(/\u00a0/g, " ");
  const champs = {};
  const detectes = [];
  const ajouter = (cle, etiquette, valeur) => {
    if (valeur == null || valeur === "" || (typeof valeur === "number" && !Number.isFinite(valeur))) return;
    champs[cle] = valeur;
    detectes.push({ cle, etiquette, valeur });
  };

  const prix = premierMontant(/(?:prix\s*(?:demand[ée](?:e)?|de\s*vente)?|asking\s*price|sale\s*price|list\s*price)\s*[:\-]?\s*\$?\s*([\d][\d \u00a0.,]*\d|\d)/i, t);
  if (prix != null && prix >= 10000) ajouter("prixDemande", "Prix demandé", prix);

  let nbMot = null;
  const mots = [
    [/quintuplex|5\s*[-–]?\s*plex|cinq\s*plex/i, 5],
    [/quadruplex|4\s*[-–]?\s*plex|quatre\s*plex/i, 4],
    [/triplex|3\s*[-–]?\s*plex|trois\s*plex/i, 3],
    [/duplex|2\s*[-–]?\s*plex|deux\s*plex/i, 2],
  ];
  for (const [re, v] of mots) {
    if (re.test(t)) { nbMot = v; break; }
  }
  const mNb = t.match(/(?:nombre\s+de\s+logements|nbre\s+de\s+logements|logements|units|number\s+of\s+units)\s*[:\-]?\s*(\d{1,3})/i)
    || t.match(/(\d{1,2})\s*[-–]?\s*(?:logements|units|plex)\b/i);
  if (mNb) {
    const v = parseInt(mNb[1], 10);
    if (v >= 2 && v <= 200) nbMot = v;
  }

  const loyers = [];
  const reLoyer = /(?:logement|unit[eé]?)\s*(\d{1,2})?\s*(?:\(([^)]{1,32})\))?\s*[:\-–]\s*\$?\s*([\d][\d \u00a0.,]*\d|\d)\s*\$?(?:\s*\/\s*(?:mois|month))?/gi;
  let ml;
  while ((ml = reLoyer.exec(t))) {
    const montant = montantTexte(ml[3]);
    if (montant != null && montant > 50 && montant < 20000) {
      loyers.push({ type: (ml[2] || `Logement ${ml[1] || loyers.length + 1}`).trim(), actuel: montant });
    }
  }
  const reType = /(\d)\s*(?:1\s*\/\s*2|½)\s*[:\-–]\s*\$?\s*([\d][\d \u00a0.,]*\d|\d)\s*\$?/gi;
  while ((ml = reType.exec(t))) {
    const montant = montantTexte(ml[2]);
    const type = `${ml[1]} ½`;
    if (montant != null && montant > 50 && montant < 20000 && !loyers.some((l) => l.type === type && Math.abs(l.actuel - montant) < 1)) {
      loyers.push({ type, actuel: montant });
    }
  }

  const revenus = premierMontant(/(?:revenus?\s+bruts?(?:\s+potentiels?|\s+annuels?)?|revenu\s+annuel|gross\s+(?:annual\s+)?(?:revenue|income)|gross\s+potential(?:\s+rent)?)\s*[:\-]?\s*\$?\s*([\d][\d \u00a0.,]*\d|\d)/i, t);
  if (revenus != null && revenus >= 1000) ajouter("revenusBruts", "Revenu brut annuel", revenus);

  const taxesMun = premierMontant(/(?:taxes?\s+municipales?|municipal\s+tax(?:es)?)\s*[:\-]?\s*\$?\s*([\d][\d \u00a0.,]*\d|\d)/i, t);
  if (taxesMun != null) ajouter("taxesMun", "Taxes municipales", taxesMun);
  const taxesScol = premierMontant(/(?:taxes?\s+scolaires?|school\s+tax(?:es)?)\s*[:\-]?\s*\$?\s*([\d][\d \u00a0.,]*\d|\d)/i, t);
  if (taxesScol != null) ajouter("taxesScol", "Taxes scolaires", taxesScol);
  const assur = premierMontant(/(?:assurances?(?!\s+pr[êe]t)|insurance)\s*[:\-]?\s*\$?\s*([\d][\d \u00a0.,]*\d|\d)/i, t);
  if (assur != null && assur < 500000) ajouter("assur", "Assurances", assur);
  const energie = premierMontant(/(?:[eé]lectricit[eé]|chauffage|[eé]nergie|heating|hydro|energy)\s*[:\-]?\s*\$?\s*([\d][\d \u00a0.,]*\d|\d)/i, t);
  if (energie != null && energie < 500000) ajouter("energie", "Énergie", energie);

  const evalM = premierMontant(/(?:[eé]valuation\s+municipale|municipal\s+assessment|r[oô]le\s+foncier)\s*[:\-]?\s*\$?\s*([\d][\d \u00a0.,]*\d|\d)/i, t);
  if (evalM != null && evalM >= 1000) ajouter("evalMunicipale", "Évaluation municipale", evalM);
  const idxEval = t.search(/[eé]valuation\s+municipale|municipal\s+assessment/i);
  if (idxEval >= 0) {
    const zone = t.slice(idxEval, idxEval + 500);
    const terrain = premierMontant(/(?:terrain|land)\s*[:\-]\s*\$?\s*([\d][\d \u00a0.,]*\d|\d)/i, zone);
    const bat = premierMontant(/(?:b[aâ]timent|building)\s*[:\-]\s*\$?\s*([\d][\d \u00a0.,]*\d|\d)/i, zone);
    if (terrain != null) ajouter("evalTerrain", "Terrain (rôle)", terrain);
    if (bat != null) ajouter("evalBatiment", "Bâtiment (rôle)", bat);
  }

  const padded = ` ${normNom(t).replace(/[^a-z0-9]+/g, " ")} `;
  for (const [alias, id, nom] of villesConnues()) {
    if (padded.includes(` ${alias} `)) {
      ajouter("municipalite", "Municipalité", nom);
      champs.ville = id;
      detectes.push({ cle: "ville", etiquette: "Référence de loyers", valeur: PARAMETERS.villes[id] ? PARAMETERS.villes[id].nom : id });
      break;
    }
  }

  if (loyers.length) {
    champs.loyers = loyers;
    detectes.push({ cle: "loyers", etiquette: "Loyers détectés", valeur: loyers.length });
  }
  const nb = loyers.length >= 2 ? loyers.length : nbMot;
  if (nb != null) ajouter("nbUnites", "Nombre de logements", nbMot && loyers.length >= 2 && nbMot !== loyers.length ? loyers.length : nb);
  if (champs.nbUnites >= 5) champs.typeImmeuble = "multi";
  else if (champs.nbUnites >= 2) champs.typeImmeuble = "plex";

  const resume = detectes
    .filter((d) => d.cle !== "ville")
    .map((d) => `${d.etiquette} : ${typeof d.valeur === "number" ? new Intl.NumberFormat("fr-CA", { maximumFractionDigits: 0 }).format(d.valeur) : d.valeur}`)
    .join(" · ");

  return { champs, detectes, resume, lien, vide: detectes.length === 0 };
}

export function appliquerFiche(etat, fiche) {
  const e = normaliserEntrees(etat);
  const c = fiche?.champs || {};
  if (c.prixDemande > 0) e.prix = c.prixDemande;
  if (c.taxesMun != null) e.taxesMun = c.taxesMun;
  if (c.taxesScol != null) e.taxesScol = c.taxesScol;
  if (c.assur != null) e.assur = c.assur;
  if (c.energie != null) e.energie = c.energie;
  if (c.municipalite) e.municipalite = c.municipalite;
  if (c.ville && PARAMETERS.villes[c.ville]) {
    e.ville = c.ville;
    e.inoc = PARAMETERS.villes[c.ville].inoc.value;
  }
  if (c.evalTerrain != null) e.evalTerrain = c.evalTerrain;
  if (c.evalBatiment != null) e.evalBat = c.evalBatiment;
  else if (c.evalMunicipale != null && !(c.evalTerrain > 0)) e.evalBat = c.evalMunicipale;
  if (Array.isArray(c.loyers) && c.loyers.length) {
    e.unites = c.loyers.map((l) => ({ type: l.type || "Logement", nombre: 1, actuel: l.actuel, potentiel: 0, occupe: false }));
  } else if (c.nbUnites >= 2 && c.revenusBruts > 0) {
    const mensuel = c.revenusBruts / 12 / c.nbUnites;
    e.unites = [{ type: "Logement", nombre: c.nbUnites, actuel: Math.round(mensuel * 100) / 100, potentiel: 0, occupe: false }];
  } else if (c.nbUnites >= 2) {
    e.unites = [{ type: "Logement", nombre: c.nbUnites, actuel: 0, potentiel: 0, occupe: false }];
  }
  e.nomAnalyse = e.nomAnalyse || "Fiche collée";
  return normaliserEntrees(e);
}

export function getListingData() {
  return null;
}

export function modeDepuisUrl(search) {
  const brut = String(search || "").replace(/^\?/, "");
  const mode = new URLSearchParams(brut).get("mode");
  return mode === "vendeur" || mode === "investisseur" ? mode : "";
}

export function estimationVendeurRapide({ ville, nb, revenuAnnuel, taxesMun } = {}) {
  const manques = [];
  const villeParam = PARAMETERS.villes[ville];
  const inoc = villeParam && Number.isFinite(villeParam.inoc?.value) ? villeParam.inoc.value : null;
  const brut = Number(revenuAnnuel) > 0 ? Number(revenuAnnuel) : null;
  const taxes = Number(taxesMun) > 0 ? Number(taxesMun) : null;
  const logements = Number(nb) > 0 ? Math.round(Number(nb)) : null;
  if (!villeParam) manques.push("Aucun taux d'inoccupation n'est enregistré pour cette ville.");
  if (!taxes) manques.push("Les taxes municipales ne sont pas saisies.");
  manques.push("Les assurances, l'énergie, l'entretien et la gestion ne sont pas saisis. Aucune de ces dépenses n'est ajoutée.");
  manques.push("Aucun TGA de marché, aucun prix par logement, aucun MRB et aucun MRN ne sont enregistrés pour cette ville. La fourchette de valeur en dollars n'est pas calculée.");
  const apresInoc = brut != null && inoc != null ? brut * (1 - inoc / 100) : null;
  const apresTaxes = apresInoc != null && taxes != null ? apresInoc - taxes : null;
  return {
    libelle: "Estimation indicative",
    avertissement: "Ce n'est pas un avis de valeur marchande ni une évaluation agréée.",
    logements,
    revenuAnnuel: brut,
    inoc,
    apresInoc,
    taxes,
    apresTaxes,
    fourchette: null,
    manques,
  };
}

const TYPES_LIEN = [
  [/sextuplex|6\s*[- ]?plex/i, "Sextuplex", 6],
  [/quintuplex|5\s*[- ]?plex/i, "Quintuplex", 5],
  [/quadruplex|4\s*[- ]?plex/i, "Quadruplex", 4],
  [/triplex|3\s*[- ]?plex/i, "Triplex", 3],
  [/duplex|2\s*[- ]?plex/i, "Duplex", 2],
  [/immeuble[- ][aà][- ]revenus|revenue[- ]property|multiplex/i, "Immeuble à revenus", null],
];

function titreLieu(slug) {
  return String(slug || "").split("-").filter(Boolean).map((mot) => mot.charAt(0).toUpperCase() + mot.slice(1)).join(" ");
}

export function lireLienAnnonce(texte) {
  const brut = String(texte || "").trim();
  const trouve = brut.match(/https?:\/\/\S+/i);
  if (!trouve) return { ok: false, raison: "lien" };
  const url = trouve[0].replace(/[),.;]+$/, "");
  let chemin = url;
  try { chemin = decodeURIComponent(new URL(url).pathname); } catch { chemin = url; }
  const noInscription = (chemin.match(/\/(\d{5,12})\/?$/) || [])[1] || "";
  const slug = chemin.split("/").filter(Boolean).find((part) => part.includes("~")) || "";
  const morceaux = slug.split("~");
  let typeAnnonce = "";
  let nb = null;
  const sourceType = `${morceaux[0] || ""} ${slug}`;
  for (const [re, nom, n] of TYPES_LIEN) {
    if (re.test(sourceType)) { typeAnnonce = nom; nb = n; break; }
  }
  const lieu = (morceaux[2] || "").split("/")[0].toLowerCase();
  let villeId = "";
  let villeNom = "";
  let reste = lieu;
  const alias = ALIAS_VILLES.map(([a, id, nom]) => [normNom(a).replace(/\s+/g, "-"), id, nom]).sort((a, b) => b[0].length - a[0].length);
  for (const [a, id, nom] of alias) {
    if (lieu === a || lieu.startsWith(`${a}-`)) {
      villeId = id;
      villeNom = nom;
      reste = lieu.slice(a.length).replace(/^-/, "");
      break;
    }
  }
  return {
    ok: Boolean(typeAnnonce || villeId || noInscription),
    url,
    noInscription,
    typeAnnonce,
    nb,
    villeId,
    villeNom,
    quartier: titreLieu(reste),
    donnees: getListingData(noInscription),
  };
}

export function analyseIndicativeLien(lien) {
  const faits = [];
  const references = [];
  const absents = [];
  if (lien.typeAnnonce) faits.push({ libelle: "Type", valeur: lien.typeAnnonce });
  if (lien.nb) faits.push({ libelle: "Logements", valeur: String(lien.nb) });
  if (lien.villeNom) faits.push({ libelle: "Ville", valeur: lien.villeNom });
  if (lien.quartier) faits.push({ libelle: "Quartier", valeur: lien.quartier });
  if (lien.noInscription) faits.push({ libelle: "Numéro d'inscription", valeur: lien.noInscription });
  const ville = lien.villeId ? PARAMETERS.villes[lien.villeId] : null;
  if (ville && Array.isArray(ville.loyers?.value)) {
    const tailles = PARAMETERS.tailles || [];
    const detail = ville.loyers.value.map((montant, i) => `${tailles[i] || `taille ${i + 1}`} ${Math.round(montant)} $`).join(", ");
    references.push({
      libelle: "Loyers moyens de la ville",
      valeur: detail,
      note: "Référence de la ville déjà dans l'outil. Ce ne sont pas les loyers de cet immeuble.",
    });
  } else {
    absents.push("Aucun loyer de référence n'est enregistré pour cette ville. Aucun loyer n'est affiché.");
  }
  if (ville && ville.inoc && Number.isFinite(ville.inoc.value)) {
    references.push({
      libelle: "Inoccupation de la ville",
      valeur: `${String(ville.inoc.value).replace(".", ",")} %`,
      note: "Taux de la ville déjà dans l'outil. Ce n'est pas le taux de cet immeuble.",
    });
  } else {
    absents.push("Aucun taux d'inoccupation n'est enregistré pour cette ville.");
  }
  if (lien.quartier) absents.push(`Aucun loyer ni prix n'est enregistré pour le quartier ${lien.quartier}.`);
  absents.push("Le prix demandé n'est pas dans le lien.");
  absents.push("Les loyers, les taxes et les dépenses de cet immeuble ne sont pas dans le lien.");
  absents.push("Aucun TGA de marché n'est enregistré pour cette ville. Aucune valeur n'est calculée.");
  if (lien.donnees == null) absents.push("Aucune source de données d'annonce n'est branchée pour ce numéro. Rien n'est téléchargé.");
  return { libelle: "Estimation indicative, à préciser", faits, references, absents };
}

const MOIS_FR = { janvier: 1, fevrier: 2, mars: 3, avril: 4, mai: 5, juin: 6, juillet: 7, aout: 8, septembre: 9, octobre: 10, novembre: 11, decembre: 12 };
const MOIS_EN = { january: 1, february: 2, march: 3, april: 4, may: 5, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };

function typeDemie(n) {
  return `${n} ½`;
}

function montantAddenda(brut) {
  return montantTexte(String(brut || "").replace(/\s/g, ""));
}

export function parseAddenda(texte) {
  const original = String(texte || "").replace(/\r/g, "");
  const coupe = /(?:\.{3}|…)\s*$/.test(original.trim());
  const propre = original.replace(/^\s*(voir\s+plus|voir\s+moins|see\s+more|see\s+less)\s*$/gim, "");
  const points = [];
  const loyers = [];
  const vus = new Set();
  const ajouterLoyer = (repere, type, montant, extra) => {
    const cle = `${repere || type}|${montant ?? ""}|${loyers.length}`;
    if (vus.has(`${repere}|${type}|${montant}`)) return;
    vus.add(`${repere}|${type}|${montant}`);
    loyers.push({ repere: repere || "", type, montant, vacant: Boolean(extra?.vacant), occupeProprietaire: Boolean(extra?.occupeProprietaire) });
    void cle;
  };
  const reListe = /#?\s*(\d{2,6})\s*:\s*(\d)\s*(?:1\s*\/\s*2|½)\s+(lou[ée]e?|vacant|libre|occup[ée] par le propri[ée]taire)?\s*([\d][\d \u00a0]*(?:[,.]\d{1,2})?)?\s*\$?(?:\s*(?:\/|\s+par\s+)\s*mois)?/gi;
  let m;
  while ((m = reListe.exec(propre))) {
    const etatMot = (m[3] || "").toLowerCase();
    const montant = m[4] ? montantAddenda(m[4]) : null;
    ajouterLoyer(m[1], typeDemie(m[2]), montant, {
      vacant: /vacant|libre/.test(etatMot),
      occupeProprietaire: /propri/.test(etatMot),
    });
  }
  const reEn = /unit\s*(\d{1,2})\s*(?:\((\d)\s*(?:1\s*\/\s*2|½)\))?.{0,40}?(?:rented\s+at|rent)\s+\$?\s*([\d,]+(?:\.\d{1,2})?)\s*(?:per|\/)\s*month/gi;
  while ((m = reEn.exec(propre))) {
    ajouterLoyer(m[1], m[2] ? typeDemie(m[2]) : "Logement", montantAddenda(m[3].replace(/,/g, "")));
  }
  const rePhrase = /le\s+(\d)\s*(?:1\s*\/\s*2|½)\s+est\s+lou[ée]\s+([\d][\d \u00a0]*(?:[,.]\d{1,2})?)\s*\$?\s+par\s+mois/gi;
  while ((m = rePhrase.exec(propre))) {
    ajouterLoyer("", typeDemie(m[1]), montantAddenda(m[2]));
  }
  let echeance = "";
  const frDate = propre.match(/jusqu'au\s+(\d{1,2})\s+([A-Za-zÀ-ÿ]+)\s+(\d{4})/i);
  if (frDate) {
    const mois = MOIS_FR[normNom(frDate[2])];
    if (mois) echeance = `${frDate[3]}-${String(mois).padStart(2, "0")}-${String(frDate[1]).padStart(2, "0")}`;
  }
  const enDate = propre.match(/until\s+([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})/i);
  if (!echeance && enDate) {
    const mois = MOIS_EN[enDate[1].toLowerCase()];
    if (mois) echeance = `${enDate[3]}-${String(mois).padStart(2, "0")}-${String(enDate[2]).padStart(2, "0")}`;
  }
  let logementAcheteur = "";
  const dispo = propre.match(/logement\s+#?\s*(\d{2,6})[^.]{0,80}disponible\s+pour\s+l'acheteur/i);
  if (dispo) logementAcheteur = dispo[1];
  const locatairesEnergie = /locataire[s]?\s+assum|each\s+tenant\s+pays|tenants?\s+pay/i.test(propre)
    && /chauffage|heating|électricité|electricity|eau\s+chaude|hot\s+water/i.test(propre);
  const chauffageInclus = /chauffage\s+inclus|heating\s+included|heat\s+included/i.test(propre) && !locatairesEnergie;
  const internetInclus = /internet\s+inclus|internet\s+included/i.test(propre);
  if (echeance) points.push(`Fins de baux : ${echeance}.`);
  if (logementAcheteur) points.push(`Logement ${logementAcheteur} : possiblement libre pour l'acheteur dès l'acte de vente.`);
  if (locatairesEnergie) points.push("Chauffage, électricité et eau chaude payés par les locataires. L'énergie à la charge du propriétaire n'est pas chiffrée.");
  if (chauffageInclus) points.push("Chauffage inclus dans le loyer. Le montant n'est pas indiqué.");
  if (internetInclus) points.push("Internet inclus dans les loyers : dépense du propriétaire, montant non indiqué (estimé).");
  if (/laveuse|washer/i.test(propre) && /sécheuse|secheuse|dryer/i.test(propre)) points.push("Laveuse et sécheuse mentionnées dans les logements. Aucun montant indiqué.");
  if (/r[ée]novations?\s+majeures|major\s+renovations/i.test(propre)) {
    const an = (propre.match(/r[ée]novations?[\s\S]{0,90}?(\d{4})/i) || [])[1] || "";
    points.push(`Rénovations${an ? ` ${an}` : ""} mentionnées. Consulter la déclaration du vendeur. Aucun montant indiqué.`);
  }
  if (/sans\s+garantie\s+de\s+fonctionnement|without\s+warranty\s+of\s+(?:working|operation)/i.test(propre)) points.push("Inclusions sans garantie de fonctionnement.");
  if (/sans\s+garantie\s+l[ée]gale|without\s+legal\s+warranty/i.test(propre)) points.push("Vente sans garantie légale.");
  if (/succession|estate\s+sale/i.test(propre)) points.push("Succession mentionnée.");
  if (/reprise\s+de\s+financement|assumption\s+of\s+(?:the\s+)?mortgage/i.test(propre)) points.push("Reprise de financement mentionnée.");
  for (const l of loyers) {
    if (l.vacant) points.push(`Logement ${l.repere || l.type} : vacant, loyer non indiqué.`);
    if (l.occupeProprietaire) points.push(`Logement ${l.repere || l.type} : occupé par le propriétaire.`);
  }
  const depensesAVenir = /d[ée]penses[\s\S]{0,50}ajout[ée]e?s?\s+sous\s+peu|expenses\s+will\s+be\s+added/i.test(propre);
  let venteGroupee = null;
  if (/vendus?\s+en\s+m[êe]me\s+temps|vendus?\s+ensemble|sold\s+together/i.test(propre)) {
    const immeubles = [];
    const reIm = /^\s*\d+\.\s+(.+)$/gm;
    let im;
    while ((im = reIm.exec(propre))) immeubles.push(im[1].trim());
    venteGroupee = { immeubles };
    points.push("Vente groupée : les immeubles listés doivent être vendus ensemble.");
  }
  let autresRev = 0;
  const reAcc = /(stationnement|parking|buanderie|laundry|rangement|storage)\s*[:\-]?\s*\$?\s*([\d][\d \u00a0]*(?:[,.]\d{1,2})?)\s*\$?(?:\s*(\/\s*mois|par\s+mois|per\s+month))?/gi;
  while ((m = reAcc.exec(propre))) {
    const montant = montantAddenda(m[2]);
    if (!(montant > 0) || montant >= 20000) continue;
    autresRev += /mois|month/i.test(m[3] || "") ? montant * 12 : montant;
  }
  const dep = {};
  const lireDep = (cle, re) => {
    const trouve = propre.match(re);
    if (!trouve) return;
    const montant = montantAddenda(trouve[1]);
    if (montant > 0) dep[cle] = montant;
  };
  lireDep("taxesMun", /taxes?\s+municipales?\s*[:\-]\s*\$?\s*([\d][\d \u00a0.,]*)/i);
  lireDep("taxesScol", /taxes?\s+scolaires?\s*[:\-]\s*\$?\s*([\d][\d \u00a0.,]*)/i);
  lireDep("assur", /assurances?\s*[:\-]\s*\$?\s*([\d][\d \u00a0.,]*)/i);
  lireDep("energie", /[ée]nergie|chauffage\s*[:\-]\s*\$?\s*([\d][\d \u00a0.,]*)/i);
  lireDep("entretien", /(?:d[ée]neigement|entretien|conciergerie)\s*[:\-]\s*\$?\s*([\d][\d \u00a0.,]*)/i);
  const mensuel = loyers.reduce((s, l) => s + (Number(l.montant) || 0), 0);
  return {
    coupe,
    messageCoupe: coupe ? "L'addenda semble coupé. Cliquez sur « Voir plus » sur l'annonce avant de copier." : "",
    loyers: loyers.filter((l) => l.montant > 0 || l.vacant || l.occupeProprietaire),
    mensuel,
    annuel: Math.round(mensuel * 12 * 100) / 100,
    echeance,
    logementAcheteur,
    locatairesEnergie,
    chauffageInclus,
    internetInclus,
    depensesAVenir,
    venteGroupee,
    autresRev,
    depenses: dep,
    points,
  };
}

export function appliquerAddenda(etat, parsed) {
  const e = normaliserEntrees(etat);
  if (!parsed || parsed.coupe) return e;
  const badges = [];
  const reconnus = (parsed.loyers || []).filter((l) => l.montant > 0);
  if (reconnus.length) {
    e.unites = reconnus.map((l) => ({
      type: l.type || "Logement",
      nombre: 1,
      actuel: l.montant,
      potentiel: 0,
      occupe: Boolean(l.occupeProprietaire),
    }));
    badges.push("unites");
  }
  if (parsed.autresRev > 0) { e.autresRev = parsed.autresRev; badges.push("autresRev"); }
  for (const [cle, montant] of Object.entries(parsed.depenses || {})) {
    if (montant > 0) { e[cle] = montant; badges.push(cle); }
  }
  e.echeanceBaux = parsed.echeance || "";
  e.pointsVerifier = parsed.points || [];
  e.champsAddenda = badges;
  e.venteGroupee = parsed.venteGroupee;
  e.depensesAVenir = Boolean(parsed.depensesAVenir);
  return normaliserEntrees(e);
}

// ───────────────────────────── Partage et prospect ─────────────────────────────

function base64UrlEncode(str) {
  const bytes = new TextEncoder().encode(str);
  let b64;
  if (typeof Buffer !== "undefined") b64 = Buffer.from(bytes).toString("base64");
  else {
    let bin = "";
    bytes.forEach((b) => { bin += String.fromCharCode(b); });
    b64 = btoa(bin);
  }
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlDecode(s) {
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + pad;
  if (typeof Buffer !== "undefined") return Buffer.from(b64, "base64").toString("utf8");
  const bin = atob(b64);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

export function encoderEtat(etat) {
  const e = normaliserEntrees(etat);
  return base64UrlEncode(JSON.stringify({ v: 1, e }));
}

export function decoderEtat(hashOuCode) {
  if (!hashOuCode) return null;
  const brut = String(hashOuCode).replace(/^#/, "");
  const code = brut.startsWith("analyse=") ? brut.slice("analyse=".length) : brut;
  if (!code) return null;
  try {
    const obj = JSON.parse(base64UrlDecode(code));
    if (!obj || obj.v !== 1 || !obj.e) return null;
    return normaliserEntrees(obj.e);
  } catch {
    return null;
  }
}

export function lireUtm(search) {
  const q = new URLSearchParams(String(search || "").replace(/^\?/, ""));
  const pick = (k) => (q.get(k) || "").slice(0, 120);
  return {
    source: pick("utm_source"),
    medium: pick("utm_medium"),
    campaign: pick("utm_campaign"),
    content: pick("utm_content"),
    term: pick("utm_term"),
  };
}

function montantCad(v) {
  if (v == null || !Number.isFinite(Number(v))) return "n.d.";
  return new Intl.NumberFormat("fr-CA", { style: "currency", currency: "CAD", maximumFractionDigits: 0 }).format(Math.round(Number(v)));
}

function ratioFois(v) {
  if (v == null || !Number.isFinite(Number(v))) return "n.d.";
  return `${new Intl.NumberFormat("fr-CA", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(v))} ×`;
}

function pourcentRatio(v) {
  if (v == null || !Number.isFinite(Number(v))) return "n.d.";
  return new Intl.NumberFormat("fr-CA", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 2 }).format(Number(v));
}

function nombreFr(v, digits = 1) {
  if (v == null || !Number.isFinite(Number(v))) return "n.d.";
  return new Intl.NumberFormat("fr-CA", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(Number(v));
}

function libelleLogements(unites, nb) {
  const total = Number.isFinite(nb) ? nb : (unites || []).reduce((a, u) => a + (Number(u.nombre) || 0), 0);
  const details = (unites || [])
    .filter((u) => (Number(u.nombre) || 0) > 0)
    .map((u) => `${u.nombre} × ${String(u.type || "logement").trim() || "logement"}`);
  const mot = total > 1 ? "logements" : "logement";
  return `${total} ${mot}${details.length ? ` (${details.join(", ")})` : ""}`;
}

export function formaterResumeAnalyse(analyse, mode) {
  if (!analyse || !analyse.entrees) return "";
  const e = analyse.entrees;
  const k = analyse.kpis || {};
  const fin = analyse.acquisition && analyse.acquisition.financement;
  const modeLib = mode === "vendeur" ? "Vendeur" : "Investisseur";
  const financement = fin
    ? `${fin.nom}, prêt de ${montantCad(fin.lb)}, taux ${nombreFr(e.taux, 2)} %, amortissement ${nombreFr(fin.amort, 0)} ans, versement ${montantCad(fin.versementMensuel)} par mois`
    : "non disponible";
  return [
    "Résumé d'analyse — vendremonplex.com",
    "Équipe Chiasson De Francesco · RE/MAX D'ABORD",
    "",
    `Mode : ${modeLib}`,
    `Logements : ${libelleLogements(e.unites, analyse.nb)}`,
    `Prix : ${montantCad(e.prix)}`,
    `Valeur estimée : ${montantCad(analyse.valeur && analyse.valeur.fourchette ? analyse.valeur.fourchette.central : null)}`,
    `Revenus bruts : ${montantCad(analyse.an1Eco && analyse.an1Eco.rbp)}`,
    `Dépenses : ${montantCad(analyse.an1Eco && analyse.an1Eco.dep)}`,
    `RNE : ${montantCad(analyse.an1Eco && analyse.an1Eco.rne)}`,
    `TGA : ${pourcentRatio(k.tga)}`,
    `MRB : ${ratioFois(k.mrb)}`,
    `MRN : ${ratioFois(k.mrn)}`,
    `Scénario de financement : ${financement}`,
    `Produit net : ${montantCad(analyse.vendeur && analyse.vendeur.produitNet)}`,
    "",
    "Estimation indicative produite dans le navigateur. Ce n'est pas un avis de valeur marchande ni une évaluation agréée.",
  ].join("\n");
}

export function construireLeadCalculateur(saisie = {}, analyse, meta = {}) {
  const hp = String(saisie.hp || "");
  if (hp.trim()) return { ok: false, raison: "hp", erreurs: [], payload: null };
  const erreurs = [];
  if (saisie.consentement !== true) erreurs.push("Le consentement est requis.");
  const prenom = String(saisie.prenom || "").trim();
  const nom = String(saisie.nom || "").trim();
  const telephone = String(saisie.telephone || "").trim();
  const courriel = String(saisie.courriel || "").trim();
  if (!prenom) erreurs.push("Prénom requis.");
  if (!nom && !saisie.nomFacultatif) erreurs.push("Nom requis.");
  if (!telephone && !courriel) erreurs.push("Téléphone ou courriel requis.");
  if (telephone && !new RegExp(RE_TELEPHONE).test(telephone)) erreurs.push("Téléphone invalide.");
  if (courriel && !new RegExp(RE_COURRIEL).test(courriel)) erreurs.push("Courriel invalide.");
  if (erreurs.length) return { ok: false, raison: "validation", erreurs, payload: null };
  const a = analyse || calculerDeal(saisie.etat || {});
  const e = a.entrees;
  const payload = {
    leadType: LEAD_TYPE,
    consentementLoi25: true,
    hp: "",
    prenom,
    nom: nom || null,
    telephone: telephone || null,
    courriel: courriel || null,
    pageOrigine: meta.pageOrigine || "https://vendremonplex.com/evaluation-bloc.html",
    source: meta.source || null,
    horodatage: meta.horodatage || new Date().toISOString(),
    utm: meta.utm || lireUtm(""),
    sommaire: {
      mode: saisie.mode === "vendeur" ? "vendeur" : "investisseur",
      municipalite: e.municipalite || null,
      ville: e.ville,
      nbLogements: a.nb,
      prixDemande: e.prix || null,
      revenusBrutsActuels: a.potentiel.rbpActuel,
      revenuNetActuel: a.an1Eco.rne,
      tga: a.kpis.tga,
      cashflowAnnuel: a.kpis.cashflowAnnuel,
      liquidites: a.kpis.liquidites,
      valeurCentrale: a.valeur.fourchette.central,
      produitNetVendeur: a.vendeur.produitNet,
      urlAnnonce: e.urlAnnonce || null,
      noInscription: e.noInscription || null,
      typeAnnonce: e.typeAnnonce || null,
      villeNom: e.municipalite || null,
      quartier: e.quartier || null,
    },
  };
  return { ok: true, raison: null, erreurs: [], payload };
}

export async function envoyerLeadCalculateur(payload, options = {}) {
  if (!payload || payload.leadType !== LEAD_TYPE) return { envoye: false, raison: "payload" };
  if (payload.consentementLoi25 !== true) return { envoye: false, raison: "consentement" };
  if (payload.hp) return { envoye: false, raison: "hp" };
  const fi = options.fetchImpl;
  if (typeof fi !== "function") return { envoye: false, raison: "reseau" };
  try {
    const rep = await fi(LEAD_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload),
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
    if (rep && rep.ok) return { envoye: true, statutHttp: rep.status };
    return { envoye: false, raison: "http", statutHttp: rep ? rep.status : null };
  } catch {
    return { envoye: false, raison: "reseau" };
  }
}

// ───────────────────────────── Graphiques SVG (aucune dépendance) ─────────────────────────────

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function bornes(series) {
  const vals = series.flat().filter((v) => Number.isFinite(v));
  if (!vals.length) return { min: 0, max: 1 };
  let min = Math.min(0, ...vals);
  let max = Math.max(0, ...vals);
  if (min === max) { min -= 1; max += 1; }
  const pad = (max - min) * 0.08;
  return { min: min - pad, max: max + pad };
}

function polyligne(points) {
  return points.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
}

function graphiqueLignes({ titre, series, etiquettes, largeur = 640, hauteur = 280 }) {
  const pad = { l: 58, r: 16, t: 36, b: 32 };
  const b = bornes(series.map((s) => s.valeurs));
  const iw = largeur - pad.l - pad.r;
  const ih = hauteur - pad.t - pad.b;
  const n = Math.max(1, (series[0]?.valeurs.length || 1) - 1);
  const x = (i) => pad.l + (n === 0 ? iw / 2 : (i / n) * iw);
  const y = (v) => pad.t + (b.max - v) / (b.max - b.min) * ih;
  const y0 = y(0);
  const grille = [0, 0.5, 1].map((t) => {
    const v = b.min + (b.max - b.min) * (1 - t);
    const yy = pad.t + t * ih;
    return `<line x1="${pad.l}" y1="${yy.toFixed(1)}" x2="${largeur - pad.r}" y2="${yy.toFixed(1)}" stroke="#e4e8ee"/><text x="${pad.l - 8}" y="${(yy + 4).toFixed(1)}" text-anchor="end" font-size="11" fill="#3f4a5a">${esc(new Intl.NumberFormat("fr-CA", { notation: "compact", maximumFractionDigits: 1 }).format(v))}</text>`;
  }).join("");
  const traces = series.map((s) => {
    const pts = s.valeurs.map((v, i) => [x(i), y(Number.isFinite(v) ? v : 0)]);
    return `<path d="${polyligne(pts)}" fill="none" stroke="${s.couleur}" stroke-width="2.5" stroke-linejoin="round"/>`;
  }).join("");
  const labels = (etiquettes || []).map((lab, i) => `<text x="${x(i).toFixed(1)}" y="${hauteur - 10}" text-anchor="middle" font-size="11" fill="#3f4a5a">${esc(lab)}</text>`).join("");
  const legende = series.map((s, i) => `<g transform="translate(${pad.l + i * 180},${18})"><rect width="12" height="4" y="4" fill="${s.couleur}"/><text x="18" y="10" font-size="12" fill="#1f2937">${esc(s.nom)}</text></g>`).join("");
  return `<svg class="graphique" viewBox="0 0 ${largeur} ${hauteur}" role="img" aria-label="${esc(titre)}"><title>${esc(titre)}</title><rect width="100%" height="100%" fill="#ffffff"/>${grille}<line x1="${pad.l}" y1="${y0.toFixed(1)}" x2="${largeur - pad.r}" y2="${y0.toFixed(1)}" stroke="#030b1e" stroke-width="1"/>${traces}${labels}${legende}</svg>`;
}

export function graphiqueFlux(projection) {
  const etiquettes = (projection || []).map((p) => `An ${p.annee}`);
  return graphiqueLignes({
    titre: "Flux de trésorerie et enrichissement cumulé",
    etiquettes,
    series: [
      { nom: "Flux cumulé", couleur: "#0a1633", valeurs: (projection || []).map((p) => p.fluxCumul) },
      { nom: "Enrichissement cumulé", couleur: "#e11b22", valeurs: (projection || []).map((p) => p.enrichissementCumul) },
    ],
  });
}

export function graphiqueEquite(projection) {
  const etiquettes = (projection || []).map((p) => `An ${p.annee}`);
  return graphiqueLignes({
    titre: "Équité créée et montant refinançable",
    etiquettes,
    series: [
      { nom: "Équité", couleur: "#0a1633", valeurs: (projection || []).map((p) => p.equite) },
      { nom: "Montant refinançable", couleur: "#c5a880", valeurs: (projection || []).map((p) => p.refinancable) },
    ],
  });
}

export function graphiqueFourchette(valeur) {
  const methodes = (valeur?.fourchette?.methodes || []).filter((m) => m.ok && m.c > 0);
  const w = 640;
  const h = 280;
  const pad = { l: 168, r: 24, t: 36, b: 28 };
  if (!methodes.length) {
    return `<svg class="graphique" viewBox="0 0 ${w} ${h}" role="img" aria-label="Fourchette de valeur par méthode"><title>Fourchette de valeur par méthode</title><rect width="100%" height="100%" fill="#fff"/><text x="24" y="48" font-size="14" fill="#3f4a5a">Ajoutez un TGA, un prix par logement, un MRB ou un MRN pour tracer la fourchette.</text></svg>`;
  }
  const max = Math.max(...methodes.flatMap((m) => [m.b, m.c, m.h].filter((v) => v > 0))) * 1.08;
  const ih = (h - pad.t - pad.b) / methodes.length;
  const barres = methodes.map((m, i) => {
    const y = pad.t + i * ih + ih * 0.28;
    const bh = ih * 0.42;
    const x0 = pad.l + (Math.min(m.b, m.h) / max) * (w - pad.l - pad.r);
    const x1 = pad.l + (Math.max(m.b, m.h) / max) * (w - pad.l - pad.r);
    const xc = pad.l + (m.c / max) * (w - pad.l - pad.r);
    return `<text x="${pad.l - 10}" y="${(y + bh * 0.75).toFixed(1)}" text-anchor="end" font-size="12" fill="#1f2937">${esc(m.nom)}</text><rect x="${x0.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(2, x1 - x0).toFixed(1)}" height="${bh.toFixed(1)}" fill="#d9e2ef"/><line x1="${xc.toFixed(1)}" y1="${(y - 2).toFixed(1)}" x2="${xc.toFixed(1)}" y2="${(y + bh + 2).toFixed(1)}" stroke="#e11b22" stroke-width="3"/>`;
  }).join("");
  return `<svg class="graphique" viewBox="0 0 ${w} ${h}" role="img" aria-label="Fourchette de valeur par méthode"><title>Fourchette de valeur par méthode</title><rect width="100%" height="100%" fill="#fff"/><text x="${pad.l}" y="20" font-size="12" fill="#3f4a5a">Trait rouge : valeur centrale. Barre : bas à haut.</text>${barres}</svg>`;
}

export const TEXTE_IMPRESSION = "Équipe Chiasson De Francesco · RE/MAX D'ABORD · 819-919-4631";
export const TEXTE_DISCLAIMER = "Estimation indicative produite dans votre navigateur à partir de vos saisies. Ce n'est pas une évaluation agréée faite par un évaluateur agréé, ni un avis de valeur marchande écrit par un courtier. Un courtier de l'Équipe Chiasson De Francesco peut revoir les baux, les comptes de taxes, les états financiers et des ventes comparables avec vous, si vous le souhaitez.";
