/** Types, clés de déduplication et textes (FR) des notifications persistantes. */

export const NOTIFICATION_TYPES = [
  "request_submitted",
  "request_received",
  "review_started",
  "request_paused",
  "info_requested",
  "info_response_received",
  "request_resumed",
  "request_approved",
  "request_rejected",
  "contributor_activated",
  "activation_summary",
  "departure_scheduled",
  "departure_reminder",
  "departure_canceled",
  "membership_closed",
  "retention_completed",
  "contribution_submitted",
  "contribution_decision",
  "continuity_overdue",
  "continuity_escalated",
  "responsibility_received",
  "responsibility_transferred",
  "recovery_queued",
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface NotificationDraft {
  type: NotificationType;
  recipientUid: string;
  /** Clé métier : un même événement ne produit JAMAIS deux notifications pour un destinataire. */
  dedupKey: string;
  title: string;
  body: string;
  /** Chemin relatif au portail (sans basePath). */
  link: string;
  important?: boolean;
}

/** Identifiant déterministe → idempotence (retry, double clic, rejeu du worker). */
export function notificationId(recipientUid: string, dedupKey: string): string {
  const safe = dedupKey.replace(/[^A-Za-z0-9_.:-]/g, "_");
  return `${recipientUid}__${safe}`;
}

export const DEPARTURE_REMINDER_COPY: Record<string, string> = {
  d7: "dans 7 jours",
  d1: "dans moins de 24 heures",
};
