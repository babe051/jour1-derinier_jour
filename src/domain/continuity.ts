/**
 * Continuité du travail : « le système ferme les comptes, jamais la continuité du travail ».
 *
 * Logique de domaine PURE (aucune dépendance Firebase ni React) : le serveur, le worker, les tests et l'interface
 * consomment les mêmes règles, déterministes et explicables (aucune IA).
 *
 * Responsabilités réelles identifiées dans les données du portail :
 *  - `contribution`       : proposition en cours de son auteur (brouillon, soumise, en examen, modifications demandées) ;
 *  - `team_member`        : personne rattachée à un responsable (`managerUid` de la demande) ;
 *  - `review_assignment`  : demande dont un administrateur est le référent (`assigneeUid`).
 *
 * Invariants : un transfert ne déplace JAMAIS un mot de passe, un jeton ni un droit d'accès ; la clôture d'un compte
 * n'est JAMAIS retardée par une responsabilité non transférée.
 */
import type { RequestStatus } from "./accreditation";
import type { ContributionStatus } from "./contribution";
import { DAY_MS } from "./retention";

export const RESPONSIBILITY_KINDS = ["contribution", "team_member", "review_assignment"] as const;
export type ResponsibilityKind = (typeof RESPONSIBILITY_KINDS)[number];

export function isResponsibilityKind(v: unknown): v is ResponsibilityKind {
  return typeof v === "string" && (RESPONSIBILITY_KINDS as readonly string[]).includes(v);
}

export const RESPONSIBILITY_LABEL: Record<ResponsibilityKind, string> = {
  contribution: "Proposition en cours",
  team_member: "Personne dont vous êtes le responsable",
  review_assignment: "Demande dont vous êtes le référent",
};

/** Qui reçoit la responsabilité, et comment on le désigne (sans jamais exposer d'identifiant technique). */
export const SUCCESSOR_HINT: Record<ResponsibilityKind, string> = {
  contribution: "Un autre Gardien actif, désigné par son numéro d'accréditation.",
  team_member: "Un compte existant, désigné par son adresse e-mail.",
  review_assignment: "Un autre administrateur disponible.",
};

/** Propositions dont l'auteur reste responsable : tout sauf le résultat final (approuvée = publiée, refusée = close). */
export const OPEN_CONTRIBUTION_STATUSES: readonly ContributionStatus[] = ["draft", "changes_requested", "submitted", "under_review"];
export function isOpenContribution(s: ContributionStatus): boolean {
  return OPEN_CONTRIBUTION_STATUSES.includes(s);
}

/** Demandes que l'administrateur référent est en train de traiter. */
export const ACTIVE_REVIEW_STATUSES: readonly RequestStatus[] = ["under_review", "pending_decision", "paused"];
export function isActiveReview(s: RequestStatus): boolean {
  return ACTIVE_REVIEW_STATUSES.includes(s);
}

/** Une personne rattachée à un responsable reste « à suivre » tant que sa demande n'est pas refusée et que son adhésion n'est pas close. */
export function isTeamMemberOpen(requestStatus: RequestStatus, membershipStatus: "active" | "closed" | null): boolean {
  if (requestStatus === "rejected") return false;
  return membershipStatus !== "closed";
}

// ── Inventaire, score de continuité ───────────────────────────────────────────

export interface Responsibility {
  /** `${kind}:${refId}` : clé stable. */
  key: string;
  kind: ResponsibilityKind;
  refId: string;
  /** Libellé lisible par le propriétaire ou par un administrateur. */
  label: string;
  /** Pour la détection d'orphelins : une responsabilité en attente depuis longtemps pèse plus. */
  since?: number;
}

export function responsibilityKey(kind: ResponsibilityKind, refId: string): string {
  return `${kind}:${refId}`;
}

export interface ContinuityScore {
  total: number;
  reassigned: number;
  unresolved: number;
  /** Pourcentage entier 0–100. 100 si rien n'était à transférer. */
  percent: number;
  /** Vrai si aucune responsabilité n'a jamais été identifiée (le 100 % est alors trivial). */
  empty: boolean;
}

