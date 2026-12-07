import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "../api";
import { nombre } from "../format";
import { Bandeau, EnTete, Section } from "../components/Layout";
import {
  BLEU_BANQUE, GAIN, HAUTEUR, JAUNE, LARGEUR, PERTE, cheminSvg, polygones, projeter, teinte, texteCom, valeurCom,
  type Calque, type Carte, type Contours, type Evolution, type Mesure,
} from "../components/carte";
import {
  DEMANDES, OFFRES, PRESTATAIRES_A_OBTENIR, agreger, cleArrondissement, cleUnite, mediane, valeurDemande, valeurOffre, valeurRatio,
  type Demande, type Niveau, type Offre, type Prestataire, type Reseau, type UniteCommune,
} from "../components/offreDemande";

const Carte3D = lazy(() => import("../components/Carte3D"));
type Vue = "3d" | "plat" | "evolution";

function Bascule({ actif, children, onClick }: { actif: boolean; children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={actif} onClick={onClick}
      className={`min-h-[44px] rounded-lg px-4 text-sm font-semibold ${actif ? "bg-marine text-white" : "border border-champ bg-white text-marine hover:border-marine"}`}>
      {children}
    </button>
  );
}

function Tableau({ entetes, children, min = 480 }: { entetes: string[]; children: ReactNode; min?: number }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm" style={{ minWidth: min }}>
        <thead><tr className="text-left text-xs uppercase tracking-wide text-discret">
          {entetes.map((t) => <th key={t} className="border-b border-bordure px-3 py-2.5 font-semibold">{t}</th>)}
        </tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

// Note placée juste sous la carte : de quand datent les données, et ce qu'un point représente
function NoteDonnees({ carte, vue }: { carte: Carte; vue: Vue }) {
  const d = carte.dates ?? {};
  const e = carte.evolution;
  return (
    <div className="flex flex-col gap-1 rounded-lg border-l-4 border-ciel bg-ciel-pale/50 px-3 py-2 text-[13px] leading-snug text-texte">
      {vue === "evolution" && e ? (
        <p className="m-0"><strong>Comparaison :</strong> rapports statistiques de la BRH au {e.date_reference} et au {e.date_actuelle} (feuille « dépôts à vue »).</p>
      ) : (
        <p className="m-0">
          <strong>Données :</strong> banques au {d.banque ?? "—"} (rapport statistique trimestriel de la BRH) · caisses
          populaires : {d.caisse ?? "—"} (liste des caisses agréées, DIGCP)
          {d.population ? <> · population : estimations de l'IHSI pour {d.population}</> : null}.
        </p>
      )}
      <p className="m-0 text-discret">
        Un point bancaire = une banque qui déclare des dépôts dans une succursale. Une agence fermée ou perturbée par
        l'insécurité peut encore y figurer : la carte montre le réseau déclaré, pas forcément les agences ouvertes aujourd'hui.
      </p>
    </div>
  );
}

// Cadre du zoom sur l'aire métropolitaine (longitudes et latitudes approximatives de Carrefour à Tabarre)
const [ZX0, ZY0] = projeter(-72.48, 18.63);
const [ZX1, ZY1] = projeter(-72.16, 18.45);
const ZOOM_L = ZX1 - ZX0, ZOOM_H = ZY1 - ZY0;

function CarteEvolution({ e, contours, nomsDep }: { e: Evolution; contours: Contours; nomsDep: Record<string, string> }) {
  const [survol, setSurvol] = useState("");
  const [zx, zy] = [ZX0, ZY0];
  const metropole = e.communes.filter((c) => {
    const [x, y] = projeter(c.lon, c.lat);
    return x >= ZX0 && x <= ZX1 && y >= ZY0 && y <= ZY1;
  });
  return (
    <div className="flex flex-col gap-3">
      <svg viewBox={`0 0 ${LARGEUR} ${HAUTEUR}`} className="h-auto w-full rounded-xl bg-white" role="img"
        aria-label={`Évolution du réseau bancaire entre le ${e.date_reference} et le ${e.date_actuelle} : ${e.disparues.length} présences disparues, ${e.apparues.length} apparues`}>
        {contours.features.map((f) => (
          <path key={f.properties.code} d={cheminSvg(f.geometry)} fill="var(--color-ciel-pale)" stroke="#fff" strokeWidth={1.2}>
            <title>{f.properties.nom}</title>
          </path>
        ))}
        {e.communes.map((c) => {
          const [x, y] = projeter(c.lon, c.lat);
          const ecart = c.apres - c.avant;
          return (
            <circle key={c.code} cx={x} cy={y} r={5 + Math.abs(ecart) * 2.5} fill={ecart < 0 ? PERTE : GAIN} fillOpacity={0.85}
              stroke="#fff" strokeWidth={1.2}
              onMouseEnter={() => setSurvol(`${c.nom} (${nomsDep[c.departement] ?? c.departement}) : ${c.avant} → ${c.apres} présences bancaires (${ecart > 0 ? "+" : ""}${ecart})`)}>
              <title>{c.nom}</title>
            </circle>
          );
        })}
      </svg>
      <p className="m-0 min-h-[24px] text-sm text-texte" aria-live="polite">{survol || "Survolez une commune pour le détail."}</p>
      {metropole.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="m-0 text-[15px] font-semibold text-marine">Zoom sur l'aire métropolitaine de Port-au-Prince</h3>
          <svg viewBox={`${zx} ${zy} ${ZOOM_L} ${ZOOM_H}`} className="h-auto w-full max-w-[640px] rounded-xl bg-white" role="img"
            aria-label={`Aire métropolitaine : ${metropole.map((c) => `${c.nom} ${c.avant} → ${c.apres}`).join(", ")}`}>
            <rect x={zx} y={zy} width={ZOOM_L} height={ZOOM_H} fill="var(--color-ciel-pale)" />
            {metropole.map((c) => {
              const [x, y] = projeter(c.lon, c.lat);
              const ecart = c.apres - c.avant;
              const r = 0.9 + Math.abs(ecart) * 0.4;
              return (
                <g key={c.code}>
                  <circle cx={x} cy={y} r={r} fill={ecart < 0 ? PERTE : GAIN} fillOpacity={0.85} stroke="#fff" strokeWidth={0.2} />
                  <text x={x + r + 0.6} y={y - 0.2} fontSize={1.35} fontWeight={600} fill="var(--color-marine)">{c.nom}</text>
                  <text x={x + r + 0.6} y={y + 1.5} fontSize={1.2} fill="var(--color-texte)">{c.avant} → {c.apres} ({ecart > 0 ? "+" : ""}{ecart})</text>
                </g>
              );
            })}
          </svg>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-4 text-xs text-discret">
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-full" style={{ background: PERTE }} />Commune qui a perdu des présences</span>
        <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-full" style={{ background: GAIN }} />Commune qui en a gagné</span>
        <span>Taille du rond : nombre de présences perdues ou gagnées.</span>
      </div>
    </div>
  );
}

function Liste({ libelle, valeur, onChange, options, desactive = false }:
  { libelle: string; valeur: string; onChange: (v: string) => void; options: [string, string, boolean?][]; desactive?: boolean }) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-xs font-semibold text-discret">
      {libelle}
      <select className="champ w-full font-normal" value={valeur} disabled={desactive} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, l, off]) => <option key={v} value={v} disabled={off}>{l}</option>)}
      </select>
    </label>
  );
}

