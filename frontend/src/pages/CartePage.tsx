import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "../api";
import { nombre } from "../format";
import { Bandeau, EnTete, Section } from "../components/Layout";
import {
  BLEU_BANQUE, GAIN, HAUTEUR, JAUNE, LARGEUR, PERTE, cheminSvg, projeter, teinte, texteCom, texteDep, valeurCom, valeurDep,
  type Calque, type Carte, type Contours, type Evolution, type Mesure,
} from "../components/carte";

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

// Carte des points de service financiers : vue 3D par défaut, vue à plat avec chiffres exacts, évolution du réseau
// bancaire et densité pour 100 000 adultes (décisions du 07/12/2026)
export default function CartePage() {
  const [carte, setCarte] = useState<Carte | null>(null);
  const [contours, setContours] = useState<Contours | null>(null);
  const [erreur, setErreur] = useState("");
  const [vue, setVue] = useState<Vue>("3d");
  const [calque, setCalque] = useState<Calque>("tous");
  const [mesure, setMesure] = useState<Mesure>("nombre");
  const [rotation, setRotation] = useState(false);
  const [survol, setSurvol] = useState<string>("");

  useEffect(() => {
    api<Carte>("/api/carte").then(setCarte).catch((e) => setErreur(e.message));
    fetch(`${import.meta.env.BASE_URL}geo/departements.json`).then((r) => r.json()).then(setContours)
      .catch(() => setErreur("Contours des départements introuvables."));
  }, []);

  const nomsDep = useMemo(() => Object.fromEntries((contours?.features ?? []).map((f) => [f.properties.code, f.properties.nom])), [contours]);
  const surIndisponible = useCallback(() => setVue("plat"), []);
  const population = Boolean(carte?.totaux.adultes);
  const m: Mesure = population ? mesure : "nombre";
  const lignes = useMemo(() => [...(carte?.departements ?? [])].sort((a, b) => valeurDep(b, calque, m) - valeurDep(a, calque, m)), [carte, calque, m]);
  const max = Math.max(1, ...(carte?.departements ?? []).map((d) => valeurDep(d, calque, m)));
  const parDep = Object.fromEntries((carte?.departements ?? []).map((d) => [d.code, d]));
  const evo = carte?.evolution ?? null;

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
      <EnTete titre="Carte des points de service" sousTitre="Comptoirs des caisses populaires et présence des banques, par département et par commune" />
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

      <Section titre={vue === "3d" ? "Vue 3D" : vue === "plat" ? "Vue à plat" : "Évolution du réseau bancaire"}
        sousTitre={vue === "3d" ? "Glisser pour tourner, molette pour zoomer, survoler pour le détail."
          : vue === "plat" ? "Survoler un département ou une commune pour le détail."
            : `Présences bancaires disparues ou apparues entre le ${evo?.date_reference} et le ${evo?.date_actuelle}.`}
        action={
          <div className="flex flex-col items-end gap-2">
            <div className="flex flex-wrap justify-end gap-2">
              <Bascule actif={vue === "3d"} onClick={() => setVue("3d")}>Vue 3D</Bascule>
              <Bascule actif={vue === "plat"} onClick={() => setVue("plat")}>Vue à plat</Bascule>
              {evo && <Bascule actif={vue === "evolution"} onClick={() => setVue("evolution")}>Évolution depuis {evo.date_reference?.replace(/^\d+\s+/, "")}</Bascule>}
              {vue === "3d" && <Bascule actif={rotation} onClick={() => setRotation(!rotation)}>Rotation auto</Bascule>}
            </div>
            {vue !== "evolution" && (
              <div className="flex flex-wrap justify-end gap-2">
                <Bascule actif={calque === "tous"} onClick={() => setCalque("tous")}>Tous</Bascule>
                <Bascule actif={calque === "caisse"} onClick={() => setCalque("caisse")}>Caisses</Bascule>
                <Bascule actif={calque === "banque"} onClick={() => setCalque("banque")}>Banques</Bascule>
                {population && (
                  <>
                    <span className="mx-1 hidden w-px bg-bordure sm:block" aria-hidden="true" />
                    <Bascule actif={m === "nombre"} onClick={() => setMesure("nombre")}>Nombre de points</Bascule>
                    <Bascule actif={m === "densite"} onClick={() => setMesure("densite")}>Pour 100 000 adultes</Bascule>
                  </>
                )}
              </div>
            )}
          </div>
        }>
        {!carte || !contours ? <p className="m-0 text-sm text-discret">Chargement de la carte…</p>
          : vue === "evolution" && evo ? <CarteEvolution e={evo} contours={contours} nomsDep={nomsDep} />
            : vue === "3d" ? (
              <Suspense fallback={<p className="m-0 text-sm text-discret">Chargement de la vue 3D…</p>}>
                <Carte3D carte={carte} contours={contours} calque={calque} mesure={m} rotation={rotation} nomsDep={nomsDep} surIndisponible={surIndisponible} />
              </Suspense>
            ) : (
              <div className="flex flex-col gap-3">
                <svg viewBox={`0 0 ${LARGEUR} ${HAUTEUR}`} className="h-auto w-full rounded-xl bg-white" role="img"
                  aria-label="Carte à plat des points de service financiers par département et par commune">
                  {contours.features.map((f) => {
                    const d = parDep[f.properties.code];
                    return (
                      <path key={f.properties.code} d={cheminSvg(f.geometry)} fill={teinte(valeurDep(d, calque, m), max)} stroke="#fff" strokeWidth={1.2}
                        onMouseEnter={() => setSurvol(`${f.properties.nom} : ${texteDep(d)}`)}>
                        <title>{f.properties.nom}</title>
                      </path>
                    );
                  })}
                  {carte.communes.filter((c) => valeurCom(c, calque) > 0).map((c) => {
                    const [x, y] = projeter(c.lon, c.lat);
                    const v = valeurCom(c, calque);
                    const caisse = calque === "caisse" || (calque === "tous" && c.caisse >= c.banque);
                    return (
                      <circle key={c.code} cx={x} cy={y} r={Math.max(3.2, Math.sqrt(v) * 3.1)} fill={caisse ? JAUNE : BLEU_BANQUE} fillOpacity={0.9}
                        stroke={caisse ? "#042c48" : "#fff"} strokeWidth={1}
                        onMouseEnter={() => setSurvol(`${c.nom} (${nomsDep[c.departement]}) : ${texteCom(c)}`)}>
                        <title>{c.nom}</title>
                      </circle>
                    );
                  })}
                </svg>
                <p className="m-0 min-h-[24px] text-sm text-texte" aria-live="polite">{survol || "Survolez un département ou une commune."}</p>
              </div>
            )}
        {vue !== "evolution" && (
          <div className="flex flex-wrap items-center gap-4 text-xs text-discret">
            <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm border border-marine" style={{ background: JAUNE }} />Caisses populaires</span>
            <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm" style={{ background: BLEU_BANQUE }} />Banques</span>
            <span>Couleur{vue === "3d" ? " et relief" : ""} du département : {m === "densite" ? "points pour 100 000 adultes" : "nombre de points"}. Chaque point est placé au centre de sa commune.</span>
          </div>
        )}
        {carte && <NoteDonnees carte={carte} vue={vue} />}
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
            {([["Présences disparues", evo.disparues, PERTE], ["Présences apparues", evo.apparues, GAIN]] as const).map(([t, liste, couleur]) => (
              <Section key={t} titre={`${t} (${liste.length})`}>
                <Tableau entetes={["Banque", "Succursale", "Commune"]} min={360}>
                  {liste.map((p, i) => (
                    <tr key={i} className="border-b border-fond">
                      <td className="px-3 py-2 font-semibold" style={{ color: couleur }}>{p.institution}</td>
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

      {carte && vue !== "evolution" && (
        <Section titre="Par département">
          <Tableau entetes={["Département", "Caisses populaires", "Présences bancaires", "Total", ...(population ? ["Adultes (IHSI)", "Pour 100 000 adultes"] : [])]}>
            {lignes.map((d) => (
              <tr key={d.code} className="border-b border-fond">
                <td className="px-3 py-2.5">{nomsDep[d.code] ?? d.code}</td>
                <td className="px-3 py-2.5">{nombre(d.caisse)}</td>
                <td className="px-3 py-2.5">{nombre(d.banque)}</td>
                <td className="px-3 py-2.5 font-semibold">{nombre(d.caisse + d.banque)}</td>
                {population && <td className="px-3 py-2.5">{nombre(d.adultes)}</td>}
                {population && <td className="px-3 py-2.5 font-semibold">{nombre(d.pour_100000)}</td>}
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
            {population && <li>Population : l'IHSI estime 140 communes (anciennes limites) ; le pays en compte 149 depuis 2021.</li>}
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
