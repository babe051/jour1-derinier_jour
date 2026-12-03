/**
 * Rôles et permissions applicatives. Firebase Auth prouve l'IDENTITÉ ; ceci décide de l'AUTORISATION.
 * Les rôles sont attribués uniquement côté serveur (documents `gdf_staff` / `gdf_memberships`).
 */

export type StaffRole = "curator";
export type MembershipStatus = "active" | "closed";

export const CONTRIBUTOR_PERMISSIONS = [
  "contribution:create",
  "contribution:edit_own",
  "contribution:submit_own",
  "contribution:view_own",
  "membership:schedule_departure",
  "passport:view",
] as const;
export type Permission = (typeof CONTRIBUTOR_PERMISSIONS)[number];

export const PERMISSION_LABEL: Record<Permission, string> = {
  "contribution:create": "Proposer une réussite, une découverte ou une innovation",
  "contribution:edit_own": "Modifier vos brouillons et vos propositions en attente de modifications",
  "contribution:submit_own": "Soumettre vos propositions à l'examen des administrateurs",
  "contribution:view_own": "Suivre l'état de vos propositions",
  "membership:schedule_departure": "Programmer la fin de votre mission (« Terminer ma mission »)",
  "passport:view": "Présenter votre passeport de Gardien",
};

export interface Principal {
  uid: string;
  isAnonymous: boolean;
  staffRole: StaffRole | null;
  membership: { status: MembershipStatus; permissions: readonly Permission[] } | null;
}

export function isCurator(p: Principal): boolean {
  return !p.isAnonymous && p.staffRole === "curator";
}

export function hasPermission(p: Principal, perm: Permission): boolean {
  return !p.isAnonymous && p.membership?.status === "active" && p.membership.permissions.includes(perm);
}

export function isActiveContributor(p: Principal): boolean {
  return !p.isAnonymous && p.membership?.status === "active";
}
