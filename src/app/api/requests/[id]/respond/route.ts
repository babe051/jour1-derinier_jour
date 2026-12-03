import { clarificationResponseSchema } from "@/domain/validation";
import { parseBody, route } from "@/server/http";
import { respondToClarification } from "@/server/requests";

export const POST = route<{ id: string }>({ limit: 10 }, async (req, { deps, principal }, { id }) => {
  const { response } = await parseBody(req, clarificationResponseSchema);
  await respondToClarification(deps, principal, id, response);
});
