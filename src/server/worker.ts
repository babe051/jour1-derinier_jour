import { DEPARTURE_REMINDER_COPY } from "@/domain/notifications";
import { REMINDER_OFFSETS, RETENTION_OPTIONS, dueReminders, retentionDeadline } from "@/domain/retention";
import { C } from "./collections";
import { ts, type Deps } from "./deps";
import { curatorUids, stageNotifications, toCurators } from "./notify";
import { provisionMembership } from "./requests";
import type { ContributionDoc, DepartureDoc, MembershipDoc } from "./types";
import { randomUUID } from "node:crypto";

export interface TickReport {
  skipped?: boolean;
  provisioned: number;
  remindersSent: number;
  closures: number;
  cleanups: number;
  errors: string[];
}

const LEASE_MS = 60_000;
const STUCK_PROVISIONING_MS = 30_000;

async function acquireLease(deps: Deps, owner: string): Promise<boolean> {
  const ref = deps.db.collection(C.system).doc("worker_lock");
  return deps.db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const until = Number(snap.data()?.until ?? 0);
    if (until > Date.now() && snap.data()?.owner !== owner) return false;
    tx.set(ref, { owner, until: Date.now() + LEASE_MS });
    return true;
  });
}
async function releaseLease(deps: Deps, owner: string) {
  const ref = deps.db.collection(C.system).doc("worker_lock");
  await deps.db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.data()?.owner === owner) tx.set(ref, { owner: null, until: 0 });
  });
}

/**
 * Passage du worker : TOUTES les opérations sont idempotentes et rejouables.
 * Appelé par la Cloud Function planifiée, par /api/worker/tick (Cloud Scheduler) et par les tests : un seul code.
 */
