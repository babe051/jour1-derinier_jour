import type { RetentionKey } from "@/domain/retention";
import { scheduleDepartureSchema } from "@/domain/validation";
import { cancelDeparture, scheduleOwnDeparture } from "@/server/departure";
import { parseBody, route } from "@/server/http";

export const POST = route({ limit: 10 }, async (req, { deps, principal }) => {
  const { closureAt, retention } = await parseBody(req, scheduleDepartureSchema);
  await scheduleOwnDeparture(deps, principal, closureAt, retention as RetentionKey);
});
export const DELETE = route({ limit: 10 }, async (_req, { deps, principal }) => {
  await cancelDeparture(deps, principal);
});
