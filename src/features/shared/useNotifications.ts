"use client";

import { collection, doc, limit, orderBy, query, updateDoc, where, serverTimestamp } from "firebase/firestore";
import { useEffect, useMemo, useRef } from "react";
import { useAuth } from "@/features/auth/AuthProvider";
import { firestore } from "@/lib/firebase-client";
import { useLiveQuery } from "@/hooks/useLive";
import { useAnnounce } from "./Announcer";

export interface NotifView {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string;
  important: boolean;
  read: boolean;
  createdAt: unknown;
  deliveries?: { channel: string; status: string }[];
}

/** Notifications en temps réel du destinataire connecté (isolées par règle Firestore). */
export function useNotifications(announceNew = false) {
  const { user, isAnonymous } = useAuth();
  const uid = user && !isAnonymous ? user.uid : null;
  const q = useMemo(
    () => (uid ? query(collection(firestore(), "gdf_notifications"), where("recipientUid", "==", uid), orderBy("createdAt", "desc"), limit(100)) : null),
    [uid],
  );
  const live = useLiveQuery<NotifView>(q);
  const announce = useAnnounce();
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (live.status !== "live") return;
    if (seen.current === null) {
      seen.current = new Set(live.data.map((n) => n.id));
      return;
    }
    for (const n of live.data) {
      if (!seen.current.has(n.id)) {
        seen.current.add(n.id);
        if (announceNew) announce(`Nouvelle notification : ${n.title}`, n.important);
      }
    }
  }, [live.data, live.status, announce, announceNew]);
  const unread = live.data.filter((n) => !n.read).length;
  return { ...live, unread };
}

export async function markRead(id: string, read = true) {
  await updateDoc(doc(firestore(), "gdf_notifications", id), { read, readAt: read ? serverTimestamp() : null });
}
