import type { Database } from "firebase-admin/database";
import { MAIL_FROM_DISPLAY, buildMail, isMailType, type DeliveredVia, type MailRecord } from "@/domain/mail";
import { P } from "@/domain/paths";
import type { NotificationDraft } from "@/domain/notifications";
import type { Deps } from "./deps";
import { createIfAbsent, read } from "./rt";
import type { MembershipDoc } from "./types";

/**
 * Courrier du portail. Chaque e-mail est TOUJOURS déposé dans la boîte de réception intégrée
 * (gdf/mailbox/{uid}/{id}). Si SMTP_URL est défini, il est en plus envoyé par SMTP (nodemailer) ;
 * un échec d'envoi ne casse jamais la transaction métier et la copie intégrée est conservée.
 * Aucun secret (mot de passe, jeton) n'est jamais écrit dans un e-mail.
 */
export function smtpConfigured(): boolean {
  return !!process.env.SMTP_URL?.trim();
}

export function mailEnabledFor(type: string): boolean {
  return isMailType(type);
}

async function sendSmtp(rec: MailRecord): Promise<boolean> {
  const url = process.env.SMTP_URL?.trim();
  if (!url) return false;
  try {
    const nodemailer = await import("nodemailer");
    const transport = nodemailer.createTransport(url);
    await transport.sendMail({
      from: process.env.MAIL_FROM?.trim() || rec.from,
      to: rec.to,
      subject: rec.subject,
      text: rec.textBody,
    });
    return true;
  } catch (e) {
    // Message d'erreur uniquement : jamais l'URL SMTP (elle peut contenir des identifiants).
    console.error("[mail] envoi SMTP impossible", (e as Error)?.name ?? "erreur");
    return false;
  }
}

export interface MailDraft extends NotificationDraft {
  subjectUid?: string;
}

/**
 * Dépose l'e-mail correspondant à une notification (id identique, création conditionnelle = idempotent).
 * Renvoie le mode de distribution, ou null si aucun e-mail n'a été (re)créé. Ne lève jamais.
 */
export async function deliverMail(deps: Deps, d: MailDraft, id: string, createdAt: number): Promise<DeliveredVia | null> {
  try {
    const user = await deps.auth.getUser(d.recipientUid);
    if (!user.email) return null;
    const accountUid = d.subjectUid ?? d.recipientUid;
    const managerCopy = accountUid !== d.recipientUid;
    const [m, u] = await Promise.all([
      read<MembershipDoc>(deps.db, P.membership(accountUid)),
      read<{ activeRequestId?: string; lastRequestId?: string }>(deps.db, P.user(accountUid)),
    ]);
    const base = process.env.PORTAL_PUBLIC_URL?.trim().replace(/\/+$/, "");
    const { subject, textBody } = buildMail({
      type: d.type,
      title: d.title,
      body: d.body,
      link: d.link,
      // Courrier à un responsable au sujet d'un Gardien : aucune donnée personnalisée du Gardien (nom, droits, identifiant) dans l'en-tête.
      displayName: managerCopy ? user.displayName || undefined : user.displayName || m?.displayName,
      accreditationId: managerCopy ? undefined : m?.accreditationId,
      requestId: managerCopy ? undefined : (m?.requestId ?? u?.activeRequestId ?? u?.lastRequestId),
      permissions: !managerCopy && m?.permissions ? Object.values(m.permissions) : undefined,
      isMember: !managerCopy && !!m,
      isManagerCopy: managerCopy,
      baseUrl: base ? `${base}${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}` : process.env.NEXT_PUBLIC_BASE_PATH,
    });
    const rec: MailRecord = { id, to: user.email, from: MAIL_FROM_DISPLAY, subject, textBody, createdAt, deliveredVia: "inbox" };
    const created = await createIfAbsent(deps.db, P.mailMessage(d.recipientUid, id), rec);
    if (!created) return null;
    if (smtpConfigured() && (await sendSmtp(rec))) {
      await (deps.db as Database).ref(`${P.mailMessage(d.recipientUid, id)}/deliveredVia`).set("smtp");
      return "smtp";
    }
    return "inbox";
  } catch (e) {
    console.error("[mail] dépôt impossible", (e as Error)?.name ?? "erreur");
    return null;
  }
}
