"use client";

import { useMemo } from "react";
import { P } from "@/domain/paths";
import type { ContributionCategory, ContributionKind, ContributionStatus } from "@/domain/contribution";
import type { RetentionKey } from "@/domain/retention";
import { useAuth } from "@/features/auth/AuthProvider";
import { ms, useLiveDoc, useLiveQuery } from "@/hooks/useLive";

export interface DepartureView {
  uid: string;
  accreditationId: string;
  status: "scheduled" | "canceled" | "executed";
  initiatedBy: "self" | "staff";
  initiatedReason: string | null;
  closureAt: number | null;
  retention: RetentionKey;
  retentionUntil: number | null;
  remindersSent: string[];
  history: { type: string; at: number; by: "self" | "staff" | "system" }[];
  executedAt: number | null;
  /** Instantané de continuité écrit à la clôture. */
  continuity: { total: number; reassigned: number; unresolved: number; percent: number; at: number } | null;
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
  createdAt: number | null;
  updatedAt: number | null;
  submittedAt: number | null;
  decidedAt: number | null;
}

/** Document de départ du Gardien connecté (temps réel). `null` si aucun départ n'a jamais été programmé. */
export function useDeparture() {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  return useLiveDoc<DepartureView>(uid ? P.departure(uid) : null);
}

/** Propositions du Gardien connecté, les plus récemment modifiées d'abord (tri côté client : pas d'index composite requis). */
export function useMyContributions(enabled = true) {
  const { user } = useAuth();
  const uid = enabled && user ? user.uid : null;
  const live = useLiveQuery<ContributionView>(uid ? P.contributionsOf(uid) : null);
  const data = useMemo(
    () =>
      [...live.data].sort((a, b) => {
        return (ms(b.updatedAt) ?? 0) - (ms(a.updatedAt) ?? 0);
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
export const BY_LABEL: Record<string, string> = { self: "par vous", staff: "par un administrateur", system: "automatiquement" };
