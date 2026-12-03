import { FieldValue, type Transaction } from "firebase-admin/firestore";
import { checkTransition, isOpenStatus, type Actor, type RequestStatus } from "@/domain/accreditation";
import { accreditationIdFrom } from "@/domain/ids";
import { CONTRIBUTOR_PERMISSIONS, type Principal } from "@/domain/roles";
import type { DecisionInput, SubmitRequestInput } from "@/domain/validation";
import { requireCurator, requirePermanent } from "./auth";
import { C } from "./collections";
import { ts, type Deps } from "./deps";
import { badRequest, conflict, forbidden, notFound } from "./errors";
import { curatorUids, stageNotifications, toCurators, type DraftWithSubject } from "./notify";
import type { MembershipDoc, RequestDoc } from "./types";
import { randomBytes } from "node:crypto";

export type EventVisibility = "applicant" | "staff";

function logEvent(
  tx: Transaction,
  deps: Deps,
  requestId: string,
  e: { from: RequestStatus | null; to: RequestStatus; actor: Actor; actorUid: string | null; reason?: string | null; visibility?: EventVisibility; note?: string },
) {
  const ref = deps.db.collection(C.requests).doc(requestId).collection("events").doc();
  tx.set(ref, {
    from: e.from,
    to: e.to,
    actor: e.actor,
    actorUid: e.actorUid,
    reason: e.reason ?? null,
    note: e.note ?? null,
    visibility: e.visibility ?? "applicant",
    at: ts(deps),
  });
}

export async function submitRequest(deps: Deps, p: Principal, input: SubmitRequestInput): Promise<{ id: string }> {
  requirePermanent(p);
  const id = deps.db.collection(C.requests).doc().id;
  await deps.db.runTransaction(async (tx) => {
    const userRef = deps.db.collection(C.users).doc(p.uid);
    const memberRef = deps.db.collection(C.memberships).doc(p.uid);
    const [userSnap, memberSnap, curators] = await Promise.all([tx.get(userRef), tx.get(memberRef), curatorUids(tx, deps)]);
    if (memberSnap.exists) {
      const m = memberSnap.data() as MembershipDoc;
      throw conflict(m.status === "active" ? "Vous êtes déjà Gardien du Futur." : "Votre adhésion précédente est clôturée ; ses données sont en cours de conservation limitée.");
    }
    const activeId = userSnap.data()?.activeRequestId as string | undefined;
    if (activeId) {
      const active = await tx.get(deps.db.collection(C.requests).doc(activeId));
      if (active.exists && isOpenStatus((active.data() as RequestDoc).status)) throw conflict("Vous avez déjà une demande en cours.");
    }
    const notifs = await stageNotifications(tx, deps, [
      {
        type: "request_submitted",
        recipientUid: p.uid,
        dedupKey: `request_submitted:${id}`,
        title: "Demande envoyée",
        body: "Votre demande d'accréditation a bien été enregistrée. Suivez son avancement en temps réel.",
        link: "/demande/suivi",
      },
      ...toCurators(
        curators,
        {
          type: "request_received",
          dedupKey: `request_received:${id}`,
          title: "Nouvelle demande d'accréditation",
          body: `${input.displayName} souhaite devenir Gardien du Futur (collection : ${input.collection}).`,
          link: `/conservateur/demandes/${id}`,
        },
        p.uid,
      ),
    ]);
    const now = ts(deps);
    const doc: RequestDoc = {
      id,
      applicantUid: p.uid,
      displayName: input.displayName,
      collection: input.collection,
      area: input.area,
      motivation: input.motivation,
      status: "submitted",
      assigneeUid: null,
      pause: null,
      clarification: null,
      decisionReason: null,
      accreditationId: null,
      provisioningError: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
    };
    tx.create(deps.db.collection(C.requests).doc(id), doc);
    tx.set(userRef, { uid: p.uid, activeRequestId: id, updatedAt: now }, { merge: true });
    logEvent(tx, deps, id, { from: null, to: "submitted", actor: "applicant", actorUid: p.uid, note: "Demande envoyée" });
    notifs.write();
  });
  return { id };
}

