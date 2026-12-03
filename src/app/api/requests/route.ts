import { submitRequestSchema } from "@/domain/validation";
import { parseBody, route } from "@/server/http";
import { submitRequest } from "@/server/requests";

export const POST = route({ limit: 5 }, async (req, { deps, principal }) => {
  const input = await parseBody(req, submitRequestSchema);
  return submitRequest(deps, principal, input);
});
