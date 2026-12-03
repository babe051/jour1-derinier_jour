"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useAuth } from "@/features/auth/AuthProvider";

type Need = "permanent" | "member" | "staff" | "manager";

/**
 * Protection de route côté client (confort et redirection). La sécurité réelle est appliquée par les règles
 * Firestore et les API serveur : ce composant n'est JAMAIS la barrière d'autorisation.
 */
export function Guard({ need, children }: { need: Need; children: ReactNode }) {
  const { ready, rolesReady, user, isAnonymous, isStaff, isManager, membership } = useAuth();
  const router = useRouter();
  const path = usePathname();
  const allowed = !!user && !isAnonymous && (need === "permanent" || (need === "staff" && isStaff) || (need === "member" && !!membership) || (need === "manager" && isManager));

  useEffect(() => {
    if (!ready || !rolesReady) return;
    if (!user || isAnonymous) router.replace(`/connexion?next=${encodeURIComponent(path)}`);
    else if (!allowed) router.replace(need === "staff" || need === "manager" ? "/" : "/demande");
  }, [ready, rolesReady, user, isAnonymous, allowed, router, path, need]);

  if (!ready || !rolesReady || !allowed) {
    return (
      <div className="container page-top" role="status">
        <p className="muted">Vérification de votre accès…</p>
      </div>
    );
  }
  return <>{children}</>;
}
