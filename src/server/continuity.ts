/**
 * Continuité du travail (serveur) : inventaire des responsabilités réelles, aperçu de départ en lecture seule
 * (Shadow Mode + tableau d'impact), transfert sécurisé, file de reprise, anti-oubli et escalade.
 *
 * Principes :
 *  - les responsabilités viennent des données réelles (propositions, demandes, index des responsables), jamais d'entités inventées ;
 *  - l'autorisation est appliquée ICI (et non par le client) : titulaire actuel ou administrateur ;
 *  - un transfert ne déplace jamais un mot de passe, un jeton ni un droit : il change une référence métier ;
 *  - la clôture n'attend jamais un transfert : ce qui reste passe en file de reprise APRÈS la révocation des droits.
 */
import {
  ACTIVE_REVIEW_STATUSES,
  CLOSURE_GUARANTEES,
  RESPONSIBILITY_LABEL,
  classifyRequest,
  continuityScore,
  countByKind,
  isActiveReview,
  isContributionOverdue,
  isOpenContribution,
  isResponsibilityKind,
  isTeamMemberOpen,
  pickBackup,
  responsibilityKey,
  transferDetail,
  type ContinuityScore,
  type Responsibility,
  type ResponsibilityKind,
} from "@/domain/continuity";
import { managerHandoverReceivedCopy, normalizeEmail } from "@/domain/manager";
import { P, arr } from "@/domain/paths";
import { REMINDER_OFFSETS, RETENTION_OPTIONS, retentionDeadline, validateClosureDate, type RetentionKey } from "@/domain/retention";
import { PERMISSION_LABEL, isCurator, type Principal } from "@/domain/roles";
import { audit, accreditationOf } from "./audit";
import { requireContributor, requirePermanent, requirePermission } from "./auth";
import type { Deps } from "./deps";
import { badRequest, conflict, forbidden, notFound } from "./errors";
import { notify, toCurators, type DraftWithSubject } from "./notify";
import { availableCurators, isReviewerAvailable, lookupUidByEmail } from "./recipients";
import { logEvent } from "./requests";
import { createIfAbsent, list, multi, read, tx, write } from "./rt";
import type { ContributionDoc, DepartureDoc, MembershipDoc, RecoveryItemDoc, RequestDoc, TransferDoc } from "./types";

// ── Inventaire (lecture seule) ────────────────────────────────────────────────

/** Responsabilités OUVERTES d'une personne, lues dans les données réelles. Aucune écriture. */
export async function inventory(deps: Deps, uid: string): Promise<Responsibility[]> {
  const out: Responsibility[] = [];

  const mine = (await read<Record<string, ContributionDoc>>(deps.db, P.contributionsOf(uid))) ?? {};
  for (const [id, c] of Object.entries(mine)) {
    if (isOpenContribution(c.status)) out.push({ key: responsibilityKey("contribution", id), kind: "contribution", refId: id, label: c.title, since: c.updatedAt });
  }

  const idx = (await read<Record<string, { applicantUid: string }>>(deps.db, P.managerIndexOf(uid))) ?? {};
  for (const requestId of Object.keys(idx)) {
    const r = await read<RequestDoc>(deps.db, P.request(requestId));
    if (!r || r.managerUid !== uid) continue;
    const m = await read<MembershipDoc>(deps.db, P.membership(r.applicantUid));
    if (isTeamMemberOpen(r.status, m?.status ?? null)) out.push({ key: responsibilityKey("team_member", requestId), kind: "team_member", refId: requestId, label: r.displayName, since: r.updatedAt });
  }

  const assigned = list<RequestDoc>((await deps.db.ref(P.requestsAll).orderByChild("assigneeUid").equalTo(uid).get()).val());
  for (const r of assigned) {
    if (isActiveReview(r.status)) out.push({ key: responsibilityKey("review_assignment", r.id), kind: "review_assignment", refId: r.id, label: r.displayName, since: r.updatedAt });
  }
  return out;
}

export async function reassignedCount(deps: Deps, fromUid: string): Promise<number> {
  return Object.keys((await deps.db.ref(P.transfersAll).orderByChild("fromUid").equalTo(fromUid).get()).val() ?? {}).length;
}

export async function continuityOf(deps: Deps, uid: string): Promise<{ items: Responsibility[]; score: ContinuityScore }> {
  const [items, done] = await Promise.all([inventory(deps, uid), reassignedCount(deps, uid)]);
  return { items, score: continuityScore(done, items.length) };
}

