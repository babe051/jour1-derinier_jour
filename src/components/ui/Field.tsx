import { useId, type ReactNode } from "react";

/** Champ de formulaire accessible : label lié, aide et erreur reliées via aria-describedby. */
export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  children: (p: { id: string; "aria-describedby"?: string; "aria-invalid"?: boolean; "aria-required"?: boolean }) => ReactNode;
}) {
  const id = useId();
  const hintId = `${id}-h`;
  const errId = `${id}-e`;
  const describedBy = [hint ? hintId : "", error ? errId : ""].filter(Boolean).join(" ") || undefined;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {hint ? (
        <p className="hint" id={hintId}>
          {hint}
        </p>
      ) : null}
      {children({ id, "aria-describedby": describedBy, "aria-invalid": error ? true : undefined })}
      {error ? (
        <p className="error-text" id={errId} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function LiveBadge({ status }: { status: "loading" | "live" | "reconnecting" | "error" }) {
  const text = { loading: "Connexion…", live: "Suivi en direct actif", reconnecting: "Hors ligne : reconnexion en cours…", error: "Suivi en direct interrompu" }[status];
  return (
    <span className="live-dot" data-state={status === "reconnecting" ? "offline" : status}>
      {text}
    </span>
  );
}
