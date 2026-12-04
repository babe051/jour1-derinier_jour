import { z } from "zod";
import { CONTRIBUTION_CATEGORIES, CONTRIBUTION_KINDS, MUSEUM_YEAR_MAX, MUSEUM_YEAR_MIN } from "./contribution";
import { RETENTION_KEYS } from "./retention";
import { isPlausibleEmail, normalizeEmail } from "./manager";
import { RESPONSIBILITY_KINDS } from "./continuity";

const clean = (max: number, min = 1) =>
  z
    .string()
    .transform((s) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim())
    .pipe(z.string().min(min).max(max));

const COLLECTION_SLUG = z.string().regex(/^[a-z0-9-]{2,40}$/);

export const managerEmailSchema = z
  .string({ error: "Indiquez l'adresse e-mail de votre responsable." })
  .transform(normalizeEmail)
  .refine(isPlausibleEmail, "Adresse e-mail de responsable invalide.");

export const submitRequestSchema = z.object({
  displayName: clean(60, 2),
  collection: COLLECTION_SLUG,
  area: z.enum(CONTRIBUTION_CATEGORIES),
  motivation: clean(1500, 30),
  managerEmail: managerEmailSchema,
});
export type SubmitRequestInput = z.infer<typeof submitRequestSchema>;

export const decisionSchema = z.object({
  action: z.enum(["start_review", "set_pending", "approve", "reject", "pause", "request_info", "resume"]),
  reason: clean(1000, 3).optional(),
  question: clean(1000, 3).optional(),
});
export type DecisionInput = z.infer<typeof decisionSchema>;

export const clarificationResponseSchema = z.object({ response: clean(1500, 3) });

export const contributionDraftSchema = z.object({
  title: clean(120, 3),
  description: clean(2000, 20),
  collection: COLLECTION_SLUG,
  category: z.enum(CONTRIBUTION_CATEGORIES),
  year: z.number().int().min(MUSEUM_YEAR_MIN).max(MUSEUM_YEAR_MAX),
  kind: z.enum(CONTRIBUTION_KINDS),
  sources: z.array(clean(300)).max(5).default([]),
});
export type ContributionDraftInput = z.infer<typeof contributionDraftSchema>;

/** Règle métier : un fait historique doit citer une source ; un récit des années > 2026 est imaginé. */
export function contributionSubmitIssues(c: ContributionDraftInput): string[] {
  const issues: string[] = [];
  if (c.kind === "historical" && c.sources.length === 0) issues.push("Une réussite documentée doit citer au moins une source.");
  if (c.kind === "historical" && c.year > 2026) issues.push("Un fait postérieur à 2026 ne peut pas être « documenté » : choisissez « Scénario imaginé ».");
  return issues;
}

export const contributionReviewSchema = z.object({
  action: z.enum(["start_review", "request_changes", "approve", "reject"]),
  reason: clean(1000, 3).optional(),
});

export const scheduleDepartureSchema = z.object({
  closureAt: z.number().int().positive(),
  retention: z.enum(RETENTION_KEYS as [string, ...string[]]),
  confirm: z.literal(true),
});

export const onboardingStepSchema = z.object({ step: z.string().regex(/^[a-z-]{2,40}$/), done: z.boolean().default(true) });

export const staffDepartureSchema = z.object({
  closureAt: z.number().int().positive(),
  retention: z.enum(RETENTION_KEYS as [string, ...string[]]).default("standard"),
  reason: clean(500, 3),
});

export const transferSchema = z.object({
  kind: z.enum(RESPONSIBILITY_KINDS),
  refId: z.string().regex(/^[A-Za-z0-9_-]{4,64}$/, "Référence invalide."),
  /** Numéro d'accréditation, adresse e-mail ou identifiant d'administrateur selon le type. */
  to: clean(254, 3),
  confirm: z.literal(true, { error: "Confirmez explicitement le transfert." }),
});
export type TransferBody = z.infer<typeof transferSchema>;

export const impactQuerySchema = z.object({
  uid: z.string().regex(/^[A-Za-z0-9_-]{6,128}$/).optional(),
  closureAt: z.coerce.number().int().positive().optional(),
  retention: z.enum(RETENTION_KEYS as [string, ...string[]]).optional(),
});

export const successorsQuerySchema = z.object({
  kind: z.enum(RESPONSIBILITY_KINDS),
  from: z.string().regex(/^[A-Za-z0-9_-]{6,128}$/).optional(),
});

export function formatZodError(e: z.ZodError): string {
  return e.issues.map((i) => `${i.path.join(".") || "champ"} : ${i.message}`).join(" ; ");
}