async function hasScheduledDeparture(deps: Deps, uid: string): Promise<boolean> {
  return (await read<DepartureDoc>(deps.db, P.departure(uid)))?.status === "scheduled";
}

/** Un successeur doit pouvoir porter la responsabilité : compte actif et pas lui-même sur le départ. */
async function memberAvailable(deps: Deps, uid: string): Promise<boolean> {
  const m = await read<MembershipDoc>(deps.db, P.membership(uid));
  return !!m && m.status === "active" && !(await hasScheduledDeparture(deps, uid));
}

export interface SuccessorOption {
  /** Valeur à renvoyer à l'API : numéro d'accréditation (Gardien) ou identifiant interne (administrateur). */
  ref: string;
  label: string;
}

/**
 * Successeurs possibles. Pour une proposition : numéros d'accréditation (pseudonymes), jamais de nom.
 * Pour une demande à instruire : administrateurs disponibles. Pour un rattachement d'équipe : saisie d'une adresse e-mail.
 */
export async function eligibleSuccessors(deps: Deps, kind: ResponsibilityKind, fromUid: string): Promise<SuccessorOption[]> {
  if (kind === "contribution") {
    const all = list<MembershipDoc>(await read<Record<string, MembershipDoc>>(deps.db, P.membershipsAll));
    const out: SuccessorOption[] = [];
    for (const m of all) {
      if (m.id === fromUid || m.status !== "active") continue;
      if (await hasScheduledDeparture(deps, m.id)) continue;
      out.push({ ref: m.accreditationId, label: m.accreditationId });
    }
    return out.sort((a, b) => a.ref.localeCompare(b.ref));
  }
  if (kind === "review_assignment") {
    const staff = (await read<Record<string, { displayName?: string }>>(deps.db, P.staffAll)) ?? {};
    const out: SuccessorOption[] = [];
    for (const [uid, s] of Object.entries(staff)) {
      if (uid === fromUid || !(await isReviewerAvailable(deps, uid)) || (await hasScheduledDeparture(deps, uid))) continue;
      out.push({ ref: uid, label: s.displayName || "Administrateur" });
    }
    return out;
  }
  return [];
}

// ── Shadow Mode + tableau d'impact : l'aperçu du départ, STRICTEMENT en lecture seule ───────────────

export interface ImpactItem extends Responsibility {
  /** Nombre de successeurs disponibles ; null = désignation libre (adresse e-mail). */
  successors: number | null;
}

export interface DepartureImpact {
  readOnly: true;
  subject: { accreditationId: string; displayName: string | null; collection: string; activatedAt: number };
  closure: {
    closureAt: number;
    retention: RetentionKey;
    retentionLabel: string;
    valid: boolean;
    error: string | null;
    retentionUntil: number;
    reminders: { key: string; label: string; at: number }[];
  };
  access: { revoked: string[]; loginAccount: string };
  data: { contributionsToDelete: number; contributionsToAnonymize: number; requests: number; notifications: number; mailbox: number; teamMembers: number };
  responsibilities: { items: ImpactItem[]; byKind: Record<ResponsibilityKind, number> };
  continuity: ContinuityScore;
  guarantees: readonly string[];
}

export interface ImpactInput {
  closureAt?: number;
  retention?: RetentionKey;
}

/**
 * Aperçu des conséquences d'un départ AVANT toute modification. N'appelle ni `notify`, ni `syncManager`, ni aucune
 * écriture : un test compare la base avant et après. Utilisable par le Gardien (pour lui-même) ou un administrateur.
 */