const ACTION_TARGET: Record<Exclude<DecisionInput["action"], "request_info">, RequestStatus> = {
  start_review: "under_review",
  set_pending: "pending_decision",
  approve: "approved",
  reject: "rejected",
  pause: "paused",
  resume: "under_review",
};

export async function decideRequest(deps: Deps, p: Principal, requestId: string, input: DecisionInput): Promise<{ status: RequestStatus }> {
  requireCurator(p);
  const to: RequestStatus = input.action === "request_info" ? "paused" : ACTION_TARGET[input.action];
  const reason = input.action === "request_info" ? input.question : input.reason;
  let approved = false;
  const result = await deps.db.runTransaction(async (tx) => {
    const ref = deps.db.collection(C.requests).doc(requestId);
    const snap = await tx.get(ref);
    if (!snap.exists) throw notFound("Demande introuvable.");
    const r = snap.data() as RequestDoc;
    const check = checkTransition(r.status, to, "curator", reason);
    if (!check.ok) throw conflict(check.error);
    const curators = await curatorUids(tx, deps);
    const applicant = r.applicantUid;
    const link = "/demande/suivi";
    const drafts: DraftWithSubject[] = [];
    const v = r.version + 1;
    const patch: Record<string, unknown> = { status: to, version: v, updatedAt: ts(deps) };
    let note: string | undefined;

    switch (input.action) {
      case "start_review":
        patch.assigneeUid = p.uid;
        drafts.push({
          type: "review_started",
          recipientUid: applicant,
          dedupKey: `review_started:${requestId}:${v}`,
          title: "Votre dossier est examiné",
          body: "Un conservateur a pris votre demande en charge.",
          link,
        });
        break;
      case "set_pending":
        note = "Dossier laissé en attente de décision";
        break;
      case "pause":
        patch.pause = { reason: input.reason!, kind: "hold", at: ts(deps) };
        drafts.push({
          type: "request_paused",
          recipientUid: applicant,
          dedupKey: `request_paused:${requestId}:${v}`,
          title: "Votre demande est en pause",
          body: `Motif : ${input.reason}`,
          link,
          important: true,
        });
        break;
      case "request_info":
        patch.pause = { reason: input.question!, kind: "clarification", at: ts(deps) };
        patch.clarification = { question: input.question!, askedAt: ts(deps), response: null, respondedAt: null };
        drafts.push({
          type: "info_requested",
          recipientUid: applicant,
          dedupKey: `info_requested:${requestId}:${v}`,
          title: "Informations complémentaires demandées",
          body: input.question!,
          link,
          important: true,
        });
        break;
      case "resume":
        patch.pause = null;
        drafts.push({
          type: "request_resumed",
          recipientUid: applicant,
          dedupKey: `request_resumed:${requestId}:${v}`,
          title: "Votre demande reprend",
          body: "L'examen de votre dossier reprend.",
          link,
        });
        break;
      case "approve":
        patch.assigneeUid = r.assigneeUid ?? p.uid;
        patch.decisionReason = input.reason ?? null;
        approved = true;
        drafts.push({
          type: "request_approved",
          recipientUid: applicant,
          dedupKey: `request_approved:${requestId}`,
          title: "Demande approuvée",
          body: "Félicitations : votre accréditation est approuvée. Votre espace Gardien est en cours d'activation.",
          link,
          important: true,
        });
        break;
      case "reject":
        patch.decisionReason = input.reason!;
        drafts.push({
          type: "request_rejected",
          recipientUid: applicant,
          dedupKey: `request_rejected:${requestId}`,
          title: "Demande refusée",
          body: `Motif : ${input.reason}`,
          link,
          important: true,
        });
        break;
    }
    const notifs = await stageNotifications(tx, deps, drafts);
    tx.update(ref, patch);
    logEvent(tx, deps, requestId, {
      from: r.status,
      to,
      actor: "curator",
      actorUid: p.uid,
      reason: reason ?? null,
      note,
      visibility: input.action === "set_pending" ? "applicant" : "applicant",
    });
    if (input.action === "reject") tx.set(deps.db.collection(C.users).doc(applicant), { activeRequestId: FieldValue.delete(), updatedAt: ts(deps) }, { merge: true });
    notifs.write();
    void curators;
    return { status: to };
  });
  if (approved) await provisionMembership(deps, requestId);
  return result.status === "approved" ? { status: await currentStatus(deps, requestId) } : result;
}

