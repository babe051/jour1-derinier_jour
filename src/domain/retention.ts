/**
 * Options de conservation des données après la fin de mission.
 * Valeurs par défaut de PRODUIT (pas des durées légales) : voir docs/SECURITY-PRIVACY.md.
 */

export const DAY_MS = 24 * 60 * 60 * 1000;

export const RETENTION_OPTIONS = {
  immediate: {
    key: "immediate",
    label: "Effacement immédiat",
    days: 0,
    purpose: "Vos données personnelles sont supprimées dès la clôture de l'adhésion.",
  },
  standard: {
    key: "standard",
    label: "Standard : 30 jours",
    days: 30,
    purpose:
      "Vous pouvez revenir sur votre décision ou récupérer vos propositions pendant 30 jours ; puis vos données personnelles sont supprimées.",
  },
  extended: {
    key: "extended",
    label: "Prolongée : 90 jours",
    days: 90,
    purpose:
      "Délai de réflexion plus long (retour éventuel, transmission de vos travaux) ; puis vos données personnelles sont supprimées.",
  },
} as const;

export type RetentionKey = keyof typeof RETENTION_OPTIONS;
export const RETENTION_KEYS = Object.keys(RETENTION_OPTIONS) as RetentionKey[];

export function isRetentionKey(v: unknown): v is RetentionKey {
  return typeof v === "string" && (RETENTION_KEYS as string[]).includes(v);
}

/** Date de suppression des données personnelles : clôture + durée choisie. */
export function retentionDeadline(closedAtMs: number, key: RetentionKey): number {
  return closedAtMs + RETENTION_OPTIONS[key].days * DAY_MS;
}

/** Rappels avant clôture (millisecondes avant l'échéance). */
export const REMINDER_OFFSETS = [
  { key: "d7", ms: 7 * DAY_MS, label: "7 jours" },
  { key: "d1", ms: 1 * DAY_MS, label: "24 heures" },
] as const;
export type ReminderKey = (typeof REMINDER_OFFSETS)[number]["key"];

/** Rappels dus à l'instant `nowMs` pour une clôture à `closureAtMs` (avant l'échéance seulement). */
export function dueReminders(closureAtMs: number, nowMs: number): ReminderKey[] {
  if (nowMs >= closureAtMs) return [];
  return REMINDER_OFFSETS.filter((r) => nowMs >= closureAtMs - r.ms).map((r) => r.key);
}

export interface ClosureWindow {
  minLeadMs: number;
  maxLeadMs: number;
}
export const DEFAULT_CLOSURE_WINDOW: ClosureWindow = { minLeadMs: 1 * DAY_MS, maxLeadMs: 365 * DAY_MS };
export const DEMO_CLOSURE_WINDOW: ClosureWindow = { minLeadMs: 60 * 1000, maxLeadMs: 365 * DAY_MS };

export function validateClosureDate(
  closureAtMs: number,
  nowMs: number,
  window: ClosureWindow = DEFAULT_CLOSURE_WINDOW,
): { ok: true } | { ok: false; error: string } {
  if (!Number.isFinite(closureAtMs)) return { ok: false, error: "Date de clôture invalide." };
  const lead = closureAtMs - nowMs;
  if (lead < window.minLeadMs) {
    const min = window.minLeadMs >= DAY_MS ? `${Math.round(window.minLeadMs / DAY_MS)} jour(s)` : "1 minute";
    return { ok: false, error: `La clôture doit être programmée au moins ${min} à l'avance.` };
  }
  if (lead > window.maxLeadMs) return { ok: false, error: "La clôture ne peut pas dépasser un an." };
  return { ok: true };
}
