"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { IconCheck } from "@/components/ui/Icons";
import { arr } from "@/domain/paths";
import { ONBOARDING_STEPS, onboardingProgress } from "@/domain/onboarding";
import { useAuth } from "@/features/auth/AuthProvider";
import { errMsg } from "@/features/espace/errors";
import { useAnnounce } from "@/features/shared/Announcer";
import { api } from "@/lib/api";
import { MUSEUM_HOME_URL } from "@/lib/config";

const LAST = ONBOARDING_STEPS.length - 1;
const museumUrl = (path: string) => `${MUSEUM_HOME_URL.replace(/\/+$/, "")}${path}`;

export default function ParcoursPage() {
  const { membership } = useAuth();
  const announce = useAnnounce();
  const done = arr(membership?.onboarding?.done);
  const progress = onboardingProgress(done);
  const firstIncomplete = ONBOARDING_STEPS.findIndex((s) => !done.includes(s.key));
  // `null` : le parcours reprend automatiquement à la première étape incomplète (ou affiche le bilan).
  const [chosen, setChosen] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);

  const index = chosen ?? (firstIncomplete === -1 ? null : firstIncomplete);
  const step = index === null ? null : ONBOARDING_STEPS[index]!;

  useEffect(() => {
    if (!moved.current) return;
    heading.current?.focus();
  }, [index]);

  if (!membership) return null;

  function go(i: number | null) {
    moved.current = true;
    setError(null);
    setChosen(i);
  }

  async function markDone() {
    if (!step) return;
    setBusy(true);
    setError(null);
    try {
      await api("/membership/onboarding", { body: { step: step.key, done: true } });
      announce(`Étape « ${step.title} » marquée comme terminée.`);
      moved.current = true;
      setChosen(index !== null && index < LAST ? index + 1 : null);
    } catch (e) {
      const m = errMsg(e);
      setError(m);
      announce(m, true);
    } finally {
      setBusy(false);
    }
  }

  const header = (
    <header className="page-head">
      <p className="eyebrow">Mon espace</p>
      <h1>Parcours d’accueil</h1>
      <p className="lede">Sept étapes pour prendre vos marques. Votre progression est enregistrée : vous pouvez reprendre à tout moment.</p>
    </header>
  );

  const bar = (
    <div className="stack" style={{ marginBottom: "1.5rem" }}>
      <p className="small" role="status">
        <strong>{progress.count}</strong> étape{progress.count > 1 ? "s" : ""} sur {progress.total} terminée{progress.count > 1 ? "s" : ""}
      </p>
      <div className="progress" role="progressbar" aria-label="Progression du parcours d'accueil" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.count}>
        <span style={{ width: `${(progress.count / progress.total) * 100}%` }} />
      </div>
    </div>
  );

  const stepper = (
    <nav aria-label="Étapes du parcours" style={{ marginBottom: "1.75rem" }}>
      <ol className="stepper">
        {ONBOARDING_STEPS.map((s, i) => {
          const isDone = done.includes(s.key);
          return (
            <li key={s.key}>
              <button type="button" data-done={isDone} aria-current={i === index ? "step" : undefined} onClick={() => go(i)}>
                <span aria-hidden="true">{isDone ? <IconCheck width={16} height={16} /> : i + 1}</span>
                <span>{s.title}</span>
                <span className="sr-only">{isDone ? " (terminée)" : " (à faire)"}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );

  if (!step) {
    return (
      <>
        {header}
        {bar}
        {stepper}
        <section className="panel panel--paper stack" aria-labelledby="done-title" style={{ maxWidth: 640 }}>
          <h2 id="done-title" ref={heading} tabIndex={-1}>Parcours terminé</h2>
          <p>Vous connaissez maintenant les règles du musée et vos permissions. Vos propositions enrichiront les collections de 2006 à 2046.</p>
          <div className="row">
            <Link className="btn btn--ink" href="/espace/contributions/nouvelle">Proposer une réussite</Link>
            <Link className="btn btn--on-paper" href="/espace">Retour au tableau de bord</Link>
            <button type="button" className="btn btn--on-paper" onClick={() => go(0)}>Revoir le parcours</button>
          </div>
        </section>
      </>
    );
  }

  const stepDone = done.includes(step.key);
  const isContribution = step.key === "premiere-contribution";

  return (
    <>
      {header}
      {bar}
      {stepper}
      <section className="panel stack" aria-labelledby="step-title" style={{ maxWidth: 720 }}>
        <p className="eyebrow">Étape {index! + 1} sur {ONBOARDING_STEPS.length}</p>
        <h2 id="step-title" ref={heading} tabIndex={-1}>{step.title}</h2>
        <p className="lede">{step.summary}</p>
        {step.body.map((p) => (
          <p key={p}>{p}</p>
        ))}
        {step.museumLink ? (
          <p>
            <a className="link" href={museumUrl(step.museumLink.path)}>{step.museumLink.label}</a>
            <span className="muted small"> (musée public, dans le même onglet)</span>
          </p>
        ) : null}
        {isContribution ? (
          <p>
            <Link className="btn btn--primary" href="/espace/contributions/nouvelle">Créer mon premier brouillon</Link>
          </p>
        ) : null}
        {stepDone ? (
          <p className="notice notice--ok" role="status">Étape terminée.</p>
        ) : isContribution ? (
          <p className="notice notice--info">Cette étape se valide automatiquement dès qu’un brouillon existe : rien d’autre à faire ici.</p>
        ) : null}
        {error ? <p className="error-text" role="alert">{error}</p> : null}
        <div className="row row--between" style={{ marginTop: "0.5rem" }}>
          <button type="button" className="btn btn--ghost" onClick={() => go(index! - 1)} disabled={index === 0}>Précédent</button>
          <div className="row">
            {!stepDone && !isContribution ? (
              <button type="button" className="btn btn--primary" onClick={() => void markDone()} disabled={busy}>
                {busy ? "Enregistrement…" : "Marquer comme terminée"}
              </button>
            ) : null}
            {index! < LAST ? (
              <button type="button" className="btn btn--ghost" onClick={() => go(index! + 1)}>Suivant</button>
            ) : progress.complete ? (
              <button type="button" className="btn btn--primary" onClick={() => go(null)}>Voir le bilan</button>
            ) : null}
          </div>
        </div>
      </section>
    </>
  );
}
