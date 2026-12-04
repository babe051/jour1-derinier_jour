"use client";

import Link from "next/link";
import { useAuth } from "@/features/auth/AuthProvider";
import { useDeparture } from "@/features/espace/live";
import { GuardianPass, derivePassStatus } from "@/features/pass/GuardianPass";
import { LifePass } from "@/features/pass/LifePass";

export default function PasseportPage() {
  const { membership } = useAuth();
  const dep = useDeparture();
  if (!membership) return null;
  const status = derivePassStatus(membership, dep.data);
  return (
    <>
      <header className="page-head">
        <p className="eyebrow">Mon espace</p>
        <h1>Passeport du Gardien</h1>
        <p className="lede">Votre accréditation au Musée des Réussites de l’Humanité 2046. Elle ne contient aucun secret et peut être présentée telle quelle.</p>
      </header>
      <div className="stack-lg">
        {dep.status === "error" ? <p className="notice notice--error" role="alert">{dep.error} Le statut affiché peut être incomplet.</p> : null}
        <GuardianPass
          displayName={membership.displayName}
          accreditationId={membership.accreditationId}
          collection={membership.collection}
          activatedAt={membership.activatedAt}
          status={status}
        />
        <LifePass />
        <div className="row">
          <button type="button" className="btn btn--primary" onClick={() => window.print()}>Imprimer le passeport</button>
          <Link className="btn btn--ghost" href="/espace/activation">Voir le récapitulatif d’activation</Link>
        </div>
        <p className="hint" style={{ maxWidth: 560 }}>
          Ce passeport atteste de votre rôle dans le portail. Il ne donne aucun droit à lui seul : vos permissions sont vérifiées par le serveur à chaque action.
        </p>
      </div>
    </>
  );
}
