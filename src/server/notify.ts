import { notificationId, type NotificationDraft } from "@/domain/notifications";
import { P } from "@/domain/paths";
import type { Deps } from "./deps";
import { createIfAbsent, read } from "./rt";
import { deliverMail, mailEnabledFor, smtpConfigured } from "./mailer";

export type DraftWithSubject = NotificationDraft & { subjectUid?: string };

/**
 * Notifications persistantes (canal « in_app »), rangées sous gdf/notifications/{destinataire}/{id}.
 * Identifiant déterministe + création conditionnelle : un rejeu ne produit jamais de doublon.
 * Les types « e-mail » déposent en plus un message dans la boîte de réception intégrée (gdf/mailbox), et l'envoient
 * par SMTP seulement si SMTP_URL est défini (voir mailer.ts).
 */
export async function notify(deps: Deps, drafts: DraftWithSubject[]): Promise<number> {
  let created = 0;
  const seen = new Set<string>();
  const mailable: { d: DraftWithSubject; id: string; at: number }[] = [];
  const staff = drafts.some((d) => mailEnabledFor(d.type)) ? new Set(await curatorUids(deps)) : new Set<string>();
  for (const d of drafts) {
    const id = notificationId(d.recipientUid, d.dedupKey);
    if (seen.has(id)) continue;
    seen.add(id);
    const now = deps.now();
    const withMail = mailEnabledFor(d.type) && !staff.has(d.recipientUid);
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
      deliveries: [
        { channel: "in_app", status: "delivered", at: now },
        ...(withMail ? [{ channel: "email", status: smtpConfigured() ? "queued" : "inbox", at: now }] : []),
      ],
    });
    if (ok) {
      created++;
      if (withMail) mailable.push({ d, id, at: now });
    }
  }
  for (const m of mailable) {
    const via = await deliverMail(deps, m.d, m.id, m.at);
    // Le canal e-mail de la notification reflète le mode réellement utilisé (SMTP ou boîte intégrée seule).
    try {
      await deps.db.ref(`${P.notification(m.d.recipientUid, m.id)}/deliveries/1/status`).set(via === "smtp" ? "smtp" : "inbox");
    } catch {
      /* indicatif uniquement */
    }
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
