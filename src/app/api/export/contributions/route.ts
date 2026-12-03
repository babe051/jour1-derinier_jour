import { requireCurator } from "@/server/auth";
import { exportApprovedContributions } from "@/server/contributions";
import { route } from "@/server/http";

/** Contrat d'intégration : contributions approuvées prêtes pour le musée 3D (aucune donnée personnelle). */
export const GET = route({ limit: 20 }, async (_req, { deps, principal }) => {
  requireCurator(principal);
  return { version: 1, generatedAt: new Date(deps.now()).toISOString(), items: await exportApprovedContributions(deps) };
});