async function currentStatus(deps: Deps, id: string): Promise<RequestStatus> {
  return ((await deps.db.collection(C.requests).doc(id).get()).data() as RequestDoc).status;
}

/** L'applicant répond à une demande d'informations : la demande reste en pause jusqu'à la reprise par le conservateur. */
export async function respondToClarification(deps: Deps, p: Principal, requestId: string, response: string): Promise<void> {
  requirePermanent(p);
  await deps.db.runTransaction(async (tx) => {
    const ref = deps.db.collection(C.requests).doc(requestId);
    const snap = await tx.get(ref);
    if (!snap.exists) throw notFound("Demande introuvable.");
    const r = snap.data() as RequestDoc;
    if (r.applicantUid !== p.uid) throw forbidden("Cette demande ne vous appartient pas.");
    if (r.status !== "paused" || !r.clarification || r.clarification.response) throw conflict("Aucune information n'est attendue pour le moment.");
    const curators = await curatorUids(tx, deps);
    const targets = r.assigneeUid ? [r.assigneeUid] : curators;
    const v = r.version + 1;
    const notifs = await stageNotifications(
      tx,
      deps,
      toCurators(
        targets,
        {
          type: "info_response_received",
          dedupKey: `info_response:${requestId}:${v}`,
          title: "Réponse du candidat reçue",
          body: `${r.displayName} a répondu à votre demande d'informations.`,
          link: `/conservateur/demandes/${requestId}`,
          important: true,
        },
        r.applicantUid,
      ),
    );
    tx.update(ref, {
      clarification: { ...r.clarification, response, respondedAt: ts(deps) },
      version: v,
      updatedAt: ts(deps),
    });
    logEvent(tx, deps, requestId, { from: "paused", to: "paused", actor: "applicant", actorUid: p.uid, note: "Réponse du candidat", reason: response });
    notifs.write();
  });
}

// ── Activation (provisioning) idempotente ─────────────────────────────────────

