import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { dateHeure } from "../format";
import { Bandeau, Bouton, EnTete, Section } from "../components/Layout";
import StatusBadge from "../components/StatusBadge";

type Demande = {
  id: number; nom: string; email: string; statut: "en attente" | "acceptée" | "refusée"; cree_le: string;
  direction: { code: string; nom: string } | null; direction_autre: string | null;
  traitee_par: string | null; traitee_le: string | null; commentaire: string | null;
};
type Direction = { code: string; nom: string };
type Message = { ton: "succes" | "danger" | "info"; texte: string };

const TON = { "en attente": "attention", "acceptée": "succes", "refusée": "danger" } as const;

// Écran de l'administratrice : accepter ou refuser les demandes d'accès des autres directions
export default function Acces() {
  const [demandes, setDemandes] = useState<Demande[]>([]);
  const [directions, setDirections] = useState<Direction[]>([]);
  const [rattachement, setRattachement] = useState<Record<number, string>>({});
  const [motifs, setMotifs] = useState<Record<number, string>>({});
  const [message, setMessage] = useState<Message | null>(null);
  const [identifiants, setIdentifiants] = useState<{ email: string; mdp: string; direction: string } | null>(null);

  const recharger = useCallback(() => {
    api<Demande[]>("/api/acces/demandes").then(setDemandes).catch((e) => setMessage({ ton: "danger", texte: e.message }));
  }, []);
  useEffect(() => {
    recharger();
    api<Direction[]>("/api/public/directions").then(setDirections).catch(() => setDirections([]));
  }, [recharger]);

  const accepter = async (d: Demande) => {
    setMessage(null);
    const code = rattachement[d.id] || d.direction?.code;
    if (!code) return setMessage({ ton: "danger", texte: `Choisissez la direction de rattachement de ${d.nom}.` });
    try {
      const r = await api<{ identifiant: string; mot_de_passe_provisoire: string; direction: Direction }>(
        `/api/acces/demandes/${d.id}/accepter`, { method: "POST", body: JSON.stringify({ direction_code: code }) });
      setIdentifiants({ email: r.identifiant, mdp: r.mot_de_passe_provisoire, direction: r.direction.nom });
      recharger();
    } catch (e) {
      setMessage({ ton: "danger", texte: e instanceof Error ? e.message : "Action impossible." });
    }
  };

  const refuser = async (d: Demande) => {
    setMessage(null);
    const motif = (motifs[d.id] ?? "").trim();
    if (motif.length < 3) return setMessage({ ton: "danger", texte: "Écrivez le motif du refus." });
    try {
      await api(`/api/acces/demandes/${d.id}/refuser`, { method: "POST", body: JSON.stringify({ commentaire: motif }) });
      setMessage({ ton: "info", texte: `Demande de ${d.nom} refusée.` });
      recharger();
    } catch (e) {
      setMessage({ ton: "danger", texte: e instanceof Error ? e.message : "Action impossible." });
    }
  };

  const enAttente = demandes.filter((d) => d.statut === "en attente");
  const traitees = demandes.filter((d) => d.statut !== "en attente");

  return (
    <>
      <EnTete titre="Demandes d'accès" sousTitre="Agents des autres directions de la BRH qui veulent déposer des données" />
      {message && <Bandeau ton={message.ton}>{message.texte}</Bandeau>}
      {identifiants && (
        <Bandeau ton="succes">
          <div className="flex flex-col gap-1">
            <strong>Compte créé pour {identifiants.email} ({identifiants.direction}).</strong>
            <span>Mot de passe provisoire, affiché une seule fois : <code className="rounded bg-white px-1.5 py-0.5 text-[15px]">{identifiants.mdp}</code></span>
            <span>Transmettez-le à la personne par email. Il n'est pas conservé en clair.</span>
          </div>
        </Bandeau>
      )}

      <Section titre="En attente" sousTitre={`${enAttente.length} demande(s)`}>
        {enAttente.length === 0 && <p className="m-0 text-sm text-discret">Aucune demande en attente.</p>}
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {enAttente.map((d) => (
            <li key={d.id} className="flex flex-col gap-3 rounded-lg border border-bordure p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-col gap-0.5">
                  <span className="font-semibold text-marine">{d.nom}</span>
                  <span className="text-sm text-discret">{d.email} · reçue le {dateHeure(d.cree_le)}</span>
                  <span className="text-sm">
                    {d.direction ? d.direction.nom : <>Autre direction : <strong>{d.direction_autre}</strong></>}
                  </span>
                </div>
                <StatusBadge texte={d.statut} ton={TON[d.statut]} />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-sm font-semibold text-discret">
                  Direction de rattachement
                  <select className="champ font-normal" value={rattachement[d.id] ?? d.direction?.code ?? ""}
                    onChange={(e) => setRattachement({ ...rattachement, [d.id]: e.target.value })}>
                    <option value="">Choisir</option>
                    {directions.map((x) => <option key={x.code} value={x.code}>{x.nom}</option>)}
                  </select>
                </label>
                <label className="flex flex-col gap-1.5 text-sm font-semibold text-discret">
                  Motif (en cas de refus)
                  <input className="champ font-normal" value={motifs[d.id] ?? ""}
                    onChange={(e) => setMotifs({ ...motifs, [d.id]: e.target.value })} />
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                <Bouton onClick={() => accepter(d)}>Accepter et créer le compte</Bouton>
                <Bouton variante="danger" onClick={() => refuser(d)}>Refuser</Bouton>
              </div>
            </li>
          ))}
        </ul>
      </Section>

      {traitees.length > 0 && (
        <Section titre="Historique">
          <ul className="m-0 flex list-none flex-col gap-2 p-0 text-sm">
            {traitees.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-bordure pb-2">
                <span>{d.nom} · {d.email} · {d.direction?.nom ?? d.direction_autre}</span>
                <span className="flex items-center gap-2 text-discret">
                  {d.traitee_par} · {d.traitee_le ? dateHeure(d.traitee_le) : ""}
                  <StatusBadge texte={d.statut} ton={TON[d.statut]} />
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}
