import type { RetentionKey } from "@/domain/retention";
import { formatZodError, impactQuerySchema } from "@/domain/validation";
import { simulateDeparture } from "@/server/continuity";
import { badRequest } from "@/server/errors";
import { route } from "@/server/http";

/**
 * Shadow Mode : aperçu des conséquences d'un départ, STRICTEMENT en lecture seule (aucune écriture, aucune notification).
 * Le Gardien l'utilise pour lui-même ; un administrateur peut passer `uid` pour un membre.
 */
export const GET = route({ limit: 20 }, async (req, { deps, principal }) => {
  const sp = req.nextUrl.searchParams;
  const parsed = impactQuerySchema.safeParse({
    uid: sp.get("uid") ?? undefined,
    closureAt: sp.get("closureAt") ?? undefined,
    retention: sp.get("retention") ?? undefined,
  });
  if (!parsed.success) throw badRequest(formatZodError(parsed.error));
  const { uid, closureAt, retention } = parsed.data;
  return simulateDeparture(deps, principal, uid, { closureAt, retention: retention as RetentionKey | undefined });
});
