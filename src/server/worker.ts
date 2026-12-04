import { randomUUID } from "node:crypto";
import { DEPARTURE_REMINDER_COPY } from "@/domain/notifications";
import { P, arr } from "@/domain/paths";
import { REMINDER_OFFSETS, RETENTION_OPTIONS, dueReminders, retentionDeadline } from "@/domain/retention";
import type { Deps } from "./deps";
import { curatorUids, notify, toCurators } from "./notify";
import { managerClosureCopy, managerReminderCopy } from "@/domain/manager";
import { managerContextForMember } from "./recipients";
import { audit } from "./audit";
import { enqueueRecovery, openResponsibilityCount, purgeContinuityOf, watchOverdue } from "./continuity";
import { provisionMembership } from "./requests";
import { list, multi, read, tx, write } from "./rt";
import type { ContributionDoc, DepartureDoc, MembershipDoc, RequestDoc } from "./types";

export interface TickReport {
  skipped?: boolean;
  provisioned: number;
  remindersSent: number;
  closures: number;
  cleanups: number;
  /** Anti-oubli : rappels d'étapes en retard, escalades automatiques, responsabilités passées en file de reprise. */
  overdueReminders: number;
  escalations: number;
  recoveryQueued: number;
  errors: string[];
}

const LEASE_MS = 60_000;
const STUCK_PROVISIONING_MS = 30_000;
export const ANONYMOUS_AUTHOR = "Ancien·ne Gardien·ne";

async function acquireLease(deps: Deps, owner: string): Promise<boolean> {
  const res = await deps.db.ref(P.system("worker_lock")).transaction((cur: { owner?: string; until?: number } | null) => {
    if (cur && Number(cur.until ?? 0) > Date.now() && cur.owner !== owner) return undefined;
    return { owner, until: Date.now() + LEASE_MS };
  });
  return res.committed;
}
async function releaseLease(deps: Deps, owner: string) {
  // Pas de transaction : le SDK y propose d'abord `null` (cache vide), ce qui annulait la libération et laissait le verrou 60 s.
  const ref = deps.db.ref(P.system("worker_lock"));
  const cur = (await ref.get()).val() as { owner?: string } | null;
  if (cur?.owner === owner) await ref.set({ owner: "", until: 0 });
}

/**
 * Passage du worker : TOUTES les opérations sont idempotentes et rejouables.
 * Appelé par la Cloud Function planifiée, par /api/worker/tick (Cloud Scheduler) et par les tests : un seul code.
 */
export async function runWorkerTick(deps: Deps): Promise<TickReport> {
  const owner = randomUUID();
  const report: TickReport = { provisioned: 0, remindersSent: 0, closures: 0, cleanups: 0, overdueReminders: 0, escalations: 0, recoveryQueued: 0, errors: [] };
  if (!(await acquireLease(deps, owner))) return { ...report, skipped: true };
  try {
    await step(report, () => retryProvisioning(deps, report));
    await step(report, () => sendReminders(deps, report));
    await step(report, () => executeClosures(deps, report));
    // Après les clôtures : les demandes d'un référent qui vient de partir sont escaladées dans le même passage.
    await step(report, async () => {
      const o = await watchOverdue(deps);
      report.overdueReminders += o.reminders;
      report.escalations += o.escalations;
    });
    await step(report, () => cleanupExpired(deps, report));
  } finally {
    await releaseLease(deps, owner);
  }
  return report;
}

async function step(report: TickReport, fn: () => Promise<void>) {
  try {
    await fn();
  } catch (e) {
    report.errors.push(String((e as Error).message).slice(0, 200));
  }
}

async function byStatus<T>(deps: Deps, base: string, status: string): Promise<(T & { id: string })[]> {
  const snap = await deps.db.ref(base).orderByChild("status").equalTo(status).get();
  const rows = list<T>(snap.val());
  return base === P.departuresAll && deps.onlyUids ? rows.filter((r) => deps.onlyUids!.includes(r.id)) : rows;
}

