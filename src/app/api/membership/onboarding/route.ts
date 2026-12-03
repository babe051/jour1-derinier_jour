import { onboardingStepSchema } from "@/domain/validation";
import { markOnboardingStep } from "@/server/contributions";
import { parseBody, route } from "@/server/http";

export const POST = route({ limit: 60 }, async (req, { deps, principal }) => {
  const { step, done } = await parseBody(req, onboardingStepSchema);
  await markOnboardingStep(deps, principal, step, done);
});
