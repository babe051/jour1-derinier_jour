import { buildTimeline, type RequestStatus, type StageState } from "@/domain/accreditation";
import { IconCheck, IconClock, IconDot, IconPause, IconX } from "./Icons";

const STATE_TEXT: Record<StageState, string> = {
  completed: "terminée",
  current: "étape en cours",
  upcoming: "à venir",
  paused: "en pause",
  rejected: "refusée",
};
const STATE_ICON: Record<StageState, React.ReactNode> = {
  completed: <IconCheck />,
  current: <IconDot />,
  upcoming: <IconClock />,
  paused: <IconPause />,
  rejected: <IconX />,
};

/** Frise accessible : liste ordonnée, état écrit en toutes lettres + icône distincte (pas de couleur seule). */
export function RequestTimeline({ status }: { status: RequestStatus }) {
  const steps = buildTimeline(status);
  return (
    <ol className="timeline timeline--h" aria-label="Avancement de la demande">
      {steps.map((s) => (
        <li key={s.key} data-state={s.state} aria-current={s.state === "current" || s.state === "paused" || s.state === "rejected" ? "step" : undefined}>
          <span className="tl-icon">{STATE_ICON[s.state]}</span>
          <div className="tl-body">
            <h3>
              {s.label} <span className="tl-state">{STATE_TEXT[s.state]}</span>
            </h3>
            <p>{s.description}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