async function retryProvisioning(deps: Deps, report: TickReport) {
  for (const status of ["approved", "provisioning", "provisioning_failed"]) {
    for (const r of await byStatus<RequestDoc>(deps, P.requestsAll, status)) {
      if (r.status === "provisioning" && deps.now() - (r.updatedAt ?? 0) < STUCK_PROVISIONING_MS) continue;
      if ((await provisionMembership(deps, r.id)) === "active") report.provisioned++;
    }
  }
}

async function sendReminders(deps: Deps, report: TickReport) {
  for (const dep of await byStatus<DepartureDoc>(deps, P.departuresAll, "scheduled")) {
    const sent = arr(dep.remindersSent);
    const due = dueReminders(dep.closureAt, deps.now()).filter((k) => !sent.includes(k));
    if (due.length === 0) continue;
    const key = due[due.length - 1]!; // un seul rappel (le plus proche) par passage
    const label = REMINDER_OFFSETS.find((r) => r.key === key)!.label;
    const when = DEPARTURE_REMINDER_COPY[key] ?? label;
    const curators = await curatorUids(deps);
    const mgr = await managerContextForMember(deps, dep.id);
    // Continuité : le rappel dit aussi ce qui reste à transférer (lecture seule).
    const open = await openResponsibilityCount(deps, dep.id);
    const mine = open > 0 ? ` Il vous reste ${open} responsabilité(s) à transférer : prévisualisez votre départ.` : "";
    const theirs = open > 0 ? ` ${open} responsabilité(s) ne sont pas encore transférées.` : "";
    // Notifications idempotentes d'abord, puis marquage : un plantage entre les deux ne crée jamais de doublon.
    report.remindersSent += await notify(deps, [
      { type: "departure_reminder", recipientUid: dep.id, dedupKey: `departure_reminder:${key}:${dep.closureAt}`, title: `Rappel : votre mission se termine ${when}`, body: `Pensez à finaliser vos propositions. Vous pouvez encore annuler votre départ.${mine}`, link: "/espace/depart", important: true },
      ...toCurators(curators, { type: "departure_reminder", dedupKey: `departure_reminder:${dep.id}:${key}:${dep.closureAt}`, title: `Clôture imminente : ${dep.accreditationId}`, body: `L'adhésion ${dep.accreditationId} sera clôturée ${when}.${theirs}`, link: "/conservateur/membres" }, dep.id),
      ...mgr.uids.map((recipientUid) => { const c = managerReminderCopy({ uid: dep.id, displayName: mgr.displayName, key, when, closureAt: dep.closureAt }); return { ...c, body: c.body + theirs, recipientUid, subjectUid: dep.id }; }),
    ]);
    await tx<DepartureDoc>(deps.db, P.departure(dep.id), (cur) => (cur && cur.status === "scheduled" ? { ...cur, remindersSent: [...new Set([...arr(cur.remindersSent), ...due])] } : (cur as DepartureDoc)));
  }
}

