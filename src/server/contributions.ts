import { checkContributionTransition, isAuthorEditable, type ContributionStatus } from "@/domain/contribution";
import { isKnownCollection } from "@/domain/collections";
import { ONBOARDING_KEYS } from "@/domain/onboarding";
import { P, arr } from "@/domain/paths";
import type { Principal } from "@/domain/roles";
import { contributionSubmitIssues, type ContributionDraftInput } from "@/domain/validation";
import { requireCurator, requirePermission } from "./auth";
import type { Deps } from "./deps";
import { badRequest, conflict, forbidden, notFound } from "./errors";
import { curatorUids, notify, toCurators, type DraftWithSubject } from "./notify";
import { read, tx, write, list } from "./rt";
import type { ContributionDoc, MembershipDoc } from "./types";

async function addOnboardingStep(deps: Deps, uid: string, step: string, done: boolean) {
  await tx<MembershipDoc>(deps.db, P.membership(uid), (cur) => {
    if (!cur) return cur as unknown as MembershipDoc;
    const set = new Set(arr(cur.onboarding?.done));
    if (done) set.add(step);
    else set.delete(step);
    return { ...cur, onboarding: { done: [...set], updatedAt: deps.now() } };
  });
}

async function activeMember(deps: Deps, uid: string): Promise<MembershipDoc> {
  const m = await read<MembershipDoc>(deps.db, P.membership(uid));
  if (!m || m.status !== "active") throw forbidden("Adhésion inactive.");
  return m;
}

export async function createContribution(deps: Deps, p: Principal, input: ContributionDraftInput): Promise<{ id: string }> {
  requirePermission(p, "contribution:create");
  if (!isKnownCollection(input.collection)) throw badRequest("Collection inconnue.");
  const m = await activeMember(deps, p.uid);
  const id = deps.db.ref(P.contributionsOf(p.uid)).push().key!;
  const now = deps.now();
  const doc: ContributionDoc = {
    id,
    authorUid: p.uid,
    authorAlias: m.accreditationId,
    title: input.title,
    description: input.description,
    collection: input.collection,
    category: input.category,
    year: input.year,
    kind: input.kind,
    sources: input.sources,
    status: "draft",
    createdAt: now,
    updatedAt: now,
  };
  await write(deps.db, P.contribution(p.uid, id), doc);
  await write(deps.db, P.contributionIndex(id), p.uid);
  await addOnboardingStep(deps, p.uid, "premiere-contribution", true); // validée dès qu'un brouillon existe
  return { id };
}

export async function updateContribution(deps: Deps, p: Principal, id: string, input: ContributionDraftInput): Promise<void> {
  requirePermission(p, "contribution:edit_own");
  if (!isKnownCollection(input.collection)) throw badRequest("Collection inconnue.");
  await activeMember(deps, p.uid);
  await tx<ContributionDoc>(deps.db, P.contribution(p.uid, id), (cur) => {
    if (!cur) throw notFound("Proposition introuvable.");
    if (!isAuthorEditable(cur.status)) throw conflict("Cette proposition n'est plus modifiable.");
    return { ...cur, ...input, updatedAt: deps.now() };
  });
}

export async function deleteDraft(deps: Deps, p: Principal, id: string): Promise<void> {
  requirePermission(p, "contribution:edit_own");
  const res = await tx<ContributionDoc>(deps.db, P.contribution(p.uid, id), (cur) => {
    if (!cur) throw notFound("Proposition introuvable.");
    if (cur.status !== "draft") throw conflict("Seul un brouillon peut être supprimé.");
    return null as unknown as ContributionDoc;
  });
  void res;
  await deps.db.ref(P.contributionIndex(id)).remove();
}

