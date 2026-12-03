import { contributionDraftSchema } from "@/domain/validation";
import { createContribution } from "@/server/contributions";
import { parseBody, route } from "@/server/http";

export const POST = route({ limit: 20 }, async (req, { deps, principal }) => {
  const input = await parseBody(req, contributionDraftSchema);
  return createContribution(deps, principal, input);
});
