import { z } from "zod";
import { advanceOffset, MAX_ADVANCE_MS } from "@/domain/clock";
import { P } from "@/domain/paths";
import { requireCurator } from "@/server/auth";
import { readClockOffset } from "@/server/deps";
import { parseBody, route } from "@/server/http";
import { runWorkerTick } from "@/server/worker";

const schema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("advance"), days: z.number().min(0).max(MAX_ADVANCE_MS / 86_400_000).optional(), hours: z.number().min(0).max(MAX_ADVANCE_MS / 3_600_000).optional() }),
  z.object({ action: z.literal("reset") }),
  z.object({ action: z.literal("tick") }),
  z.object({ action: z.literal("status") }),
]);

/**
 * Temps de démonstration SIMULÉ (décalage serveur, jamais l'heure réelle du système).
 * Réservé aux administrateurs : le rôle est résolu côté serveur depuis gdf/staff, aucun indicateur client n'est lu.
 */
export const POST = route({ limit: 30 }, async (req, { deps, principal }) => {
  requireCurator(principal);
  const body = await parseBody(req, schema);
  const ref = deps.db.ref(P.system("clockOffsetMs"));
  let offsetMs = await readClockOffset(deps.db);
  let report: Awaited<ReturnType<typeof runWorkerTick>> | undefined;
  if (body.action === "advance" || body.action === "reset") {
    const next = body.action === "reset" ? 0 : advanceOffset(offsetMs, Math.round((body.days ?? 0) * 86_400_000 + (body.hours ?? 0) * 3_600_000));
    await ref.set(next);
    // Journal minimal : qui, quand (heure réelle), action, décalage résultant. Aucune donnée personnelle hors uid.
    await deps.db.ref(`${P.system("clockAudit")}`).push({ at: Date.now(), by: principal.uid, action: body.action, offsetMs: next });
    offsetMs = next;
  } else if (body.action === "tick") {
    report = await runWorkerTick({ ...deps, now: () => Date.now() + offsetMs });
  }
  return { offsetMs, virtualNow: Date.now() + offsetMs, simulated: offsetMs > 0, report };
});