function Groupe({ titre, children, className = "" }: { titre: string; children: ReactNode; className?: string }) {
  return (
    <fieldset className={`m-0 flex min-w-0 flex-col gap-2.5 rounded-xl border border-dashed border-champ px-3 pb-3 pt-1 ${className}`}>
      <legend className="px-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-marine">{titre}</legend>
      {children}
    </fieldset>
  );
}

function Compteur({ libelle, valeur, accent = false }: { libelle: string; valeur: string; accent?: boolean }) {
  return (
    <div className={`flex flex-col rounded-lg border px-3 py-2 ${accent ? "border-ciel bg-ciel-pale/60" : "border-bordure bg-white"}`}>
      <span className="text-[11px] font-semibold uppercase tracking-wide text-discret">{libelle}</span>
      <span className="text-xl font-semibold text-marine">{valeur}</span>
    </div>
  );
}

// Trois colonnes de barres alignées : offre, demande, ratio (avec la médiane), comme la cartographie de la BRH
function OffreEtDemande({ lignes, offreLibelle, demandeLibelle, ratioLibelle, med }: {
  lignes: { cle: string; nom: string; offre: number | null; demande: number | null; ratio: number | null }[];
  offreLibelle: string; demandeLibelle: string; ratioLibelle: string; med: number | null;
}) {
  const max = (k: "offre" | "demande" | "ratio") => Math.max(1e-9, ...lignes.map((l) => l[k] ?? 0));
  const [mo, md, mr] = [max("offre"), max("demande"), max("ratio")];
  const Barre = ({ v, m, couleur, ligne }: { v: number | null; m: number; couleur: string; ligne?: number | null }) => (
    <div className="flex items-center gap-2">
      <div className="relative h-3.5 flex-1 rounded-sm bg-fond">
        <div className="h-full rounded-sm" style={{ width: `${v ? Math.max(1.5, (v / m) * 100) : 0}%`, background: couleur }} />
        {ligne != null && <div className="absolute -top-1 bottom-[-4px] w-0.5 bg-jaune" style={{ left: `${(ligne / m) * 100}%` }} aria-hidden="true" />}
      </div>
      <span className="w-[86px] flex-none text-right tabular-nums text-[13px]">{v == null ? "—" : nombre(v)}</span>
    </div>
  );
  return (
    <div className="overflow-x-auto">
      <div className="min-w-[760px]">
        <div className="grid grid-cols-[180px_1fr_1fr_1fr] gap-x-4 border-b border-bordure pb-2 text-xs font-semibold uppercase tracking-wide text-discret">
          <span>Unité</span><span>Offre · {offreLibelle}</span><span>Demande · {demandeLibelle}</span><span>Ratio · {ratioLibelle}</span>
        </div>
        <div className="max-h-[560px] overflow-y-auto">
          {lignes.map((l) => (
            <div key={l.cle} className="grid grid-cols-[180px_1fr_1fr_1fr] items-center gap-x-4 border-b border-fond py-1.5 text-sm">
              <span className="truncate" title={l.nom}>{l.nom}</span>
              <Barre v={l.offre} m={mo} couleur="var(--color-ciel)" />
              <Barre v={l.demande} m={md} couleur="var(--color-marine-clair)" />
              <Barre v={l.ratio} m={mr} couleur="var(--color-marine)" ligne={med} />
            </div>
          ))}
        </div>
        {med != null && (
          <p className="m-0 mt-2 flex items-center gap-2 text-xs text-discret">
            <span className="inline-block h-3 w-0.5 bg-jaune" aria-hidden="true" />Trait jaune : médiane du ratio ({nombre(med)}). À gauche du trait, une unité est moins servie que la moitié des autres.
          </p>
        )}
      </div>
    </div>
  );
}

