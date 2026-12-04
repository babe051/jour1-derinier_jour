"use client";

import { useMemo } from "react";
import { IconCheck, IconClock, IconDot, IconX } from "@/components/ui/Icons";
import { LIFE_STATE_LABEL, buildLifePass, type LifeState } from "@/domain/lifepass";
import { ONBOARDING_KEYS } from "@/domain/onboarding";
import { P } from "@/domain/paths";
import { useAuth } from "@/features/auth/AuthProvider";
import { useDeparture } from "@/features/espace/live";
import { fmtDate, ms, useLiveDoc } from "@/hooks/useLive";
import type { RequestDoc } from "@/server/types";

const TL_STATE: Record<LifeState, "completed" | "current" | "upcoming" | "rejected"> = { done: "completed", current: "current", upcoming: "upcoming", stopped: "rejected" };
const ICON: Record<LifeState, React.ReactNode> = { done: <IconCheck />, current: <IconDot />, upcoming: <IconClock />, stopped: <IconX /> };

/**
 * LifePass : le cycle de vie complet du compte (arrivée, activation, mission, départ, clôture, effacement) sur une seule frise,
 * alimenté en direct par les données réelles (demande, adhésion, départ). L'état est écrit en toutes lettres, icône distincte.
 */
export function LifePass() {
  const { membership } = useAuth();
  const dep = useDeparture();
  const req = useLiveDoc<RequestDoc>(membership?.requestId ? P.request(membership.requestId) : null);
  const d = dep.data;
  const r = req.data;

  const pass = useMemo(
    () =>
      buildLifePass({
        request: r ? { status: r.status, createdAt: ms(r.createdAt) ?? 0, updatedAt: ms(r.updatedAt) ?? 0, pauseReason: r.pause?.reason, decisionReason: r.decisionReason } : null,
        membership: membership
          ? { status: membership.status, activatedAt: ms(membership.activatedAt) ?? undefined, closedAt: ms(membership.closedAt) ?? undefined, onboardingDone: membership.onboarding?.done?.length ?? 0, onboardingTotal: ONBOARDING_KEYS.length }
          : null,
        departure: d ? { status: d.status, closureAt: ms(d.closureAt) ?? undefined, executedAt: ms(d.executedAt) ?? undefined, retention: d.retention, retentionUntil: ms(d.retentionUntil) ?? undefined } : null,
      }),
    [r, membership, d],
  );

  return (
    <section className="panel stack" aria-labelledby="lifepass-title">
      <h2 id="lifepass-title">LifePass : votre cycle de vie</h2>
      <p className="hint">De la demande à l&apos;effacement de vos données, sur une seule frise. Elle se met à jour en direct.</p>
      <div className="lifebar" aria-hidden="true">
        {pass.steps.map((s) => (
          <i key={s.key} data-state={TL_STATE[s.state]} />
        ))}
      </div>
      <ol className="timeline" aria-label="Cycle de vie du compte">
        {pass.steps.map((s, i) => (
          <li key={s.key} data-state={TL_STATE[s.state]} aria-current={i === pass.currentIndex && s.state !== "stopped" ? "step" : undefined}>
            <span className="tl-icon">{ICON[s.state]}</span>
            <div className="tl-body">
              <h3>
                {s.label} <span className="tl-state">{LIFE_STATE_LABEL[s.state]}</span>
              </h3>
              <p>{s.detail}</p>
              {s.at ? <p className="small muted">{s.atKind === "planned" ? "Prévu le " : "Le "}{fmtDate(s.at)}</p> : null}
            </div>
          </li>
        ))}
      </ol>
      <div>
        <h3>Prochaines actions</h3>
        <ul>
          {pass.next.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