async function executeClosures(deps: Deps, report: TickReport) {
  for (const d of await byStatus<DepartureDoc>(deps, P.departuresAll, "scheduled")) {
    if (d.closureAt > deps.now()) continue;
    const closedAt = deps.now();
    let claimed = false;
    // Revendication atomique du départ : un seul worker l'exécute.
    const { value } = await tx<DepartureDoc>(deps.db, P.departure(d.id), (cur) => {
      claimed = false;
      if (!cur || cur.status !== "scheduled" || cur.closureAt > closedAt) return cur as DepartureDoc;
      claimed = true;
      return { ...cur, status: "executed", executedAt: closedAt, retentionUntil: retentionDeadline(closedAt, cur.retention), history: [...Object.values(cur.history ?? {}), { type: "executed", at: closedAt, by: "system" as const }] };
    });
    if (!claimed || !value) continue;
    const dep = value;
    // Révocation réelle : permissions vidées, statut clos (contrôlé par le serveur et par les règles).
    await multi(deps.db, { [`${P.membership(d.id)}/status`]: "closed", [`${P.membership(d.id)}/permissions`]: null, [`${P.membership(d.id)}/closedAt`]: closedAt });
    const days = RETENTION_OPTIONS[dep.retention].days;
    const curators = await curatorUids(deps);
    const mgr = await managerContextForMember(deps, d.id);
    await notify(deps, [
      { type: "membership_closed", recipientUid: d.id, dedupKey: `membership_closed:${dep.closureAt}`, title: "Votre mission est terminée", body: `Votre accès de Gardien est clôturé. Le musée reste ouvert à toutes et tous. Vos données personnelles seront ${days === 0 ? "supprimées sous peu" : `supprimées dans ${days} jours`}.`, link: "/espace/depart", important: true },
      ...toCurators(curators, { type: "membership_closed", dedupKey: `membership_closed:${d.id}:${dep.closureAt}`, title: `Adhésion clôturée : ${dep.accreditationId}`, body: `L'adhésion ${dep.accreditationId} est clôturée ; les droits de contribution sont révoqués.`, link: "/conservateur/membres" }, d.id),
      ...mgr.uids.map((recipientUid) => ({ ...managerClosureCopy({ uid: d.id, displayName: mgr.displayName, closureAt: dep.closureAt, days }), recipientUid, subjectUid: d.id })),
    ]);
    report.closures++;
    // Continuité : les droits sont déjà révoqués ; ce qui n'a pas été transféré passe en file de reprise.
    // Aucune erreur ici ne peut défaire ni retarder la clôture.
    try {
      const { queued, score } = await enqueueRecovery(deps, d.id, dep.accreditationId, dep.closureAt);
      report.recoveryQueued += queued;
      await deps.db.ref(`${P.departure(d.id)}/continuity`).set({ total: score.total, reassigned: score.reassigned, unresolved: score.unresolved, percent: score.percent, at: closedAt });
      await audit(deps, { type: "closure_executed", actorRole: "system", subjectRef: dep.accreditationId, detail: `Clôture exécutée à l'heure prévue, droits révoqués. Continuité : ${score.percent} % (${score.reassigned} transférée(s), ${score.unresolved} en file de reprise).`, dedup: `closure_${dep.accreditationId}_${dep.closureAt}` });
    } catch (e) {
      report.errors.push(`continuité : ${String((e as Error).message).slice(0, 160)}`);
    }
    if (deps.ownership === "exclusive") {
      // Identité propre au portail : désactivation du compte + révocation des sessions.
      await deps.auth.updateUser(d.id, { disabled: true }).catch(() => undefined);
      await deps.auth.revokeRefreshTokens(d.id).catch(() => undefined);
    }
  }
}

