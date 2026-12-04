import { P } from "@/domain/paths";
import type { Deps } from "./deps";
import { curatorUids } from "./notify";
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

/**
 * Un administrateur est « disponible » s'il existe encore dans `gdf/staff` et que son adhésion de Gardien (s'il en a une)
 * n'est pas close. Sert à l'anti-oubli, à l'escalade et au choix d'un successeur.
 */
export async function isReviewerAvailable(deps: Deps, uid: string): Promise<boolean> {
  const [staff, m] = await Promise.all([read(deps.db, P.staff(uid)), read<MembershipDoc>(deps.db, P.membership(uid))]);
  return !!staff && m?.status !== "closed";
}

export async function availableCurators(deps: Deps): Promise<string[]> {
  const all = await curatorUids(deps);
  const flags = await Promise.all(all.map((u) => isReviewerAvailable(deps, u)));
  return all.filter((_, i) => flags[i]);
}

/**
 * Destinataires « côté administrateur » d'une demande : le référent s'il est disponible, sinon tous les administrateurs
 * disponibles (jamais un référent parti : la notification ne doit pas se perdre dans un compte clos).
 */
export async function reviewerRecipients(deps: Deps, assigneeUid?: string): Promise<string[]> {
  if (assigneeUid && (await isReviewerAvailable(deps, assigneeUid))) return [assigneeUid];
  const avail = await availableCurators(deps);
  return avail.length ? avail : curatorUids(deps);
}
