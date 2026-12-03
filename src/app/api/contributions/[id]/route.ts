import { contributionDraftSchema } from "@/domain/validation";
import { deleteDraft, updateContribution } from "@/server/contributions";
import { parseBody, route } from "@/server/http";

export const PATCH = route<{ id: string }>({ limit: 40 }, async (req, { deps, principal }, { id }) => {
  const input = await parseBody(req, contributionDraftSchema);
  await updateContribution(deps, principal, id, input);
});
export const DELETE = route<{ id: string }>({ limit: 20 }, async (_req, { deps, principal }, { id }) => {
  await deleteDraft(deps, principal, id);
});
