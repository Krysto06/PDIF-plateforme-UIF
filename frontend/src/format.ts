// Mise en forme française des nombres et des dates
const nf = (d: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: d, minimumFractionDigits: 0 });

export function nombre(v: number | null | undefined, unite = ""): string {
  if (v === null || v === undefined) return "—";
  const decimales = Math.abs(v) >= 1000 ? 0 : Math.abs(v) >= 100 ? 1 : 2;
  const texte = nf(decimales).format(v);
  return unite.trim().startsWith("%") ? `${texte} %` : unite === "points de %" ? `${texte} pts` : texte;
}

export function dateHeure(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });
}

const JOURS_SEMAINE = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];

// Calendrier automatique (expression « cron » du planificateur) en français simple.
// « 0 3 1 * * » → « Le 1er de chaque mois, à 3 h (heure d'Haïti) ». Les cas inhabituels gardent l'expression brute.
export function calendrierEnClair(cron: string | null | undefined): string {
  if (!cron) return "Manuel : pas de mise à jour automatique";
  const [minute, heure, jour, mois, semaine] = cron.trim().split(/\s+/);
  const entier = (v: string | undefined) => (v !== undefined && /^\d+$/.test(v) ? Number(v) : null);
  const m = entier(minute), h = entier(heure);
  if (m === null || h === null || mois !== "*") return `Expression technique « ${cron} »`;
  const quand = `à ${h} h${m ? String(m).padStart(2, "0") : ""} (heure d'Haïti)`;
  const j = entier(jour), s = entier(semaine);
  if (j !== null && semaine === "*") return `Le ${j === 1 ? "1er" : j} de chaque mois, ${quand}`;
  if (jour === "*" && s !== null && s <= 7) return `Chaque ${JOURS_SEMAINE[s % 7]}, ${quand}`;
  if (jour === "*" && semaine === "*") return `Tous les jours, ${quand}`;
  return `Expression technique « ${cron} »`;
}
