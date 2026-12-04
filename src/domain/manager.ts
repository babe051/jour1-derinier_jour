/**
 * Responsable (manager) : personne rattachée à une demande / une adhésion, JAMAIS un rôle global.
 * Il est nommé par le demandeur (adresse e-mail) ; le serveur retrouve son compte quand il existe.
 * Accès en lecture seule : aucune décision, aucune pause, aucune approbation.
 */
import type { NotificationType } from "./notifications";

export const NO_MANAGER_LABEL = "Aucun responsable renseigné";

export function normalizeEmail(raw: string): string {
  return raw.normalize("NFKC").trim().toLowerCase();
}

const EMAIL_RE = /^[^\s@<>()[\],;:"\\]+@[^\s@<>()[\],;:"\\]+\.[^\s@<>()[\],;:"\\]{2,}$/;
export function isPlausibleEmail(s: string): boolean {
  return s.length <= 254 && EMAIL_RE.test(s);
}

/** Message destiné au responsable. Aucun mot de passe, aucun jeton : uniquement des faits métier. */
export interface ManagerCopy {
  type: NotificationType;
  dedupKey: string;
  title: string;
  body: string;
  link: string;
  important?: boolean;
}

const LINK = "/responsable";

export function managerActivationCopy(a: { requestId: string; displayName: string; accreditationId: string; collection: string; permissionCount: number }): ManagerCopy {
  return {
    type: "activation_summary",
    dedupKey: `manager_activation:${a.requestId}`,
    title: `Activation : ${a.displayName} rejoint votre équipe`,
    body: `Le compte Gardien de ${a.displayName} est actif (identifiant ${a.accreditationId}, collection ${a.collection}, ${a.permissionCount} permissions de contribution). Vous en êtes le responsable : vous pouvez suivre l'équipe en lecture seule.`,
    link: LINK,
    important: true,
  };
}

export function managerDepartureScheduledCopy(a: { uid: string; displayName: string; closureLabel: string; retentionLabel: string; closureAt: number }): ManagerCopy {
  return {
    type: "departure_scheduled",
    dedupKey: `manager_departure_scheduled:${a.uid}:${a.closureAt}`,
    title: `Départ programmé : ${a.displayName}`,
    body: `La mission de ${a.displayName} prendra fin le ${a.closureLabel}. Conservation des données : ${a.retentionLabel}. Pensez à récupérer ce qui doit l'être avant cette date.`,
    link: LINK,
    important: true,
  };
}

export function managerDepartureCanceledCopy(a: { uid: string; displayName: string; closureAt: number }): ManagerCopy {
  return {
    type: "departure_canceled",
    dedupKey: `manager_departure_canceled:${a.uid}:${a.closureAt}`,
    title: `Départ annulé : ${a.displayName}`,
    body: `La fin de mission de ${a.displayName} a été annulée : son accréditation reste active et aucune clôture n'aura lieu à la date annoncée.`,
    link: LINK,
    important: true,
  };
}

export function managerReminderCopy(a: { uid: string; displayName: string; key: string; when: string; closureAt: number }): ManagerCopy {
  return {
    type: "departure_reminder",
    dedupKey: `manager_reminder:${a.uid}:${a.key}:${a.closureAt}`,
    title: `Rappel : la mission de ${a.displayName} se termine ${a.when}`,
    body: `Les accès de ${a.displayName} seront clôturés ${a.when}. Vérifiez que la passation est faite.`,
    link: LINK,
    important: true,
  };
}

export function managerClosureCopy(a: { uid: string; displayName: string; closureAt: number; days: number }): ManagerCopy {
  return {
    type: "membership_closed",
    dedupKey: `manager_closed:${a.uid}:${a.closureAt}`,
    title: `Mission terminée : ${a.displayName}`,
    body: `L'accès de ${a.displayName} est clôturé, ses droits de contribution sont révoqués. Ses données personnelles seront ${a.days === 0 ? "supprimées sous peu" : `supprimées dans ${a.days} jours`}.`,
    link: LINK,
    important: true,
  };
}

export function managerHandoverReceivedCopy(a: { requestId: string; displayName: string }): ManagerCopy {
  return {
    type: "responsibility_received",
    dedupKey: `manager_handover:${a.requestId}`,
    title: `Vous êtes désormais le responsable de ${a.displayName}`,
    body: `Le rattachement de ${a.displayName} vous a été confié (lecture seule : vous restez informé, vous ne décidez de rien). Aucun droit d'accès ne vous a été transféré.`,
    link: LINK,
    important: true,
  };
}
