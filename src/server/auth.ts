import type { Deps } from "./deps";
import { C } from "./collections";
import { forbidden, unauthorized } from "./errors";
import type { MembershipDoc } from "./types";
import type { Principal, Permission } from "@/domain/roles";
import { hasPermission, isCurator, isActiveContributor } from "@/domain/roles";

/**
 * Authentification (Firebase prouve l'identité) puis résolution des rôles côté serveur
 * (documents gdf_staff / gdf_memberships, non modifiables par le client).
 */
export async function principalFromToken(deps: Deps, idToken: string): Promise<Principal> {
  let decoded;
  try {
    decoded = await deps.auth.verifyIdToken(idToken);
  } catch {
    throw unauthorized("Session invalide ou expirée.");
  }
  return resolvePrincipal(deps, decoded.uid, decoded.firebase?.sign_in_provider === "anonymous");
}

export async function resolvePrincipal(deps: Deps, uid: string, isAnonymous: boolean): Promise<Principal> {
  const [staff, membership] = await Promise.all([
    deps.db.collection(C.staff).doc(uid).get(),
    deps.db.collection(C.memberships).doc(uid).get(),
  ]);
  const m = membership.data() as MembershipDoc | undefined;
  return {
    uid,
    isAnonymous,
    staffRole: staff.exists ? "curator" : null,
    membership: m ? { status: m.status, permissions: m.permissions } : null,
  };
}

export function requirePermanent(p: Principal): void {
  if (p.isAnonymous) throw forbidden("Un compte permanent est requis : liez votre session à une adresse e-mail.");
}
export function requireCurator(p: Principal): void {
  if (!isCurator(p)) throw forbidden("Réservé aux conservateurs.");
}
export function requireContributor(p: Principal): void {
  if (!isActiveContributor(p)) throw forbidden("Accès réservé aux Gardiens dont la mission est active.");
}
export function requirePermission(p: Principal, perm: Permission): void {
  if (!hasPermission(p, perm)) throw forbidden("Vous n'avez pas cette permission.");
}
