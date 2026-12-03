"use client";

import { doc } from "firebase/firestore";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo } from "react";
import { LiveBadge } from "@/components/ui/Field";
import { ContributionForm } from "@/features/contributions/ContributionForm";
import type { ContributionView } from "@/features/espace/live";
import { useLiveDoc } from "@/hooks/useLive";
import { firestore } from "@/lib/firebase-client";

export default function ContributionDetailPage() {
  const params = useParams<{ id: string }>();
  const id = typeof params?.id === "string" ? params.id : null;
  const ref = useMemo(() => (id ? doc(firestore(), "gdf_contributions", id) : null), [id]);
  const live = useLiveDoc<ContributionView>(ref);
  const c = live.data;

  return (
    <>
      <header className="page-head">
        <p className="eyebrow"><Link className="link" href="/espace/contributions">Mes contributions</Link></p>
        <h1>{c ? c.title : "Proposition"}</h1>
        <p style={{ marginTop: "0.8rem" }}><LiveBadge status={live.status} /></p>
      </header>
      {live.status === "loading" ? (
        <p className="muted" role="status">Chargement de la proposition…</p>
      ) : live.status === "error" && !c ? (
        <p className="notice notice--error" role="alert">{live.error}</p>
      ) : !c ? (
        <div className="empty">
          <h2>Proposition introuvable</h2>
          <p>Elle a peut-être été supprimée, ou elle ne vous appartient pas.</p>
          <p style={{ marginTop: "1rem" }}><Link className="btn btn--ghost" href="/espace/contributions">Retour à mes contributions</Link></p>
        </div>
      ) : (
        <ContributionForm key={`${c.id}-${c.status}`} initial={c} />
      )}
    </>
  );
}