export async function runWorkerTick(deps: Deps): Promise<TickReport> {
  const owner = randomUUID();
  const report: TickReport = { provisioned: 0, remindersSent: 0, closures: 0, cleanups: 0, errors: [] };
  if (!(await acquireLease(deps, owner))) return { ...report, skipped: true };
  try {
    await step(report, () => retryProvisioning(deps, report));
    await step(report, () => sendReminders(deps, report));
    await step(report, () => executeClosures(deps, report));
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

async function retryProvisioning(deps: Deps, report: TickReport) {
  const snap = await deps.db.collection(C.requests).where("status", "in", ["approved", "provisioning", "provisioning_failed"]).get();
  for (const d of snap.docs) {
    const r = d.data();
    if (r.status === "provisioning" && deps.now() - (r.updatedAt?.toMillis?.() ?? 0) < STUCK_PROVISIONING_MS) continue;
    const res = await provisionMembership(deps, d.id);
    if (res === "active") report.provisioned++;
  }
}

async function sendReminders(deps: Deps, report: TickReport) {
  const snap = await deps.db.collection(C.departures).where("status", "==", "scheduled").get();
  for (const d of snap.docs) {
    const dep = d.data() as DepartureDoc;
    const closureMs = dep.closureAt.toMillis();
    const due = dueReminders(closureMs, deps.now()).filter((k) => !dep.remindersSent.includes(k));
    if (due.length === 0) continue;
    // Un seul rappel (le plus proche) par passage : inutile d'en envoyer deux d'un coup.
    const key = due[due.length - 1]!;
    const label = REMINDER_OFFSETS.find((r) => r.key === key)!.label;
    await deps.db.runTransaction(async (tx) => {
      const depRef = deps.db.collection(C.departures).doc(d.id);
      const fresh = await tx.get(depRef);
      const cur = fresh.data() as DepartureDoc | undefined;
      if (!cur || cur.status !== "scheduled") return;
      const curators = await curatorUids(tx, deps);
      const mem = await tx.get(deps.db.collection(C.memberships).doc(d.id));
      const name = (mem.data() as MembershipDoc | undefined)?.accreditationId ?? dep.accreditationId;
      const when = DEPARTURE_REMINDER_COPY[key] ?? label;
      const notifs = await stageNotifications(tx, deps, [
        {
          type: "departure_reminder",
          recipientUid: d.id,
          dedupKey: `departure_reminder:${key}:${closureMs}`,
          title: `Rappel : votre mission se termine ${when}`,
          body: "Pensez à finaliser vos propositions. Vous pouvez encore annuler votre départ.",
          link: "/espace/depart",
          important: true,
        },
        ...toCurators(
          curators,
          {
            type: "departure_reminder",
            dedupKey: `departure_reminder:${d.id}:${key}:${closureMs}`,
            title: `Clôture imminente : ${name}`,
            body: `L'adhésion ${name} sera clôturée ${when}.`,
            link: "/conservateur/membres",
          },
          d.id,
        ),
      ]);
      tx.update(depRef, { remindersSent: [...new Set([...cur.remindersSent, ...due])] });
      report.remindersSent += notifs.write();
    });
  }
}

async function executeClosures(deps: Deps, report: TickReport) {
  const snap = await deps.db.collection(C.departures).where("status", "==", "scheduled").get();
  for (const d of snap.docs) {
    if ((d.data() as DepartureDoc).closureAt.toMillis() > deps.now()) continue;
    const executed = await deps.db.runTransaction(async (tx) => {
      const depRef = deps.db.collection(C.departures).doc(d.id);
      const memRef = deps.db.collection(C.memberships).doc(d.id);
      const [depSnap, memSnap, curators] = await Promise.all([tx.get(depRef), tx.get(memRef), curatorUids(tx, deps)]);
      const dep = depSnap.data() as DepartureDoc | undefined;
      if (!dep || dep.status !== "scheduled" || dep.closureAt.toMillis() > deps.now()) return false;
      const m = memSnap.data() as MembershipDoc | undefined;
      const days = RETENTION_OPTIONS[dep.retention].days;
      const closedAt = deps.now();
      const notifs = await stageNotifications(tx, deps, [
        {
          type: "membership_closed",
          recipientUid: d.id,
          dedupKey: `membership_closed:${dep.closureAt.toMillis()}`,
          title: "Votre mission est terminée",
          body: `Votre accès de Gardien est clôturé. Le musée reste ouvert à toutes et tous. Vos données personnelles seront ${days === 0 ? "supprimées sous peu" : `supprimées dans ${days} jours`}.`,
          link: "/espace/depart",
          important: true,
        },
        ...toCurators(
          curators,
          {
            type: "membership_closed",
            dedupKey: `membership_closed:${d.id}:${dep.closureAt.toMillis()}`,
            title: `Adhésion clôturée : ${dep.accreditationId}`,
            body: `L'adhésion ${dep.accreditationId} est clôturée ; les droits de contribution sont révoqués.`,
            link: "/conservateur/membres",
          },
          d.id,
        ),
      ]);
      if (m) tx.update(memRef, { status: "closed", permissions: [], closedAt: ts(deps, closedAt) });
      tx.update(depRef, {
        status: "executed",
        executedAt: ts(deps, closedAt),
        retentionUntil: ts(deps, retentionDeadline(closedAt, dep.retention)),
        history: [...dep.history, { type: "executed", at: ts(deps, closedAt), by: "system" }],
      });
      notifs.write();
      return true;
    });
    if (executed) {
      report.closures++;
      if (deps.ownership === "exclusive") {
        // Identité propre au portail : désactivation du compte + révocation des sessions.
        await deps.auth.updateUser(d.id, { disabled: true }).catch(() => undefined);
        await deps.auth.revokeRefreshTokens(d.id).catch(() => undefined);
      }
    }
  }
}

export const ANONYMOUS_AUTHOR = "Ancien·ne Gardien·ne";

async function deleteQuery(deps: Deps, q: FirebaseFirestore.Query): Promise<number> {
  const snap = await q.get();
  for (const doc of snap.docs) await deps.db.recursiveDelete(doc.ref);
  return snap.size;
}

async function cleanupExpired(deps: Deps, report: TickReport) {
  const snap = await deps.db.collection(C.departures).where("status", "==", "executed").get();
  for (const d of snap.docs) {
    const dep = d.data() as DepartureDoc;
    if (!dep.retentionUntil || dep.retentionUntil.toMillis() > deps.now()) continue;
    const uid = d.id;
    const counts = { requests: 0, notifications: 0, contributionsDeleted: 0, contributionsAnonymized: 0, other: 0 };

    counts.requests = await deleteQuery(deps, deps.db.collection(C.requests).where("applicantUid", "==", uid));
    counts.notifications += await deleteQuery(deps, deps.db.collection(C.notifications).where("recipientUid", "==", uid));
    counts.notifications += await deleteQuery(deps, deps.db.collection(C.notifications).where("subjectUid", "==", uid));
    counts.other += await deleteQuery(deps, deps.db.collection(C.summaries).where("uid", "==", uid));

    const contribs = await deps.db.collection(C.contributions).where("authorUid", "==", uid).get();
    for (const c of contribs.docs) {
      if ((c.data() as ContributionDoc).status === "approved") {
        await c.ref.update({ authorUid: null, authorAlias: ANONYMOUS_AUTHOR });
        counts.contributionsAnonymized++;
      } else {
        await c.ref.delete();
        counts.contributionsDeleted++;
      }
    }
    await deps.db.collection(C.users).doc(uid).delete();
    await deps.db.collection(C.memberships).doc(uid).delete();
    if (deps.ownership === "exclusive") await deps.auth.deleteUser(uid).catch(() => undefined);

    await deps.db.runTransaction(async (tx) => {
      const depRef = deps.db.collection(C.departures).doc(uid);
      const fresh = await tx.get(depRef);
      if (!fresh.exists) return;
      const curators = await curatorUids(tx, deps);
      const notifs = await stageNotifications(
        tx,
        deps,
        toCurators(curators, {
          type: "retention_completed",
          dedupKey: `retention_completed:${dep.accreditationId}`,
          title: `Données effacées : ${dep.accreditationId}`,
          body: `La période de conservation (${RETENTION_OPTIONS[dep.retention].label}) est écoulée : les données personnelles de ${dep.accreditationId} ont été supprimées ; ses propositions approuvées ont été anonymisées.`,
          link: "/conservateur/membres",
        }),
      );
      // Journal minimal et NON identifiant (aucun uid, aucun nom).
      tx.create(deps.db.collection(C.retentionLog).doc(), {
        at: ts(deps),
        retention: dep.retention,
        ownership: deps.ownership,
        counts,
      });
      tx.delete(depRef);
      notifs.write();
    });
    report.cleanups++;
  }
}
