// Adresse, rôle d'évaluation (index local) et taxes foncières estimées.
// Le géocodage reste dans l'interface. Aucun chiffre n'est inventé ici.

export function normaliserCle(texte) {
  return String(texte || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/['’\-]/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function indexParCle(index) {
  const map = new Map();
  for (const entree of index.entrees || []) map.set(normaliserCle(entree.adresse), entree);
  return map;
}

export function requeteSansVille(requete, nomVille) {
  let cle = normaliserCle(requete);
  if (nomVille) cle = cle.replace(new RegExp(`\\b${normaliserCle(nomVille)}\\b`, "g"), " ");
  return cle.replace(/\b[a-z]\d[a-z]\d[a-z]\d\b/g, " ").replace(/\s+/g, " ").trim();
}

export function trouverAdresse(index, requete) {
  const map = indexParCle(index);
  const directe = map.get(normaliserCle(requete));
  if (directe) return directe;
  return map.get(requeteSansVille(requete, index.nom)) || null;
}

export function municipaliteDepuisNom(catalogue, nom) {
  const cle = normaliserCle(nom);
  return (catalogue.municipalites || []).find((m) => cle.includes(normaliserCle(m.nom))) || null;
}

export function estimerTaxes(config, municipaliteId, logements, valeurImmeuble) {
  const ville = config?.municipalites?.[municipaliteId];
  const valeur = Number(valeurImmeuble);
  const n = Number(logements);
  if (!ville) return { ok: false, raison: "taux inconnu", montant: null, tauxPar100: null };
  if (!(valeur > 0) || !(n >= 2)) return { ok: false, raison: "données incomplètes", montant: null, tauxPar100: null };
  const tranche = (ville.tranches || []).find((t) => n >= t.logementsMin && n <= t.logementsMax);
  if (!tranche) return { ok: false, raison: "taux inconnu pour ce nombre de logements", montant: null, tauxPar100: null };
  return {
    ok: true,
    montant: valeur * tranche.tauxPar100 / 100,
    tauxPar100: tranche.tauxPar100,
    annee: ville.annee,
    eauEgout: ville.eauEgout || "en sus, non inclus",
  };
}

function indexTaille(type) {
  const brut = String(type || "");
  if (/studio/i.test(brut)) return 0;
  const demi = /½|1\s*\/\s*2/.test(brut);
  const chiffre = (brut.match(/(\d)/) || [])[1];
  if (!demi || !chiffre) return null;
  if (chiffre === "3") return 1;
  if (chiffre === "4") return 2;
  if (chiffre === "5" || Number(chiffre) > 5) return 3;
  return null;
}

export function comparerLoyersSchl(parameters, villeId, unites) {
  const ville = parameters?.villes?.[villeId];
  if (!ville?.loyers?.value) {
    return { disponible: false, raison: "Aucun tableau de loyers n'est enregistré pour cette ville." };
  }
  const moyennes = (parameters.tailles || []).map((taille, i) => ({ taille, moyenne: ville.loyers.value[i] ?? null }));
  const ecarts = [];
  for (const unite of unites || []) {
    const idx = indexTaille(unite.type);
    const actuel = Number(unite.actuel);
    if (idx == null || !(actuel > 0) || moyennes[idx]?.moyenne == null) continue;
    ecarts.push({
      type: unite.type,
      actuel,
      moyenne: moyennes[idx].moyenne,
      ecart: actuel - moyennes[idx].moyenne,
    });
  }
  return {
    disponible: true,
    inoc: ville.inoc?.value ?? null,
    source: `${ville.loyers.source} (${ville.loyers.date}).`,
    moyennes,
    ecarts,
  };
}
