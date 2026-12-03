import type { RetentionKey } from "@/domain/retention";
import { staffDepartureSchema } from "@/domain/validation";
import { cancelDeparture, scheduleStaffDeparture } from "@/server/departure";
import { parseBody, route } from "@/server/http";

export const POST = route<{ uid: string }>({ limit: 20 }, async (req, { deps, principal }, { uid }) => {
  const { closureAt, retention, reason } = await parseBody(req, staffDepartureSchema);
  await scheduleStaffDeparture(deps, principal, uid, closureAt, retention as RetentionKey, reason);
});
export const DELETE = route<{ uid: string }>({ limit: 20 }, async (_req, { deps, principal }, { uid }) => {
  await cancelDeparture(deps, principal, uid);
});
