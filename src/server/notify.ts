import { notificationId, type NotificationDraft } from "@/domain/notifications";
import { P } from "@/domain/paths";
import type { Deps } from "./deps";
import { createIfAbsent, read } from "./rt";

export type DraftWithSubject = NotificationDraft & { subjectUid?: string };

/**
 * Notifications persistantes (canal « in_app »), rangées sous gdf/notifications/{destinataire}/{id}.
 * Identifiant déterministe + création conditionnelle : un rejeu ne produit jamais de doublon.
 * Aucun e-mail n'est envoyé : voir docs/SECURITY-PRIVACY.md (canal e-mail non configuré).
 */
export async function notify(deps: Deps, drafts: DraftWithSubject[]): Promise<number> {
  let created = 0;
  const seen = new Set<string>();
  for (const d of drafts) {
    const id = notificationId(d.recipientUid, d.dedupKey);
    if (seen.has(id)) continue;
    seen.add(id);
    const now = deps.now();
    const ok = await createIfAbsent(deps.db, P.notification(d.recipientUid, id), {
      id,
      recipientUid: d.recipientUid,
      subjectUid: d.subjectUid,
      type: d.type,
      title: d.title,
      body: d.body,
      link: d.link,
      important: !!d.important,
      read: false,
      createdAt: now,
      deliveries: [{ channel: "in_app", status: "delivered", at: now }],
    });
    if (ok) created++;
  }
  return created;
}

export async function curatorUids(deps: Deps): Promise<string[]> {
  return Object.keys((await read<Record<string, unknown>>(deps.db, P.staffAll)) ?? {});
}

/** Un document par conservateur (isolation des destinataires). */
export function toCurators(uids: string[], draft: Omit<NotificationDraft, "recipientUid">, subjectUid?: string): DraftWithSubject[] {
  return uids.map((uid) => ({ ...draft, recipientUid: uid, subjectUid }));
}
