"use client";

import { collection, limit, orderBy, query } from "firebase/firestore";
import { useMemo, useState } from "react";
import { CONTRIBUTION_STATUSES, CONTRIBUTION_STATUS_LABEL, CONTRIBUTION_TRANSITIONS, KIND_LABEL, type ContributionStatus } from "@/domain/contribution";
import { DEMO_COLLECTIONS } from "@/domain/collections";
import { CATEGORY_LABEL } from "@/domain/contribution";
import { Dialog } from "@/components/ui/Dialog";
import { Field, LiveBadge } from "@/components/ui/Field";
import { Chip, type Tone } from "@/components/ui/Status";
import { fmtDate, useLiveQuery } from "@/hooks/useLive";
import { ApiError, api } from "@/lib/api";
import { firestore } from "@/lib/firebase-client";
import type { ContributionDoc } from "@/server/types";

type Row = Omit<ContributionDoc, "id"> & { id: string };
type Review = "start_review" | "request_changes" | "approve" | "reject";

const TONE: Record<ContributionStatus, Tone> = { draft: "idle", submitted: "idle", under_review: "wip", changes_requested: "pause", approved: "ok", rejected: "ko" };
const collectionTitle = (slug: string) => DEMO_COLLECTIONS.find((c) => c.slug === slug)?.title ?? slug;

const REVIEW_BY_TARGET: Partial<Record<ContributionStatus, { action: Review; label: string; reason: boolean; danger?: boolean }>> = {
  under_review: { action: "start_review", label: "Commencer l'examen", reason: false },
  changes_requested: { action: "request_changes", label: "Demander des modifications", reason: true },
  approved: { action: "approve", label: "Approuver", reason: false },
  rejected: { action: "reject", label: "Refuser", reason: true, danger: true },
};

function reviewActions(status: ContributionStatus) {
  return CONTRIBUTION_TRANSITIONS.filter((t) => t.from === status && t.actor === "curator")
    .map((t) => REVIEW_BY_TARGET[t.to])
    .filter((a): a is NonNullable<typeof a> => !!a);
}

function downloadJson(data: unknown, name: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function ReasonForm({ label, busy, onCancel, onSubmit }: { label: string; busy: boolean; onCancel: () => void; onSubmit: (reason: string) => void }) {
  const [text, setText] = useState("");
  const [touched, setTouched] = useState(false);
  const invalid = text.trim().length < 3;
  return (
    <form
      className="stack"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setTouched(true);
        if (!invalid) onSubmit(text.trim());
      }}
    >
      <Field label="Motif communiqué à l'auteur" hint="3 caractères minimum." error={touched && invalid ? "Saisissez au moins 3 caractères." : null}>
        {(p) => <textarea {...p} className="textarea" rows={4} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} aria-required />}
      </Field>
      <div className="row">
        <button type="button" className="btn btn--ghost" onClick={onCancel} disabled={busy}>
          Annuler
        </button>
        <button type="submit" className="btn btn--primary" disabled={busy}>
          {busy ? "Envoi…" : label}
        </button>
      </div>
    </form>
  );
}