export async function simulateDeparture(deps: Deps, p: Principal, targetUid: string | undefined, input: ImpactInput = {}): Promise<DepartureImpact> {
  requirePermanent(p);
  const uid = targetUid ?? p.uid;
  const staffView = uid !== p.uid;
  if (staffView) {
    if (!isCurator(p)) throw forbidden("Réservé aux administrateurs.");
  } else if (!isCurator(p)) requirePermission(p, "membership:schedule_departure");
  const m = await read<MembershipDoc>(deps.db, P.membership(uid));
  if (!m) throw notFound("Adhésion introuvable.");
  if (m.status !== "active") throw conflict("L'adhésion est déjà clôturée : l'aperçu n'a plus d'objet.");

  const now = deps.now();
  const retention: RetentionKey = input.retention && RETENTION_OPTIONS[input.retention] ? input.retention : "standard";
  const closureAt = Number.isFinite(input.closureAt) ? (input.closureAt as number) : now + 7 * 86_400_000;
  const v = validateClosureDate(closureAt, now, deps.closureWindow);

  const [{ items, score }, contribs, reqSnap, notifs, mails] = await Promise.all([
    continuityOf(deps, uid),
    read<Record<string, ContributionDoc>>(deps.db, P.contributionsOf(uid)),
    deps.db.ref(P.requestsAll).orderByChild("applicantUid").equalTo(uid).get(),
    read<Record<string, unknown>>(deps.db, P.notificationsOf(uid)),
    read<Record<string, unknown>>(deps.db, P.mailbox(uid)),
  ]);

  const impactItems: ImpactItem[] = [];
  const successorCache = new Map<ResponsibilityKind, number | null>();
  for (const it of items) {
    if (!successorCache.has(it.kind)) successorCache.set(it.kind, it.kind === "team_member" ? null : (await eligibleSuccessors(deps, it.kind, uid)).length);
    impactItems.push({ ...it, successors: successorCache.get(it.kind) ?? null });
  }

  const all = Object.values(contribs ?? {});
  const approved = all.filter((c) => c.status === "approved").length;
  const byKind = countByKind(items);

  return {
    readOnly: true,
    subject: { accreditationId: m.accreditationId, displayName: staffView ? m.displayName : null, collection: m.collection, activatedAt: m.activatedAt },
    closure: {
      closureAt,
      retention,
      retentionLabel: RETENTION_OPTIONS[retention].label,
      valid: v.ok,
      error: v.ok ? null : v.error,
      retentionUntil: retentionDeadline(closureAt, retention),
      reminders: REMINDER_OFFSETS.map((r) => ({ key: r.key, label: r.label, at: closureAt - r.ms })),
    },
    access: {
      revoked: arr(m.permissions).map((k) => PERMISSION_LABEL[k] ?? k),
      loginAccount:
        deps.ownership === "exclusive"
          ? "Le compte de connexion est désactivé à la clôture, puis supprimé à l'effacement."
          : "Le compte de connexion reste utilisable pour le musée : seuls les droits de Gardien sont retirés.",
    },
    data: {
      contributionsToDelete: all.length - approved,
      contributionsToAnonymize: approved,
      requests: Object.keys(reqSnap.val() ?? {}).length,
      notifications: Object.keys(notifs ?? {}).length,
      mailbox: Object.keys(mails ?? {}).length,
      teamMembers: byKind.team_member,
    },
    responsibilities: { items: impactItems, byKind },
    continuity: score,
    guarantees: CLOSURE_GUARANTEES,
  };
}

// ── Transfert de responsabilité ───────────────────────────────────────────────

export interface TransferInput {
  kind: string;
  refId: string;
  /** Numéro d'accréditation (proposition), adresse e-mail (rattachement d'équipe) ou identifiant d'administrateur (demande). */
  to: string;
  confirm: boolean;
}

interface Resolved {
  ownerUid: string;
  toUid: string;
  toRef?: string;
}

async function memberByAccreditation(deps: Deps, accreditationId: string): Promise<(MembershipDoc & { id: string }) | null> {
  const all = list<MembershipDoc>(await read<Record<string, MembershipDoc>>(deps.db, P.membershipsAll));
  return all.find((m) => m.accreditationId === accreditationId.trim().toUpperCase()) ?? null;
}

