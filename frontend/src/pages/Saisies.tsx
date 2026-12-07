import { Fragment, useCallback, useEffect, useState, type FormEvent } from "react";
import { api } from "../api";
import { useAuth } from "../auth";
import { nombre } from "../format";
import { Bandeau, Bouton, Section } from "../components/Layout";
import StatusBadge from "../components/StatusBadge";

type Kpi = { code: string; libelle: string; theme: string; unite: string; source_attendue: string | null };
type Parametres = { indicateurs: Kpi[]; sources: { code: string; libelle: string }[]; departements: { code: string; nom: string }[] };
type Saisie = {
  id: number; indicateur: string; libelle: string; unite: string; annee: number; trimestre: number | null;
  departement: string | null; sexe: string; valeur: number; source: string; reference: string; commentaire: string | null;
  statut: "à valider" | "validée" | "renvoyée"; auteur: string; motif_renvoi: string | null;
};
type Message = { ton: "succes" | "danger" | "info"; texte: string };

const VIDE = { indicateur: "", annee: String(new Date().getFullYear() - 1), trimestre: "", departement: "", sexe: "Total",
  valeur: "", source: "UIF", reference: "", commentaire: "" };
const TONS = { "à valider": "attention", "validée": "succes", "renvoyée": "danger" } as const;

