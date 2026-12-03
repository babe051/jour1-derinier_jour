/**
 * Construction PURE des e-mails du portail (aucune dépendance Firebase / Node) : sujet, corps texte, expéditeur d'affichage.
 * Un e-mail ne contient JAMAIS de mot de passe, de jeton ni de secret : voir `redactSecrets`.
 */
import { PERMISSION_LABEL, type Permission } from "./roles";
import type { NotificationType } from "./notifications";

/** Types de notification qui produisent aussi un e-mail. */
export const MAIL_TYPES: readonly NotificationType[] = [
  "request_submitted",
  "request_received",
  "review_started",
  "request_paused",
  "info_requested",
  "request_approved",
  "request_rejected",
  "activation_summary",
  "departure_scheduled",
  "departure_canceled",
  "departure_reminder",
  "membership_closed",
  "retention_completed",
];

export function isMailType(t: string): boolean {
  return (MAIL_TYPES as readonly string[]).includes(t);
}

export const MAIL_FROM_DISPLAY = "Les Gardiens du Futur <noreply@gardiens-du-futur.invalid>";
export const INBOX_NOTICE = "Boîte de réception intégrée : aucun envoi vers une messagerie externe n'est configuré.";

export type DeliveredVia = "inbox" | "smtp";

export interface MailRecord {
  id: string;
  to: string;
  from: string;
  subject: string;
  textBody: string;
  createdAt: number;
  deliveredVia: DeliveredVia;
  readAt?: number;
}

export interface MailContext {
  type: NotificationType | string;
  title: string;
  body: string;
  /** Chemin relatif du portail (ex. /espace/depart). */
  link: string;
  displayName?: string;
  /** Identifiant d'accréditation (ex. GDF-2026-0001) si le compte est déjà accrédité. */
  accreditationId?: string;
  /** Référence de la demande, avant accréditation. */
  requestId?: string;
  permissions?: readonly string[];
  isMember?: boolean;
  /** Message adressé à un responsable au sujet d'un de ses collaborateurs : jamais personnalisé avec les données du collaborateur. */
  isManagerCopy?: boolean;
  /** URL publique du portail (sans slash final) ; absente = lien relatif. */
  baseUrl?: string;
}

const NEXT_STEPS: Record<string, string> = {
  request_submitted: "Un conservateur examine votre demande. Vous serez prévenu(e) à chaque étape ; aucune action n'est requise pour le moment.",
  request_received: "Un conservateur examine votre demande. Vous serez prévenu(e) à chaque étape ; aucune action n'est requise pour le moment.",
  review_started: "Votre demande est en cours d'examen. Vous pouvez suivre son état depuis le portail.",
  request_paused: "Ouvrez votre demande dans le portail et répondez à la question posée : l'examen reprendra dès votre réponse.",
  info_requested: "Ouvrez votre demande dans le portail et répondez à la question posée : l'examen reprendra dès votre réponse.",
  request_approved: "Votre espace Gardien est en cours d'activation. Connectez-vous au portail avec votre adresse e-mail habituelle.",
  request_rejected: "Vous pouvez consulter le motif de la décision dans le portail. Vous pouvez déposer une nouvelle demande si votre situation évolue.",
  activation_summary: "Connectez-vous au portail, suivez le parcours d'accueil, puis déposez votre première proposition depuis « Mon espace ».",
  departure_scheduled: "Finalisez vos propositions avant la date de clôture. Vous pouvez annuler votre départ tant que la clôture n'a pas eu lieu.",
  departure_canceled: "Votre mission se poursuit normalement : aucune action n'est requise.",
  departure_reminder: "Finalisez vos propositions. Vous pouvez encore annuler le départ depuis la page « Fin de mission ».",
  membership_closed: "Votre accès de Gardien est clôturé. Vous pouvez exporter vos données depuis votre espace tant qu'elles sont conservées.",
  retention_completed: "Vos données personnelles ont été supprimées conformément à la durée de conservation choisie. Aucune action n'est requise.",
};

/** Retire tout ce qui ressemble à un secret (jeton, mot de passe, clé) avant écriture dans un e-mail. */
export function redactSecrets(text: string): string {
  return text
    .replace(/\b(mot de passe|password|passwd|secret|token|jeton|api[_ -]?key)\s*[:=]\s*\S+/gi, "$1 : [masqué]")
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\b/g, "[masqué]")
    .replace(/\bAIza[0-9A-Za-z_-]{20,}\b/g, "[masqué]");
}

export function mailLink(link: string, baseUrl?: string): string {
  const path = link.startsWith("/") ? link : `/${link}`;
  return `${(baseUrl ?? "").replace(/\/+$/, "")}${path}`;
}

const MANAGER_NEXT_STEP = "Consultez votre espace Responsable (lecture seule) pour le détail ; aucune décision n'est attendue de votre part.";

export function buildMail(c: MailContext): { subject: string; textBody: string } {
  const subject = redactSecrets(`[Gardiens du Futur] ${c.title}`);
  if (c.isManagerCopy) {
    const lines = [
      `Bonjour${c.displayName ? ` ${c.displayName}` : ""},`,
      "",
      c.body,
      "",
      "Rôle et accès : Responsable (lecture seule, sans pouvoir de décision)",
      "",
      `Prochaines étapes : ${MANAGER_NEXT_STEP}`,
      `Lien : ${mailLink(c.link, c.baseUrl)}`,
      "",
      "— Les Gardiens du Futur",
      "Ce message ne contient jamais de mot de passe. Ne communiquez jamais votre mot de passe, même à l'équipe du portail.",
    ];
    return { subject, textBody: redactSecrets(lines.join("\n")) };
  }
  const perms = (c.permissions ?? []).map((p) => PERMISSION_LABEL[p as Permission] ?? p);
  const role = c.isMember
    ? `Gardien du Futur (contributeur)${perms.length ? ` — accès : ${perms.join(" ; ")}` : ""}`
    : "Candidat à l'accréditation Gardien du Futur — accès : suivi de votre demande et notifications";
  const ref = c.accreditationId
    ? `Identifiant d'accréditation : ${c.accreditationId}`
    : c.requestId
      ? `Référence de la demande : ${c.requestId} (l'identifiant d'accréditation vous sera communiqué à l'activation)`
      : "Identifiant d'accréditation : non encore attribué";
  const lines = [
    `Bonjour${c.displayName ? ` ${c.displayName}` : ""},`,
    "",
    c.body,
    "",
    ref,
    `Rôle et accès : ${role}`,
    "",
    `Prochaines étapes : ${NEXT_STEPS[c.type] ?? "Consultez le portail pour la suite."}`,
    `Lien : ${mailLink(c.link, c.baseUrl)}`,
    "",
    "— Les Gardiens du Futur",
    "Ce message ne contient jamais de mot de passe. Ne communiquez jamais votre mot de passe, même à l'équipe du portail.",
  ];
  return { subject, textBody: redactSecrets(lines.join("\n")) };
}
