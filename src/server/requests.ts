import { randomBytes } from "node:crypto";
import { checkTransition, type Actor, type RequestStatus } from "@/domain/accreditation";
import { accreditationIdFrom } from "@/domain/ids";
import { P } from "@/domain/paths";
import { CONTRIBUTOR_PERMISSIONS, type Principal } from "@/domain/roles";
import type { DecisionInput, SubmitRequestInput } from "@/domain/validation";
import { requireCurator, requirePermanent } from "./auth";
import type { Deps } from "./deps";
import { badRequest, conflict, forbidden, notFound } from "./errors";
import { curatorUids, notify, toCurators, type DraftWithSubject } from "./notify";
import { managerActivationCopy } from "@/domain/manager";
import { audit } from "./audit";
import { lookupUidByEmail, managerUidsForRequest, reviewerRecipients, syncManager } from "./recipients";
import { createIfAbsent, multi, read, tx, write } from "./rt";
import type { MembershipDoc, RequestDoc } from "./types";

export type EventVisibility = "applicant" | "staff";

export async function logEvent(
  deps: Deps,
  requestId: string,
  e: { from: RequestStatus | null; to: RequestStatus; actor: Actor; actorUid: string | null; reason?: string; visibility?: EventVisibility; note?: string },
) {
  const base = e.visibility === "staff" ? P.requestStaffEvents(requestId) : P.requestEvents(requestId);
  const ref = deps.db.ref(base).push();
  await write(deps.db, `${base}/${ref.key}`, {
    from: e.from ?? undefined,
    to: e.to,
    actor: e.actor,
    actorUid: e.actorUid ?? undefined,
    reason: e.reason,
    note: e.note,
    at: deps.now(),
  });
}