/**
 * Score de continuité = responsabilités identifiées qui ont été RÉAFFECTÉES / responsabilités identifiées.
 * « Identifiées » = déjà transférées + encore ouvertes. Une responsabilité transférée puis redevenue ouverte
 * (le successeur part à son tour) est comptée comme ouverte : le score ne ment pas.
 */
export function continuityScore(reassigned: number, unresolved: number): ContinuityScore {
  const r = Math.max(0, Math.floor(reassigned));
  const u = Math.max(0, Math.floor(unresolved));
  const total = r + u;
  return { total, reassigned: r, unresolved: u, percent: total === 0 ? 100 : Math.round((r / total) * 100), empty: total === 0 };
}

export function countByKind(items: readonly Responsibility[]): Record<ResponsibilityKind, number> {
  const out: Record<ResponsibilityKind, number> = { contribution: 0, team_member: 0, review_assignment: 0 };
  for (const i of items) out[i.kind]++;
  return out;
}

// ── Anti-oubli (étapes en retard) et escalade ─────────────────────────────────

export const OVERDUE = {
  /** Demande envoyée, personne ne l'a prise en charge. */
  unassignedReminderMs: 2 * DAY_MS,
  unassignedEscalateMs: 5 * DAY_MS,
  /** Demande en cours d'examen / en attente / en pause « retenue » sans nouvelle décision. */
  assignedReminderMs: 3 * DAY_MS,
  assignedEscalateMs: 7 * DAY_MS,
  /** Question posée au demandeur restée sans réponse. */
  clarificationReminderMs: 5 * DAY_MS,
  /** Proposition soumise, jamais examinée. */
  contributionReminderMs: 5 * DAY_MS,
} as const;

export type OverdueTarget = "curators" | "assignee" | "applicant";
export type OverdueVerdict =
  | { level: "none" }
  | { level: "reminder"; target: OverdueTarget; reason: string; ageMs: number }
  | { level: "escalate"; target: "curators" | "assignee"; reason: string; ageMs: number };

export interface OverdueInput {
  status: RequestStatus;
  assigneeUid?: string;
  updatedAt: number;
  clarification?: { askedAt: number; response?: string; respondedAt?: number };
}

/**
 * Classe une demande : rien à signaler, rappel à l'acteur responsable, ou escalade.
 * `assigneeAvailable` = le référent existe encore comme administrateur et son adhésion n'est pas close.
 */
export function classifyRequest(r: OverdueInput, now: number, assigneeAvailable: boolean): OverdueVerdict {
  const age = (from: number) => Math.max(0, now - from);
  if (r.status === "submitted") {
    const a = age(r.updatedAt);
    if (a >= OVERDUE.unassignedEscalateMs) return { level: "escalate", target: "curators", reason: "Demande envoyée sans prise en charge", ageMs: a };
    if (a >= OVERDUE.unassignedReminderMs) return { level: "reminder", target: "curators", reason: "Demande envoyée en attente de prise en charge", ageMs: a };
    return { level: "none" };
  }
  // Un référent indisponible est traité en premier : c'est le côté « administrateur » qui est orphelin,
  // même si une question est en attente de réponse du demandeur.
  if ((r.status === "under_review" || r.status === "pending_decision" || r.status === "paused") && r.assigneeUid && !assigneeAvailable) {
    return { level: "escalate", target: "assignee", reason: "Le référent n'est plus disponible", ageMs: age(r.updatedAt) };
  }
  if (r.status === "paused" && r.clarification && !r.clarification.response) {
    // La balle est dans le camp du demandeur : on le relance, on n'escalade jamais contre lui.
    const a = age(r.clarification.askedAt);
    if (a >= OVERDUE.clarificationReminderMs) return { level: "reminder", target: "applicant", reason: "Informations demandées, sans réponse", ageMs: a };
    return { level: "none" };
  }
  if (r.status === "under_review" || r.status === "pending_decision" || r.status === "paused") {
    const base = Math.max(r.updatedAt, r.clarification?.respondedAt ?? 0);
    const a = age(base);
    if (a >= OVERDUE.assignedEscalateMs) return { level: "escalate", target: r.assigneeUid ? "assignee" : "curators", reason: "Aucune décision depuis plus de 7 jours", ageMs: a };
    if (a >= OVERDUE.assignedReminderMs) return { level: "reminder", target: r.assigneeUid ? "assignee" : "curators", reason: "Aucune décision depuis plus de 3 jours", ageMs: a };
  }
  return { level: "none" };
}

