import { RETENTION_OPTIONS, validateClosureDate, type RetentionKey } from "@/domain/retention";
import type { Principal } from "@/domain/roles";
import { requireCurator, requirePermission } from "./auth";
import { C } from "./collections";
import { ts, type Deps } from "./deps";
import { badRequest, conflict, forbidden, notFound } from "./errors";
import { curatorUids, stageNotifications, toCurators, type DraftWithSubject } from "./notify";
import type { DepartureDoc, MembershipDoc } from "./types";

const fmt = (ms: number) =>
  new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Paris" }).format(new Date(ms));

async function schedule(
  deps: Deps,
  uid: string,
  by: "self" | "staff",
  closureAt: number,
  retention: RetentionKey,
  reason: string | null,
): Promise<void> {
  const v = validateClosureDate(closureAt, deps.now(), deps.closureWindow);
  if (!v.ok) throw badRequest(v.error);
  await deps.db.runTransaction(async (tx) => {
    const memRef = deps.db.collection(C.memberships).doc(uid);
    const depRef = deps.db.collection(C.departures).doc(uid);
    const [memSnap, depSnap, curators] = await Promise.all([tx.get(memRef), tx.get(depRef), curatorUids(tx, deps)]);
    if (!memSnap.exists) throw notFound("Adhésion introuvable.");
    const m = memSnap.data() as MembershipDoc;
    if (m.status !== "active") throw conflict("L'adhésion est déjà clôturée.");
    const prev = depSnap.exists ? (depSnap.data() as DepartureDoc) : null;
    if (prev?.status === "scheduled") throw conflict("Un départ est déjà programmé : annulez-le d'abord pour le modifier.");
    const stamp = `${closureAt}`;
    const when = fmt(closureAt);
    const retentionLabel = RETENTION_OPTIONS[retention].label;
    const drafts: DraftWithSubject[] = [
      {
        type: "departure_scheduled",
        recipientUid: uid,
        dedupKey: `departure_scheduled:${stamp}`,
        title: by === "self" ? "Fin de mission programmée" : "Fin de votre mission programmée par un conservateur",
        body: `Clôture le ${when}. Conservation des données : ${retentionLabel}.${reason && by === "staff" ? ` Motif : ${reason}` : ""} Vous pouvez annuler avant cette date.`,
        link: "/espace/depart",
        important: true,
      },
      ...toCurators(
        curators,
        {
          type: "departure_scheduled",
          dedupKey: `departure_scheduled:${uid}:${stamp}`,
          title: `Départ programmé : ${m.accreditationId}`,
          body: `${m.displayName} : clôture le ${when} (${retentionLabel})${by === "staff" ? ", initiée par un conservateur" : ""}.`,
          link: "/conservateur/membres",
        },
        uid,
      ),
    ];
    const notifs = await stageNotifications(tx, deps, drafts);
    const now = ts(deps);
    const doc: DepartureDoc = {
      uid,
      accreditationId: m.accreditationId,
      status: "scheduled",
      initiatedBy: by,
      initiatedReason: reason,
      closureAt: ts(deps, closureAt),
      retention,
      retentionUntil: null,
      remindersSent: [],
      history: [...(prev?.history ?? []), { type: "scheduled", at: now, by }],
      createdAt: now,
      executedAt: null,
    };
    tx.set(depRef, doc);
    notifs.write();
  });
}

export async function scheduleOwnDeparture(deps: Deps, p: Principal, closureAt: number, retention: RetentionKey): Promise<void> {
  requirePermission(p, "membership:schedule_departure");
  await schedule(deps, p.uid, "self", closureAt, retention, null);
}

export async function scheduleStaffDeparture(deps: Deps, p: Principal, targetUid: string, closureAt: number, retention: RetentionKey, reason: string): Promise<void> {
  requireCurator(p);
  if (targetUid === p.uid) throw forbidden("Un conservateur ne peut pas se clôturer lui-même par cette voie.");
  await schedule(deps, targetUid, "staff", closureAt, retention, reason);
}

/** Annulation possible avant l'exécution : par le Gardien lui-même ou par un conservateur. */
export async function cancelDeparture(deps: Deps, p: Principal, targetUid: string = p.uid): Promise<void> {
  if (targetUid !== p.uid) requireCurator(p);
  else requirePermission(p, "membership:schedule_departure");
  await deps.db.runTransaction(async (tx) => {
    const depRef = deps.db.collection(C.departures).doc(targetUid);
    const snap = await tx.get(depRef);
    if (!snap.exists) throw notFound("Aucun départ programmé.");
    const d = snap.data() as DepartureDoc;
    if (d.status !== "scheduled") throw conflict("Ce départ n'est plus annulable.");
    const curators = await curatorUids(tx, deps);
    const by = targetUid === p.uid ? "self" : "staff";
    const notifs = await stageNotifications(tx, deps, [
      {
        type: "departure_canceled",
        recipientUid: targetUid,
        dedupKey: `departure_canceled:${d.closureAt.toMillis()}`,
        title: "Départ annulé",
        body: "Votre fin de mission a été annulée : votre accréditation reste active.",
        link: "/espace/depart",
      },
      ...toCurators(
        curators,
        {
          type: "departure_canceled",
          dedupKey: `departure_canceled:${targetUid}:${d.closureAt.toMillis()}`,
          title: `Départ annulé : ${d.accreditationId}`,
          body: `La clôture de ${d.accreditationId} a été annulée.`,
          link: "/conservateur/membres",
        },
        targetUid,
      ),
    ]);
    tx.update(depRef, { status: "canceled", history: [...d.history, { type: "canceled", at: ts(deps), by }] });
    notifs.write();
  });
}

/** Demande d'effacement immédiat : raccourcit la conservation après clôture (données supprimées au prochain passage du worker). */
export async function requestErasure(deps: Deps, p: Principal): Promise<void> {
  await deps.db.runTransaction(async (tx) => {
    const depRef = deps.db.collection(C.departures).doc(p.uid);
    const snap = await tx.get(depRef);
    if (!snap.exists) throw notFound("Aucune fin de mission à raccourcir.");
    const d = snap.data() as DepartureDoc;
    if (d.status === "scheduled") {
      tx.update(depRef, { retention: "immediate", history: [...d.history, { type: "erasure_requested", at: ts(deps), by: "self" }] });
      return;
    }
    if (d.status !== "executed") throw conflict("Aucune conservation en cours.");
    tx.update(depRef, {
      retention: "immediate",
      retentionUntil: ts(deps),
      history: [...d.history, { type: "erasure_requested", at: ts(deps), by: "self" }],
    });
  });
}
