import type { ReactNode } from "react";
import { PUBLIC_STAGE_LABEL, STATUS_LABEL, publicStage, type RequestStatus } from "@/domain/accreditation";
import { IconCheck, IconClock, IconDot, IconPause, IconSend, IconX } from "./Icons";

export type Tone = "ok" | "wip" | "pause" | "ko" | "idle";
const ICON: Record<Tone, ReactNode> = { ok: <IconCheck />, wip: <IconDot />, pause: <IconPause />, ko: <IconX />, idle: <IconClock /> };

/** Pastille : icône + texte, jamais la couleur seule. */
export function Chip({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className={`st st--${tone}`}>
      {ICON[tone]}
      <span>{children}</span>
    </span>
  );
}

export function RequestChip({ status }: { status: RequestStatus }) {
  const stage = publicStage(status);
  const tone: Tone = stage === "validated" ? "ok" : stage === "paused" ? "pause" : stage === "rejected" ? "ko" : stage === "sent" ? "idle" : "wip";
  return (
    <span className={`st st--${tone}`}>
      {stage === "sent" ? <IconSend /> : ICON[tone]}
      <span>{STATUS_LABEL[status]}</span>
      <span className="sr-only"> (étape : {PUBLIC_STAGE_LABEL[stage]})</span>
    </span>
  );
}
