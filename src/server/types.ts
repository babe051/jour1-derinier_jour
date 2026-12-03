import type { Timestamp } from "firebase-admin/firestore";
import type { RequestStatus } from "@/domain/accreditation";
import type { ContributionKind, ContributionStatus, ContributionCategory } from "@/domain/contribution";
import type { Permission } from "@/domain/roles";
import type { RetentionKey } from "@/domain/retention";

export interface RequestDoc {
  id: string;
  applicantUid: string;
  displayName: string;
  collection: string;
  area: ContributionCategory;
  motivation: string;
  status: RequestStatus;
  assigneeUid: string | null;
  pause: { reason: string; kind: "clarification" | "hold"; at: Timestamp } | null;
  clarification: { question: string; askedAt: Timestamp; response: string | null; respondedAt: Timestamp | null } | null;
  decisionReason: string | null;
  accreditationId: string | null;
  provisioningError: string | null;
  version: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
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
  activatedAt: Timestamp;
  closedAt: Timestamp | null;
  onboarding: { done: string[]; updatedAt: Timestamp | null };
}

export interface ContributionDoc {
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
  createdAt: Timestamp;
  updatedAt: Timestamp;
  submittedAt: Timestamp | null;
  decidedAt: Timestamp | null;
}

export interface DepartureDoc {
  uid: string;
  accreditationId: string;
  status: "scheduled" | "canceled" | "executed";
  initiatedBy: "self" | "staff";
  initiatedReason: string | null;
  closureAt: Timestamp;
  retention: RetentionKey;
  retentionUntil: Timestamp | null;
  remindersSent: string[];
  history: { type: string; at: Timestamp; by: "self" | "staff" | "system" }[];
  createdAt: Timestamp;
  executedAt: Timestamp | null;
}
