import type { AuditActorRole, AuditEntry, AuditType } from "@/domain/continuity";
import { P } from "@/domain/paths";
import type { Deps } from "./deps";
import { createIfAbsent, read, write } from "./rt";
import type { MembershipDoc } from "./types";

export interface AuditInput {
  type: AuditType;
  actorRole: AuditActorRole;
  actorRef?: string;
  subjectRef?: string;
  requestId?: string;
  detail: string;
  /** Clé de déduplication : un rejeu (worker, nouvelle tentative) ne crée jamais deux fois la même entrée. */
  dedup?: string;
}

/**
 * Ajoute une entrée au journal d'audit (ajout seul, jamais de modification ni de suppression).
 * Meilleur effort : une panne du journal ne doit JAMAIS faire échouer l'opération métier ni retarder une clôture.
 * Renvoie true si une nouvelle entrée a été écrite.
 */
export async function audit(deps: Deps, e: AuditInput): Promise<boolean> {
  try {
    const at = deps.now();
    const id = e.dedup ? e.dedup.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 120) : deps.db.ref(P.auditAll).push().key!;
    const entry: AuditEntry = { id, at, type: e.type, actorRole: e.actorRole, detail: e.detail.slice(0, 400) };
    if (e.actorRef) entry.actorRef = e.actorRef;
    if (e.subjectRef) entry.subjectRef = e.subjectRef;
    if (e.requestId) entry.requestId = e.requestId;
    if (e.dedup) return await createIfAbsent(deps.db, P.audit(id), entry);
    await write(deps.db, P.audit(id), entry);
    return true;
  } catch (err) {
    console.error("[audit] écriture impossible", (err as Error)?.name ?? "erreur");
    return false;
  }
}

/** Numéro d'accréditation (pseudonyme) d'un Gardien, ou null. */
export async function accreditationOf(deps: Deps, uid: string): Promise<string | null> {
  return (await read<MembershipDoc>(deps.db, P.membership(uid)))?.accreditationId ?? null;
}
