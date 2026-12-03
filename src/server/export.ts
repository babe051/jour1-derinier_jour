import { arr, P } from "@/domain/paths";
import type { Principal } from "@/domain/roles";
import type { Deps } from "./deps";
import { read } from "./rt";
import type { MembershipDoc, RequestDoc } from "./types";

/**
 * Export RGPD : uniquement les données de l'utilisateur authentifié. Pas de jeton, pas de secret,
 * pas d'historique interne des conservateurs (requestStaffEvents), pas de données d'autrui.
 */
export async function exportOwnData(deps: Deps, p: Principal) {
  const uid = p.uid;
  let email: string | null = null;
  let displayName: string | null = null;
  let createdAt: string | null = null;
  try {
    const u = await deps.auth.getUser(uid);
    email = u.email ?? null;
    displayName = u.displayName ?? null;
    createdAt = u.metadata.creationTime ?? null;
  } catch {
    /* profil Auth indisponible : le reste de l'export reste valable */
  }
  const [userDoc, membership, departure, contributions, notifications, mailbox] = await Promise.all([
    read<Record<string, unknown>>(deps.db, P.user(uid)),
    read<MembershipDoc>(deps.db, P.membership(uid)),
    read<Record<string, unknown>>(deps.db, P.departure(uid)),
    read<Record<string, unknown>>(deps.db, P.contributionsOf(uid)),
    read<Record<string, unknown>>(deps.db, P.notificationsOf(uid)),
    read<Record<string, unknown>>(deps.db, P.mailbox(uid)),
  ]);
  // Demandes dont l'utilisateur est le candidat (champ applicantUid).
  const snap = await deps.db.ref(P.requestsAll).orderByChild("applicantUid").equalTo(uid).get();
  const requests: Record<string, RequestDoc> = snap.exists() ? (snap.val() as Record<string, RequestDoc>) : {};
  const requestsOut = [];
  for (const [id, r] of Object.entries(requests)) {
    const events = await read<Record<string, unknown>>(deps.db, P.requestEvents(id));
    // Historique visible du candidat uniquement (jamais requestStaffEvents).
    requestsOut.push({ ...r, id, events: Object.values(events ?? {}) });
  }
  return {
    version: 1,
    generatedAt: new Date(deps.now()).toISOString(),
    notice: "Export de vos données personnelles. Ce fichier ne contient ni mot de passe ni jeton de connexion.",
    profile: { uid, email, displayName, accountCreatedAt: createdAt, portal: userDoc },
    requests: requestsOut,
    membership: membership ? { ...membership, permissions: arr(membership.permissions as never) } : null,
    contributions: Object.values(contributions ?? {}),
    notifications: Object.values(notifications ?? {}),
    mailbox: Object.values(mailbox ?? {}),
    departure,
  };
}
