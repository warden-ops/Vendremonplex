#!/usr/bin/env python3
"""Construit un index JSON du rôle d'évaluation (logements ≥ 2) à partir d'un XML MAMH.

Usage :
  python3 outils/indexer_role.py SOURCE.xml SORTIE.json --id sherbrooke --nom Sherbrooke

Le XML n'est pas versionné. Pour ajouter une municipalité : télécharger
https://donneesouvertes.affmunqc.net/role/RL{code}_{annee}.xml puis relancer.
"""
import argparse
import json
import unicodedata
import xml.etree.ElementTree as ET

GENRES = {
    "RU": "rue", "CH": "chemin", "BO": "boulevard", "AV": "avenue", "PL": "place",
    "RO": "route", "CT": "côte", "CR": "croissant", "RA": "rang", "AT": "allée",
    "TE": "terrasse", "VO": "voie", "RL": "ruelle",
}
LIENS = {
    "H": "d'", "J": "de ", "K": "de l'", "L": "de la ", "M": "des ", "N": "du ",
    "Q": "La ", "R": "Le ",
}


def sans_accent(texte):
    return "".join(c for c in unicodedata.normalize("NFD", texte) if unicodedata.category(c) != "Mn")


def cle_adresse(texte):
    brut = sans_accent(texte).lower().replace("'", " ").replace("-", " ")
    return " ".join("".join(ch if ch.isalnum() else " " for ch in brut).split())


def titre(nom):
    return " ".join(part.capitalize() for part in nom.split())


def entier(texte):
    if texte is None:
        return None
    brut = texte.strip().replace(" ", "")
    if not brut:
        return None
    try:
        return int(float(brut))
    except ValueError:
        return None


def flottant(texte):
    if texte is None:
        return None
    try:
        return round(float(texte.strip()), 2)
    except ValueError:
        return None


def adresse_de(noeud):
    civique = (noeud.findtext("RL0101Ax") or "").strip()
    if not civique:
        return None
    genre = GENRES.get((noeud.findtext("RL0101Ex") or "").strip(), "")
    lien = LIENS.get((noeud.findtext("RL0101Fx") or "").strip(), "")
    voie = titre((noeud.findtext("RL0101Gx") or "").strip())
    if not voie:
        return None
    morceaux = [civique, genre, f"{lien}{voie}".strip()]
    return " ".join(m for m in morceaux if m)


def indexer(source, identifiant, nom):
    entrees = {}
    code = ""
    exercice = ""
    for _event, elem in ET.iterparse(source, events=("end",)):
        if elem.tag == "RLM01A" and not code:
            code = (elem.text or "").strip()
        elif elem.tag == "RLM02A" and not exercice:
            exercice = (elem.text or "").strip()
        elif elem.tag == "RLUEx":
            logements = entier(elem.findtext("RL0311A"))
            if logements is not None and logements >= 2:
                fiche = {
                    "logements": logements,
                    "annee": entier(elem.findtext("RL0307A")),
                    "superficie": flottant(elem.findtext("RL0302A")),
                    "terrain": entier(elem.findtext("RL0402A")),
                    "batiment": entier(elem.findtext("RL0403A")),
                    "immeuble": entier(elem.findtext("RL0404A")),
                    "anterieur": entier(elem.findtext("RL0405A")),
                }
                for voie in elem.findall("RL0101/RL0101x"):
                    adresse = adresse_de(voie)
                    if not adresse:
                        continue
                    cle = cle_adresse(adresse)
                    deja = entrees.get(cle)
                    if deja is None or fiche["logements"] > deja["logements"]:
                        entrees[cle] = {"adresse": adresse, **fiche}
            elem.clear()
    return {
        "id": identifiant,
        "nom": nom,
        "code": code,
        "exercice": exercice,
        "licence": "CC BY 4.0",
        "source": "Ministère des Affaires municipales et de l'Habitation, rôle d'évaluation foncière, données ouvertes",
        "filtre": "Unités dont le nombre de logements (RL0311A) est d'au moins 2.",
        "entrees": sorted(entrees.values(), key=lambda e: e["adresse"]),
    }


def main():
    parseur = argparse.ArgumentParser()
    parseur.add_argument("source")
    parseur.add_argument("sortie")
    parseur.add_argument("--id", required=True)
    parseur.add_argument("--nom", required=True)
    args = parseur.parse_args()
    index = indexer(args.source, args.id, args.nom)
    with open(args.sortie, "w", encoding="utf-8") as fichier:
        json.dump(index, fichier, ensure_ascii=False, separators=(",", ":"))
    print(f"{args.nom}: {len(index['entrees'])} adresses, exercice {index['exercice']}, code {index['code']}")


if __name__ == "__main__":
    main()
