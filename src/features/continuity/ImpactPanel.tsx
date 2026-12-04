"use client";

import { useCallback, useState } from "react";
import { RESPONSIBILITY_LABEL, type Responsibility } from "@/domain/continuity";
import type { RetentionKey } from "@/domain/retention";
import { errMsg } from "@/features/espace/errors";
import { useAnnounce } from "@/features/shared/Announcer";
import { fmtDate } from "@/hooks/useLive";
import { api } from "@/lib/api";
import type { DepartureImpact } from "@/server/continuity";
import { TransferDialog } from "./TransferDialog";

export function ContinuityMeter({ percent, reassigned, total, label = "Continuité du travail" }: { percent: number; reassigned: number; total: number; label?: string }) {
  return (
    <div className="stack">
      <p>
        <strong>{percent} %</strong> {total === 0 ? "· rien n'est à transférer" : `· ${reassigned} responsabilité(s) réaffectée(s) sur ${total}`}
      </p>
      <div className="progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <span style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

/**
 * Shadow Mode + tableau d'impact : « que se passe-t-il si je pars ? », calculé par le serveur en LECTURE SEULE.
 * Rien n'est modifié tant que la personne n'a pas programmé le départ ; les transferts, eux, sont des actions
 * explicites et confirmées (TransferDialog).
 */
export function ImpactPanel({ targetUid, closureAt, retention, canTransfer = true }: { targetUid?: string; closureAt: number | null; retention: RetentionKey; canTransfer?: boolean }) {
  const announce = useAnnounce();
  const [data, setData] = useState<DepartureImpact | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [transferring, setTransferring] = useState<Responsibility | null>(null);

  const load = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const q = new URLSearchParams();
      if (targetUid) q.set("uid", targetUid);
      if (closureAt && Number.isFinite(closureAt)) q.set("closureAt", String(closureAt));
      q.set("retention", retention);
      const r = await api<DepartureImpact>(`/continuity/impact?${q.toString()}`, { method: "GET" });
      setData(r);
      announce("Aperçu du départ mis à jour. Aucune donnée n'a été modifiée.");
    } catch (e) {
      const m = errMsg(e);
      setError(m);
      announce(m, true);
    } finally {
      setBusy(false);
    }
  }, [targetUid, closureAt, retention, announce]);

  const unresolved = data?.continuity.unresolved ?? 0;
  return (
    <section className="panel stack" aria-labelledby="impact-title">
      <h2 id="impact-title">Aperçu sans risque : que se passe-t-il si je pars ?</h2>
      <p className="notice notice--info">
        <span>Lecture seule</span>
        <br />
        <span style={{ fontWeight: 400 }}>Cet aperçu ne modifie rien : aucun départ n&apos;est programmé, personne n&apos;est prévenu.</span>
      </p>
      <div>
        <button type="button" className="btn btn--ghost" onClick={() => void load()} disabled={busy}>
          {busy ? "Calcul…" : data ? "Actualiser l'aperçu" : "Prévisualiser le départ"}
        </button>
      </div>
      {error ? <p className="notice notice--error" role="alert">{error}</p> : null}

      {data ? (
        <div className="stack-lg">
          <ContinuityMeter percent={data.continuity.percent} reassigned={data.continuity.reassigned} total={data.continuity.total} />

          <div>
            <h3>Responsabilités concernées</h3>
            {data.responsibilities.items.length === 0 ? (
              <p className="notice notice--ok" role="status">Aucune responsabilité ouverte : personne ne se retrouvera sans titulaire.</p>
            ) : (
              <>
                <p className="notice notice--error" role="status">
                  <span>{unresolved} responsabilité(s) se retrouveraient sans titulaire</span>
                  <br />
                  <span style={{ fontWeight: 400 }}>Transférez-les avant la clôture. Sinon elles passeront en file de reprise : un administrateur les réaffectera, mais la clôture n&apos;attendra pas.</span>
                </p>
                <ul className="stack" style={{ marginTop: "0.8rem" }}>
                  {data.responsibilities.items.map((it) => (
                    <li key={it.key} className="row row--between" style={{ borderTop: "1px solid var(--line)", paddingTop: "0.7rem" }}>
                      <span>
                        <strong>{RESPONSIBILITY_LABEL[it.kind]}</strong>
                        <br />
                        {it.label}
                        <br />
                        <span className="small muted">
                          {it.successors === null ? "Successeur : adresse e-mail à saisir" : it.successors === 0 ? "Aucun successeur disponible" : `${it.successors} successeur(s) disponible(s)`}
                        </span>
                      </span>
                      {canTransfer ? (
                        <button type="button" className="btn btn--sm btn--primary" aria-label={`Transférer : ${it.label}`} onClick={() => setTransferring(it)}>
                          Transférer
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>

          <div>
            <h3>Droits d&apos;accès qui seront révoqués</h3>
            <ul>
              {data.access.revoked.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
            <p className="small muted">{data.access.loginAccount}</p>
          </div>

          <div>
            <h3>Données et ressources touchées</h3>
            <div className="table-wrap" role="region" aria-label="Données et ressources touchées par le départ" tabIndex={0}>
              <table className="data">
                <caption>Effets de l&apos;effacement ({data.closure.retentionLabel})</caption>
                <thead>
                  <tr><th scope="col">Élément</th><th scope="col">Nombre</th><th scope="col">Sort</th></tr>
                </thead>
                <tbody>
                  <tr><th scope="row">Propositions non approuvées</th><td>{data.data.contributionsToDelete}</td><td>Supprimées (sauf si transférées)</td></tr>
                  <tr><th scope="row">Propositions approuvées</th><td>{data.data.contributionsToAnonymize}</td><td>Conservées, anonymisées</td></tr>
                  <tr><th scope="row">Demandes</th><td>{data.data.requests}</td><td>Supprimées</td></tr>
                  <tr><th scope="row">Personnes dont vous êtes le responsable</th><td>{data.data.teamMembers}</td><td>À transférer</td></tr>
                  <tr><th scope="row">Notifications</th><td>{data.data.notifications}</td><td>Supprimées</td></tr>
                  <tr><th scope="row">E-mails de la boîte intégrée</th><td>{data.data.mailbox}</td><td>Supprimés</td></tr>
                </tbody>
              </table>
            </div>
          </div>

          <div>
            <h3>Calendrier</h3>
            {data.closure.valid ? null : <p className="notice notice--error" role="alert">{data.closure.error}</p>}
            <ul>
              <li>Clôture : {fmtDate(data.closure.closureAt)}</li>
              {data.closure.reminders.map((r) => (
                <li key={r.key}>Rappel {r.label} avant : {fmtDate(r.at)}</li>
              ))}
              <li>Suppression des données : {fmtDate(data.closure.retentionUntil)}</li>
            </ul>
          </div>

          <div>
            <h3>Nos garanties</h3>
            <ul>
              {data.guarantees.map((g) => (
                <li key={g}>{g}</li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}

      <TransferDialog item={transferring} onClose={() => setTransferring(null)} onDone={() => void load()} fromUid={targetUid} />
    </section>
  );
}
