/**
 * Contrat d'arborescence Realtime Database (SEULE base de données du portail).
 * Partagé par le serveur (Admin SDK), le client et les règles. Tout est préfixé `gdf/` : aucune collision avec le musée.
 *
 * Conventions : horodatages = millisecondes (number) fixées par le serveur ; les tableaux vides et les valeurs null
 * n'existent pas dans RTDB → toujours lire avec une valeur par défaut (`arr(x)`).
 */
export const P = {
  staff: (uid: string) => `gdf/staff/${uid}`,
  staffAll: "gdf/staff",
  /** { activeRequestId?, lastRequestId?, updatedAt } — lisible par son propriétaire. */
  user: (uid: string) => `gdf/users/${uid}`,
  requestsAll: "gdf/requests",
  request: (id: string) => `gdf/requests/${id}`,
  /** Historique visible du candidat. */
  requestEvents: (id: string) => `gdf/requestEvents/${id}`,
  /** Historique interne (administrateurs uniquement). */
  requestStaffEvents: (id: string) => `gdf/requestStaffEvents/${id}`,
  /** Index tenu par le serveur : gdf/managerIndex/{managerUid}/{requestId} = { applicantUid, at }. Sert aux règles du responsable. */
  managerIndexOf: (managerUid: string) => `gdf/managerIndex/${managerUid}`,
  managerIndexEntry: (managerUid: string, requestId: string) => `gdf/managerIndex/${managerUid}/${requestId}`,
  membershipsAll: "gdf/memberships",
  membership: (uid: string) => `gdf/memberships/${uid}`,
  /** Propositions rangées par auteur : gdf/contributions/{authorUid}/{id}. */
  contributionsAll: "gdf/contributions",
  contributionsOf: (uid: string) => `gdf/contributions/${uid}`,
  contribution: (uid: string, id: string) => `gdf/contributions/${uid}/${id}`,
  /** id → authorUid (serveur et administrateurs). */
  contributionIndex: (id: string) => `gdf/contributionIndex/${id}`,
  /** Copie sans donnée personnelle des propositions approuvées (contrat d'export vers le musée). */
  approvedAll: "gdf/approved",
  approved: (id: string) => `gdf/approved/${id}`,
  notificationsOf: (uid: string) => `gdf/notifications/${uid}`,
  notification: (uid: string, id: string) => `gdf/notifications/${uid}/${id}`,
  mailbox: (uid: string) => `gdf/mailbox/${uid}`,
  mailMessage: (uid: string, id: string) => `gdf/mailbox/${uid}/${id}`,
  departuresAll: "gdf/departures",
  departure: (uid: string) => `gdf/departures/${uid}`,
  summariesAll: "gdf/summaries",
  summary: (requestId: string) => `gdf/summaries/${requestId}`,
  retentionLog: "gdf/retentionLog",
  /** Transferts de responsabilité (serveur seul) : gdf/transfers/{id}. Opérationnel, effacé avec les parties. */
  transfersAll: "gdf/transfers",
  transfer: (id: string) => `gdf/transfers/${id}`,
  /** File de reprise : responsabilités sans titulaire après une clôture (administrateurs en lecture). */
  recoveryAll: "gdf/recoveryQueue",
  recovery: (id: string) => `gdf/recoveryQueue/${id}`,
  /** Journal d'audit pseudonyme, ajout seul (administrateurs en lecture). */
  auditAll: "gdf/audit",
  audit: (id: string) => `gdf/audit/${id}`,
  system: (k: string) => `gdf/system/${k}`,
} as const;

/** Tableau tolérant : RTDB renvoie undefined pour [] et un objet pour les tableaux creux. */
export function arr<T>(v: T[] | Record<string, T> | null | undefined): T[] {
  if (!v) return [];
  return Array.isArray(v) ? v : Object.values(v);
}
