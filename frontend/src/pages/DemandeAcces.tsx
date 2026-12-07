import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, DEMO } from "../api";
import { IconeMail } from "../components/Icones";
import { ChampIcone, PagePublique } from "./Login";

type Direction = { code: string; nom: string };
const AUTRE = "__autre__";

// Formulaire public : un agent d'une autre direction demande un accès ; l'administratrice de l'UIF valide.
export default function DemandeAcces() {
  const [directions, setDirections] = useState<Direction[]>([]);
  const [nom, setNom] = useState("");
  const [email, setEmail] = useState("");
  const [direction, setDirection] = useState("");
  const [directionAutre, setDirectionAutre] = useState("");
  const [erreur, setErreur] = useState("");
  const [envoyee, setEnvoyee] = useState(false);
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    api<Direction[]>("/api/public/directions").then(setDirections).catch(() => setDirections([]));
  }, []);

  const soumettre = async (e: FormEvent) => {
    e.preventDefault();
    setErreur("");
    if (nom.trim().length < 3) return setErreur("Indiquez votre nom et votre prénom.");
    if (!email.trim().toLowerCase().endsWith("@brh.ht")) return setErreur("Utilisez votre adresse email de la BRH (…@brh.ht).");
    if (!direction) return setErreur("Choisissez votre direction.");
    if (direction === AUTRE && directionAutre.trim().length < 3) return setErreur("Écrivez le nom de votre direction.");
    setEnvoi(true);
    try {
      await api("/api/acces/demandes", {
        method: "POST",
        body: JSON.stringify({
          nom, email,
          direction_code: direction === AUTRE ? null : direction,
          direction_autre: direction === AUTRE ? directionAutre : null,
        }),
      });
      setEnvoyee(true);
    } catch (err) {
      setErreur(err instanceof Error ? err.message : "Envoi impossible.");
    } finally {
      setEnvoi(false);
    }
  };

  if (envoyee) {
    return (
      <PagePublique>
        <div className="flex flex-col gap-3" role="status">
          <h2 className="m-0 font-titre text-[26px] font-bold uppercase tracking-wide text-marine">Demande envoyée</h2>
          <p className="m-0 text-sm leading-relaxed text-discret">
            L'administratrice de l'UIF va examiner votre demande. Si elle l'accepte, vous recevrez vos accès à l'adresse {email.trim().toLowerCase()}.
          </p>
          <Link to="/connexion" className="inline-flex min-h-[44px] items-center font-semibold text-marine underline decoration-jaune decoration-[3px] underline-offset-4">
            Retour à la connexion
          </Link>
        </div>
      </PagePublique>
    );
  }

  return (
    <PagePublique>
      <form onSubmit={soumettre} className="flex flex-col gap-4" noValidate>
        <div className="flex flex-col gap-1">
          <h2 className="m-0 font-titre text-[26px] font-bold uppercase tracking-wide text-marine">Demander un accès</h2>
          <p className="m-0 text-[13px] leading-snug text-discret">Pour déposer les données de votre direction.</p>
        </div>
        {DEMO && (
          <p className="m-0 rounded-lg border border-[#f5d36b] bg-[#fff7dc] px-3 py-2 text-[13px] leading-snug text-[#5c4300]">
            Démonstration : le formulaire s'affiche, mais la demande n'est pas envoyée.
          </p>
        )}
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-discret">
          Nom et prénom
          <input className="champ font-normal" autoComplete="name" value={nom} onChange={(e) => setNom(e.target.value)} />
        </label>
        <ChampIcone libelle="Adresse email BRH" icone={<IconeMail />} type="email" autoComplete="email"
          placeholder="prenom.nom@brh.ht" value={email} onChange={(e) => setEmail(e.target.value)} />
        <label className="flex flex-col gap-1.5 text-sm font-semibold text-discret">
          Direction
          <select className="champ font-normal" value={direction} onChange={(e) => setDirection(e.target.value)}>
            <option value="">Choisir votre direction</option>
            {directions.map((d) => <option key={d.code} value={d.code}>{d.nom}</option>)}
            <option value={AUTRE}>Autre, préciser</option>
          </select>
        </label>
        {direction === AUTRE && (
          <label className="flex flex-col gap-1.5 text-sm font-semibold text-discret">
            Nom de votre direction
            <input className="champ font-normal" value={directionAutre} onChange={(e) => setDirectionAutre(e.target.value)}
              placeholder="Écrivez le nom de votre direction" />
          </label>
        )}
        {erreur && <p role="alert" className="m-0 rounded-lg bg-[#fde7e2] px-3 py-2 text-sm text-[#7d1d0b]">{erreur}</p>}
        <button type="submit" disabled={envoi}
          className="min-h-[44px] rounded-lg bg-marine px-4 text-[15px] font-semibold text-white hover:bg-marine-fonce disabled:opacity-50">
          {envoi ? "Envoi…" : "Envoyer la demande"}
        </button>
        <p className="m-0 text-center text-xs leading-snug text-discret">
          L'administratrice de l'UIF valide la demande. Vous recevez ensuite vos accès par email.
        </p>
        <Link to="/connexion" className="inline-flex min-h-[44px] items-center justify-center text-sm font-semibold text-marine underline decoration-jaune decoration-[3px] underline-offset-4">
          Retour à la connexion
        </Link>
      </form>
    </PagePublique>
  );
}
