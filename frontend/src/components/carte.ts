// Outils communs aux deux vues de la carte (3D et à plat) : projection, données, couleurs.
import { nombre } from "../format";
import type { UniteCommune } from "./offreDemande";

export type Calque = "tous" | "caisse" | "banque";
// Mesure qui colore les départements : nombre de points, ou points pour 100 000 adultes (population IHSI)
export type Mesure = "nombre" | "densite";
export type DepCarte = { code: string; caisse: number; banque: number; adultes?: number | null; pour_100000?: number | null };
export type ComCarte = {
  code: string; nom: string; departement: string; lon: number; lat: number; caisse: number; banque: number;
  adultes?: number | null; pour_100000?: number | null;
};
export type PresenceEvolution = { institution: string; lieu: string; commune: string | null; departement: string | null };
export type Evolution = {
  date_reference: string | null; date_actuelle: string | null; total_avant: number; total_apres: number;
  departements: { code: string; avant: number; apres: number }[];
  communes: { code: string; nom: string; departement: string; lon: number; lat: number; avant: number; apres: number }[];
  disparues: PresenceEvolution[]; apparues: PresenceEvolution[];
};
export type Carte = {
  departements: DepCarte[]; communes: ComCarte[];
  totaux: {
    caisse: number; banque: number; communes_servies: number; communes: number;
    adultes?: number | null; pour_100000?: number | null; adultes_sans_point?: number | null;
  };
  communes_sans_point?: { code: string; nom: string; departement: string; adultes: number }[];
  non_places: { type: string; institution: string; lieu: string }[];
  a_verifier: { type: string; institution: string; lieu: string; commune: string }[];
  sources: Record<string, string>; dates?: Record<string, string | null>; evolution?: Evolution | null; attribution: string;
  unites?: UniteCommune[];
};
type Geometrie = { type: "Polygon" | "MultiPolygon"; coordinates: number[][][] | number[][][][] };
export type Contours = { features: { properties: { code: string; nom: string; departement?: string; arrondissement?: string }; geometry: Geometrie }[] };

// Projection simple (équirectangulaire) sur un cadre de 640 × 496 couvrant Haïti
export const LARGEUR = 640;
export const HAUTEUR = 496;
const X0 = -74.5, X1 = -71.6, Y0 = 17.98, Y1 = 20.12;
export function projeter(lon: number, lat: number): [number, number] {
  return [((lon - X0) / (X1 - X0)) * LARGEUR, ((Y1 - lat) / (Y1 - Y0)) * HAUTEUR];
}

// Liste des contours extérieurs (en pixels) d'un département
export function polygones(g: Geometrie): [number, number][][] {
  const polys = g.type === "Polygon" ? [g.coordinates as number[][][]] : (g.coordinates as number[][][][]);
  return polys.map((p) => p[0].map(([lon, lat]) => projeter(lon, lat)));
}

export function cheminSvg(g: Geometrie): string {
  return polygones(g).map((p) => "M" + p.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join("L") + "Z").join("");
}

const nbDep = (d: DepCarte | undefined, c: Calque) => !d ? 0 : c === "tous" ? d.caisse + d.banque : d[c];
export const valeurDep = (d: DepCarte | undefined, c: Calque, m: Mesure = "nombre") =>
  m === "nombre" ? nbDep(d, c) : d?.adultes ? (nbDep(d, c) / d.adultes) * 100000 : 0;

// Texte de survol d'une commune (les deux vues)
export function texteCom(c: ComCarte): string {
  const pop = c.adultes ? ` · ${nombre(c.adultes)} adultes, soit ${nombre((c.caisse + c.banque) / c.adultes * 100000)} pour 100 000` : "";
  return `${c.caisse} point(s) de caisses · ${c.banque} présence(s) bancaire(s)${pop}`;
}

// Texte de survol d'un département (les deux vues)
export function texteDep(d: DepCarte | undefined): string {
  const total = (d?.caisse ?? 0) + (d?.banque ?? 0);
  const densite = d?.adultes ? ` · ${nombre(total / d.adultes * 100000)} pour 100 000 adultes` : "";
  return `${total} points : ${d?.caisse ?? 0} de caisses, ${d?.banque ?? 0} bancaires${densite}`;
}
export const valeurCom = (d: ComCarte, c: Calque) => (c === "tous" ? d.caisse + d.banque : d[c]);

// Du bleu pâle au bleu marine de la PDIF selon l'intensité (racine carrée pour lisser l'écart avec l'Ouest)
export function teinte(v: number, max: number): string {
  const t = max ? Math.sqrt(v / max) : 0;
  const a = [222, 240, 250], b = [4, 44, 72];
  return `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * t)).join(",")})`;
}

export const JAUNE = "#ffc60a";
export const BLEU_BANQUE = "#00a7e0";

// Évolution du réseau bancaire : présences perdues (rouge) ou gagnées (vert) par commune
export const PERTE = "#d13b1f";
export const GAIN = "#1f8a4c";
