import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { api, telecharger } from "../api";
import { useAuth } from "../auth";
import { nombre } from "../format";
import { Bandeau, Bouton, EnTete, Section } from "../components/Layout";
import StatusBadge from "../components/StatusBadge";
import Saisies from "./Saisies";

type Code = { code: string; libelle: string };
type Parametres = { types: Code[]; publics: Code[]; departements: { code: string; nom: string }[] };
type Activite = {
  id: number; type_activite: string; type_libelle: string; type_autre: string | null; titre: string;
  date_debut: string; date_fin: string; departement: { code: string; nom: string }; commune: string | null;
  public_vise: string; public_libelle: string; public_autre: string | null; partenaires: string | null;
  nb_sessions: number; participants_f: number; participants_h: number; participants_total: number;
  supports_distribues: number; commentaire: string | null; rapport_nom: string | null;
  statut: "brouillon" | "à valider" | "validée" | "renvoyée"; auteur: string; motif_renvoi: string | null;
};
type Resume = { annee: number; nb_activites: number; nb_sessions: number; personnes_touchees: number;
  part_femmes_pct: number | null; supports_distribues: number; a_valider: number };
type Message = { ton: "succes" | "danger" | "info"; texte: string };

const AUTRE = "autre";
const TONS = { "brouillon": "neutre", "à valider": "attention", "validée": "succes", "renvoyée": "danger" } as const;
const VIDE = {
  type_activite: "session_ef", type_autre: "", titre: "", date_debut: "", date_fin: "", departement: "", commune: "",
  public_vise: "eleves", public_autre: "", partenaires: "", nb_sessions: "1", participants_f: "0", participants_h: "0",
  supports_distribues: "0", commentaire: "",
};
type Fiche = typeof VIDE;

function Champ({ libelle, children, aide }: { libelle: string; children: ReactNode; aide?: string }) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-semibold text-discret">
      {libelle}{children}
      {aide && <span className="text-xs font-normal">{aide}</span>}
    </label>
  );
}

