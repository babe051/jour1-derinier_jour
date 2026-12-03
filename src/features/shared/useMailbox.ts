"use client";

import { ref, update } from "firebase/database";
import { useEffect, useMemo, useRef } from "react";
import { P } from "@/domain/paths";
import type { DeliveredVia } from "@/domain/mail";
import { useAuth } from "@/features/auth/AuthProvider";
import { useLiveQuery } from "@/hooks/useLive";
import { rtdb } from "@/lib/firebase-client";
import { useAnnounce } from "./Announcer";

export interface MailView {
  id: string;
  to: string;
  from: string;
  subject: string;
  textBody: string;
  createdAt: number;
  deliveredVia: DeliveredVia;
  readAt?: number;
}

/** Boîte de réception intégrée de l'utilisateur connecté (isolée par les règles RTDB). Plus récents d'abord. */
export function useMailbox(announceNew = false) {
  const { user, isAnonymous } = useAuth();
  const uid = user && !isAnonymous ? user.uid : null;
  const live = useLiveQuery<MailView>(uid ? P.mailbox(uid) : null, { orderBy: "createdAt", limit: 100 });
  const data = useMemo(() => [...live.data].reverse(), [live.data]);
  const announce = useAnnounce();
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (live.status !== "live") return;
    if (seen.current === null) {
      seen.current = new Set(data.map((m) => m.id));
      return;
    }
    for (const m of data) {
      if (!seen.current.has(m.id)) {
        seen.current.add(m.id);
        if (announceNew) announce(`Nouvel e-mail reçu : ${m.subject}`);
      }
    }
  }, [data, live.status, announce, announceNew]);
  const unread = data.filter((m) => !m.readAt).length;
  return { ...live, data, unread };
}

/** Seul `readAt` est modifiable par le destinataire (règles RTDB). */
export async function markMailRead(uid: string, id: string, read = true) {
  await update(ref(rtdb(), P.mailMessage(uid, id)), { readAt: read ? Date.now() : null });
}
