import { z } from "zod";
import { requireCurator } from "@/server/auth";
import { C } from "@/server/collections";
import { demoClockEnabled } from "@/server/deps";
import { forbidden } from "@/server/errors";
import { parseBody, route } from "@/server/http";
import { runWorkerTick } from "@/server/worker";

const schema = z.object({ advanceMs: z.number().int().min(0).max(400 * 86_400_000), reset: z.boolean().optional() });

/**
 * Démo accélérée : décale l'horloge APPLICATIVE puis exécute le worker réel.
 * Refusé hors émulateur Firestore ou sans GDF_DEMO_MODE=true, et réservé aux conservateurs authentifiés.
 */
export const POST = route({ limit: 20 }, async (req, { deps, principal }) => {
  if (!demoClockEnabled()) throw forbidden("Démo accélérée indisponible dans cet environnement.");
  requireCurator(principal);
  const { advanceMs, reset } = await parseBody(req, schema);
  const ref = deps.db.collection(C.system).doc("clock");
  const cur = Number((await ref.get()).data()?.offsetMs ?? 0) || 0;
  const offsetMs = reset ? 0 : cur + advanceMs;
  await ref.set({ offsetMs });
  const report = await runWorkerTick({ ...deps, now: () => Date.now() + offsetMs });
  return { offsetMs, report };
});
