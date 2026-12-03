/**
 * Collections thématiques proposées aux candidats.
 * Identifiants alignés sur les salles du musée national (`src/data/collection.ts` : energie, sante, communication).
 * Source : démonstration autonome ; en mode intégré, remplacer par le CollectionsAdapter.
 */
export interface MuseumCollection {
  slug: string;
  title: string;
  summary: string;
}

export const DEMO_COLLECTIONS: readonly MuseumCollection[] = [
  { slug: "energie", title: "Salle Énergie", summary: "Énergies renouvelables, stockage, sobriété." },
  { slug: "sante", title: "Salle Santé", summary: "Vaccins, soins à distance, accès aux médicaments." },
  { slug: "communication", title: "Salle Communication", summary: "Accessibilité, langues, information pour toutes et tous." },
  { slug: "environnement", title: "Salle Environnement (démo)", summary: "Restauration des écosystèmes, eau, biodiversité." },
  { slug: "societe", title: "Salle Société (démo)", summary: "Éducation, droits, entraide et solidarité." },
] as const;

export function isKnownCollection(slug: string, list: readonly MuseumCollection[] = DEMO_COLLECTIONS): boolean {
  return list.some((c) => c.slug === slug);
}
