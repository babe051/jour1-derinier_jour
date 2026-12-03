import { decisionSchema } from "@/domain/validation";
import { parseBody, route } from "@/server/http";
import { decideRequest } from "@/server/requests";

export const POST = route<{ id: string }>({ limit: 40 }, async (req, { deps, principal }, { id }) => {
  const input = await parseBody(req, decisionSchema);
  return decideRequest(deps, principal, id, input);
});
