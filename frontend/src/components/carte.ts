// Outils communs aux deux vues de la carte (3D et à plat) : projection, données, couleurs.
export type Calque = "tous" | "caisse" | "banque";
export type DepCarte = { code: string; caisse: number; banque: number };
export type ComCarte = { code: string; nom: string; departement: string; lon: number; lat: number; caisse: number; banque: number };
export type Carte = {
  departements: DepCarte[]; communes: ComCarte[];
  totaux: { caisse: number; banque: number; communes_servies: number; communes: number };
  non_places: { type: string; institution: string; lieu: string }[];
  a_verifier: { type: string; institution: string; lieu: string; commune: string }[];
  sources: Record<string, string>; attribution: string;
};
type Geometrie = { type: "Polygon" | "MultiPolygon"; coordinates: number[][][] | number[][][][] };
export type Contours = { features: { properties: { code: string; nom: string }; geometry: Geometrie }[] };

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

export const valeurDep = (d: DepCarte | undefined, c: Calque) => !d ? 0 : c === "tous" ? d.caisse + d.banque : d[c];
export const valeurCom = (d: ComCarte, c: Calque) => (c === "tous" ? d.caisse + d.banque : d[c]);

// Du bleu très clair au bleu marine de la PDIF selon l'intensité (racine carrée pour lisser l'écart avec l'Ouest)
export function teinte(v: number, max: number): string {
  const t = max ? Math.sqrt(v / max) : 0;
  const a = [223, 230, 250], b = [6, 26, 102];
  return `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * t)).join(",")})`;
}

export const JAUNE = "#f2e600";
export const BLEU_BANQUE = "#3d63d6";
