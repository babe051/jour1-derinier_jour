import { contributionReviewSchema } from "@/domain/validation";
import { reviewContribution } from "@/server/contributions";
import { parseBody, route } from "@/server/http";

export const POST = route<{ id: string }>({ limit: 60 }, async (req, { deps, principal }, { id }) => {
  const { action, reason } = await parseBody(req, contributionReviewSchema);
  return reviewContribution(deps, principal, id, action, reason);
});
