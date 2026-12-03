export const CONTRIBUTION_STATUSES = [
  "draft",
  "submitted",
  "under_review",
  "changes_requested",
  "approved",
  "rejected",
] as const;
export type ContributionStatus = (typeof CONTRIBUTION_STATUSES)[number];

/** Nature du contenu : un récit imaginé n'est JAMAIS présenté comme un fait. */
export const CONTRIBUTION_KINDS = ["historical", "speculative"] as const;
export type ContributionKind = (typeof CONTRIBUTION_KINDS)[number];

export const KIND_LABEL: Record<ContributionKind, string> = {
  historical: "Histoire documentée",
  speculative: "Scénario imaginé",
};

export const CONTRIBUTION_CATEGORIES = [
  "discovery",
  "science",
  "humanitarian",
  "environment",
  "social",
  "invention",
  "exhibition",
] as const;
export type ContributionCategory = (typeof CONTRIBUTION_CATEGORIES)[number];
export const CATEGORY_LABEL: Record<ContributionCategory, string> = {
  discovery: "Découverte historique",
  science: "Réussite scientifique",
  humanitarian: "Réussite humanitaire",
  environment: "Innovation environnementale",
  social: "Réussite sociale",
  invention: "Invention future imaginée",
  exhibition: "Description d'exposition",
};

export const MUSEUM_YEAR_MIN = 2006;
export const MUSEUM_YEAR_MAX = 2046;

export type ContribActor = "author" | "curator";

interface CTransition {
  from: ContributionStatus;
  to: ContributionStatus;
  actor: ContribActor;
  reasonRequired?: boolean;
}

export const CONTRIBUTION_TRANSITIONS: readonly CTransition[] = [
  { from: "draft", to: "submitted", actor: "author" },
  { from: "changes_requested", to: "submitted", actor: "author" },
  { from: "submitted", to: "under_review", actor: "curator" },
  { from: "under_review", to: "changes_requested", actor: "curator", reasonRequired: true },
  { from: "under_review", to: "approved", actor: "curator" },
  { from: "under_review", to: "rejected", actor: "curator", reasonRequired: true },
];

export function checkContributionTransition(
  from: ContributionStatus,
  to: ContributionStatus,
  actor: ContribActor,
  reason?: string,
): { ok: true } | { ok: false; error: string } {
  const t = CONTRIBUTION_TRANSITIONS.find((x) => x.from === from && x.to === to);
  if (!t) return { ok: false, error: `Transition interdite : ${from} → ${to}` };
  if (t.actor !== actor) return { ok: false, error: `Acteur « ${actor} » non autorisé.` };
  if (t.reasonRequired && !(reason && reason.trim().length >= 3)) return { ok: false, error: "Un motif est obligatoire." };
  return { ok: true };
}

export const CONTRIBUTION_STATUS_LABEL: Record<ContributionStatus, string> = {
  draft: "Brouillon",
  submitted: "Soumise",
  under_review: "En examen",
  changes_requested: "Modifications demandées",
  approved: "Approuvée",
  rejected: "Refusée",
};

/** L'auteur peut modifier tant que la proposition n'est pas entre les mains des administrateurs. */
export function isAuthorEditable(s: ContributionStatus): boolean {
  return s === "draft" || s === "changes_requested";
}
