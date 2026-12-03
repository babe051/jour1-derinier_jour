"use client";

import Link from "next/link";
import { LiveBadge } from "@/components/ui/Field";
import { CONTRIBUTION_STATUSES, CONTRIBUTION_STATUS_LABEL } from "@/domain/contribution";
import { arr } from "@/domain/paths";
import { ONBOARDING_STEPS, onboardingProgress } from "@/domain/onboarding";
import { RETENTION_OPTIONS } from "@/domain/retention";
import { useAuth } from "@/features/auth/AuthProvider";
import { useDeparture, useMyContributions } from "@/features/espace/live";
import { GuardianPass, derivePassStatus } from "@/features/pass/GuardianPass";
import { fmtDate } from "@/hooks/useLive";

export default function EspaceDashboard() {
  const { membership } = useAuth();
  const active = membership?.status === "active";
  const contribs = useMyContributions(active);
  const dep = useDeparture();
  if (!membership) return null;

  const progress = onboardingProgress(arr(membership.onboarding?.done));
  const nextStep = ONBOARDING_STEPS.find((s) => !(arr(membership.onboarding?.done)).includes(s.key));
  const counts = CONTRIBUTION_STATUSES.map((s) => ({ s, n: contribs.data.filter((c) => c.status === s).length }));
  const total = contribs.data.length;
  const status = derivePassStatus(membership, dep.data);
  const d = dep.data;

  let cta: { text: string; href: string; label: string };
  if (d?.status === "scheduled") {
    cta = { text: `Votre mission se termine le ${fmtDate(d.closureAt)}. Vous pouvez encore annuler.`, href: "/espace/depart", label: "Gérer ma fin de mission" };
  } else if (!progress.complete && nextStep) {
    cta = { text: `Prochaine étape du parcours d'accueil : « ${nextStep.title} ».`, href: "/espace/parcours", label: "Poursuivre le parcours" };
  } else if (contribs.status === "live" && contribs.data.some((c) => c.status === "changes_requested")) {
    cta = { text: "Un administrateur demande des modifications sur l'une de vos propositions.", href: "/espace/contributions", label: "Voir mes contributions" };
  } else if (contribs.status === "live" && total === 0) {
    cta = { text: "Aucune proposition pour l'instant : commencez par un brouillon.", href: "/espace/contributions/nouvelle", label: "Proposer une réussite" };
  } else {
    cta = { text: "Enrichissez les collections du musée avec une nouvelle proposition.", href: "/espace/contributions/nouvelle", label: "Nouvelle proposition" };
  }

  return (
    <>
      <header className="page-head">
        <p className="eyebrow">Mon espace Gardien</p>
        <h1>Bonjour, {membership.displayName}</h1>
        <p className="lede">Votre tableau de bord : accréditation, accueil, propositions et fin de mission.</p>
      </header>

      <div className="stack-lg">
        <section className="panel panel--paper" aria-labelledby="cta-title">
          <h2 id="cta-title">Et maintenant ?</h2>
          <p>{cta.text}</p>
          <p style={{ marginTop: "1rem" }}><Link className="btn btn--ink" href={cta.href}>{cta.label}</Link></p>
        </section>

        <div className="grid-2">
          <section aria-labelledby="pass-sum" className="stack">
            <h2 id="pass-sum">Mon passeport</h2>
            <GuardianPass
              displayName={membership.displayName}
              accreditationId={membership.accreditationId}
              collection={membership.collection}
              activatedAt={membership.activatedAt}
              status={status}
            />
            <p><Link className="link" href="/espace/passeport">Ouvrir et imprimer le passeport</Link></p>
          </section>

          <div className="stack">
            <section className="panel" aria-labelledby="onb-title">
              <h2 id="onb-title">Parcours d’accueil</h2>
              <p className="small" role="status">
                {progress.count} étape{progress.count > 1 ? "s" : ""} sur {progress.total} terminée{progress.count > 1 ? "s" : ""}
                {progress.complete ? " : parcours terminé." : "."}
              </p>
              <div className="progress" role="progressbar" aria-label="Progression du parcours d'accueil" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.count} style={{ margin: "0.7rem 0 1rem" }}>
                <span style={{ width: `${(progress.count / progress.total) * 100}%` }} />
              </div>
              <Link className="btn btn--ghost btn--sm" href="/espace/parcours">{progress.complete ? "Revoir le parcours" : progress.count === 0 ? "Commencer" : "Reprendre"}</Link>
            </section>

            <section className="panel" aria-labelledby="contrib-title">
              <div className="row row--between">
                <h2 id="contrib-title" style={{ marginBottom: 0 }}>Mes contributions</h2>
                <LiveBadge status={contribs.status} />
              </div>
              {contribs.status === "loading" ? (
                <p className="muted" role="status" style={{ marginTop: "0.8rem" }}>Chargement…</p>
              ) : contribs.status === "error" ? (
                <p className="notice notice--error" role="alert" style={{ marginTop: "0.8rem" }}>{contribs.error}</p>
              ) : total === 0 ? (
                <p className="muted" style={{ marginTop: "0.8rem" }}>Vous n’avez pas encore de proposition.</p>
              ) : (
                <>
                  <p style={{ margin: "0.8rem 0" }}>{total} proposition{total > 1 ? "s" : ""} au total.</p>
                  <ul className="stack">
                    {counts.filter((c) => c.n > 0).map(({ s, n }) => (
                      <li key={s} className="row row--between">
                        <span>{CONTRIBUTION_STATUS_LABEL[s]}</span>
                        <strong>{n}</strong>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <p style={{ marginTop: "1rem" }}><Link className="link" href="/espace/contributions">Voir toutes mes contributions</Link></p>
            </section>

            <section className="panel" aria-labelledby="dep-title">
              <h2 id="dep-title">Fin de mission</h2>
              {dep.status === "loading" ? (
                <p className="muted" role="status">Chargement…</p>
              ) : dep.status === "error" ? (
                <p className="notice notice--error" role="alert">{dep.error}</p>
              ) : d?.status === "scheduled" ? (
                <p>
                  Départ programmé le <strong>{fmtDate(d.closureAt)}</strong>
                  {d.initiatedBy === "staff" ? ", à l'initiative d'un administrateur" : ""}. Conservation des données : {RETENTION_OPTIONS[d.retention]?.label ?? d.retention}.
                </p>
              ) : d?.status === "executed" ? (
                <p>Votre mission est terminée.</p>
              ) : (
                <p>Aucun départ programmé. Votre accréditation est active.</p>
              )}
              <p style={{ marginTop: "1rem" }}><Link className="link" href="/espace/depart">{d?.status === "scheduled" ? "Voir ou annuler mon départ" : "Terminer ma mission"}</Link></p>
            </section>
          </div>
        </div>

        <p className="small muted">
          <Link className="link" href="/espace/activation">Récapitulatif d’activation</Link> · <Link className="link" href="/espace/profil">Profil et permissions</Link>
        </p>
      </div>
    </>
  );
}
