/** Parcours d'accueil du Gardien : 7 étapes, indépendant du musée 3D. */
export interface OnboardingStep {
  key: string;
  title: string;
  summary: string;
  body: string[];
  museumLink?: { label: string; path: string };
}

export const ONBOARDING_STEPS: readonly OnboardingStep[] = [
  {
    key: "mission",
    title: "La mission du musée",
    summary: "Préserver les réussites de l'Humanité, de 2006 à 2046.",
    body: [
      "Le musée raconte quarante ans de réussites humaines : découvertes, innovations, gestes de solidarité.",
      "Il est ouvert à toutes et tous, sans compte. Votre rôle de Gardien est d'enrichir ses collections avec des propositions rigoureuses.",
    ],
    museumLink: { label: "Revoir l'accueil du musée", path: "/" },
  },
  {
    key: "collections",
    title: "Les collections et les salles",
    summary: "Énergie, santé, communication… repérez votre salle.",
    body: [
      "Chaque salle thématique rassemble des pièces. Votre accréditation vous rattache à une collection principale, mais vous pouvez proposer dans toutes.",
      "Choisissez la salle où votre proposition serait la plus utile aux visiteurs.",
    ],
    museumLink: { label: "Parcourir le plan du musée", path: "/plan" },
  },
  {
    key: "documenter",
    title: "Documenter une réussite",
    summary: "Un titre clair, une année, une description sourcée.",
    body: [
      "Une bonne proposition tient en quelques phrases : qui, quoi, quand, avec quel effet.",
      "Citez vos sources (article, rapport, communiqué). Les administrateurs vérifient chaque lien avant publication.",
    ],
  },
  {
    key: "fait-ou-fiction",
    title: "Fait historique ou scénario imaginé",
    summary: "Ne jamais présenter l'imaginaire comme un fait.",
    body: [
      "Jusqu'en 2026, le musée présente de l'histoire documentée : une source est obligatoire.",
      "Après 2026, tout récit est un scénario imaginé : il porte toujours la mention « Scénario imaginé » dans le musée.",
    ],
  },
  {
    key: "qualite",
    title: "Qualité et modération",
    summary: "Chaque proposition est relue par un administrateur.",
    body: [
      "Parcours d'une proposition : brouillon, soumise, en examen, puis approuvée, refusée ou « modifications demandées ».",
      "Un refus est toujours motivé. Une approbation ne publie pas automatiquement : l'intégration au musée 3D est décidée par l'équipe.",
    ],
  },
  {
    key: "permissions",
    title: "Vos permissions",
    summary: "Ce que vous pouvez faire, et ce que vous ne pouvez pas.",
    body: [
      "Vous pouvez créer, modifier et soumettre vos propositions, suivre leur état et programmer la fin de votre mission.",
      "Vous ne pouvez pas modérer, publier directement ni accéder aux données d'autres Gardiens. Vos droits sont attribués par le serveur, jamais par votre navigateur.",
    ],
  },
  {
    key: "premiere-contribution",
    title: "Votre première contribution",
    summary: "Créez un brouillon pour terminer l'accueil.",
    body: [
      "Pour valider cette dernière étape, créez un premier brouillon de proposition (vous pourrez le compléter plus tard).",
      "Cette étape se valide automatiquement dès qu'un brouillon existe.",
    ],
  },
] as const;

export const ONBOARDING_KEYS = ONBOARDING_STEPS.map((s) => s.key);

export function onboardingProgress(done: readonly string[]): { count: number; total: number; complete: boolean } {
  const valid = done.filter((k) => ONBOARDING_KEYS.includes(k));
  const unique = new Set(valid);
  return { count: unique.size, total: ONBOARDING_KEYS.length, complete: unique.size === ONBOARDING_KEYS.length };
}