async function cleanupExpired(deps: Deps, report: TickReport) {
  for (const dep of await byStatus<DepartureDoc>(deps, P.departuresAll, "executed")) {
    if (dep.retentionUntil === undefined || dep.retentionUntil > deps.now()) continue;
    const uid = dep.id;
    const counts = { requests: 0, notifications: 0, contributionsDeleted: 0, contributionsAnonymized: 0, other: 0, responsibilitiesReassigned: 0, responsibilitiesExpired: 0 };
    const updates: Record<string, unknown> = {};

    const memberDoc = await read<{ displayName?: string }>(deps.db, P.membership(uid));
    const managerUids = new Set<string>();
    // Demandes (et leurs historiques, récapitulatifs)
    const reqSnap = await deps.db.ref(P.requestsAll).orderByChild("applicantUid").equalTo(uid).get();
    for (const r of list<RequestDoc>(reqSnap.val())) {
      updates[P.request(r.id)] = null;
      updates[P.requestEvents(r.id)] = null;
      updates[P.requestStaffEvents(r.id)] = null;
      updates[P.summary(r.id)] = null;
      if (r.managerUid) {
        updates[P.managerIndexEntry(r.managerUid, r.id)] = null;
        managerUids.add(r.managerUid);
      }
      counts.requests++;
      counts.other++;
    }
    // Notifications du Gardien + notifications des administrateurs qui le concernent
    updates[P.notificationsOf(uid)] = null;
    counts.notifications += Object.keys((await read<Record<string, unknown>>(deps.db, P.notificationsOf(uid))) ?? {}).length;
    for (const cur of await curatorUids(deps)) {
      const mine = (await read<Record<string, { subjectUid?: string }>>(deps.db, P.notificationsOf(cur))) ?? {};
      for (const [nid, n] of Object.entries(mine)) if (n.subjectUid === uid) { updates[P.notification(cur, nid)] = null; counts.notifications++; }
    }
    // Boîte de réception du Gardien (contient son adresse e-mail) + messages des responsables qui le concernent
    updates[P.mailbox(uid)] = null;
    counts.other += Object.keys((await read<Record<string, unknown>>(deps.db, P.mailbox(uid))) ?? {}).length;
    const needles = [dep.accreditationId, memberDoc?.displayName].filter((x): x is string => !!x);
    const mentions = (v: unknown) => needles.some((n) => JSON.stringify(v).includes(n));
    for (const mgr of managerUids) {
      const notifs = (await read<Record<string, unknown>>(deps.db, P.notificationsOf(mgr))) ?? {};
      for (const [nid, n] of Object.entries(notifs)) if (mentions(n)) { updates[P.notification(mgr, nid)] = null; counts.notifications++; }
      const mails = (await read<Record<string, unknown>>(deps.db, P.mailbox(mgr))) ?? {};
      for (const [mid, m] of Object.entries(mails)) if (mentions(m)) { updates[P.mailMessage(mgr, mid)] = null; counts.other++; }
    }
    // Propositions : approuvées → anonymisées (copie publique) ; autres → supprimées
    const mineC = (await read<Record<string, ContributionDoc>>(deps.db, P.contributionsOf(uid))) ?? {};
    for (const [cid, c] of Object.entries(mineC)) {
      if (c.status === "approved") {
        updates[`${P.approved(cid)}/contributorAlias`] = ANONYMOUS_AUTHOR;
        counts.contributionsAnonymized++;
      } else counts.contributionsDeleted++;
      updates[P.contributionIndex(cid)] = null;
    }
    updates[P.contributionsOf(uid)] = null;
    updates[P.user(uid)] = null;
    updates[P.membership(uid)] = null;
    await multi(deps.db, updates);
    // Continuité : transferts et données opérationnelles de la file de reprise liés à cette personne.
    const cont = await purgeContinuityOf(deps, uid).catch(() => ({ reassigned: 0, expired: 0 }));
    if (deps.ownership === "exclusive") await deps.auth.deleteUser(uid).catch(() => undefined);

    // Journal minimal et NON identifiant (aucun uid, aucun nom) + notification aux administrateurs
    const curators = await curatorUids(deps);
    await notify(deps, toCurators(curators, { type: "retention_completed", dedupKey: `retention_completed:${dep.accreditationId}`, title: `Données effacées : ${dep.accreditationId}`, body: `La période de conservation (${RETENTION_OPTIONS[dep.retention].label}) est écoulée : les données personnelles de ${dep.accreditationId} ont été supprimées ; ses propositions approuvées ont été anonymisées.` , link: "/conservateur/membres" }));
    counts.responsibilitiesReassigned = cont.reassigned;
    counts.responsibilitiesExpired = cont.expired;
    await write(deps.db, `${P.retentionLog}/${deps.db.ref(P.retentionLog).push().key}`, { at: deps.now(), retention: dep.retention, ownership: deps.ownership, counts });
    await audit(deps, { type: "erasure_completed", actorRole: "system", subjectRef: dep.accreditationId, detail: `Données personnelles effacées (${RETENTION_OPTIONS[dep.retention].label}) ; propositions approuvées anonymisées.`, dedup: `erasure_${dep.accreditationId}_${dep.closureAt}` });
    await deps.db.ref(P.departure(uid)).remove();
    report.cleanups++;
  }
}

export type { MembershipDoc };
