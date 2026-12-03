import { exportOwnData } from "@/server/export";
import { requirePermanent } from "@/server/auth";
import { route } from "@/server/http";

/** Export des données de l'utilisateur authentifié (jeton en en-tête Authorization, jamais dans l'URL). */
export const GET = route({ limit: 5 }, async (_req, { deps, principal }) => {
  requirePermanent(principal);
  return exportOwnData(deps, principal);
});