export async function transferResponsibility(deps: Deps, p: Principal, input: TransferInput): Promise<{ transferId: string }> {
  requirePermanent(p);
  if (input.confirm !== true) throw badRequest("Confirmez explicitement le transfert.");
  if (!isResponsibilityKind(input.kind)) throw badRequest("Type de responsabilité inconnu.");
  const kind = input.kind;
  const curator = isCurator(p);
  if (!curator) requireContributor(p);
  const refId = input.refId;
  const now = deps.now();

  // 1. Titulaire ACTUEL, lu dans la base (jamais fourni par le client), et état encore ouvert.
  let ownerUid: string | null = null;
  let request: RequestDoc | null = null;
  let contribution: ContributionDoc | null = null;
  if (kind === "contribution") {
    ownerUid = await read<string>(deps.db, P.contributionIndex(refId));
    if (ownerUid) contribution = await read<ContributionDoc>(deps.db, P.contribution(ownerUid, refId));
    if (!contribution) throw notFound("Proposition introuvable.");
    if (!isOpenContribution(contribution.status)) throw conflict("Cette proposition n'est plus en cours : il n'y a rien à transférer.");
  } else {
    request = await read<RequestDoc>(deps.db, P.request(refId));
    if (!request) throw notFound("Demande introuvable.");
    if (kind === "team_member") {
      ownerUid = request.managerUid ?? null;
      const m = await read<MembershipDoc>(deps.db, P.membership(request.applicantUid));
      if (!isTeamMemberOpen(request.status, m?.status ?? null)) throw conflict("Ce rattachement n'est plus ouvert.");
    } else {
      ownerUid = request.assigneeUid ?? null;
      if (!isActiveReview(request.status)) throw conflict("Cette demande n'est plus en cours d'instruction.");
    }
  }
  if (!ownerUid) throw conflict("Aucun titulaire actuel : rien à transférer.");

  // 2. Autorisation : le titulaire lui-même (Gardien actif) ou un administrateur. Jamais un tiers.
  if (!curator && ownerUid !== p.uid) throw forbidden("Cette responsabilité ne vous appartient pas.");
  if (kind === "review_assignment" && !curator) throw forbidden("Réservé aux administrateurs.");

  // 3. Successeur autorisé et disponible.
  const target = await resolveSuccessor(deps, kind, input.to, ownerUid, request);

  // 4. Exécution (références métier seulement : aucun droit, secret ni jeton ne bouge).
  const fromRef = (await accreditationOf(deps, ownerUid)) ?? undefined;
  if (kind === "contribution") await moveContribution(deps, ownerUid, target, refId, now);
  else if (kind === "team_member") await moveManager(deps, ownerUid, target, request!, now);
  else await moveAssignee(deps, p, ownerUid, target, request!, now);

  // 5. Trace (opérationnelle) et audit (pseudonyme).
  const by = curator ? ("curator" as const) : ("member" as const);
  const transferId = deps.db.ref(P.transfersAll).push().key!;
  const rec: TransferDoc = { id: transferId, kind, refId, fromUid: ownerUid, toUid: target.toUid, by, byUid: p.uid, at: now };
  if (fromRef) rec.fromRef = fromRef;
  if (target.toRef) rec.toRef = target.toRef;
  await write(deps.db, P.transfer(transferId), rec);
  const fromLabel = fromRef ?? "un administrateur";
  const toLabel = target.toRef ?? (kind === "review_assignment" ? "un autre administrateur" : "un responsable désigné");
  await audit(deps, {
    type: "responsibility_transferred",
    actorRole: curator ? "curator" : "member",
    actorRef: curator ? p.uid : (await accreditationOf(deps, p.uid)) ?? undefined,
    subjectRef: fromRef,
    requestId: request?.id,
    detail: transferDetail(kind, fromLabel, toLabel, by),
    dedup: `transfer_${transferId}`,
  });
  await resolveRecovery(deps, kind, refId, "transferred");

  // 6. Notifications : le successeur, l'ancien titulaire (si ce n'est pas lui qui agit) et, pour une équipe, la personne concernée.
  const drafts: DraftWithSubject[] = [];
  if (kind === "team_member") {
    drafts.push({ ...managerHandoverReceivedCopy({ requestId: refId, displayName: request!.displayName }), recipientUid: target.toUid, subjectUid: request!.applicantUid });
    drafts.push({
      type: "responsibility_transferred",
      recipientUid: request!.applicantUid,
      dedupKey: `responsibility_transferred:${transferId}`,
      title: "Un nouveau responsable a été désigné",
      body: "La personne qui vous suivait a été remplacée. Elle reste en lecture seule : elle ne décide de rien.",
      link: request!.status === "active" ? "/espace" : "/demande/suivi",
    });
  } else {
    drafts.push({
      type: "responsibility_received",
      recipientUid: target.toUid,
      dedupKey: `responsibility_received:${transferId}`,
      title: "Une responsabilité vous a été confiée",
      body: kind === "contribution" ? `La proposition « ${contribution!.title} » est désormais la vôtre. Vos propres droits n'ont pas changé.` : `La demande de ${request!.displayName} vous est confiée : vous en êtes le référent.`,
      link: kind === "contribution" ? `/espace/contributions/${refId}` : `/conservateur/demandes/${refId}`,
      important: true,
    });
  }
  if (ownerUid !== p.uid) {
    drafts.push({
      type: "responsibility_transferred",
      recipientUid: ownerUid,
      dedupKey: `responsibility_transferred_owner:${transferId}`,
      title: "Une de vos responsabilités a été réaffectée",
      body: `${RESPONSIBILITY_LABEL[kind]} : un administrateur l'a confiée à quelqu'un d'autre.`,
      link: curator && kind === "review_assignment" ? "/conservateur" : "/espace",
    });
  }
  await notify(deps, drafts);
  return { transferId };
}