export async function submitRequest(deps: Deps, p: Principal, input: SubmitRequestInput): Promise<{ id: string }> {
  requirePermanent(p);
  const member = await read<MembershipDoc>(deps.db, P.membership(p.uid));
  if (member) throw conflict(member.status === "active" ? "Vous êtes déjà Gardien du Futur." : "Votre adhésion précédente est clôturée ; ses données sont en cours de conservation limitée.");

  const managerUid = await lookupUidByEmail(deps, input.managerEmail);
  if (managerUid === p.uid) throw badRequest("Vous ne pouvez pas être votre propre responsable : indiquez l'adresse d'une autre personne.");
  const id = deps.db.ref(P.requestsAll).push().key!;
  const now = deps.now();
  const doc: RequestDoc = {
    id,
    applicantUid: p.uid,
    displayName: input.displayName,
    collection: input.collection,
    area: input.area,
    motivation: input.motivation,
    managerEmail: input.managerEmail,
    ...(managerUid ? { managerUid } : {}),
    status: "submitted",
    version: 1,
    createdAt: now,
    updatedAt: now,
  };
  // 1) Dépôt de la demande ; 2) réservation atomique de l'emplacement « demande ouverte » (anti-doublon).
  await write(deps.db, P.request(id), doc);
  try {
    await tx<Record<string, unknown>>(deps.db, P.user(p.uid), (cur) => {
      if (cur?.activeRequestId) throw conflict("Vous avez déjà une demande en cours.");
      return { ...(cur ?? {}), activeRequestId: id, lastRequestId: id, updatedAt: now };
    });
  } catch (e) {
    await deps.db.ref(P.request(id)).remove();
    throw e;
  }
  if (managerUid) await syncManager(deps, id);
  await logEvent(deps, id, { from: null, to: "submitted", actor: "applicant", actorUid: p.uid, note: "Demande envoyée" });
  const curators = await curatorUids(deps);
  await notify(deps, [
    { type: "request_submitted", recipientUid: p.uid, dedupKey: `request_submitted:${id}`, title: "Demande envoyée", body: "Votre demande d'accréditation a bien été enregistrée. Suivez son avancement en temps réel.", link: "/demande/suivi" },
    ...toCurators(curators, { type: "request_received", dedupKey: `request_received:${id}`, title: "Nouvelle demande d'accréditation", body: `${input.displayName} souhaite devenir Gardien du Futur (collection : ${input.collection}).`, link: `/conservateur/demandes/${id}` }, p.uid),
  ]);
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

const DECISION_LABEL: Record<string, string> = {
  start_review: "Prise en charge",
  set_pending: "Mise en attente de décision",
  pause: "Mise en pause",
  request_info: "Informations demandées",
  resume: "Reprise de l'examen",
  approve: "Approbation",
  reject: "Refus",
};

export async function decideRequest(deps: Deps, p: Principal, requestId: string, input: DecisionInput): Promise<{ status: RequestStatus }> {
  requireCurator(p);
  const to: RequestStatus = input.action === "request_info" ? "paused" : ACTION_TARGET[input.action];
  const reason = input.action === "request_info" ? input.question : input.reason;
  let before: RequestDoc | null = null;
  const now = deps.now();

  // Transaction sur le nœud de la demande : deux décisions simultanées sont sérialisées, la seconde est refusée.
  const { value: after } = await tx<RequestDoc>(deps.db, P.request(requestId), (cur) => {
    if (!cur) throw notFound("Demande introuvable.");
    before = cur;
    // Plusieurs actions partagent la cible « under_review » : l'action doit aussi correspondre à l'état de départ.
    if (input.action === "resume" && cur.status !== "paused") throw conflict(`Reprise impossible : la demande n'est pas en pause (${cur.status}).`);
    if (input.action === "start_review" && cur.status === "paused") throw conflict("La demande est en pause : utilisez « Reprendre ».");
    const check = checkTransition(cur.status, to, "curator", reason);
    if (!check.ok) throw conflict(check.error);
    const next: RequestDoc = { ...cur, status: to, version: cur.version + 1, updatedAt: now };
    if (input.action === "start_review") next.assigneeUid = p.uid;
    if (input.action === "pause") next.pause = { reason: input.reason!, kind: "hold", at: now };
    if (input.action === "request_info") {
      next.pause = { reason: input.question!, kind: "clarification", at: now };
      next.clarification = { question: input.question!, askedAt: now };
    }
    if (input.action === "resume") delete next.pause;
    if (input.action === "approve") {
      next.assigneeUid = cur.assigneeUid ?? p.uid;
      if (input.reason) next.decisionReason = input.reason;
    }
    if (input.action === "reject") next.decisionReason = input.reason!;
    return next;
  });
  const r = after as RequestDoc;
  const prev = before as unknown as RequestDoc;
  const v = r.version;
  const link = "/demande/suivi";
  const drafts: DraftWithSubject[] = [];
  const to_ = r.applicantUid;
  switch (input.action) {
    case "start_review":
      drafts.push({ type: "review_started", recipientUid: to_, dedupKey: `review_started:${requestId}:${v}`, title: "Votre dossier est examiné", body: "Un administrateur a pris votre demande en charge.", link });
      break;
    case "pause":
      drafts.push({ type: "request_paused", recipientUid: to_, dedupKey: `request_paused:${requestId}:${v}`, title: "Votre demande est en pause", body: `Motif : ${input.reason}`, link, important: true });
      break;
    case "request_info":
      drafts.push({ type: "info_requested", recipientUid: to_, dedupKey: `info_requested:${requestId}:${v}`, title: "Informations complémentaires demandées", body: input.question!, link, important: true });
      break;
    case "resume":
      drafts.push({ type: "request_resumed", recipientUid: to_, dedupKey: `request_resumed:${requestId}:${v}`, title: "Votre demande reprend", body: "L'examen de votre dossier reprend.", link });
      break;
    case "approve":
      drafts.push({ type: "request_approved", recipientUid: to_, dedupKey: `request_approved:${requestId}`, title: "Demande approuvée", body: "Félicitations : votre accréditation est approuvée. Votre espace Gardien est en cours d'activation.", link, important: true });
      break;
    case "reject":
      drafts.push({ type: "request_rejected", recipientUid: to_, dedupKey: `request_rejected:${requestId}`, title: "Demande refusée", body: `Motif : ${input.reason}`, link, important: true });
      break;
    default:
      break;
  }
  await logEvent(deps, requestId, {
    from: prev.status,
    to,
    actor: "curator",
    actorUid: p.uid,
    reason,
    note: input.action === "set_pending" ? "Dossier laissé en attente de décision" : undefined,
  });
  await audit(deps, {
    type: "request_decision",
    actorRole: "curator",
    actorRef: p.uid,
    requestId,
    detail: `${DECISION_LABEL[input.action] ?? input.action} (${prev.status} vers ${to}).`,
    dedup: `decision_${requestId}_${v}`,
  });
  if (input.action === "reject") await tx<Record<string, unknown>>(deps.db, P.user(r.applicantUid), (cur) => {
    const next = { ...(cur ?? {}), updatedAt: now };
    delete (next as Record<string, unknown>).activeRequestId;
    return next;
  });
  await notify(deps, drafts);
  if (input.action === "approve") {
    await provisionMembership(deps, requestId);
    return { status: ((await read<RequestDoc>(deps.db, P.request(requestId))) as RequestDoc).status };
  }
  return { status: to };
}

/** L'applicant répond à une demande d'informations : la demande reste en pause jusqu'à la reprise par l'administrateur. */
export async function respondToClarification(deps: Deps, p: Principal, requestId: string, response: string): Promise<void> {
  requirePermanent(p);
  const now = deps.now();
  const { value } = await tx<RequestDoc>(deps.db, P.request(requestId), (cur) => {
    if (!cur) throw notFound("Demande introuvable.");
    if (cur.applicantUid !== p.uid) throw forbidden("Cette demande ne vous appartient pas.");
    if (cur.status !== "paused" || !cur.clarification || cur.clarification.response) throw conflict("Aucune information n'est attendue pour le moment.");
    return { ...cur, clarification: { ...cur.clarification, response, respondedAt: now }, version: cur.version + 1, updatedAt: now };
  });
  const r = value as RequestDoc;
  await logEvent(deps, requestId, { from: "paused", to: "paused", actor: "applicant", actorUid: p.uid, note: "Réponse du candidat", reason: response });
  const targets = await reviewerRecipients(deps, r.assigneeUid);
  await notify(
    deps,
    toCurators(targets, { type: "info_response_received", dedupKey: `info_response:${requestId}:${r.version}`, title: "Réponse du candidat reçue", body: `${r.displayName} a répondu à votre demande d'informations.`, link: `/conservateur/demandes/${requestId}`, important: true }, r.applicantUid),
  );
}

// ── Activation (provisioning) idempotente ─────────────────────────────────────

export async function provisionMembership(deps: Deps, requestId: string): Promise<"active" | "failed" | "skipped"> {
  const now = deps.now();
  // Étape 1 : approved | provisioning_failed → provisioning (reprise si déjà provisioning)
  let proceed = false;
  let fromStatus: RequestStatus = "approved";
  await tx<RequestDoc>(deps.db, P.request(requestId), (cur) => {
    proceed = false;
    if (!cur) return cur as unknown as RequestDoc;
    fromStatus = cur.status;
    if (cur.status === "provisioning") {
      proceed = true;
      return cur;
    }
    if (cur.status !== "approved" && cur.status !== "provisioning_failed") return cur;
    proceed = true;
    const next = { ...cur, status: "provisioning" as const, version: cur.version + 1, updatedAt: now };
    delete next.provisioningError;
    return next;
  }).catch(() => null);
  if (!proceed) return "skipped";
  if ((fromStatus as RequestStatus) !== "provisioning") await logEvent(deps, requestId, { from: fromStatus, to: "provisioning", actor: "system", actorUid: null, note: "Activation de l'espace Gardien" });

  try {
    deps.faults?.provisioning?.(requestId);
    const r = (await read<RequestDoc>(deps.db, P.request(requestId))) as RequestDoc;
    if (r.status === "active") return "active";
    const existing = await read<MembershipDoc>(deps.db, P.membership(r.applicantUid));
    if (existing && existing.requestId !== requestId) throw conflict("Une adhésion existe déjà pour cette identité.");
    const accId = existing?.accreditationId ?? accreditationIdFrom(randomBytes(6));
    const permissions = [...CONTRIBUTOR_PERMISSIONS];
    if (!existing) {
      const m: MembershipDoc = { uid: r.applicantUid, accreditationId: accId, requestId, displayName: r.displayName, role: "contributor", permissions, collection: r.collection, status: "active", activatedAt: now };
      await createIfAbsent(deps.db, P.membership(r.applicantUid), m);
    }
    const curators = await curatorUids(deps);
    const recipients = await reviewerRecipients(deps, r.assigneeUid);
    // Le responsable est re-résolu ici : son compte a pu être créé après le dépôt de la demande.
    const managers = await managerUidsForRequest(deps, requestId);
    await createIfAbsent(deps.db, P.summary(requestId), {
      requestId,
      uid: r.applicantUid,
      accreditationId: accId,
      displayName: r.displayName,
      role: "Gardien du Futur",
      permissions,
      collection: r.collection,
      activatedAt: existing?.activatedAt ?? now,
      nextSteps: ["Ouvrez votre passeport de Gardien.", "Suivez le parcours d'accueil en 7 étapes.", "Créez votre première proposition pour le musée."],
      onboardingPath: "/espace/parcours",
      managerEmail: r.managerEmail,
      deliveredTo: [r.applicantUid, ...recipients, ...managers],
    });
    const summaryBody = `Identifiant ${accId} · rôle Gardien du Futur · ${permissions.length} permissions · collection ${r.collection}.`;
    await notify(deps, [
      { type: "contributor_activated", recipientUid: r.applicantUid, dedupKey: `contributor_activated:${requestId}`, title: "Bienvenue, Gardien du Futur", body: "Votre espace Gardien est actif. Découvrez votre passeport et suivez le parcours d'accueil.", link: "/espace", important: true },
      { type: "activation_summary", recipientUid: r.applicantUid, dedupKey: `activation_summary:${requestId}`, title: "Récapitulatif d'activation", body: summaryBody, link: "/espace/activation" },
      ...toCurators(recipients, { type: "activation_summary", dedupKey: `activation_summary:${requestId}`, title: `Activation : ${r.displayName}`, body: summaryBody, link: `/conservateur/demandes/${requestId}` }, r.applicantUid),
      ...managers.map((uid) => ({ ...managerActivationCopy({ requestId, displayName: r.displayName, accreditationId: accId, collection: r.collection, permissionCount: permissions.length }), recipientUid: uid, subjectUid: r.applicantUid })),
    ]);
    let activated = false;
    await tx<RequestDoc>(deps.db, P.request(requestId), (cur) => {
      activated = false;
      if (!cur || cur.status !== "provisioning") return cur as RequestDoc;
      activated = true;
      return { ...cur, status: "active", accreditationId: accId, version: cur.version + 1, updatedAt: deps.now() };
    });
    if (activated) await logEvent(deps, requestId, { from: "provisioning", to: "active", actor: "system", actorUid: null, note: "Espace Gardien activé" });
    return "active";
  } catch (e) {
    let failed = false;
    await tx<RequestDoc>(deps.db, P.request(requestId), (cur) => {
      failed = false;
      if (!cur || cur.status !== "provisioning") return cur as RequestDoc;
      failed = true;
      return { ...cur, status: "provisioning_failed", provisioningError: String((e as Error).message).slice(0, 200), version: cur.version + 1, updatedAt: deps.now() };
    }).catch(() => null);
    if (failed) await logEvent(deps, requestId, { from: "provisioning", to: "provisioning_failed", actor: "system", actorUid: null, visibility: "staff", note: "Échec d'activation (nouvelle tentative automatique)" });
    return "failed";
  }
}

export { multi };
