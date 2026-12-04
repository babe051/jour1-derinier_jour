import { P } from "@/domain/paths";
import { RETENTION_OPTIONS, validateClosureDate, type RetentionKey } from "@/domain/retention";
import type { Principal } from "@/domain/roles";
import { requireCurator, requirePermission } from "./auth";
import type { Deps } from "./deps";
import { badRequest, conflict, forbidden, notFound } from "./errors";
import { audit } from "./audit";
import { curatorUids, notify, toCurators } from "./notify";
import { managerDepartureCanceledCopy, managerDepartureScheduledCopy } from "@/domain/manager";
import { managerContextForMember, managerUidsForRequest } from "./recipients";
import { read, tx } from "./rt";
import type { DepartureDoc, MembershipDoc } from "./types";

const fmt = (ms: number) => new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Paris" }).format(new Date(ms));

async function schedule(deps: Deps, uid: string, by: "self" | "staff", closureAt: number, retention: RetentionKey, reason: string | null, actorUid: string): Promise<void> {
  const v = validateClosureDate(closureAt, deps.now(), deps.closureWindow);
  if (!v.ok) throw badRequest(v.error);
  const m = await read<MembershipDoc>(deps.db, P.membership(uid));
  if (!m) throw notFound("Adhésion introuvable.");
  if (m.status !== "active") throw conflict("L'adhésion est déjà clôturée.");
  const now = deps.now();
  await tx<DepartureDoc>(deps.db, P.departure(uid), (prev) => {
    if (prev?.status === "scheduled") throw conflict("Un départ est déjà programmé : annulez-le d'abord pour le modifier.");
    const doc: DepartureDoc = {
      uid,
      accreditationId: m.accreditationId,
      status: "scheduled",
      initiatedBy: by,
      closureAt,
      retention,
      history: [...(prev?.history ? Object.values(prev.history) : []), { type: "scheduled", at: now, by }],
      createdAt: now,
    };
    if (reason) doc.initiatedReason = reason;
    return doc;
  });
  await audit(deps, {
    type: "departure_scheduled",
    actorRole: by === "self" ? "member" : "curator",
    actorRef: by === "self" ? m.accreditationId : actorUid,
    subjectRef: m.accreditationId,
    detail: `Clôture programmée pour le ${fmt(closureAt)} (conservation : ${RETENTION_OPTIONS[retention].label}).`,
    dedup: `departure_scheduled_${m.accreditationId}_${closureAt}`,
  });
  const curators = await curatorUids(deps);
  const when = fmt(closureAt);
  const retentionLabel = RETENTION_OPTIONS[retention].label;
  const managers = await managerUidsForRequest(deps, m.requestId);
  await notify(deps, [
    {
      type: "departure_scheduled",
      recipientUid: uid,
      dedupKey: `departure_scheduled:${closureAt}`,
      title: by === "self" ? "Fin de mission programmée" : "Fin de votre mission programmée par un administrateur",
      body: `Clôture le ${when}. Conservation des données : ${retentionLabel}.${reason && by === "staff" ? ` Motif : ${reason}` : ""} Vous pouvez annuler avant cette date.`,
      link: "/espace/depart",
      important: true,
    },
    ...toCurators(curators, { type: "departure_scheduled", dedupKey: `departure_scheduled:${uid}:${closureAt}`, title: `Départ programmé : ${m.accreditationId}`, body: `${m.displayName} : clôture le ${when} (${retentionLabel})${by === "staff" ? ", initiée par un administrateur" : ""}.`, link: "/conservateur/membres" }, uid),
    ...managers.map((recipientUid) => ({ ...managerDepartureScheduledCopy({ uid, displayName: m.displayName, closureLabel: when, retentionLabel, closureAt }), recipientUid, subjectUid: uid })),
  ]);
}

export async function scheduleOwnDeparture(deps: Deps, p: Principal, closureAt: number, retention: RetentionKey): Promise<void> {
  requirePermission(p, "membership:schedule_departure");
  await schedule(deps, p.uid, "self", closureAt, retention, null, p.uid);
}

export async function scheduleStaffDeparture(deps: Deps, p: Principal, targetUid: string, closureAt: number, retention: RetentionKey, reason: string): Promise<void> {
  requireCurator(p);
  if (targetUid === p.uid) throw forbidden("Un administrateur ne peut pas se clôturer lui-même par cette voie.");
  await schedule(deps, targetUid, "staff", closureAt, retention, reason, p.uid);
}

/** Annulation possible avant l'exécution : par le Gardien lui-même ou par un administrateur. */
export async function cancelDeparture(deps: Deps, p: Principal, targetUid: string = p.uid): Promise<void> {
  if (targetUid !== p.uid) requireCurator(p);
  else requirePermission(p, "membership:schedule_departure");
  const by = targetUid === p.uid ? "self" : "staff";
  const { value } = await tx<DepartureDoc>(deps.db, P.departure(targetUid), (d) => {
    if (!d) throw notFound("Aucun départ programmé.");
    if (d.status !== "scheduled") throw conflict("Ce départ n'est plus annulable.");
    return { ...d, status: "canceled", history: [...Object.values(d.history ?? {}), { type: "canceled", at: deps.now(), by }] };
  });
  const d = value as DepartureDoc;
  await audit(deps, {
    type: "departure_canceled",
    actorRole: by === "self" ? "member" : "curator",
    actorRef: by === "self" ? d.accreditationId : p.uid,
    subjectRef: d.accreditationId,
    detail: "Départ annulé avant la clôture : l'accréditation reste active.",
    dedup: `departure_canceled_${d.accreditationId}_${d.closureAt}`,
  });
  const curators = await curatorUids(deps);
  const mgr = await managerContextForMember(deps, targetUid);
  await notify(deps, [
    { type: "departure_canceled", recipientUid: targetUid, dedupKey: `departure_canceled:${d.closureAt}`, title: "Départ annulé", body: "Votre fin de mission a été annulée : votre accréditation reste active.", link: "/espace/depart" },
    ...toCurators(curators, { type: "departure_canceled", dedupKey: `departure_canceled:${targetUid}:${d.closureAt}`, title: `Départ annulé : ${d.accreditationId}`, body: `La clôture de ${d.accreditationId} a été annulée.`, link: "/conservateur/membres" }, targetUid),
    ...mgr.uids.map((recipientUid) => ({ ...managerDepartureCanceledCopy({ uid: targetUid, displayName: mgr.displayName, closureAt: d.closureAt }), recipientUid, subjectUid: targetUid })),
  ]);
}

/** Demande d'effacement immédiat : raccourcit la conservation (données supprimées au prochain passage du worker). */
export async function requestErasure(deps: Deps, p: Principal): Promise<void> {
  await tx<DepartureDoc>(deps.db, P.departure(p.uid), (d) => {
    if (!d) throw notFound("Aucune fin de mission à raccourcir.");
    const history = [...Object.values(d.history ?? {}), { type: "erasure_requested", at: deps.now(), by: "self" as const }];
    if (d.status === "scheduled") return { ...d, retention: "immediate", history };
    if (d.status !== "executed") throw conflict("Aucune conservation en cours.");
    return { ...d, retention: "immediate", retentionUntil: deps.now(), history };
  });
}
