import { requestErasure } from "@/server/departure";
import { route } from "@/server/http";

export const POST = route({ limit: 5 }, async (_req, { deps, principal }) => {
  await requestErasure(deps, principal);
});
