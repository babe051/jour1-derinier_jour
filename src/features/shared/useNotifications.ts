"use client";

import { ref, update } from "firebase/database";
import { useEffect, useMemo, useRef } from "react";
import { useAuth } from "@/features/auth/AuthProvider";
import { P } from "@/domain/paths";
import { rtdb } from "@/lib/firebase-client";
import { useLiveQuery } from "@/hooks/useLive";
import { useAnnounce } from "./Announcer";

export interface NotifView {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string;
  important?: boolean;
  read?: boolean;
  createdAt: number;
  deliveries?: { channel: string; status: string }[];
}

/** Notifications en temps réel du destinataire connecté (chemin propre à l'utilisateur, isolé par les règles RTDB). Plus récentes d'abord. */
export function useNotifications(announceNew = false) {
  const { user, isAnonymous } = useAuth();
  const uid = user && !isAnonymous ? user.uid : null;
  const live = useLiveQuery<NotifView>(uid ? P.notificationsOf(uid) : null, { orderBy: "createdAt", limit: 100 });
  const data = useMemo(() => [...live.data].reverse(), [live.data]);
  const announce = useAnnounce();
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (live.status !== "live") return;
    if (seen.current === null) {
      seen.current = new Set(data.map((n) => n.id));
      return;
    }
    for (const n of data) {
      if (!seen.current.has(n.id)) {
        seen.current.add(n.id);
        if (announceNew) announce(`Nouvelle notification : ${n.title}`, !!n.important);
      }
    }
  }, [data, live.status, announce, announceNew]);
  const unread = data.filter((n) => !n.read).length;
  return { ...live, data, unread };
}

/** Marque lue/non lue (autorisé par les règles RTDB : seuls `read` et `readAt` sont modifiables par le destinataire). */
export async function markRead(uid: string, id: string, read = true) {
  await update(ref(rtdb(), P.notification(uid, id)), { read, readAt: read ? Date.now() : null });
}
