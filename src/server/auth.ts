import type { Deps } from "./deps";
import { forbidden, unauthorized } from "./errors";
import type { MembershipDoc } from "./types";
import { P } from "@/domain/paths";
import type { Principal, Permission } from "@/domain/roles";
import { hasPermission, isCurator, isActiveContributor } from "@/domain/roles";
import { read } from "./rt";

/**
 * Authentification (Firebase prouve l'identité) puis résolution des rôles côté serveur
 * (nœuds gdf/staff et gdf/memberships, non modifiables par le client : règles RTDB).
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
  const [staff, m] = await Promise.all([read(deps.db, P.staff(uid)), read<MembershipDoc>(deps.db, P.membership(uid))]);
  return {
    uid,
    isAnonymous,
    staffRole: staff ? "curator" : null,
    membership: m ? { status: m.status, permissions: m.permissions ? Object.values(m.permissions) : [] } : null,
  };
}

export function requirePermanent(p: Principal): void {
  if (p.isAnonymous) throw forbidden("Un compte permanent est requis : liez votre session à une adresse e-mail.");
}
export function requireCurator(p: Principal): void {
  if (!isCurator(p)) throw forbidden("Réservé aux administrateurs.");
}
export function requireContributor(p: Principal): void {
  if (!isActiveContributor(p)) throw forbidden("Accès réservé aux Gardiens dont la mission est active.");
}
export function requirePermission(p: Principal, perm: Permission): void {
  if (!hasPermission(p, perm)) throw forbidden("Vous n'avez pas cette permission.");
}