export async function submitContribution(deps: Deps, p: Principal, id: string): Promise<void> {
  requirePermission(p, "contribution:submit_own");
  await activeMember(deps, p.uid);
  const { value } = await tx<ContributionDoc>(deps.db, P.contribution(p.uid, id), (cur) => {
    if (!cur) throw notFound("Proposition introuvable.");
    const check = checkContributionTransition(cur.status, "submitted", "author");
    if (!check.ok) throw conflict(check.error);
    const issues = contributionSubmitIssues({ ...cur, sources: arr(cur.sources) });
    if (issues.length) throw badRequest(issues.join(" "));
    const next = { ...cur, status: "submitted" as const, submittedAt: deps.now(), updatedAt: deps.now() };
    delete next.reviewNote;
    return next;
  });
  const c = value as ContributionDoc;
  const curators = await curatorUids(deps);
  await notify(deps, toCurators(curators, { type: "contribution_submitted", dedupKey: `contribution_submitted:${id}:${c.updatedAt}`, title: "Nouvelle proposition à examiner", body: `« ${c.title} » (${c.kind === "historical" ? "histoire documentée" : "scénario imaginé"}).`, link: "/conservateur/contributions" }, p.uid));
}

const REVIEW_TARGET: Record<string, ContributionStatus> = {
  start_review: "under_review",
  request_changes: "changes_requested",
  approve: "approved",
  reject: "rejected",
};

export async function reviewContribution(
  deps: Deps,
  p: Principal,
  id: string,
  action: "start_review" | "request_changes" | "approve" | "reject",
  reason?: string,
): Promise<{ status: ContributionStatus }> {
  requireCurator(p);
  const to = REVIEW_TARGET[action]!;
  const authorUid = await read<string>(deps.db, P.contributionIndex(id));
  if (!authorUid) throw notFound("Proposition introuvable.");
  const { value } = await tx<ContributionDoc>(deps.db, P.contribution(authorUid, id), (cur) => {
    if (!cur) throw notFound("Proposition introuvable.");
    const check = checkContributionTransition(cur.status, to, "curator", reason);
    if (!check.ok) throw conflict(check.error);
    const next: ContributionDoc = { ...cur, status: to, updatedAt: deps.now() };
    if (reason) next.reviewNote = reason;
    else delete next.reviewNote;
    if (to === "under_review") delete next.decidedAt;
    else next.decidedAt = deps.now();
    return next;
  });
  const c = value as ContributionDoc;
  if (to === "approved") {
    // Copie publique sans donnée personnelle : contrat d'export vers le musée.
    await write(deps.db, P.approved(id), { id, title: c.title, description: c.description, collection: c.collection, category: c.category, year: c.year, kind: c.kind, sources: c.sources, contributorAlias: c.authorAlias, approvedAt: c.decidedAt });
  }
  if (to !== "under_review") {
    const labels: Record<string, string> = { changes_requested: "Modifications demandées", approved: "Proposition approuvée", rejected: "Proposition refusée" };
    const drafts: DraftWithSubject[] = [
      { type: "contribution_decision", recipientUid: authorUid, dedupKey: `contribution_decision:${id}:${to}:${c.updatedAt}`, title: `${labels[to]} : ${c.title}`, body: reason ? `Commentaire du administrateur : ${reason}` : "Votre proposition a été approuvée ; elle pourra rejoindre le musée.", link: `/espace/contributions/${id}`, important: true },
    ];
    await notify(deps, drafts);
  }
  return { status: to };
}

export async function markOnboardingStep(deps: Deps, p: Principal, step: string, done: boolean): Promise<void> {
  if (!ONBOARDING_KEYS.includes(step)) throw badRequest("Étape inconnue.");
  if (step === "premiere-contribution") throw badRequest("Cette étape se valide en créant un brouillon.");
  await activeMember(deps, p.uid);
  await addOnboardingStep(deps, p.uid, step, done);
}

/** Contrat d'export vers le musée 3D : contributions approuvées, sans donnée personnelle. */
export async function exportApprovedContributions(deps: Deps) {
  const all = list<Record<string, unknown>>(await read<Record<string, Record<string, unknown>>>(deps.db, P.approvedAll));
  return all.map((c) => ({
    id: c.id as string,
    title: c.title as string,
    description: c.description as string,
    collection: c.collection as string,
    category: c.category as string,
    year: c.year as number,
    /** « historical » = histoire documentée ; « speculative » = scénario imaginé (à afficher comme tel). */
    kind: c.kind as string,
    sources: arr(c.sources as string[] | undefined),
    contributorAlias: c.contributorAlias as string,
    approvedAt: typeof c.approvedAt === "number" ? new Date(c.approvedAt).toISOString() : null,
  }));
}
