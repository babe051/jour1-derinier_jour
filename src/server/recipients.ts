import { P } from "@/domain/paths";
import type { Deps } from "./deps";
import { multi, read } from "./rt";
import type { MembershipDoc, RequestDoc } from "./types";

/** Retrouve le compte d'un responsable à partir de son e-mail ; null si aucun compte n'existe (encore). */
export async function lookupUidByEmail(deps: Deps, email: string | undefined): Promise<string | null> {
  if (!email) return null;
  try {
    return (await deps.auth.getUserByEmail(email)).uid;
  } catch {
    return null;
  }
}

/**
 * Résout (ou re-résout) le responsable d'une demande et tient à jour l'index serveur
 * gdf/managerIndex/{managerUid}/{requestId} sur lequel s'appuient les règles de lecture.
 * Tolère les demandes sans responsable : renvoie null.
 */
export async function syncManager(deps: Deps, requestId: string): Promise<string | null> {
  const r = await read<RequestDoc>(deps.db, P.request(requestId));
  if (!r || !r.managerEmail) return null;
  const uid = await lookupUidByEmail(deps, r.managerEmail);
  if (!uid || uid === r.applicantUid) return null;
  const updates: Record<string, unknown> = {
    [P.managerIndexEntry(uid, requestId)]: { applicantUid: r.applicantUid, at: deps.now() },
  };
  if (r.managerUid !== uid) {
    updates[`${P.request(requestId)}/managerUid`] = uid;
    if (r.managerUid) updates[P.managerIndexEntry(r.managerUid, requestId)] = null; // le compte a changé : retire l'ancien accès
  }
  await multi(deps.db, updates);
  return uid;
}

/** Destinataires « responsable » (0 ou 1) d'une demande. */
export async function managerUidsForRequest(deps: Deps, requestId: string | undefined): Promise<string[]> {
  if (!requestId) return [];
  const uid = await syncManager(deps, requestId);
  return uid ? [uid] : [];
}

/** Destinataires « responsable » pour une adhésion (uid du Gardien) : passe par la demande d'origine. */
export async function managerUidsForMember(deps: Deps, memberUid: string): Promise<string[]> {
  const m = await read<MembershipDoc>(deps.db, P.membership(memberUid));
  return managerUidsForRequest(deps, m?.requestId);
}

/** Responsable(s) et nom affiché d'un Gardien, pour les rappels et la clôture (worker). */
export async function managerContextForMember(deps: Deps, memberUid: string): Promise<{ uids: string[]; displayName: string }> {
  const m = await read<MembershipDoc>(deps.db, P.membership(memberUid));
  return { uids: await managerUidsForRequest(deps, m?.requestId), displayName: m?.displayName ?? "Un Gardien" };
}
