import { submitContribution } from "@/server/contributions";
import { route } from "@/server/http";

export const POST = route<{ id: string }>({ limit: 20 }, async (_req, { deps, principal }, { id }) => {
  await submitContribution(deps, principal, id);
});
