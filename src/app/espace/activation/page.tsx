"use client";

import Link from "next/link";
import { LiveBadge } from "@/components/ui/Field";
import { P, arr } from "@/domain/paths";
import { PERMISSION_LABEL, type Permission } from "@/domain/roles";
import { useAuth } from "@/features/auth/AuthProvider";
import { collectionTitle } from "@/features/pass/GuardianPass";
import { fmtDate, useLiveDoc } from "@/hooks/useLive";

interface SummaryView {
  requestId: string;
  uid: string;
  accreditationId: string;
  displayName: string;
  role: string;
  permissions: string[];
  collection: string;
  activatedAt: number | null;
  nextSteps: string[];
  onboardingPath: string;
  deliveredTo: string[];
}

export default function ActivationPage() {
  const { membership } = useAuth();
  const requestId = membership?.requestId ?? null;
  const live = useLiveDoc<SummaryView>(requestId ? P.summary(requestId) : null);
  const s = live.data;
  const recipients = arr(s?.deliveredTo).length;

  return (
    <>
      <header className="page-head">
        <p className="eyebrow">Mon espace</p>
        <h1>Récapitulatif d’activation</h1>
        <p className="lede">Voici ce qui a été créé lorsque votre demande a été validée.</p>
        <p style={{ marginTop: "0.8rem" }}><LiveBadge status={live.status} /></p>
      </header>

      {live.status === "loading" ? (
        <p className="muted" role="status">Chargement du récapitulatif…</p>
      ) : live.status === "error" ? (
        <p className="notice notice--error" role="alert">{live.error}</p>
      ) : !s ? (
        <div className="empty">
          <h2>Récapitulatif indisponible</h2>
          <p>Aucun récapitulatif d’activation n’est associé à votre compte.</p>
          <p style={{ marginTop: "1rem" }}><Link className="btn btn--ghost" href="/espace">Retour au tableau de bord</Link></p>
        </div>
      ) : (
        <div className="grid-2">
          <section className="panel stack" aria-labelledby="act-account">
            <h2 id="act-account">Votre compte Gardien</h2>
            <dl className="stack">
              <div><dt className="muted small">Identifiant d’accréditation</dt><dd><code>{s.accreditationId}</code></dd></div>
              <div><dt className="muted small">Nom affiché</dt><dd>{s.displayName}</dd></div>
              <div><dt className="muted small">Rôle</dt><dd>{s.role}</dd></div>
              <div><dt className="muted small">Collection</dt><dd>{collectionTitle(s.collection)}</dd></div>
              <div><dt className="muted small">Activé le</dt><dd>{fmtDate(s.activatedAt)}</dd></div>
            </dl>
            <p className="hint">
              Ce récapitulatif ne contient ni mot de passe ni jeton. Il a été transmis à {recipients} destinataire{recipients > 1 ? "s" : ""}
              {" "}(vous-même et l’équipe de conservation concernée).
            </p>
          </section>

          <div className="stack">
            <section className="panel" aria-labelledby="act-perms">
              <h2 id="act-perms">Vos permissions</h2>
              <ul className="stack">
                {arr(s.permissions).map((p) => (
                  <li key={p}>{PERMISSION_LABEL[p as Permission] ?? p}</li>
                ))}
              </ul>
            </section>
            <section className="panel" aria-labelledby="act-next">
              <h2 id="act-next">Prochaines étapes</h2>
              <ol className="stack" style={{ paddingLeft: "1.2rem", listStyle: "decimal" }}>
                {arr(s.nextSteps).map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ol>
              <p style={{ marginTop: "1rem" }}>
                <Link className="btn btn--primary" href="/espace/parcours">Commencer le parcours d’accueil</Link>
              </p>
            </section>
          </div>
        </div>
      )}
    </>
  );
}
