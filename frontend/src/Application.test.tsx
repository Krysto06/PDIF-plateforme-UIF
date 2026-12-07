import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { FournisseurAuth } from "./auth";
import KpiCard from "./components/KpiCard";
import { Application } from "./main";
import type { Carte } from "./api";
import { calendrierEnClair } from "./format";

function profil(role: "admin_uif" | "point_focal") {
  return {
    identifiant: "x", nom: role === "admin_uif" ? "Krystofia K. Elien" : "Point Focal", role, role_libelle: "Rôle",
    espace: role === "point_focal" ? "direction" : "uif",
    direction: role === "point_focal" ? { id: 1, nom: "Direction fictive" } : null,
  };
}

function simulerApi(role: "admin_uif" | "point_focal" | null) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (entree) => {
    const url = String(entree);
    if (url.endsWith("/api/auth/moi")) return role ? Response.json(profil(role)) : new Response("{}", { status: 401 });
    if (url.includes("/api/tableau-de-bord")) return Response.json({ cartes: [], resume: { kpi_total: 19, kpi_disponibles: 0 } });
    if (url.includes("/api/depots/parametres")) return Response.json({ depots_ouverts: false, directions: [{ id: 1, nom: "Direction fictive" }],
      types_institution: [], institutions: [], types_donnees: [] });
    if (url.includes("/api/referentiels")) return Response.json({ departements: [], pays: [] });
    if (url.includes("/api/activites/parametres")) return Response.json({
      types: [{ code: "session_ef", libelle: "Session d'éducation financière" }, { code: "autre", libelle: "Autre, préciser" }],
      publics: [{ code: "migrants", libelle: "Migrants" }, { code: "deplaces", libelle: "Personnes déplacées" }, { code: "autre", libelle: "Autre, préciser" }],
      departements: [{ code: "HT-SE", nom: "Sud-Est" }] });
    if (url.includes("/api/activites/resume")) return Response.json({ annee: 2026, nb_activites: 0, nb_sessions: 0,
      personnes_touchees: 0, part_femmes_pct: null, supports_distribues: 0, a_valider: 0 });
    if (url.includes("/api/carte")) return Response.json({
      departements: [{ code: "HT-SE", caisse: 14, banque: 4, adultes: 453252, pour_100000: 4 }],
      communes: [{ code: "HT-SE-jacmel", nom: "Jacmel", departement: "HT-SE", lon: -72.53, lat: 18.24, caisse: 5, banque: 4, adultes: 120000, pour_100000: 7.5 }],
      totaux: { caisse: 111, banque: 202, communes_servies: 82, communes: 140, adultes: 7427007, pour_100000: 4.2, adultes_sans_point: 1303346 },
      communes_sans_point: [{ code: "HT-SE-thiotte", nom: "Thiotte", departement: "HT-SE", adultes: 20000 }],
      unites: [
        { code: "HT-SE-jacmel", nom: "Jacmel", departement: "HT-SE", arrondissement: "Jacmel", lon: -72.53, lat: 18.24,
          caisse: 5, banque: 4, banque_ref: 5, population: 200000, adultes: 120000, femmes: 104000, hommes: 96000, rural: 80000, menages: 45000, superficie_km2: 200 },
        { code: "HT-SE-thiotte", nom: "Thiotte", departement: "HT-SE", arrondissement: "Belle-Anse", lon: -71.85, lat: 18.25,
          caisse: 0, banque: 0, banque_ref: 0, population: 30000, adultes: 20000, femmes: 15000, hommes: 15000, rural: 25000, menages: 7000, superficie_km2: 100 },
      ],
      non_places: [], a_verifier: [], sources: { caisse: "BRH — DIGCP" }, attribution: "Contours : geoBoundaries",
      dates: { banque: "30 juin 2026", caisse: "février 2026", population: "2024" },
      evolution: { date_reference: "30 juin 2022", date_actuelle: "30 juin 2026", total_avant: 5, total_apres: 4,
        departements: [{ code: "HT-SE", avant: 5, apres: 4 }],
        communes: [{ code: "HT-SE-jacmel", nom: "Jacmel", departement: "HT-SE", lon: -72.53, lat: 18.24, avant: 5, apres: 4 }],
        disparues: [{ institution: "BNC", lieu: "Jacmel 2", commune: "Jacmel", departement: "HT-SE" }], apparues: [] } });
    if (url.includes("/geo/departements.json")) return Response.json({ features: [{ properties: { code: "HT-SE", nom: "Sud-Est" },
      geometry: { type: "Polygon", coordinates: [[[-72.6, 18.2], [-72.4, 18.2], [-72.4, 18.3], [-72.6, 18.2]]] } }] });
    if (url.includes("/api/public/directions")) return Response.json([{ code: "DMAE", nom: "Direction Monnaie et Analyse Économique" }]);
    return Response.json([]);
  });
}

