"use client";

import { onSnapshot, type DocumentReference, type Query } from "firebase/firestore";
import { useEffect, useState } from "react";

export type LiveStatus = "loading" | "live" | "reconnecting" | "error";
export interface LiveState<T> {
  data: T;
  status: LiveStatus;
  error: string | null;
}

/** Abonnement temps réel à un document. `ref` doit être mémoïsé par l'appelant (useMemo) ; nettoyage au démontage. */
export function useLiveDoc<T>(ref: DocumentReference | null): LiveState<(T & { id: string }) | null> {
  const [state, setState] = useState<LiveState<(T & { id: string }) | null>>({ data: null, status: "loading", error: null });
  useEffect(() => {
    if (!ref) {
      setState({ data: null, status: "loading", error: null });
      return;
    }
    setState((s) => ({ ...s, status: "loading" }));
    const unsub = onSnapshot(
      ref,
      { includeMetadataChanges: true },
      (snap) => {
        const offline = snap.metadata.fromCache && typeof navigator !== "undefined" && !navigator.onLine;
        setState({ data: snap.exists() ? ({ id: snap.id, ...snap.data() } as T & { id: string }) : null, status: offline ? "reconnecting" : "live", error: null });
      },
      (err) => setState((s) => ({ ...s, status: "error", error: err.code === "permission-denied" ? "Accès refusé à cette ressource." : "Le suivi en direct est interrompu." })),
    );
    return unsub;
  }, [ref]);
  return state;
}

export function useLiveQuery<T>(q: Query | null): LiveState<(T & { id: string })[]> {
  const [state, setState] = useState<LiveState<(T & { id: string })[]>>({ data: [], status: "loading", error: null });
  useEffect(() => {
    if (!q) {
      setState({ data: [], status: "loading", error: null });
      return;
    }
    setState((s) => ({ ...s, status: "loading" }));
    const unsub = onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        const offline = snap.metadata.fromCache && typeof navigator !== "undefined" && !navigator.onLine;
        setState({ data: snap.docs.map((d) => ({ id: d.id, ...d.data() }) as T & { id: string }), status: offline ? "reconnecting" : "live", error: null });
      },
      (err) => setState((s) => ({ ...s, status: "error", error: err.code === "permission-denied" ? "Accès refusé." : "Le suivi en direct est interrompu." })),
    );
    return unsub;
  }, [q]);
  return state;
}

/** Millisecondes depuis un Timestamp Firestore (ou null). */
export function ms(t: unknown): number | null {
  if (t && typeof (t as { toMillis?: unknown }).toMillis === "function") return (t as { toMillis: () => number }).toMillis();
  return null;
}
export function fmtDate(t: unknown, opts: Intl.DateTimeFormatOptions = { dateStyle: "long", timeStyle: "short" }): string {
  const v = ms(t);
  return v === null ? "—" : new Intl.DateTimeFormat("fr-FR", opts).format(new Date(v));
}
