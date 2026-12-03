"use client";

import Link from "next/link";
import { CATEGORY_LABEL, CONTRIBUTION_STATUS_LABEL } from "@/domain/contribution";
import { LiveBadge } from "@/components/ui/Field";
import { ContributionStatusChip, KindChip } from "@/features/contributions/ContributionForm";
import { useMyContributions } from "@/features/espace/live";
import { collectionTitle } from "@/features/pass/GuardianPass";
import { fmtDate } from "@/hooks/useLive";

export default function ContributionsPage() {
  const live = useMyContributions();
  return (
    <>
      <header className="page-head">
        <p className="eyebrow">Mon espace</p>
        <h1>Mes contributions</h1>
        <p className="lede">Suivez l’état de vos propositions, de brouillon à décision des administrateurs.</p>
        <div className="row" style={{ marginTop: "1rem" }}>
          <Link className="btn btn--primary" href="/espace/contributions/nouvelle">Nouvelle proposition</Link>
          <LiveBadge status={live.status} />
        </div>
      </header>

      {live.status === "loading" ? (
        <p className="muted" role="status">Chargement de vos propositions…</p>
      ) : live.status === "error" ? (
        <p className="notice notice--error" role="alert">{live.error}</p>
      ) : live.data.length === 0 ? (
        <div className="empty">
          <h2>Aucune proposition pour l’instant</h2>
          <p>Documentez une réussite de l’Humanité ou imaginez un avenir : votre première proposition commence par un brouillon.</p>
          <p style={{ marginTop: "1rem" }}><Link className="btn btn--primary" href="/espace/contributions/nouvelle">Créer ma première proposition</Link></p>
        </div>
      ) : (
        <ul className="stack">
          {live.data.map((c) => (
            <li key={c.id} className="panel stack">
              <div className="row">
                <ContributionStatusChip status={c.status} />
                <KindChip kind={c.kind} />
              </div>
              <h2 style={{ marginBottom: 0 }}>
                <Link className="link" href={`/espace/contributions/${c.id}`}>{c.title}</Link>
              </h2>
              <p className="muted small">
                {collectionTitle(c.collection)} · {CATEGORY_LABEL[c.category] ?? c.category} · {c.year} · modifiée le {fmtDate(c.updatedAt)}
              </p>
              {(c.status === "changes_requested" || c.status === "rejected") ? (
                <p className={`notice ${c.status === "rejected" ? "notice--error" : ""}`}>
                  <span>{CONTRIBUTION_STATUS_LABEL[c.status]}</span>
                  <br />
                  <span style={{ fontWeight: 400 }}>{c.reviewNote || "Aucun commentaire du administrateur."}</span>
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