async function resolveSuccessor(deps: Deps, kind: ResponsibilityKind, to: string, ownerUid: string, request: RequestDoc | null): Promise<Resolved> {
  const ref = (to ?? "").trim();
  if (!ref) throw badRequest("Désignez le successeur.");
  if (kind === "contribution") {
    const m = await memberByAccreditation(deps, ref);
    if (!m) throw notFound("Aucun Gardien avec ce numéro d'accréditation.");
    if (m.id === ownerUid) throw badRequest("Le successeur doit être une autre personne.");
    if (!(await memberAvailable(deps, m.id))) throw conflict("Ce Gardien n'est pas disponible (adhésion close ou départ programmé) : choisissez-en un autre.");
    return { ownerUid, toUid: m.id, toRef: m.accreditationId };
  }
  if (kind === "team_member") {
    const email = normalizeEmail(ref);
    const uid = await lookupUidByEmail(deps, email);
    if (!uid) throw notFound("Aucun compte n'existe pour cette adresse : la personne doit d'abord créer son compte.");
    if (uid === ownerUid) throw badRequest("Le successeur doit être une autre personne.");
    if (uid === request!.applicantUid) throw badRequest("Une personne ne peut pas être son propre responsable.");
    const m = await read<MembershipDoc>(deps.db, P.membership(uid));
    if (m && !(await memberAvailable(deps, uid))) throw conflict("Cette personne n'est pas disponible (adhésion close ou départ programmé).");
    return { ownerUid, toUid: uid, toRef: m?.accreditationId };
  }
  // review_assignment : un administrateur disponible, autre que le titulaire.
  if (ref === ownerUid) throw badRequest("Le successeur doit être une autre personne.");
  if (!(await isReviewerAvailable(deps, ref))) throw conflict("Cet administrateur n'est pas disponible.");
  if (await hasScheduledDeparture(deps, ref)) throw conflict("Cet administrateur a lui-même un départ programmé.");
  return { ownerUid, toUid: ref, toRef: (await accreditationOf(deps, ref)) ?? undefined };
}

async function moveContribution(deps: Deps, from: string, to: Resolved, id: string, now: number) {
  let moved: ContributionDoc | null = null;
  // Retrait atomique de l'ancienne place : deux transferts simultanés ne dupliquent jamais la proposition.
  await tx<ContributionDoc>(deps.db, P.contribution(from, id), (cur) => {
    if (!cur) throw notFound("Proposition introuvable.");
    if (!isOpenContribution(cur.status)) throw conflict("Cette proposition n'est plus en cours.");
    moved = cur;
    return null as unknown as ContributionDoc;
  });
  const doc = moved as unknown as ContributionDoc;
  try {
    await multi(deps.db, {
      [P.contribution(to.toUid, id)]: { ...doc, authorUid: to.toUid, authorAlias: to.toRef ?? doc.authorAlias, updatedAt: now },
      [P.contributionIndex(id)]: to.toUid,
    });
  } catch (e) {
    await write(deps.db, P.contribution(from, id), doc); // jamais de perte : on remet la proposition à sa place
    throw e;
  }
}

async function moveManager(deps: Deps, from: string, to: Resolved, r: RequestDoc, now: number) {
  const email = (await deps.auth.getUser(to.toUid)).email;
  if (!email) throw conflict("Le successeur n'a pas d'adresse e-mail : un compte permanent est requis.");
  await tx<RequestDoc>(deps.db, P.request(r.id), (cur) => {
    if (!cur) throw notFound("Demande introuvable.");
    if (cur.managerUid !== from) throw conflict("Le responsable a changé entre-temps : rechargez.");
    return { ...cur, managerEmail: normalizeEmail(email), managerUid: to.toUid };
  });
  await multi(deps.db, {
    [P.managerIndexEntry(from, r.id)]: null,
    [P.managerIndexEntry(to.toUid, r.id)]: { applicantUid: r.applicantUid, at: now },
  });
}

