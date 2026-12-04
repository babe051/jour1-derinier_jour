"use client";

import { useMemo, useState } from "react";
import { Chip } from "@/components/ui/Status";
import { LiveBadge } from "@/components/ui/Field";
import { AUDIT_LABEL, RESPONSIBILITY_LABEL, OVERDUE, type AuditEntry, type Responsibility } from "@/domain/continuity";
import { P } from "@/domain/paths";
import { TransferDialog } from "@/features/continuity/TransferDialog";
import { fmtDate, useLiveQuery } from "@/hooks/useLive";
import type { RecoveryItemDoc } from "@/server/types";

type Row = RecoveryItemDoc & { id: string };
type Audit = AuditEntry & { id: string };
const DAY = 86_400_000;

const STATUS: Record<RecoveryItemDoc["status"], { tone: "wip" | "ok" | "idle"; text: string }> = {
  open: { tone: "wip", text: "À réaffecter" },
  resolved: { tone: "ok", text: "Réaffectée" },
  expired: { tone: "idle", text: "Expirée à l'effacement" },
};

/**
 * Continuité : file de reprise (responsabilités sans titulaire après une clôture) et journal d'audit pseudonyme.
 * Lecture en direct (règles : administrateurs seulement) ; toute réaffectation passe par le serveur.
 */
export default function ContinuitePage() {
  const queueLive = useLiveQuery<Omit<Row, "id">>(P.recoveryAll, { orderBy: "queuedAt", limit: 200 });
  const auditLive = useLiveQuery<Omit<Audit, "id">>(P.auditAll, { orderBy: "at", limit: 150 });
  const queue = useMemo(() => [...queueLive.data].reverse() as Row[], [queueLive.data]);
  const trail = useMemo(() => [...auditLive.data].reverse() as Audit[], [auditLive.data]);
  const open = queue.filter((q) => q.status === "open");
  const [transfer, setTransfer] = useState<{ item: Responsibility; fromUid?: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const status = queueLive.status === "error" || auditLive.status === "error" ? "error" : queueLive.status === "loading" || auditLive.status === "loading" ? "loading" : queueLive.status;

  return (
    <>
      <header className="page-head">
        <div className="row row--between">
          <h1>Continuité du travail</h1>
          <LiveBadge status={status} />
        </div>
        <p className="lede">Nous fermons les comptes, jamais la continuité du travail : ce qui n&apos;a pas été transféré avant une clôture arrive ici, et chaque décision est tracée.</p>
      </header>

      {queueLive.error || auditLive.error ? <p className="notice notice--error" role="alert">{queueLive.error ?? auditLive.error}</p> : null}
      {notice ? <p className="notice notice--ok" role="status" style={{ marginBottom: "1rem" }}>{notice}</p> : null}

      <section aria-labelledby="queue-title" className="stack">
        <h2 id="queue-title" className="section" style={{ marginTop: 0 }}>File de reprise ({open.length} à réaffecter)</h2>
        <p className="small muted">Responsabilités laissées sans titulaire par une clôture. La clôture n&apos;a jamais été retardée : elles attendent ici. Les demandes d&apos;un référent parti sont confiées automatiquement à un suppléant.</p>
        {queue.length === 0 ? (
          <div className="empty"><p>La file est vide : aucune responsabilité n&apos;a été laissée sans titulaire.</p></div>
        ) : (
          <div className="table-wrap" role="region" aria-label="File de reprise" tabIndex={0}>
            <table className="data">
              <caption>File de reprise</caption>
              <thead>
                <tr><th scope="col">Titulaire parti</th><th scope="col">Responsabilité</th><th scope="col">En file depuis</th><th scope="col">État</th><th scope="col">Action</th></tr>
              </thead>
              <tbody>
                {queue.map((q) => (
                  <tr key={q.id}>
                    <th scope="row">{q.ownerRef}</th>
                    <td>
                      {RESPONSIBILITY_LABEL[q.kind]}
                      {q.label ? <><br /><span className="small muted">{q.label}</span></> : null}
                    </td>
                    <td>{fmtDate(q.queuedAt, { dateStyle: "medium", timeStyle: "short" })}</td>
                    <td><Chip tone={STATUS[q.status].tone}>{STATUS[q.status].text}</Chip></td>
                    <td>
                      {q.status === "open" ? (
                        <button type="button" className="btn btn--sm btn--primary" aria-label={`Réaffecter : ${q.label ?? RESPONSIBILITY_LABEL[q.kind]}`} onClick={() => setTransfer({ item: { key: `${q.kind}:${q.refId}`, kind: q.kind, refId: q.refId, label: q.label ?? RESPONSIBILITY_LABEL[q.kind] }, fromUid: q.ownerUid })}>
                          Réaffecter
                        </button>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="rules-title" className="panel stack" style={{ marginTop: "2rem" }}>
        <h2 id="rules-title">Règles d&apos;anti-oubli et d&apos;escalade</h2>
        <p className="small muted">Règles déterministes appliquées à chaque passage du worker, sans IA : chacun est prévenu à son tour, puis la demande change de main.</p>
        <ul>
          <li>Demande envoyée sans prise en charge : rappel à tous les administrateurs après {OVERDUE.unassignedReminderMs / DAY} jours, escalade après {OVERDUE.unassignedEscalateMs / DAY} jours.</li>
          <li>Demande en cours sans décision : rappel au référent après {OVERDUE.assignedReminderMs / DAY} jours ; après {OVERDUE.assignedEscalateMs / DAY} jours, ou si le référent n&apos;est plus disponible, elle est confiée à l&apos;administrateur le moins chargé.</li>
          <li>Information demandée sans réponse : rappel au demandeur après {OVERDUE.clarificationReminderMs / DAY} jours (jamais d&apos;escalade contre lui).</li>
          <li>Proposition soumise sans examen : rappel aux administrateurs après {OVERDUE.contributionReminderMs / DAY} jours.</li>
        </ul>
      </section>

      <section aria-labelledby="audit-title" style={{ marginTop: "2rem" }}>
        <h2 id="audit-title" className="section" style={{ marginTop: 0 }}>Journal d&apos;audit</h2>
        <p className="small muted" style={{ marginBottom: "0.8rem" }}>Décisions, rappels, escalades, transferts, départs et clôtures. Pseudonyme par construction : numéros d&apos;accréditation, jamais de nom ni d&apos;adresse. Ajout seul.</p>
        {trail.length === 0 ? (
          <div className="empty"><p>Aucune entrée pour le moment.</p></div>
        ) : (
          <ul className="history">
            {trail.map((a) => (
              <li key={a.id}>
                <time>{fmtDate(a.at)}</time>
                <span>
                  <strong>{AUDIT_LABEL[a.type] ?? a.type}</strong>
                  {a.subjectRef ? <span className="muted"> · {a.subjectRef}</span> : null}
                  <br />
                  <span className="small">{a.detail}</span>
                  <br />
                  <span className="small muted">par {a.actorRole === "system" ? "le système" : a.actorRole === "curator" ? "un administrateur" : a.actorRole === "manager" ? "un responsable" : "le titulaire"}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <TransferDialog item={transfer?.item ?? null} fromUid={transfer?.fromUid} onClose={() => setTransfer(null)} onDone={() => setNotice("Responsabilité réaffectée : la file de reprise est à jour.")} />
    </>
  );
}
