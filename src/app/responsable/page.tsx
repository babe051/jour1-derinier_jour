"use client";

import Link from "next/link";
import { Guard } from "@/components/Guard";
import { LiveBadge } from "@/components/ui/Field";
import { Chip, RequestChip } from "@/components/ui/Status";
import { DEMO_COLLECTIONS } from "@/domain/collections";
import { P } from "@/domain/paths";
import { RETENTION_OPTIONS } from "@/domain/retention";
import { useAuth } from "@/features/auth/AuthProvider";
import { fmtDate, ms, useLiveDoc, useLiveQuery } from "@/hooks/useLive";
import type { DepartureDoc, MembershipDoc, RequestDoc } from "@/server/types";

interface IndexEntry {
  applicantUid: string;
  at: number;
}

const collectionTitle = (slug: string) => DEMO_COLLECTIONS.find((c) => c.slug === slug)?.title ?? slug;

/** Une personne rattachée au responsable : sa demande (lecture seule) et, si elle est active, son équipe. */
function PersonCard({ requestId, applicantUid }: { requestId: string; applicantUid: string }) {
  const req = useLiveDoc<RequestDoc>(P.request(requestId));
  const mem = useLiveDoc<MembershipDoc>(P.membership(applicantUid));
  const active = mem.data?.status === "active" && mem.data.requestId === requestId;
  const dep = useLiveDoc<DepartureDoc>(active ? P.departure(applicantUid) : null);
  const r = req.data;

  if (req.status === "loading") return <li className="panel muted"><span role="status">Chargement…</span></li>;
  if (!r) return <li className="panel muted">Demande indisponible (supprimée ou accès retiré).</li>;

  const d = dep.data;
  const scheduled = d?.status === "scheduled" ? d : null;
  return (
    <li className="panel stack" aria-label={r.displayName}>
      <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap", gap: "0.6rem" }}>
        <h2 style={{ margin: 0 }}>{r.displayName}</h2>
        <RequestChip status={r.status} />
      </div>
      <dl className="stack">
        <div><dt className="muted small">Collection</dt><dd>{collectionTitle(r.collection)}</dd></div>
        <div><dt className="muted small">Demande déposée le</dt><dd>{fmtDate(r.createdAt)}</dd></div>
        {active && (
          <>
            <div><dt className="muted small">Équipe</dt><dd><Chip tone="ok">Membre actif depuis le {fmtDate(mem.data?.activatedAt, { dateStyle: "long" })}</Chip></dd></div>
            <div>
              <dt className="muted small">Départ</dt>
              <dd>{scheduled ? `Clôture prévue le ${fmtDate(ms(scheduled.closureAt))}` : "Aucun départ programmé"}</dd>
            </div>
            {scheduled && (
              <div>
                <dt className="muted small">Conservation des données après le départ</dt>
                <dd>{RETENTION_OPTIONS[scheduled.retention]?.label ?? scheduled.retention}</dd>
              </div>
            )}
          </>
        )}
      </dl>
    </li>
  );
}

function ManagerView() {
  const { user } = useAuth();
  const live = useLiveQuery<IndexEntry>(user ? P.managerIndexOf(user.uid) : null);
  const rows = live.data;

  return (
    <div className="page">
      <div className="container page-top">
        <header className="page-head">
          <p className="eyebrow">Responsable</p>
          <h1>Mon équipe</h1>
          <p className="lede">
            Vous avez été désigné(e) comme responsable de ces personnes. Cette page est en lecture seule : vous suivez leur demande, leur activation et leur départ, mais vous ne validez rien. La décision revient aux administrateurs.
          </p>
          <p style={{ marginTop: "0.8rem" }}><LiveBadge status={live.status} /></p>
        </header>
        {live.status === "error" ? (
          <p className="notice notice--error" role="alert">{live.error}</p>
        ) : rows.length === 0 ? (
          <div className="empty">
            <h2>Aucune personne rattachée</h2>
            <p>Aucune demande ne vous désigne comme responsable pour le moment.</p>
            <p style={{ marginTop: "1rem" }}><Link className="btn btn--ghost" href="/">Retour à l&rsquo;accueil</Link></p>
          </div>
        ) : (
          <ul className="grid-2" aria-label="Personnes dont vous êtes responsable">
            {rows.map((e) => (
              <PersonCard key={e.id} requestId={e.id} applicantUid={e.applicantUid} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export default function ResponsablePage() {
  return (
    <Guard need="manager">
      <ManagerView />
    </Guard>
  );
}