async function moveAssignee(deps: Deps, p: Principal, from: string, to: Resolved, r: RequestDoc, now: number) {
  const { value } = await tx<RequestDoc>(deps.db, P.request(r.id), (cur) => {
    if (!cur) throw notFound("Demande introuvable.");
    if (cur.assigneeUid !== from || !isActiveReview(cur.status)) throw conflict("La demande a changé entre-temps : rechargez.");
    // Nouveau référent = nouveau délai d'attente (l'anti-oubli repart de zéro pour lui).
    return { ...cur, assigneeUid: to.toUid, updatedAt: now };
  });
  const after = value as RequestDoc;
  await logEvent(deps, r.id, { from: after.status, to: after.status, actor: "curator", actorUid: p.uid, note: "Référent changé", visibility: "staff" });
}

// ── File de reprise ───────────────────────────────────────────────────────────

export function recoveryItemId(ownerRef: string, kind: ResponsibilityKind, refId: string): string {
  return `${ownerRef}__${kind}__${refId}`.replace(/[^A-Za-z0-9_-]/g, "_");
}

/**
 * Appelée APRÈS la révocation des droits : les responsabilités non transférées passent en file de reprise pour un
 * administrateur. Ne lève jamais et ne conditionne jamais la clôture (elle est déjà faite).
 */
export async function enqueueRecovery(deps: Deps, uid: string, ownerRef: string, closureAt: number): Promise<{ queued: number; score: ContinuityScore }> {
  const { items, score } = await continuityOf(deps, uid);
  let queued = 0;
  for (const it of items) {
    const id = recoveryItemId(ownerRef, it.kind, it.refId);
    const doc: RecoveryItemDoc = { id, kind: it.kind, refId: it.refId, ownerRef, ownerUid: uid, label: it.label, queuedAt: deps.now(), status: "open" };
    if (await createIfAbsent(deps.db, P.recovery(id), doc)) queued++;
  }
  if (queued > 0) {
    const cur = await availableCurators(deps);
    await notify(
      deps,
      toCurators(cur, {
        type: "recovery_queued",
        dedupKey: `recovery_queued:${ownerRef}:${closureAt}`,
        title: `File de reprise : ${queued} responsabilité(s) sans titulaire`,
        body: `${ownerRef} est clôturé : ${queued} responsabilité(s) n'ont pas été transférées. Réaffectez-les dans la file de reprise.`,
        link: "/conservateur/continuite",
        important: true,
      }),
    );
    await audit(deps, { type: "recovery_queued", actorRole: "system", subjectRef: ownerRef, detail: `${queued} responsabilité(s) non transférée(s) à la clôture, placées en file de reprise (la clôture n'a pas été retardée).`, dedup: `recovery_${ownerRef}_${closureAt}` });
  }
  return { queued, score };
}

/** Marque comme résolue toute entrée ouverte de la file qui correspond à cette responsabilité. */
export async function resolveRecovery(deps: Deps, kind: ResponsibilityKind, refId: string, how: "transferred" | "escalated"): Promise<number> {
  const open = list<RecoveryItemDoc>((await deps.db.ref(P.recoveryAll).orderByChild("status").equalTo("open").get()).val());
  let n = 0;
  for (const it of open) {
    if (it.kind !== kind || it.refId !== refId) continue;
    await multi(deps.db, { [`${P.recovery(it.id)}/status`]: "resolved", [`${P.recovery(it.id)}/resolvedAt`]: deps.now(), [`${P.recovery(it.id)}/ownerUid`]: null, [`${P.recovery(it.id)}/label`]: null });
    await audit(deps, { type: "recovery_resolved", actorRole: how === "escalated" ? "system" : "curator", subjectRef: it.ownerRef, detail: how === "escalated" ? "Reprise automatique : la demande a été confiée à un administrateur suppléant." : "Reprise : la responsabilité a été réaffectée par transfert.", dedup: `recovery_resolved_${it.id}` });
    n++;
  }
  return n;
}

