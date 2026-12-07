import { useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { DEMO } from "../api";
import { useAuth } from "../auth";
import { IconeCadenas, IconeMail } from "../components/Icones";

// En-tête commun aux pages publiques (connexion, demande d'accès) : une seule colonne centrée
export function PagePublique({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col items-center bg-fond px-4 py-10 sm:py-14">
      <main className="flex w-full max-w-[400px] flex-col items-center text-center">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 flex-none items-center justify-center rounded-[10px] bg-jaune text-sm font-bold text-marine">BRH</div>
          <span className="text-left text-sm leading-snug text-discret">Banque de la République d'Haïti</span>
        </div>
        <h1 className="m-0 mt-7 text-[38px] font-bold leading-none tracking-wide text-marine">PDIF</h1>
        <p className="m-0 mt-2 text-base font-semibold text-marine">Plateforme de Données de l'Inclusion Financière</p>
        <div className="my-3.5 h-1 w-11 rounded-sm bg-jaune" aria-hidden="true" />
        <p className="m-0 text-sm leading-relaxed text-discret">Les KPI de la SNIF et du PNEF, leurs sources et leur contrôle qualité.</p>
        <div className="mt-7 w-full rounded-xl border border-bordure bg-white p-5 text-left sm:p-6">{children}</div>
        <p className="m-0 mt-5 text-xs text-discret">Usage interne · Données agrégées uniquement</p>
      </main>
    </div>
  );
}

// Champ avec icône à gauche (email, mot de passe)
export function ChampIcone({ libelle, icone, ...props }:
  { libelle: string; icone: ReactNode } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-semibold text-discret">
      {libelle}
      <span className="relative flex items-center">
        <span className="pointer-events-none absolute left-3 text-discret">{icone}</span>
        <input {...props} className="champ w-full pl-10 font-normal" />
      </span>
    </label>
  );
}

export default function Login() {
  const { utilisateur, connecter } = useAuth();
  const naviguer = useNavigate();
  const [email, setEmail] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);

  if (utilisateur) return <Navigate to={utilisateur.espace === "uif" ? "/" : "/depot"} replace />;

  const soumettre = async (e: FormEvent) => {
    e.preventDefault();
    setErreur("");
    if (!DEMO && (!email.trim() || !motDePasse)) {
      setErreur("Saisissez votre adresse email de la BRH et votre mot de passe.");
      return;
    }
    setEnvoi(true);
    try {
      const u = await connecter(email, motDePasse);
      naviguer(u.espace === "uif" ? "/" : "/depot", { replace: true });
    } catch (err) {
      setErreur(err instanceof Error ? err.message : "Connexion impossible.");
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <PagePublique>
      <form onSubmit={soumettre} className="flex flex-col gap-4" noValidate>
        <div className="flex flex-col gap-1">
          <h2 className="m-0 text-xl font-semibold text-marine">Connexion</h2>
          <p className="m-0 text-[13px] leading-snug text-discret">Utilisez votre adresse email de la BRH.</p>
        </div>
        {DEMO && (
          <p className="m-0 rounded-lg border border-[#e8dc4a] bg-[#fdfbe0] px-3 py-2 text-[13px] leading-snug text-[#5c5200]">
            Démonstration : cliquez sur « Se connecter » pour entrer comme visiteur, sans adresse ni mot de passe.
          </p>
        )}
        <ChampIcone libelle="Adresse email BRH" icone={<IconeMail />} type="email" autoComplete="username"
          placeholder="prenom.nom@brh.ht" value={email} onChange={(e) => setEmail(e.target.value)} />
        <ChampIcone libelle="Mot de passe" icone={<IconeCadenas />} type="password" autoComplete="current-password"
          value={motDePasse} onChange={(e) => setMotDePasse(e.target.value)} />
        {erreur && <p role="alert" className="m-0 rounded-lg bg-[#fde7e2] px-3 py-2 text-sm text-[#7d1d0b]">{erreur}</p>}
        <button type="submit" disabled={envoi}
          className="min-h-[44px] rounded-lg bg-marine px-4 text-[15px] font-semibold text-white hover:bg-marine-fonce disabled:opacity-50">
          {envoi ? "Connexion…" : "Se connecter"}
        </button>
        <p className="m-0 text-center text-xs text-discret">Mot de passe oublié : contacter l'administratrice de l'UIF.</p>
        <div className="border-t border-bordure pt-4 text-center text-sm text-discret">
          Vous êtes d'une autre direction de la BRH ?<br />
          <Link to="/demande-acces"
            className="mt-1 inline-flex min-h-[44px] items-center font-semibold text-marine underline decoration-jaune decoration-[3px] underline-offset-4">
            Demander un accès
          </Link>
        </div>
      </form>
    </PagePublique>
  );
}