function dateCourte(iso: string) {
  return new Date(`${iso}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}

// Rubrique « Activités de l'UIF » : deux onglets, les activités et la saisie manuelle de données
export default function Activites() {
  const [onglet, setOnglet] = useState<"activites" | "saisies">("activites");
  return (
    <>
      <EnTete titre="Activités de l'UIF" sousTitre="Résultats des activités (EF-01, EF-02, EF-04) et données saisies à la main, validés par l'administratrice." />
      <div role="tablist" aria-label="Activités de l'UIF" className="flex flex-wrap gap-2">
        {([["activites", "Activités"], ["saisies", "Saisie de données"]] as const).map(([code, libelle]) => (
          <button key={code} type="button" role="tab" aria-selected={onglet === code} onClick={() => setOnglet(code)}
            className={`min-h-[44px] rounded-lg px-4 text-sm font-semibold ${onglet === code ? "bg-marine text-white" : "border border-champ bg-white text-marine hover:border-marine"}`}>
            {libelle}
          </button>
        ))}
      </div>
      {onglet === "activites" ? <ListeActivites /> : <Saisies />}
    </>
  );
}

function ListeActivites() {
  const { utilisateur } = useAuth();
  const admin = utilisateur?.role === "admin_uif";
  const [p, setP] = useState<Parametres | null>(null);
  const [activites, setActivites] = useState<Activite[]>([]);
  const [resume, setResume] = useState<Resume | null>(null);
  const [fiche, setFiche] = useState<Fiche>(VIDE);
  const [enCorrection, setEnCorrection] = useState<number | null>(null);
  const [rapport, setRapport] = useState<File | null>(null);
  const [sansNom, setSansNom] = useState(false);
  const [motifs, setMotifs] = useState<Record<number, string>>({});
  const [message, setMessage] = useState<Message | null>(null);
  const [envoi, setEnvoi] = useState(false);

  const recharger = useCallback(() => {
    api<Activite[]>("/api/activites").then(setActivites).catch((e) => setMessage({ ton: "danger", texte: e.message }));
    api<Resume>("/api/activites/resume").then(setResume).catch(() => setResume(null));
  }, []);
  useEffect(() => {
    api<Parametres>("/api/activites/parametres").then((r) => {
      setP(r);
      setFiche((f) => ({ ...f, departement: f.departement || r.departements[0]?.code || "" }));
    }).catch((e) => setMessage({ ton: "danger", texte: e.message }));
    recharger();
  }, [recharger]);

  const changer = (champ: keyof Fiche) => (e: { target: { value: string } }) => setFiche({ ...fiche, [champ]: e.target.value });
  const entier = (v: string) => Math.max(0, Math.round(Number(v) || 0));
  const total = entier(fiche.participants_f) + entier(fiche.participants_h);

  const verifier = (): string | null => {
    if (fiche.type_activite === AUTRE && fiche.type_autre.trim().length < 3) return "Précisez le type d'activité.";
    if (fiche.titre.trim().length < 3) return "Donnez un titre à l'activité.";
    if (!fiche.date_debut || !fiche.date_fin) return "Indiquez les dates de début et de fin.";
    if (fiche.date_fin < fiche.date_debut) return "La date de fin est avant la date de début.";
    if (fiche.public_vise === AUTRE && fiche.public_autre.trim().length < 3) return "Précisez le public visé.";
    if (rapport && !sansNom) return "Cochez la case certifiant que le rapport ne contient aucun nom de participant.";
    return null;
  };

  const soumettre = async (envoyer: boolean, e?: FormEvent) => {
    e?.preventDefault();
    setMessage(null);
    const probleme = verifier();
    if (probleme) return setMessage({ ton: "danger", texte: probleme });
    const corps = new FormData();
    Object.entries(fiche).forEach(([k, v]) => corps.append(k, v));
    corps.append("envoyer", String(envoyer));
    corps.append("rapport_sans_nom", String(sansNom));
    if (rapport) corps.append("rapport", rapport);
    setEnvoi(true);
    try {
      await api(enCorrection ? `/api/activites/${enCorrection}` : "/api/activites", { method: "POST", body: corps });
      setMessage({ ton: "succes", texte: envoyer ? "Activité envoyée pour validation." : "Brouillon enregistré." });
      setFiche({ ...VIDE, departement: p?.departements[0]?.code ?? "" });
      setRapport(null);
      setSansNom(false);
      setEnCorrection(null);
      recharger();
    } catch (err) {
      setMessage({ ton: "danger", texte: err instanceof Error ? err.message : "Envoi impossible." });
    } finally {
      setEnvoi(false);
    }
  };

  const corriger = (a: Activite) => {
    setEnCorrection(a.id);
    setFiche({
      type_activite: a.type_activite, type_autre: a.type_autre ?? "", titre: a.titre, date_debut: a.date_debut,
      date_fin: a.date_fin, departement: a.departement.code, commune: a.commune ?? "", public_vise: a.public_vise,
      public_autre: a.public_autre ?? "", partenaires: a.partenaires ?? "", nb_sessions: String(a.nb_sessions),
      participants_f: String(a.participants_f), participants_h: String(a.participants_h),
      supports_distribues: String(a.supports_distribues), commentaire: a.commentaire ?? "",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const decider = async (a: Activite, action: "valider" | "renvoyer") => {
    setMessage(null);
    const motif = (motifs[a.id] ?? "").trim();
    if (action === "renvoyer" && motif.length < 3) return setMessage({ ton: "danger", texte: "Écrivez le motif du renvoi." });
    try {
      await api(`/api/activites/${a.id}/${action}`, action === "valider" ? { method: "POST" }
        : { method: "POST", body: JSON.stringify({ motif }) });
      setMessage({ ton: action === "valider" ? "succes" : "info", texte: action === "valider"
        ? `« ${a.titre} » validée : EF-01, EF-02 et EF-04 sont mis à jour.` : `« ${a.titre} » renvoyée à son auteur.` });
      recharger();
    } catch (err) {
      setMessage({ ton: "danger", texte: err instanceof Error ? err.message : "Action impossible." });
    }
  };

  const aujourdhui = new Date().toISOString().slice(0, 10);

  return (
    <>
      {message && <Bandeau ton={message.ton}>{message.texte}</Bandeau>}

      {resume && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            ["Personnes touchées", nombre(resume.personnes_touchees)],
            ["dont femmes", resume.part_femmes_pct === null ? "—" : `${nombre(resume.part_femmes_pct)} %`],
            ["Sessions réalisées", nombre(resume.nb_sessions)],
            ["Supports distribués", nombre(resume.supports_distribues)],
          ].map(([libelle, valeur]) => (
            <div key={libelle} className="flex flex-col gap-1 rounded-xl border border-bordure bg-white p-4">
              <span className="text-[13px] text-discret">{libelle}, {resume.annee} (activités validées)</span>
              <span className="text-[26px] font-semibold text-marine">{valeur}</span>
            </div>
          ))}
        </div>
      )}

      <Section titre={enCorrection ? "Corriger l'activité" : "Nouvelle activité"}
        sousTitre="Chiffres agrégés uniquement : jamais de nom de participant.">
        <form onSubmit={(e) => soumettre(true, e)} className="flex flex-col gap-4" noValidate>
          <div className="grid gap-4 md:grid-cols-2">
            <Champ libelle="Type d'activité">
              <select className="champ font-normal" value={fiche.type_activite} onChange={changer("type_activite")}>
                {p?.types.map((t) => <option key={t.code} value={t.code}>{t.libelle}</option>)}
              </select>
            </Champ>
            {fiche.type_activite === AUTRE && (
              <Champ libelle="Précisez le type d'activité">
                <input className="champ font-normal" value={fiche.type_autre} onChange={changer("type_autre")} />
              </Champ>
            )}
            <Champ libelle="Titre">
              <input className="champ font-normal" value={fiche.titre} onChange={changer("titre")} placeholder="Session PNEF, lycée de Jacmel" />
            </Champ>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Champ libelle="Date de début">
              <input type="date" className="champ font-normal" max={aujourdhui} value={fiche.date_debut} onChange={changer("date_debut")} />
            </Champ>
            <Champ libelle="Date de fin">
              <input type="date" className="champ font-normal" min={fiche.date_debut || undefined} value={fiche.date_fin} onChange={changer("date_fin")} />
            </Champ>
            <Champ libelle="Département">
              <select className="champ font-normal" value={fiche.departement} onChange={changer("departement")}>
                {p?.departements.map((d) => <option key={d.code} value={d.code}>{d.nom}</option>)}
              </select>
            </Champ>
            <Champ libelle="Commune">
              <input className="champ font-normal" value={fiche.commune} onChange={changer("commune")} />
            </Champ>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <Champ libelle="Public visé">
              <select className="champ font-normal" value={fiche.public_vise} onChange={changer("public_vise")}>
                {p?.publics.map((t) => <option key={t.code} value={t.code}>{t.libelle}</option>)}
              </select>
            </Champ>
            {fiche.public_vise === AUTRE && (
              <Champ libelle="Précisez le public visé">
                <input className="champ font-normal" value={fiche.public_autre} onChange={changer("public_autre")} />
              </Champ>
            )}
            <Champ libelle="Partenaire(s)">
              <input className="champ font-normal" value={fiche.partenaires} onChange={changer("partenaires")} />
            </Champ>
          </div>

          <fieldset className="m-0 flex flex-col gap-4 rounded-xl border border-bordure bg-fond p-4">
            <legend className="px-1 text-sm font-semibold text-marine">Résultats</legend>
            <div className="grid gap-4 sm:grid-cols-3">
              <Champ libelle="Femmes touchées">
                <input type="number" min={0} step={1} className="champ font-normal" value={fiche.participants_f} onChange={changer("participants_f")} />
              </Champ>
              <Champ libelle="Hommes touchés">
                <input type="number" min={0} step={1} className="champ font-normal" value={fiche.participants_h} onChange={changer("participants_h")} />
              </Champ>
              <Champ libelle="Total (EF-02)">
                <output className="champ flex items-center bg-white font-semibold text-marine">{nombre(total)}</output>
              </Champ>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Champ libelle="Nombre de sessions (EF-04)">
                <input type="number" min={0} step={1} className="champ font-normal" value={fiche.nb_sessions} onChange={changer("nb_sessions")} />
              </Champ>
              <Champ libelle="Supports PNEF distribués (EF-01)">
                <input type="number" min={0} step={1} className="champ font-normal" value={fiche.supports_distribues} onChange={changer("supports_distribues")} />
              </Champ>
            </div>
          </fieldset>

          <Champ libelle="Commentaire">
            <textarea rows={3} className="champ font-normal" value={fiche.commentaire} onChange={changer("commentaire")}
              placeholder="Déroulement, difficultés, suites prévues" />
          </Champ>

          <div className="flex flex-col gap-3 rounded-xl border border-[#e8dc4a] bg-[#fdfbe0] p-4">
            <Champ libelle="Rapport d'activité (PDF, 10 Mo au plus, facultatif)">
              <input type="file" accept="application/pdf,.pdf" className="text-sm font-normal text-texte"
                onChange={(e) => setRapport(e.target.files?.[0] ?? null)} />
            </Champ>
            <label className="flex items-start gap-2.5 text-sm text-[#5c5200]">
              <input type="checkbox" className="mt-0.5 h-5 w-5 flex-none accent-marine" checked={sansNom} onChange={(e) => setSansNom(e.target.checked)} />
              Je certifie que le rapport ne contient aucun nom de participant (pas de liste de présence nominative).
            </label>
          </div>

          <div className="flex flex-wrap gap-2">
            <Bouton type="submit" disabled={envoi}>{envoi ? "Envoi…" : "Envoyer pour validation"}</Bouton>
            <Bouton variante="secondaire" disabled={envoi} onClick={() => soumettre(false)}>Enregistrer le brouillon</Bouton>
            {enCorrection && <Bouton variante="secondaire" onClick={() => { setEnCorrection(null); setFiche({ ...VIDE, departement: p?.departements[0]?.code ?? "" }); }}>Annuler la correction</Bouton>}
          </div>
        </form>
      </Section>

      <Section titre="Activités enregistrées" sousTitre={resume?.a_valider ? `${resume.a_valider} activité(s) à valider` : undefined}>
        {activites.length === 0 && <p className="m-0 text-sm text-discret">Aucune activité pour le moment.</p>}
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {activites.map((a) => (
            <li key={a.id} className="flex flex-col gap-2 rounded-lg border border-bordure p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-col gap-0.5">
                  <span className="font-semibold text-marine">{a.titre}</span>
                  <span className="text-sm text-discret">
                    {a.type_libelle} · {dateCourte(a.date_debut)}{a.date_fin !== a.date_debut ? ` au ${dateCourte(a.date_fin)}` : ""} ·{" "}
                    {a.departement.nom}{a.commune ? `, ${a.commune}` : ""} · {a.public_libelle}
                  </span>
                </div>
                <StatusBadge texte={a.statut} ton={TONS[a.statut]} />
              </div>
              <span className="text-sm">
                <strong>{nombre(a.participants_total)}</strong> personnes ({nombre(a.participants_f)} F, {nombre(a.participants_h)} H) ·{" "}
                {nombre(a.nb_sessions)} session(s) · {nombre(a.supports_distribues)} supports · saisie par {a.auteur}
              </span>
              {a.motif_renvoi && <span className="text-sm text-[#a1260f]">Renvoyée : {a.motif_renvoi}</span>}
              <div className="flex flex-wrap items-end gap-2">
                {a.rapport_nom && (
                  <Bouton variante="secondaire" onClick={() => telecharger(`/api/activites/${a.id}/rapport`, a.rapport_nom ?? "rapport.pdf")
                    .catch((e) => setMessage({ ton: "danger", texte: e.message }))}>Rapport PDF</Bouton>
                )}
                {(a.statut === "brouillon" || a.statut === "renvoyée") && (a.auteur === utilisateur?.identifiant || admin) && (
                  <Bouton variante="secondaire" onClick={() => corriger(a)}>Corriger</Bouton>
                )}
                {admin && a.statut === "à valider" && (
                  <>
                    <Bouton onClick={() => decider(a, "valider")}>Valider</Bouton>
                    <label className="flex flex-col gap-1 text-xs font-semibold text-discret">
                      Motif du renvoi
                      <input className="champ min-w-[220px] font-normal" value={motifs[a.id] ?? ""}
                        onChange={(e) => setMotifs({ ...motifs, [a.id]: e.target.value })} />
                    </label>
                    <Bouton variante="danger" onClick={() => decider(a, "renvoyer")}>Renvoyer</Bouton>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}