/** Nettoyage à l'effacement du titulaire : plus aucune donnée opérationnelle le concernant. */
export async function purgeContinuityOf(deps: Deps, uid: string): Promise<{ reassigned: number; expired: number }> {
  const updates: Record<string, unknown> = {};
  let reassigned = 0;
  for (const field of ["fromUid", "toUid"] as const) {
    const snap = (await deps.db.ref(P.transfersAll).orderByChild(field).equalTo(uid).get()).val() as Record<string, unknown> | null;
    for (const id of Object.keys(snap ?? {})) {
      if (updates[P.transfer(id)] === null) continue;
      updates[P.transfer(id)] = null;
      if (field === "fromUid") reassigned++;
    }
  }
  let expired = 0;
  const items = list<RecoveryItemDoc>(await read<Record<string, RecoveryItemDoc>>(deps.db, P.recoveryAll));
  for (const it of items) {
    if (it.ownerUid !== uid) continue;
    if (it.status === "open") {
      updates[`${P.recovery(it.id)}/status`] = "expired";
      expired++;
    }
    updates[`${P.recovery(it.id)}/ownerUid`] = null;
    updates[`${P.recovery(it.id)}/label`] = null;
  }
  if (Object.keys(updates).length) await multi(deps.db, updates);
  return { reassigned, expired };
}

// ── Anti-oubli et escalade automatique ────────────────────────────────────────

export interface OverdueReport {
  reminders: number;
  escalations: number;
}

const WATCHED: RequestDoc["status"][] = ["submitted", "under_review", "pending_decision", "paused"];

/**
 * Détecte les étapes en retard et prévient l'acteur responsable (rappel). Au-delà du second seuil, ou si le
 * référent n'est plus disponible, escalade vers un administrateur suppléant (le moins chargé, déterministe).
 * Idempotent : clés de déduplication par demande, version et référent.
 */
