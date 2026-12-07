import { useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { DEMO } from "../api";
import { useAuth } from "../auth";
import { IconeCadenas, IconeMail } from "../components/Icones";

// Double trait bleu ciel + jaune, repris de la couverture de la Revue RDCCF
function Traits({ inverse = false }: { inverse?: boolean }) {
  return (
    <div className="flex w-full gap-2" aria-hidden="true">
      <span className={`h-2 bg-ciel ${inverse ? "flex-[1]" : "flex-[3]"}`} />
      <span className={`h-2 bg-jaune ${inverse ? "flex-[3]" : "flex-[2]"}`} />
    </div>
  );
}

// Page commune aux écrans publics (connexion, demande d'accès), sur une seule colonne,
// dans l'esprit de la couverture de la Revue RDCCF : haut blanc avec le titre, traits bleu ciel et jaune,
// bas bleu marine qui porte le formulaire.
export function PagePublique({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className="overflow-hidden px-5 pb-10 pt-10 sm:pt-14">
        <div className="relative mx-auto flex w-full max-w-[440px] flex-col">
          {/* Loupe décorative bleu pâle, comme sur la couverture */}
          <svg viewBox="0 0 200 200" aria-hidden="true"
            className="pointer-events-none absolute -right-16 -top-2 h-[250px] w-[250px] sm:-right-24 sm:top-0 sm:h-[300px] sm:w-[300px]">
            <circle cx="82" cy="82" r="58" fill="none" stroke="var(--color-ciel-pale)" strokeWidth="16" />
            <line x1="125" y1="125" x2="185" y2="185" stroke="var(--color-ciel-pale)" strokeWidth="22" strokeLinecap="round" />
          </svg>
          <div className="relative flex items-center gap-3">
            <div className="flex h-11 w-11 flex-none items-center justify-center rounded-[10px] bg-marine font-titre text-[17px] font-bold tracking-wide text-white">BRH</div>
            <div className="flex flex-col text-[11px] font-semibold uppercase leading-snug tracking-[0.06em]">
              <span className="text-[#6b6d70]">Banque de la République d'Haïti</span>
              <span className="flex items-center gap-1.5 text-marine"><span className="h-2 w-2 bg-jaune" aria-hidden="true" />Unité d'Inclusion Financière</span>
            </div>
          </div>
          <h1 className="relative m-0 mt-9 font-titre text-[68px] font-bold leading-[0.9] tracking-wide text-marine">PDIF</h1>
          <p className="relative m-0 mt-2 max-w-[300px] font-titre text-[23px] font-bold uppercase leading-tight tracking-wide text-marine">
            Plateforme de Données de l'Inclusion Financière
          </p>
          <p className="relative m-0 mt-3 max-w-[320px] text-sm leading-relaxed text-discret">
            Les KPI de la SNIF et du PNEF, leurs sources et leur contrôle qualité.
          </p>
        </div>
      </header>
      <Traits />
      <main className="flex flex-1 flex-col items-center bg-marine px-4 py-9 sm:py-12">
        <div className="w-full max-w-[440px]">
          <div className="w-full rounded-xl bg-white p-5 text-left shadow-[0_10px_30px_rgba(0,0,0,0.25)] sm:p-6">{children}</div>
          <p className="m-0 mt-6 text-center text-xs text-menu">Usage interne · Données agrégées uniquement</p>
        </div>
      </main>
      <div className="bg-marine pb-5"><Traits inverse /></div>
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
          <h2 className="m-0 font-titre text-[26px] font-bold uppercase tracking-wide text-marine">Connexion</h2>
          <p className="m-0 text-[13px] leading-snug text-discret">Utilisez votre adresse email de la BRH.</p>
        </div>
        {DEMO && (
          <p className="m-0 rounded-lg border border-[#f5d36b] bg-[#fff7dc] px-3 py-2 text-[13px] leading-snug text-[#5c4300]">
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
