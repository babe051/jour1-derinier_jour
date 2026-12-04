import { isCurator } from "@/domain/roles";
import { formatZodError, successorsQuerySchema } from "@/domain/validation";
import { requireCurator, requirePermanent } from "@/server/auth";
import { eligibleSuccessors } from "@/server/continuity";
import { badRequest } from "@/server/errors";
import { route } from "@/server/http";

/** Successeurs disponibles pour un type de responsabilité. `from` (administrateur) : le titulaire parti, pour la file de reprise. */
export const GET = route({ limit: 30 }, async (req, { deps, principal }) => {
  requirePermanent(principal);
  const sp = req.nextUrl.searchParams;
  const parsed = successorsQuerySchema.safeParse({ kind: sp.get("kind") ?? undefined, from: sp.get("from") ?? undefined });
  if (!parsed.success) throw badRequest(formatZodError(parsed.error));
  const { kind, from } = parsed.data;
  if (from && from !== principal.uid) requireCurator(principal);
  if (kind === "review_assignment" && !isCurator(principal)) requireCurator(principal);
  return { options: await eligibleSuccessors(deps, kind, from ?? principal.uid) };
});