export default function ContributionsPage() {
  const q = useMemo(() => query(collection(firestore(), "gdf_contributions"), orderBy("updatedAt", "desc"), limit(200)), []);
  const { data, status, error } = useLiveQuery<Row>(q);
  const [filter, setFilter] = useState<ContributionStatus | "all">("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [reasonFor, setReasonFor] = useState<{ action: Review; label: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [exporting, setExporting] = useState(false);

  // Les brouillons ne sont pas visibles des conservateurs : ils ne concernent pas la modération.
  const visible = useMemo(() => data.filter((c) => c.status !== "draft"), [data]);
  const counts = useMemo(() => {
    const c = {} as Record<ContributionStatus, number>;
    for (const s of CONTRIBUTION_STATUSES) c[s] = 0;
    for (const r of visible) c[r.status] += 1;
    return c;
  }, [visible]);
  const rows = filter === "all" ? visible : visible.filter((r) => r.status === filter);
  const current = openId ? (data.find((c) => c.id === openId) ?? null) : null;
  const loading = status === "loading";

  function close() {
    setOpenId(null);
    setReasonFor(null);
    setDialogError(null);
  }

  async function review(c: Row, action: Review, reason?: string) {
    setBusy(true);
    setDialogError(null);
    try {
      await api(`/contributions/${c.id}/review`, { body: reason ? { action, reason } : { action } });
      setNotice({ kind: "ok", text: `Action enregistrée pour « ${c.title} ».` });
      setReasonFor(null);
      if (action === "approve" || action === "reject" || action === "request_changes") close();
    } catch (e) {
      setDialogError(e instanceof ApiError ? e.message : "Erreur inattendue.");
    } finally {
      setBusy(false);
    }
  }

  async function exportJson() {
    setExporting(true);
    setNotice(null);
    try {
      const res = await api<{ items: unknown[] }>("/export/contributions", { method: "GET" });
      downloadJson(res, `contributions-approuvees-${new Date().toISOString().slice(0, 10)}.json`);
      setNotice({ kind: "ok", text: `Export terminé : ${res.items.length} contribution(s) approuvée(s).` });
    } catch (e) {
      setNotice({ kind: "error", text: e instanceof ApiError ? e.message : "Export impossible." });
    } finally {
      setExporting(false);
    }
  }

  return (
    <>
      <header className="page-head">
        <div className="row row--between">
          <h1>Contributions à modérer</h1>
          <LiveBadge status={status} />
        </div>
        <p className="lede">Propositions des Gardiens du Futur : examen, demandes de modifications, approbation ou refus.</p>
      </header>

      {error ? (
        <p className="notice notice--error" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className={`notice notice--${notice.kind}`} role={notice.kind === "error" ? "alert" : "status"} style={{ marginBottom: "1rem" }}>
          {notice.text}
        </p>
      ) : null}

      <section className="panel stack" aria-labelledby="export">
        <h2 id="export" className="sub" style={{ marginTop: 0 }}>
          Export pour le musée 3D
        </h2>
        <p>
          <strong>{loading ? "…" : counts.approved}</strong> contribution{counts.approved > 1 ? "s" : ""} approuvée{counts.approved > 1 ? "s" : ""}.
        </p>
        <p className="small muted">
          Ce fichier JSON est le contrat d&apos;intégration avec le musée 3D. Il contient uniquement le contenu approuvé (titre, description, année, nature, sources, alias de l&apos;auteur) et aucune donnée personnelle.
        </p>
        <div>
          <button type="button" className="btn btn--primary" onClick={() => void exportJson()} disabled={exporting}>
            {exporting ? "Export en cours…" : "Exporter les contributions approuvées (JSON)"}
          </button>
        </div>
      </section>

      <section aria-labelledby="liste" className="stack" style={{ marginTop: "1.5rem" }}>
        <h2 id="liste" className="section" style={{ marginTop: 0 }}>
          Propositions
        </h2>
        <div className="row" role="group" aria-label="Filtrer par statut">
          <button type="button" className="btn btn--sm btn--ghost" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>
            Toutes ({visible.length})
          </button>
          {CONTRIBUTION_STATUSES.filter((s) => s !== "draft").map((s) => (
            <button key={s} type="button" className="btn btn--sm btn--ghost" aria-pressed={filter === s} onClick={() => setFilter(s)}>
              {CONTRIBUTION_STATUS_LABEL[s]} ({counts[s]})
            </button>
          ))}
        </div>
        <p className="small muted" role="status">
          {loading ? "Chargement des contributions…" : `${rows.length} proposition${rows.length > 1 ? "s" : ""} affichée${rows.length > 1 ? "s" : ""}.`}
        </p>

        {!loading && rows.length === 0 ? (
          <div className="empty">
            <p>{visible.length === 0 ? "Aucune proposition soumise pour le moment." : "Aucune proposition ne correspond à ce filtre."}</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <caption>Propositions soumises, de la plus récemment modifiée à la plus ancienne</caption>
              <thead>
                <tr>
                  <th scope="col">Titre</th>
                  <th scope="col">Collection</th>
                  <th scope="col">Nature</th>
                  <th scope="col">Année</th>
                  <th scope="col">Auteur</th>
                  <th scope="col">Statut</th>
                  <th scope="col">
                    <span className="sr-only">Action</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={7} className="muted">
                      Chargement…
                    </td>
                  </tr>
                ) : (
                  rows.map((c) => (
                    <tr key={c.id}>
                      <th scope="row">{c.title}</th>
                      <td>{collectionTitle(c.collection)}</td>
                      <td>
                        <Chip tone={c.kind === "historical" ? "ok" : "idle"}>{KIND_LABEL[c.kind]}</Chip>
                      </td>
                      <td>{c.year}</td>
                      <td>{c.authorAlias}</td>
                      <td>
                        <Chip tone={TONE[c.status]}>{CONTRIBUTION_STATUS_LABEL[c.status]}</Chip>
                      </td>
                      <td>
                        <button type="button" className="btn btn--sm btn--ghost" aria-label={`Examiner la proposition « ${c.title} »`} onClick={() => { setNotice(null); setOpenId(c.id); }}>
                          Examiner
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Dialog open={!!openId} title={current ? current.title : "Proposition"} onClose={close}>
        {!current ? (
          <div className="stack">
            <p>Cette proposition n&apos;est plus disponible.</p>
            <div className="row">
              <button type="button" className="btn btn--ghost" onClick={close}>
                Fermer
              </button>
            </div>
          </div>
        ) : reasonFor ? (
          <ReasonForm
            key={reasonFor.action}
            label={reasonFor.label}
            busy={busy}
            onCancel={() => { setReasonFor(null); setDialogError(null); }}
            onSubmit={(t) => void review(current, reasonFor.action, t)}
          />
        ) : (
          <div className="stack">
            <p className="small muted">
              <Chip tone={current.kind === "historical" ? "ok" : "idle"}>{KIND_LABEL[current.kind]}</Chip> · {CATEGORY_LABEL[current.category] ?? current.category} · {current.year} · par {current.authorAlias}
            </p>
            <p>
              <span className="small muted">Statut : </span>
              <Chip tone={TONE[current.status]}>{CONTRIBUTION_STATUS_LABEL[current.status]}</Chip>
            </p>
            <div>
              <h3 className="sub" style={{ marginTop: 0 }}>Description</h3>
              <p style={{ whiteSpace: "pre-wrap" }}>{current.description}</p>
            </div>
            <div>
              <h3 className="sub" style={{ marginTop: 0 }}>Sources</h3>
              {current.sources.length ? (
                <ul>
                  {current.sources.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              ) : (
                <p className="muted">Aucune source citée{current.kind === "speculative" ? " (scénario imaginé)." : "."}</p>
              )}
            </div>
            {current.reviewNote ? (
              <p className="small">
                <span className="muted">Dernier motif : </span>
                {current.reviewNote}
              </p>
            ) : null}
            <p className="small muted">Dernière modification : {fmtDate(current.updatedAt)}</p>
            {dialogError ? (
              <p className="notice notice--error" role="alert">
                {dialogError}
              </p>
            ) : null}
            <div className="row">
              <button type="button" className="btn btn--ghost" onClick={close} disabled={busy}>
                Fermer
              </button>
              {reviewActions(current.status).map((a) => (
                <button
                  key={a.action}
                  type="button"
                  className={`btn ${a.danger ? "btn--danger" : a.action === "approve" || a.action === "start_review" ? "btn--primary" : "btn--ghost"}`}
                  disabled={busy}
                  onClick={() => (a.reason ? setReasonFor({ action: a.action, label: a.label }) : void review(current, a.action))}
                >
                  {a.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </Dialog>
    </>
  );
}
