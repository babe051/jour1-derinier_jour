"use client";

import { onValue, ref } from "firebase/database";
import { useEffect, useMemo, useState } from "react";
import { P } from "@/domain/paths";
import { rtdb } from "@/lib/firebase-client";
import type { LiveStatus } from "@/hooks/useLive";

/** Propose les propositions de tous les auteurs en une liste plate (plus récemment modifiée d'abord). */
export function flattenContributions<T>(val: unknown): (T & { id: string; authorUid: string; updatedAt?: number })[] {
  const rows: (T & { id: string; authorUid: string; updatedAt?: number })[] = [];
  if (!val || typeof val !== "object") return rows;
  for (const [authorUid, byId] of Object.entries(val as Record<string, unknown>)) {
    if (!byId || typeof byId !== "object") continue;
    for (const [id, c] of Object.entries(byId as Record<string, unknown>)) {
      if (c && typeof c === "object") rows.push({ authorUid, ...(c as object), id } as T & { id: string; authorUid: string; updatedAt?: number });
    }
  }
  return rows.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
}

/** Abonnement temps réel aux propositions de tous les auteurs (administrateurs uniquement, selon les règles). */
export function useAllContributions<T>(max = 200): { data: (T & { id: string; authorUid: string })[]; status: LiveStatus; error: string | null } {
  const [state, setState] = useState<{ raw: unknown; error: string | null; ok: boolean }>({ raw: null, error: null, ok: false });
  const [connected, setConnected] = useState(true);
  useEffect(() => onValue(ref(rtdb(), ".info/connected"), (s) => setConnected(s.val() === true)), []);
  useEffect(
    () =>
      onValue(
        ref(rtdb(), P.contributionsAll),
        (snap) => setState({ raw: snap.val(), error: null, ok: true }),
        (err) => {
          const code = (err as { code?: string }).code;
          setState({ raw: null, error: code === "PERMISSION_DENIED" || code === "permission-denied" ? "Accès refusé à cette ressource." : "Le suivi en direct est interrompu.", ok: false });
        },
      ),
    [],
  );
  const data = useMemo(() => flattenContributions<T>(state.raw).slice(0, max), [state.raw, max]);
  if (state.error) return { data: [], status: "error", error: state.error };
  if (!state.ok) return { data: [], status: "loading", error: null };
  return { data, status: connected ? "live" : "reconnecting", error: null };
}
