"use client";

import { collection, limit, orderBy, query } from "firebase/firestore";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { REQUEST_STATUSES, STATUS_LABEL, type RequestStatus } from "@/domain/accreditation";
import { DEMO_COLLECTIONS } from "@/domain/collections";
import { RequestChip } from "@/components/ui/Status";
import { LiveBadge } from "@/components/ui/Field";
import { useAnnounce } from "@/features/shared/Announcer";
import { fmtDate, ms, useLiveQuery } from "@/hooks/useLive";
import { firestore } from "@/lib/firebase-client";
import type { RequestDoc } from "@/server/types";

type Row = Omit<RequestDoc, "id"> & { id: string };

const collectionTitle = (slug: string) => DEMO_COLLECTIONS.find((c) => c.slug === slug)?.title ?? slug;
const TO_HANDLE: RequestStatus[] = ["submitted", "under_review", "pending_decision", "paused", "provisioning_failed"];

export default function QueuePage() {
  const announce = useAnnounce();
  const q = useMemo(() => query(collection(firestore(), "gdf_requests"), orderBy("createdAt", "desc"), limit(200)), []);
  const { data, status, error } = useLiveQuery<Row>(q);
  const [filter, setFilter] = useState<RequestStatus | "all">("all");

  const known = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (status !== "live") return;
    if (known.current === null) {
      known.current = new Set(data.map((r) => r.id));
      return;
    }
    const seen = known.current;
    const fresh = data.filter((r) => !seen.has(r.id));
    fresh.forEach((r) => seen.add(r.id));
    if (fresh.length === 1) announce(`Nouvelle demande reçue : ${fresh[0]!.displayName}.`);
    else if (fresh.length > 1) announce(`${fresh.length} nouvelles demandes reçues.`);
  }, [data, status, announce]);

  const counts = useMemo(() => {
    const c = {} as Record<RequestStatus, number>;
    for (const s of REQUEST_STATUSES) c[s] = 0;
    for (const r of data) c[r.status] = (c[r.status] ?? 0) + 1;
    return c;
  }, [data]);
  const toHandle = TO_HANDLE.reduce((n, s) => n + counts[s], 0);
  const rows = filter === "all" ? data : data.filter((r) => r.status === filter);
  const loading = status === "loading";

  return (
    <>
      <header className="page-head">
        <div className="row row--between">
          <h1>Demandes d&apos;accréditation</h1>
          <LiveBadge status={status} />
        </div>
        <p className="lede">File des candidatures au rôle de Gardien du Futur, mise à jour en temps réel.</p>
      </header>

      {error ? (
        <div className="notice notice--error" role="alert">
          <p>{error}</p>
          <p className="small">Les données affichées peuvent ne plus être à jour. Rechargez la page si le problème persiste.</p>
        </div>
      ) : null}

      <section aria-labelledby="synthese" className="stack">
        <h2 id="synthese" className="sr-only">
          Synthèse
        </h2>
        <ul className="row" style={{ gap: "2rem" }}>
          <li>
            <strong style={{ fontSize: "1.8rem" }}>{loading ? "…" : data.length}</strong> <span className="muted">demandes reçues</span>
          </li>
          <li>
            <strong style={{ fontSize: "1.8rem" }}>{loading ? "…" : toHandle}</strong> <span className="muted">à traiter</span>
          </li>
          <li>
            <strong style={{ fontSize: "1.8rem" }}>{loading ? "…" : counts.active}</strong> <span className="muted">accréditations actives</span>
          </li>
        </ul>
      </section>

      <section aria-labelledby="liste" className="stack" style={{ marginTop: "1.5rem" }}>
        <h2 id="liste" className="section" style={{ marginTop: "1rem" }}>
          File des demandes
        </h2>
        <div className="row" role="group" aria-label="Filtrer par statut">
          <button type="button" className="btn btn--sm btn--ghost" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>
            Toutes ({data.length})
          </button>
          {REQUEST_STATUSES.filter((s) => counts[s] > 0 || filter === s).map((s) => (
            <button key={s} type="button" className="btn btn--sm btn--ghost" aria-pressed={filter === s} onClick={() => setFilter(s)}>
              {STATUS_LABEL[s]} ({counts[s]})
            </button>
          ))}
        </div>
        <p className="small muted" role="status">
          {loading ? "Chargement des demandes…" : `${rows.length} demande${rows.length > 1 ? "s" : ""} affichée${rows.length > 1 ? "s" : ""}.`}
        </p>

        {!loading && rows.length === 0 ? (
          <div className="empty">
            <p>{data.length === 0 ? "Aucune demande pour le moment. Les nouvelles candidatures apparaîtront ici automatiquement." : "Aucune demande ne correspond à ce filtre."}</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <caption>Demandes d&apos;accréditation, de la plus récente à la plus ancienne</caption>
              <thead>
                <tr>
                  <th scope="col">Candidat</th>
                  <th scope="col">Collection</th>
                  <th scope="col">Statut</th>
                  <th scope="col">Soumise le</th>
                  <th scope="col">Dernière mise à jour</th>
                  <th scope="col">
                    <span className="sr-only">Action</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={6} className="muted">
                      Chargement…
                    </td>
                  </tr>
                ) : (
                  rows.map((r) => (
                    <tr key={r.id}>
                      <th scope="row">{r.displayName}</th>
                      <td>{collectionTitle(r.collection)}</td>
                      <td>
                        <RequestChip status={r.status} />
                      </td>
                      <td>
                        <time dateTime={ms(r.createdAt) ? new Date(ms(r.createdAt)!).toISOString() : undefined}>{fmtDate(r.createdAt, { dateStyle: "medium", timeStyle: "short" })}</time>
                      </td>
                      <td>{fmtDate(r.updatedAt, { dateStyle: "medium", timeStyle: "short" })}</td>
                      <td>
                        <Link className="link" href={`/conservateur/demandes/${r.id}`} aria-label={`Ouvrir la demande de ${r.displayName}`}>
                          Ouvrir
                        </Link>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