function afficher(chemin: string) {
  return render(<MemoryRouter initialEntries={[chemin]}><FournisseurAuth><Application /></FournisseurAuth></MemoryRouter>);
}

beforeEach(() => sessionStorage.clear());
afterEach(() => vi.restoreAllMocks());

test("sans connexion, on arrive sur la page de connexion", async () => {
  simulerApi(null);
  afficher("/");
  expect(await screen.findByRole("heading", { name: "Connexion" })).toBeInTheDocument();
  expect(screen.getByLabelText("Mot de passe")).toHaveAttribute("type", "password");
});

test("l'administratrice voit l'espace UIF complet", async () => {
  sessionStorage.setItem("pdif.jeton", "jeton");
  simulerApi("admin_uif");
  afficher("/");
  const nav = await screen.findByRole("navigation", { name: "Navigation principale" });
  for (const lien of ["Tableau de bord", "Sources et connexions", "Contrôle qualité", "Dépôt de données", "Catalogue des données", "Rapports et exports"]) {
    expect(nav).toHaveTextContent(lien);
  }
  expect(await screen.findByRole("heading", { name: "Tableau de bord de l'inclusion financière" })).toBeInTheDocument();
});

test("un point focal ne voit que l'espace dépôt, même s'il tape l'adresse du tableau de bord", async () => {
  sessionStorage.setItem("pdif.jeton", "jeton");
  simulerApi("point_focal");
  afficher("/");
  expect(await screen.findByRole("heading", { name: "Dépôt de données" })).toBeInTheDocument();
  const nav = screen.getByRole("navigation", { name: "Navigation principale" });
  expect(nav).toHaveTextContent("Espace direction");
  expect(nav).not.toHaveTextContent("Tableau de bord");
  await waitFor(() => expect(screen.getByText(/ne sera ouvert qu'une fois la plateforme hébergée/)).toBeInTheDocument());
});

test("une carte KPI affiche valeur, source, année et ancienneté", () => {
  const carte: Carte = {
    code: "ACC-01", libelle: "Agences bancaires pour 100 000 adultes", dimension: "Accès", unite: "pour 100 000 adultes", phase: 1,
    source_attendue: "FMI FAS", valeur: 2.6655, annee: 2020, source: "FMI", source_nom: "FMI — Financial Access Survey (FAS)",
    chargement_id: 1, autres_sources: [{ source: "WB", valeur: 2.6655 }], anciennete: { code: "ancienne", libelle: "Donnée de 2020 (6 ans)" },
  };
  render(<KpiCard carte={carte} />);
  expect(screen.getByText("2,67")).toBeInTheDocument();
  expect(screen.getByText(/FMI — Financial Access Survey \(FAS\) · ACC-01/)).toBeInTheDocument();
  expect(screen.getByText("Donnée de 2020 (6 ans)")).toBeInTheDocument();
  expect(screen.getByText(/Autre source : WB/)).toBeInTheDocument();
});

test("la page d'entrée demande l'email BRH et propose de demander un accès", async () => {
  simulerApi(null);
  afficher("/connexion");
  expect(await screen.findByText("Plateforme de Données de l'Inclusion Financière")).toBeInTheDocument();
  expect(screen.getByLabelText("Adresse email BRH")).toHaveAttribute("placeholder", "prenom.nom@brh.ht");
  expect(screen.getByRole("link", { name: "Demander un accès" })).toHaveAttribute("href", "/demande-acces");
});

test("demande d'accès : la liste des directions propose « Autre » avec une case à remplir", async () => {
  simulerApi(null);
  afficher("/demande-acces");
  const liste = await screen.findByLabelText("Direction");
  await screen.findByRole("option", { name: "Direction Monnaie et Analyse Économique" });
  expect(screen.queryByLabelText("Nom de votre direction")).not.toBeInTheDocument();
  fireEvent.change(liste, { target: { value: "__autre__" } });
  expect(screen.getByLabelText("Nom de votre direction")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Adresse email BRH"), { target: { value: "marie@gmail.com" } });
  fireEvent.change(screen.getByLabelText("Nom et prénom"), { target: { value: "Marie Joseph" } });
  fireEvent.click(screen.getByRole("button", { name: "Envoyer la demande" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("@brh.ht");
});

test("seule l'administratrice voit le menu Demandes d'accès", async () => {
  sessionStorage.setItem("pdif.jeton", "jeton");
  simulerApi("admin_uif");
  afficher("/");
  const nav = await screen.findByRole("navigation", { name: "Navigation principale" });
  expect(nav).toHaveTextContent("Demandes d'accès");
});

test("activités : le total se calcule et « Autre » ouvre une case à remplir", async () => {
  sessionStorage.setItem("pdif.jeton", "jeton");
  simulerApi("admin_uif");
  afficher("/activites");
  expect(await screen.findByRole("heading", { name: "Activités de l'UIF" })).toBeInTheDocument();
  await screen.findByRole("option", { name: "Personnes déplacées" });
  fireEvent.change(screen.getByLabelText("Femmes touchées"), { target: { value: "64" } });
  fireEvent.change(screen.getByLabelText("Hommes touchés"), { target: { value: "58" } });
  expect(screen.getByLabelText("Total (EF-02)")).toHaveTextContent("122");
  fireEvent.change(screen.getByLabelText("Public visé"), { target: { value: "autre" } });
  expect(screen.getByLabelText("Précisez le public visé")).toBeInTheDocument();
});

test("carte : chiffres clés, vue à plat et tableau par département", async () => {
  sessionStorage.setItem("pdif.jeton", "jeton");
  simulerApi("admin_uif");
  afficher("/carte");
  expect(await screen.findByRole("heading", { name: "Carte des points de service" })).toBeInTheDocument();
  expect(await screen.findByText("82 / 140")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Vue à plat" }));
  expect(await screen.findByRole("img", { name: /Carte à plat/ })).toBeInTheDocument();
  expect(screen.getAllByRole("cell", { name: "Sud-Est" }).length).toBeGreaterThan(0);
  // La date des données est écrite juste sous la carte
  expect(screen.getByText(/banques au 30 juin 2026/)).toBeInTheDocument();
  expect(screen.getByText("1 303 346")).toBeInTheDocument();
});

test("carte : bandeau de filtres (prestataire, réseau, offre, demande, géographie) et compteurs", async () => {
  sessionStorage.setItem("pdif.jeton", "jeton");
  simulerApi("admin_uif");
  afficher("/carte");
  const filtres = await screen.findByRole("region", { name: "Filtres de la carte" });
  expect(filtres).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Offre et demande par département" })).toBeInTheDocument();
  const total = () => screen.getByText("Total").nextSibling?.textContent;
  expect(total()).toBe("9"); // Jacmel : 5 caisses + 4 banques
  const prestataire = screen.getByRole("combobox", { name: /Type de prestataire/ });
  expect(screen.getByRole("option", { name: "Agents non bancaires — données à obtenir" })).toBeDisabled();
  fireEvent.change(prestataire, { target: { value: "banque" } });
  expect(total()).toBe("4");
  fireEvent.change(screen.getByRole("combobox", { name: /Réseau bancaire au/ }), { target: { value: "reference" } });
  expect(total()).toBe("5"); // réseau bancaire de juin 2022
  fireEvent.click(screen.getByRole("radio", { name: "Commune" }));
  expect(screen.getByRole("heading", { name: "Offre et demande par commune" })).toBeInTheDocument();
  expect(screen.getByText(/2 unité\(s\)/)).toBeInTheDocument();
});

test("carte : la vue évolution compare le réseau bancaire à juin 2022", async () => {
  sessionStorage.setItem("pdif.jeton", "jeton");
  simulerApi("admin_uif");
  afficher("/carte");
  fireEvent.click(await screen.findByRole("button", { name: "Évolution depuis juin 2022" }));
  expect(await screen.findByRole("img", { name: /Évolution du réseau bancaire/ })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Présences disparues (1)" })).toBeInTheDocument();
  expect(screen.getByRole("cell", { name: "Jacmel 2" })).toBeInTheDocument();
});

test("le calendrier automatique est écrit en français simple", () => {
  expect(calendrierEnClair("0 3 1 * *")).toBe("Le 1er de chaque mois, à 3 h (heure d'Haïti)");
  expect(calendrierEnClair("30 6 15 * *")).toBe("Le 15 de chaque mois, à 6 h30 (heure d'Haïti)");
  expect(calendrierEnClair("0 7 * * 1")).toBe("Chaque lundi, à 7 h (heure d'Haïti)");
  expect(calendrierEnClair(null)).toBe("Manuel : pas de mise à jour automatique");
});
