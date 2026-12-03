"use client";

import { collection, doc, query, where } from "firebase/firestore";
import { useMemo } from "react";
import type { ContributionCategory, ContributionKind, ContributionStatus } from "@/domain/contribution";
import type { RetentionKey } from "@/domain/retention";
import { useAuth } from "@/features/auth/AuthProvider";
import { firestore } from "@/lib/firebase-client";
import { useLiveDoc, useLiveQuery } from "@/hooks/useLive";

export interface DepartureView {
  uid: string;
  accreditationId: string;
  status: "scheduled" | "canceled" | "executed";
  initiatedBy: "self" | "staff";
  initiatedReason: string | null;
  closureAt: unknown;
  retention: RetentionKey;
  retentionUntil: unknown;
  remindersSent: string[];
  history: { type: string; at: unknown; by: "self" | "staff" | "system" }[];
  executedAt: unknown;
}

export interface ContributionView {
  id: string;
  authorUid: string | null;
  authorAlias: string;
  title: string;
  description: string;
  collection: string;
  category: ContributionCategory;
  year: number;
  kind: ContributionKind;
  sources: string[];
  status: ContributionStatus;
  reviewNote: string | null;
  createdAt: unknown;
  updatedAt: unknown;
  submittedAt: unknown;
  decidedAt: unknown;
}

/** Document de départ du Gardien connecté (temps réel). `null` si aucun départ n'a jamais été programmé. */
export function useDeparture() {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const ref = useMemo(() => (uid ? doc(firestore(), "gdf_departures", uid) : null), [uid]);
  return useLiveDoc<DepartureView>(ref);
}

/** Propositions du Gardien connecté, les plus récemment modifiées d'abord (tri côté client : pas d'index composite requis). */
export function useMyContributions(enabled = true) {
  const { user } = useAuth();
  const uid = enabled && user ? user.uid : null;
  const q = useMemo(() => (uid ? query(collection(firestore(), "gdf_contributions"), where("authorUid", "==", uid)) : null), [uid]);
  const live = useLiveQuery<ContributionView>(q);
  const data = useMemo(
    () =>
      [...live.data].sort((a, b) => {
        const av = (a.updatedAt as { toMillis?: () => number } | null)?.toMillis?.() ?? 0;
        const bv = (b.updatedAt as { toMillis?: () => number } | null)?.toMillis?.() ?? 0;
        return bv - av;
      }),
    [live.data],
  );
  return { ...live, data };
}

export const HISTORY_LABEL: Record<string, string> = {
  scheduled: "Fin de mission programmée",
  canceled: "Départ annulé",
  executed: "Adhésion clôturée",
  erasure_requested: "Effacement immédiat demandé",
};
export const BY_LABEL: Record<string, string> = { self: "par vous", staff: "par un conservateur", system: "automatiquement" };
