import type { Transaction } from "firebase-admin/firestore";
import { notificationId, type NotificationDraft } from "@/domain/notifications";
import { C } from "./collections";
import { ts, type Deps } from "./deps";

export type DraftWithSubject = NotificationDraft & { subjectUid?: string };

/**
 * Notifications persistantes (canal « in_app »). Écrites dans la MÊME transaction que le changement d'état :
 * jamais de changement sans notification, jamais de doublon (identifiant déterministe).
 * Aucun e-mail n'est envoyé : voir docs/SECURITY-PRIVACY.md (canal e-mail non configuré).
 */
export interface StagedNotifications {
  write: () => number;
}

/** Phase 1 (lectures) — à appeler AVANT toute écriture de la transaction. */
export async function stageNotifications(tx: Transaction, deps: Deps, drafts: DraftWithSubject[]): Promise<StagedNotifications> {
  const unique = new Map<string, DraftWithSubject>();
  for (const d of drafts) unique.set(notificationId(d.recipientUid, d.dedupKey), d);
  const entries = [...unique.entries()];
  if (entries.length === 0) return { write: () => 0 };
  const refs = entries.map(([id]) => deps.db.collection(C.notifications).doc(id));
  const snaps = await tx.getAll(...refs);
  return {
    write: () => {
      let created = 0;
      entries.forEach(([id, d], i) => {
        if (snaps[i]?.exists) return;
        tx.create(refs[i]!, {
          id,
          recipientUid: d.recipientUid,
          subjectUid: d.subjectUid ?? null,
          type: d.type,
          title: d.title,
          body: d.body,
          link: d.link,
          important: !!d.important,
          read: false,
          readAt: null,
          createdAt: ts(deps),
          deliveries: [{ channel: "in_app", status: "delivered", at: ts(deps) }],
        });
        created++;
      });
      return created;
    },
  };
}

export async function curatorUids(tx: Transaction, deps: Deps): Promise<string[]> {
  const snap = await tx.get(deps.db.collection(C.staff));
  return snap.docs.map((d) => d.id);
}

/** Notifie chaque conservateur (un document par destinataire : isolation des destinataires). */
export function toCurators(uids: string[], draft: Omit<NotificationDraft, "recipientUid">, subjectUid?: string): DraftWithSubject[] {
  return uids.map((uid) => ({ ...draft, recipientUid: uid, subjectUid }));
}