export async function provisionMembership(deps: Deps, requestId: string): Promise<"active" | "failed" | "skipped"> {
  // Étape 1 : approved | provisioning_failed (| provisioning périmé) → provisioning
  const started = await deps.db.runTransaction(async (tx) => {
    const ref = deps.db.collection(C.requests).doc(requestId);
    const snap = await tx.get(ref);
    if (!snap.exists) return false;
    const r = snap.data() as RequestDoc;
    if (r.status === "provisioning") return true; // reprise (worker) : l'étape 2 est idempotente
    if (r.status !== "approved" && r.status !== "provisioning_failed") return false;
    tx.update(ref, { status: "provisioning", version: r.version + 1, updatedAt: ts(deps), provisioningError: null });
    logEvent(tx, deps, requestId, { from: r.status, to: "provisioning", actor: "system", actorUid: null, note: "Activation de l'espace Gardien" });
    return true;
  });
  if (!started) return "skipped";

  try {
    deps.faults?.provisioning?.(requestId);
    await deps.db.runTransaction(async (tx) => {
      const ref = deps.db.collection(C.requests).doc(requestId);
      const snap = await tx.get(ref);
      const r = snap.data() as RequestDoc;
      if (r.status === "active") return; // déjà fait : idempotent
      if (r.status !== "provisioning") throw conflict("État inattendu pendant l'activation.");
      const memRef = deps.db.collection(C.memberships).doc(r.applicantUid);
      const memSnap = await tx.get(memRef);
      if (memSnap.exists && (memSnap.data() as MembershipDoc).requestId !== requestId) throw conflict("Une adhésion existe déjà pour cette identité.");
      const curators = await curatorUids(tx, deps);
      const accreditationId = accreditationIdFrom(randomBytes(6));
      const existing = memSnap.exists ? (memSnap.data() as MembershipDoc) : null;
      const accId = existing?.accreditationId ?? accreditationId;
      const permissions = [...CONTRIBUTOR_PERMISSIONS];
      const recipients = r.assigneeUid ? [r.assigneeUid] : curators;
      const summaryBody = `Identifiant ${accId} · rôle Gardien du Futur · ${permissions.length} permissions · collection ${r.collection}.`;
      const notifs = await stageNotifications(tx, deps, [
        {
          type: "contributor_activated",
          recipientUid: r.applicantUid,
          dedupKey: `contributor_activated:${requestId}`,
          title: "Bienvenue, Gardien du Futur",
          body: "Votre espace Gardien est actif. Découvrez votre passeport et suivez le parcours d'accueil.",
          link: "/espace",
          important: true,
        },
        {
          type: "activation_summary",
          recipientUid: r.applicantUid,
          dedupKey: `activation_summary:${requestId}`,
          title: "Récapitulatif d'activation",
          body: summaryBody,
          link: "/espace/activation",
        },
        ...toCurators(
          recipients,
          {
            type: "activation_summary",
            dedupKey: `activation_summary:${requestId}`,
            title: `Activation : ${r.displayName}`,
            body: summaryBody,
            link: `/conservateur/demandes/${requestId}`,
          },
          r.applicantUid,
        ),
      ]);
      const now = ts(deps);
      if (!existing) {
        const m: MembershipDoc = {
          uid: r.applicantUid,
          accreditationId: accId,
          requestId,
          displayName: r.displayName,
          role: "contributor",
          permissions,
          collection: r.collection,
          status: "active",
          activatedAt: now,
          closedAt: null,
          onboarding: { done: [], updatedAt: null },
        };
        tx.create(memRef, m);
      }
      tx.set(deps.db.collection(C.summaries).doc(requestId), {
        requestId,
        uid: r.applicantUid,
        accreditationId: accId,
        displayName: r.displayName,
        role: "Gardien du Futur",
        permissions,
        collection: r.collection,
        activatedAt: now,
        nextSteps: [
          "Ouvrez votre passeport de Gardien.",
          "Suivez le parcours d'accueil en 7 étapes.",
          "Créez votre première proposition pour le musée.",
        ],
        onboardingPath: "/espace/parcours",
        deliveredTo: [r.applicantUid, ...recipients],
      });
      tx.update(ref, { status: "active", accreditationId: accId, version: r.version + 1, updatedAt: now, provisioningError: null });
      logEvent(tx, deps, requestId, { from: "provisioning", to: "active", actor: "system", actorUid: null, note: "Espace Gardien activé" });
      notifs.write();
    });
    return "active";
  } catch (e) {
    await deps.db.runTransaction(async (tx) => {
      const ref = deps.db.collection(C.requests).doc(requestId);
      const snap = await tx.get(ref);
      const r = snap.data() as RequestDoc;
      if (r.status !== "provisioning") return;
      tx.update(ref, { status: "provisioning_failed", provisioningError: String((e as Error).message).slice(0, 200), version: r.version + 1, updatedAt: ts(deps) });
      logEvent(tx, deps, requestId, { from: "provisioning", to: "provisioning_failed", actor: "system", actorUid: null, visibility: "staff", note: "Échec d'activation (nouvelle tentative automatique)" });
    });
    return "failed";
  }
}

export function assertValid(ok: boolean, message: string): void {
  if (!ok) throw badRequest(message);
}
