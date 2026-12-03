"use client";

import { limitToLast, onValue, orderByChild, query, ref, type DataSnapshot, type Query } from "firebase/database";
import { useEffect, useState } from "react";
import { rtdb } from "@/lib/firebase-client";

export type LiveStatus = "loading" | "live" | "reconnecting" | "error";
export interface LiveState<T> {
  data: T;
  status: LiveStatus;
  error: string | null;
}

const errMsg = (code: string | undefined) => (code === "PERMISSION_DENIED" || code === "permission-denied" ? "Accès refusé à cette ressource." : "Le suivi en direct est interrompu.");

/** État de la connexion RTDB (.info/connected) partagé : « reconnecting » quand le socket est coupé. */
function useConnected(): boolean {
  const [connected, setConnected] = useState(true);
  useEffect(() => {
    const unsub = onValue(ref(rtdb(), ".info/connected"), (s) => setConnected(s.val() === true));
    return unsub;
  }, []);
  return connected;
}

/**
 * Abonnement temps réel à UN nœud (`path` = chemin gdf/...). `null` → pas d'abonnement.
 * `data` vaut null si le nœud n'existe pas ; `id` = dernière clé du chemin. Nettoyage au démontage.
 */
export function useLiveDoc<T>(path: string | null): LiveState<(T & { id: string }) | null> {
  const [state, setState] = useState<{ path: string | null; data: (T & { id: string }) | null; error: string | null; ok: boolean }>({ path: null, data: null, error: null, ok: false });
  const connected = useConnected();
  useEffect(() => {
    if (!path) return;
    const unsub = onValue(
      ref(rtdb(), path),
      (snap: DataSnapshot) => {
        const v = snap.val();
        const id = snap.key ?? "";
        setState({ path, data: v === null ? null : typeof v === "object" ? ({ ...v, id } as T & { id: string }) : ({ value: v, id } as unknown as T & { id: string }), error: null, ok: true });
      },
      (err) => setState({ path, data: null, error: errMsg((err as { code?: string }).code), ok: false }),
    );
    return unsub;
  }, [path]);
  if (!path || state.path !== path) return { data: null, status: "loading", error: null };
  if (state.error) return { data: null, status: "error", error: state.error };
  return { data: state.data, status: connected ? "live" : "reconnecting", error: null };
}

export interface ListOptions {
  /** Champ de tri (nécessite un .indexOn côté règles). Défaut : clé. */
  orderBy?: string;
  /** Garde les N derniers (selon le tri). */
  limit?: number;
}

/**
 * Abonnement temps réel à une LISTE d'enfants (`path/{id}`). Retour trié selon `orderBy` croissant
 * (inverser côté appelant pour « récent d'abord »).
 */
export function useLiveQuery<T>(path: string | null, opts: ListOptions = {}): LiveState<(T & { id: string })[]> {
  const { orderBy, limit } = opts;
  const [state, setState] = useState<{ key: string | null; data: (T & { id: string })[]; error: string | null }>({ key: null, data: [], error: null });
  const connected = useConnected();
  const key = path ? `${path}|${orderBy ?? ""}|${limit ?? ""}` : null;
  useEffect(() => {
    if (!path || !key) return;
    let q: Query = ref(rtdb(), path);
    if (orderBy) q = query(q, orderByChild(orderBy), ...(limit ? [limitToLast(limit)] : []));
    else if (limit) q = query(q, limitToLast(limit));
    const unsub = onValue(
      q,
      (snap) => {
        const rows: (T & { id: string })[] = [];
        snap.forEach((child) => {
          const v = child.val();
          if (v && typeof v === "object") rows.push({ ...v, id: child.key ?? "" } as T & { id: string });
        });
        setState({ key, data: rows, error: null });
      },
      (err) => setState({ key, data: [], error: errMsg((err as { code?: string }).code) }),
    );
    return unsub;
  }, [path, orderBy, limit, key]);
  if (!key || state.key !== key) return { data: [], status: "loading", error: null };
  if (state.error) return { data: [], status: "error", error: state.error };
  return { data: state.data, status: connected ? "live" : "reconnecting", error: null };
}

/** Millisecondes depuis un horodatage (number). */
export function ms(t: unknown): number | null {
  return typeof t === "number" && Number.isFinite(t) ? t : null;
}
export function fmtDate(t: unknown, opts: Intl.DateTimeFormatOptions = { dateStyle: "long", timeStyle: "short" }): string {
  const v = ms(t);
  return v === null ? "—" : new Intl.DateTimeFormat("fr-FR", opts).format(new Date(v));
}
