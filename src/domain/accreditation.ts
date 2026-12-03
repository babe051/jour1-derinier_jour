/**
 * Machine à états de la demande d'accréditation « Gardien du Futur ».
 * Source de vérité UNIQUE des transitions : le serveur, les tests et l'interface la consomment.
 * Aucune dépendance Firebase / React : logique de domaine pure.
 */

export const REQUEST_STATUSES = [
  "submitted",
  "under_review",
  "pending_decision",
  "paused",
  "approved",
  "rejected",
  "provisioning",
  "provisioning_failed",
  "active",
] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

/** Qui peut déclencher une transition. `system` = serveur / worker uniquement. */
export type Actor = "applicant" | "curator" | "system";

export interface Transition {
  from: RequestStatus;
  to: RequestStatus;
  actors: Actor[];
  /** Un motif (explication de la décision) est obligatoire. */
  reasonRequired?: boolean;
}

export const TRANSITIONS: readonly Transition[] = [
  { from: "submitted", to: "under_review", actors: ["curator"] },
  { from: "under_review", to: "pending_decision", actors: ["curator"] },
  { from: "pending_decision", to: "under_review", actors: ["curator"] },
  { from: "under_review", to: "paused", actors: ["curator"], reasonRequired: true },
  { from: "pending_decision", to: "paused", actors: ["curator"], reasonRequired: true },
  { from: "paused", to: "under_review", actors: ["curator"] },
  { from: "under_review", to: "approved", actors: ["curator"] },
  { from: "pending_decision", to: "approved", actors: ["curator"] },
  { from: "under_review", to: "rejected", actors: ["curator"], reasonRequired: true },
  { from: "pending_decision", to: "rejected", actors: ["curator"], reasonRequired: true },
  { from: "paused", to: "rejected", actors: ["curator"], reasonRequired: true },
  { from: "approved", to: "provisioning", actors: ["system"] },
  { from: "provisioning", to: "active", actors: ["system"] },
  { from: "provisioning", to: "provisioning_failed", actors: ["system"] },
  { from: "provisioning_failed", to: "provisioning", actors: ["system"] },
];

export function findTransition(from: RequestStatus, to: RequestStatus): Transition | undefined {
  return TRANSITIONS.find((t) => t.from === from && t.to === to);
}

export type TransitionCheck = { ok: true; transition: Transition } | { ok: false; error: string };

export function checkTransition(
  from: RequestStatus,
  to: RequestStatus,
  actor: Actor,
  reason?: string,
): TransitionCheck {
  const t = findTransition(from, to);
  if (!t) return { ok: false, error: `Transition interdite : ${from} → ${to}` };
  if (!t.actors.includes(actor)) return { ok: false, error: `Acteur « ${actor} » non autorisé pour ${from} → ${to}` };
  if (t.reasonRequired && !(reason && reason.trim().length >= 3)) {
    return { ok: false, error: "Un motif est obligatoire pour cette décision." };
  }
  return { ok: true, transition: t };
}

export function nextStatuses(from: RequestStatus, actor: Actor): RequestStatus[] {
  return TRANSITIONS.filter((t) => t.from === from && t.actors.includes(actor)).map((t) => t.to);
}

export const TERMINAL_STATUSES: readonly RequestStatus[] = ["rejected", "active"];
/** Une demande « ouverte » bloque le dépôt d'une nouvelle demande (anti-doublon). */
export function isOpenStatus(s: RequestStatus): boolean {
  return s !== "rejected";
}

// ── Présentation : les 4 statuts officiels du défi + refus ─────────────────────

export type PublicStage = "sent" | "in_progress" | "paused" | "validated" | "rejected";

export function publicStage(s: RequestStatus): PublicStage {
  switch (s) {
    case "submitted":
      return "sent";
    case "under_review":
    case "pending_decision":
      return "in_progress";
    case "paused":
      return "paused";
    case "approved":
    case "provisioning":
    case "provisioning_failed":
    case "active":
      return "validated";
    case "rejected":
      return "rejected";
  }
}

export const PUBLIC_STAGE_LABEL: Record<PublicStage, string> = {
  sent: "Envoyée",
  in_progress: "En cours",
  paused: "En pause",
  validated: "Validée",
  rejected: "Refusée",
};

export const STATUS_LABEL: Record<RequestStatus, string> = {
  submitted: "Envoyée",
  under_review: "En cours d'examen",
  pending_decision: "En attente de décision",
  paused: "En pause",
  approved: "Approuvée",
  rejected: "Refusée",
  provisioning: "Activation en cours",
  provisioning_failed: "Activation à relancer",
  active: "Active",
};

/** Responsable actuel, affiché au candidat. */
export function currentResponsible(s: RequestStatus): string {
  switch (s) {
    case "submitted":
      return "Équipe des administrateurs (en attente de prise en charge)";
    case "under_review":
    case "pending_decision":
      return "Administrateur référent";
    case "paused":
      return "Vous (ou l'équipe des administrateurs si aucune information n'est demandée)";
    case "approved":
    case "provisioning":
    case "provisioning_failed":
      return "Système d'activation";
    case "active":
      return "Vous : votre accréditation est active";
    case "rejected":
      return "Aucun : dossier clôturé";
  }
}

export function nextExpectedAction(s: RequestStatus, hasOpenClarification: boolean): string {
  switch (s) {
    case "submitted":
      return "Un administrateur va prendre votre dossier en charge.";
    case "under_review":
      return "L'administrateur examine votre motivation.";
    case "pending_decision":
      return "Votre dossier est examiné ; une décision sera rendue prochainement.";
    case "paused":
      return hasOpenClarification
        ? "Répondez à la demande d'informations ci-dessous pour relancer l'examen."
        : "Le dossier est suspendu ; l'administrateur le reprendra dès que possible.";
    case "approved":
    case "provisioning":
      return "Votre espace Gardien est en cours de création.";
    case "provisioning_failed":
      return "L'activation a rencontré un incident ; elle sera relancée automatiquement.";
    case "active":
      return "Ouvrez votre passeport et commencez le parcours d'accueil.";
    case "rejected":
      return "Vous pouvez déposer une nouvelle demande en tenant compte du motif.";
  }
}

/** Étapes affichées sur la frise (accessible). */
export const TIMELINE_STAGES = [
  { key: "sent", label: "Envoyée", description: "Votre demande est enregistrée." },
  { key: "in_progress", label: "En cours", description: "Un administrateur examine votre dossier." },
  { key: "validated", label: "Validée", description: "Votre espace Gardien est activé." },
] as const;

export type StageState = "completed" | "current" | "upcoming" | "paused" | "rejected";

export interface TimelineStep {
  key: "sent" | "in_progress" | "validated";
  label: string;
  description: string;
  state: StageState;
}

export function buildTimeline(s: RequestStatus): TimelineStep[] {
  const stage = publicStage(s);
  const order = { sent: 0, in_progress: 1, paused: 1, validated: 2, rejected: 1 } as const;
  const idx = order[stage];
  const isActive = s === "active";
  return TIMELINE_STAGES.map((st, i) => {
    let state: StageState;
    if (i < idx) state = "completed";
    else if (i === idx) {
      if (stage === "paused") state = "paused";
      else if (stage === "rejected") state = "rejected";
      else if (st.key === "validated" && isActive) state = "completed";
      else state = "current";
    } else state = "upcoming";
    return { ...st, state };
  });
}