// Onglet « Saisie de données » : valeurs de KPI sans connecteur (fonds de garantie, FinScope, caisses populaires...)
export default function Saisies() {
  const { utilisateur } = useAuth();
  const admin = utilisateur?.role === "admin_uif";
  const [p, setP] = useState<Parametres | null>(null);
  const [saisies, setSaisies] = useState<Saisie[]>([]);
  const [f, setF] = useState(VIDE);
  const [motifs, setMotifs] = useState<Record<number, string>>({});
  const [message, setMessage] = useState<Message | null>(null);
  const [envoi, setEnvoi] = useState(false);

  const recharger = useCallback(() => {
    api<Saisie[]>("/api/saisies").then(setSaisies).catch(() => setSaisies([]));
  }, []);
  useEffect(() => {
    api<Parametres>("/api/saisies/parametres").then(setP).catch((e) => setMessage({ ton: "danger", texte: e.message }));
    recharger();
  }, [recharger]);

  const kpi = p?.indicateurs.find((k) => k.code === f.indicateur);
  const themes = [...new Set((p?.indicateurs ?? []).map((k) => k.theme))];
  const changer = (champ: keyof typeof VIDE) => (e: { target: { value: string } }) => setF({ ...f, [champ]: e.target.value });

  const soumettre = async (e: FormEvent) => {
    e.preventDefault();
    setMessage(null);
    if (!f.indicateur) return setMessage({ ton: "danger", texte: "Choisissez le KPI." });
    if (f.valeur.trim() === "" || Number.isNaN(Number(f.valeur.replace(",", ".")))) return setMessage({ ton: "danger", texte: "Indiquez une valeur numérique." });
    if (f.reference.trim().length < 3) return setMessage({ ton: "danger", texte: "Indiquez la référence du document (titre, page, date)." });
    setEnvoi(true);
    try {
      await api("/api/saisies", { method: "POST", body: JSON.stringify({
        indicateur: f.indicateur, annee: Number(f.annee), trimestre: f.trimestre ? Number(f.trimestre) : null,
        departement: f.departement || null, sexe: f.sexe, valeur: Number(f.valeur.replace(",", ".")),
        source: f.source, reference: f.reference, commentaire: f.commentaire || null }) });
      setMessage({ ton: "succes", texte: "Donnée envoyée pour validation." });
      setF({ ...VIDE, indicateur: f.indicateur, source: f.source });
      recharger();
    } catch (err) {
      setMessage({ ton: "danger", texte: err instanceof Error ? err.message : "Envoi impossible." });
    } finally {
      setEnvoi(false);
    }
  };

  const decider = async (s: Saisie, action: "valider" | "renvoyer") => {
    setMessage(null);
    const motif = (motifs[s.id] ?? "").trim();
    if (action === "renvoyer" && motif.length < 3) return setMessage({ ton: "danger", texte: "Écrivez le motif du renvoi." });
    try {
      await api(`/api/saisies/${s.id}/${action}`, action === "valider" ? { method: "POST" } : { method: "POST", body: JSON.stringify({ motif }) });
      setMessage({ ton: action === "valider" ? "succes" : "info", texte: action === "valider" ? `${s.indicateur} ${s.annee} chargé.` : "Saisie renvoyée à son auteur." });
      recharger();
    } catch (err) {
      setMessage({ ton: "danger", texte: err instanceof Error ? err.message : "Action impossible." });
    }
  };

  return (
    <>
      {message && <Bandeau ton={message.ton}>{message.texte}</Bandeau>}
      <Section titre="Saisir une donnée" sousTitre="Pour les KPI sans connecteur : fonds de garantie, FinScope MPME, caisses populaires, enquêtes. Toujours avec la référence du document.">
        <form onSubmit={soumettre} className="flex flex-col gap-4" noValidate>
          <label className="flex flex-col gap-1.5 text-sm font-semibold text-discret">
            KPI
            <select className="champ font-normal" value={f.indicateur} onChange={changer("indicateur")}>
              <option value="">Choisir le KPI</option>
              {themes.map((t) => (
                <optgroup key={t} label={t}>
                  {p?.indicateurs.filter((k) => k.theme === t).map((k) => <option key={k.code} value={k.code}>{k.code} · {k.libelle}</option>)}
                </optgroup>
              ))}
            </select>
            {kpi && <span className="text-xs font-normal">Unité : {kpi.unite} · source attendue : {kpi.source_attendue}</span>}
          </label>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-discret">Année
              <input type="number" min={1960} step={1} className="champ font-normal" value={f.annee} onChange={changer("annee")} /></label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-discret">Trimestre
              <select className="champ font-normal" value={f.trimestre} onChange={changer("trimestre")}>
                <option value="">Annuel</option>{[1, 2, 3, 4].map((t) => <option key={t} value={t}>T{t}</option>)}
              </select></label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-discret">Département
              <select className="champ font-normal" value={f.departement} onChange={changer("departement")}>
                <option value="">Tout le pays</option>{p?.departements.map((d) => <option key={d.code} value={d.code}>{d.nom}</option>)}
              </select></label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-discret">Sexe
              <select className="champ font-normal" value={f.sexe} onChange={changer("sexe")}>
                <option value="Total">Total</option><option value="F">Femmes</option><option value="H">Hommes</option>
              </select></label>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-discret">Valeur{kpi ? ` (${kpi.unite})` : ""}
              <input inputMode="decimal" className="champ font-normal" value={f.valeur} onChange={changer("valeur")} /></label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-discret">Source
              <select className="champ font-normal" value={f.source} onChange={changer("source")}>
                {p?.sources.map((s) => <option key={s.code} value={s.code}>{s.libelle}</option>)}
              </select></label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-discret">Référence du document
              <input className="champ font-normal" value={f.reference} onChange={changer("reference")} placeholder="Rapport du fonds de garantie 2025, p. 4" /></label>
          </div>
          <label className="flex flex-col gap-1.5 text-sm font-semibold text-discret">Commentaire
            <textarea rows={2} className="champ font-normal" value={f.commentaire} onChange={changer("commentaire")} /></label>
          <div><Bouton type="submit" disabled={envoi}>{envoi ? "Envoi…" : "Envoyer pour validation"}</Bouton></div>
        </form>
      </Section>

      <Section titre="Données saisies">
        {saisies.length === 0 && <p className="m-0 text-sm text-discret">Aucune donnée saisie pour le moment.</p>}
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {saisies.map((s) => (
            <Fragment key={s.id}>
              <li className="flex flex-col gap-2 rounded-lg border border-bordure p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <span className="font-semibold text-marine">{s.indicateur} · {s.libelle}</span>
                  <StatusBadge texte={s.statut} ton={TONS[s.statut]} />
                </div>
                <span className="text-sm">
                  <strong>{nombre(s.valeur, s.unite)}</strong> {s.unite.startsWith("%") ? "" : s.unite} · {s.annee}{s.trimestre ? `-T${s.trimestre}` : ""}
                  {s.departement ? ` · ${s.departement}` : " · tout le pays"}{s.sexe !== "Total" ? ` · ${s.sexe === "F" ? "femmes" : "hommes"}` : ""} · source {s.source}
                </span>
                <span className="text-sm text-discret">Référence : {s.reference} · saisie par {s.auteur}</span>
                {s.motif_renvoi && <span className="text-sm text-[#a1260f]">Renvoyée : {s.motif_renvoi}</span>}
                {admin && s.statut === "à valider" && (
                  <div className="flex flex-wrap items-end gap-2">
                    <Bouton onClick={() => decider(s, "valider")}>Valider</Bouton>
                    <label className="flex flex-col gap-1 text-xs font-semibold text-discret">Motif du renvoi
                      <input className="champ min-w-[220px] font-normal" value={motifs[s.id] ?? ""} onChange={(e) => setMotifs({ ...motifs, [s.id]: e.target.value })} /></label>
                    <Bouton variante="danger" onClick={() => decider(s, "renvoyer")}>Renvoyer</Bouton>
                  </div>
                )}
              </li>
            </Fragment>
          ))}
        </ul>
      </Section>
    </>
  );
}
