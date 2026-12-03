import { checkContributionTransition, isAuthorEditable, type ContributionStatus } from "@/domain/contribution";
import { isKnownCollection } from "@/domain/collections";
import { ONBOARDING_KEYS } from "@/domain/onboarding";
import type { Principal } from "@/domain/roles";
import { contributionSubmitIssues, type ContributionDraftInput } from "@/domain/validation";
import { requireCurator, requirePermission } from "./auth";
import { C } from "./collections";
import { ts, type Deps } from "./deps";
import { badRequest, conflict, forbidden, notFound } from "./errors";
import { curatorUids, stageNotifications, toCurators, type DraftWithSubject } from "./notify";
import type { ContributionDoc, MembershipDoc } from "./types";
import { FieldValue } from "firebase-admin/firestore";

async function loadOwned(deps: Deps, tx: FirebaseFirestore.Transaction, p: Principal, id: string) {
  const ref = deps.db.collection(C.contributions).doc(id);
  const snap = await tx.get(ref);
  if (!snap.exists) throw notFound("Proposition introuvable.");
  const c = snap.data() as ContributionDoc;
  if (c.authorUid !== p.uid) throw forbidden("Cette proposition ne vous appartient pas.");
  return { ref, c };
}

export async function createContribution(deps: Deps, p: Principal, input: ContributionDraftInput): Promise<{ id: string }> {
  requirePermission(p, "contribution:create");
  if (!isKnownCollection(input.collection)) throw badRequest("Collection inconnue.");
  const id = deps.db.collection(C.contributions).doc().id;
  await deps.db.runTransaction(async (tx) => {
    const memRef = deps.db.collection(C.memberships).doc(p.uid);
    const mem = await tx.get(memRef);
    const m = mem.data() as MembershipDoc | undefined;
    if (!m || m.status !== "active") throw forbidden("Adhésion inactive.");
    const now = ts(deps);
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
      reviewNote: null,
      createdAt: now,
      updatedAt: now,
      submittedAt: null,
      decidedAt: null,
    };
    tx.create(deps.db.collection(C.contributions).doc(id), doc);
    // L'étape finale du parcours d'accueil se valide dès qu'un brouillon existe.
    if (!m.onboarding.done.includes("premiere-contribution")) {
      tx.update(memRef, { "onboarding.done": FieldValue.arrayUnion("premiere-contribution"), "onboarding.updatedAt": now });
    }
  });
  return { id };
}

export async function updateContribution(deps: Deps, p: Principal, id: string, input: ContributionDraftInput): Promise<void> {
  requirePermission(p, "contribution:edit_own");
  if (!isKnownCollection(input.collection)) throw badRequest("Collection inconnue.");
  await deps.db.runTransaction(async (tx) => {
    const { ref, c } = await loadOwned(deps, tx, p, id);
    if (!isAuthorEditable(c.status)) throw conflict("Cette proposition n'est plus modifiable.");
    tx.update(ref, { ...input, updatedAt: ts(deps) });
  });
}

export async function deleteDraft(deps: Deps, p: Principal, id: string): Promise<void> {
  requirePermission(p, "contribution:edit_own");
  await deps.db.runTransaction(async (tx) => {
    const { ref, c } = await loadOwned(deps, tx, p, id);
    if (c.status !== "draft") throw conflict("Seul un brouillon peut être supprimé.");
    tx.delete(ref);
  });
}

export async function submitContribution(deps: Deps, p: Principal, id: string): Promise<void> {
  requirePermission(p, "contribution:submit_own");
  await deps.db.runTransaction(async (tx) => {
    const { ref, c } = await loadOwned(deps, tx, p, id);
    const check = checkContributionTransition(c.status, "submitted", "author");
    if (!check.ok) throw conflict(check.error);
    const issues = contributionSubmitIssues({ ...c, sources: c.sources });
    if (issues.length) throw badRequest(issues.join(" "));
    const curators = await curatorUids(tx, deps);
    const notifs = await stageNotifications(
      tx,
      deps,
      toCurators(
        curators,
        {
          type: "contribution_submitted",
          dedupKey: `contribution_submitted:${id}:${c.updatedAt.toMillis()}`,
          title: "Nouvelle proposition à examiner",
          body: `« ${c.title} » (${c.kind === "historical" ? "histoire documentée" : "scénario imaginé"}).`,
          link: "/conservateur/contributions",
        },
        p.uid,
      ),
    );
    tx.update(ref, { status: "submitted", submittedAt: ts(deps), updatedAt: ts(deps), reviewNote: null });
    notifs.write();
  });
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
  return deps.db.runTransaction(async (tx) => {
    const ref = deps.db.collection(C.contributions).doc(id);
    const snap = await tx.get(ref);
    if (!snap.exists) throw notFound("Proposition introuvable.");
    const c = snap.data() as ContributionDoc;
    const check = checkContributionTransition(c.status, to, "curator", reason);
    if (!check.ok) throw conflict(check.error);
    const drafts: DraftWithSubject[] = [];
    if (to !== "under_review" && c.authorUid) {
      const labels: Record<string, string> = {
        changes_requested: "Modifications demandées",
        approved: "Proposition approuvée",
        rejected: "Proposition refusée",
      };
      drafts.push({
        type: "contribution_decision",
        recipientUid: c.authorUid,
        dedupKey: `contribution_decision:${id}:${to}:${c.updatedAt.toMillis()}`,
        title: `${labels[to]} : ${c.title}`,
        body: reason ? `Commentaire du conservateur : ${reason}` : "Votre proposition a été approuvée ; elle pourra rejoindre le musée.",
        link: `/espace/contributions/${id}`,
        important: true,
      });
    }
    const notifs = await stageNotifications(tx, deps, drafts);
    tx.update(ref, {
      status: to,
      reviewNote: reason ?? null,
      decidedAt: to === "under_review" ? null : ts(deps),
      updatedAt: ts(deps),
    });
    notifs.write();
    return { status: to };
  });
}

export async function markOnboardingStep(deps: Deps, p: Principal, step: string, done: boolean): Promise<void> {
  if (!ONBOARDING_KEYS.includes(step)) throw badRequest("Étape inconnue.");
  if (step === "premiere-contribution") throw badRequest("Cette étape se valide en créant un brouillon.");
  if (p.membership?.status !== "active") throw forbidden("Adhésion inactive.");
  const ref = deps.db.collection(C.memberships).doc(p.uid);
  await ref.update({
    "onboarding.done": done ? FieldValue.arrayUnion(step) : FieldValue.arrayRemove(step),
    "onboarding.updatedAt": ts(deps),
  });
}

/** Contrat d'export vers le musée 3D : contributions approuvées, sans donnée personnelle. */
export async function exportApprovedContributions(deps: Deps) {
  const snap = await deps.db.collection(C.contributions).where("status", "==", "approved").get();
  return snap.docs.map((d) => {
    const c = d.data() as ContributionDoc;
    return {
      id: c.id,
      title: c.title,
      description: c.description,
      collection: c.collection,
      category: c.category,
      year: c.year,
      /** « historical » = histoire documentée ; « speculative » = scénario imaginé (à afficher comme tel). */
      kind: c.kind,
      sources: c.sources,
      contributorAlias: c.authorAlias,
      approvedAt: c.decidedAt?.toDate().toISOString() ?? null,
    };
  });
}
