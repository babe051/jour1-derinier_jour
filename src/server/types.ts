import type { RequestStatus } from "@/domain/accreditation";
import type { ContributionKind, ContributionStatus, ContributionCategory } from "@/domain/contribution";
import type { Permission } from "@/domain/roles";
import type { RetentionKey } from "@/domain/retention";

/** Formes stockées dans Realtime Database. Horodatages = ms. Tableaux vides et null = absents. */
export interface RequestDoc {
  id: string;
  applicantUid: string;
  displayName: string;
  collection: string;
  area: ContributionCategory;
  motivation: string;
  /** Responsable nommé par le demandeur (absent pour les demandes antérieures). */
  managerEmail?: string;
  managerUid?: string;
  status: RequestStatus;
  assigneeUid?: string;
  pause?: { reason: string; kind: "clarification" | "hold"; at: number };
  clarification?: { question: string; askedAt: number; response?: string; respondedAt?: number };
  decisionReason?: string;
  accreditationId?: string;
  provisioningError?: string;
  version: number;
  createdAt: number;
  updatedAt: number;
}

export interface MembershipDoc {
  uid: string;
  accreditationId: string;
  requestId: string;
  displayName: string;
  role: "contributor";
  permissions: Permission[];
  collection: string;
  status: "active" | "closed";
  activatedAt: number;
  closedAt?: number;
  onboarding?: { done?: string[]; updatedAt?: number };
}

export interface ContributionDoc {
  id: string;
  authorUid: string;
  authorAlias: string;
  title: string;
  description: string;
  collection: string;
  category: ContributionCategory;
  year: number;
  kind: ContributionKind;
  sources?: string[];
  status: ContributionStatus;
  reviewNote?: string;
  createdAt: number;
  updatedAt: number;
  submittedAt?: number;
  decidedAt?: number;
}

export interface DepartureDoc {
  uid: string;
  accreditationId: string;
  status: "scheduled" | "canceled" | "executed";
  initiatedBy: "self" | "staff";
  initiatedReason?: string;
  closureAt: number;
  retention: RetentionKey;
  retentionUntil?: number;
  remindersSent?: string[];
  history: { type: string; at: number; by: "self" | "staff" | "system" }[];
  createdAt: number;
  executedAt?: number;
}
