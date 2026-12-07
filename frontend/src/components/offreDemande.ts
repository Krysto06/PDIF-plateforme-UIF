// Offre (points de service) et demande (population IHSI) regroupées au niveau choisi, sur le modèle du bandeau de
// la cartographie de la BRH (Tableau Public, données 2017-2018), avec nos données (BRH juin 2026 / juin 2022,
// DIGCP février 2026, IHSI 2024).

export type UniteCommune = {
  code: string; nom: string; departement: string; arrondissement: string | null; lon: number; lat: number;
  caisse: number; banque: number; banque_ref: number;
  population: number | null; adultes: number | null; femmes: number | null; hommes: number | null;
  rural: number | null; menages: number | null; superficie_km2: number | null;
};

export type Niveau = "pays" | "departement" | "arrondissement" | "commune";
export type Prestataire = "tous" | "caisse" | "banque";
export type Reseau = "actuel" | "reference";
export type Offre = "nombre" | "adultes" | "habitants";
export type Demande = "population" | "adultes" | "femmes" | "hommes" | "rural" | "urbain" | "pct_rural" | "menages"
  | "taille_menage" | "superficie" | "densite";

export const OFFRES: [Offre, string][] = [
  ["nombre", "Nombre de points"],
  ["adultes", "Points pour 100 000 adultes"],
  ["habitants", "Points pour 10 000 habitants"],
];

// Demande : libellé, unité courte, et façon de rapporter l'offre à la demande pour le ratio
export const DEMANDES: { code: Demande; libelle: string; unite: string; ratio: string; echelle: number | null }[] = [
  { code: "population", libelle: "Population totale", unite: "habitants", ratio: "points pour 100 000 habitants", echelle: 100000 },
  { code: "adultes", libelle: "Population de 18 ans et plus", unite: "adultes", ratio: "points pour 100 000 adultes", echelle: 100000 },
  { code: "femmes", libelle: "Population (femmes)", unite: "femmes", ratio: "points pour 100 000 femmes", echelle: 100000 },
  { code: "hommes", libelle: "Population (hommes)", unite: "hommes", ratio: "points pour 100 000 hommes", echelle: 100000 },
  { code: "rural", libelle: "Population rurale", unite: "habitants ruraux", ratio: "points pour 100 000 ruraux", echelle: 100000 },
  { code: "urbain", libelle: "Population urbaine", unite: "habitants urbains", ratio: "points pour 100 000 urbains", echelle: 100000 },
  { code: "pct_rural", libelle: "Part rurale de la population", unite: "%", ratio: "points / % rural", echelle: null },
  { code: "menages", libelle: "Nombre de ménages", unite: "ménages", ratio: "points pour 100 000 ménages", echelle: 100000 },
  { code: "taille_menage", libelle: "Taille moyenne des ménages", unite: "personnes", ratio: "points / taille des ménages", echelle: null },
  { code: "superficie", libelle: "Superficie", unite: "km²", ratio: "points pour 100 km²", echelle: 100 },
  { code: "densite", libelle: "Densité de population", unite: "hab./km²", ratio: "points / densité", echelle: null },
];

// Types de prestataires de la cartographie BRH 2017-2018 dont nous n'avons pas encore de données à jour
export const PRESTATAIRES_A_OBTENIR = ["Institutions de microfinance (IMF)", "Agents non bancaires", "Maisons de transfert", "Distributeurs automatiques (ATM)"];

export type Agregat = {
  cle: string; nom: string; departement: string | null;
  points: number; caisse: number; banque: number;
  population: number; adultes: number; femmes: number; hommes: number; rural: number; menages: number; superficie: number;
  communes: number;
};

export const cleArrondissement = (u: { departement: string; arrondissement: string | null }) => `${u.departement}|${u.arrondissement ?? "?"}`;

export function cleUnite(u: UniteCommune, niveau: Niveau): string {
  return niveau === "pays" ? "HTI" : niveau === "departement" ? u.departement : niveau === "arrondissement" ? cleArrondissement(u) : u.code;
}

export function agreger(unites: UniteCommune[], niveau: Niveau, prestataire: Prestataire, reseau: Reseau,
  nomsDep: Record<string, string>): Agregat[] {
  const groupes = new Map<string, Agregat>();
  for (const u of unites) {
    const cle = cleUnite(u, niveau);
    const nom = niveau === "pays" ? "Haïti" : niveau === "departement" ? (nomsDep[u.departement] ?? u.departement)
      : niveau === "arrondissement" ? (u.arrondissement ?? "?") : u.nom;
    const g = groupes.get(cle) ?? { cle, nom, departement: niveau === "pays" ? null : u.departement, points: 0, caisse: 0, banque: 0,
      population: 0, adultes: 0, femmes: 0, hommes: 0, rural: 0, menages: 0, superficie: 0, communes: 0 };
    const banque = reseau === "actuel" ? u.banque : u.banque_ref;
    g.caisse += u.caisse;
    g.banque += banque;
    g.points += (prestataire !== "banque" ? u.caisse : 0) + (prestataire !== "caisse" ? banque : 0);
    g.population += u.population ?? 0; g.adultes += u.adultes ?? 0; g.femmes += u.femmes ?? 0; g.hommes += u.hommes ?? 0;
    g.rural += u.rural ?? 0; g.menages += u.menages ?? 0; g.superficie += u.superficie_km2 ?? 0; g.communes += 1;
    groupes.set(cle, g);
  }
  return [...groupes.values()];
}

export function valeurOffre(a: Agregat, offre: Offre): number | null {
  if (offre === "nombre") return a.points;
  if (offre === "adultes") return a.adultes ? (a.points / a.adultes) * 100000 : null;
  return a.population ? (a.points / a.population) * 10000 : null;
}

export function valeurDemande(a: Agregat, demande: Demande): number | null {
  const v: Record<Demande, number | null> = {
    population: a.population, adultes: a.adultes, femmes: a.femmes, hommes: a.hommes, rural: a.rural,
    urbain: a.population - a.rural, pct_rural: a.population ? (a.rural / a.population) * 100 : null,
    menages: a.menages, taille_menage: a.menages ? a.population / a.menages : null, superficie: a.superficie,
    densite: a.superficie ? a.population / a.superficie : null,
  };
  return a.population ? v[demande] : null;
}

// Ratio offre / demande : points rapportés à la demande (pour 100 000 habitants, pour 100 km²…) ou simple quotient
export function valeurRatio(a: Agregat, demande: Demande): number | null {
  const d = valeurDemande(a, demande);
  if (!d) return null;
  const echelle = DEMANDES.find((x) => x.code === demande)?.echelle;
  return echelle ? (a.points / d) * echelle : a.points / d;
}

export function mediane(valeurs: number[]): number | null {
  const v = [...valeurs].sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}