export function isContributionOverdue(status: ContributionStatus, submittedAt: number | undefined, now: number): boolean {
  return status === "submitted" && typeof submittedAt === "number" && now - submittedAt >= OVERDUE.contributionReminderMs;
}

export interface BackupCandidate {
  uid: string;
  /** Nombre de demandes en cours déjà confiées à cette personne. */
  load: number;
}

/**
 * Suppléant d'escalade : parmi les administrateurs disponibles autres que le référent défaillant, celui qui porte
 * le moins de demandes ; à charge égale, ordre d'identifiant (déterministe). `null` s'il n'y en a aucun.
 */
export function pickBackup(candidates: readonly BackupCandidate[], excludeUid: string | undefined): string | null {
  const pool = candidates.filter((c) => c.uid !== excludeUid);
  if (pool.length === 0) return null;
  return [...pool].sort((a, b) => a.load - b.load || (a.uid < b.uid ? -1 : a.uid > b.uid ? 1 : 0))[0]!.uid;
}

// ── Journal d'audit ───────────────────────────────────────────────────────────

export const AUDIT_TYPES = [
  "request_decision",
  "overdue_reminder",
  "escalation",
  "responsibility_transferred",
  "recovery_queued",
  "recovery_resolved",
  "departure_scheduled",
  "departure_canceled",
  "closure_executed",
  "erasure_completed",
] as const;
export type AuditType = (typeof AUDIT_TYPES)[number];

export const AUDIT_LABEL: Record<AuditType, string> = {
  request_decision: "Décision sur une demande",
  overdue_reminder: "Rappel d'étape en retard",
  escalation: "Escalade",
  responsibility_transferred: "Responsabilité transférée",
  recovery_queued: "Ajoutée à la file de reprise",
  recovery_resolved: "File de reprise : résolue",
  departure_scheduled: "Départ programmé",
  departure_canceled: "Départ annulé",
  closure_executed: "Clôture exécutée",
  erasure_completed: "Effacement terminé",
};

export type AuditActorRole = "curator" | "member" | "manager" | "system";

/**
 * Entrée du journal d'audit. PSEUDONYME par construction : le sujet est désigné par son numéro d'accréditation,
 * jamais par son nom, son adresse ou son identifiant technique ; le détail ne cite aucun titre ni aucune adresse.
 * Seuls les administrateurs peuvent le lire (règles RTDB).
 */
export interface AuditEntry {
  id: string;
  at: number;
  type: AuditType;
  actorRole: AuditActorRole;
  /** Numéro d'accréditation pour un Gardien, identifiant interne pour un administrateur, absent pour le système. */
  actorRef?: string;
  subjectRef?: string;
  requestId?: string;
  detail: string;
}

// ── Messages (texte pur) ──────────────────────────────────────────────────────

export function transferDetail(kind: ResponsibilityKind, fromRef: string, toRef: string, by: AuditActorRole): string {
  const what = kind === "contribution" ? "Une proposition" : kind === "team_member" ? "Un rattachement d'équipe" : "Une demande à instruire";
  return `${what} est passée de ${fromRef} à ${toRef} (${by === "curator" ? "par un administrateur" : "par son titulaire"}). Aucun droit d'accès n'a été transféré.`;
}

/** Garanties affichées dans l'aperçu de départ (Shadow Mode) : ce que le système promet quoi qu'il arrive. */
export const CLOSURE_GUARANTEES: readonly string[] = [
  "La clôture a lieu à l'heure prévue, même si des responsabilités restent à transférer.",
  "Aucun mot de passe, jeton ni droit d'accès n'est transféré : le successeur garde ses propres droits.",
  "Ce qui n'a pas été transféré à temps passe en file de reprise : un administrateur le réaffecte ensuite.",
];