const NIVEAUX: [Niveau, string][] = [["pays", "Pays"], ["departement", "Département"], ["arrondissement", "Arrondissement"], ["commune", "Commune"]];
type Couleur = "offre" | "demande" | "ratio";

// Carte des points de service financiers. Bandeau de filtres sur le modèle de la cartographie de la BRH (prestataire,
// date, indicateur d'offre et de demande, niveau géographique, compteurs), avec nos données ; vue 3D, vue à plat
// colorée par offre, demande ou ratio, et évolution du réseau bancaire (décisions du 07/12/2026)
export default function CartePage() {
  const [carte, setCarte] = useState<Carte | null>(null);
  const [geo, setGeo] = useState<{ departement: Contours; arrondissement: Contours; commune: Contours } | null>(null);
  const [erreur, setErreur] = useState("");
  const [vue, setVue] = useState<Vue>("3d");
  const [rotation, setRotation] = useState(false);
  const [survol, setSurvol] = useState<string>("");
  const [prestataire, setPrestataire] = useState<Prestataire>("tous");
  const [reseau, setReseau] = useState<Reseau>("actuel");
  const [offre, setOffre] = useState<Offre>("nombre");
  const [demande, setDemande] = useState<Demande>("adultes");
  const [niveau, setNiveau] = useState<Niveau>("departement");
  const [couleur, setCouleur] = useState<Couleur>("offre");
  const [selDep, setSelDep] = useState("");
  const [selArr, setSelArr] = useState("");
  const [selCom, setSelCom] = useState("");

  useEffect(() => {
    api<Carte>("/api/carte").then(setCarte).catch((e) => setErreur(e.message));
    const base = import.meta.env.BASE_URL;
    Promise.all(["departements", "arrondissements", "communes"].map((n) => fetch(`${base}geo/${n}.json`).then((r) => r.json())))
      .then(([departement, arrondissement, commune]) => setGeo({ departement, arrondissement, commune }))
      .catch(() => setErreur("Contours de la carte introuvables."));
  }, []);

  const contours = geo?.departement ?? null;
  const nomsDep = useMemo(() => Object.fromEntries((contours?.features ?? []).map((f) => [f.properties.code, f.properties.nom])), [contours]);
  const surIndisponible = useCallback(() => setVue("plat"), []);
  const unites = useMemo(() => carte?.unites ?? [], [carte]);
  const population = Boolean(carte?.totaux.adultes);
  const evo = carte?.evolution ?? null;

  // Sélection géographique (listes en cascade)
  const arrondissements = useMemo(() => [...new Map(unites.filter((u) => !selDep || u.departement === selDep)
    .map((u) => [cleArrondissement(u), u.arrondissement ?? "?"])).entries()].sort((a, b) => a[1].localeCompare(b[1], "fr")), [unites, selDep]);
  const communesListe = useMemo(() => unites.filter((u) => (!selDep || u.departement === selDep) && (!selArr || cleArrondissement(u) === selArr))
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr")), [unites, selDep, selArr]);
  const dansSelection = useCallback((u: UniteCommune) => (!selDep || u.departement === selDep)
    && (!selArr || cleArrondissement(u) === selArr) && (!selCom || u.code === selCom), [selDep, selArr, selCom]);
  const selection = useMemo(() => unites.filter(dansSelection), [unites, dansSelection]);
  const filtreActif = Boolean(selDep || selArr || selCom);

  const agregats = useMemo(() => agreger(unites, niveau, prestataire, reseau, nomsDep), [unites, niveau, prestataire, reseau, nomsDep]);
  const clesSelection = useMemo(() => new Set(selection.map((u) => cleUnite(u, niveau))), [selection, niveau]);
  const visibles = agregats.filter((a) => clesSelection.has(a.cle));
  const def = DEMANDES.find((d) => d.code === demande)!;
  const lignes = visibles.map((a) => ({ cle: a.cle, nom: a.nom, offre: valeurOffre(a, offre), demande: valeurDemande(a, demande), ratio: valeurRatio(a, demande) }))
    .sort((a, b) => (b.ratio ?? -1) - (a.ratio ?? -1));
  const med = mediane(lignes.map((l) => l.ratio).filter((v): v is number => v != null));
  const valeurCouleur = (cle: string) => {
    const l = lignes.find((x) => x.cle === cle);
    return l ? (couleur === "offre" ? l.offre : couleur === "demande" ? l.demande : l.ratio) : null;
  };
  const maxCouleur = Math.max(1e-9, ...lignes.map((l) => (couleur === "offre" ? l.offre : couleur === "demande" ? l.demande : l.ratio) ?? 0));

  // Données des vues 3D et à plat, d'après les filtres (prestataire, date du réseau bancaire, sélection)
  const pointsDe = (u: UniteCommune) => ({ caisse: prestataire === "banque" ? 0 : u.caisse,
    banque: prestataire === "caisse" ? 0 : reseau === "actuel" ? u.banque : u.banque_ref });
  const calque: Calque = prestataire;
  const mesure: Mesure = offre === "nombre" ? "nombre" : "densite";
  const carteVue: Carte | null = carte && unites.length ? {
    ...carte,
    departements: agreger(selection, "departement", "tous", reseau, nomsDep).map((a) => ({ code: a.cle, caisse: prestataire === "banque" ? 0 : a.caisse,
      banque: prestataire === "caisse" ? 0 : a.banque, adultes: a.adultes || null })),
    communes: selection.map((u) => ({ code: u.code, nom: u.nom, departement: u.departement, lon: u.lon, lat: u.lat, ...pointsDe(u), adultes: u.adultes })),
  } : carte;
  const totalPoints = unites.reduce((s, u) => s + pointsDe(u).caisse + pointsDe(u).banque, 0);
  const totalSelection = selection.reduce((s, u) => s + pointsDe(u).caisse + pointsDe(u).banque, 0);
  const nonPlaces = (carte?.non_places ?? []).filter((p) => prestataire === "tous" || p.type === prestataire).length;
  const geoNiveau = geo ? (niveau === "arrondissement" ? geo.arrondissement : niveau === "commune" ? geo.commune : geo.departement) : null;
  // Zoom de la vue à plat sur la sélection (cadre des communes choisies, avec une marge)
  const cadre = useMemo(() => {
    if (!filtreActif || !geo) return `0 0 ${LARGEUR} ${HAUTEUR}`;
    const codes = new Set(selection.map((u) => u.code));
    const pts = geo.commune.features.filter((f) => codes.has(f.properties.code)).flatMap((f) => polygones(f.geometry).flat());
    if (!pts.length) return `0 0 ${LARGEUR} ${HAUTEUR}`;
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const marge = Math.max(x1 - x0, y1 - y0) * 0.12 + 6;
    const l = Math.max(x1 - x0, ((y1 - y0) * LARGEUR) / HAUTEUR) + 2 * marge, h = (l * HAUTEUR) / LARGEUR;
    return `${(x0 + x1) / 2 - l / 2} ${(y0 + y1) / 2 - h / 2} ${l} ${h}`;
  }, [filtreActif, geo, selection]);
  const zoom = filtreActif ? LARGEUR / Number(cadre.split(" ")[2]) : 1;

  const chiffres: [string, string][] = carte ? [
    ["Points des caisses populaires", nombre(carte.totaux.caisse)],
    ["Présences bancaires", nombre(carte.totaux.banque)],
    ["Communes avec au moins un point", `${carte.totaux.communes_servies} / ${carte.totaux.communes}`],
    ...(population ? [
      ["Points pour 100 000 adultes", nombre(carte.totaux.pour_100000)] as [string, string],
      ["Adultes vivant dans une commune sans aucun point", nombre(carte.totaux.adultes_sans_point)] as [string, string],
    ] : [["Communes sans aucun point", nombre(carte.totaux.communes - carte.totaux.communes_servies)] as [string, string]]),
  ] : [];

  return (
    <>
      <EnTete titre="Carte des points de service" sousTitre="Comptoirs des caisses populaires et présence des banques, rapportés à la population, par département, arrondissement et commune" />
      {erreur && <Bandeau ton="danger">{erreur}</Bandeau>}

      {carte && (
        <div className={`grid grid-cols-2 gap-3 ${population ? "lg:grid-cols-5" : "lg:grid-cols-4"}`}>
          {chiffres.map(([l, v]) => (
            <div key={l} className="flex flex-col gap-1 rounded-xl border border-bordure bg-white p-4">
              <span className="text-[13px] text-discret">{l}</span>
              <span className="text-[26px] font-semibold text-marine">{v}</span>
            </div>
          ))}
        </div>
      )}

      {carte && unites.length > 0 && vue !== "evolution" && (
        <section aria-label="Filtres de la carte" className="grid gap-3 rounded-xl border border-bordure bg-white p-4 lg:grid-cols-[1fr_1.15fr_1.6fr_auto]">
          <Groupe titre="Prestataire et date">
            <Liste libelle="Type de prestataire" valeur={prestataire} onChange={(v) => setPrestataire(v as Prestataire)}
              options={[["tous", "Tous"], ["caisse", "Caisses populaires"], ["banque", "Banques commerciales"],
                ...PRESTATAIRES_A_OBTENIR.map((p): [string, string, boolean] => [p, `${p} — données à obtenir`, true])]} />
            <Liste libelle="Réseau bancaire au" valeur={reseau} onChange={(v) => setReseau(v as Reseau)}
              options={[["actuel", carte.dates?.banque ?? "dernier rapport"], ...(evo ? [["reference", evo.date_reference ?? "référence"] as [string, string]] : [])]} />
          </Groupe>
          <Groupe titre="Indicateurs">
            <Liste libelle="Indicateur d'offre" valeur={offre} onChange={(v) => setOffre(v as Offre)}
              options={OFFRES.map(([c, l]): [string, string, boolean] => [c, l, c !== "nombre" && !population])} />
            <Liste libelle="Indicateur de demande (IHSI 2024)" valeur={demande} onChange={(v) => setDemande(v as Demande)} desactive={!population}
              options={DEMANDES.map((d): [string, string] => [d.code, d.libelle])} />
          </Groupe>
          <Groupe titre="Géographie">
            <div role="radiogroup" aria-label="Niveau géographique" className="flex flex-wrap gap-x-4 gap-y-1">
              {NIVEAUX.map(([c, l]) => (
                <label key={c} className="flex min-h-[32px] items-center gap-1.5 text-sm">
                  <input type="radio" name="niveau" checked={niveau === c} onChange={() => setNiveau(c)} className="h-4 w-4 accent-[var(--color-marine)]" />{l}
                </label>
              ))}
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <Liste libelle="Département sélectionné" valeur={selDep} onChange={(v) => { setSelDep(v); setSelArr(""); setSelCom(""); }}
                options={[["", "Tous"], ...Object.entries(nomsDep).sort((a, b) => a[1].localeCompare(b[1], "fr"))]} />
              <Liste libelle="Arrondissement sélectionné" valeur={selArr} onChange={(v) => { setSelArr(v); setSelCom(""); }}
                options={[["", "Tous"], ...arrondissements]} />
              <Liste libelle="Commune sélectionnée" valeur={selCom} onChange={setSelCom}
                options={[["", "Toutes"], ...communesListe.map((u): [string, string] => [u.code, u.nom])]} />
            </div>
          </Groupe>
          <div className="grid grid-cols-3 gap-2 lg:grid-cols-1">
            <Compteur libelle="Total" valeur={nombre(totalPoints)} />
            <Compteur libelle="Sélectionnés" valeur={nombre(totalSelection)} accent={filtreActif} />
            <Compteur libelle="Non placés" valeur={nombre(nonPlaces)} />
          </div>
        </section>
      )}

      <Section titre={vue === "3d" ? "Vue 3D" : vue === "plat" ? "Vue à plat" : "Évolution du réseau bancaire"}
        sousTitre={vue === "3d" ? "Glisser pour tourner, molette pour zoomer, survoler pour le détail."
          : vue === "plat" ? "Survoler une unité ou une commune pour le détail."
            : `Présences bancaires disparues ou apparues entre le ${evo?.date_reference} et le ${evo?.date_actuelle}.`}
        action={
          <div className="flex flex-wrap justify-end gap-2">
            <Bascule actif={vue === "3d"} onClick={() => setVue("3d")}>Vue 3D</Bascule>
            <Bascule actif={vue === "plat"} onClick={() => setVue("plat")}>Vue à plat</Bascule>
            {evo && <Bascule actif={vue === "evolution"} onClick={() => setVue("evolution")}>Évolution depuis {evo.date_reference?.replace(/^\d+\s+/, "")}</Bascule>}
            {vue === "3d" && <Bascule actif={rotation} onClick={() => setRotation(!rotation)}>Rotation auto</Bascule>}
          </div>
        }>
        {vue === "plat" && unites.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-discret">Couleur des unités :</span>
            <Bascule actif={couleur === "offre"} onClick={() => setCouleur("offre")}>Offre</Bascule>
            <Bascule actif={couleur === "demande"} onClick={() => setCouleur("demande")}>Demande</Bascule>
            <Bascule actif={couleur === "ratio"} onClick={() => setCouleur("ratio")}>Ratio offre / demande</Bascule>
          </div>
        )}
        {!carteVue || !contours || !geoNiveau ? <p className="m-0 text-sm text-discret">Chargement de la carte…</p>
          : vue === "evolution" && evo ? <CarteEvolution e={evo} contours={contours} nomsDep={nomsDep} />
            : vue === "3d" ? (
              <Suspense fallback={<p className="m-0 text-sm text-discret">Chargement de la vue 3D…</p>}>
                <Carte3D carte={carteVue} contours={contours} calque={calque} mesure={mesure} rotation={rotation} nomsDep={nomsDep} surIndisponible={surIndisponible} />
              </Suspense>
            ) : (
              <div className="flex flex-col gap-3">
                <svg viewBox={cadre} className="h-auto w-full rounded-xl bg-white" role="img"
                  aria-label={`Carte à plat : ${couleur === "offre" ? "offre" : couleur === "demande" ? "demande" : "ratio offre / demande"} par ${NIVEAUX.find((n) => n[0] === niveau)?.[1].toLowerCase()}`}>
                  {geoNiveau.features.map((f) => {
                    const cle = niveau === "pays" ? "HTI" : f.properties.code;
                    const l = lignes.find((x) => x.cle === cle);
                    const v = valeurCouleur(cle);
                    return (
                      <path key={f.properties.code} d={cheminSvg(f.geometry)} fill={v == null ? "#e6ebf0" : teinte(v, maxCouleur)}
                        fillOpacity={l ? 1 : 0.25} stroke="#fff" strokeWidth={(niveau === "commune" ? 0.5 : 1) / zoom}
                        onMouseEnter={() => setSurvol(l ? `${l.nom} : offre ${nombre(l.offre)} · demande ${nombre(l.demande)} ${def.unite} · ratio ${nombre(l.ratio)} (${def.ratio})` : f.properties.nom)}>
                        <title>{l?.nom ?? f.properties.nom}</title>
                      </path>
                    );
                  })}
                  {niveau !== "departement" && niveau !== "pays" && contours.features.map((f) => (
                    <path key={`d-${f.properties.code}`} d={cheminSvg(f.geometry)} fill="none" stroke="#fff" strokeWidth={1.6 / zoom} pointerEvents="none" />
                  ))}
                  {carteVue.communes.filter((c) => valeurCom(c, calque) > 0).map((c) => {
                    const [x, y] = projeter(c.lon, c.lat);
                    const v = valeurCom(c, calque);
                    const caisse = calque === "caisse" || (calque === "tous" && c.caisse >= c.banque);
                    return (
                      <circle key={c.code} cx={x} cy={y} r={Math.max(2.6, Math.sqrt(v) * 2.6) / Math.sqrt(zoom)} fill={caisse ? JAUNE : BLEU_BANQUE} fillOpacity={0.9}
                        stroke={caisse ? "#042c48" : "#fff"} strokeWidth={0.8 / zoom}
                        onMouseEnter={() => setSurvol(`${c.nom} (${nomsDep[c.departement]}) : ${texteCom(c)}`)}>
                        <title>{c.nom}</title>
                      </circle>
                    );
                  })}
                </svg>
                <p className="m-0 min-h-[24px] text-sm text-texte" aria-live="polite">{survol || "Survolez une unité ou une commune."}</p>
              </div>
            )}
        {vue !== "evolution" && (
          <div className="flex flex-wrap items-center gap-4 text-xs text-discret">
            <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm border border-marine" style={{ background: JAUNE }} />Caisses populaires</span>
            <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm" style={{ background: BLEU_BANQUE }} />Banques</span>
            <span>
              {vue === "3d" ? `Couleur et relief du département : ${mesure === "densite" ? "points pour 100 000 adultes" : "nombre de points"}.`
                : `Couleur : ${couleur === "offre" ? OFFRES.find((o) => o[0] === offre)?.[1].toLowerCase() : couleur === "demande" ? def.libelle.toLowerCase() : def.ratio} (plus foncé = plus élevé).`}
              {" "}Chaque point est placé au centre de sa commune.
            </span>
          </div>
        )}
        {carte && <NoteDonnees carte={carte} vue={vue} />}
        {reseau === "reference" && vue !== "evolution" && (
          <p className="m-0 text-[13px] text-discret">Réseau bancaire au {evo?.date_reference} ; les caisses populaires restent celles de la liste de {carte?.dates?.caisse} (pas de liste plus ancienne).</p>
        )}
      </Section>

      {carte && vue === "evolution" && evo && (
        <>
          <Section titre="Évolution par département" sousTitre={`Présences bancaires distinctes (une banque dans une succursale) : ${nombre(evo.total_avant)} au ${evo.date_reference}, ${nombre(evo.total_apres)} au ${evo.date_actuelle}.`}>
            <Tableau entetes={["Département", `Au ${evo.date_reference}`, `Au ${evo.date_actuelle}`, "Écart"]}>
              {evo.departements.map((d) => (
                <tr key={d.code} className="border-b border-fond">
                  <td className="px-3 py-2.5">{nomsDep[d.code] ?? d.code}</td>
                  <td className="px-3 py-2.5">{nombre(d.avant)}</td>
                  <td className="px-3 py-2.5">{nombre(d.apres)}</td>
                  <td className="px-3 py-2.5 font-semibold" style={{ color: d.apres < d.avant ? PERTE : d.apres > d.avant ? GAIN : undefined }}>
                    {d.apres - d.avant > 0 ? "+" : ""}{d.apres - d.avant}
                  </td>
                </tr>
              ))}
            </Tableau>
          </Section>
          <div className="grid gap-4 lg:grid-cols-2">
            {([["Présences disparues", evo.disparues, PERTE], ["Présences apparues", evo.apparues, GAIN]] as const).map(([t, liste, c]) => (
              <Section key={t} titre={`${t} (${liste.length})`}>
                <Tableau entetes={["Banque", "Succursale", "Commune"]} min={360}>
                  {liste.map((p, i) => (
                    <tr key={i} className="border-b border-fond">
                      <td className="px-3 py-2 font-semibold" style={{ color: c }}>{p.institution}</td>
                      <td className="px-3 py-2">{p.lieu}</td>
                      <td className="px-3 py-2">{p.commune ?? "non placée"}</td>
                    </tr>
                  ))}
                </Tableau>
              </Section>
            ))}
          </div>
          <Bandeau ton="info">
            À lire avec l'étude de la BRH « Impact de l'insécurité sur le capital humain – Secteur financier » (mai 2024) :
            elle signale 23 succursales bancaires entravées par les violences (juin 2023 – mars 2024), ainsi que la fermeture
            et le transfert de certaines succursales. Comparer les communes en rouge aux zones touchées par l'insécurité.
          </Bandeau>
        </>
      )}

      {carte && vue !== "evolution" && unites.length > 0 && population && (
        <Section titre={`Offre et demande par ${NIVEAUX.find((n) => n[0] === niveau)?.[1].toLowerCase()}`}
          sousTitre={`${lignes.length} unité(s)${filtreActif ? " dans la sélection" : ""}, rangées de la mieux à la moins bien servie selon le ratio.`}>
          <OffreEtDemande lignes={lignes} med={med} offreLibelle={OFFRES.find((o) => o[0] === offre)?.[1].toLowerCase() ?? ""}
            demandeLibelle={`${def.libelle.toLowerCase()} (${def.unite})`} ratioLibelle={def.ratio} />
        </Section>
      )}

      {carte && vue !== "evolution" && !population && (
        <Section titre="Par département">
          <Tableau entetes={["Département", "Caisses populaires", "Présences bancaires", "Total"]}>
            {carte.departements.map((d) => (
              <tr key={d.code} className="border-b border-fond">
                <td className="px-3 py-2.5">{nomsDep[d.code] ?? d.code}</td>
                <td className="px-3 py-2.5">{nombre(d.caisse)}</td>
                <td className="px-3 py-2.5">{nombre(d.banque)}</td>
                <td className="px-3 py-2.5 font-semibold">{nombre(d.caisse + d.banque)}</td>
              </tr>
            ))}
          </Tableau>
        </Section>
      )}

      {carte && vue !== "evolution" && (carte.communes_sans_point?.length ?? 0) > 0 && (
        <Section titre="Communes les plus peuplées sans aucun point de service"
          sousTitre={`Au total, ${nombre(carte.totaux.adultes_sans_point)} adultes vivent dans une commune sans comptoir de caisse populaire ni présence bancaire déclarée.`}>
          <Tableau entetes={["Commune", "Département", "Adultes (18 ans et plus)"]} min={360}>
            {carte.communes_sans_point!.map((c) => (
              <tr key={c.code} className="border-b border-fond">
                <td className="px-3 py-2.5">{c.nom}</td>
                <td className="px-3 py-2.5">{nomsDep[c.departement] ?? c.departement}</td>
                <td className="px-3 py-2.5">{nombre(c.adultes)}</td>
              </tr>
            ))}
          </Tableau>
        </Section>
      )}

      {carte && (
        <Section titre="Sources et limites">
          <ul className="m-0 flex flex-col gap-1.5 pl-5 text-sm">
            {Object.entries(carte.sources).map(([t, s]) => (
              <li key={t}><strong>{t === "caisse" ? "Caisses populaires" : t === "banque" ? "Banques" : "Population"}</strong> : {s}.</li>
            ))}
            <li>Une « présence bancaire » est une banque qui a des dépôts dans une succursale nommée du rapport statistique : c'est une approximation du réseau d'agences, pas un recensement.</li>
            {population && <li>Population, ménages et superficie : l'IHSI estime 140 communes (anciennes limites), rangées en 42 arrondissements ; le pays compte 149 communes depuis 2021.</li>}
            <li>Bandeau de filtres inspiré de la « Cartographie des points de services financiers » de la BRH (Tableau Public, données 2017-2018, USAID et MIX). Les IMF, agents non bancaires, maisons de transfert et distributeurs n'ont pas encore de données à jour ici.</li>
            <li>{carte.attribution}.</li>
          </ul>
          <details className="text-sm">
            <summary className="min-h-[44px] cursor-pointer py-2 font-semibold text-marine">
              {carte.a_verifier.length} rattachement(s) à vérifier et {carte.non_places.length} point(s) non placé(s)
            </summary>
            <div className="flex flex-col gap-3 pt-2">
              {carte.non_places.length > 0 && (
                <div><strong>Non placés (commune inconnue)</strong>
                  <ul className="m-0 mt-1 pl-5">{carte.non_places.map((p, i) => <li key={i}>{p.institution} — {p.lieu}</li>)}</ul></div>
              )}
              <div><strong>Commune à confirmer</strong>
                <ul className="m-0 mt-1 pl-5">{carte.a_verifier.map((p, i) => <li key={i}>{p.institution} — {p.lieu} → {p.commune}</li>)}</ul></div>
            </div>
          </details>
        </Section>
      )}
    </>
  );
}