export async function watchOverdue(deps: Deps): Promise<OverdueReport> {
  const report: OverdueReport = { reminders: 0, escalations: 0 };
  const now = deps.now();
  const avail = await availableCurators(deps);
  const availability = new Map<string, boolean>();
  const isAvail = async (uid: string) => {
    if (!availability.has(uid)) availability.set(uid, await isReviewerAvailable(deps, uid));
    return availability.get(uid)!;
  };

  const requests: RequestDoc[] = [];
  for (const st of WATCHED) requests.push(...list<RequestDoc>((await deps.db.ref(P.requestsAll).orderByChild("status").equalTo(st).get()).val()));
  const load = new Map<string, number>();
  for (const r of requests) if (r.assigneeUid && ACTIVE_REVIEW_STATUSES.includes(r.status)) load.set(r.assigneeUid, (load.get(r.assigneeUid) ?? 0) + 1);

  for (const r of requests) {
    const assigneeOk = r.assigneeUid ? await isAvail(r.assigneeUid) : true;
    const verdict = classifyRequest(r, now, assigneeOk);
    if (verdict.level === "none") continue;
    const days = Math.floor(verdict.ageMs / 86_400_000);

    if (verdict.level === "reminder") {
      let recipients: string[];
      let dedup: string;
      let title: string;
      let body: string;
      let link: string;
      if (verdict.target === "applicant") {
        recipients = [r.applicantUid];
        dedup = `overdue:${r.id}:clar:${r.clarification?.askedAt ?? 0}`;
        title = "Une information vous est demandée";
        body = "Votre demande est en pause : répondez à la question posée pour qu'un administrateur puisse la reprendre.";
        link = "/demande/suivi";
      } else {
        recipients = verdict.target === "assignee" ? [r.assigneeUid!] : avail.length ? avail : [];
        dedup = `overdue:${r.id}:${r.version}:${r.assigneeUid ?? "none"}:reminder`;
        title = "Rappel : une demande attend une décision";
        body = `${verdict.reason} (${days} jour(s)). La demande de ${r.displayName} attend une action.`;
        link = `/conservateur/demandes/${r.id}`;
      }
      const created = await notify(deps, recipients.map((recipientUid) => ({ type: "continuity_overdue" as const, recipientUid, dedupKey: dedup, title, body, link, important: true, subjectUid: verdict.target === "applicant" ? undefined : r.applicantUid })));
      if (created > 0) {
        report.reminders += created;
        await audit(deps, { type: "overdue_reminder", actorRole: "system", requestId: r.id, detail: `${verdict.reason} : rappel envoyé (${days} jour(s)).`, dedup: dedup.replace(/:/g, "_") });
      }
      continue;
    }

    // Escalade
    if (verdict.target === "assignee" && r.assigneeUid) {
      const candidates = avail.filter((u) => u !== r.assigneeUid);
      const checked: { uid: string; load: number }[] = [];
      for (const u of candidates) if (!(await hasScheduledDeparture(deps, u))) checked.push({ uid: u, load: load.get(u) ?? 0 });
      const backup = pickBackup(checked, r.assigneeUid);
      if (backup) {
        let done = false;
        const prevAssignee = r.assigneeUid;
        await tx<RequestDoc>(deps.db, P.request(r.id), (cur) => {
          done = false;
          if (!cur || cur.assigneeUid !== prevAssignee || cur.version !== r.version || !ACTIVE_REVIEW_STATUSES.includes(cur.status)) return cur as RequestDoc;
          done = true;
          return { ...cur, assigneeUid: backup, escalatedAt: now, escalatedFrom: prevAssignee, updatedAt: now };
        });
        if (!done) continue;
        load.set(backup, (load.get(backup) ?? 0) + 1);
        report.escalations++;
        await logEvent(deps, r.id, { from: r.status, to: r.status, actor: "system", actorUid: null, note: "Escalade automatique : nouveau référent", visibility: "staff" });
        const drafts: DraftWithSubject[] = [
          { type: "continuity_escalated", recipientUid: backup, dedupKey: `escalated:${r.id}:${r.version}:${backup}`, title: "Escalade : une demande vous est confiée", body: `${verdict.reason}. La demande de ${r.displayName} vous est confiée en suppléance.`, link: `/conservateur/demandes/${r.id}`, important: true, subjectUid: r.applicantUid },
        ];
        if (assigneeOk) drafts.push({ type: "continuity_escalated", recipientUid: prevAssignee, dedupKey: `escalated_from:${r.id}:${r.version}:${prevAssignee}`, title: "Une de vos demandes a été confiée à un suppléant", body: `${verdict.reason}. Un autre administrateur a repris la demande de ${r.displayName}.`, link: "/conservateur" });
        await notify(deps, drafts);
        await audit(deps, { type: "escalation", actorRole: "system", requestId: r.id, detail: `${verdict.reason} : la demande est passée à un administrateur suppléant (le moins chargé).`, dedup: `escalation_${r.id}_${r.version}_${backup}` });
        await resolveRecovery(deps, "review_assignment", r.id, "escalated");
        continue;
      }
    }
    // Pas de suppléant, ou demande sans référent : tous les administrateurs disponibles sont alertés.
    const everyone = avail.length ? avail : [];
    const created = await notify(deps, everyone.map((recipientUid) => ({ type: "continuity_escalated" as const, recipientUid, dedupKey: `escalated_all:${r.id}:${r.version}:${r.assigneeUid ?? "none"}`, title: "Escalade : une demande reste sans décision", body: `${verdict.reason} (${days} jour(s)). La demande de ${r.displayName} n'a pas de suppléant disponible : un administrateur doit la prendre.`, link: `/conservateur/demandes/${r.id}`, important: true, subjectUid: r.applicantUid })));
    if (created > 0) {
      report.escalations++;
      await audit(deps, { type: "escalation", actorRole: "system", requestId: r.id, detail: `${verdict.reason} : tous les administrateurs disponibles sont alertés (aucun suppléant désigné automatiquement).`, dedup: `escalation_all_${r.id}_${r.version}_${r.assigneeUid ?? "none"}` });
    }
  }

  // Propositions soumises mais jamais examinées.
  const all = (await read<Record<string, Record<string, ContributionDoc>>>(deps.db, P.contributionsAll)) ?? {};
  for (const byAuthor of Object.values(all)) {
    for (const c of Object.values(byAuthor)) {
      if (!isContributionOverdue(c.status, c.submittedAt, now)) continue;
      const dedup = `contribution_overdue:${c.id}:${c.submittedAt}`;
      const created = await notify(deps, avail.map((recipientUid) => ({ type: "continuity_overdue" as const, recipientUid, dedupKey: dedup, title: "Rappel : une proposition attend un examen", body: `Une proposition soumise depuis plus de 5 jours n'a pas été examinée.`, link: "/conservateur/contributions", important: true, subjectUid: c.authorUid })));
      if (created > 0) {
        report.reminders += created;
        await audit(deps, { type: "overdue_reminder", actorRole: "system", detail: "Proposition soumise sans examen depuis plus de 5 jours : rappel aux administrateurs.", dedup: dedup.replace(/:/g, "_") });
      }
    }
  }
  return report;
}

/** Utilisé par les rappels de départ : nombre de responsabilités encore ouvertes (lecture seule). */
export async function openResponsibilityCount(deps: Deps, uid: string): Promise<number> {
  return (await inventory(deps, uid)).length;
}
