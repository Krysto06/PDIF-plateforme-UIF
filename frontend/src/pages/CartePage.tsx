import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { nombre } from "../format";
import { Bandeau, EnTete, Section } from "../components/Layout";
import {
  BLEU_BANQUE, HAUTEUR, JAUNE, LARGEUR, cheminSvg, projeter, teinte, valeurCom, valeurDep, type Calque, type Carte, type Contours,
} from "../components/carte";

const Carte3D = lazy(() => import("../components/Carte3D"));

// Carte des points de service financiers : vue 3D par défaut, vue à plat avec chiffres exacts (décision du 07/12/2026)
export default function CartePage() {
  const [carte, setCarte] = useState<Carte | null>(null);
  const [contours, setContours] = useState<Contours | null>(null);
  const [erreur, setErreur] = useState("");
  const [vue, setVue] = useState<"3d" | "plat">("3d");
  const [calque, setCalque] = useState<Calque>("tous");
  const [rotation, setRotation] = useState(false);
  const [survol, setSurvol] = useState<string>("");

  useEffect(() => {
    api<Carte>("/api/carte").then(setCarte).catch((e) => setErreur(e.message));
    fetch(`${import.meta.env.BASE_URL}geo/departements.json`).then((r) => r.json()).then(setContours)
      .catch(() => setErreur("Contours des départements introuvables."));
  }, []);

  const nomsDep = useMemo(() => Object.fromEntries((contours?.features ?? []).map((f) => [f.properties.code, f.properties.nom])), [contours]);
  const surIndisponible = useCallback(() => setVue("plat"), []);
  const lignes = useMemo(() => [...(carte?.departements ?? [])].sort((a, b) => valeurDep(b, calque) - valeurDep(a, calque)), [carte, calque]);
  const max = Math.max(1, ...(carte?.departements ?? []).map((d) => valeurDep(d, calque)));
  const parDep = Object.fromEntries((carte?.departements ?? []).map((d) => [d.code, d]));

  const Bascule = ({ actif, children, onClick }: { actif: boolean; children: string; onClick: () => void }) => (
    <button type="button" aria-pressed={actif} onClick={onClick}
      className={`min-h-[44px] rounded-lg px-4 text-sm font-semibold ${actif ? "bg-marine text-white" : "border border-champ bg-white text-marine hover:border-marine"}`}>
      {children}
    </button>
  );

  return (
    <>
      <EnTete titre="Carte des points de service" sousTitre="Comptoirs des caisses populaires et présence des banques, par département et par commune" />
      {erreur && <Bandeau ton="danger">{erreur}</Bandeau>}

      {carte && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            ["Points des caisses populaires", nombre(carte.totaux.caisse)],
            ["Présences bancaires", nombre(carte.totaux.banque)],
            ["Communes avec au moins un point", `${carte.totaux.communes_servies} / ${carte.totaux.communes}`],
            ["Communes sans aucun point", nombre(carte.totaux.communes - carte.totaux.communes_servies)],
          ].map(([l, v]) => (
            <div key={l} className="flex flex-col gap-1 rounded-xl border border-bordure bg-white p-4">
              <span className="text-[13px] text-discret">{l}</span>
              <span className="text-[26px] font-semibold text-marine">{v}</span>
            </div>
          ))}
        </div>
      )}

      <Section titre={vue === "3d" ? "Vue 3D" : "Vue à plat"}
        sousTitre={vue === "3d" ? "Glisser pour tourner, molette pour zoomer, survoler pour le détail." : "Survoler un département ou une commune pour le détail."}
        action={
          <div className="flex flex-wrap gap-2">
            <Bascule actif={calque === "tous"} onClick={() => setCalque("tous")}>Tous</Bascule>
            <Bascule actif={calque === "caisse"} onClick={() => setCalque("caisse")}>Caisses</Bascule>
            <Bascule actif={calque === "banque"} onClick={() => setCalque("banque")}>Banques</Bascule>
            <span className="mx-1 hidden w-px bg-bordure sm:block" aria-hidden="true" />
            <Bascule actif={vue === "3d"} onClick={() => setVue("3d")}>Vue 3D</Bascule>
            <Bascule actif={vue === "plat"} onClick={() => setVue("plat")}>Vue à plat</Bascule>
            {vue === "3d" && <Bascule actif={rotation} onClick={() => setRotation(!rotation)}>Rotation auto</Bascule>}
          </div>
        }>
        {!carte || !contours ? <p className="m-0 text-sm text-discret">Chargement de la carte…</p> : vue === "3d" ? (
          <Suspense fallback={<p className="m-0 text-sm text-discret">Chargement de la vue 3D…</p>}>
            <Carte3D carte={carte} contours={contours} calque={calque} rotation={rotation} nomsDep={nomsDep} surIndisponible={surIndisponible} />
          </Suspense>
        ) : (
          <div className="flex flex-col gap-3">
            <svg viewBox={`0 0 ${LARGEUR} ${HAUTEUR}`} className="h-auto w-full rounded-xl bg-white" role="img"
              aria-label="Carte à plat des points de service financiers par département et par commune">
              {contours.features.map((f) => {
                const d = parDep[f.properties.code];
                return (
                  <path key={f.properties.code} d={cheminSvg(f.geometry)} fill={teinte(valeurDep(d, calque), max)} stroke="#fff" strokeWidth={1.2}
                    onMouseEnter={() => setSurvol(`${f.properties.nom} : ${(d?.caisse ?? 0) + (d?.banque ?? 0)} points — ${d?.caisse ?? 0} de caisses, ${d?.banque ?? 0} bancaires`)}>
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
                    stroke={caisse ? "#061a66" : "#fff"} strokeWidth={1}
                    onMouseEnter={() => setSurvol(`${c.nom} (${nomsDep[c.departement]}) : ${c.caisse} point(s) de caisses, ${c.banque} présence(s) bancaire(s)`)}>
                    <title>{c.nom}</title>
                  </circle>
                );
              })}
            </svg>
            <p className="m-0 min-h-[24px] text-sm text-texte" aria-live="polite">{survol || "Survolez un département ou une commune."}</p>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-4 text-xs text-discret">
          <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm border border-marine" style={{ background: JAUNE }} />Caisses populaires</span>
          <span className="flex items-center gap-1.5"><span className="inline-block h-3 w-3 rounded-sm" style={{ background: BLEU_BANQUE }} />Banques</span>
          <span>Couleur{vue === "3d" ? " et relief" : ""} du département : nombre de points. Chaque point est placé au centre de sa commune.</span>
        </div>
      </Section>

      {carte && (
        <Section titre="Par département">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] border-collapse text-sm">
              <thead><tr className="text-left text-xs uppercase tracking-wide text-discret">
                {["Département", "Caisses populaires", "Présences bancaires", "Total"].map((t) => <th key={t} className="border-b border-bordure px-3 py-2.5 font-semibold">{t}</th>)}
              </tr></thead>
              <tbody>{lignes.map((d) => (
                <tr key={d.code} className="border-b border-fond">
                  <td className="px-3 py-2.5">{nomsDep[d.code] ?? d.code}</td>
                  <td className="px-3 py-2.5">{nombre(d.caisse)}</td>
                  <td className="px-3 py-2.5">{nombre(d.banque)}</td>
                  <td className="px-3 py-2.5 font-semibold">{nombre(d.caisse + d.banque)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </Section>
      )}

      {carte && (
        <Section titre="Sources et limites">
          <ul className="m-0 flex flex-col gap-1.5 pl-5 text-sm">
            {Object.entries(carte.sources).map(([t, s]) => <li key={t}><strong>{t === "caisse" ? "Caisses populaires" : "Banques"}</strong> : {s}.</li>)}
            <li>Une « présence bancaire » est une banque qui a des dépôts dans une succursale nommée du rapport statistique : c'est une approximation du réseau d'agences, pas un recensement.</li>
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
